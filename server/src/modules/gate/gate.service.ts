import { Prisma } from "@prisma/client"
import { ApiError, badRequestError, forbiddenError, notFoundError } from "../../lib/ApiError.js"
import { getPrisma } from "../../lib/database.js"
import { lockSessionForUpdate } from "../../lib/db-locks.js"
import type { AuthUser } from "../../types/auth.js"
import { recordAudit, resolveAuditActor } from "../audit-logs/audit-log.service.js"
import { CLASS_SCOPE_KEY, deriveScopeKey } from "../attendance/attendance-register.rules.js"
import { isCardTokenFormat } from "../student-cards/student-card.rules.js"
import {
  GATE_DEFAULT_LATE_GRACE_MINUTES,
  defaultWeeklyTimings,
  evaluateGateScanTime,
  formatGateDate,
  formatLocalGateDate,
  formatLocalGateTime,
  gateDeviceKeyHint,
  gateWallClockInstant,
  generateGateDeviceKey,
  hashGateDeviceKey,
  isDuplicateGateScan,
  isValidGateWindow,
  parseGateDate,
  resolveEffectiveTiming,
  type GateAttendanceStatusValue,
  type GateScanDirectionValue,
  type GateWeeklyTimingInput,
  type GateScanResultValue,
  type GateWindow,
} from "./gate.rules.js"
import type {
  GateKioskStatusQuery,
  GateScanInput,
  ListGateScansQuery,
  RegisterGateDeviceInput,
  SaveGateDailyTimingInput,
  SaveGateWeeklyTimingsInput,
  UpdateGateSettingsInput,
} from "./gate.schema.js"
import type {
  GateDeviceContext,
  GateDeviceDto,
  GateDeviceStatusValue,
  GateEffectiveTimingDto,
  GateKioskStatusDto,
  GateScanListItem,
  GateScanListResult,
  GateScanResponseDto,
  GateScanStudentDto,
  GateSettingsDto,
  GateWeeklyTimingDto,
  GateWeeklyTimingsResult,
  RegisterGateDeviceResult,
} from "./gate.types.js"

type PrismaClient = NonNullable<Awaited<ReturnType<typeof getPrisma>>>

async function requirePrisma(): Promise<PrismaClient> {
  const prisma = await getPrisma()
  if (!prisma) throw new Error("Database is not configured")
  return prisma
}

type GateDeviceRow = {
  id: string
  name: string
  keyHint: string
  status: GateDeviceStatusValue
  registeredAt: Date
  disabledAt: Date | null
  createdAt: Date
}

function toDeviceDto(row: GateDeviceRow): GateDeviceDto {
  return {
    id: row.id,
    name: row.name,
    keyHint: row.keyHint,
    status: row.status,
    registeredAt: row.registeredAt.toISOString(),
    disabledAt: row.disabledAt ? row.disabledAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  }
}

const DEVICE_SELECT = {
  id: true,
  name: true,
  keyHint: true,
  status: true,
  registeredAt: true,
  disabledAt: true,
  createdAt: true,
} satisfies Prisma.GateDeviceSelect

function assertValidWindow(window: GateWindow): void {
  if (!isValidGateWindow(window)) {
    throw badRequestError("Each timing window must be valid HH:mm and start before end")
  }
}

function requireDate(value: string): Date {
  const date = parseGateDate(value)
  if (!date) throw badRequestError("Date must be a valid YYYY-MM-DD value")
  return date
}

function activeDeviceConflict(): ApiError {
  return new ApiError(
    409,
    "CONFLICT",
    "An active gate device already exists. Disable it before registering a new device.",
  )
}

