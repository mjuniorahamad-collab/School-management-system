// @vitest-environment jsdom
import { describe, expect, it, afterEach, beforeEach, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { AuthProvider } from "@/auth/AuthContext"
import { clearActiveSchoolId } from "@/auth/activeSchool"
import { AdminRoute } from "@/routes/AdminRoute"
import { ProtectedRoute } from "@/routes/ProtectedRoute"
import type { AuthUser } from "@/auth/types"

const TEACHER: AuthUser = {
  id: "teacher-1",
  school: { id: "school-a", name: "Bright Future" },
  name: "Tara Teacher",
  email: "tara@school.test",
  status: "ACTIVE",
  roles: ["TEACHER"],
  permissions: ["dashboard:view", "students:view"],
  memberships: [],
}

const ADMIN: AuthUser = {
  ...TEACHER,
  id: "admin-1",
  name: "Ada Admin",
  email: "ada@school.test",
  roles: ["SCHOOL_ADMIN"],
  permissions: ["dashboard:view", "students:view"],
}

const PARENT: AuthUser = {
  ...TEACHER,
  id: "parent-1",
  name: "Pat Parent",
  email: "pat@school.test",
  roles: ["PARENT"],
  permissions: ["portal:view", "notifications:view"],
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

function renderAdminRoutes(initialPath: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<div>login page</div>} />
            <Route path="/teacher" element={<div>teacher portal</div>} />
            <Route
              path="/portal"
              element={
                <ProtectedRoute>
                  <AdminRoute>
                    <div>portal home</div>
                  </AdminRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/notifications"
              element={
                <ProtectedRoute>
                  <AdminRoute>
                    <div>notifications page</div>
                  </AdminRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/students"
              element={
                <ProtectedRoute>
                  <AdminRoute>
                    <div>admin students page</div>
                  </AdminRoute>
                </ProtectedRoute>
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe("AdminRoute guard", () => {
  beforeEach(() => {
    clearActiveSchoolId()
  })

  afterEach(() => {
    cleanup()
    globalThis.fetch = originalFetch
    clearActiveSchoolId()
  })

  it("redirects a teacher-only user from an admin URL to /teacher", async () => {
    mockSession(TEACHER)
    renderAdminRoutes("/students")
    await screen.findByText("teacher portal")
    expect(screen.queryByText("admin students page")).toBeNull()
  })

  it("lets an admin open an admin URL", async () => {
    mockSession(ADMIN)
    renderAdminRoutes("/students")
    await screen.findByText("admin students page")
  })

  it("keeps an admin+teacher mix on the admin URL", async () => {
    mockSession({ ...TEACHER, id: "mix-1", email: "mix@school.test", roles: ["PRINCIPAL", "TEACHER"] })
    renderAdminRoutes("/students")
    await screen.findByText("admin students page")
  })

  it("redirects a portal-only parent from an admin URL to /portal", async () => {
    mockSession(PARENT)
    renderAdminRoutes("/students")
    await screen.findByText("portal home")
    expect(screen.queryByText("admin students page")).toBeNull()
  })

  it("lets a portal-only parent open /portal and /notifications", async () => {
    mockSession(PARENT)
    renderAdminRoutes("/portal")
    await screen.findByText("portal home")
    cleanup()
    mockSession(PARENT)
    renderAdminRoutes("/notifications")
    await screen.findByText("notifications page")
  })
})
