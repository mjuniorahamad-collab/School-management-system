import { Prisma } from "@prisma/client"
import { forbiddenError } from "../../lib/ApiError.js"
import { ROLE_NAMES, SUPER_ADMIN_ROLE } from "../../permissions/permissions.js"

type PrismaClient = Prisma.TransactionClient

/** Roles that keep school-wide exam read access even if they also hold TEACHER. */
const SCHOOL_WIDE_ROLES = new Set<string>([
  SUPER_ADMIN_ROLE,
  ROLE_NAMES.SCHOOL_ADMIN,
  ROLE_NAMES.PRINCIPAL,
  ROLE_NAMES.ACCOUNTANT,
  ROLE_NAMES.LIBRARIAN,
  ROLE_NAMES.TRANSPORT_MANAGER,
  ROLE_NAMES.RECEPTIONIST,
])

export interface ExamReadScope {
  teacherId: string
  subjectIds: string[]
  /** TeacherClass assignments. `sectionId: null` covers every section of the class. */
  classes: { classId: string; sectionId: string | null }[]
}

interface ExamActor {
  schoolId: string
  userId: string
  roles: readonly string[]
}

/**
 * True when the actor may only read exams for their own teacher subjects and
 * assigned classes. Staff roles stay school-wide.
 */
export function isExamReadScoped(roles: readonly string[]): boolean {
  return roles.includes(ROLE_NAMES.TEACHER) && !roles.some((role) => SCHOOL_WIDE_ROLES.has(role))
}

/**
 * Resolves the teacher exam read scope from the linked Teacher profile
 * (`Teacher.userId`). Returns null for school-wide staff. Throws when a
 * TEACHER-role user has no linked Teacher profile.
 */
export async function resolveExamReadScope(
  prisma: PrismaClient,
  actor: ExamActor,
): Promise<ExamReadScope | null> {
  if (!isExamReadScoped(actor.roles)) return null

  const teacher = await prisma.teacher.findFirst({
    where: { schoolId: actor.schoolId, userId: actor.userId },
    select: { id: true },
  })
  if (!teacher) {
    throw forbiddenError("Your account is not linked to a teacher profile in this school")
  }

  const [subjectRows, classRows] = await Promise.all([
    prisma.teacherSubject.findMany({
      where: { teacherId: teacher.id, subject: { schoolId: actor.schoolId } },
      select: { subjectId: true },
    }),
    prisma.teacherClass.findMany({
      where: { teacherId: teacher.id, class: { schoolId: actor.schoolId } },
      select: { classId: true, sectionId: true },
    }),
  ])

  return {
    teacherId: teacher.id,
    subjectIds: subjectRows.map((row) => row.subjectId),
    classes: classRows,
  }
}

/**
 * Prisma filter for exam reads. A teacher sees exams they are assigned to on a
 * subject row, plus exams for an assigned class/section that include one of
 * their subjects. A whole-class exam (sectionId null) applies to every section.
 */
export function examScopeWhere(scope: ExamReadScope): {
  OR: Array<Record<string, unknown>>
} {
  const classClauses = scope.classes.map((item) => {
    if (item.sectionId === null) return { classId: item.classId }
    return {
      classId: item.classId,
      OR: [{ sectionId: item.sectionId }, { sectionId: null }],
    }
  })

  const or: Array<Record<string, unknown>> = [
    { subjects: { some: { teacherId: scope.teacherId } } },
  ]

  if (scope.subjectIds.length > 0 && classClauses.length > 0) {
    or.push({
      OR: classClauses,
      subjects: { some: { subjectId: { in: scope.subjectIds } } },
    })
  }

  return { OR: or }
}

/** Detail read check: mirrors `examScopeWhere` for a single exam row. */
export function scopeCoversExam(
  scope: ExamReadScope | null,
  exam: {
    classId: string
    sectionId: string | null
    subjects: { teacherId: string; subjectId: string }[]
  },
): boolean {
  if (!scope) return true
  if (exam.subjects.some((subject) => subject.teacherId === scope.teacherId)) return true
  if (!exam.subjects.some((subject) => scope.subjectIds.includes(subject.subjectId))) return false
  return scope.classes.some((item) => {
    if (item.classId !== exam.classId) return false
    if (item.sectionId === null) return true
    return exam.sectionId === null || exam.sectionId === item.sectionId
  })
}

/** Subject rows visible to the actor within an in-scope exam. */
export function scopeCoversExamSubject(
  scope: ExamReadScope | null,
  subject: { teacherId: string; subjectId: string },
): boolean {
  if (!scope) return true
  return subject.teacherId === scope.teacherId || scope.subjectIds.includes(subject.subjectId)
}
