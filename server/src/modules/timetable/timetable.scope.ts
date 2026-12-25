import { forbiddenError } from "../../lib/ApiError.js"
import { getPrisma } from "../../lib/database.js"
import { ROLE_NAMES, SUPER_ADMIN_ROLE } from "../../permissions/permissions.js"
import type { AuthUser } from "../../types/auth.js"

type PrismaClient = NonNullable<Awaited<ReturnType<typeof getPrisma>>>

/** Roles that keep school-wide timetable access even if they also hold TEACHER. */
const SCHOOL_WIDE_ROLES = new Set<string>([
  SUPER_ADMIN_ROLE,
  ROLE_NAMES.SCHOOL_ADMIN,
  ROLE_NAMES.PRINCIPAL,
  ROLE_NAMES.ACCOUNTANT,
  ROLE_NAMES.LIBRARIAN,
  ROLE_NAMES.TRANSPORT_MANAGER,
  ROLE_NAMES.RECEPTIONIST,
])

export interface TimetableWriteScope {
  teacherId: string
}

/**
 * True when the actor may only write timetable entries for their own teacher
 * profile. Admin/staff roles keep school-wide access. A user who also teaches
 * but holds an admin role (for example PRINCIPAL + TEACHER) is treated as staff.
 */
export function isTeacherScopedForTimetable(roles: readonly string[]): boolean {
  return roles.includes(ROLE_NAMES.TEACHER) && !roles.some((role) => SCHOOL_WIDE_ROLES.has(role))
}

/**
 * Resolves the teacher timetable write scope from the linked Teacher profile
 * (`Teacher.userId`). Returns null for school-wide staff roles. Throws when a
 * TEACHER-role user has no linked Teacher profile.
 */
export async function resolveTimetableWriteScope(
  prisma: PrismaClient,
  actor: Pick<AuthUser, "id" | "school" | "roles">,
): Promise<TimetableWriteScope | null> {
  if (!isTeacherScopedForTimetable(actor.roles)) return null

  const teacher = await prisma.teacher.findFirst({
    where: { schoolId: actor.school.id, userId: actor.id },
    select: { id: true },
  })
  if (!teacher) {
    throw forbiddenError("Your account is not linked to a teacher profile in this school")
  }

  return { teacherId: teacher.id }
}

/** Rejects a write to an entry that belongs to another teacher profile. */
export function assertTimetableWriteOwnership(
  scope: TimetableWriteScope | null,
  teacherId: string,
): void {
  if (scope && scope.teacherId !== teacherId) {
    throw forbiddenError("You can only manage timetable periods for your own teacher profile")
  }
}