export async function getGateSettings(schoolId: string): Promise<GateSettingsDto> {
  const prisma = await requirePrisma()
  const [config, devices] = await Promise.all([
    prisma.gateConfig.findUnique({ where: { schoolId }, select: { qrEnabled: true } }),
    prisma.gateDevice.findMany({
      where: { schoolId },
      orderBy: { createdAt: "desc" },
      select: DEVICE_SELECT,
    }),
  ])
  const dtos = devices.map(toDeviceDto)
  return {
    qrEnabled: config?.qrEnabled ?? false,
    activeDevice: dtos.find((device) => device.status === "ACTIVE") ?? null,
    devices: dtos,
  }
}

export async function updateGateSettings(
  input: UpdateGateSettingsInput,
  schoolId: string,
  actor: AuthUser,
): Promise<GateSettingsDto> {
  const prisma = await requirePrisma()
  const auditActor = await resolveAuditActor(prisma, schoolId, actor)
  const before = await prisma.gateConfig.findUnique({
    where: { schoolId },
    select: { qrEnabled: true },
  })
  const previous = before?.qrEnabled ?? false

  await prisma.$transaction(async (tx) => {
    await tx.gateConfig.upsert({
      where: { schoolId },
      create: { schoolId, qrEnabled: input.qrEnabled },
      update: { qrEnabled: input.qrEnabled },
    })
    await recordAudit(tx, {
      schoolId,
      actorId: auditActor.id,
      actorName: auditActor.name,
      actorRole: auditActor.role,
      actorEmail: auditActor.email,
      action: "UPDATE",
      entityType: "GATE_TIMING",
      entityId: schoolId,
      summary: input.qrEnabled ? "Enabled QR gate attendance" : "Disabled QR gate attendance",
      metadata: { qrEnabled: input.qrEnabled },
      diff: { fields: [{ field: "qrEnabled", before: previous, after: input.qrEnabled }] },
    })
  })

  return getGateSettings(schoolId)
}

export async function registerGateDevice(
  input: RegisterGateDeviceInput,
  schoolId: string,
  actor: AuthUser,
): Promise<RegisterGateDeviceResult> {
  const prisma = await requirePrisma()
  const active = await prisma.gateDevice.findFirst({
    where: { schoolId, status: "ACTIVE" },
    select: { id: true },
  })
  if (active) throw activeDeviceConflict()

  const auditActor = await resolveAuditActor(prisma, schoolId, actor)
  const deviceKey = generateGateDeviceKey()
  const keyHash = hashGateDeviceKey(deviceKey)
  const keyHint = gateDeviceKeyHint(deviceKey)

  try {
    const row = await prisma.$transaction(async (tx) => {
      const created = await tx.gateDevice.create({
        data: {
          schoolId,
          name: input.name,
          keyHash,
          keyHint,
          status: "ACTIVE",
          createdByUserId: actor.id,
        },
        select: DEVICE_SELECT,
      })
      await recordAudit(tx, {
        schoolId,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRole: auditActor.role,
        actorEmail: auditActor.email,
        action: "CREATE",
        entityType: "GATE_DEVICE",
        entityId: created.id,
        summary: `Registered gate device "${created.name}"`,
        metadata: { deviceId: created.id, name: created.name, keyHint },
      })
      return created
    })
    return { device: toDeviceDto(row), deviceKey }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw activeDeviceConflict()
    }
    throw error
  }
}

export async function disableGateDevice(
  deviceId: string,
  schoolId: string,
  actor: AuthUser,
): Promise<GateDeviceDto> {
  const prisma = await requirePrisma()
  const device = await prisma.gateDevice.findFirst({
    where: { id: deviceId, schoolId },
    select: DEVICE_SELECT,
  })
  if (!device) throw notFoundError("Gate device not found")
  if (device.status === "DISABLED") return toDeviceDto(device)

  const auditActor = await resolveAuditActor(prisma, schoolId, actor)
  const row = await prisma.$transaction(async (tx) => {
    const updated = await tx.gateDevice.update({
      where: { id: device.id },
      data: { status: "DISABLED", disabledAt: new Date() },
      select: DEVICE_SELECT,
    })
    await recordAudit(tx, {
      schoolId,
      actorId: auditActor.id,
      actorName: auditActor.name,
      actorRole: auditActor.role,
      actorEmail: auditActor.email,
      action: "STATUS_CHANGE",
      entityType: "GATE_DEVICE",
      entityId: updated.id,
      summary: `Disabled gate device "${updated.name}"`,
      metadata: { deviceId: updated.id, name: updated.name, status: "DISABLED" },
      diff: { fields: [{ field: "status", before: "ACTIVE", after: "DISABLED" }] },
    })
    return updated
  })
  return toDeviceDto(row)
}

