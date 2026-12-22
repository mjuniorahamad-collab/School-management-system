import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { enrollmentHistoryService } from "@/services/enrollmentHistoryService"
import type { EnrollmentPeriodListQuery } from "@/types/enrollmentHistory"

const ENROLLMENT_HISTORY_KEY = ["enrollment-history"] as const

export function useEnrollmentPeriods(query: EnrollmentPeriodListQuery, enabled = true) {
  return useQuery({
    queryKey: [...ENROLLMENT_HISTORY_KEY, "list", query] as const,
    queryFn: () => enrollmentHistoryService.list(query),
    enabled: enabled && Boolean(query.academicSessionId || query.studentId),
  })
}

export function useConfirmEnrollmentPeriod() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => enrollmentHistoryService.confirm(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ENROLLMENT_HISTORY_KEY })
      queryClient.invalidateQueries({ queryKey: ["report-cards"] })
      toast.success("Placement period confirmed")
    },
    onError: (error: Error) =>
      toast.error("Could not confirm placement period", { description: error.message }),
  })
}

export function useConfirmEnrollmentPeriods() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (ids: string[]) => enrollmentHistoryService.confirmMany(ids),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ENROLLMENT_HISTORY_KEY })
      queryClient.invalidateQueries({ queryKey: ["report-cards"] })
      toast.success(`${result.confirmedCount} placement periods confirmed`)
    },
    onError: (error: Error) =>
      toast.error("Could not confirm placement periods", { description: error.message }),
  })
}
