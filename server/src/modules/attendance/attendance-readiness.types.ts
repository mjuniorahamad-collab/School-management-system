// Read-only attendance-readiness dashboard payloads
// (docs/academic-calendar.md §9/§10, docs/report-card.md §8.0).
//
// Dates are canonical `YYYY-MM-DD` strings in UTC. Counts are students (not
// records), except placement period totals which count period rows.

export interface AttendanceReadinessDateRow {
  date: string
  unconfirmedPlacementStudents: number
  pendingRegisterStudents: number
  otherBlockerStudents: number
}

export interface AttendanceReadinessMonthSummary {
  month: string
  pendingDateCount: number
  placementDateCount: number
  registerDateCount: number
  otherDateCount: number
}

export interface AttendanceReadinessGroup {
  classId: string
  className: string
  sectionId: string | null
  sectionName: string | null
  studentCount: number
  blockedStudents: number
  placementPeriods: {
    total: number
    confirmed: number
    unconfirmed: number
    unconfirmedStudents: number
  }
  blockedStudentsByKind: {
    placement: number
    register: number
    other: number
  }
  pendingDates: {
    total: number
    pastDue: number
    future: number
    placement: number
    register: number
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
    totalPlacementPeriods: number
    confirmedPlacementPeriods: number
    unconfirmedPlacementPeriods: number
    unconfirmedPlacementStudents: number
    pendingRegisterStudents: number
    pendingPlacementDates: number
    pendingRegisterDates: number
    pendingPastDueDates: number
    pendingFutureDates: number
  }
  groups: AttendanceReadinessGroup[]
}
