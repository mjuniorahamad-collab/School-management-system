import { describe, expect, it } from "vitest"
import {
  isTaskReadScoped,
  resolveTaskReadScope,
  scopeCoversTask,
  taskScopeWhere,
  type TaskReadScope,
} from "../src/modules/tasks/task.scope.js"

const TEACHER_ROLES = ["TEACHER"]

const scope: TaskReadScope = {
  teacherId: "teacher-1",
  subjectIds: ["subject-math"],
  classes: [
    { classId: "class-10", sectionId: null },
    { classId: "class-9", sectionId: "section-a" },
  ],
}

function fakePrisma(
  teacher: { id: string } | null,
  subjects: { subjectId: string }[] = [],
  classes: { classId: string; sectionId: string | null }[] = [],
) {
  let teacherQueries = 0
  let subjectQueries = 0
  let classQueries = 0
  return {
    get teacherQueries() {
      return teacherQueries
    },
    get subjectQueries() {
      return subjectQueries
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
      teacherSubject: {
        findMany: async () => {
          subjectQueries++
          return subjects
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

describe("isTaskReadScoped", () => {
  it("restricts a plain TEACHER", () => {
    expect(isTaskReadScoped(TEACHER_ROLES)).toBe(true)
  })

  it("keeps school-wide access for staff roles", () => {
    expect(isTaskReadScoped(["SCHOOL_ADMIN"])).toBe(false)
    expect(isTaskReadScoped(["SUPER_ADMIN"])).toBe(false)
    expect(isTaskReadScoped(["PRINCIPAL"])).toBe(false)
  })

  it("treats TEACHER + staff role as school-wide", () => {
    expect(isTaskReadScoped(["TEACHER", "PRINCIPAL"])).toBe(false)
    expect(isTaskReadScoped(["TEACHER", "SCHOOL_ADMIN"])).toBe(false)
  })
})

describe("resolveTaskReadScope", () => {
  const actor = { schoolId: "school-1", userId: "user-1", roles: TEACHER_ROLES }
  const adminActor = { schoolId: "school-1", userId: "admin-1", roles: ["SCHOOL_ADMIN"] }

  it("returns null for school-wide staff without querying", async () => {
    const fake = fakePrisma({ id: "teacher-1" })
    const result = await resolveTaskReadScope(fake.client as never, adminActor)
    expect(result).toBeNull()
    expect(fake.teacherQueries).toBe(0)
    expect(fake.subjectQueries).toBe(0)
    expect(fake.classQueries).toBe(0)
  })

  it("returns the teacher's subjects and class assignments", async () => {
    const fake = fakePrisma(
      { id: "teacher-1" },
      [{ subjectId: "subject-math" }],
      [{ classId: "class-10", sectionId: null }],
    )
    const result = await resolveTaskReadScope(fake.client as never, actor)
    expect(result).toEqual({
      teacherId: "teacher-1",
      subjectIds: ["subject-math"],
      classes: [{ classId: "class-10", sectionId: null }],
    })
  })

  it("rejects a TEACHER user with no linked Teacher profile", async () => {
    const fake = fakePrisma(null)
    await expect(resolveTaskReadScope(fake.client as never, actor)).rejects.toThrow(/not linked/i)
  })
})

describe("taskScopeWhere", () => {
  it("builds own-task and assigned class/subject clauses", () => {
    expect(taskScopeWhere(scope)).toEqual({
      OR: [
        { teacherId: "teacher-1" },
        {
          subjectId: { in: ["subject-math"] },
          OR: [
            { classId: "class-10" },
            {
              classId: "class-9",
              OR: [{ sectionId: "section-a" }, { sectionId: null }],
            },
          ],
        },
      ],
    })
  })

  it("keeps only the own-task clause when the teacher has no assigned classes or subjects", () => {
    const empty: TaskReadScope = { teacherId: "teacher-1", subjectIds: [], classes: [] }
    expect(taskScopeWhere(empty)).toEqual({ OR: [{ teacherId: "teacher-1" }] })
  })
})

describe("scopeCoversTask", () => {
  const task = {
    teacherId: "teacher-2",
    subjectId: "subject-math",
    classId: "class-9",
    sectionId: "section-a",
  }

  it("allows school-wide actors", () => {
    expect(scopeCoversTask(null, task)).toBe(true)
  })

  it("always allows the teacher's own tasks", () => {
    expect(scopeCoversTask(scope, { ...task, teacherId: "teacher-1" })).toBe(true)
    expect(
      scopeCoversTask(scope, {
        teacherId: "teacher-1",
        subjectId: "subject-other",
        classId: "class-7",
        sectionId: null,
      }),
    ).toBe(true)
  })

  it("allows a task for an assigned subject and class/section", () => {
    expect(scopeCoversTask(scope, task)).toBe(true)
  })

  it("allows a whole-class task to a section-assigned teacher", () => {
    expect(scopeCoversTask(scope, { ...task, sectionId: null })).toBe(true)
  })

  it("rejects another section, class, or subject", () => {
    expect(scopeCoversTask(scope, { ...task, sectionId: "section-b" })).toBe(false)
    expect(scopeCoversTask(scope, { ...task, classId: "class-8" })).toBe(false)
    expect(scopeCoversTask(scope, { ...task, subjectId: "subject-science" })).toBe(false)
  })
})