export async function rotateGateDeviceKey(
  deviceId: string,
  schoolId: string,
  actor: AuthUser,
): Promise<RegisterGateDeviceResult> {
  const prisma = await requirePrisma()
  const device = await prisma.gateDevice.findFirst({
    where: { id: deviceId, schoolId },
    select: { id: true, name: true, status: true },
  })
  if (!device) throw notFoundError("Gate device not found")
  if (device.status !== "ACTIVE") {
    throw badRequestError("Only an active gate device can rotate its key")
  }

  const auditActor = await resolveAuditActor(prisma, schoolId, actor)
  const deviceKey = generateGateDeviceKey()
  const keyHash = hashGateDeviceKey(deviceKey)
  const keyHint = gateDeviceKeyHint(deviceKey)

  const row = await prisma.$transaction(async (tx) => {
    const updated = await tx.gateDevice.update({
      where: { id: device.id },
      data: { keyHash, keyHint },
      select: DEVICE_SELECT,
    })
    await recordAudit(tx, {
      schoolId,
      actorId: auditActor.id,
      actorName: auditActor.name,
      actorRole: auditActor.role,
      actorEmail: auditActor.email,
      action: "UPDATE",
      entityType: "GATE_DEVICE",
      entityId: updated.id,
      summary: `Rotated key for gate device "${updated.name}"`,
      metadata: { deviceId: updated.id, name: updated.name, keyHint },
    })
    return updated
  })
  return { device: toDeviceDto(row), deviceKey }
}

function mergeWeeklyRows(
  rows: readonly {
    dayOfWeek: number
    isSchoolDay: boolean
    entryStart: string
    entryEnd: string
    exitStart: string
    exitEnd: string
  }[],
): GateWeeklyTimingDto[] {
  const defaults = defaultWeeklyTimings()
  return defaults.map((fallback) => {
    const row = rows.find((item) => item.dayOfWeek === fallback.dayOfWeek)
    return {
      dayOfWeek: fallback.dayOfWeek,
      isSchoolDay: row ? row.isSchoolDay : fallback.isSchoolDay,
      entryStart: row ? row.entryStart : fallback.entryStart,
      entryEnd: row ? row.entryEnd : fallback.entryEnd,
      exitStart: row ? row.exitStart : fallback.exitStart,
      exitEnd: row ? row.exitEnd : fallback.exitEnd,
    }
  })
}

export async function getGateTimings(schoolId: string): Promise<GateWeeklyTimingsResult> {
  const prisma = await requirePrisma()
  const rows = await prisma.gateWeeklyTiming.findMany({
    where: { schoolId },
    select: {
      dayOfWeek: true,
      isSchoolDay: true,
      entryStart: true,
      entryEnd: true,
      exitStart: true,
      exitEnd: true,
    },
  })
  return { weekly: mergeWeeklyRows(rows) }
}

