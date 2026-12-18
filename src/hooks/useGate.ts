import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { gateService } from "@/services/gateService"
import type {
  GateScanQuery,
  GateWeeklyTimingDto,
  SaveGateDailyTimingPayload,
} from "@/types/gate"

const GATE_KEY = ["gate"] as const

export function useGateSettings() {
  return useQuery({
    queryKey: [...GATE_KEY, "settings"] as const,
    queryFn: () => gateService.getSettings(),
  })
}

export function useUpdateGateSettings() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: { qrEnabled: boolean }) => gateService.updateSettings(payload),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: GATE_KEY })
      toast.success(data.qrEnabled ? "QR gate attendance enabled" : "QR gate attendance disabled")
    },
    onError: (error: Error) =>
      toast.error("Could not update QR mode", { description: error.message }),
  })
}

export function useRegisterGateDevice() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => gateService.registerDevice(name),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: [...GATE_KEY, "settings"] })
      toast.success("Gate device registered", { description: result.device.name })
    },
    onError: (error: Error) =>
      toast.error("Could not register device", { description: error.message }),
  })
}

export function useDisableGateDevice() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => gateService.disableDevice(id),
    onSuccess: (device) => {
      qc.invalidateQueries({ queryKey: [...GATE_KEY, "settings"] })
      toast.success("Gate device disabled", { description: device.name })
    },
    onError: (error: Error) =>
      toast.error("Could not disable device", { description: error.message }),
  })
}

export function useRotateGateDeviceKey() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => gateService.rotateDeviceKey(id),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: [...GATE_KEY, "settings"] })
      toast.success("Device key rotated", { description: result.device.name })
    },
    onError: (error: Error) =>
      toast.error("Could not rotate key", { description: error.message }),
  })
}

export function useGateWeeklyTimings() {
  return useQuery({
    queryKey: [...GATE_KEY, "timings"] as const,
    queryFn: () => gateService.getTimings(),
  })
}

export function useSaveGateWeeklyTimings() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (days: GateWeeklyTimingDto[]) => gateService.saveWeeklyTimings(days),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [...GATE_KEY, "timings"] })
      qc.invalidateQueries({ queryKey: [...GATE_KEY, "effective"] })
      toast.success("Weekly gate timing saved")
    },
    onError: (error: Error) =>
      toast.error("Could not save weekly timing", { description: error.message }),
  })
}

export function useGateEffectiveTiming(date: string) {
  return useQuery({
    queryKey: [...GATE_KEY, "effective", date] as const,
    queryFn: () => gateService.getEffectiveTiming(date),
    enabled: Boolean(date),
  })
}

export function useSaveGateDailyTiming() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ date, payload }: { date: string; payload: SaveGateDailyTimingPayload }) =>
      gateService.saveDailyTiming(date, payload),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: [...GATE_KEY, "effective"] })
      toast.success("Daily gate timing saved", { description: data.date })
    },
    onError: (error: Error) =>
      toast.error("Could not save daily timing", { description: error.message }),
  })
}

export function useDeleteGateDailyTiming() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (date: string) => gateService.deleteDailyTiming(date),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: [...GATE_KEY, "effective"] })
      toast.success("Daily override removed", { description: data.date })
    },
    onError: (error: Error) =>
      toast.error("Could not remove override", { description: error.message }),
  })
}

export function useGateScans(query: GateScanQuery) {
  return useQuery({
    queryKey: [...GATE_KEY, "scans", query] as const,
    queryFn: () => gateService.listScans(query),
  })
}
