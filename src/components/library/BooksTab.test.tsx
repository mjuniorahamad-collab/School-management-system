// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { BooksTab } from "@/components/library/BooksTab"

const {
  useLibraryBooks,
  useLibraryBook,
  useCreateLibraryBook,
  useUpdateLibraryBook,
  useLibraryCopies,
  useCreateLibraryCopy,
  useUpdateLibraryCopyStatus,
} = vi.hoisted(() => ({
  useLibraryBooks: vi.fn(),
  useLibraryBook: vi.fn(),
  useCreateLibraryBook: vi.fn(),
  useUpdateLibraryBook: vi.fn(),
  useLibraryCopies: vi.fn(),
  useCreateLibraryCopy: vi.fn(),
  useUpdateLibraryCopyStatus: vi.fn(),
}))

vi.mock("@/auth/useAuth", () => ({
  useAuth: () => ({ can: () => true }),
}))

vi.mock("@/hooks/useLibrary", () => ({
  useLibraryBooks,
  useLibraryBook,
  useCreateLibraryBook,
  useUpdateLibraryBook,
  useLibraryCopies,
  useCreateLibraryCopy,
  useUpdateLibraryCopyStatus,
}))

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

  useLibraryBooks.mockReturnValue({
    data: { items: [], pagination: { total: 0, totalPages: 1 } },
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  })
  useLibraryBook.mockReturnValue({ data: undefined, isPending: false, isError: false, refetch: vi.fn() })
  useCreateLibraryBook.mockReturnValue({ mutate: vi.fn(), isPending: false })
  useUpdateLibraryBook.mockReturnValue({ mutate: vi.fn(), isPending: false })
  useLibraryCopies.mockReturnValue({
    data: { items: [], total: 0 },
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  })
  useCreateLibraryCopy.mockReturnValue({ mutate: vi.fn(), isPending: false })
  useUpdateLibraryCopyStatus.mockReturnValue({ mutate: vi.fn(), isPending: false })
})

afterEach(() => {
  cleanup()
})

describe("BooksTab Add Book dialog", () => {
  it("does not show the Add Book form on page load", () => {
    render(<BooksTab />)

    expect(screen.queryByRole("dialog")).toBeNull()
    expect(screen.queryByText("Add Book")).toBeNull()
    expect(screen.queryByLabelText("Title")).toBeNull()
    expect(screen.queryByRole("button", { name: "Add book" })).toBeNull()
  })

  it("opens the Add Book form inside a modal dialog when New Book is clicked", () => {
    render(<BooksTab />)

    fireEvent.click(screen.getByRole("button", { name: "New Book" }))

    const dialog = screen.getByRole("dialog")
    expect(within(dialog).getByText("Add Book")).toBeTruthy()
    expect(within(dialog).getByLabelText("Title")).toBeTruthy()
    expect(within(dialog).getByLabelText("Author")).toBeTruthy()
    expect(within(dialog).getByRole("button", { name: "Add book" })).toBeTruthy()
    expect(screen.getAllByLabelText("Title")).toHaveLength(1)

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(screen.queryByLabelText("Title")).toBeNull()
  })
})
