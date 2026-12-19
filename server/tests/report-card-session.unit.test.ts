// Pure tests for the Annual Report Card session-timing rule.

import { describe, expect, it } from "vitest"
import {
  isAcademicSessionEnded,
  utcDateString,
} from "../src/modules/report-cards/report-card.session.js"

describe("report-card session end rule", () => {
  it("does not allow generation during the session, including the end date itself", () => {
    expect(isAcademicSessionEnded("2027-06-30", "2026-12-19")).toBe(false)
    expect(isAcademicSessionEnded("2027-06-30", "2027-06-30")).toBe(false)
  })

  it("allows generation from the first day after the session end date", () => {
    expect(isAcademicSessionEnded("2027-06-30", "2027-07-01")).toBe(true)
  })

  it("formats the current UTC date as a canonical date string", () => {
    expect(utcDateString(new Date("2027-07-01T00:30:00.000Z"))).toBe("2027-07-01")
  })
})
