import { createHash, randomBytes } from "node:crypto"

/** Gate device key prefix helps kiosk input validation without leaking the key. */
export const GATE_DEVICE_KEY_PREFIX = "gd_"
/** 24 random bytes -> 32 base64url chars, prefixed with `gd_`. */
const GATE_DEVICE_KEY_BYTES = 24

export const GATE_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
export const GATE_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Header that carries the plain gate device key from the kiosk. */
export const GATE_DEVICE_KEY_HEADER = "x-gate-device-key"

/** Duplicate scans for the same student inside this window are ignored. */
export const GATE_DUPLICATE_WINDOW_MS = 2 * 60 * 1000

/** Default late grace (minutes after entry start) when the school setting is absent. */
export const GATE_DEFAULT_LATE_GRACE_MINUTES = 5

export type GateScanDirectionValue = "ENTRY" | "EXIT" | "NONE"
export type GateScanResultValue =
  | "ACCEPTED"
  | "DUPLICATE"
  | "OUTSIDE_WINDOW"
  | "NON_SCHOOL_DAY"
  | "UNKNOWN_CARD"
  | "REVOKED_CARD"
  | "INACTIVE_STUDENT"
export type GateAttendanceStatusValue = "PRESENT" | "ABSENT" | "LATE" | "HOLIDAY"

export interface GateTimeEvaluation {
  result: GateScanResultValue
  direction: GateScanDirectionValue
  attendanceStatus: GateAttendanceStatusValue | null
}

/** Monday-first order used by the timing page; values are JS Date.getDay(). */
export const GATE_WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const

export interface GateWindow {
  isSchoolDay: boolean
  entryStart: string
  entryEnd: string
  exitStart: string
  exitEnd: string
}

export interface GateWeeklyTimingInput extends GateWindow {
  dayOfWeek: number
}

export interface GateEffectiveTiming extends GateWindow {
  date: string
  dayOfWeek: number
  source: "DAILY" | "WEEKLY"
  note: string | null
}

const DEFAULT_WINDOW: GateWindow = {
  isSchoolDay: true,
  entryStart: "07:30",
  entryEnd: "09:00",
  exitStart: "13:00",
  exitEnd: "15:00",
}

/** True for a valid 24-hour wall-clock time (`HH:mm`). */
export function isValidGateTime(value: string): boolean {
  return GATE_TIME_RE.test(value)
}

/**
 * Validates one timing window. Both ranges must be well-formed and start
 * before end. A non-school day still stores valid times so switching it back
 * to a school day never leaves an invalid row behind.
 */
export function isValidGateWindow(window: GateWindow): boolean {
  if (!isValidGateTime(window.entryStart) || !isValidGateTime(window.entryEnd)) return false
  if (!isValidGateTime(window.exitStart) || !isValidGateTime(window.exitEnd)) return false
  if (window.entryStart >= window.entryEnd) return false
  if (window.exitStart >= window.exitEnd) return false
  return true
}

/** Default weekly timings: Monday-Friday school days, Saturday/Sunday off. */
export function defaultWeeklyTimings(): GateWeeklyTimingInput[] {
  return [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
    dayOfWeek,
    ...DEFAULT_WINDOW,
    isSchoolDay: dayOfWeek !== 0 && dayOfWeek !== 6,
  }))
}

/** Generates an opaque gate device key. Shown once at register/rotate time. */
export function generateGateDeviceKey(): string {
  return `${GATE_DEVICE_KEY_PREFIX}${randomBytes(GATE_DEVICE_KEY_BYTES).toString("base64url")}`
}

/** True when a value has the shape of a generated gate device key. */
export function isGateDeviceKeyFormat(value: string): boolean {
  return /^gd_[A-Za-z0-9_-]{32}$/.test(value)
}

/**
 * One-way SHA-256 hash of a device key. Only the hash is stored; the plain
 * key is returned once to the admin who registers or rotates the device.
 */
export function hashGateDeviceKey(key: string): string {
  return createHash("sha256").update(key, "utf8").digest("hex")
}

/** Last four characters for display so admins can tell keys apart. */
export function gateDeviceKeyHint(key: string): string {
  return key.slice(-4)
}

/** Parses `YYYY-MM-DD` as a UTC midnight Date; rejects impossible dates. */
export function parseGateDate(value: string): Date | null {
  if (!GATE_DATE_RE.test(value)) return null
  const [year, month, day] = value.split("-").map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null
  }
  return date
}

