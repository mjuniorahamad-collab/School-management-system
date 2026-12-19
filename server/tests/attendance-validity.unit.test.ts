// Database-free tests for the attendance percentage + blocking engine
// (docs/academic-calendar.md §9 and §10).

import { describe, expect, it } from "vitest"
import { computeAttendanceValidity } from "../src/modules/attendance/attendance-validity.rules.js"
import type {
  AttendanceCalendarDayInput,
  AttendancePlacementPeriodInput,
  AttendanceRecordInput,
  AttendanceRegisterInput,
  AttendanceValidityInput,
} from "../src/modules/attendance/attendance-validity.types.js"

const CONFIRMED_AT = "2026-01-01T00:00:00.000Z"
const MON_FRI = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"]

function period(overrides: Partial<AttendancePlacementPeriodInput> = {}): AttendancePlacementPeriodInput {
  return {
    id: "period-1",
    enrollmentId: "enrollment-1",
    classId: "class-1",
    sectionId: null,
    effectiveFrom: "2026-06-01",
    effectiveTo: null,
    confirmedAt: CONFIRMED_AT,
    ...overrides,
  }
}

function register(date: string, status: AttendanceRegisterInput["status"] = "VERIFIED"): AttendanceRegisterInput {
  return { id: `reg-${date}`, classId: "class-1", sectionId: null, date, status }
}

function record(
  date: string,
  status: AttendanceRecordInput["status"],
  enrollmentId = "enrollment-1",
): AttendanceRecordInput {
  return { id: `rec-${date}`, enrollmentId, date, status }
}

function baseInput(overrides: Partial<AttendanceValidityInput> = {}): AttendanceValidityInput {
  return {
    sessionStart: "2026-06-01",
    sessionEnd: "2026-06-05",
    admissionDate: "2026-06-01",
    leftAt: null,
    calendar: { workingWeekdays: MON_FRI, confirmedAt: CONFIRMED_AT },
    calendarDays: [],
    periods: [period()],
    registers: [
      register("2026-06-01"),
      register("2026-06-02"),
      register("2026-06-03"),
      register("2026-06-04"),
      register("2026-06-05"),
    ],
    records: [
      record("2026-06-01", "PRESENT"),
      record("2026-06-02", "PRESENT"),
      record("2026-06-03", "PRESENT"),
      record("2026-06-04", "PRESENT"),
      record("2026-06-05", "PRESENT"),
    ],
    ...overrides,
  }
}

describe("computeAttendanceValidity — percentage formula (§9)", () => {
  it("weights full/half days and credits PRESENT and LATE equally while reporting statuses separately", () => {
    const calendarDays: AttendanceCalendarDayInput[] = [
      { date: "2026-06-02", kind: "INSTRUCTIONAL", instructionalValue: "0.50", source: "AUTHORED", confirmedAt: null },
      { date: "2026-06-03", kind: "INSTRUCTIONAL", instructionalValue: "1.00", source: "SEEDED", confirmedAt: CONFIRMED_AT },
      { date: "2026-06-04", kind: "NON_INSTRUCTIONAL", instructionalValue: "0.00", source: "AUTHORED", confirmedAt: null },
    ]
    const result = computeAttendanceValidity({
      sessionStart: "2026-06-01",
      sessionEnd: "2026-06-04",
      admissionDate: "2026-06-01",
      leftAt: null,
      calendar: { workingWeekdays: MON_FRI, confirmedAt: CONFIRMED_AT },
      calendarDays,
      periods: [period()],
      registers: [register("2026-06-01"), register("2026-06-02"), register("2026-06-03")],
      records: [
        record("2026-06-01", "PRESENT"),
        record("2026-06-02", "LATE"),
        record("2026-06-03", "ABSENT"),
      ],
    })

    expect(result.blocked).toBe(false)
    expect(result.blockers).toEqual([])
    // Units: full 2 + half 1 + full 2 = 5; earned: 2 + 1 + 0 = 3 → 60.00%.
    expect(result.totalWeightedUnits).toBe(5)
    expect(result.earnedWeightedUnits).toBe(3)
    expect(result.attendancePercentage).toBe("60.00")
    expect(result.attendancePercentageValue).toBe(60)
    expect(result.instructionalDays).toBe(3)
    expect(result.verifiedInstructionalDays).toBe(3)
    expect(result.presentDays).toBe(1)
    expect(result.lateDays).toBe(1)
    expect(result.absentDays).toBe(1)
  })

  it("never uses a minimum percentage: 0% is valid and not blocked", () => {
    const result = computeAttendanceValidity(
      baseInput({
        sessionStart: "2026-06-01",
        sessionEnd: "2026-06-01",
        registers: [register("2026-06-01")],
        records: [record("2026-06-01", "ABSENT")],
      }),
    )
    expect(result.blocked).toBe(false)
    expect(result.attendancePercentage).toBe("0.00")
  })

  it("bounds the window by admission date, leftAt and placement period", () => {
    const result = computeAttendanceValidity(
      baseInput({
        admissionDate: "2026-06-02",
        leftAt: "2026-06-04",
        periods: [period({ effectiveFrom: "2026-06-02", effectiveTo: "2026-06-05" })],
        registers: [
          register("2026-06-02"),
          register("2026-06-03"),
          register("2026-06-04"),
        ],
        records: [
          record("2026-06-02", "PRESENT"),
          record("2026-06-03", "ABSENT"),
          record("2026-06-04", "PRESENT"),
        ],
      }),
    )
    expect(result.windowStart).toBe("2026-06-02")
    expect(result.windowEnd).toBe("2026-06-04")
    expect(result.blocked).toBe(false)
    expect(result.instructionalDays).toBe(3)
    expect(result.attendancePercentage).toBe("66.67")
  })

  it("warns about a record on a non-instructional date and excludes it", () => {
    const calendarDays: AttendanceCalendarDayInput[] = [
      { date: "2026-06-02", kind: "NON_INSTRUCTIONAL", instructionalValue: "0.00", source: "AUTHORED", confirmedAt: null },
    ]
    const result = computeAttendanceValidity(
      baseInput({
        sessionStart: "2026-06-01",
        sessionEnd: "2026-06-02",
        calendarDays,
        registers: [register("2026-06-01")],
        records: [record("2026-06-01", "PRESENT"), record("2026-06-02", "ABSENT")],
      }),
    )
    expect(result.blocked).toBe(false)
    expect(result.attendancePercentage).toBe("100.00")
    expect(result.warnings).toEqual(["Attendance record exists on non-instructional date 2026-06-02"])
  })
})

