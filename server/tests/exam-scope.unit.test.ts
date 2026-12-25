import { describe, expect, it } from "vitest"
import {
  examScopeWhere,
  isExamReadScoped,
  resolveExamReadScope,
  scopeCoversExam,
  scopeCoversExamSubject,
  type ExamReadScope,
} from "../src/modules/exams/exam.scope.js"

const TEACHER_ROLES = ["TEACHER"]

const scope: ExamReadScope = {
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

describe("isExamReadScoped", () => {
  it("restricts a plain TEACHER", () => {
    expect(isExamReadScoped(TEACHER_ROLES)).toBe(true)
  })

  it("keeps school-wide access for staff roles", () => {
    expect(isExamReadScoped(["SCHOOL_ADMIN"])).toBe(false)
    expect(isExamReadScoped(["SUPER_ADMIN"])).toBe(false)
    expect(isExamReadScoped(["PRINCIPAL"])).toBe(false)
  })

  it("treats TEACHER + staff role as school-wide", () => {
    expect(isExamReadScoped(["TEACHER", "PRINCIPAL"])).toBe(false)
    expect(isExamReadScoped(["TEACHER", "SCHOOL_ADMIN"])).toBe(false)
  })
})

describe("resolveExamReadScope", () => {
  const actor = { schoolId: "school-1", userId: "user-1", roles: TEACHER_ROLES }
  const adminActor = { schoolId: "school-1", userId: "admin-1", roles: ["SCHOOL_ADMIN"] }

  it("returns null for school-wide staff without querying", async () => {
    const fake = fakePrisma({ id: "teacher-1" })
    const result = await resolveExamReadScope(fake.client as never, adminActor)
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
    const result = await resolveExamReadScope(fake.client as never, actor)
    expect(result).toEqual({
      teacherId: "teacher-1",
      subjectIds: ["subject-math"],
      classes: [{ classId: "class-10", sectionId: null }],
    })
  })

  it("rejects a TEACHER user with no linked Teacher profile", async () => {
    const fake = fakePrisma(null)
    await expect(resolveExamReadScope(fake.client as never, actor)).rejects.toThrow(/not linked/i)
  })
})

describe("examScopeWhere", () => {
  it("builds assigned-subject-row and class/subject clauses", () => {
    expect(examScopeWhere(scope)).toEqual({
      OR: [
        { subjects: { some: { teacherId: "teacher-1" } } },
        {
          OR: [
            { classId: "class-10" },
            {
              classId: "class-9",
              OR: [{ sectionId: "section-a" }, { sectionId: null }],
            },
          ],
          subjects: { some: { subjectId: { in: ["subject-math"] } } },
        },
      ],
    })
  })

  it("keeps only the assigned-subject-row clause when the teacher has no assigned classes or subjects", () => {
    const empty: ExamReadScope = { teacherId: "teacher-1", subjectIds: [], classes: [] }
    expect(examScopeWhere(empty)).toEqual({
      OR: [{ subjects: { some: { teacherId: "teacher-1" } } }],
    })
  })
})

describe("scopeCoversExam", () => {
  const exam = {
    classId: "class-9",
    sectionId: "section-a",
    subjects: [{ teacherId: "teacher-2", subjectId: "subject-math" }],
  }

  it("allows school-wide actors", () => {
    expect(scopeCoversExam(null, exam)).toBe(true)
  })

  it("allows an exam the teacher is assigned to on a subject row", () => {
    expect(
      scopeCoversExam(scope, {
        classId: "class-8",
        sectionId: null,
        subjects: [{ teacherId: "teacher-1", subjectId: "subject-science" }],
      }),
    ).toBe(true)
  })

  it("allows an exam for an assigned class/section that includes an assigned subject", () => {
    expect(scopeCoversExam(scope, exam)).toBe(true)
  })

  it("allows a whole-class exam to a section-assigned teacher", () => {
    expect(scopeCoversExam(scope, { ...exam, sectionId: null })).toBe(true)
  })

  it("rejects another section, class, or subject", () => {
    expect(scopeCoversExam(scope, { ...exam, sectionId: "section-b" })).toBe(false)
    expect(scopeCoversExam(scope, { ...exam, classId: "class-8" })).toBe(false)
    expect(
      scopeCoversExam(scope, {
        ...exam,
        subjects: [{ teacherId: "teacher-2", subjectId: "subject-science" }],
      }),
    ).toBe(false)
  })
})

describe("scopeCoversExamSubject", () => {
  it("shows all subject rows to school-wide actors", () => {
    expect(scopeCoversExamSubject(null, { teacherId: "t2", subjectId: "sci" })).toBe(true)
  })

  it("shows the teacher's own subject rows and assigned subjects", () => {
    expect(
      scopeCoversExamSubject(scope, { teacherId: "teacher-1", subjectId: "subject-science" }),
    ).toBe(true)
    expect(
      scopeCoversExamSubject(scope, { teacherId: "teacher-2", subjectId: "subject-math" }),
    ).toBe(true)
  })

  it("hides other teachers' rows for subjects not assigned to the teacher", () => {
    expect(
      scopeCoversExamSubject(scope, { teacherId: "teacher-2", subjectId: "subject-science" }),
    ).toBe(false)
  })
})
