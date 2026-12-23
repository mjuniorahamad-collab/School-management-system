// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ResultSheetPrintDocument } from "@/components/results/ResultSheetPrintDocument"
import { makePercentageResultSheet } from "@/components/results/resultSheetTestFixture"

vi.mock("@/hooks/useBranding", () => ({ useBranding: () => ({ data: undefined }) }))

afterEach(cleanup)

describe("ResultSheetPrintDocument percentage formatting", () => {
  it("prints trimmed percentages without trailing zeros, keeping real decimals", () => {
    const { container } = render(<ResultSheetPrintDocument sheet={makePercentageResultSheet()} />)

    const table = container.querySelector("table")
    expect(table).not.toBeNull()

    const headers = Array.from(table?.querySelectorAll("thead th") ?? [])
    const percentIndex = headers.findIndex((header) => header.textContent?.trim() === "%")
    expect(percentIndex).toBeGreaterThanOrEqual(0)

    const percentCells = Array.from(table?.querySelectorAll("tbody tr") ?? []).map((row) =>
      row.querySelectorAll("td")[percentIndex]?.textContent?.trim(),
    )
    expect(percentCells).toEqual(["82.5", "80", "73.33"])

    const text = container.textContent ?? ""
    expect(text).not.toContain("82.50")
    expect(text).not.toContain("80.00")
    expect(text).not.toContain("73.330")
  })
})
