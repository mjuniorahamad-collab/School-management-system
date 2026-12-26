// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { ExaminationFormDialog } from "@/components/examinations/ExaminationFormDialog"
import type { ExamContext } from "@/types/exams"

const { useExamContext, useCreateExam, useUpdateExam } = vi.hoisted(() => ({
  useExamContext: vi.fn(),
  useCreateExam: vi.fn(),
  useUpdateExam: vi.fn(),
}))

vi.mock("@/hooks/useExams", () => ({ useExamContext, useCreateExam, useUpdateExam }))
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

const SESSION_ACTIVE = "00000000-0000-4000-8000-0000000000a2"
const TYPE_TERM_1 = "00000000-0000-4000-8000-0000000000b1"
const CLASS_SIX = "00000000-0000-4000-8000-0000000000c1"
const SECTION_A = "00000000-0000-4000-8000-0000000000c2"
const SECTION_B = "00000000-0000-4000-8000-0000000000c3"
const SUBJECT_MAT = "00000000-0000-4000-8000-0000000000d1"
const TEACHER_TARA = "00000000-0000-4000-8000-0000000000e1"

const createMutate = vi.fn()
const updateMutate = vi.fn()

function teacherContext(): ExamContext {
  return {
    academicSessions: [
      {
        id: SESSION_ACTIVE,
        name: "Academic Year 2025-2026",
        code: "AY2025-2026",
        status: "ACTIVE",
      },
    ],
    examTypes: [{ id: TYPE_TERM_1, code: "TERM_1", name: "Term 1" }],
    classes: [
      {
        id: CLASS_SIX,
        name: "Six",
        sections: [
          { id: SECTION_A, name: "A" },
          { id: SECTION_B, name: "B" },
        ],
      },
    ],
    subjects: [{ id: SUBJECT_MAT, code: "MAT", name: "Mathematics" }],
    teachers: [{ id: TEACHER_TARA, name: "Tara Teacher" }],
    teacherId: TEACHER_TARA,
  }
}

beforeEach(() => {
  if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = () => false
  }
  if (!Element.prototype.setPointerCapture) {
    Element.prototype.setPointerCapture = () => {}
  }
  if (!Element.prototype.releasePointerCapture) {
    Element.prototype.releasePointerCapture = () => {}
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {}
  }
  if (!globalThis.ResizeObserver) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver
  }

  createMutate.mockReset()
  updateMutate.mockReset()
  useCreateExam.mockReturnValue({ mutate: createMutate, isPending: false })
  useUpdateExam.mockReturnValue({ mutate: updateMutate, isPending: false })
  useExamContext.mockReturnValue({ data: teacherContext() })
})

afterEach(() => {
  cleanup()
})

function pickerLabelled(label: string): HTMLElement | null {
  const field = screen.getByText(label).closest("div")
  return field ? within(field).queryByRole("combobox") : null
}

const classPicker = () => pickerLabelled("Class")
const sectionPicker = () => pickerLabelled("Section")

function open(trigger: HTMLElement | null) {
  fireEvent.pointerDown(trigger as HTMLElement, {
    button: 0,
    ctrlKey: false,
    pointerType: "mouse",
  })
  return screen.queryAllByRole("option").map((option) => option.textContent ?? "")
}

function pick(trigger: HTMLElement | null, label: string) {
  fireEvent.pointerDown(trigger as HTMLElement, { button: 0, ctrlKey: false, pointerType: "mouse" })
  fireEvent.click(screen.getByRole("option", { name: label }))
}

function fillRequiredFields() {
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. Term 1 Examination/i), {
    target: { value: "Term 1 Examination" },
  })
  pick(pickerLabelled("Exam type"), "Term 1 (TERM_1)")
  pick(pickerLabelled("Subject 1"), "Mathematics (MAT)")
  pick(pickerLabelled("Teacher"), "Tara Teacher")
  const numbers = screen.getAllByRole("spinbutton")
  fireEvent.change(numbers[0], { target: { value: "100" } })
  fireEvent.change(numbers[1], { target: { value: "40" } })
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: /create examination/i }))
}

function renderDialog() {
  return render(<ExaminationFormDialog open onOpenChange={vi.fn()} editing={null} />)
}

describe("ExaminationFormDialog teacher section targeting", () => {
  it("auto-selects the first assigned section and hides Whole class", () => {
    renderDialog()
    pick(classPicker(), "Six")

    expect(sectionPicker()?.textContent).toContain("A")
    const options = open(sectionPicker())
    expect(options).toEqual(["A", "B"])
    expect(options).not.toContain("Whole class")
  })

  it("submits the auto-selected section when the teacher creates an exam", () => {
    renderDialog()
    pick(classPicker(), "Six")
    fillRequiredFields()
    submit()

    expect(createMutate).toHaveBeenCalledTimes(1)
    expect(createMutate.mock.calls[0][0].sectionId).toBe(SECTION_A)
  })

  it("keeps a section the teacher explicitly chooses", () => {
    renderDialog()
    pick(classPicker(), "Six")
    pick(sectionPicker(), "B")
    fillRequiredFields()
    submit()

    expect(createMutate.mock.calls[0][0].sectionId).toBe(SECTION_B)
  })
})
