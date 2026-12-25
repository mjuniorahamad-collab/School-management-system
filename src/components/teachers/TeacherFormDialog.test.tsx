// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { TeacherFormDialog } from "@/components/teachers/TeacherFormDialog"
import type { TeacherDetail, TeacherListItem, TeacherMeta } from "@/types/teachers"

const { useCreateTeacher, useUpdateTeacher, useTeacherMeta } = vi.hoisted(() => ({
  useCreateTeacher: vi.fn(),
  useUpdateTeacher: vi.fn(),
  useTeacherMeta: vi.fn(),
}))

vi.mock("@/hooks/useTeachers", () => ({
  useCreateTeacher,
  useUpdateTeacher,
  useTeacherMeta,
}))

const TEACHER_USER = "00000000-0000-4000-8000-000000000101"
const LINKED_ELSEWHERE_USER = "00000000-0000-4000-8000-000000000102"
const OTHER_TEACHER = "teacher-other"

const META: TeacherMeta = {
  subjects: [],
  classes: [],
  teacherUsers: [
    { id: TEACHER_USER, name: "Tara Teacher", email: "tara@example.com", linkedTeacherId: null },
    {
      id: LINKED_ELSEWHERE_USER,
      name: "Linked Teacher",
      email: "linked@example.com",
      linkedTeacherId: OTHER_TEACHER,
    },
  ],
}

function teacher(overrides: Partial<TeacherDetail> = {}): TeacherDetail {
  return {
    id: "teacher-1",
    employeeId: "TCH-2026-0001",
    firstName: "Ada",
    middleName: null,
    lastName: "Lovelace",
    name: "Ada Lovelace",
    gender: "FEMALE",
    designation: "Mathematics Teacher",
    phone: null,
    email: "ada@example.com",
    status: "ACTIVE",
    joiningDate: "2026-01-15T00:00:00.000Z",
    createdAt: "2026-01-15T00:00:00.000Z",
    updatedAt: "2026-01-15T00:00:00.000Z",
    photoUrl: null,
    userId: null,
    dateOfBirth: null,
    address: null,
    qualification: null,
    experience: null,
    subjects: [],
    classAssignments: [],
    ...overrides,
  }
}

function accountPicker(): HTMLElement | null {
  const field = screen.getByText("Login account (teacher user)").closest("div")
  return field ? within(field).queryByRole("combobox") : null
}

function openAccountPicker(): string[] {
  fireEvent.pointerDown(accountPicker() as HTMLElement, {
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
  createMutate.mockReset().mockResolvedValue({})
  updateMutate.mockReset().mockResolvedValue({})
  useCreateTeacher.mockReturnValue({ mutateAsync: createMutate, isPending: false })
  useUpdateTeacher.mockReturnValue({ mutateAsync: updateMutate, isPending: false })
  useTeacherMeta.mockReturnValue({ data: META })
})

afterEach(() => {
  cleanup()
})

describe("TeacherFormDialog login account link", () => {
  it("lists only unlinked TEACHER-role users and hides users linked to another teacher", () => {
    render(<TeacherFormDialog open onOpenChange={vi.fn()} teacher={teacher()} />)
    const options = openAccountPicker()
    expect(options).toContain("Not linked")
    expect(options).toContain("Tara Teacher (tara@example.com)")
    expect(options).not.toContain("Linked Teacher (linked@example.com)")
  })

  it("sends the selected userId when updating a teacher", async () => {
    render(<TeacherFormDialog open onOpenChange={vi.fn()} teacher={teacher()} />)
    pick(accountPicker(), "Tara Teacher (tara@example.com)")
    fireEvent.click(screen.getByRole("button", { name: "Update" }))
    await vi.waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1))
    expect(updateMutate.mock.calls[0][0]).toMatchObject({ userId: TEACHER_USER })
  })

  it("sends null when the admin selects Not linked", async () => {
    render(
      <TeacherFormDialog open onOpenChange={vi.fn()} teacher={teacher({ userId: TEACHER_USER })} />,
    )
    pick(accountPicker(), "Not linked")
    fireEvent.click(screen.getByRole("button", { name: "Update" }))
    await vi.waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1))
    expect(updateMutate.mock.calls[0][0]).toMatchObject({ userId: null })
  })

  it("sends the selected userId when creating a teacher", async () => {
    render(<TeacherFormDialog open onOpenChange={vi.fn()} />)
    const inputs = screen.getAllByRole("textbox")
    fireEvent.change(inputs[0], { target: { value: "New Teacher" } })
    pick(screen.getAllByRole("combobox")[0], "Female")
    const designation = screen.getByText("Designation").closest("div")
    fireEvent.change(within(designation as HTMLElement).getByRole("textbox"), {
      target: { value: "Science Teacher" },
    })
    pick(accountPicker(), "Tara Teacher (tara@example.com)")
    fireEvent.click(screen.getByRole("button", { name: "Create" }))
    await vi.waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1))
    expect(createMutate.mock.calls[0][0]).toMatchObject({ userId: TEACHER_USER })
  })

  it("keeps an existing link when editing from the list without changing it", async () => {
    const listItem: TeacherListItem = teacher({ userId: TEACHER_USER })
    render(<TeacherFormDialog open onOpenChange={vi.fn()} teacher={listItem} />)
    expect(accountPicker()?.textContent).toContain("Tara Teacher")
    fireEvent.click(screen.getByRole("button", { name: "Update" }))
    await vi.waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1))
    expect(updateMutate.mock.calls[0][0]).not.toHaveProperty("userId")
  })
})
