import { Prisma } from "@prisma/client"
import { forbiddenError } from "../../lib/ApiError.js"
import { getPrisma } from "../../lib/database.js"
import { ROLE_NAMES, SUPER_ADMIN_ROLE } from "../../permissions/permissions.js"
import type { AuthUser } from "../../types/auth.js"

type PrismaClient = NonNullable<Awaited<ReturnType<typeof getPrisma>>>

/** Roles that keep school-wide student access even if they also hold TEACHER. */
const SCHOOL_WIDE_ROLES = new Set<string>([
  SUPER_ADMIN_ROLE,
  ROLE_NAMES.SCHOOL_ADMIN,
  ROLE_NAMES.PRINCIPAL,
  ROLE_NAMES.ACCOUNTANT,
  ROLE_NAMES.LIBRARIAN,
  ROLE_NAMES.TRANSPORT_MANAGER,
  ROLE_NAMES.RECEPTIONIST,
])

export interface StudentReadScope {
  teacherId: string
  /** TeacherClass assignments. `sectionId: null` covers every section of the class. */
  classes: { classId: string; sectionId: string | null }[]
}

/**
 * True when the actor may only read students of their assigned classes.
 * Admin/staff roles keep school-wide access. A user who also teaches but holds
 * an admin role (for example PRINCIPAL + TEACHER) is treated as staff.
 */
export function isTeacherScopedForStudents(roles: readonly string[]): boolean {
  return roles.includes(ROLE_NAMES.TEACHER) && !roles.some((role) => SCHOOL_WIDE_ROLES.has(role))
}

/**
 * Resolves the teacher student read scope from the linked Teacher profile
 * (`Teacher.userId`). Returns null for school-wide staff roles. Throws when a
 * TEACHER-role user has no linked Teacher profile.
 */
export async function resolveStudentReadScope(
  prisma: PrismaClient,
  actor: Pick<AuthUser, "id" | "school" | "roles">,
): Promise<StudentReadScope | null> {
  if (!isTeacherScopedForStudents(actor.roles)) return null

  const teacher = await prisma.teacher.findFirst({
    where: { schoolId: actor.school.id, userId: actor.id },
    select: { id: true },
  })
  if (!teacher) {
    throw forbiddenError("Your account is not linked to a teacher profile in this school")
  }

  const classes = await prisma.teacherClass.findMany({
    where: { teacherId: teacher.id, class: { schoolId: actor.school.id } },
    select: { classId: true, sectionId: true },
  })

  return { teacherId: teacher.id, classes }
}

/**
 * Session used for student read checks: the school's ACTIVE session when one
 * exists, otherwise null (any session). Matches the list's default session.
 */
export async function resolveStudentReadSessionId(
  prisma: PrismaClient,
  schoolId: string,
): Promise<string | null> {
  const active = await prisma.academicSession.findFirst({
    where: { schoolId, status: "ACTIVE" },
    select: { id: true },
  })
  return active?.id ?? null
}

/**
 * Whether an assignment covers a class/section pair. A whole-class assignment
 * (`sectionId: null`) covers every section. A section-specific assignment does
 * not cover class-level records (`sectionId: null`) or another section.
 */
export function scopeCoversClassSection(
  scope: StudentReadScope | null,
  classId: string,
  sectionId: string | null,
): boolean {
  if (!scope) return true
  return scope.classes.some(
    (item) => item.classId === classId && (item.sectionId === null || item.sectionId === sectionId),
  )
}

/**
 * Enrollment filter for list reads. Combines the teacher scope with optional
 * session/class/section filters on the SAME enrollment row. Empty scope matches
 * no students.
 */
export function scopedStudentEnrollmentWhere(
  scope: StudentReadScope,
  filters: { sessionId?: string | null; classId?: string; sectionId?: string },
): Prisma.StudentEnrollmentWhereInput {
  if (scope.classes.length === 0) return { studentId: { in: [] } }
  const scopeClauses = scope.classes.map((item) =>
    item.sectionId === null
      ? { classId: item.classId }
      : { classId: item.classId, sectionId: item.sectionId },
  )
  return {
    ...(filters.sessionId ? { academicSessionId: filters.sessionId } : {}),
    ...(filters.classId ? { classId: filters.classId } : {}),
    ...(filters.sectionId ? { sectionId: filters.sectionId } : {}),
    OR: scopeClauses,
  }
}

/**
 * Detail/photo read check. The student must have at least one enrollment in
 * the read session that falls inside the teacher's assigned classes.
 */
export function scopeCoversStudent(
  scope: StudentReadScope | null,
  enrollments: { classId: string; sectionId: string | null; academicSessionId: string }[],
  sessionId: string | null,
): boolean {
  if (!scope) return true
  return enrollments.some(
    (enrollment) =>
      (!sessionId || enrollment.academicSessionId === sessionId) &&
      scopeCoversClassSection(scope, enrollment.classId, enrollment.sectionId),
  )
}
