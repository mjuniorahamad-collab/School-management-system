// Domain types for the academic calendar and attendance validity surface.
// Mirrors server/src/modules/academic-calendar and attendance-register contracts.

export const WEEKDAYS = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
] as const

export type WeekdayValue = (typeof WEEKDAYS)[number]
export type ProvenanceValue = "SEEDED" | "AUTHORED"
export type CalendarDayKindValue = "INSTRUCTIONAL" | "NON_INSTRUCTIONAL"

export const WEEKDAY_LABELS: Record<WeekdayValue, string> = {
  MONDAY: "Mon",
  TUESDAY: "Tue",
  WEDNESDAY: "Wed",
  THURSDAY: "Thu",
  FRIDAY: "Fri",
  SATURDAY: "Sat",
  SUNDAY: "Sun",
}

export interface AcademicCalendarDetail {
  id: string
  academicSessionId: string
  workingWeekdays: WeekdayValue[]
  provenance: ProvenanceValue
  confirmedAt: string | null
  confirmedByUserId: string | null
  createdAt: string
  updatedAt: string
}

export interface CalendarDayDetail {
  id: string
  academicSessionId: string
  date: string
  kind: CalendarDayKindValue
  instructionalValue: number
  label: string | null
  note: string | null
  source: ProvenanceValue
  confirmedAt: string | null
  confirmedByUserId: string | null
  createdAt: string
  updatedAt: string
}

export interface CalendarDayListResult {
  items: CalendarDayDetail[]
  total: number
}

export interface UpsertCalendarPayload {
  workingWeekdays: WeekdayValue[]
}

export interface CreateCalendarDayPayload {
  academicSessionId: string
  date: string
  kind: CalendarDayKindValue
  instructionalValue: number
  label?: string
  note?: string
}

export interface UpdateCalendarDayPayload {
  kind?: CalendarDayKindValue
  instructionalValue?: number
  label?: string | null
  note?: string | null
}

export type AttendanceRegisterStatus = "OPEN" | "SUBMITTED" | "VERIFIED"

export interface AttendanceRegisterDetail {
  id: string
  academicSessionId: string
  classId: string
  sectionId: string | null
  scopeKey: string
  date: string
  status: AttendanceRegisterStatus
  expectedCount: number
  submittedAt: string | null
  submittedByUserId: string | null
  verifiedAt: string | null
  verifiedByUserId: string | null
  createdAt: string
  updatedAt: string
}

export interface AttendanceRegisterListResult {
  items: AttendanceRegisterDetail[]
  total: number
}

export interface AttendanceRegisterQuery {
  academicSessionId?: string
  classId?: string
  sectionId?: string
  status?: AttendanceRegisterStatus
  dateFrom?: string
  dateTo?: string
}

export interface OpenRegisterPayload {
  academicSessionId: string
  classId: string
  sectionId: string | null
  date: string
}
