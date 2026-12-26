// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, render } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { TeacherExamsPage } from "@/pages/teacher/TeacherExamsPage"
import type { ExamContext, ExamListItem } from "@/types/exams"

const captured = vi.hoisted(() => ({
  table: null as Record<string, unknown> | null,
  cards: null as Record<string, unknown> | null,
  detail: null as Record<string, unknown> | null,
}))

const { useAuthMock, useExamContextMock, useExamListMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
  useExamContextMock: vi.fn(),
  useExamListMock: vi.fn(),
}))

vi.mock("@/auth/useAuth", () => ({
  useAuth: useAuthMock,
}))

vi.mock("@/hooks/useExams", () => ({
  useArchiveExam: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteExam: () => ({ mutate: vi.fn(), isPending: false }),
  usePublishExam: () => ({ mutate: vi.fn(), isPending: false }),
  useExamContext: useExamContextMock,
  useExamList: useExamListMock,
}))

vi.mock("@/components/examinations/ExaminationList", () => ({
  ExaminationTable: (props: Record<string, unknown>) => {
    captured.table = props
    return null
  },
  ExaminationCards: (props: Record<string, unknown>) => {
    captured.cards = props
    return null
  },
}))

vi.mock("@/components/examinations/ExaminationDetailDialog", () => ({
  ExaminationDetailDialog: (props: Record<string, unknown>) => {
    captured.detail = props
    return null
  },
}))

vi.mock("@/components/examinations/ExaminationFormDialog", () => ({
  ExaminationFormDialog: () => null,
}))

vi.mock("@/components/examinations/ExaminationToolbar", () => ({
  ExaminationToolbar: () => null,
}))

vi.mock("@/components/shared/ConfirmDialog", () => ({
  ConfirmDialog: () => null,
}))

vi.mock("@/components/layout/PageContainer", () => ({
  PageContainer: ({ children }: { children?: React.ReactNode }) => children ?? null,
}))

vi.mock("@/components/layout/PageHeader", () => ({
  PageHeader: () => null,
}))

function context(overrides: Partial<ExamContext> = {}): ExamContext {
  return {
    academicSessions: [],
    examTypes: [],
    classes: [],
    subjects: [],
    teachers: [{ id: "teacher-1", name: "Tara Teacher" }],
    teacherId: "teacher-1",
    ...overrides,
  }
}

function exam(id: string, overrides: Partial<ExamListItem> = {}): ExamListItem {
  return {
    id,
    academicSessionId: "session-1",
    academicSessionName: "2025-2026",
    examTypeId: "type-1",
    examTypeCode: "TERM_1",
    examTypeName: "Term 1",
    name: `Exam ${id}`,
    classId: "class-1",
    className: "Six",
    sectionId: "section-a",
    sectionName: "A",
    startDate: "2026-09-01",
    endDate: "2026-09-05",
    status: "DRAFT",
    publishedAt: null,
    finalizedAt: null,
    teacherIds: ["teacher-1"],
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
    ...overrides,
  }
}

const ownedSingle = exam("owned-single", { teacherIds: ["teacher-1"] })
const ownedShared = exam("owned-shared", { teacherIds: ["teacher-1", "teacher-2"] })
const unowned = exam("unowned", { teacherIds: ["teacher-2"] })
const legacy = exam("legacy", { teacherIds: undefined })

function renderPage(
  options: { ctx?: ExamContext; items?: ExamListItem[] } = {},
) {
  const ctx = options.ctx ?? context()
  const items = options.items ?? [ownedSingle, ownedShared, unowned, legacy]
  useAuthMock.mockReturnValue({ can: () => true })
  useExamContextMock.mockReturnValue({ data: ctx })
  useExamListMock.mockReturnValue({
    data: { items, total: items.length },
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  })
  return render(
    <MemoryRouter initialEntries={["/teacher/exams"]}>
      <TeacherExamsPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  captured.table = null
  captured.cards = null
  captured.detail = null
  useAuthMock.mockReset()
  useExamContextMock.mockReset()
  useExamListMock.mockReset()
})

afterEach(() => {
  cleanup()
})

describe("TeacherExamsPage exam ownership gate", () => {
  it("only allows a teacher to manage exams that include their teacher profile", () => {
    renderPage()

    const canManageItem = captured.table?.canManageItem as (item: ExamListItem) => boolean
    expect(canManageItem(ownedSingle)).toBe(true)
    expect(canManageItem(ownedShared)).toBe(true)
    expect(canManageItem(unowned)).toBe(false)
    // Legacy payload without teacherIds must fail closed for a teacher.
    expect(canManageItem(legacy)).toBe(false)
  })

  it("keeps full management for admins previewing the teacher portal", () => {
    renderPage({ ctx: context({ teacherId: null, teachers: [{ id: "teacher-1", name: "Tara" }] }) })

    const canManageItem = captured.table?.canManageItem as (item: ExamListItem) => boolean
    expect(canManageItem(unowned)).toBe(true)
    expect(canManageItem(legacy)).toBe(true)
  })

  it("allows subject updates only when the teacher is the sole teacher on the exam", () => {
    renderPage()
    const onView = captured.table?.onView as (item: ExamListItem) => void

    act(() => onView(ownedSingle))
    expect(captured.detail?.canUpdateSubjects).toBe(true)

    act(() => onView(ownedShared))
    expect(captured.detail?.canUpdateSubjects).toBe(false)

    act(() => onView(unowned))
    expect(captured.detail?.canUpdateSubjects).toBe(false)
  })

  it("keeps subject updates available for an admin previewing the portal", () => {
    renderPage({ ctx: context({ teacherId: null }) })
    const onView = captured.table?.onView as (item: ExamListItem) => void

    act(() => onView(ownedShared))
    expect(captured.detail?.canUpdateSubjects).toBe(true)
  })
})
