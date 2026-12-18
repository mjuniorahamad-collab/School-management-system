export type GateDeviceStatusValue = "ACTIVE" | "DISABLED"

export interface GateDeviceDto {
  id: string
  name: string
  keyHint: string
  status: GateDeviceStatusValue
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

export interface GateWeeklyTimingDto {
  dayOfWeek: number
  isSchoolDay: boolean
  entryStart: string
  entryEnd: string
  exitStart: string
  exitEnd: string
}

export interface GateWeeklyTimingsResult {
  weekly: GateWeeklyTimingDto[]
}

export interface GateEffectiveTimingDto {
  date: string
  dayOfWeek: number
  source: "DAILY" | "WEEKLY"
  isSchoolDay: boolean
  entryStart: string
  entryEnd: string
  exitStart: string
  exitEnd: string
  note: string | null
}
