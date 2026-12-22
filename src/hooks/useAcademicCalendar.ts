import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { academicCalendarService } from "@/services/academicCalendarService"
import type {
  AttendanceRegisterQuery,
  CreateCalendarDayPayload,
  OpenRegisterPayload,
  UpdateCalendarDayPayload,
  UpsertCalendarPayload,
} from "@/types/academicCalendar"

const CALENDAR_KEY = ["academic-calendar"] as const
const REGISTERS_KEY = ["attendance", "registers"] as const

export function useAcademicCalendar(academicSessionId: string) {
  return useQuery({
    queryKey: [...CALENDAR_KEY, "calendar", academicSessionId] as const,
    queryFn: () => academicCalendarService.getCalendar(academicSessionId),
    enabled: Boolean(academicSessionId),
  })
}

export function useCalendarDays(academicSessionId: string) {
  return useQuery({
    queryKey: [...CALENDAR_KEY, "days", academicSessionId] as const,
    queryFn: () => academicCalendarService.listDays({ academicSessionId }),
    enabled: Boolean(academicSessionId),
  })
}

export function useUpsertCalendar(academicSessionId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: UpsertCalendarPayload) =>
      academicCalendarService.upsertCalendar(academicSessionId, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: CALENDAR_KEY })
      qc.invalidateQueries({ queryKey: ["attendance"] })
      toast.success("Working weekdays saved", {
        description: "Confirm the calendar to make this pattern authoritative.",
      })
    },
    onError: (error: Error) => toast.error("Could not save calendar", { description: error.message }),
  })
}

export function useConfirmCalendar(academicSessionId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => academicCalendarService.confirmCalendar(academicSessionId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: CALENDAR_KEY })
      toast.success("Calendar confirmed")
    },
    onError: (error: Error) => toast.error("Could not confirm calendar", { description: error.message }),
  })
}

export function useCreateCalendarDay(academicSessionId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateCalendarDayPayload) => academicCalendarService.createDay(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [...CALENDAR_KEY, "days", academicSessionId] })
      qc.invalidateQueries({ queryKey: [...CALENDAR_KEY, "calendar", academicSessionId] })
      toast.success("Calendar day added")
    },
    onError: (error: Error) => toast.error("Could not add calendar day", { description: error.message }),
  })
}

export function useUpdateCalendarDay(academicSessionId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateCalendarDayPayload }) =>
      academicCalendarService.updateDay(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [...CALENDAR_KEY, "days", academicSessionId] })
      qc.invalidateQueries({ queryKey: [...CALENDAR_KEY, "calendar", academicSessionId] })
      toast.success("Calendar day updated")
    },
    onError: (error: Error) => toast.error("Could not update calendar day", { description: error.message }),
  })
}

export function useDeleteCalendarDay(academicSessionId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => academicCalendarService.deleteDay(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [...CALENDAR_KEY, "days", academicSessionId] })
      toast.success("Calendar day deleted")
    },
    onError: (error: Error) => toast.error("Could not delete calendar day", { description: error.message }),
  })
}

export function useConfirmCalendarDay(academicSessionId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => academicCalendarService.confirmDay(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [...CALENDAR_KEY, "days", academicSessionId] })
      toast.success("Calendar day confirmed")
    },
    onError: (error: Error) => toast.error("Could not confirm calendar day", { description: error.message }),
  })
}

export function useAttendanceRegisters(query: AttendanceRegisterQuery, enabled = true) {
  return useQuery({
    queryKey: [...REGISTERS_KEY, query] as const,
    queryFn: () => academicCalendarService.listRegisters(query),
    enabled,
    placeholderData: (previous) => previous,
  })
}

export function useOpenAttendanceRegister() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: OpenRegisterPayload) => academicCalendarService.openRegister(payload),
    onSuccess: (register) => {
      qc.invalidateQueries({ queryKey: REGISTERS_KEY })
      qc.invalidateQueries({ queryKey: ["report-cards"] })
      toast.success("Attendance register ready", {
        description: `${register.date} · ${register.expectedCount} expected students`,
      })
    },
    onError: (error: Error) => toast.error("Could not open register", { description: error.message }),
  })
}

export function useSubmitAttendanceRegister() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => academicCalendarService.submitRegister(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: REGISTERS_KEY })
      qc.invalidateQueries({ queryKey: ["report-cards"] })
      toast.success("Register submitted for verification")
    },
    onError: (error: Error) => toast.error("Could not submit register", { description: error.message }),
  })
}

export function useVerifyAttendanceRegister() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => academicCalendarService.verifyRegister(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: REGISTERS_KEY })
      qc.invalidateQueries({ queryKey: ["report-cards"] })
      toast.success("Register verified")
    },
    onError: (error: Error) => toast.error("Could not verify register", { description: error.message }),
  })
}
