// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { AssignmentsFormDialog } from "@/components/assignments/AssignmentsFormDialog"

const { useAssignmentsContext, useCreateAssignment, useUpdateAssignment } = vi.hoisted(() => ({
  useAssignmentsContext: vi.fn(),
  useCreateAssignment: vi.fn(),
  useUpdateAssignment: vi.fn(),
}))

vi.mock("@/hooks/useAssignments", () => ({
  useAssignmentsContext,
  useCreateAssignment,
  useUpdateAssignment,
}))
vi.mock("@/hooks/useAcademicSessions", () => ({
  useAcademicSessions: () => ({ data: undefined }),
}))
vi.mock("@/hooks/useTeachers", () => ({
  useTeachers: () => ({ data: undefined }),
}))
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

const SESSION = "00000000-0000-4000-8000-0000000000a1"
const CLASS_SIX = "00000000-0000-4000-8000-0000000000c1"
const SECTION_A = "00000000-0000-4000-8000-0000000000c2"
const SECTION_B = "00000000-0000-4000-8000-0000000000c3"
const SUBJECT_MAT = "00000000-0000-4000-8000-0000000000d1"
const TEACHER_ID = "00000000-0000-4000-8000-0000000000e1"

const LOOKUPS = {
  sessions: [{ id: SESSION, name: "Academic Year 2025-2026", code: "AY2025", status: "ACTIVE" }],
  teachers: [{ id: TEACHER_ID, name: "Tara Teacher" }],
}

const createMutate = vi.fn()
const updateMutate = vi.fn()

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
  useCreateAssignment.mockReturnValue({ mutate: createMutate, isPending: false })
  useUpdateAssignment.mockReturnValue({ mutate: updateMutate, isPending: false })
  useAssignmentsContext.mockReturnValue({
    data: {
      teacherId: TEACHER_ID,
      teacherName: "Tara Teacher",
      subjects: [{ id: SUBJECT_MAT, code: "MAT", name: "Mathematics" }],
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
    },
  })
})

afterEach(() => {
  cleanup()
})

function pickerLabelled(label: string): HTMLElement | null {
  const field = screen.getByText(label).closest("div")
  return field ? within(field).queryByRole("combobox") : null
}

const subjectPicker = () => pickerLabelled("Subject")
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

function renderDialog() {
  return render(
    <AssignmentsFormDialog open onOpenChange={vi.fn()} editing={null} lookups={LOOKUPS} />,
  )
}

function fillRequiredFields() {
  fireEvent.change(screen.getByPlaceholderText("e.g. Term paper draft"), {
    target: { value: "Term paper draft" },
  })
  pick(subjectPicker(), "Mathematics (MAT)")
  const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement
  fireEvent.change(dateInput, { target: { value: "2026-12-30" } })
}

describe("AssignmentsFormDialog teacher section targeting", () => {
  it("auto-selects the first assigned section and hides Whole class", () => {
    renderDialog()
    pick(classPicker(), "Six")

    expect(sectionPicker()?.textContent).toContain("A")
    const options = open(sectionPicker())
    expect(options).toEqual(["A", "B"])
    expect(options).not.toContain("Whole class")
  })

  it("submits the auto-selected section when the teacher creates an assignment", () => {
    renderDialog()
    pick(classPicker(), "Six")
    fillRequiredFields()
    fireEvent.click(screen.getByRole("button", { name: /create assignment/i }))

    expect(createMutate).toHaveBeenCalledTimes(1)
    expect(createMutate.mock.calls[0][0].sectionId).toBe(SECTION_A)
    expect(createMutate.mock.calls[0][0].classId).toBe(CLASS_SIX)
  })

  it("keeps a section the teacher explicitly chooses", () => {
    renderDialog()
    pick(classPicker(), "Six")
    pick(sectionPicker(), "B")
    fillRequiredFields()
    fireEvent.click(screen.getByRole("button", { name: /create assignment/i }))

    expect(createMutate.mock.calls[0][0].sectionId).toBe(SECTION_B)
  })

  it("keeps Whole class available for an admin actor", () => {
    useAssignmentsContext.mockReturnValue({
      data: {
        teacherId: null,
        teacherName: null,
        subjects: [{ id: SUBJECT_MAT, code: "MAT", name: "Mathematics" }],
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
      },
    })
    renderDialog()
    pick(classPicker(), "Six")

    expect(open(sectionPicker())).toEqual(["Whole class", "A", "B"])
  })
})