/** Formats a stored `@db.Date` value back to `YYYY-MM-DD`. */
export function formatGateDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/**
 * Resolves the effective timing for one date: a daily override wins, otherwise
 * the weekly row for that weekday, otherwise the built-in default.
 */
/** Adds minutes to an `HH:mm` time, wrapping around midnight. */
export function addGateMinutes(time: string, minutes: number): string {
  const [hours, mins] = time.split(":").map(Number)
  const total = (((hours * 60 + mins + minutes) % 1440) + 1440) % 1440
  const nextHours = String(Math.floor(total / 60)).padStart(2, "0")
  const nextMins = String(total % 60).padStart(2, "0")
  return `${nextHours}:${nextMins}`
}

/** True when `time` is inside the half-open window `[start, end)`. */
export function isWithinGateWindow(start: string, end: string, time: string): boolean {
  return time >= start && time < end
}

/**
 * Decides what a successful card scan means at the gate for one day's timing.
 * Entry scans inside the entry window mark attendance PRESENT, or LATE after
 * the late grace period. Exit scans never change attendance. A scan outside
 * both windows is recorded but changes nothing.
 */
export function evaluateGateScanTime(
  timing: GateWindow,
  time: string,
  lateGraceMinutes: number = GATE_DEFAULT_LATE_GRACE_MINUTES,
): GateTimeEvaluation {
  if (!timing.isSchoolDay) {
    return { result: "NON_SCHOOL_DAY", direction: "NONE", attendanceStatus: null }
  }
  if (isWithinGateWindow(timing.entryStart, timing.entryEnd, time)) {
    const lateAfter = addGateMinutes(timing.entryStart, Math.max(0, lateGraceMinutes))
    return {
      result: "ACCEPTED",
      direction: "ENTRY",
      attendanceStatus: time > lateAfter ? "LATE" : "PRESENT",
    }
  }
  if (isWithinGateWindow(timing.exitStart, timing.exitEnd, time)) {
    return { result: "ACCEPTED", direction: "EXIT", attendanceStatus: null }
  }
  return { result: "OUTSIDE_WINDOW", direction: "NONE", attendanceStatus: null }
}

/** True when a previous scan for the same student is within the duplicate window. */
export function isDuplicateGateScan(
  previousOccurredAt: Date | null,
  occurredAt: Date,
  windowMs: number = GATE_DUPLICATE_WINDOW_MS,
): boolean {
  if (!previousOccurredAt) return false
  return Math.abs(occurredAt.getTime() - previousOccurredAt.getTime()) < windowMs
}

/** Server-local calendar date `YYYY-MM-DD` used when the kiosk sends no wall clock. */
export function formatLocalGateDate(now: Date): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const day = String(now.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

/** Server-local wall-clock time `HH:mm` used when the kiosk sends no wall clock. */
export function formatLocalGateTime(now: Date): string {
  const hours = String(now.getHours()).padStart(2, "0")
  const minutes = String(now.getMinutes()).padStart(2, "0")
  return `${hours}:${minutes}`
}

/** Encodes a wall-clock date+time as a UTC instant for duplicate/ordering checks. */
export function gateWallClockInstant(date: string, time: string): Date {
  return new Date(`${date}T${time}:00.000Z`)
}

export function resolveEffectiveTiming(
  date: string,
  weekly: readonly GateWeeklyTimingInput[],
  daily: GateWeeklyTimingInput | null,
  note: string | null = null,
): GateEffectiveTiming {
  const parsed = parseGateDate(date)
  if (!parsed) throw new Error(`Invalid gate date: ${date}`)
  const dayOfWeek = parsed.getUTCDay()
  if (daily) {
    return {
      date,
      dayOfWeek,
      source: "DAILY",
      isSchoolDay: daily.isSchoolDay,
      entryStart: daily.entryStart,
      entryEnd: daily.entryEnd,
      exitStart: daily.exitStart,
      exitEnd: daily.exitEnd,
      note,
    }
  }
  const weeklyRow =
    weekly.find((row) => row.dayOfWeek === dayOfWeek) ??
    defaultWeeklyTimings().find((row) => row.dayOfWeek === dayOfWeek)!
  return {
    date,
    dayOfWeek,
    source: "WEEKLY",
    isSchoolDay: weeklyRow.isSchoolDay,
    entryStart: weeklyRow.entryStart,
    entryEnd: weeklyRow.entryEnd,
    exitStart: weeklyRow.exitStart,
    exitEnd: weeklyRow.exitEnd,
    note: null,
  }
}
