import type { Prisma } from "@prisma/client"
import { forbiddenError } from "../../lib/ApiError.js"
import { getPrisma } from "../../lib/database.js"

type PrismaClient = NonNullable<Awaited<ReturnType<typeof getPrisma>>>

/**
 * Prisma filter for the caller's own linked Teacher profile. Pinned to the
 * active school and user id from the session so no request input can widen it
 * to another teacher or school.
 */
export function teacherSelfWhere(schoolId: string, userId: string): Prisma.TeacherWhereInput {
  return { schoolId, userId }
}

/**
 * Resolves the Teacher profile linked to the authenticated user in the active
 * school. Throws 403 when the account has no linked Teacher profile.
 */
export async function requireSelfTeacherId(
  prisma: Pick<PrismaClient, "teacher">,
  opts: { schoolId: string; userId: string },
): Promise<string> {
  const teacher = await prisma.teacher.findFirst({
    where: teacherSelfWhere(opts.schoolId, opts.userId),
    select: { id: true },
  })
  if (!teacher) {
    throw forbiddenError("Your account is not linked to a teacher profile in this school")
  }
  return teacher.id
}
