// Read-only DB loader for the attendance-readiness dashboard.
//
// Loads the session-scoped calendar, placement periods, registers and active
// student records once, then delegates all aggregation to the pure rules in
// attendance-readiness.rules.ts. This module never writes.

import type { Prisma } from "@prisma/client"
import { badRequestError, serviceUnavailableError } from "../../lib/ApiError.js"
import { getPrisma } from "../../lib/database.js"
import type {
  AttendanceCalendarDayInput,
  AttendancePlacementPeriodInput,
  AttendanceRecordInput,
  AttendanceRegisterInput,
} from "./attendance-validity.types.js"
import {
  computeAttendanceReadiness,
  type AttendanceReadinessStudentInput,
} from "./attendance-readiness.rules.js"
import type { AttendanceReadinessResult } from "./attendance-readiness.types.js"
import { isAcademicSessionEnded, utcDateString } from "../report-cards/report-card.session.js"

type PrismaClient = NonNullable<Awaited<ReturnType<typeof getPrisma>>>
type ReadinessClient = Pick<
  Prisma.TransactionClient,
  | "academicSession"
  | "studentEnrollment"
  | "student"
  | "studentEnrollmentPeriod"
  | "academicCalendar"
  | "calendarDay"
  | "attendanceRegister"
  | "attendanceRecord"
  | "class"
  | "section"
>

export interface AttendanceReadinessParams {
  schoolId: string
  academicSessionId?: string
}

function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10)
}

async function resolveSession(client: ReadinessClient, params: AttendanceReadinessParams) {
  if (params.academicSessionId) {
    const session = await client.academicSession.findFirst({
      where: { id: params.academicSessionId, schoolId: params.schoolId },
      select: { id: true, name: true, startDate: true, endDate: true },
    })
    if (!session) throw badRequestError("Academic session not found")
    return session
  }
  const active = await client.academicSession.findFirst({
    where: { schoolId: params.schoolId, status: "ACTIVE" },
    select: { id: true, name: true, startDate: true, endDate: true },
    orderBy: { startDate: "desc" },
  })
  if (!active) throw badRequestError("No active academic session found")
  return active
}

