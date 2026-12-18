import { api } from "@/lib/apiClient"
import type {
  GateDeviceDto,
  GateEffectiveTimingDto,
  GateScanListResult,
  GateScanQuery,
  GateSettingsDto,
  GateWeeklyTimingDto,
  GateWeeklyTimingsResult,
  RegisterGateDeviceResult,
  SaveGateDailyTimingPayload,
} from "@/types/gate"

export const gateService = {
  getSettings(): Promise<GateSettingsDto> {
    return api.get<GateSettingsDto>("/gate/settings")
  },
  updateSettings(payload: { qrEnabled: boolean }): Promise<GateSettingsDto> {
    return api.patch<GateSettingsDto>("/gate/settings", payload)
  },
  registerDevice(name: string): Promise<RegisterGateDeviceResult> {
    return api.post<RegisterGateDeviceResult>("/gate/devices", { name })
  },
  disableDevice(id: string): Promise<GateDeviceDto> {
    return api.post<GateDeviceDto>(`/gate/devices/${id}/disable`, {})
  },
  rotateDeviceKey(id: string): Promise<RegisterGateDeviceResult> {
    return api.post<RegisterGateDeviceResult>(`/gate/devices/${id}/rotate-key`, {})
  },
  getTimings(): Promise<GateWeeklyTimingsResult> {
    return api.get<GateWeeklyTimingsResult>("/gate/timings")
  },
  getEffectiveTiming(date: string): Promise<GateEffectiveTimingDto> {
    return api.get<GateEffectiveTimingDto>(
      `/gate/timings/effective?date=${encodeURIComponent(date)}`,
    )
  },
  saveWeeklyTimings(days: GateWeeklyTimingDto[]): Promise<GateWeeklyTimingsResult> {
    return api.put<GateWeeklyTimingsResult>("/gate/timings/weekly", { days })
  },
  saveDailyTiming(
    date: string,
    payload: SaveGateDailyTimingPayload,
  ): Promise<GateEffectiveTimingDto> {
    return api.put<GateEffectiveTimingDto>(
      `/gate/timings/daily/${encodeURIComponent(date)}`,
      payload,
    )
  },
  deleteDailyTiming(date: string): Promise<GateEffectiveTimingDto> {
    return api.delete<GateEffectiveTimingDto>(
      `/gate/timings/daily/${encodeURIComponent(date)}`,
    )
  },
  listScans(query: GateScanQuery): Promise<GateScanListResult> {
    const params = new URLSearchParams()
    if (query.page) params.set("page", String(query.page))
    if (query.pageSize) params.set("pageSize", String(query.pageSize))
    if (query.date) params.set("date", query.date)
    if (query.search) params.set("search", query.search)
    const suffix = params.toString()
    return api.get<GateScanListResult>(`/gate/scans${suffix ? `?${suffix}` : ""}`)
  },
}