export async function getEffectiveGateTiming(
  date: string,
  schoolId: string,
): Promise<GateEffectiveTimingDto> {
  requireDate(date)
  const prisma = await requirePrisma()
  const parsed = parseGateDate(date)!
  const [weeklyRows, dailyRow] = await Promise.all([
    prisma.gateWeeklyTiming.findMany({
      where: { schoolId },
      select: {
        dayOfWeek: true,
        isSchoolDay: true,
        entryStart: true,
        entryEnd: true,
        exitStart: true,
        exitEnd: true,
      },
    }),
    prisma.gateDailyTiming.findUnique({
      where: { schoolId_date: { schoolId, date: parsed } },
      select: {
        isSchoolDay: true,
        entryStart: true,
        entryEnd: true,
        exitStart: true,
        exitEnd: true,
        note: true,
      },
    }),
  ])
  const weekly: GateWeeklyTimingInput[] = mergeWeeklyRows(weeklyRows).map((row) => ({
    ...row,
  }))
  const daily: GateWeeklyTimingInput | null = dailyRow
    ? {
        dayOfWeek: parsed.getUTCDay(),
        isSchoolDay: dailyRow.isSchoolDay,
        entryStart: dailyRow.entryStart,
        entryEnd: dailyRow.entryEnd,
        exitStart: dailyRow.exitStart,
        exitEnd: dailyRow.exitEnd,
      }
    : null
  return resolveEffectiveTiming(date, weekly, daily, dailyRow?.note ?? null)
}

export async function saveGateWeeklyTimings(
  input: SaveGateWeeklyTimingsInput,
  schoolId: string,
  actor: AuthUser,
): Promise<GateWeeklyTimingsResult> {
  for (const day of input.days) assertValidWindow(day)
  const prisma = await requirePrisma()
  const auditActor = await resolveAuditActor(prisma, schoolId, actor)

  await prisma.$transaction(async (tx) => {
    for (const day of input.days) {
      await tx.gateWeeklyTiming.upsert({
        where: { schoolId_dayOfWeek: { schoolId, dayOfWeek: day.dayOfWeek } },
        create: {
          schoolId,
          dayOfWeek: day.dayOfWeek,
          isSchoolDay: day.isSchoolDay,
          entryStart: day.entryStart,
          entryEnd: day.entryEnd,
          exitStart: day.exitStart,
          exitEnd: day.exitEnd,
        },
        update: {
          isSchoolDay: day.isSchoolDay,
          entryStart: day.entryStart,
          entryEnd: day.entryEnd,
          exitStart: day.exitStart,
          exitEnd: day.exitEnd,
        },
      })
    }
    await recordAudit(tx, {
      schoolId,
      actorId: auditActor.id,
      actorName: auditActor.name,
      actorRole: auditActor.role,
      actorEmail: auditActor.email,
      action: "UPDATE",
      entityType: "GATE_TIMING",
      entityId: schoolId,
      summary: "Updated weekly gate timing",
      metadata: { days: input.days },
    })
  })

  return getGateTimings(schoolId)
}

export async function saveGateDailyTiming(
  date: string,
  input: SaveGateDailyTimingInput,
  schoolId: string,
  actor: AuthUser,
): Promise<GateEffectiveTimingDto> {
  const parsed = requireDate(date)
  assertValidWindow(input)
  const note = input.note?.trim() ? input.note.trim() : null
  const prisma = await requirePrisma()
  const auditActor = await resolveAuditActor(prisma, schoolId, actor)

  await prisma.$transaction(async (tx) => {
    await tx.gateDailyTiming.upsert({
      where: { schoolId_date: { schoolId, date: parsed } },
      create: {
        schoolId,
        date: parsed,
        isSchoolDay: input.isSchoolDay,
        entryStart: input.entryStart,
        entryEnd: input.entryEnd,
        exitStart: input.exitStart,
        exitEnd: input.exitEnd,
        note,
        updatedByUserId: actor.id,
      },
      update: {
        isSchoolDay: input.isSchoolDay,
        entryStart: input.entryStart,
        entryEnd: input.entryEnd,
        exitStart: input.exitStart,
        exitEnd: input.exitEnd,
        note,
        updatedByUserId: actor.id,
      },
    })
    await recordAudit(tx, {
      schoolId,
      actorId: auditActor.id,
      actorName: auditActor.name,
      actorRole: auditActor.role,
      actorEmail: auditActor.email,
      action: "UPDATE",
      entityType: "GATE_TIMING",
      entityId: schoolId,
      summary: `Set daily gate timing for ${date}`,
      metadata: { date, ...input, note },
    })
  })

  return getEffectiveGateTiming(date, schoolId)
}

