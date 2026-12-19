// Attendance percentage + blocking rule contracts (docs/academic-calendar.md §9, §10).
//
// These types are shared by the pure engine, the DB-backed service and the
// report-card snapshot. Dates are canonical `YYYY-MM-DD` strings in UTC.

export type AttendanceProvenance = "SEEDED" | "AUTHORED"
export type CalendarDayKindValue = "INSTRUCTIONAL" | "NON_INSTRUCTIONAL"
export type AttendanceRegisterStatusValue = "OPEN" | "SUBMITTED" | "VERIFIED"
export type DefinitiveAttendanceStatus = "PRESENT" | "ABSENT" | "LATE"

export interface AttendanceCalendarInput {
  workingWeekdays: readonly string[]
  confirmedAt: string | null
}

export interface AttendanceCalendarDayInput {
  date: string
  kind: CalendarDayKindValue
  /** Canonical decimal string (e.g. "1.00" or "0.50"). */
  instructionalValue: string
  source: AttendanceProvenance
  confirmedAt: string | null
}

export interface AttendancePlacementPeriodInput {
  id: string
  enrollmentId: string
  classId: string
  sectionId: string | null
  /** Inclusive start date. */
  effectiveFrom: string
  /** Exclusive end date; null means the open/current period. */
  effectiveTo: string | null
  confirmedAt: string | null
}

export interface AttendanceRegisterInput {
  id: string
  classId: string
  sectionId: string | null
  date: string
  status: AttendanceRegisterStatusValue
}

export interface AttendanceRecordInput {
  id: string
  enrollmentId: string
  date: string
  /** Prisma AttendanceStatus; only PRESENT/ABSENT/LATE are definitive. */
  status: string
}

export interface AttendanceValidityInput {
  sessionStart: string
  sessionEnd: string
  admissionDate: string
  leftAt: string | null
  calendar: AttendanceCalendarInput | null
  calendarDays: readonly AttendanceCalendarDayInput[]
  periods: readonly AttendancePlacementPeriodInput[]
  registers: readonly AttendanceRegisterInput[]
  records: readonly AttendanceRecordInput[]
}

export type AttendanceBlockerCode =
  | "WINDOW_EMPTY"
  | "PLACEMENT_MISSING"
  | "PLACEMENT_OVERLAP"
  | "PLACEMENT_UNCONFIRMED"
  | "CALENDAR_DATE_UNKNOWN"
  | "REGISTER_NOT_VERIFIED"
  | "REGISTER_DUPLICATE"
  | "ATTENDANCE_RECORD_MISSING"
  | "ATTENDANCE_RECORD_DUPLICATE"
  | "ATTENDANCE_RECORD_INVALID"

export interface AttendanceBlocker {
  code: AttendanceBlockerCode
  /** User-facing explanation; safe to show on the report-card screen. */
  message: string
  date: string | null
}

export interface AttendanceValidityResult {
  windowStart: string | null
  windowEnd: string | null
  blocked: boolean
  blockers: AttendanceBlocker[]
  warnings: string[]
  /** Canonical 2-decimal percentage, or null when blocked / no instructional days. */
  attendancePercentage: string | null
  attendancePercentageValue: number | null
  instructionalDays: number
  verifiedInstructionalDays: number
  presentDays: number
  lateDays: number
  absentDays: number
  /** Weighted units in half-days (full day = 2, half day = 1). */
  totalWeightedUnits: number
  earnedWeightedUnits: number
}
