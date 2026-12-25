import { describe, expect, it } from "vitest"
import {
  assertTimetableWriteOwnership,
  isTeacherScopedForTimetable,
  resolveTimetableWriteScope,
  type TimetableWriteScope,
} from "../src/modules/timetable/timetable.scope.js"

const TEACHER_ROLES = ["TEACHER"]
const ADMIN_ROLES = ["SCHOOL_ADMIN"]

const scope: TimetableWriteScope = { teacherId: "teacher-1" }

function fakePrisma(teacher: { id: string } | null) {
  let teacherQueries = 0
  return {
    get teacherQueries() {
      return teacherQueries
    },
    client: {
      teacher: {
        findFirst: async () => {
          teacherQueries++
          return teacher
        },
      },
    },
  }
}

describe("isTeacherScopedForTimetable", () => {
  it("restricts a plain TEACHER", () => {
    expect(isTeacherScopedForTimetable(TEACHER_ROLES)).toBe(true)
  })

  it("keeps school-wide access for staff roles", () => {
    expect(isTeacherScopedForTimetable(ADMIN_ROLES)).toBe(false)
    expect(isTeacherScopedForTimetable(["SUPER_ADMIN"])).toBe(false)
    expect(isTeacherScopedForTimetable(["RECEPTIONIST"])).toBe(false)
    expect(isTeacherScopedForTimetable(["PRINCIPAL"])).toBe(false)
  })

  it("treats TEACHER + staff role as school-wide", () => {
    expect(isTeacherScopedForTimetable(["TEACHER", "PRINCIPAL"])).toBe(false)
    expect(isTeacherScopedForTimetable(["TEACHER", "SCHOOL_ADMIN"])).toBe(false)
  })
})

describe("resolveTimetableWriteScope", () => {
  const actor = { id: "user-1", school: { id: "school-1", name: "Test" }, roles: TEACHER_ROLES }
  const adminActor = { id: "admin-1", school: { id: "school-1", name: "Test" }, roles: ADMIN_ROLES }

  it("returns null for school-wide staff without querying", async () => {
    const fake = fakePrisma({ id: "teacher-1" })
    const result = await resolveTimetableWriteScope(fake.client as never, adminActor)
    expect(result).toBeNull()
    expect(fake.teacherQueries).toBe(0)
  })

  it("returns the linked teacher profile id", async () => {
    const fake = fakePrisma({ id: "teacher-1" })
    const result = await resolveTimetableWriteScope(fake.client as never, actor)
    expect(result).toEqual({ teacherId: "teacher-1" })
    expect(fake.teacherQueries).toBe(1)
  })

  it("rejects a TEACHER user with no linked Teacher profile", async () => {
    const fake = fakePrisma(null)
    await expect(resolveTimetableWriteScope(fake.client as never, actor)).rejects.toThrow(/not linked/i)
  })
})

describe("assertTimetableWriteOwnership", () => {
  it("lets school-wide actors write any teacher's periods", () => {
    expect(() => assertTimetableWriteOwnership(null, "teacher-2")).not.toThrow()
  })

  it("lets a teacher write their own periods", () => {
    expect(() => assertTimetableWriteOwnership(scope, "teacher-1")).not.toThrow()
  })

  it("rejects a teacher writing another teacher's periods", () => {
    expect(() => assertTimetableWriteOwnership(scope, "teacher-2")).toThrow(/own teacher profile/i)
  })
})
