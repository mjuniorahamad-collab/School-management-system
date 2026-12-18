import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { studentCardService } from "@/services/studentCardService"
import type { StudentCardItem, StudentCardsQuery } from "@/types/studentCard"

const GROUP = ["student-cards"] as const

export function useStudentCards(query: StudentCardsQuery) {
  return useQuery({
    queryKey: ["student-cards", "list", query],
    queryFn: () => studentCardService.list(query),
    placeholderData: (previous) => previous,
  })
}

function useInvalidateCards() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: GROUP })
}

export function useIssueStudentCard() {
  const invalidate = useInvalidateCards()
  return useMutation({
    mutationFn: (studentId: string) => studentCardService.issue(studentId),
    onSuccess: (item: StudentCardItem) => {
      invalidate()
      toast.success("ID card created", {
        description: `${item.name} · ${item.card?.cardNumber ?? ""}`,
      })
    },
    onError: (error: Error) => {
      toast.error("Could not create ID card", { description: error.message })
    },
  })
}

export function useReissueStudentCard() {
  const invalidate = useInvalidateCards()
  return useMutation({
    mutationFn: (studentId: string) => studentCardService.reissue(studentId),
    onSuccess: (item: StudentCardItem) => {
      invalidate()
      toast.success("ID card reissued", {
        description: `${item.name} · ${item.card?.cardNumber ?? ""}`,
      })
    },
    onError: (error: Error) => {
      toast.error("Could not reissue ID card", { description: error.message })
    },
  })
}

export function useBatchIssueStudentCards() {
  const invalidate = useInvalidateCards()
  return useMutation({
    mutationFn: (studentIds: string[]) => studentCardService.batchIssue(studentIds),
    onSuccess: (result) => {
      invalidate()
      toast.success("ID cards ready", {
        description: `${result.items.filter((item) => item.card).length} card(s) now active.`,
      })
    },
    onError: (error: Error) => {
      toast.error("Could not create ID cards", { description: error.message })
    },
  })
}