type DbClient = PrismaClient | Prisma.TransactionClient

async function readLateGraceMinutes(client: DbClient, schoolId: string): Promise<number> {
  const row = await client.schoolSetting.findUnique({
    where: { schoolId_key: { schoolId, key: "attendanceLateGraceMinutes" } },
    select: { value: true },
  })
  const parsed = Number(row?.value ?? GATE_DEFAULT_LATE_GRACE_MINUTES)
  if (!Number.isFinite(parsed)) return GATE_DEFAULT_LATE_GRACE_MINUTES
  return Math.min(120, Math.max(0, Math.trunc(parsed)))
}

interface StudentPlacement {
  enrollmentId: string
  academicSessionId: string
  classId: string
  sectionId: string | null
  className: string | null
  sectionName: string | null
}

/**
 * Finds the student's placement covering the scan date. Uses the enrollment
 * period when present, otherwise falls back to the active-session enrollment
 * for schools whose legacy data has no placement periods yet.
 */
async function findStudentPlacement(
  client: DbClient,
  schoolId: string,
  studentId: string,
  gateDate: Date,
): Promise<StudentPlacement | null> {
  const period = await client.studentEnrollmentPeriod.findFirst({
    where: {
      schoolId,
      studentId,
      effectiveFrom: { lte: gateDate },
      OR: [{ effectiveTo: null }, { effectiveTo: { gt: gateDate } }],
    },
    orderBy: { effectiveFrom: "desc" },
    select: {
      enrollmentId: true,
      academicSessionId: true,
      classId: true,
      sectionId: true,
      class: { select: { name: true } },
      section: { select: { name: true } },
    },
  })
  if (period) {
    return {
      enrollmentId: period.enrollmentId,
      academicSessionId: period.academicSessionId,
      classId: period.classId,
      sectionId: period.sectionId,
      className: period.class.name,
      sectionName: period.section?.name ?? null,
    }
  }

  const enrollment = await client.studentEnrollment.findFirst({
    where: { studentId, academicSession: { schoolId, status: "ACTIVE" } },
    orderBy: { academicSession: { startDate: "desc" } },
    select: {
      id: true,
      academicSessionId: true,
      classId: true,
      sectionId: true,
      class: { select: { name: true } },
      section: { select: { name: true } },
    },
  })
  if (!enrollment) return null
  return {
    enrollmentId: enrollment.id,
    academicSessionId: enrollment.academicSessionId,
    classId: enrollment.classId,
    sectionId: enrollment.sectionId,
    className: enrollment.class.name,
    sectionName: enrollment.section?.name ?? null,
  }
}

function scanMessage(
  result: GateScanResultValue,
  direction: GateScanDirectionValue,
  attendanceStatus: GateAttendanceStatusValue | null,
): string {
  switch (result) {
    case "ACCEPTED":
      if (direction === "ENTRY") {
        return attendanceStatus === "LATE" ? "Entry recorded (late)" : "Entry OK"
      }
      return "Exit OK"
    case "DUPLICATE":
      return "Duplicate scan ignored (within 2 minutes)"
    case "OUTSIDE_WINDOW":
      return "Outside gate timing — scan recorded"
    case "NON_SCHOOL_DAY":
      return "Not a school day — scan recorded"
    case "UNKNOWN_CARD":
      return "Unknown card — not recognised"
    case "REVOKED_CARD":
      return "Card is cancelled — visit the office"
    case "INACTIVE_STUDENT":
      return "Student is not active"
  }
}

