// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ResultSheetGrid } from "@/components/results/ResultSheetGrid"
import { makePercentageResultSheet } from "@/components/results/resultSheetTestFixture"

afterEach(cleanup)

function renderGrid(canEdit: boolean) {
  return render(
    <ResultSheetGrid
      sheet={makePercentageResultSheet({ canEdit })}
      isSaving={false}
      onSaveSubject={vi.fn()}
    />,
  )
}

function expectFormattedPercentages(container: HTMLElement) {
  const text = container.textContent ?? ""
  // Each value appears twice: subject cell percentage and total percentage.
  expect(text.match(/82\.5%/g)).toHaveLength(2)
  expect(text.match(/80%/g)).toHaveLength(2)
  expect(text.match(/73\.33%/g)).toHaveLength(2)
  expect(text).not.toContain("82.50%")
  expect(text).not.toContain("80.00%")
  expect(text).not.toContain("73.330%")
}

describe("ResultSheetGrid percentage formatting", () => {
  it("trims trailing zeros in editable subject and total percentages", () => {
    const { container } = renderGrid(true)
    expectFormattedPercentages(container)
  })

  it("trims trailing zeros in read-only subject and total percentages", () => {
    const { container } = renderGrid(false)
    expectFormattedPercentages(container)
  })
})
