// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { TeacherHomePage } from "@/pages/teacher/TeacherHomePage"
import type { TeacherDetail } from "@/types/teachers"

const { useTeacherMeMock, useAuthMock } = vi.hoisted(() => ({
  useTeacherMeMock: vi.fn(),
  useAuthMock: vi.fn(),
}))

vi.mock("@/hooks/useTeachers", () => ({
  useTeacherMe: useTeacherMeMock,
}))

vi.mock("@/auth/useAuth", () => ({
  useAuth: useAuthMock,
}))

vi.mock("@/hooks/useBranding", () => ({
  useBranding: () => ({ data: { schoolName: "Bright Future" } }),
}))

function profile(overrides: Partial<TeacherDetail> = {}): TeacherDetail {
  return {
    id: "teacher-1",
    employeeId: "TCH-2026-0001",
    firstName: "Tara",
    middleName: null,
    lastName: "Linked",
    name: "Tara Linked",
    gender: "FEMALE",
    designation: "Senior Teacher",
    phone: "0300-1234567",
    email: "tara@school.test",
    status: "ACTIVE",
    joiningDate: "2026-04-01T00:00:00.000Z",
    createdAt: "2026-04-01T00:00:00.000Z",
    updatedAt: "2026-04-01T00:00:00.000Z",
    photoUrl: null,
    userId: "user-1",
    dateOfBirth: null,
    address: null,
    qualification: null,
    experience: null,
    subjects: [{ id: "sub-1", code: "MAT", name: "Mathematics" }],
    classAssignments: [
      { className: "6", sectionName: "A" },
      { className: "7", sectionName: null },
    ],
    ...overrides,
  }
}

function renderPage(options: {
  data?: TeacherDetail
  isPending?: boolean
  isError?: boolean
  refetch?: () => void
} = {}) {
  const data = "data" in options ? options.data : profile()
  const { isPending = false, isError = false, refetch = vi.fn() } = options
  useAuthMock.mockReturnValue({
    user: { name: "Tara Teacher", school: { name: "Bright Future" } },
    can: () => true,
  })
  useTeacherMeMock.mockReturnValue({ data, isPending, isError, refetch })
  return render(
    <MemoryRouter>
      <TeacherHomePage />
    </MemoryRouter>,
  )
}

describe("TeacherHomePage", () => {
  beforeEach(() => {
    useTeacherMeMock.mockReset()
    useAuthMock.mockReset()
  })

  afterEach(() => {
    cleanup()
  })

  it("shows the linked teacher profile, subjects and class assignments", () => {
    renderPage()

    expect(screen.getByRole("heading", { name: "Welcome, Tara Linked" })).toBeTruthy()
    expect(screen.getByText("My profile")).toBeTruthy()
    expect(screen.getByText("TCH-2026-0001 · Senior Teacher")).toBeTruthy()
    expect(screen.getByText("tara@school.test · 0300-1234567")).toBeTruthy()
    expect(screen.getByText("Mathematics (MAT)")).toBeTruthy()
    expect(screen.getByText("6 - A")).toBeTruthy()
    expect(screen.getByText("7")).toBeTruthy()
  })

  it("shows only the ready module links on the home page", () => {
    renderPage()

    expect(screen.getByRole("link", { name: /timetable/i })).toBeTruthy()
    expect(screen.getByRole("link", { name: /attendance/i })).toBeTruthy()
    expect(screen.getByRole("link", { name: /homework/i })).toBeTruthy()
    expect(screen.getByRole("link", { name: /assignments/i })).toBeTruthy()
    expect(screen.getByRole("link", { name: /exams/i })).toBeTruthy()
    expect(screen.getByRole("link", { name: /results/i })).toBeTruthy()
    expect(screen.getByRole("link", { name: /students/i })).toBeTruthy()
    expect(screen.getByRole("link", { name: /notices/i })).toBeTruthy()
    expect(screen.getByRole("link", { name: /events/i })).toBeTruthy()
    expect(screen.getByRole("link", { name: /library/i })).toBeTruthy()
    expect(screen.getByRole("link", { name: /messages/i })).toBeTruthy()
    expect(screen.getByRole("link", { name: /notifications/i })).toBeTruthy()
    expect(screen.queryAllByRole("link")).toHaveLength(12)
  })

  it("shows empty states when no subjects or classes are assigned", () => {
    renderPage({ data: profile({ subjects: [], classAssignments: [] }) })

    expect(screen.getByText("No subjects assigned yet.")).toBeTruthy()
    expect(screen.getByText("No classes assigned yet.")).toBeTruthy()
  })

  it("shows a loading skeleton while the profile loads", () => {
    renderPage({ data: undefined, isPending: true })

    expect(screen.queryByText("My profile")).toBeNull()
    expect(screen.queryByText("Mathematics (MAT)")).toBeNull()
  })

  it("shows an error state with a retry", () => {
    const refetch = vi.fn()
    renderPage({ data: undefined, isError: true, refetch })

    expect(screen.getByText("Could not load your teacher profile.")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(refetch).toHaveBeenCalledTimes(1)
  })
})
