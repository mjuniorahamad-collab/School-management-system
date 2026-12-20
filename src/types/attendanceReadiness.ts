// Read-only attendance-readiness dashboard DTOs (server:
// server/src/modules/attendance/attendance-readiness.types.ts).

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
