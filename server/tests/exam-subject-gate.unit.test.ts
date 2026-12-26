import { beforeEach, describe, expect, it, vi } from "vitest"

const {
  getPrismaMock,
  isTaskAdminActorMock,
  requireActingTeacherMock,
  assertTeacherAssignmentFitMock,
} = vi.hoisted(() => ({
  getPrismaMock: vi.fn(),
  isTaskAdminActorMock: vi.fn(),
  requireActingTeacherMock: vi.fn(),
  assertTeacherAssignmentFitMock: vi.fn(),
}))

vi.mock("../src/lib/database.js", () => ({
  getPrisma: getPrismaMock,
}))

vi.mock("../src/modules/tasks/task-validation.js", () => ({
  isTaskAdminActor: isTaskAdminActorMock,
  requireActingTeacher: requireActingTeacherMock,
  assertTeacherAssignmentFit: assertTeacherAssignmentFitMock,
}))

vi.mock("../src/modules/audit-logs/audit-log.service.js", () => ({
  recordAudit: vi.fn(),
}))

import {
  deleteExam,
  updateExamStatus,
  updateExamSubjects,
} from "../src/modules/exams/exam.service.js"

const TEACHER_ACTOR = {
  schoolId: "school-1",
  userId: "user-teacher",
  roles: ["TEACHER"] as const,
  name: "Tara Teacher",
  email: "tara@school.test",
}

const ADMIN_ACTOR = {
  schoolId: "school-1",
  userId: "user-admin",
  roles: ["SCHOOL_ADMIN"] as const,
  name: "Admin User",
  email: "admin@school.test",
}

const SUBJECT_INPUT = {
  subjects: [
    { subjectId: "subject-math", teacherId: "teacher-1", maxMarks: 100, passMarks: 40 },
  ],
}

function makeFakePrisma(opts: { coverage?: number; otherTeachers?: number; subjectCount?: number } = {}) {
  const fake = {
    exam: {
      findFirst: vi.fn(async () => ({
        id: "exam-1",
        name: "Term 1 Examination",
        classId: "class-6",
        sectionId: "section-a",
        status: "DRAFT",
        publishedAt: null,
      })),
      update: vi.fn(async () => ({})),
      delete: vi.fn(async () => ({})),
    },
    examSubject: {
      count: vi.fn(async ({ where }: { where: { teacherId?: unknown } }) => {
        const filter = where.teacherId
        if (filter && typeof filter === "object" && "not" in filter) {
          return opts.otherTeachers ?? 0
        }
        return opts.coverage ?? 1
      }),
      deleteMany: vi.fn(async () => ({ count: 0 })),
      createMany: vi.fn(async () => ({ count: 0 })),
    },
    subject: {
      count: vi.fn(async () => opts.subjectCount ?? 0),
    },
    teacher: {
      count: vi.fn(async () => (opts.subjectCount === undefined ? 1 : 0)),
    },
    $transaction: vi.fn(async () => {
      throw new Error("transaction should not start for a rejected request")
    }),
  }
  return fake
}

describe("exam ownership gate on server actions", () => {
  beforeEach(() => {
    getPrismaMock.mockReset()
    isTaskAdminActorMock.mockReset()
    requireActingTeacherMock.mockReset()
    assertTeacherAssignmentFitMock.mockReset()

    isTaskAdminActorMock.mockImplementation((roles: readonly string[]) =>
      roles.includes("SCHOOL_ADMIN"),
    )
    requireActingTeacherMock.mockResolvedValue("teacher-1")
    assertTeacherAssignmentFitMock.mockResolvedValue(undefined)
  })

  it("rejects a teacher who is not assigned to the exam (updateExamStatus)", async () => {
    const fake = makeFakePrisma({ coverage: 0 })
    getPrismaMock.mockResolvedValue(fake)

    await expect(
      updateExamStatus("exam-1", { status: "PUBLISHED" }, TEACHER_ACTOR),
    ).rejects.toMatchObject({
      statusCode: 403,
      message: "Teachers may only manage exams they are assigned to",
    })

    expect(fake.exam.update).not.toHaveBeenCalled()
  })

  it("rejects a teacher who is not assigned to the exam (deleteExam)", async () => {
    const fake = makeFakePrisma({ coverage: 0 })
    getPrismaMock.mockResolvedValue(fake)

    await expect(deleteExam("exam-1", TEACHER_ACTOR)).rejects.toMatchObject({
      statusCode: 403,
      message: "Teachers may only manage exams they are assigned to",
    })

    expect(fake.exam.delete).not.toHaveBeenCalled()
    expect(fake.$transaction).not.toHaveBeenCalled()
  })

  it("rejects updateExamSubjects when another teacher has subject rows on the exam", async () => {
    const fake = makeFakePrisma({ coverage: 1, otherTeachers: 1 })
    getPrismaMock.mockResolvedValue(fake)

    await expect(updateExamSubjects("exam-1", SUBJECT_INPUT, TEACHER_ACTOR)).rejects.toMatchObject({
      statusCode: 403,
      message: "Teachers can only edit subjects when they are the only teacher assigned to this exam",
    })

    expect(fake.examSubject.count).toHaveBeenNthCalledWith(1, {
      where: { examId: "exam-1", teacherId: "teacher-1" },
    })
    expect(fake.examSubject.count).toHaveBeenNthCalledWith(2, {
      where: { examId: "exam-1", teacherId: { not: "teacher-1" } },
    })
    expect(fake.examSubject.deleteMany).not.toHaveBeenCalled()
    expect(fake.$transaction).not.toHaveBeenCalled()
  })

  it("rejects updateExamSubjects when the teacher is not assigned to the exam", async () => {
    const fake = makeFakePrisma({ coverage: 0 })
    getPrismaMock.mockResolvedValue(fake)

    await expect(updateExamSubjects("exam-1", SUBJECT_INPUT, TEACHER_ACTOR)).rejects.toMatchObject({
      statusCode: 403,
      message: "Teachers may only manage exams they are assigned to",
    })

    expect(fake.examSubject.deleteMany).not.toHaveBeenCalled()
    expect(fake.$transaction).not.toHaveBeenCalled()
  })

  it("lets the only assigned teacher pass the subject-update gate", async () => {
    const fake = makeFakePrisma({ coverage: 1, otherTeachers: 0, subjectCount: 0 })
    getPrismaMock.mockResolvedValue(fake)

    // The gate passes, then normal reference validation fails because the
    // minimal fake has no subject rows. This proves no ownership rejection fired.
    await expect(updateExamSubjects("exam-1", SUBJECT_INPUT, TEACHER_ACTOR)).rejects.toMatchObject({
      statusCode: 400,
      message: "One or more subjects were not found in this school",
    })

    expect(fake.examSubject.count).toHaveBeenCalledTimes(2)
    expect(fake.examSubject.deleteMany).not.toHaveBeenCalled()
  })

  it("keeps administrator subject updates free of teacher ownership checks", async () => {
    const fake = makeFakePrisma({ coverage: 0, subjectCount: 0 })
    getPrismaMock.mockResolvedValue(fake)

    await expect(updateExamSubjects("exam-1", SUBJECT_INPUT, ADMIN_ACTOR)).rejects.toMatchObject({
      statusCode: 400,
      message: "One or more subjects were not found in this school",
    })

    expect(requireActingTeacherMock).not.toHaveBeenCalled()
    expect(fake.examSubject.count).not.toHaveBeenCalled()
  })
})
