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
  lateCutoff: string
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
  lateCutoff: string
  exitStart: string
  exitEnd: string
  note: string | null
}

/** Authenticated kiosk identity attached by `requireGateDevice`. */
export interface GateDeviceContext {
  deviceId: string
  deviceName: string
  schoolId: string
  schoolName: string
}

export type GateScanDirectionDto = "ENTRY" | "EXIT" | "NONE"
export type GateScanResultDto =
  | "ACCEPTED"
  | "DUPLICATE"
  | "OUTSIDE_WINDOW"
  | "NON_SCHOOL_DAY"
  | "UNKNOWN_CARD"
  | "REVOKED_CARD"
  | "INACTIVE_STUDENT"
export type GateScanAttendanceStatusDto = "PRESENT" | "ABSENT" | "LATE" | "HOLIDAY"

export interface GateScanStudentDto {
  id: string
  name: string
  admissionNumber: string
  className: string | null
  sectionName: string | null
}

export interface GateScanResponseDto {
  result: GateScanResultDto
  message: string
  direction: GateScanDirectionDto
  attendanceStatus: GateScanAttendanceStatusDto | null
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
  result: GateScanResultDto
  direction: GateScanDirectionDto
  attendanceStatus: GateScanAttendanceStatusDto | null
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
