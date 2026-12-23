import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { formatFullDate } from "./format"

describe("formatFullDate", () => {
  const originalTz = process.env.TZ

  beforeAll(() => {
    // Negative UTC offset reproduces the date-only off-by-one regression.
    process.env.TZ = "America/New_York"
  })

  afterAll(() => {
    if (originalTz === undefined) delete process.env.TZ
    else process.env.TZ = originalTz
  })

  it("keeps date-only calendar dates on the same day in a negative UTC offset timezone", () => {
    expect(formatFullDate("2026-12-23")).toBe("23 Dec 2026")
    expect(formatFullDate("2026-12-24")).toBe("24 Dec 2026")
    expect(formatFullDate("2027-06-30")).toBe("30 Jun 2027")
  })

  it("still formats full ISO timestamps in local time", () => {
    expect(formatFullDate("2026-12-24T02:00:00.000Z")).toBe("23 Dec 2026")
    expect(formatFullDate("2026-12-24T12:00:00.000Z")).toBe("24 Dec 2026")
  })
})
