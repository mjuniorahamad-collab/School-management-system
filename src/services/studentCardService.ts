import { api } from "@/lib/apiClient"
import type {
  BatchIssueStudentCardsResult,
  StudentCardItem,
  StudentCardListResult,
  StudentCardsQuery,
} from "@/types/studentCard"

function buildQueryString(query: StudentCardsQuery): string {
  const params = new URLSearchParams()
  params.set("page", String(query.page))
  params.set("pageSize", String(query.pageSize))
  if (query.search) params.set("search", query.search)
  if (query.sessionId) params.set("sessionId", query.sessionId)
  if (query.classId) params.set("classId", query.classId)
  if (query.sectionId) params.set("sectionId", query.sectionId)
  return params.toString()
}

// Data seam for Student ID Cards. Every call is guarded by students:update,
// because the card token is a gate credential and printing is reading.
export const studentCardService = {
  list(query: StudentCardsQuery): Promise<StudentCardListResult> {
    return api.get<StudentCardListResult>(`/student-cards?${buildQueryString(query)}`)
  },
  issue(studentId: string): Promise<StudentCardItem> {
    return api.post<StudentCardItem>(`/student-cards/${studentId}/issue`, {})
  },
  reissue(studentId: string): Promise<StudentCardItem> {
    return api.post<StudentCardItem>(`/student-cards/${studentId}/reissue`, {})
  },
  batchIssue(studentIds: string[]): Promise<BatchIssueStudentCardsResult> {
    return api.post<BatchIssueStudentCardsResult>("/student-cards/batch-issue", { studentIds })
  },
}
