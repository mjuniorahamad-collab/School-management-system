import { useQuery } from "@tanstack/react-query"
import { reportCardService } from "@/services/reportCardService"
import { reportCardKeys } from "@/hooks/reportCardQueryKeys"
import type { ReportCardListQuery } from "@/types/reportCard"

/** Paginated report-card list. `placeholderData` keeps the previous page while the next loads. */
export function useReportCards(query: ReportCardListQuery = {}) {
  return useQuery({
    queryKey: reportCardKeys.list(query),
    queryFn: () => reportCardService.list(query),
    placeholderData: (previous) => previous,
  })
}

/** Attendance percentage + blocking-rule preview for one student/session. */
export function useAttendanceValidity(studentId: string, academicSessionId: string) {
  return useQuery({
    queryKey: reportCardKeys.attendanceValidity(studentId, academicSessionId),
    queryFn: () => reportCardService.getAttendanceValidity(studentId, academicSessionId),
    enabled: Boolean(studentId && academicSessionId),
  })
}
