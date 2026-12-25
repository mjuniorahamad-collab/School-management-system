import { describe, expect, it } from "vitest"
import {
  isTeacherScopedForStudents,
  resolveStudentReadScope,
  scopeCoversClassSection,
  scopeCoversStudent,
  scopedStudentEnrollmentWhere,
  type StudentReadScope,
} from "../src/modules/students/student.scope.js"
import {
  DETAIL_INCLUDE,
  buildStudentDetailInclude,
} from "../src/modules/students/student.mapper.js"

const TEACHER_ROLES = ["TEACHER"]
const ADMIN_ROLES = ["SCHOOL_ADMIN"]

const scope: StudentReadScope = {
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

describe("isTeacherScopedForStudents", () => {
  it("restricts a plain TEACHER", () => {
    expect(isTeacherScopedForStudents(TEACHER_ROLES)).toBe(true)
  })

  it("keeps school-wide access for staff roles", () => {
    expect(isTeacherScopedForStudents(ADMIN_ROLES)).toBe(false)
    expect(isTeacherScopedForStudents(["SUPER_ADMIN"])).toBe(false)
    expect(isTeacherScopedForStudents(["RECEPTIONIST"])).toBe(false)
    expect(isTeacherScopedForStudents(["PRINCIPAL"])).toBe(false)
  })

  it("treats TEACHER + staff role as school-wide", () => {
    expect(isTeacherScopedForStudents(["TEACHER", "PRINCIPAL"])).toBe(false)
    expect(isTeacherScopedForStudents(["TEACHER", "SCHOOL_ADMIN"])).toBe(false)
  })
})

describe("resolveStudentReadScope", () => {
  const actor = { id: "user-1", school: { id: "school-1", name: "Test" }, roles: TEACHER_ROLES }
  const adminActor = { id: "admin-1", school: { id: "school-1", name: "Test" }, roles: ADMIN_ROLES }

  it("returns null for school-wide staff without querying", async () => {
    const fake = fakePrisma({ id: "teacher-1" })
    const result = await resolveStudentReadScope(fake.client as never, adminActor)
    expect(result).toBeNull()
    expect(fake.teacherQueries).toBe(0)
    expect(fake.classQueries).toBe(0)
  })

  it("returns the teacher's class assignments", async () => {
    const fake = fakePrisma({ id: "teacher-1" }, [{ classId: "class-10", sectionId: null }])
    const result = await resolveStudentReadScope(fake.client as never, actor)
    expect(result).toEqual({
      teacherId: "teacher-1",
      classes: [{ classId: "class-10", sectionId: null }],
    })
  })

  it("rejects a TEACHER user with no linked Teacher profile", async () => {
    const fake = fakePrisma(null)
    await expect(resolveStudentReadScope(fake.client as never, actor)).rejects.toThrow(/not linked/i)
  })
})

describe("scopeCoversClassSection", () => {
  it("lets school-wide actors cover any class", () => {
    expect(scopeCoversClassSection(null, "class-8", null)).toBe(true)
  })

  it("lets a whole-class assignment cover every section", () => {
    expect(scopeCoversClassSection(scope, "class-10", null)).toBe(true)
    expect(scopeCoversClassSection(scope, "class-10", "section-b")).toBe(true)
  })

  it("lets a section assignment cover only that section", () => {
    expect(scopeCoversClassSection(scope, "class-9", "section-a")).toBe(true)
    expect(scopeCoversClassSection(scope, "class-9", "section-b")).toBe(false)
    expect(scopeCoversClassSection(scope, "class-9", null)).toBe(false)
  })

  it("rejects a class that is not assigned", () => {
    expect(scopeCoversClassSection(scope, "class-8", "section-a")).toBe(false)
  })
})

describe("scopedStudentEnrollmentWhere", () => {
  it("builds OR clauses for whole-class and section assignments with session filter", () => {
    expect(scopedStudentEnrollmentWhere(scope, { sessionId: "session-1" })).toEqual({
      academicSessionId: "session-1",
      OR: [{ classId: "class-10" }, { classId: "class-9", sectionId: "section-a" }],
    })
  })

  it("combines requested class/section filters with the scope on the same row", () => {
    expect(
      scopedStudentEnrollmentWhere(scope, {
        sessionId: null,
        classId: "class-9",
        sectionId: "section-b",
      }),
    ).toEqual({
      classId: "class-9",
      sectionId: "section-b",
      OR: [{ classId: "class-10" }, { classId: "class-9", sectionId: "section-a" }],
    })
  })

  it("matches no rows when the teacher has no assigned classes", () => {
    const empty: StudentReadScope = { teacherId: "teacher-1", classes: [] }
    expect(scopedStudentEnrollmentWhere(empty, { sessionId: "session-1" })).toEqual({
      studentId: { in: [] },
    })
  })
})

describe("scopeCoversStudent", () => {
  const enrollments = [
    { classId: "class-10", sectionId: "section-b", academicSessionId: "session-1" },
    { classId: "class-8", sectionId: "section-a", academicSessionId: "session-1" },
  ]

  it("allows school-wide actors", () => {
    expect(scopeCoversStudent(null, enrollments, "session-1")).toBe(true)
  })

  it("allows a student enrolled in an assigned class/section in the read session", () => {
    expect(scopeCoversStudent(scope, enrollments, "session-1")).toBe(true)
  })

  it("rejects a student with no enrollment in the read session", () => {
    expect(scopeCoversStudent(scope, enrollments, "session-2")).toBe(false)
  })

  it("rejects a student only enrolled in unassigned classes", () => {
    const other = [
      { classId: "class-8", sectionId: "section-a", academicSessionId: "session-1" },
    ]
    expect(scopeCoversStudent(scope, other, "session-1")).toBe(false)
  })

  it("falls back to any session when no active session exists", () => {
    expect(scopeCoversStudent(scope, enrollments, null)).toBe(true)
  })
})

describe("buildStudentDetailInclude", () => {
  it("keeps the full include for school-wide actors", () => {
    expect(buildStudentDetailInclude(null, "session-1")).toBe(DETAIL_INCLUDE)
  })

  it("limits detail enrollments to assigned classes/sections in the active session", () => {
    const include = buildStudentDetailInclude(scope, "session-1") as {
      enrollments: { where: unknown }
    }
    expect(include.enrollments.where).toEqual({
      academicSessionId: "session-1",
      OR: [{ classId: "class-10" }, { classId: "class-9", sectionId: "section-a" }],
    })
  })

  it("does not filter by session when no active session exists", () => {
    const include = buildStudentDetailInclude(scope, null) as {
      enrollments: { where: unknown }
    }
    expect(include.enrollments.where).toEqual({
      OR: [{ classId: "class-10" }, { classId: "class-9", sectionId: "section-a" }],
    })
  })
})
