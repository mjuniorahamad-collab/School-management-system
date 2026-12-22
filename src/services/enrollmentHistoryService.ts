import { api } from "@/lib/apiClient"
import type {
  EnrollmentPeriodDetail,
  EnrollmentPeriodListQuery,
  EnrollmentPeriodListResult,
  EnrollmentPeriodsConfirmResult,
} from "@/types/enrollmentHistory"

function queryString(query: EnrollmentPeriodListQuery): string {
  const params = new URLSearchParams()
  if (query.studentId) params.set("studentId", query.studentId)
  if (query.academicSessionId) params.set("academicSessionId", query.academicSessionId)
  const suffix = params.toString()
  return suffix ? `?${suffix}` : ""
}

export const enrollmentHistoryService = {
  list(query: EnrollmentPeriodListQuery = {}): Promise<EnrollmentPeriodListResult> {
    return api.get<EnrollmentPeriodListResult>(`/enrollment-history${queryString(query)}`)
  },
  confirm(id: string): Promise<EnrollmentPeriodDetail> {
    return api.post<EnrollmentPeriodDetail>(`/enrollment-history/${id}/confirm`, {})
  },
  confirmMany(ids: string[]): Promise<EnrollmentPeriodsConfirmResult> {
    return api.post<EnrollmentPeriodsConfirmResult>(`/enrollment-history/confirm-batch`, { ids })
  },
}
