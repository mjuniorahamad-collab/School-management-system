// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { MessagesMenu } from "@/components/layout/MessagesMenu"
import { useConversations, useUnreadCount } from "@/hooks/useMessages"

const authState = vi.hoisted(() => ({
  can: (permission: string): boolean => permission === "",
}))

vi.mock("@/auth/useAuth", () => ({
  useAuth: () => ({
    user: { id: "user-1", name: "Portal User" },
    can: authState.can,
  }),
}))

vi.mock("@/hooks/useMessages", () => ({
  useUnreadCount: vi.fn(() => ({ data: { total: 0 } })),
  useConversations: vi.fn(() => ({ data: { items: [] } })),
}))

describe("MessagesMenu", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it("does not call messages hooks when the user lacks messages:view", () => {
    authState.can = () => false
    const { container } = render(
      <MemoryRouter>
        <MessagesMenu />
      </MemoryRouter>,
    )

    expect(container.innerHTML).toBe("")
    expect(useUnreadCount).not.toHaveBeenCalled()
    expect(useConversations).not.toHaveBeenCalled()
  })

  it("renders the messages trigger when the user has messages:view", () => {
    authState.can = (permission) => permission === "messages:view"
    render(
      <MemoryRouter>
        <MessagesMenu />
      </MemoryRouter>,
    )

    expect(screen.getByRole("button", { name: "Messages" })).toBeTruthy()
    expect(useUnreadCount).toHaveBeenCalledTimes(1)
    expect(useConversations).toHaveBeenCalledTimes(1)
  })
})
