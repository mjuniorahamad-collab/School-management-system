// Read-only attendance-readiness dashboard DTOs (server:
// server/src/modules/attendance/attendance-readiness.types.ts).

export type AttendanceReadinessRegisterActionStatus =
  | "MISSING"
  | "OPEN"
  | "SUBMITTED"
  | "RECORD_ISSUE"

export interface AttendanceReadinessDateRow {
  date: string
  unconfirmedPlacementStudents: number
  pendingRegisterStudents: number
  otherBlockerStudents: number
  pendingRegisterStatus: AttendanceReadinessRegisterActionStatus | null
}

export interface AttendanceReadinessMonthSummary {
  month: string
  pendingDateCount: number
  placementDateCount: number
  registerDateCount: number
  otherDateCount: number
}

export interface AttendanceReadinessBlockerStudentCounts {
  placement: number
  register: number
  other: number
}

export interface AttendanceReadinessBlockerStudentBreakdown {
  total: AttendanceReadinessBlockerStudentCounts
  pastDue: AttendanceReadinessBlockerStudentCounts
  future: AttendanceReadinessBlockerStudentCounts
}

export interface AttendanceReadinessGroup {
  classId: string
  className: string
  sectionId: string | null
  sectionName: string | null
  studentCount: number
  blockedStudents: number
  blockedStudentsPastDue: number
  blockedStudentsFuture: number
  pendingRegisterStudentsPastDue: number
  pendingRegisterStudentsFuture: number
  placementPeriods: {
    total: number
    confirmed: number
    unconfirmed: number
    unconfirmedStudents: number
  }
  blockedStudentsByKind: AttendanceReadinessBlockerStudentBreakdown
  pendingDates: {
    total: number
    pastDue: number
    future: number
    placement: number
    register: number
    registerPastDue: number
    registerFuture: number
    other: number
    first: string | null
    last: string | null
  }
  months: AttendanceReadinessMonthSummary[]
  dates: AttendanceReadinessDateRow[]
}

export interface AttendanceReadinessResult {
  academicSessionId: string
  sessionName: string
  sessionStart: string
  sessionEnd: string
  sessionEnded: boolean
  asOfDate: string
  totals: {
    activeStudents: number
    blockedStudents: number
    blockedStudentsPastDue: number
    blockedStudentsFuture: number
    totalPlacementPeriods: number
    confirmedPlacementPeriods: number
    unconfirmedPlacementPeriods: number
    unconfirmedPlacementStudents: number
    pendingRegisterStudents: number
    pendingRegisterStudentsPastDue: number
    pendingRegisterStudentsFuture: number
    pendingPlacementDates: number
    pendingRegisterDates: number
    pendingRegisterDatesPastDue: number
    pendingRegisterDatesFuture: number
    pendingPastDueDates: number
    pendingFutureDates: number
  }
  groups: AttendanceReadinessGroup[]
}
