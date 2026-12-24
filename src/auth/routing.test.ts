import { describe, expect, it } from "vitest"
import {
  canAccessPath,
  canAccessTeacherPortal,
  defaultLandingPath,
  isPortalOnlyUser,
  isTeacherOnlyUser,
} from "./routing"
import type { AuthUser } from "./types"

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: "u-1",
    name: "Test User",
    email: "user@example.com",
    status: "ACTIVE",
    school: { id: "s-1", name: "Test School" },
    roles: ["PARENT"],
    permissions: ["portal:view"],
    memberships: [],
    ...overrides,
  }
}

const TEACHER_PERMISSIONS = [
  "dashboard:view",
  "students:view",
  "timetable:view",
  "attendance:view",
  "homework:view",
  "assignments:view",
  "exams:view",
  "results:view",
  "notices:view",
  "events:view",
  "library:view",
  "messages:view",
  "notifications:view",
]

const teacher = makeUser({
  roles: ["TEACHER"],
  permissions: TEACHER_PERMISSIONS,
})

describe("isPortalOnlyUser", () => {
  it("treats a null/undefined user as not portal-only", () => {
    expect(isPortalOnlyUser(null)).toBe(false)
    expect(isPortalOnlyUser(undefined)).toBe(false)
  })

  it("returns true for a parent (portal:view, no dashboard:view)", () => {
    const parent = makeUser({ roles: ["PARENT"], permissions: ["portal:view", "notifications:view"] })
    expect(isPortalOnlyUser(parent)).toBe(true)
  })

  it("returns true for a student", () => {
    const student = makeUser({ roles: ["STUDENT"], permissions: ["portal:view", "notifications:view"] })
    expect(isPortalOnlyUser(student)).toBe(true)
  })

  it("returns false for admin/staff roles that hold dashboard:view", () => {
    const admin = makeUser({ roles: ["SCHOOL_ADMIN"], permissions: ["dashboard:view", "settings:view"] })
    const teacherUser = makeUser({ roles: ["TEACHER"], permissions: ["dashboard:view", "students:view"] })
    expect(isPortalOnlyUser(admin)).toBe(false)
    expect(isPortalOnlyUser(teacherUser)).toBe(false)
  })

  it("returns false for SUPER_ADMIN (role bypass)", () => {
    const superAdmin = makeUser({ roles: ["SUPER_ADMIN"], permissions: [] })
    expect(isPortalOnlyUser(superAdmin)).toBe(false)
  })
})

describe("teacher role checks", () => {
  it("treats a plain TEACHER as teacher-only", () => {
    expect(isTeacherOnlyUser(teacher)).toBe(true)
  })

  it("does not treat an admin+TEACHER mix as teacher-only", () => {
    const adminTeacher = makeUser({
      roles: ["PRINCIPAL", "TEACHER"],
      permissions: ["dashboard:view", "students:view"],
    })
    expect(isTeacherOnlyUser(adminTeacher)).toBe(false)
  })

  it("does not treat parents/students or null as teacher-only", () => {
    expect(isTeacherOnlyUser(makeUser({ roles: ["PARENT"] }))).toBe(false)
    expect(isTeacherOnlyUser(null)).toBe(false)
  })

  it("lets teachers and staff into the Teacher Portal, not parents", () => {
    expect(canAccessTeacherPortal(teacher)).toBe(true)
    expect(canAccessTeacherPortal(makeUser({ roles: ["SCHOOL_ADMIN"], permissions: ["dashboard:view"] }))).toBe(true)
    expect(canAccessTeacherPortal(makeUser({ roles: ["SUPER_ADMIN"], permissions: [] }))).toBe(true)
    expect(canAccessTeacherPortal(makeUser({ roles: ["PARENT"], permissions: ["portal:view"] }))).toBe(false)
    expect(canAccessTeacherPortal(makeUser({ roles: ["STUDENT"], permissions: ["portal:view"] }))).toBe(false)
  })
})

describe("defaultLandingPath", () => {
  it("sends portal-only users to /portal", () => {
    const parent = makeUser({ roles: ["PARENT"], permissions: ["portal:view"] })
    expect(defaultLandingPath(parent)).toBe("/portal")
  })

  it("sends teacher-only users to /teacher", () => {
    expect(defaultLandingPath(teacher)).toBe("/teacher")
  })

  it("keeps admin+teacher mixes on /dashboard", () => {
    const adminTeacher = makeUser({
      roles: ["SCHOOL_ADMIN", "TEACHER"],
      permissions: ["dashboard:view", "settings:view"],
    })
    expect(defaultLandingPath(adminTeacher)).toBe("/dashboard")
  })

  it("sends dashboard users to /dashboard", () => {
    const admin = makeUser({ roles: ["SCHOOL_ADMIN"], permissions: ["dashboard:view"] })
    expect(defaultLandingPath(admin)).toBe("/dashboard")
    expect(defaultLandingPath(null)).toBe("/dashboard")
  })
})

describe("canAccessPath", () => {
  it("allows teachers into /teacher routes only, not admin routes", () => {
    expect(canAccessPath(teacher, "/teacher")).toBe(true)
    expect(canAccessPath(teacher, "/teacher/attendance")).toBe(true)
    expect(canAccessPath(teacher, "/students")).toBe(false)
    expect(canAccessPath(teacher, "/fees")).toBe(false)
    expect(canAccessPath(teacher, "/portal")).toBe(false)
  })

  it("blocks parents/students from the Teacher Portal and admin routes", () => {
    const parent = makeUser({ roles: ["PARENT"], permissions: ["portal:view"] })
    expect(canAccessPath(parent, "/teacher")).toBe(false)
    expect(canAccessPath(parent, "/portal")).toBe(true)
    expect(canAccessPath(parent, "/portal/notices")).toBe(true)
    expect(canAccessPath(parent, "/students")).toBe(false)
  })

  it("lets admins open /teacher and admin routes", () => {
    const admin = makeUser({ roles: ["SCHOOL_ADMIN"], permissions: ["dashboard:view", "students:view"] })
    expect(canAccessPath(admin, "/teacher")).toBe(true)
    expect(canAccessPath(admin, "/students")).toBe(true)
    expect(canAccessPath(admin, "/dashboard")).toBe(true)
  })
})
