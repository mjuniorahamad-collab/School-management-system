import { Prisma } from "@prisma/client"
import { forbiddenError } from "../../lib/ApiError.js"
import { getPrisma } from "../../lib/database.js"
import { ROLE_NAMES, SUPER_ADMIN_ROLE } from "../../permissions/permissions.js"
import type { AuthUser } from "../../types/auth.js"

type PrismaClient = NonNullable<Awaited<ReturnType<typeof getPrisma>>>

/** Roles that keep school-wide attendance access even if they also hold TEACHER. */
const SCHOOL_WIDE_ROLES = new Set<string>([
  SUPER_ADMIN_ROLE,
  ROLE_NAMES.SCHOOL_ADMIN,
  ROLE_NAMES.PRINCIPAL,
  ROLE_NAMES.ACCOUNTANT,
  ROLE_NAMES.LIBRARIAN,
  ROLE_NAMES.TRANSPORT_MANAGER,
  ROLE_NAMES.RECEPTIONIST,
])

export interface AttendanceScope {
  teacherId: string
  /** TeacherClass assignments. `sectionId: null` covers every section of the class. */
  classes: { classId: string; sectionId: string | null }[]
}

/**
 * True when the actor must be restricted to their assigned classes. Admin/staff
 * roles keep school-wide access. A user who also teaches but holds an admin
 * role (for example PRINCIPAL + TEACHER) is treated as staff.
 */
export function isTeacherScopedForAttendance(roles: readonly string[]): boolean {
  return roles.includes(ROLE_NAMES.TEACHER) && !roles.some((role) => SCHOOL_WIDE_ROLES.has(role))
}

/**
 * Resolves the teacher attendance scope from the linked Teacher profile
 * (`Teacher.userId`). Returns null for school-wide staff roles. Throws when a
 * TEACHER-role user has no linked Teacher profile.
 */
export async function resolveAttendanceScope(
  prisma: PrismaClient,
  actor: Pick<AuthUser, "id" | "school" | "roles">,
): Promise<AttendanceScope | null> {
  if (!isTeacherScopedForAttendance(actor.roles)) return null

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
 * Whether an assignment covers a class/section pair. A whole-class assignment
 * (`sectionId: null`) covers every section. A section-specific assignment does
 * not cover class-level records (`sectionId: null`) or another section.
 */
export function scopeCovers(
  scope: AttendanceScope | null,
  classId: string,
  sectionId: string | null,
): boolean {
  if (!scope) return true
  return scope.classes.some(
    (item) => item.classId === classId && (item.sectionId === null || item.sectionId === sectionId),
  )
}

export function assertScopeCovers(
  scope: AttendanceScope | null,
  classId: string,
  sectionId: string | null,
): void {
  if (!scopeCovers(scope, classId, sectionId)) {
    throw forbiddenError("You can only access attendance for your assigned classes")
  }
}

/** Filter for attendance record reads. Empty scope means no class is assigned. */
export function attendanceRecordScopeWhere(scope: AttendanceScope): Prisma.AttendanceRecordWhereInput {
  if (scope.classes.length === 0) return { id: { in: [] } }
  return {
    OR: scope.classes.map((item) =>
      item.sectionId === null
        ? { classId: item.classId }
        : { classId: item.classId, sectionId: item.sectionId },
    ),
  }
}

/** Filter for attendance register reads. Empty scope means no class is assigned. */
export function attendanceRegisterScopeWhere(scope: AttendanceScope): Prisma.AttendanceRegisterWhereInput {
  if (scope.classes.length === 0) return { id: { in: [] } }
  return {
    OR: scope.classes.map((item) =>
      item.sectionId === null
        ? { classId: item.classId }
        : { classId: item.classId, sectionId: item.sectionId },
    ),
  }
}