async function saveScanRecord(
  client: DbClient,
  data: {
    schoolId: string
    deviceId: string
    studentId: string | null
    cardId: string | null
    cardNumber: string | null
    result: GateScanResultValue
    direction: GateScanDirectionValue
    attendanceStatus: GateAttendanceStatusValue | null
    gateDate: Date
    gateTime: string
    occurredAt: Date
  },
): Promise<string> {
  const row = await client.gateScan.create({ data, select: { id: true } })
  return row.id
}

export async function getGateKioskStatus(
  query: GateKioskStatusQuery,
  device: GateDeviceContext,
): Promise<GateKioskStatusDto> {
  const prisma = await requirePrisma()
  const date = query.date ?? formatLocalGateDate(new Date())
  const gateDate = requireDate(date)
  const [config, today, todayScanCount] = await Promise.all([
    prisma.gateConfig.findUnique({ where: { schoolId: device.schoolId }, select: { qrEnabled: true } }),
    getEffectiveGateTiming(date, device.schoolId),
    prisma.gateScan.count({ where: { schoolId: device.schoolId, gateDate } }),
  ])
  return {
    schoolName: device.schoolName,
    deviceName: device.deviceName,
    qrEnabled: config?.qrEnabled ?? false,
    today,
    todayScanCount,
    serverTime: new Date().toISOString(),
  }
}

