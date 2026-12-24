// @vitest-environment jsdom
import { describe, expect, it, afterEach, beforeEach, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { AuthProvider } from "@/auth/AuthContext"
import { clearActiveSchoolId } from "@/auth/activeSchool"
import { TeacherRoute } from "@/routes/TeacherRoute"
import { ProtectedRoute } from "@/routes/ProtectedRoute"
import type { AuthUser } from "@/auth/types"

const TEACHER: AuthUser = {
  id: "teacher-1",
  school: { id: "school-a", name: "Bright Future" },
  name: "Tara Teacher",
  email: "tara@school.test",
  status: "ACTIVE",
  roles: ["TEACHER"],
  permissions: ["dashboard:view", "students:view", "attendance:view", "portal:view"],
  memberships: [{ id: "school-a", name: "Bright Future", role: "TEACHER" }],
}

const PARENT: AuthUser = {
  ...TEACHER,
  id: "parent-1",
  name: "Pia Parent",
  email: "pia@school.test",
  roles: ["PARENT"],
  permissions: ["portal:view"],
}

const ADMIN: AuthUser = {
  ...TEACHER,
  id: "admin-1",
  name: "Ada Admin",
  email: "ada@school.test",
  roles: ["SCHOOL_ADMIN"],
  permissions: ["dashboard:view", "students:view"],
}

const json = (data: unknown, ok = true, status = 200) =>
  ({
    ok,
    status,
    headers: new Headers(),
    text: () => Promise.resolve(JSON.stringify(data)),
  }) as unknown as Response

const originalFetch = globalThis.fetch

function mockSession(user: AuthUser) {
  globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
    if (String(url).endsWith("/auth/me")) return json({ data: { user } })
    return json({ data: {} })
  }) as unknown as typeof fetch
}

function renderTeacherRoutes(initialPath: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<div>login page</div>} />
            <Route path="/portal" element={<div>student portal</div>} />
            <Route path="/dashboard" element={<div>admin dashboard</div>} />
            <Route
              path="/teacher"
              element={
                <ProtectedRoute>
                  <TeacherRoute>
                    <div>teacher shell</div>
                  </TeacherRoute>
                </ProtectedRoute>
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe("TeacherRoute guard", () => {
  beforeEach(() => {
    clearActiveSchoolId()
  })

  afterEach(() => {
    cleanup()
    globalThis.fetch = originalFetch
    clearActiveSchoolId()
  })

  it("lets a teacher into the Teacher Portal", async () => {
    mockSession(TEACHER)
    renderTeacherRoutes("/teacher")
    await screen.findByText("teacher shell")
  })

  it("lets an admin open the Teacher Portal", async () => {
    mockSession(ADMIN)
    renderTeacherRoutes("/teacher")
    await screen.findByText("teacher shell")
  })

  it("redirects a parent away from the Teacher Portal to /portal", async () => {
    mockSession(PARENT)
    renderTeacherRoutes("/teacher")
    await screen.findByText("student portal")
    expect(screen.queryByText("teacher shell")).toBeNull()
  })

  it("redirects a signed-out user to /login", async () => {
    globalThis.fetch = vi.fn(async () =>
      json({ error: { code: "UNAUTHORIZED", message: "Authentication required" } }, false, 401),
    ) as unknown as typeof fetch
    renderTeacherRoutes("/teacher")
    await screen.findByText("login page")
    expect(screen.queryByText("teacher shell")).toBeNull()
  })
})
