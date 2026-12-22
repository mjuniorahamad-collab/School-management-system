// Database-free tests for the read-only attendance-readiness aggregation.

import { describe, expect, it } from "vitest"
import { computeAttendanceReadiness } from "../src/modules/attendance/attendance-readiness.rules.js"
import type { AttendanceReadinessInput } from "../src/modules/attendance/attendance-readiness.rules.js"
import type {
  AttendancePlacementPeriodInput,
  AttendanceRecordInput,
  AttendanceRegisterInput,
} from "../src/modules/attendance/attendance-validity.types.js"

const CONFIRMED_AT = "2026-01-01T00:00:00.000Z"
const MON_FRI = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"]

function period(overrides: Partial<AttendancePlacementPeriodInput> = {}): AttendancePlacementPeriodInput {
  return {
    id: "period-1",
    enrollmentId: "enrollment-1",
    classId: "class-1",
    sectionId: "section-1",
    effectiveFrom: "2026-06-01",
    effectiveTo: null,
    confirmedAt: CONFIRMED_AT,
    ...overrides,
  }
}

function register(
  date: string,
  status: AttendanceRegisterInput["status"] = "VERIFIED",
): AttendanceRegisterInput {
  return { id: `reg-${date}`, classId: "class-1", sectionId: "section-1", date, status }
}

function record(date: string, enrollmentId: string, status: AttendanceRecordInput["status"] = "PRESENT"): AttendanceRecordInput {
  return { id: `rec-${enrollmentId}-${date}`, enrollmentId, date, status }
}

function baseInput(overrides: Partial<AttendanceReadinessInput> = {}): AttendanceReadinessInput {
  return {
    academicSessionId: "session-1",
    sessionName: "Test Session",
    sessionStart: "2026-06-01",
    sessionEnd: "2026-06-03",
    sessionEnded: true,
    asOfDate: "2026-06-02",
    calendar: { workingWeekdays: MON_FRI, confirmedAt: CONFIRMED_AT },
    calendarDays: [],
    registers: [register("2026-06-01"), register("2026-06-02"), register("2026-06-03")],
    students: [],
    ...overrides,
  }
}

