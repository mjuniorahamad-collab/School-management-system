import { describe, expect, it } from "vitest"
import {
  placementConfirmationAuditSummary,
  rowsSharePlacementGroup,
} from "../src/modules/enrollment-history/enrollment-history.rules.js"

const base = {
  academicSessionId: "session-1",
  classId: "class-1",
  sectionId: "section-1",
  effectiveFrom: new Date("2026-04-01T00:00:00.000Z"),
  effectiveTo: null,
}

describe("bulk placement confirmation group rule", () => {
  it("accepts rows with the same session, class, section and date range", () => {
    expect(
      rowsSharePlacementGroup([
        base,
        { ...base, effectiveFrom: new Date("2026-04-01T00:00:00.000Z") },
      ]),
    ).toBe(true)
  })

  it("rejects mixed class, section or date range rows", () => {
    expect(rowsSharePlacementGroup([base, { ...base, classId: "class-2" }])).toBe(false)
    expect(rowsSharePlacementGroup([base, { ...base, sectionId: null }])).toBe(false)
    expect(
      rowsSharePlacementGroup([
        base,
        { ...base, effectiveFrom: new Date("2026-05-01T00:00:00.000Z") },
      ]),
    ).toBe(false)
    expect(
      rowsSharePlacementGroup([
        base,
        { ...base, effectiveFrom: new Date("2026-03-01T00:00:00.000Z"), effectiveTo: new Date("2026-06-01T00:00:00.000Z") },
      ]),
    ).toBe(false)
  })

  it("rejects an empty batch", () => {
    expect(rowsSharePlacementGroup([])).toBe(false)
  })
})

describe("bulk placement audit summary", () => {
  it("names the student, placement, date range and batch size", () => {
    expect(
      placementConfirmationAuditSummary({
        studentName: "Aditya Singh",
        className: "6",
        sectionName: "A",
        effectiveFrom: "2026-08-01",
        effectiveTo: null,
        batchCount: 2,
      }),
    ).toBe("Confirmed placement for Aditya Singh · 6 — A · 2026-08-01 → Open (batch of 2)")
  })

  it("omits the batch suffix for a single confirmation", () => {
    expect(
      placementConfirmationAuditSummary({
        studentName: "Aditya Singh",
        className: "6",
        sectionName: null,
        effectiveFrom: "2026-08-01",
        effectiveTo: "2026-12-31",
        batchCount: 1,
      }),
    ).toBe("Confirmed placement for Aditya Singh · 6 · 2026-08-01 → 2026-12-31")
  })
})
