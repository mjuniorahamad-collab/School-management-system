// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { GlobalSearch } from "@/components/layout/GlobalSearch"
import { studentsService } from "@/services/studentsService"

vi.mock("@/auth/useAuth", () => ({
  useAuth: () => ({ can: () => true }),
}))

vi.mock("@/services/studentsService", () => ({
  studentsService: {
    list: vi.fn().mockResolvedValue({
      items: [],
      pagination: { total: 0, totalPages: 1, page: 1, pageSize: 5 },
    }),
  },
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
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function renderGlobalSearch() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <GlobalSearch />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe("GlobalSearch command palette", () => {
  it("does not render the dialog header or content on page load", () => {
    renderGlobalSearch()

    expect(screen.queryByRole("dialog")).toBeNull()
    expect(screen.queryByText("Command Palette")).toBeNull()
    expect(document.querySelector('[data-slot="dialog-header"]')).toBeNull()
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
    expect(studentsService.list).not.toHaveBeenCalled()
  })

  it("opens the modal dialog from the search button", async () => {
    renderGlobalSearch()

    fireEvent.click(screen.getByRole("button", { name: "Open global search" }))

    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByText("Command Palette")).toBeTruthy()
    expect(within(dialog).getByPlaceholderText("Search modules, students, teachers...")).toBeTruthy()
  })

  it("opens the modal dialog with Ctrl+K", async () => {
    renderGlobalSearch()

    fireEvent.keyDown(window, { key: "k", ctrlKey: true })

    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByText("Command Palette")).toBeTruthy()

    fireEvent.keyDown(document.activeElement ?? dialog, { key: "Escape" })
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })
})
