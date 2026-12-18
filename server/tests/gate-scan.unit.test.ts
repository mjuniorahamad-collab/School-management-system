import { describe, expect, it } from "vitest"
import {
  GATE_DUPLICATE_WINDOW_MS,
  evaluateGateScanTime,
  gateWallClockInstant,
  isDuplicateGateScan,
  isWithinGateWindow,
  type GateWindow,
} from "../src/modules/gate/gate.rules.js"

const monday: GateWindow = {
  isSchoolDay: true,
  entryStart: "07:30",
  entryEnd: "09:00",
  lateCutoff: "07:45",
  exitStart: "13:00",
  exitEnd: "15:00",
}

describe("gate scan time evaluation", () => {
  it("marks entry at or before the configured late cutoff as PRESENT", () => {
    expect(evaluateGateScanTime(monday, "07:30")).toEqual({
      result: "ACCEPTED",
      direction: "ENTRY",
      attendanceStatus: "PRESENT",
    })
    expect(evaluateGateScanTime(monday, "07:45")).toEqual({
      result: "ACCEPTED",
      direction: "ENTRY",
      attendanceStatus: "PRESENT",
    })
  })

  it("marks entry after the configured late cutoff as LATE", () => {
    expect(evaluateGateScanTime(monday, "07:46")).toEqual({
      result: "ACCEPTED",
      direction: "ENTRY",
      attendanceStatus: "LATE",
    })
    expect(evaluateGateScanTime(monday, "08:59")).toEqual({
      result: "ACCEPTED",
      direction: "ENTRY",
      attendanceStatus: "LATE",
    })
  })

  it("accepts a cutoff equal to entry end so every entry scan is PRESENT", () => {
    const noLateWindow = { ...monday, lateCutoff: "09:00" }
    expect(evaluateGateScanTime(noLateWindow, "08:59")).toEqual({
      result: "ACCEPTED",
      direction: "ENTRY",
      attendanceStatus: "PRESENT",
    })
  })

  it("marks exit scans without touching attendance", () => {
    expect(evaluateGateScanTime(monday, "13:00")).toEqual({
      result: "ACCEPTED",
      direction: "EXIT",
      attendanceStatus: null,
    })
    expect(evaluateGateScanTime(monday, "14:59")).toEqual({
      result: "ACCEPTED",
      direction: "EXIT",
      attendanceStatus: null,
    })
  })

  it("records scans outside both windows without marking entry or exit", () => {
    expect(evaluateGateScanTime(monday, "09:00")).toEqual({
      result: "OUTSIDE_WINDOW",
      direction: "NONE",
      attendanceStatus: null,
    })
    expect(evaluateGateScanTime(monday, "11:00")).toEqual({
      result: "OUTSIDE_WINDOW",
      direction: "NONE",
      attendanceStatus: null,
    })
    expect(evaluateGateScanTime(monday, "15:00")).toEqual({
      result: "OUTSIDE_WINDOW",
      direction: "NONE",
      attendanceStatus: null,
    })
  })

  it("marks non-school days without marking entry or exit", () => {
    expect(evaluateGateScanTime({ ...monday, isSchoolDay: false }, "07:40")).toEqual({
      result: "NON_SCHOOL_DAY",
      direction: "NONE",
      attendanceStatus: null,
    })
  })

  it("uses half-open windows", () => {
    expect(isWithinGateWindow("07:30", "09:00", "07:30")).toBe(true)
    expect(isWithinGateWindow("07:30", "09:00", "09:00")).toBe(false)
  })
})

describe("gate scan duplicate window", () => {
  const base = gateWallClockInstant("2026-03-16", "07:35")

  it("ignores the same student's scan inside 2 minutes", () => {
    expect(GATE_DUPLICATE_WINDOW_MS).toBe(120_000)
    expect(isDuplicateGateScan(base, new Date(base.getTime() + 60_000))).toBe(true)
    expect(isDuplicateGateScan(base, new Date(base.getTime() + 119_000))).toBe(true)
  })

  it("accepts a scan at or after 2 minutes and when there is no prior scan", () => {
    expect(isDuplicateGateScan(base, new Date(base.getTime() + 120_000))).toBe(false)
    expect(isDuplicateGateScan(null, base)).toBe(false)
  })
})
