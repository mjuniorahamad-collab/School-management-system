import { describe, expect, it } from "vitest"
import {
  assertScopeCovers,
  attendanceRecordScopeWhere,
  attendanceRegisterScopeWhere,
  isTeacherScopedForAttendance,
  resolveAttendanceScope,
  scopeCovers,
  type AttendanceScope,
} from "../src/modules/attendance/attendance.scope.js"

const TEACHER_ROLES = ["TEACHER"]
const ADMIN_ROLES = ["SCHOOL_ADMIN"]

const scope: AttendanceScope = {
  teacherId: "teacher-1",
  classes: [
    { classId: "class-10", sectionId: null },
    { classId: "class-9", sectionId: "section-a" },
  ],
}

function fakePrisma(
  teacher: { id: string } | null,
  classes: { classId: string; sectionId: string | null }[] = [],
) {
  let teacherQueries = 0
  let classQueries = 0
  return {
    get teacherQueries() {
      return teacherQueries
    },
    get classQueries() {
      return classQueries
    },
    client: {
      teacher: {
        findFirst: async () => {
          teacherQueries++
          return teacher
        },
      },
      teacherClass: {
        findMany: async () => {
          classQueries++
          return classes
        },
      },
    },
  }
}

describe("isTeacherScopedForAttendance", () => {
  it("restricts a plain TEACHER", () => {
    expect(isTeacherScopedForAttendance(TEACHER_ROLES)).toBe(true)
  })

  it("keeps school-wide access for staff roles", () => {
    expect(isTeacherScopedForAttendance(ADMIN_ROLES)).toBe(false)
    expect(isTeacherScopedForAttendance(["SUPER_ADMIN"])).toBe(false)
    expect(isTeacherScopedForAttendance(["RECEPTIONIST"])).toBe(false)
    expect(isTeacherScopedForAttendance(["PRINCIPAL"])).toBe(false)
  })

  it("treats TEACHER + staff role as school-wide", () => {
    expect(isTeacherScopedForAttendance(["TEACHER", "PRINCIPAL"])).toBe(false)
    expect(isTeacherScopedForAttendance(["TEACHER", "SCHOOL_ADMIN"])).toBe(false)
  })
})

describe("resolveAttendanceScope", () => {
  const actor = { id: "user-1", school: { id: "school-1", name: "Test" }, roles: TEACHER_ROLES }
  const adminActor = { id: "admin-1", school: { id: "school-1", name: "Test" }, roles: ADMIN_ROLES }

  it("returns null for school-wide staff without querying", async () => {
    const fake = fakePrisma({ id: "teacher-1" })
    const result = await resolveAttendanceScope(fake.client as never, adminActor)
    expect(result).toBeNull()
    expect(fake.teacherQueries).toBe(0)
    expect(fake.classQueries).toBe(0)
  })

  it("returns the teacher's class assignments", async () => {
    const fake = fakePrisma({ id: "teacher-1" }, [{ classId: "class-10", sectionId: null }])
    const result = await resolveAttendanceScope(fake.client as never, actor)
    expect(result).toEqual({
      teacherId: "teacher-1",
      classes: [{ classId: "class-10", sectionId: null }],
    })
    expect(fake.teacherQueries).toBe(1)
    expect(fake.classQueries).toBe(1)
  })

  it("rejects a TEACHER user with no linked Teacher profile", async () => {
    const fake = fakePrisma(null)
    await expect(resolveAttendanceScope(fake.client as never, actor)).rejects.toThrow(/not linked/i)
  })
})

describe("scopeCovers", () => {
  it("lets school-wide actors cover any class", () => {
    expect(scopeCovers(null, "class-10", null)).toBe(true)
    expect(scopeCovers(null, "class-9", "section-a")).toBe(true)
  })

  it("lets a whole-class assignment cover every section", () => {
    expect(scopeCovers(scope, "class-10", null)).toBe(true)
    expect(scopeCovers(scope, "class-10", "section-b")).toBe(true)
  })

  it("lets a section assignment cover only that section", () => {
    expect(scopeCovers(scope, "class-9", "section-a")).toBe(true)
    expect(scopeCovers(scope, "class-9", "section-b")).toBe(false)
    expect(scopeCovers(scope, "class-9", null)).toBe(false)
  })

  it("rejects a class that is not assigned", () => {
    expect(scopeCovers(scope, "class-8", "section-a")).toBe(false)
  })
})

describe("assertScopeCovers", () => {
  it("throws for an unassigned class", () => {
    expect(() => assertScopeCovers(scope, "class-8", null)).toThrow(/assigned classes/i)
  })

  it("does not throw for an assigned class or a school-wide actor", () => {
    expect(() => assertScopeCovers(scope, "class-10", "section-b")).not.toThrow()
    expect(() => assertScopeCovers(null, "class-8", null)).not.toThrow()
  })
})

describe("scope filters", () => {
  it("builds OR clauses for whole-class and section assignments", () => {
    expect(attendanceRecordScopeWhere(scope)).toEqual({
      OR: [{ classId: "class-10" }, { classId: "class-9", sectionId: "section-a" }],
    })
    expect(attendanceRegisterScopeWhere(scope)).toEqual({
      OR: [{ classId: "class-10" }, { classId: "class-9", sectionId: "section-a" }],
    })
  })

  it("matches no rows when the teacher has no assigned classes", () => {
    const empty: AttendanceScope = { teacherId: "teacher-1", classes: [] }
    expect(attendanceRecordScopeWhere(empty)).toEqual({ id: { in: [] } })
    expect(attendanceRegisterScopeWhere(empty)).toEqual({ id: { in: [] } })
  })
})
