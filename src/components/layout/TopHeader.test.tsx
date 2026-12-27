// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { TopHeader } from "@/components/layout/TopHeader"

const authState = vi.hoisted(() => ({
  user: {
    id: "user-1",
    school: { id: "school-1", name: "Test School" },
    name: "Test User",
    email: "user@example.com",
    status: "ACTIVE",
    roles: ["PARENT"],
    permissions: ["portal:view", "notifications:view"],
    memberships: [],
  },
  can: (permission: string): boolean => permission === "portal:view",
}))

vi.mock("@/auth/useAuth", () => ({
  useAuth: () => ({
    user: authState.user,
    can: authState.can,
    signOut: async () => {},
  }),
}))

vi.mock("@/hooks/useBranding", () => ({
  useBranding: () => ({ data: { schoolName: "Test School" } }),
}))

vi.mock("@/hooks/useSidebar", () => ({
  useSidebar: () => ({ setMobileOpen: () => {} }),
}))

vi.mock("@/theme/ThemeToggle", () => ({ ThemeToggle: () => null }))
vi.mock("@/components/layout/GlobalSearch", () => ({ GlobalSearch: () => null }))
vi.mock("@/components/layout/SchoolSwitcher", () => ({ SchoolSwitcher: () => null }))
vi.mock("@/components/layout/MessagesMenu", () => ({ MessagesMenu: () => null }))
vi.mock("@/components/layout/NotificationsMenu", () => ({ NotificationsMenu: () => null }))

function renderHeader() {
  render(
    <MemoryRouter>
      <TopHeader />
    </MemoryRouter>,
  )
}

describe("TopHeader", () => {
  afterEach(() => {
    cleanup()
  })

  it("hides the school calendar link when the user lacks events:view", () => {
    authState.can = (permission) => permission === "portal:view"
    renderHeader()
    expect(screen.queryByRole("link", { name: "School calendar" })).toBeNull()
  })

  it("shows the school calendar link when the user has events:view", () => {
    authState.can = (permission) => permission === "events:view"
    renderHeader()
    expect(screen.getByRole("link", { name: "School calendar" })).toBeTruthy()
  })
})
