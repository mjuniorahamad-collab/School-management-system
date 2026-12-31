// Self-service school registration (public sign-up).
//
// Creates a brand-new, EMPTY tenant and its first administrator:
//   - School (ACTIVE) with a generated unique code
//   - one ACTIVE AcademicSession for the current academic year
//   - the signing-up user as User + SCHOOL_ADMIN UserRole + ACTIVE TenantMembership
//
// It never touches an existing school or user and never creates demo/business
// data. The new administrator ALWAYS gets the tenant-scoped SCHOOL_ADMIN role,
// never SUPER_ADMIN. After the transaction commits, the user is signed in
// through the standard login path so session issuance, principal resolution
// and the LOGIN audit are identical to a normal sign-in.

import { Prisma } from "@prisma/client"
import { hashPassword } from "../auth/password.js"
import {
  ApiError,
  EMAIL_ALREADY_EXISTS,
  SCHOOL_ALREADY_EXISTS,
  conflictError,
  serviceUnavailableError,
} from "../lib/ApiError.js"
import { getPrisma } from "../lib/database.js"
import { recordAudit } from "../modules/audit-logs/audit-log.service.js"
import { ROLE_NAMES } from "../permissions/permissions.js"
import { doLogin, type LoginResult } from "./auth.service.js"

export interface RegisterSchoolInput {
  name: string
  schoolName: string
  email: string
  password: string
}

type PrismaClient = NonNullable<Awaited<ReturnType<typeof getPrisma>>>

const SCHOOL_CODE_MAX_LENGTH = 20
const SCHOOL_CODE_ATTEMPTS = 100

const EMAIL_TAKEN_MESSAGE = "An account with this email already exists. Please sign in instead."
const SCHOOL_TAKEN_MESSAGE =
  "A school with this name is already registered. Choose a different school name."

async function requirePrisma(): Promise<PrismaClient> {
  const prisma = await getPrisma()
  if (!prisma) throw new ApiError(500, "INTERNAL_ERROR", "Database is not configured")
  return prisma
}

/** Derives a readable, unique school code from the school name (e.g. GREENVAL-2). */
export async function generateSchoolCode(
  tx: Prisma.TransactionClient,
  schoolName: string,
): Promise<string> {
  const compact = schoolName
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase()
  const stem = (compact.slice(0, 8) || "SCHOOL").padEnd(2, "X")

  for (let suffix = 0; suffix < SCHOOL_CODE_ATTEMPTS; suffix++) {
    const code =
      suffix === 0
        ? stem
        : `${stem.slice(0, SCHOOL_CODE_MAX_LENGTH - String(suffix + 1).length - 1)}-${suffix + 1}`
    const existing = await tx.school.findUnique({ where: { code }, select: { id: true } })
    if (!existing) return code
  }
  throw conflictError(SCHOOL_ALREADY_EXISTS, SCHOOL_TAKEN_MESSAGE)
}

function isUniqueConstraintError(error: unknown): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
}

function uniqueTarget(error: Prisma.PrismaClientKnownRequestError): string {
  const target = error.meta?.target
  return Array.isArray(target) ? target.join(",") : String(target ?? "")
}

export async function doRegisterSchool(input: RegisterSchoolInput): Promise<LoginResult> {
  const prisma = await requirePrisma()
  const name = input.name.trim()
  const schoolName = input.schoolName.trim()
  const email = input.email.trim().toLowerCase()

  // The permission/role catalog is platform master data seeded by bootstrap.
  // Without the SCHOOL_ADMIN role a sign-up cannot create a usable admin, so
  // refuse cleanly instead of creating a school nobody can administer.
  const adminRole = await prisma.role.findUnique({
    where: { name: ROLE_NAMES.SCHOOL_ADMIN },
    select: { id: true },
  })
  if (!adminRole) {
    throw serviceUnavailableError(
      "School registration is not available right now. Please try again later.",
    )
  }

  // Friendly pre-checks (repeated inside the transaction for concurrency).
  const [emailTaken, schoolTaken] = await Promise.all([
    prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
      select: { id: true },
    }),
    prisma.school.findFirst({
      where: { name: { equals: schoolName, mode: "insensitive" } },
      select: { id: true },
    }),
  ])
  if (emailTaken) throw conflictError(EMAIL_ALREADY_EXISTS, EMAIL_TAKEN_MESSAGE)
  if (schoolTaken) throw conflictError(SCHOOL_ALREADY_EXISTS, SCHOOL_TAKEN_MESSAGE)

  const passwordHash = hashPassword(input.password)
  const year = new Date().getFullYear()
  const nextYear = year + 1

  try {
    await prisma.$transaction(
      async (tx) => {
        const [emailNow, schoolNow] = await Promise.all([
          tx.user.findFirst({
            where: { email: { equals: email, mode: "insensitive" } },
            select: { id: true },
          }),
          tx.school.findFirst({
            where: { name: { equals: schoolName, mode: "insensitive" } },
            select: { id: true },
          }),
        ])
        if (emailNow) throw conflictError(EMAIL_ALREADY_EXISTS, EMAIL_TAKEN_MESSAGE)
        if (schoolNow) throw conflictError(SCHOOL_ALREADY_EXISTS, SCHOOL_TAKEN_MESSAGE)

        const schoolCode = await generateSchoolCode(tx, schoolName)

        const school = await tx.school.create({
          data: { name: schoolName, code: schoolCode, status: "ACTIVE" },
        })

        await tx.academicSession.create({
          data: {
            schoolId: school.id,
            name: `Academic Year ${year}-${nextYear}`,
            code: `AY${year}-${nextYear}`,
            startDate: new Date(Date.UTC(year, 7, 1)),
            endDate: new Date(Date.UTC(nextYear, 5, 30)),
            status: "ACTIVE",
          },
        })

        const admin = await tx.user.create({
          data: {
            email,
            name,
            passwordHash,
            schoolId: school.id,
            status: "ACTIVE",
          },
        })

        await tx.userRole.create({ data: { userId: admin.id, roleId: adminRole.id } })

        await tx.tenantMembership.create({
          data: {
            userId: admin.id,
            schoolId: school.id,
            roleId: adminRole.id,
            status: "ACTIVE",
          },
        })

        await recordAudit(tx, {
          schoolId: school.id,
          actorId: admin.id,
          actorName: name,
          actorRole: ROLE_NAMES.SCHOOL_ADMIN,
          actorEmail: email,
          action: "CREATE",
          entityType: "USER",
          entityId: admin.id,
          summary: `Registered new school "${schoolName}"`,
          metadata: { schoolName, schoolCode },
        })
      },
      { maxWait: 15_000, timeout: 120_000 },
    )
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (isUniqueConstraintError(error)) {
      if (uniqueTarget(error).includes("email")) {
        throw conflictError(EMAIL_ALREADY_EXISTS, EMAIL_TAKEN_MESSAGE)
      }
      throw conflictError(
        SCHOOL_ALREADY_EXISTS,
        "This school could not be registered. Please try again with a slightly different school name.",
      )
    }
    throw error
  }

  // Sign the new admin in through the standard login path.
  return doLogin({ email, password: input.password })
}