describe("computeAttendanceReadiness", () => {
  it("aggregates unconfirmed placements and pending registers by class, section and date", () => {
    const result = computeAttendanceReadiness(
      baseInput({
        students: [
          {
            studentId: "student-a",
            classId: "class-1",
            sectionId: "section-1",
            className: "Grade 5",
            sectionName: "A",
            classSortOrder: 5,
            admissionDate: "2026-06-01",
            leftAt: null,
            periods: [period()],
            records: [
              record("2026-06-01", "enrollment-1"),
              record("2026-06-02", "enrollment-1"),
              record("2026-06-03", "enrollment-1"),
            ],
          },
          {
            studentId: "student-b",
            classId: "class-1",
            sectionId: "section-1",
            className: "Grade 5",
            sectionName: "A",
            classSortOrder: 5,
            admissionDate: "2026-06-01",
            leftAt: null,
            periods: [
              period({
                id: "period-2",
                enrollmentId: "enrollment-2",
                confirmedAt: null,
              }),
            ],
            records: [record("2026-06-01", "enrollment-2")],
          },
        ],
      }),
    )

    expect(result.totals).toMatchObject({
      activeStudents: 2,
      blockedStudents: 1,
      blockedStudentsPastDue: 1,
      blockedStudentsFuture: 1,
      totalPlacementPeriods: 2,
      confirmedPlacementPeriods: 1,
      unconfirmedPlacementPeriods: 1,
      unconfirmedPlacementStudents: 1,
      pendingRegisterStudents: 1,
      pendingRegisterStudentsPastDue: 1,
      pendingRegisterStudentsFuture: 1,
      pendingPlacementDates: 3,
      pendingRegisterDates: 2,
      pendingRegisterDatesPastDue: 1,
      pendingRegisterDatesFuture: 1,
      pendingPastDueDates: 2,
      pendingFutureDates: 1,
    })

    expect(result.groups).toHaveLength(1)
    const group = result.groups[0]
    expect(group).toMatchObject({
      classId: "class-1",
      className: "Grade 5",
      sectionId: "section-1",
      sectionName: "A",
      studentCount: 2,
      blockedStudents: 1,
      blockedStudentsPastDue: 1,
      blockedStudentsFuture: 1,
      pendingRegisterStudentsPastDue: 1,
      pendingRegisterStudentsFuture: 1,
      placementPeriods: { total: 2, confirmed: 1, unconfirmed: 1, unconfirmedStudents: 1 },
      blockedStudentsByKind: {
        total: { placement: 1, register: 1, other: 0 },
        pastDue: { placement: 1, register: 1, other: 0 },
        future: { placement: 1, register: 1, other: 0 },
      },
      pendingDates: {
        total: 3,
        pastDue: 2,
        future: 1,
        placement: 3,
        register: 2,
        registerPastDue: 1,
        registerFuture: 1,
        other: 0,
        first: "2026-06-01",
        last: "2026-06-03",
      },
    })
    expect(group.months).toEqual([
      {
        month: "2026-06",
        pendingDateCount: 3,
        placementDateCount: 3,
        registerDateCount: 2,
        otherDateCount: 0,
      },
    ])
    expect(group.dates).toEqual([
      {
        date: "2026-06-01",
        unconfirmedPlacementStudents: 1,
        pendingRegisterStudents: 0,
        otherBlockerStudents: 0,
        pendingRegisterStatus: null,
      },
      {
        date: "2026-06-02",
        unconfirmedPlacementStudents: 1,
        pendingRegisterStudents: 1,
        otherBlockerStudents: 0,
        pendingRegisterStatus: "RECORD_ISSUE",
      },
      {
        date: "2026-06-03",
        unconfirmedPlacementStudents: 1,
        pendingRegisterStudents: 1,
        otherBlockerStudents: 0,
        pendingRegisterStatus: "RECORD_ISSUE",
      },
    ])
  })

  it("reports a ready group with no pending dates", () => {
    const result = computeAttendanceReadiness(
      baseInput({
        students: [
          {
            studentId: "student-a",
            classId: "class-1",
            sectionId: "section-1",
            className: "Grade 5",
            sectionName: "A",
            classSortOrder: 5,
            admissionDate: "2026-06-01",
            leftAt: null,
            periods: [period()],
            records: [
              record("2026-06-01", "enrollment-1"),
              record("2026-06-02", "enrollment-1"),
              record("2026-06-03", "enrollment-1"),
            ],
          },
        ],
      }),
    )

    expect(result.totals).toMatchObject({
      activeStudents: 1,
      blockedStudents: 0,
      blockedStudentsPastDue: 0,
      blockedStudentsFuture: 0,
      pendingRegisterStudentsPastDue: 0,
      pendingRegisterStudentsFuture: 0,
      pendingPlacementDates: 0,
      pendingRegisterDates: 0,
      pendingRegisterDatesPastDue: 0,
      pendingRegisterDatesFuture: 0,
      pendingPastDueDates: 0,
      pendingFutureDates: 0,
    })
    expect(result.groups[0].dates).toEqual([])
    expect(result.groups[0].months).toEqual([])
    expect(result.groups[0].pendingDates).toMatchObject({ total: 0, first: null, last: null })
  })

  it("splits up-to-today and future blocker counts for students and registers", () => {
    const result = computeAttendanceReadiness(
      baseInput({
        students: [
          {
            studentId: "past-due-student",
            classId: "class-1",
            sectionId: "section-1",
            className: "Grade 5",
            sectionName: "A",
            classSortOrder: 5,
            admissionDate: "2026-06-01",
            leftAt: "2026-06-02",
            periods: [period()],
            records: [record("2026-06-01", "enrollment-1")],
          },
          {
            studentId: "future-student",
            classId: "class-1",
            sectionId: "section-1",
            className: "Grade 5",
            sectionName: "A",
            classSortOrder: 5,
            admissionDate: "2026-06-03",
            leftAt: null,
            periods: [
              period({
                id: "period-2",
                enrollmentId: "enrollment-2",
                effectiveFrom: "2026-06-03",
                confirmedAt: null,
              }),
            ],
            records: [],
          },
        ],
      }),
    )

    expect(result.totals).toMatchObject({
      activeStudents: 2,
      blockedStudents: 2,
      blockedStudentsPastDue: 1,
      blockedStudentsFuture: 1,
      pendingRegisterStudents: 2,
      pendingRegisterStudentsPastDue: 1,
      pendingRegisterStudentsFuture: 1,
      pendingRegisterDatesPastDue: 1,
      pendingRegisterDatesFuture: 1,
      pendingPastDueDates: 1,
      pendingFutureDates: 1,
    })
    expect(result.groups[0]).toMatchObject({
      blockedStudentsPastDue: 1,
      blockedStudentsFuture: 1,
      pendingRegisterStudentsPastDue: 1,
      pendingRegisterStudentsFuture: 1,
      blockedStudentsByKind: {
        total: { placement: 1, register: 2, other: 0 },
        pastDue: { placement: 0, register: 1, other: 0 },
        future: { placement: 1, register: 1, other: 0 },
      },
    })
  })

  it("labels pending register dates with an action status", () => {
    const result = computeAttendanceReadiness(
      baseInput({
        sessionEnd: "2026-06-04",
        asOfDate: "2026-06-04",
        registers: [
          register("2026-06-02", "OPEN"),
          register("2026-06-03", "SUBMITTED"),
          register("2026-06-04", "VERIFIED"),
        ],
        students: [
          {
            studentId: "student-a",
            classId: "class-1",
            sectionId: "section-1",
            className: "Grade 5",
            sectionName: "A",
            classSortOrder: 5,
            admissionDate: "2026-06-01",
            leftAt: null,
            periods: [period()],
            records: [
              record("2026-06-01", "enrollment-1"),
              record("2026-06-02", "enrollment-1"),
              record("2026-06-03", "enrollment-1"),
            ],
          },
        ],
      }),
    )

    const statusByDate = Object.fromEntries(
      result.groups[0].dates.map((row) => [row.date, row.pendingRegisterStatus]),
    )
    expect(statusByDate).toEqual({
      "2026-06-01": "MISSING",
      "2026-06-02": "OPEN",
      "2026-06-03": "SUBMITTED",
      "2026-06-04": "RECORD_ISSUE",
    })
    expect(result.totals.pendingRegisterDates).toBe(4)
  })
})
