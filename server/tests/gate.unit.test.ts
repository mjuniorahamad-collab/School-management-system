import { describe, expect, it } from "vitest"
import {
  defaultWeeklyTimings,
  formatGateDate,
  gateDeviceKeyHint,
  generateGateDeviceKey,
  hashGateDeviceKey,
  isGateDeviceKeyFormat,
  isValidGateTime,
  isValidGateWindow,
  parseGateDate,
  resolveEffectiveTiming,
  type GateWeeklyTimingInput,
} from "../src/modules/gate/gate.rules.js"

const baseWindow = {
  isSchoolDay: true,
  entryStart: "07:30",
  entryEnd: "09:00",
  lateCutoff: "07:45",
  exitStart: "13:00",
  exitEnd: "15:00",
}

describe("gate timing rules", () => {
  it("accepts valid 24-hour times and rejects bad ones", () => {
    expect(isValidGateTime("00:00")).toBe(true)
    expect(isValidGateTime("23:59")).toBe(true)
    expect(isValidGateTime("7:30")).toBe(false)
    expect(isValidGateTime("24:00")).toBe(false)
    expect(isValidGateTime("12:60")).toBe(false)
  })

  it("requires each window to start before it ends", () => {
    expect(isValidGateWindow(baseWindow)).toBe(true)
    expect(isValidGateWindow({ ...baseWindow, entryStart: "09:00", entryEnd: "09:00" })).toBe(false)
    expect(isValidGateWindow({ ...baseWindow, exitStart: "15:00", exitEnd: "13:00" })).toBe(false)
    expect(isValidGateWindow({ ...baseWindow, entryEnd: "bad" })).toBe(false)
  })

  it("requires late cutoff to be a valid time inside the entry window", () => {
    expect(isValidGateWindow({ ...baseWindow, lateCutoff: "07:30" })).toBe(true)
    expect(isValidGateWindow({ ...baseWindow, lateCutoff: "09:00" })).toBe(true)
    expect(isValidGateWindow({ ...baseWindow, lateCutoff: "07:29" })).toBe(false)
    expect(isValidGateWindow({ ...baseWindow, lateCutoff: "09:01" })).toBe(false)
    expect(isValidGateWindow({ ...baseWindow, lateCutoff: "bad" })).toBe(false)
  })

  it("defaults Monday-Friday as school days and weekends off", () => {
    const weekly = defaultWeeklyTimings()
    expect(weekly).toHaveLength(7)
    expect(weekly.find((day) => day.dayOfWeek === 1)?.isSchoolDay).toBe(true)
    expect(weekly.find((day) => day.dayOfWeek === 5)?.isSchoolDay).toBe(true)
    expect(weekly.find((day) => day.dayOfWeek === 6)?.isSchoolDay).toBe(false)
    expect(weekly.find((day) => day.dayOfWeek === 0)?.isSchoolDay).toBe(false)
    expect(weekly.find((day) => day.dayOfWeek === 1)).toMatchObject({
      entryStart: "07:30",
      entryEnd: "09:00",
      lateCutoff: "07:45",
      exitStart: "13:00",
      exitEnd: "15:00",
    })
  })
})

describe("gate device key rules", () => {
  it("generates a gd_ prefixed key of the expected format", () => {
    const key = generateGateDeviceKey()
    expect(key.startsWith("gd_")).toBe(true)
    expect(isGateDeviceKeyFormat(key)).toBe(true)
    expect(key).toHaveLength(35)
  })

  it("generates a different key every time", () => {
    const keys = new Set(Array.from({ length: 50 }, () => generateGateDeviceKey()))
    expect(keys.size).toBe(50)
  })

  it("hashes keys one-way and keeps a last-4 hint", () => {
    const key = generateGateDeviceKey()
    const hash = hashGateDeviceKey(key)
    expect(hash).toMatch(/^[a-f0-9]{64}$/)
    expect(hash).not.toContain(key)
    expect(hashGateDeviceKey(key)).toBe(hash)
    expect(gateDeviceKeyHint(key)).toBe(key.slice(-4))
    expect(gateDeviceKeyHint(key)).toHaveLength(4)
  })

  it("rejects malformed keys", () => {
    expect(isGateDeviceKeyFormat("short")).toBe(false)
    expect(isGateDeviceKeyFormat(`gd_${"a".repeat(31)}!`)).toBe(false)
    expect(isGateDeviceKeyFormat(`xx_${"a".repeat(32)}`)).toBe(false)
  })
})

describe("gate date and effective timing rules", () => {
  it("parses and formats valid dates as UTC midnight", () => {
    const date = parseGateDate("2026-03-15")
    expect(date).not.toBeNull()
    expect(date?.toISOString()).toBe("2026-03-15T00:00:00.000Z")
    expect(formatGateDate(date!)).toBe("2026-03-15")
  })

  it("rejects impossible or malformed dates", () => {
    expect(parseGateDate("2026-02-30")).toBeNull()
    expect(parseGateDate("2026-13-01")).toBeNull()
    expect(parseGateDate("15-03-2026")).toBeNull()
    expect(parseGateDate("2026-3-5")).toBeNull()
  })

  it("uses the weekly row for the date weekday when no daily override exists", () => {
    const weekly: GateWeeklyTimingInput[] = defaultWeeklyTimings().map((day) =>
      day.dayOfWeek === 1 ? { ...day, entryStart: "08:00", entryEnd: "08:45" } : day,
    )
    // 2026-03-16 is a Monday.
    const effective = resolveEffectiveTiming("2026-03-16", weekly, null)
    expect(effective.source).toBe("WEEKLY")
    expect(effective.dayOfWeek).toBe(1)
    expect(effective.entryStart).toBe("08:00")
    expect(effective.entryEnd).toBe("08:45")
    expect(effective.note).toBeNull()
  })

  it("falls back to built-in defaults when weekly rows are missing", () => {
    // 2026-03-21 is a Saturday.
    const effective = resolveEffectiveTiming("2026-03-21", [], null)
    expect(effective.source).toBe("WEEKLY")
    expect(effective.dayOfWeek).toBe(6)
    expect(effective.isSchoolDay).toBe(false)
    expect(effective.entryStart).toBe("07:30")
  })

  it("lets a daily override win over the weekly row", () => {
    const weekly = defaultWeeklyTimings()
    const daily: GateWeeklyTimingInput = {
      dayOfWeek: 1,
      isSchoolDay: false,
      entryStart: "09:00",
      entryEnd: "10:00",
      lateCutoff: "09:30",
      exitStart: "12:00",
      exitEnd: "13:00",
    }
    const effective = resolveEffectiveTiming("2026-03-16", weekly, daily, "Holiday")
    expect(effective.source).toBe("DAILY")
    expect(effective.isSchoolDay).toBe(false)
    expect(effective.entryStart).toBe("09:00")
    expect(effective.lateCutoff).toBe("09:30")
    expect(effective.exitEnd).toBe("13:00")
    expect(effective.note).toBe("Holiday")
  })

  it("throws for an invalid date", () => {
    expect(() => resolveEffectiveTiming("2026-02-30", [], null)).toThrow()
  })
})