export async function getAttendanceReadiness(
  client: ReadinessClient,
  params: AttendanceReadinessParams,
): Promise<AttendanceReadinessResult> {
  const session = await resolveSession(client, params)
  const schoolId = params.schoolId
  const academicSessionId = session.id

  const enrollments = await client.studentEnrollment.findMany({
    where: {
      academicSessionId,
      student: { schoolId, status: "ACTIVE" },
    },
    select: {
      studentId: true,
      classId: true,
      sectionId: true,
    },
    orderBy: [{ classId: "asc" }, { sectionId: "asc" }, { studentId: "asc" }],
  })
  const studentIds = [...new Set(enrollments.map((enrollment) => enrollment.studentId))]

  const [students, classes, sections, periods, calendar, calendarDays, registers, records] =
    await Promise.all([
      client.student.findMany({
        where: { id: { in: studentIds }, schoolId },
        select: { id: true, admissionDate: true, leftAt: true },
      }),
      client.class.findMany({
        where: { schoolId },
        select: { id: true, name: true, sortOrder: true },
      }),
      client.section.findMany({
        where: { classId: { in: enrollments.map((enrollment) => enrollment.classId) } },
        select: { id: true, name: true },
      }),
      client.studentEnrollmentPeriod.findMany({
        where: { schoolId, academicSessionId, studentId: { in: studentIds } },
        select: {
          id: true,
          enrollmentId: true,
          studentId: true,
          classId: true,
          sectionId: true,
          effectiveFrom: true,
          effectiveTo: true,
          confirmedAt: true,
        },
        orderBy: { effectiveFrom: "asc" },
      }),
      client.academicCalendar.findFirst({
        where: { schoolId, academicSessionId },
        select: { workingWeekdays: true, confirmedAt: true },
      }),
      client.calendarDay.findMany({
        where: { schoolId, academicSessionId },
        select: {
          date: true,
          kind: true,
          instructionalValue: true,
          source: true,
          confirmedAt: true,
        },
      }),
      client.attendanceRegister.findMany({
        where: { schoolId, academicSessionId },
        select: { id: true, classId: true, sectionId: true, date: true, status: true },
      }),
      client.attendanceRecord.findMany({
        where: { schoolId, academicSessionId, studentId: { in: studentIds } },
        select: { id: true, studentId: true, enrollmentId: true, date: true, status: true },
      }),
    ])

  const studentById = new Map(students.map((student) => [student.id, student]))
  const classById = new Map(classes.map((cls) => [cls.id, cls]))
  const sectionById = new Map(sections.map((section) => [section.id, section]))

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

  const periodsByStudent = new Map<string, AttendancePlacementPeriodInput[]>()
  for (const period of periods) {
    const mapped: AttendancePlacementPeriodInput = {
      id: period.id,
      enrollmentId: period.enrollmentId,
      classId: period.classId,
      sectionId: period.sectionId,
      effectiveFrom: dateOnly(period.effectiveFrom),
      effectiveTo: period.effectiveTo ? dateOnly(period.effectiveTo) : null,
      confirmedAt: period.confirmedAt ? period.confirmedAt.toISOString() : null,
    }
    const list = periodsByStudent.get(period.studentId) ?? []
    list.push(mapped)
    periodsByStudent.set(period.studentId, list)
  }

  const recordsByStudent = new Map<string, AttendanceRecordInput[]>()
  for (const record of records) {
    // Attendance records are loaded by studentId, but the engine keys them by
    // enrollmentId, so keep the record's own enrollmentId intact.
    const mapped: AttendanceRecordInput = {
      id: record.id,
      enrollmentId: record.enrollmentId,
      date: dateOnly(record.date),
      status: record.status,
    }
    const list = recordsByStudent.get(record.studentId) ?? []
    list.push(mapped)
    recordsByStudent.set(record.studentId, list)
  }

  const readinessStudents: AttendanceReadinessStudentInput[] = []
  for (const enrollment of enrollments) {
    const student = studentById.get(enrollment.studentId)
    if (!student) continue
    const cls = classById.get(enrollment.classId)
    readinessStudents.push({
      studentId: enrollment.studentId,
      classId: enrollment.classId,
      sectionId: enrollment.sectionId,
      className: cls?.name ?? enrollment.classId,
      sectionName: enrollment.sectionId
        ? (sectionById.get(enrollment.sectionId)?.name ?? enrollment.sectionId)
        : null,
      classSortOrder: cls?.sortOrder ?? 0,
      admissionDate: dateOnly(student.admissionDate),
      leftAt: student.leftAt ? dateOnly(student.leftAt) : null,
      periods: periodsByStudent.get(enrollment.studentId) ?? [],
      records: recordsByStudent.get(enrollment.studentId) ?? [],
    })
  }

  const sessionStart = dateOnly(session.startDate)
  const sessionEnd = dateOnly(session.endDate)
  return computeAttendanceReadiness({
    academicSessionId,
    sessionName: session.name,
    sessionStart,
    sessionEnd,
    sessionEnded: isAcademicSessionEnded(sessionEnd),
    asOfDate: utcDateString(),
    calendar: calendar
      ? {
          workingWeekdays: calendar.workingWeekdays,
          confirmedAt: calendar.confirmedAt ? calendar.confirmedAt.toISOString() : null,
        }
      : null,
    calendarDays: mappedCalendarDays,
    registers: mappedRegisters,
    students: readinessStudents,
  })
}

async function requirePrisma(): Promise<PrismaClient> {
  const prisma = await getPrisma()
  if (!prisma) throw serviceUnavailableError("Database is not configured")
  return prisma
}

export async function getAttendanceReadinessForSchool(
  params: AttendanceReadinessParams,
): Promise<AttendanceReadinessResult> {
  const prisma = await requirePrisma()
  return getAttendanceReadiness(prisma, params)
}
