// @vitest-environment jsdom
import { describe, expect, it, afterEach, beforeAll, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { AuthContext } from "@/auth/context"
import type { AuthContextValue } from "@/auth/context"
import type { AuthUser } from "@/auth/types"
import { TeacherShell } from "@/components/layout/TeacherShell"
import { findTeacherNavItem, getAllTeacherNavItems, getVisibleTeacherNavSections } from "@/routes/teacherNavigation"
import { ThemeProvider } from "@/theme/ThemeProvider"

vi.mock("@/hooks/useBranding", () => ({
  useBranding: () => ({ data: { schoolName: "Bright Future", tagline: "Learn well" } }),
}))

const TEACHER_USER: AuthUser = {
  id: "teacher-1",
  school: { id: "school-a", name: "Bright Future" },
  name: "Tara Teacher",
  email: "tara@school.test",
  status: "ACTIVE",
  roles: ["TEACHER"],
  permissions: [
    "dashboard:view",
    "timetable:view",
    "attendance:view",
    "homework:view",
    "assignments:view",
    "exams:view",
    "results:view",
    "students:view",
    "notices:view",
    "events:view",
    "library:view",
    "messages:view",
    "notifications:view",
  ],
  memberships: [],
}

function makeAuth(user: AuthUser): AuthContextValue {
  return {
    user,
    isLoading: false,
    isError: false,
    refetch: () => {},
    can: (permission: string) => user.roles.includes("SUPER_ADMIN") || user.permissions.includes(permission),
    signIn: async () => user,
    signUp: async () => user,
    signOut: async () => {},
    memberships: user.memberships,
    activeSchoolId: user.school.id,
    switchSchool: async () => {},
  }
}

function renderShell(user: AuthUser = TEACHER_USER) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthContext.Provider value={makeAuth(user)}>
          <MemoryRouter initialEntries={["/teacher"]}>
            <Routes>
              <Route path="/teacher" element={<TeacherShell />}>
                <Route index element={<div>teacher home content</div>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </AuthContext.Provider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
}

describe("TeacherShell", () => {
  beforeAll(() => {
    if (!window.matchMedia) {
      Object.defineProperty(window, "matchMedia", {
        writable: true,
        value: (query: string) => ({
          matches: false,
          media: query,
          onchange: null,
          addEventListener: () => {},
          removeEventListener: () => {},
          addListener: () => {},
          removeListener: () => {},
          dispatchEvent: () => false,
        }),
      })
    }
  })

  afterEach(() => {
    cleanup()
  })

  it("renders the teacher home and all ready module links", () => {
    renderShell()
    expect(screen.getByText("teacher home content")).toBeTruthy()
    expect(screen.getByRole("heading", { name: "Teacher Portal" })).toBeTruthy()
    expect(screen.getAllByRole("link", { name: /^home$/i }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole("link", { name: /^timetable$/i }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole("link", { name: /^attendance$/i }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole("link", { name: /^homework$/i }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole("link", { name: /^assignments$/i }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole("link", { name: /^exams$/i }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole("link", { name: /^results$/i }).length).toBeGreaterThan(0)
  })

  it("shows every ready teacher module link", () => {
    renderShell()
    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href") ?? "")
    const teacherModuleLinks = links.filter((href) => href.startsWith("/teacher/"))
    expect(new Set(teacherModuleLinks)).toEqual(
      new Set([
        "/teacher/timetable",
        "/teacher/attendance",
        "/teacher/homework",
        "/teacher/assignments",
        "/teacher/exams",
        "/teacher/results",
        "/teacher/students",
        "/teacher/notices",
        "/teacher/events",
        "/teacher/library",
        "/teacher/messages",
        "/teacher/notifications",
      ]),
    )
  })

  it("does not show admin dashboard links in the teacher navigation", () => {
    renderShell()
    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href") ?? "")
    expect(links.every((href) => href === "" || href.startsWith("/teacher"))).toBe(true)
    expect(screen.queryByRole("link", { name: /fees management/i })).toBeNull()
    expect(screen.queryByRole("link", { name: /users & roles/i })).toBeNull()
  })

  it("exposes only ready pages through navigation helpers", () => {
    const readyPaths = [
      "/teacher",
      "/teacher/timetable",
      "/teacher/attendance",
      "/teacher/homework",
      "/teacher/assignments",
      "/teacher/exams",
      "/teacher/results",
      "/teacher/students",
      "/teacher/notices",
      "/teacher/events",
      "/teacher/library",
      "/teacher/messages",
      "/teacher/notifications",
    ]
    expect(getAllTeacherNavItems().map((item) => item.path)).toEqual(readyPaths)
    expect(getVisibleTeacherNavSections().flatMap((section) => section.items.map((item) => item.path))).toEqual(readyPaths)
    expect(findTeacherNavItem("/teacher/timetable")?.label).toBe("Timetable")
    expect(findTeacherNavItem("/teacher/attendance")?.label).toBe("Attendance")
    expect(findTeacherNavItem("/teacher/homework")?.label).toBe("Homework")
    expect(findTeacherNavItem("/teacher/assignments")?.label).toBe("Assignments")
    expect(findTeacherNavItem("/teacher/exams")?.label).toBe("Exams")
    expect(findTeacherNavItem("/teacher/results")?.label).toBe("Results")
    expect(findTeacherNavItem("/teacher/students")?.label).toBe("Students")
    expect(findTeacherNavItem("/teacher/notices")?.label).toBe("Notices")
    expect(findTeacherNavItem("/teacher/events")?.label).toBe("Events")
    expect(findTeacherNavItem("/teacher/library")?.label).toBe("Library")
    expect(findTeacherNavItem("/teacher/messages")?.label).toBe("Messages")
    expect(findTeacherNavItem("/teacher/notifications")?.label).toBe("Notifications")
  })
})
