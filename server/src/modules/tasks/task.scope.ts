import { Prisma } from "@prisma/client"
import { forbiddenError } from "../../lib/ApiError.js"
import { ROLE_NAMES, SUPER_ADMIN_ROLE } from "../../permissions/permissions.js"

type PrismaClient = Prisma.TransactionClient

/** Roles that keep school-wide task read access even if they also hold TEACHER. */
const SCHOOL_WIDE_ROLES = new Set<string>([
  SUPER_ADMIN_ROLE,
  ROLE_NAMES.SCHOOL_ADMIN,
  ROLE_NAMES.PRINCIPAL,
  ROLE_NAMES.ACCOUNTANT,
  ROLE_NAMES.LIBRARIAN,
  ROLE_NAMES.TRANSPORT_MANAGER,
  ROLE_NAMES.RECEPTIONIST,
])

export interface TaskReadScope {
  teacherId: string
  subjectIds: string[]
  /** TeacherClass assignments. `sectionId: null` covers every section of the class. */
  classes: { classId: string; sectionId: string | null }[]
}

interface TaskActor {
  schoolId: string
  userId: string
  roles: readonly string[]
}

/**
 * True when the actor may only read tasks (homework/assignments) for their own
 * teacher profile and assigned classes/subjects. Staff roles stay school-wide.
 */
export function isTaskReadScoped(roles: readonly string[]): boolean {
  return roles.includes(ROLE_NAMES.TEACHER) && !roles.some((role) => SCHOOL_WIDE_ROLES.has(role))
}

/**
 * Resolves the teacher task read scope from the linked Teacher profile
 * (`Teacher.userId`). Returns null for school-wide staff. Throws when a
 * TEACHER-role user has no linked Teacher profile.
 */
export async function resolveTaskReadScope(
  prisma: PrismaClient,
  actor: TaskActor,
): Promise<TaskReadScope | null> {
  if (!isTaskReadScoped(actor.roles)) return null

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
 * Prisma filter for task reads. A teacher sees their own tasks plus tasks for
 * their assigned subjects and class/section. A whole-class task (sectionId
 * null) applies to every section of that class.
 */
export function taskScopeWhere(scope: TaskReadScope): {
  OR: Array<
    | { teacherId: string }
    | { subjectId: { in: string[] }; OR: Array<Record<string, unknown>> }
  >
} {
  const classClauses = scope.classes.map((item) => {
    if (item.sectionId === null) return { classId: item.classId }
    return {
      classId: item.classId,
      OR: [{ sectionId: item.sectionId }, { sectionId: null }],
    }
  })

  const or: Array<
    | { teacherId: string }
    | { subjectId: { in: string[] }; OR: Array<Record<string, unknown>> }
  > = [{ teacherId: scope.teacherId }]

  if (scope.subjectIds.length > 0 && classClauses.length > 0) {
    or.push({ subjectId: { in: scope.subjectIds }, OR: classClauses })
  }

  return { OR: or }
}

/** Detail read check: mirrors `taskScopeWhere` for a single task row. */
export function scopeCoversTask(
  scope: TaskReadScope | null,
  task: {
    teacherId: string
    subjectId: string
    classId: string
    sectionId: string | null
  },
): boolean {
  if (!scope) return true
  if (task.teacherId === scope.teacherId) return true
  if (!scope.subjectIds.includes(task.subjectId)) return false
  return scope.classes.some((item) => {
    if (item.classId !== task.classId) return false
    if (item.sectionId === null) return true
    return task.sectionId === null || task.sectionId === item.sectionId
  })
}
