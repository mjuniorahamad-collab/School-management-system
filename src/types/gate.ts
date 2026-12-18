export type GateDeviceStatus = "ACTIVE" | "DISABLED"

export interface GateDeviceDto {
  id: string
  name: string
  keyHint: string
  status: GateDeviceStatus
  registeredAt: string
  disabledAt: string | null
  createdAt: string
}

export interface GateSettingsDto {
  qrEnabled: boolean
  activeDevice: GateDeviceDto | null
  devices: GateDeviceDto[]
}

export interface RegisterGateDeviceResult {
  device: GateDeviceDto
  /** Plain device key, returned only once on register/rotate. */
  deviceKey: string
}

export interface GateWindow {
  isSchoolDay: boolean
  entryStart: string
  entryEnd: string
  exitStart: string
  exitEnd: string
}

export interface GateWeeklyTimingDto extends GateWindow {
  dayOfWeek: number
}

export interface GateWeeklyTimingsResult {
  weekly: GateWeeklyTimingDto[]
}

export interface GateEffectiveTimingDto extends GateWindow {
  date: string
  dayOfWeek: number
  source: "DAILY" | "WEEKLY"
  note: string | null
}

export interface SaveGateDailyTimingPayload extends GateWindow {
  note?: string | null
}
