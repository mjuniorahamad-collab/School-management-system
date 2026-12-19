// Pure attendance percentage + blocking engine
// (docs/academic-calendar.md §9 and §10).
//
// Rules implemented verbatim:
//   - Window = max(session.start, admissionDate, period start) to
//     min(session.end, period end / leftAt), inclusive day range.
//   - Only authoritative INSTRUCTIONAL dates count; NON_INSTRUCTIONAL dates are
//     excluded. Weight = instructionalValue (1.0 full, 0.5 half).
//   - PRESENT and LATE earn full weight; ABSENT earns zero.
//   - A verified register (for the student's class/section placement, with
//     section-specific scope taking precedence over class scope) is required on
//     every instructional date, and the student must have exactly one definitive
//     PRESENT/ABSENT/LATE record on it.
//   - Any data-quality failure on any date blocks finalization: the percentage
//     is returned as null and the blockers are returned for the UI.
//   - No minimum percentage is applied. Low attendance is displayed, never used
//     to block report-card publication (§10).

import type {
  AttendanceBlocker,
  AttendanceBlockerCode,
  AttendanceCalendarDayInput,
  AttendancePlacementPeriodInput,
  AttendanceValidityInput,
  AttendanceValidityResult,
  DefinitiveAttendanceStatus,
} from "./attendance-validity.types.js"

const MS_PER_DAY = 24 * 60 * 60 * 1000

function parseDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`)
}

function formatDate(value: Date): string {
  return value.toISOString().slice(0, 10)
}

function minDate(a: string, b: string): string {
  return a < b ? a : b
}

function maxDate(a: string, b: string): string {
  return a > b ? a : b
}

function addDays(value: Date): Date {
  return new Date(value.getTime() + MS_PER_DAY)
}

function weekdayName(value: Date): string {
  return ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"][
    value.getUTCDay()
  ]!
}

function isAuthoritativeDay(day: AttendanceCalendarDayInput): boolean {
  return day.source === "AUTHORED" || day.confirmedAt !== null
}

interface ResolvedDay {
  status: "INSTRUCTIONAL" | "NON_INSTRUCTIONAL" | "UNKNOWN"
  /** Weighted units in half-days: full day = 2, half day = 1. */
  units: number
}

function resolveCalendarDay(
  dateValue: Date,
  calendar: AttendanceValidityInput["calendar"],
  override: AttendanceCalendarDayInput | undefined,
): ResolvedDay {
  if (override && isAuthoritativeDay(override)) {
    if (override.kind === "NON_INSTRUCTIONAL") return { status: "NON_INSTRUCTIONAL", units: 0 }
    const value = Number(override.instructionalValue)
    if (value === 1) return { status: "INSTRUCTIONAL", units: 2 }
    if (value === 0.5) return { status: "INSTRUCTIONAL", units: 1 }
    return { status: "UNKNOWN", units: 0 }
  }

  if (calendar && calendar.confirmedAt !== null) {
    const works = calendar.workingWeekdays.includes(weekdayName(dateValue))
    return works ? { status: "INSTRUCTIONAL", units: 2 } : { status: "NON_INSTRUCTIONAL", units: 0 }
  }

  // A calendar day override that is neither authored nor confirmed is not
  // authoritative, and without a confirmed calendar the date stays UNKNOWN.
  return { status: "UNKNOWN", units: 0 }
}

function periodCovers(period: AttendancePlacementPeriodInput, date: string): boolean {
  if (period.effectiveFrom > date) return false
  if (period.effectiveTo !== null && date >= period.effectiveTo) return false
  return true
}

function relevantRegisters(
  input: AttendanceValidityInput,
  date: string,
  period: AttendancePlacementPeriodInput,
) {
  const matching = input.registers.filter(
    (register) =>
      register.date === date &&
      register.classId === period.classId &&
      (period.sectionId === null
        ? register.sectionId === null
        : register.sectionId === period.sectionId),
  )
  if (period.sectionId !== null && matching.length === 0) {
    return input.registers.filter(
      (register) =>
        register.date === date &&
        register.classId === period.classId &&
        register.sectionId === null,
    )
  }
  return matching
}

function isDefinitiveStatus(status: string): status is DefinitiveAttendanceStatus {
  return status === "PRESENT" || status === "ABSENT" || status === "LATE"
}

export function computeAttendanceValidity(input: AttendanceValidityInput): AttendanceValidityResult {
  const blockers: AttendanceBlocker[] = []
  const warnings: string[] = []
  const addBlocker = (code: AttendanceBlockerCode, message: string, date: string | null) => {
    blockers.push({ code, message, date })
  }

  const baseStart = maxDate(input.sessionStart, input.admissionDate)
  const baseEnd = input.leftAt !== null ? minDate(input.sessionEnd, input.leftAt) : input.sessionEnd

  // The window spans from the first placement start (when placement exists) to
  // the last placement end, bounded by the session, admission and exit dates.
  let windowStart = baseStart
  let windowEnd = baseEnd
  if (input.periods.length > 0) {
    const earliestStart = input.periods
      .map((period) => period.effectiveFrom)
      .reduce((a, b) => minDate(a, b))
    windowStart = maxDate(baseStart, earliestStart)

    const hasOpenPeriod = input.periods.some((period) => period.effectiveTo === null)
    const latestEnd = hasOpenPeriod
      ? input.sessionEnd
      : input.periods
          .map((period) => period.effectiveTo ?? input.sessionEnd)
          .reduce((a, b) => maxDate(a, b))
    windowEnd = minDate(baseEnd, latestEnd)
  }

  if (windowEnd < windowStart) {
    addBlocker(
      "WINDOW_EMPTY",
      "The student has no attendance window in this academic session",
      null,
    )
    return {
      windowStart: windowStart <= windowEnd ? windowStart : null,
      windowEnd: windowStart <= windowEnd ? windowEnd : null,
      blocked: true,
      blockers,
      warnings,
      attendancePercentage: null,
      attendancePercentageValue: null,
      instructionalDays: 0,
      verifiedInstructionalDays: 0,
      presentDays: 0,
      lateDays: 0,
      absentDays: 0,
      totalWeightedUnits: 0,
      earnedWeightedUnits: 0,
    }
  }

  const dayByDate = new Map(input.calendarDays.map((day) => [day.date, day]))
  let instructionalDays = 0
  let verifiedInstructionalDays = 0
  let presentDays = 0
  let lateDays = 0
  let absentDays = 0
  let totalWeightedUnits = 0
  let earnedWeightedUnits = 0

  const endDate = parseDate(windowEnd)
  for (let cursor = parseDate(windowStart); cursor.getTime() <= endDate.getTime(); cursor = addDays(cursor)) {
    const date = formatDate(cursor)
    let dateBlocked = false
    const blockDate = (code: AttendanceBlockerCode, message: string) => {
      addBlocker(code, message, date)
      dateBlocked = true
    }

    const resolved = resolveCalendarDay(cursor, input.calendar, dayByDate.get(date))
    if (resolved.status === "UNKNOWN") {
      blockDate(
        "CALENDAR_DATE_UNKNOWN",
        `Attendance calendar is not confirmed for ${date}`,
      )
      continue
    }

    const coveringPeriods = input.periods.filter((period) => periodCovers(period, date))

    if (resolved.status === "NON_INSTRUCTIONAL") {
      // Non-instructional dates are excluded from the denominator. A record on
      // such a date is anomalous and surfaced as a warning, never counted.
      const hasRecord = input.records.some(
        (record) =>
          record.date === date &&
          (coveringPeriods.length === 0 ||
            coveringPeriods.some((period) => period.enrollmentId === record.enrollmentId)),
      )
      if (hasRecord) {
        warnings.push(`Attendance record exists on non-instructional date ${date}`)
      }
      continue
    }

    instructionalDays += 1
    const units = resolved.units

    if (coveringPeriods.length === 0) {
      blockDate("PLACEMENT_MISSING", `Placement history is missing for ${date}`)
    } else if (coveringPeriods.length > 1) {
      blockDate("PLACEMENT_OVERLAP", `Placement history overlaps on ${date}`)
    }
    if (coveringPeriods.some((period) => period.confirmedAt === null)) {
      blockDate("PLACEMENT_UNCONFIRMED", `Placement history is not confirmed for ${date}`)
    }

    // Without a single unambiguous placement the register/record cannot be
    // resolved for the date; the placement blocker above already blocks it.
    const period = coveringPeriods.length === 1 ? coveringPeriods[0]! : null
    if (!period) continue

    const registers = relevantRegisters(input, date, period)
    if (registers.length === 0) {
      blockDate("REGISTER_NOT_VERIFIED", `No attendance register exists for ${date}`)
    } else if (registers.length > 1) {
      blockDate("REGISTER_DUPLICATE", `Multiple attendance registers exist for ${date}`)
    } else if (registers[0]!.status !== "VERIFIED") {
      blockDate(
        "REGISTER_NOT_VERIFIED",
        `Attendance register for ${date} is not verified (${registers[0]!.status})`,
      )
    } else {
      const matchingRecords = input.records.filter(
        (record) => record.date === date && record.enrollmentId === period.enrollmentId,
      )
      if (matchingRecords.length === 0) {
        blockDate(
          "ATTENDANCE_RECORD_MISSING",
          `Verified register for ${date} is missing the student's attendance record`,
        )
      } else if (matchingRecords.length > 1) {
        blockDate(
          "ATTENDANCE_RECORD_DUPLICATE",
          `Multiple attendance records exist for the student on ${date}`,
        )
      } else {
        const status = matchingRecords[0]!.status
        if (!isDefinitiveStatus(status)) {
          blockDate(
            "ATTENDANCE_RECORD_INVALID",
            `Attendance record for ${date} has a non-definitive status (${status})`,
          )
        }
      }
    }

    if (dateBlocked) continue

    verifiedInstructionalDays += 1
    totalWeightedUnits += units
    const status = input.records.find(
      (record) => record.date === date && record.enrollmentId === period.enrollmentId,
    )!.status as DefinitiveAttendanceStatus
    if (status === "ABSENT") {
      absentDays += 1
    } else {
      earnedWeightedUnits += units
      if (status === "LATE") lateDays += 1
      else presentDays += 1
    }
  }

  const blocked = blockers.length > 0
  if (!blocked && instructionalDays === 0) {
    warnings.push("No instructional dates exist in this student's attendance window")
  }

  let attendancePercentageValue: number | null = null
  if (!blocked && totalWeightedUnits > 0) {
    // Integer half-day units keep the calculation exact; the rounded value is
    // capped at 100 because credit is always in [0, 1].
    const raw = (100 * earnedWeightedUnits) / totalWeightedUnits
    attendancePercentageValue = Math.min(100, Math.round(raw * 100) / 100)
  }

  return {
    windowStart,
    windowEnd,
    blocked,
    blockers,
    warnings,
    attendancePercentage:
      attendancePercentageValue === null ? null : attendancePercentageValue.toFixed(2),
    attendancePercentageValue,
    instructionalDays,
    verifiedInstructionalDays,
    presentDays,
    lateDays,
    absentDays,
    totalWeightedUnits,
    earnedWeightedUnits,
  }
}