export async function recordGateScan(
  input: GateScanInput,
  device: GateDeviceContext,
): Promise<GateScanResponseDto> {
  const prisma = await requirePrisma()
  const config = await prisma.gateConfig.findUnique({
    where: { schoolId: device.schoolId },
    select: { qrEnabled: true },
  })
  if (!config?.qrEnabled) {
    throw forbiddenError("QR gate attendance is disabled for this school")
  }

  const now = new Date()
  const localDate = input.localDate ?? formatLocalGateDate(now)
  const localTime = input.localTime ?? formatLocalGateTime(now)
  const gateDate = parseGateDate(localDate)
  if (!gateDate) throw badRequestError("localDate must be a valid YYYY-MM-DD value")
  const occurredAt = gateWallClockInstant(localDate, localTime)

  const baseScan = {
    schoolId: device.schoolId,
    deviceId: device.deviceId,
    gateDate,
    gateTime: localTime,
    occurredAt,
  }

  const token = input.cardToken.trim()
  const card = isCardTokenFormat(token)
    ? await prisma.studentCard.findUnique({
        where: { token },
        select: {
          id: true,
          schoolId: true,
          cardNumber: true,
          status: true,
          student: {
            select: {
              id: true,
              schoolId: true,
              firstName: true,
              middleName: true,
              lastName: true,
              admissionNumber: true,
              status: true,
            },
          },
        },
      })
    : null

  if (!card || card.schoolId !== device.schoolId || card.student.schoolId !== device.schoolId) {
    await saveScanRecord(prisma, {
      ...baseScan,
      studentId: null,
      cardId: null,
      cardNumber: null,
      result: "UNKNOWN_CARD",
      direction: "NONE",
      attendanceStatus: null,
    })
    return {
      result: "UNKNOWN_CARD",
      message: scanMessage("UNKNOWN_CARD", "NONE", null),
      direction: "NONE",
      attendanceStatus: null,
      attendanceUpdated: false,
      student: null,
      cardNumber: null,
      gateDate: localDate,
      gateTime: localTime,
    }
  }

  const studentName = [card.student.firstName, card.student.middleName, card.student.lastName]
    .filter(Boolean)
    .join(" ")

  const unrecognisedResult: GateScanResultValue | null =
    card.status !== "ACTIVE"
      ? "REVOKED_CARD"
      : card.student.status !== "ACTIVE"
        ? "INACTIVE_STUDENT"
        : null
  if (unrecognisedResult) {
    const placement = await findStudentPlacement(prisma, device.schoolId, card.student.id, gateDate)
    await saveScanRecord(prisma, {
      ...baseScan,
      studentId: card.student.id,
      cardId: card.id,
      cardNumber: card.cardNumber,
      result: unrecognisedResult,
      direction: "NONE",
      attendanceStatus: null,
    })
    const student: GateScanStudentDto = {
      id: card.student.id,
      name: studentName,
      admissionNumber: card.student.admissionNumber,
      className: placement?.className ?? null,
      sectionName: placement?.sectionName ?? null,
    }
    return {
      result: unrecognisedResult,
      message: scanMessage(unrecognisedResult, "NONE", null),
      direction: "NONE",
      attendanceStatus: null,
      attendanceUpdated: false,
      student,
      cardNumber: card.cardNumber,
      gateDate: localDate,
      gateTime: localTime,
    }
  }

  const placement = await findStudentPlacement(prisma, device.schoolId, card.student.id, gateDate)
  const student: GateScanStudentDto = {
    id: card.student.id,
    name: studentName,
    admissionNumber: card.student.admissionNumber,
    className: placement?.className ?? null,
    sectionName: placement?.sectionName ?? null,
  }

  const latestScan = await prisma.gateScan.findFirst({
    where: { schoolId: device.schoolId, studentId: card.student.id },
    orderBy: { occurredAt: "desc" },
    select: { occurredAt: true },
  })
  if (isDuplicateGateScan(latestScan?.occurredAt ?? null, occurredAt)) {
    await saveScanRecord(prisma, {
      ...baseScan,
      studentId: card.student.id,
      cardId: card.id,
      cardNumber: card.cardNumber,
      result: "DUPLICATE",
      direction: "NONE",
      attendanceStatus: null,
    })
    return {
      result: "DUPLICATE",
      message: scanMessage("DUPLICATE", "NONE", null),
      direction: "NONE",
      attendanceStatus: null,
      attendanceUpdated: false,
      student,
      cardNumber: card.cardNumber,
      gateDate: localDate,
      gateTime: localTime,
    }
  }

  const [effective, lateGraceMinutes] = await Promise.all([
    getEffectiveGateTiming(localDate, device.schoolId),
    readLateGraceMinutes(prisma, device.schoolId),
  ])
  const evaluation = evaluateGateScanTime(effective, localTime, lateGraceMinutes)

  let attendanceStatus: GateAttendanceStatusValue | null = null
  let attendanceUpdated = false

  if (evaluation.direction === "ENTRY" && evaluation.attendanceStatus && placement) {
    const entryStatus = evaluation.attendanceStatus
    const outcome = await prisma.$transaction(async (tx) => {
      await lockSessionForUpdate(tx, {
        schoolId: device.schoolId,
        academicSessionId: placement.academicSessionId,
      })
      // A submitted or verified register is immutable: record the gate scan but
      // never write attendance behind a locked register.
      const lockedRegister = await tx.attendanceRegister.findFirst({
        where: {
          schoolId: device.schoolId,
          academicSessionId: placement.academicSessionId,
          classId: placement.classId,
          date: gateDate,
          scopeKey: { in: [deriveScopeKey(placement.sectionId), CLASS_SCOPE_KEY] },
          status: { in: ["SUBMITTED", "VERIFIED"] },
        },
        select: { id: true },
      })

      let status: GateAttendanceStatusValue | null = null
      let updated = false
      if (!lockedRegister) {
        const existing = await tx.attendanceRecord.findFirst({
          where: { schoolId: device.schoolId, enrollmentId: placement.enrollmentId, date: gateDate },
          select: { status: true },
        })
        if (existing) {
          status = existing.status
        } else {
          await tx.attendanceRecord.create({
            data: {
              schoolId: device.schoolId,
              academicSessionId: placement.academicSessionId,
              classId: placement.classId,
              sectionId: placement.sectionId,
              date: gateDate,
              studentId: card.student.id,
              enrollmentId: placement.enrollmentId,
              status: entryStatus,
              note: `Gate scan ${card.cardNumber}`,
              markedBy: null,
            },
          })
          status = entryStatus
          updated = true
        }
      }

      await saveScanRecord(tx, {
        ...baseScan,
        studentId: card.student.id,
        cardId: card.id,
        cardNumber: card.cardNumber,
        result: evaluation.result,
        direction: evaluation.direction,
        attendanceStatus: status,
      })
      return { status, updated }
    })
    attendanceStatus = outcome.status
    attendanceUpdated = outcome.updated
  } else {
    await saveScanRecord(prisma, {
      ...baseScan,
      studentId: card.student.id,
      cardId: card.id,
      cardNumber: card.cardNumber,
      result: evaluation.result,
      direction: evaluation.direction,
      attendanceStatus: null,
    })
  }

  return {
    result: evaluation.result,
    message: scanMessage(evaluation.result, evaluation.direction, attendanceStatus),
    direction: evaluation.direction,
    attendanceStatus,
    attendanceUpdated,
    student,
    cardNumber: card.cardNumber,
    gateDate: localDate,
    gateTime: localTime,
  }
}

