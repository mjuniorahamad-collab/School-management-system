import { api } from "@/lib/apiClient"
import type {
  AcademicCalendarDetail,
  AttendanceRegisterDetail,
  AttendanceRegisterListResult,
  AttendanceRegisterQuery,
  CalendarDayDetail,
  CalendarDayListResult,
  CreateCalendarDayPayload,
  OpenRegisterPayload,
  UpdateCalendarDayPayload,
  UpsertCalendarPayload,
} from "@/types/academicCalendar"

function queryString(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value)
  }
  const suffix = search.toString()
  return suffix ? `?${suffix}` : ""
}

export const academicCalendarService = {
  listCalendars(): Promise<AcademicCalendarDetail[]> {
    return api.get<AcademicCalendarDetail[]>("/academic-calendar")
  },
  getCalendar(academicSessionId: string): Promise<AcademicCalendarDetail | null> {
    return api.get<AcademicCalendarDetail | null>(`/academic-calendar/${academicSessionId}`)
  },
  upsertCalendar(
    academicSessionId: string,
    payload: UpsertCalendarPayload,
  ): Promise<AcademicCalendarDetail> {
    return api.put<AcademicCalendarDetail>(`/academic-calendar/${academicSessionId}`, payload)
  },
  confirmCalendar(academicSessionId: string): Promise<AcademicCalendarDetail> {
    return api.post<AcademicCalendarDetail>(`/academic-calendar/${academicSessionId}/confirm`, {})
  },
  listDays(query: { academicSessionId: string; from?: string; to?: string }): Promise<CalendarDayListResult> {
    return api.get<CalendarDayListResult>(
      `/academic-calendar/days${queryString({
        academicSessionId: query.academicSessionId,
        from: query.from,
        to: query.to,
      })}`,
    )
  },
  createDay(payload: CreateCalendarDayPayload): Promise<CalendarDayDetail> {
    return api.post<CalendarDayDetail>("/academic-calendar/days", payload)
  },
  updateDay(id: string, payload: UpdateCalendarDayPayload): Promise<CalendarDayDetail> {
    return api.patch<CalendarDayDetail>(`/academic-calendar/days/${id}`, payload)
  },
  deleteDay(id: string): Promise<{ deleted: boolean }> {
    return api.delete<{ deleted: boolean }>(`/academic-calendar/days/${id}`)
  },
  confirmDay(id: string): Promise<CalendarDayDetail> {
    return api.post<CalendarDayDetail>(`/academic-calendar/days/${id}/confirm`, {})
  },
  listRegisters(query: AttendanceRegisterQuery): Promise<AttendanceRegisterListResult> {
    return api.get<AttendanceRegisterListResult>(
      `/attendance/registers${queryString({
        academicSessionId: query.academicSessionId,
        classId: query.classId,
        sectionId: query.sectionId,
        status: query.status,
        dateFrom: query.dateFrom,
        dateTo: query.dateTo,
      })}`,
    )
  },
  openRegister(payload: OpenRegisterPayload): Promise<AttendanceRegisterDetail> {
    return api.post<AttendanceRegisterDetail>("/attendance/registers", payload)
  },
  submitRegister(id: string): Promise<AttendanceRegisterDetail> {
    return api.post<AttendanceRegisterDetail>(`/attendance/registers/${id}/submit`, {})
  },
  verifyRegister(id: string): Promise<AttendanceRegisterDetail> {
    return api.post<AttendanceRegisterDetail>(`/attendance/registers/${id}/verify`, {})
  },
}
