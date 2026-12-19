// DB-backed loader for the attendance validity engine. It reads only the
// attendance/calendar/placement tables and delegates every rule to the pure
// engine in attendance-validity.rules.ts.

import type { Prisma } from "@prisma/client"
import { getPrisma } from "../../lib/database.js"
import { badRequestError, notFoundError, serviceUnavailableError } from "../../lib/ApiError.js"
import { isAcademicSessionEnded } from "../report-cards/report-card.session.js"
import { computeAttendanceValidity } from "./attendance-validity.rules.js"
import type {
  AttendanceCalendarDayInput,
  AttendancePlacementPeriodInput,
  AttendanceRecordInput,
  AttendanceRegisterInput,
  AttendanceValidityResult,
} from "./attendance-validity.types.js"

type PrismaClient = NonNullable<Awaited<ReturnType<typeof getPrisma>>>
type AttendanceValidityClient = Pick<
  Prisma.TransactionClient,
  | "student"
  | "academicSession"
  | "studentEnrollmentPeriod"
  | "academicCalendar"
  | "calendarDay"
  | "attendanceRegister"
  | "attendanceRecord"
>

export interface StudentAttendanceValidityParams {
  schoolId: string
  studentId: string
  academicSessionId: string
}

export interface StudentAttendanceValidityResult extends AttendanceValidityResult {
  studentId: string
  academicSessionId: string
  /** Canonical `YYYY-MM-DD` end date of the session the window belongs to. */
  sessionEndDate: string
  /** True only on the first day after the session end date (UTC). */
  sessionEnded: boolean
}

function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10)
}

/**
 * Loads the student's session window, placement history, confirmed calendar,
 * attendance registers and attendance records, then evaluates the deterministic
 * §9/§10 rules. Usable with either the Prisma client or an interactive
 * transaction client.
 */
export async function getStudentAttendanceValidity(
  client: AttendanceValidityClient,
  params: StudentAttendanceValidityParams,
): Promise<StudentAttendanceValidityResult> {
  const { schoolId, studentId, academicSessionId } = params

  const student = await client.student.findFirst({
    where: { id: studentId, schoolId },
    select: { id: true, admissionDate: true, leftAt: true },
  })
  if (!student) throw notFoundError("Student not found")

  const session = await client.academicSession.findFirst({
    where: { id: academicSessionId, schoolId },
    select: { id: true, startDate: true, endDate: true },
  })
  if (!session) throw badRequestError("Academic session not found")

  const sessionStart = dateOnly(session.startDate)
  const sessionEndDate = dateOnly(session.endDate)
  const sessionEnd = sessionEndDate
  const admissionDate = dateOnly(student.admissionDate)
  const leftAt = student.leftAt ? dateOnly(student.leftAt) : null

  const baseStart = sessionStart > admissionDate ? sessionStart : admissionDate
  const baseEnd = leftAt !== null && leftAt < sessionEnd ? leftAt : sessionEnd

  const periods = await client.studentEnrollmentPeriod.findMany({
    where: { schoolId, studentId, academicSessionId },
    select: {
      id: true,
      enrollmentId: true,
      classId: true,
      sectionId: true,
      effectiveFrom: true,
      effectiveTo: true,
      confirmedAt: true,
    },
    orderBy: { effectiveFrom: "asc" },
  })

  // Only query dated rows when the base window is valid; the engine handles an
  // empty window as a blocker. When placements exist the effective window can
  // start at the first placement, so query from the wider base window.
  const rangeFilter =
    baseEnd >= baseStart
      ? { gte: new Date(`${baseStart}T00:00:00.000Z`), lte: new Date(`${baseEnd}T00:00:00.000Z`) }
      : undefined

  const [calendar, calendarDays, registers, records] = await Promise.all([
    client.academicCalendar.findFirst({
      where: { schoolId, academicSessionId },
      select: { workingWeekdays: true, confirmedAt: true },
    }),
    client.calendarDay.findMany({
      where: {
        schoolId,
        academicSessionId,
        ...(rangeFilter ? { date: rangeFilter } : {}),
      },
      select: {
        date: true,
        kind: true,
        instructionalValue: true,
        source: true,
        confirmedAt: true,
      },
    }),
    client.attendanceRegister.findMany({
      where: {
        schoolId,
        academicSessionId,
        ...(rangeFilter ? { date: rangeFilter } : {}),
      },
      select: { id: true, classId: true, sectionId: true, date: true, status: true },
    }),
    client.attendanceRecord.findMany({
      where: {
        schoolId,
        academicSessionId,
        studentId,
        ...(rangeFilter ? { date: rangeFilter } : {}),
      },
      select: { id: true, enrollmentId: true, date: true, status: true },
    }),
  ])

  const mappedPeriods: AttendancePlacementPeriodInput[] = periods.map((period) => ({
    id: period.id,
    enrollmentId: period.enrollmentId,
    classId: period.classId,
    sectionId: period.sectionId,
    effectiveFrom: dateOnly(period.effectiveFrom),
    effectiveTo: period.effectiveTo ? dateOnly(period.effectiveTo) : null,
    confirmedAt: period.confirmedAt ? period.confirmedAt.toISOString() : null,
  }))

  const mappedCalendarDays: AttendanceCalendarDayInput[] = calendarDays.map((day) => ({
    date: dateOnly(day.date),
    kind: day.kind,
    instructionalValue: day.instructionalValue.toString(),
    source: day.source,
    confirmedAt: day.confirmedAt ? day.confirmedAt.toISOString() : null,
  }))

  const mappedRegisters: AttendanceRegisterInput[] = registers.map((register) => ({
    id: register.id,
    classId: register.classId,
    sectionId: register.sectionId,
    date: dateOnly(register.date),
    status: register.status,
  }))

  const mappedRecords: AttendanceRecordInput[] = records.map((record) => ({
    id: record.id,
    enrollmentId: record.enrollmentId,
    date: dateOnly(record.date),
    status: record.status,
  }))

  const result = computeAttendanceValidity({
    sessionStart,
    sessionEnd,
    admissionDate,
    leftAt,
    calendar: calendar
      ? {
          workingWeekdays: calendar.workingWeekdays,
          confirmedAt: calendar.confirmedAt ? calendar.confirmedAt.toISOString() : null,
        }
      : null,
    calendarDays: mappedCalendarDays,
    periods: mappedPeriods,
    registers: mappedRegisters,
    records: mappedRecords,
  })

  return {
    studentId,
    academicSessionId,
    sessionEndDate,
    sessionEnded: isAcademicSessionEnded(sessionEndDate),
    ...result,
  }
}

async function requirePrisma(): Promise<PrismaClient> {
  const prisma = await getPrisma()
  if (!prisma) throw serviceUnavailableError("Database is not configured")
  return prisma
}

/** Public API entry point: tenant-scoped attendance validity for one student. */
export async function getAttendanceValidityForStudent(
  params: StudentAttendanceValidityParams,
): Promise<StudentAttendanceValidityResult> {
  const prisma = await requirePrisma()
  return getStudentAttendanceValidity(prisma, params)
}