export async function listGateScans(
  query: ListGateScansQuery,
  schoolId: string,
): Promise<GateScanListResult> {
  const prisma = await requirePrisma()
  const page = query.page ?? 1
  const pageSize = query.pageSize ?? 20
  const where: Prisma.GateScanWhereInput = { schoolId }
  if (query.date) where.gateDate = requireDate(query.date)
  const search = query.search?.trim()
  if (search) {
    where.OR = [
      { cardNumber: { contains: search, mode: "insensitive" } },
      {
        student: {
          is: {
            OR: [
              { firstName: { contains: search, mode: "insensitive" } },
              { middleName: { contains: search, mode: "insensitive" } },
              { lastName: { contains: search, mode: "insensitive" } },
              { admissionNumber: { contains: search, mode: "insensitive" } },
            ],
          },
        },
      },
    ]
  }

  const [total, rows] = await prisma.$transaction([
    prisma.gateScan.count({ where }),
    prisma.gateScan.findMany({
      where,
      include: {
        device: { select: { name: true } },
        student: {
          select: {
            id: true,
            firstName: true,
            middleName: true,
            lastName: true,
            admissionNumber: true,
          },
        },
      },
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ])

  const items: GateScanListItem[] = rows.map((row) => ({
    id: row.id,
    gateDate: formatGateDate(row.gateDate),
    gateTime: row.gateTime,
    result: row.result,
    direction: row.direction,
    attendanceStatus: row.attendanceStatus,
    cardNumber: row.cardNumber,
    deviceName: row.device.name,
    occurredAt: row.occurredAt.toISOString(),
    student: row.student
      ? {
          id: row.student.id,
          name: [row.student.firstName, row.student.middleName, row.student.lastName]
            .filter(Boolean)
            .join(" "),
          admissionNumber: row.student.admissionNumber,
          className: null,
          sectionName: null,
        }
      : null,
  }))

  return {
    items,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  }
}

export async function deleteGateDailyTiming(
  date: string,
  schoolId: string,
  actor: AuthUser,
): Promise<GateEffectiveTimingDto> {
  const parsed = requireDate(date)
  const prisma = await requirePrisma()
  const existing = await prisma.gateDailyTiming.findUnique({
    where: { schoolId_date: { schoolId, date: parsed } },
    select: { id: true },
  })
  if (existing) {
    const auditActor = await resolveAuditActor(prisma, schoolId, actor)
    await prisma.$transaction(async (tx) => {
      await tx.gateDailyTiming.delete({ where: { id: existing.id } })
      await recordAudit(tx, {
        schoolId,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRole: auditActor.role,
        actorEmail: auditActor.email,
        action: "DELETE",
        entityType: "GATE_TIMING",
        entityId: schoolId,
        summary: `Removed daily gate timing override for ${date}`,
        metadata: { date },
      })
    })
  }
  return getEffectiveGateTiming(formatGateDate(parsed), schoolId)
}
