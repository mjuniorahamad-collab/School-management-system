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
  lateCutoff: string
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

export type GateScanDirection = "ENTRY" | "EXIT" | "NONE"
export type GateScanResult =
  | "ACCEPTED"
  | "DUPLICATE"
  | "OUTSIDE_WINDOW"
  | "NON_SCHOOL_DAY"
  | "UNKNOWN_CARD"
  | "REVOKED_CARD"
  | "INACTIVE_STUDENT"
export type GateScanAttendanceStatus = "PRESENT" | "ABSENT" | "LATE" | "HOLIDAY"

export interface GateScanStudentDto {
  id: string
  name: string
  admissionNumber: string
  className: string | null
  sectionName: string | null
}

export interface GateScanRequestPayload {
  cardToken: string
  localDate?: string
  localTime?: string
}

export interface GateScanResponseDto {
  result: GateScanResult
  message: string
  direction: GateScanDirection
  attendanceStatus: GateScanAttendanceStatus | null
  attendanceUpdated: boolean
  student: GateScanStudentDto | null
  cardNumber: string | null
  gateDate: string
  gateTime: string
}

export interface GateKioskStatusDto {
  schoolName: string
  deviceName: string
  qrEnabled: boolean
  today: GateEffectiveTimingDto
  todayScanCount: number
  serverTime: string
}

export interface GateScanListItem {
  id: string
  gateDate: string
  gateTime: string
  result: GateScanResult
  direction: GateScanDirection
  attendanceStatus: GateScanAttendanceStatus | null
  cardNumber: string | null
  deviceName: string
  occurredAt: string
  student: GateScanStudentDto | null
}

export interface GateScanListResult {
  items: GateScanListItem[]
  pagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
}

export interface GateScanQuery {
  page?: number
  pageSize?: number
  date?: string
  search?: string
}