describe("computeAttendanceValidity — deterministic blocking rule (§10)", () => {
  it("blocks when the calendar is unconfirmed on any date in the window", () => {
    const result = computeAttendanceValidity(
      baseInput({ calendar: { workingWeekdays: MON_FRI, confirmedAt: null } }),
    )
    expect(result.blocked).toBe(true)
    expect(result.attendancePercentage).toBeNull()
    expect(result.blockers.every((blocker) => blocker.code === "CALENDAR_DATE_UNKNOWN")).toBe(true)
    expect(result.blockers).toHaveLength(5)
  })

  it("falls back to the confirmed weekly pattern for an unconfirmed seeded override", () => {
    const calendarDays: AttendanceCalendarDayInput[] = [
      { date: "2026-06-01", kind: "NON_INSTRUCTIONAL", instructionalValue: "0.00", source: "SEEDED", confirmedAt: null },
    ]
    const result = computeAttendanceValidity(
      baseInput({
        sessionStart: "2026-06-01",
        sessionEnd: "2026-06-01",
        calendarDays,
        registers: [register("2026-06-01")],
        records: [record("2026-06-01", "PRESENT")],
      }),
    )
    expect(result.blocked).toBe(false)
    expect(result.instructionalDays).toBe(1)
    expect(result.attendancePercentage).toBe("100.00")
  })

  it("blocks on an unverified (OPEN/SUBMITTED) register and never infers absence", () => {
    const result = computeAttendanceValidity(
      baseInput({
        sessionStart: "2026-06-01",
        sessionEnd: "2026-06-01",
        registers: [register("2026-06-01", "SUBMITTED")],
        records: [],
      }),
    )
    expect(result.blocked).toBe(true)
    expect(result.attendancePercentage).toBeNull()
    expect(result.blockers.map((blocker) => blocker.code)).toEqual(["REGISTER_NOT_VERIFIED"])
    expect(result.instructionalDays).toBe(1)
    expect(result.verifiedInstructionalDays).toBe(0)
  })

  it("blocks when a VERIFIED register is missing the student's record", () => {
    const result = computeAttendanceValidity(
      baseInput({
        sessionStart: "2026-06-01",
        sessionEnd: "2026-06-01",
        registers: [register("2026-06-01", "VERIFIED")],
        records: [],
      }),
    )
    expect(result.blocked).toBe(true)
    expect(result.blockers.map((blocker) => blocker.code)).toEqual(["ATTENDANCE_RECORD_MISSING"])
  })

  it("blocks on an unconfirmed placement", () => {
    const result = computeAttendanceValidity(
      baseInput({
        sessionStart: "2026-06-01",
        sessionEnd: "2026-06-01",
        periods: [period({ confirmedAt: null })],
      }),
    )
    expect(result.blocked).toBe(true)
    expect(result.blockers.map((blocker) => blocker.code)).toEqual(["PLACEMENT_UNCONFIRMED"])
  })

  it("blocks on overlapping placements", () => {
    const result = computeAttendanceValidity(
      baseInput({
        sessionStart: "2026-06-01",
        sessionEnd: "2026-06-01",
        periods: [period(), period({ id: "period-2", enrollmentId: "enrollment-2" })],
      }),
    )
    expect(result.blocked).toBe(true)
    expect(result.blockers.map((blocker) => blocker.code)).toContain("PLACEMENT_OVERLAP")
  })

  it("blocks on a missing placement for any date in the window", () => {
    const result = computeAttendanceValidity(
      baseInput({
        sessionStart: "2026-06-01",
        sessionEnd: "2026-06-02",
        periods: [period({ effectiveFrom: "2026-06-01", effectiveTo: "2026-06-02" })],
        registers: [register("2026-06-01")],
        records: [record("2026-06-01", "PRESENT")],
      }),
    )
    expect(result.blocked).toBe(true)
    expect(result.blockers.map((blocker) => blocker.code)).toContain("PLACEMENT_MISSING")
  })

  it("blocks on a non-definitive record status (e.g. HOLIDAY) under a verified register", () => {
    const result = computeAttendanceValidity(
      baseInput({
        sessionStart: "2026-06-01",
        sessionEnd: "2026-06-01",
        records: [record("2026-06-01", "HOLIDAY")],
      }),
    )
    expect(result.blocked).toBe(true)
    expect(result.blockers.map((blocker) => blocker.code)).toEqual(["ATTENDANCE_RECORD_INVALID"])
  })
})
