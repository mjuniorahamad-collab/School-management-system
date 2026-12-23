// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { ResultsSection } from "@/components/portal/ResultsSection"
import type { PortalResultsResult } from "@/types/portal"

// The portal results hook is the data seam. Mocking it keeps this test focused
// on the rendered percentage precision without a QueryClientProvider or router.
const { usePortalResultsMock } = vi.hoisted(() => ({
  usePortalResultsMock: vi.fn(),
}))

vi.mock("@/hooks/usePortal", () => ({
  usePortalResults: usePortalResultsMock,
}))

function resultsFixture(): PortalResultsResult {
  return {
    session: {
      id: "session-1",
      name: "Academic Year 2026-2027",
      code: "AY-2026-2027",
      status: "ACTIVE",
    },
    student: {
      id: "student-1",
      name: "Demo Student",
      admissionNumber: "ADM-2026-0020",
    },
    results: [
      {
        id: "result-1",
        examId: "exam-1",
        examName: "Final Term Examination 2026",
        examTypeName: "Final Examination",
        isComplete: true,
        totalObtained: 402,
        totalMaxMarks: 500,
        totalPercentage: 80.4,
        grade: "A",
        isPass: true,
        rank: 6,
        marks: [],
      },
    ],
  }
}

describe("ResultsSection", () => {
  beforeEach(() => {
    usePortalResultsMock.mockReset()
    usePortalResultsMock.mockReturnValue({
      data: resultsFixture(),
      isLoading: false,
      isError: false,
    })
  })

  afterEach(() => {
    cleanup()
  })

  it("renders the overall percentage with its decimal precision instead of rounding 80.4% to 80%", () => {
    render(<ResultsSection studentId="student-1" />)

    expect(screen.getByText("80.4%")).toBeTruthy()
    expect(screen.queryByText("80%")).toBeNull()
  })

  it("keeps subject percentage decimals and trims trailing zeros", () => {
    const fixture = resultsFixture()
    fixture.results[0].marks = [
      {
        subjectName: "Mathematics",
        maxMarks: 100,
        obtainedMarks: 73.33,
        percentage: 73.33,
        grade: "B",
        isPass: true,
        isAbsent: false,
        remarks: null,
      },
      {
        subjectName: "Science",
        maxMarks: 100,
        obtainedMarks: 80,
        percentage: 80,
        grade: "A",
        isPass: true,
        isAbsent: false,
        remarks: null,
      },
    ]
    usePortalResultsMock.mockReturnValue({
      data: fixture,
      isLoading: false,
      isError: false,
    })

    render(<ResultsSection studentId="student-1" />)

    expect(screen.getByText("73.33%")).toBeTruthy()
    expect(screen.getByText("80%")).toBeTruthy()
    expect(screen.queryByText("73.3%")).toBeNull()
  })

  it("omits a trailing zero for an exact overall percentage", () => {
    const fixture = resultsFixture()
    fixture.results[0].totalPercentage = 80
    usePortalResultsMock.mockReturnValue({
      data: fixture,
      isLoading: false,
      isError: false,
    })

    render(<ResultsSection studentId="student-1" />)

    expect(screen.getByText("80%")).toBeTruthy()
    expect(screen.queryByText("80.0%")).toBeNull()
  })
})
