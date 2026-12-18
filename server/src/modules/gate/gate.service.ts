import { Prisma } from "@prisma/client"
import { ApiError, badRequestError, notFoundError } from "../../lib/ApiError.js"
import { getPrisma } from "../../lib/database.js"
import type { AuthUser } from "../../types/auth.js"
import { recordAudit, resolveAuditActor } from "../audit-logs/audit-log.service.js"
import {
  defaultWeeklyTimings,
  formatGateDate,
  gateDeviceKeyHint,
  generateGateDeviceKey,
  hashGateDeviceKey,
  isValidGateWindow,
  parseGateDate,
  resolveEffectiveTiming,
  type GateWeeklyTimingInput,
  type GateWindow,
} from "./gate.rules.js"
import type {
  RegisterGateDeviceInput,
  SaveGateDailyTimingInput,
  SaveGateWeeklyTimingsInput,
  UpdateGateSettingsInput,
} from "./gate.schema.js"
import type {
  GateDeviceDto,
  GateDeviceStatusValue,
  GateEffectiveTimingDto,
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
