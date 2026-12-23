import { afterAll, beforeAll, describe, expect, it } from "vitest"
import {
  formatDateDay,
  formatDateMonth,
  formatFullDate,
  formatPercent,
  formatPercentString,
  formatPercentValue,
  formatShortDate,
} from "./format"

describe("date helpers in a negative UTC offset timezone", () => {
  const originalTz = process.env.TZ

  beforeAll(() => {
    // Negative UTC offset reproduces the date-only off-by-one regression.
    process.env.TZ = "America/New_York"
  })

  afterAll(() => {
    if (originalTz === undefined) delete process.env.TZ
    else process.env.TZ = originalTz
  })

  it("keeps date-only calendar dates on the same day", () => {
    expect(formatFullDate("2026-12-23")).toBe("23 Dec 2026")
    expect(formatFullDate("2026-12-24")).toBe("24 Dec 2026")
    expect(formatFullDate("2027-06-30")).toBe("30 Jun 2027")

    expect(formatShortDate("2026-12-23")).toBe("23 Dec")
    expect(formatShortDate("2027-01-01")).toBe("1 Jan")

    expect(formatDateDay("2026-12-23")).toBe("23")
    expect(formatDateDay("2027-01-01")).toBe("01")

    expect(formatDateMonth("2026-12-23")).toBe("Dec")
    expect(formatDateMonth("2027-01-01")).toBe("Jan")
  })

  it("still formats full ISO timestamps in local time", () => {
    expect(formatFullDate("2026-12-24T02:00:00.000Z")).toBe("23 Dec 2026")
    expect(formatFullDate("2026-12-24T12:00:00.000Z")).toBe("24 Dec 2026")

    expect(formatShortDate("2027-01-01T02:00:00.000Z")).toBe("31 Dec")
    expect(formatDateDay("2027-01-01T02:00:00.000Z")).toBe("31")
    expect(formatDateMonth("2027-01-01T02:00:00.000Z")).toBe("Dec")
  })
})

describe("formatPercent", () => {
  it("drops trailing zeros for exact scores while keeping real decimal precision", () => {
    expect(formatPercent(80, 1)).toBe("80%")
    expect(formatPercent(100, 1)).toBe("100%")
    expect(formatPercent(80.4, 1)).toBe("80.4%")
    expect(formatPercent(73.33, 1)).toBe("73.3%")
    expect(formatPercent(99.5, 2)).toBe("99.5%")
    expect(formatPercent(100, 0)).toBe("100%")
  })

  it("keeps up to two real decimals by default while trimming trailing zeros", () => {
    expect(formatPercent(82.5)).toBe("82.5%")
    expect(formatPercent(80)).toBe("80%")
    expect(formatPercent(73.33)).toBe("73.33%")
    expect(formatPercent(100)).toBe("100%")
    expect(formatPercentValue(82.5)).toBe("82.5")
    expect(formatPercentValue(100)).toBe("100")
  })

  it("trims server decimal percentage strings without losing real decimals", () => {
    expect(formatPercentString("82.50")).toBe("82.5%")
    expect(formatPercentString("100.00")).toBe("100%")
    expect(formatPercentString("73.33")).toBe("73.33%")
    expect(formatPercentString("80")).toBe("80%")
    expect(formatPercentString(null)).toBe("—")
    expect(formatPercentString(undefined)).toBe("—")
    expect(formatPercentString("")).toBe("—")
  })
})
