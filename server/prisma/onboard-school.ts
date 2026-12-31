// Onboard a new school (tenant) with its first administrator.
//
// Creates ONLY the structural records a brand-new client school needs to sign
// in and start clean:
//   - School (ACTIVE) with the given name and code
//   - one ACTIVE AcademicSession for the current academic year
//   - the permission catalog, roles and role grants (idempotent, shared across
//     all tenants — same catalog bootstrap-production.ts reconciles)
//   - the school admin: User + SCHOOL_ADMIN UserRole + ACTIVE TenantMembership
//
// It NEVER touches an existing school and NEVER modifies an existing user:
// if the school code or the admin email already exists, it aborts before
// writing anything. A client admin gets SCHOOL_ADMIN (tenant-scoped), never
// SUPER_ADMIN, so one school's admin can never reach another school's data.
//
// Environment (single root .env or injected):
//   DATABASE_URL        direct (unpooled) PostgreSQL URL
//   SCHOOL_NAME         e.g. "Green Valley Public School"
//   SCHOOL_CODE         short unique code, e.g. "GVPS"
//   ADMIN_NAME          optional, default "School Administrator"
//   ADMIN_EMAIL         client admin login email
//   ADMIN_PASSWORD      client admin password (min 8 chars, never logged)
//
// Usage:
//   npm run onboard:school -- --check   read-only preflight, no writes
//   npm run onboard:school              transactional write

import { PrismaClient, type Prisma } from "@prisma/client"
import { hashPassword } from "../src/auth/password.js"
import { assertDirectDatabaseUrl } from "../src/lib/database-target.js"
import {
  PERMISSION_CODES,
  ROLE_DESCRIPTIONS,
  ROLE_NAMES,
  ROLE_PERMISSIONS,
  describePermission,
  parsePermissionCode,
  type RoleName,
} from "../src/permissions/permissions.js"

const ADMIN_ROLE: RoleName = ROLE_NAMES.SCHOOL_ADMIN
const DEFAULT_ADMIN_NAME = "School Administrator"
const SCHOOL_CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{1,19}$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface OnboardInput {
  schoolName: string
  schoolCode: string
  adminName: string
  adminEmail: string
  adminPassword: string
}

type Args = { check: boolean }

function parseArgs(argv: string[]): Args {
  const args: Args = { check: false }
  for (const arg of argv) {
    if (arg === "--check") {
      args.check = true
      continue
    }
    throw new Error(`Refusing to onboard: unsupported argument "${arg}".`)
  }
  return args
}

function requireEnv(key: string): string {
  const value = process.env[key]?.trim() ?? ""
  if (value === "") {
    throw new Error(`${key} must be set to onboard a school.`)
  }
  return value
}

function readInput(): OnboardInput {
  const databaseUrl = process.env.DATABASE_URL?.trim() ?? ""
  if (databaseUrl === "") {
    throw new Error("Refusing to onboard: DATABASE_URL is not set.")
  }
  assertDirectDatabaseUrl(databaseUrl, "to onboard a school")

  const schoolName = requireEnv("SCHOOL_NAME")
  if (schoolName.length > 150) {
    throw new Error("SCHOOL_NAME must be 150 characters or fewer.")
  }

  const schoolCode = requireEnv("SCHOOL_CODE").toUpperCase()
  if (!SCHOOL_CODE_PATTERN.test(schoolCode)) {
    throw new Error(
      "SCHOOL_CODE must be 2-20 characters: letters, digits and hyphens only, starting with a letter or digit.",
    )
  }

  const adminName = process.env.ADMIN_NAME?.trim() || DEFAULT_ADMIN_NAME
  if (adminName.length > 150) {
    throw new Error("ADMIN_NAME must be 150 characters or fewer.")
  }

  const adminEmail = requireEnv("ADMIN_EMAIL").toLowerCase()
  if (!EMAIL_PATTERN.test(adminEmail) || adminEmail.length > 254) {
    throw new Error("ADMIN_EMAIL must be a valid email address.")
  }

  const adminPassword = requireEnv("ADMIN_PASSWORD")
  if (adminPassword.length < 8) {
    throw new Error("ADMIN_PASSWORD must be at least 8 characters.")
  }
  if (adminPassword.length > 200) {
    throw new Error("ADMIN_PASSWORD must be 200 characters or fewer.")
  }

  return { schoolName, schoolCode, adminName, adminEmail, adminPassword }
}

function currentAcademicYear(): { year: number; nextYear: number; code: string; name: string; startDate: Date; endDate: Date } {
  const year = new Date().getFullYear()
  const nextYear = year + 1
  return {
    year,
    nextYear,
    code: `AY${year}-${nextYear}`,
    name: `Academic Year ${year}-${nextYear}`,
    startDate: new Date(Date.UTC(year, 7, 1)),
    endDate: new Date(Date.UTC(nextYear, 5, 30)),
  }
}

async function findConflicts(db: Prisma.TransactionClient, input: OnboardInput) {
  const [school, user] = await Promise.all([
    db.school.findFirst({ where: { code: { equals: input.schoolCode, mode: "insensitive" } }, select: { id: true } }),
    db.user.findFirst({ where: { email: { equals: input.adminEmail, mode: "insensitive" } }, select: { id: true } }),
  ])
  return { schoolCodeTaken: school !== null, adminEmailTaken: user !== null }
}

async function preflight(prisma: PrismaClient, input: OnboardInput): Promise<void> {
  const conflicts = await findConflicts(prisma, input)
  const session = currentAcademicYear()
  const okToOnboard = !conflicts.schoolCodeTaken && !conflicts.adminEmailTaken

  const line = (label: string, ok: boolean, detail: string): void =>
    console.log(`  ${ok ? "[ok ]" : "[bad]"} ${label}: ${detail}`)

  console.log("PREFLIGHT (read-only):")
  line("School code free", !conflicts.schoolCodeTaken, conflicts.schoolCodeTaken ? `${input.schoolCode} already exists — choose a new code` : input.schoolCode)
  line("Admin email free", !conflicts.adminEmailTaken, conflicts.adminEmailTaken ? `${input.adminEmail} already has an account — use a different email` : input.adminEmail)
  line("Active academic session to create", true, `${session.name} (${session.code})`)
  line("Admin role", true, `${ADMIN_ROLE} (tenant-scoped)`)
  console.log(okToOnboard ? "RESULT: OK to onboard" : "RESULT: ABORT — resolve the problems above")
  if (!okToOnboard) process.exitCode = 1
}

async function onboard(prisma: PrismaClient, input: OnboardInput): Promise<void> {
  const passwordHash = hashPassword(input.adminPassword)
  const session = currentAcademicYear()

  const school = await prisma.$transaction(
    async (tx) => {
      // Re-check inside the transaction so two concurrent runs cannot both pass.
      const conflicts = await findConflicts(tx, input)
      if (conflicts.schoolCodeTaken) {
        throw new Error(
          `School code "${input.schoolCode}" already exists — this script never modifies an existing school.`,
        )
      }
      if (conflicts.adminEmailTaken) {
        throw new Error(
          `Admin email "${input.adminEmail}" already has an account — this script never modifies an existing user.`,
        )
      }

      // Ensure the shared permission/role catalog exists and is up to date.
      // This is platform-wide master data, not tenant data.
      for (const code of PERMISSION_CODES) {
        const { resource, action } = parsePermissionCode(code)
        const description = describePermission(code)
        await tx.permission.upsert({
          where: { code },
          update: { resource, action, description },
          create: { code, resource, action, description },
        })
      }

      const roleIds = new Map<RoleName, string>()
      for (const name of Object.keys(ROLE_NAMES) as RoleName[]) {
        const role = await tx.role.upsert({
          where: { name },
          update: { description: ROLE_DESCRIPTIONS[name] },
          create: { name, description: ROLE_DESCRIPTIONS[name] },
        })
        roleIds.set(name, role.id)
      }

      for (const role of Object.keys(ROLE_NAMES) as RoleName[]) {
        const permissions = await tx.permission.findMany({
          where: { code: { in: [...ROLE_PERMISSIONS[role]] } },
        })
        await tx.rolePermission.deleteMany({ where: { roleId: roleIds.get(role)! } })
        if (permissions.length > 0) {
          await tx.rolePermission.createMany({
            data: permissions.map((permission) => ({
              roleId: roleIds.get(role)!,
              permissionId: permission.id,
            })),
          })
        }
      }

      const adminRoleId = roleIds.get(ADMIN_ROLE)!

      const school = await tx.school.create({
        data: { name: input.schoolName, code: input.schoolCode, status: "ACTIVE" },
      })

      await tx.academicSession.create({
        data: {
          schoolId: school.id,
          name: session.name,
          code: session.code,
          startDate: session.startDate,
          endDate: session.endDate,
          status: "ACTIVE",
        },
      })

      const admin = await tx.user.create({
        data: {
          email: input.adminEmail,
          name: input.adminName,
          passwordHash,
          schoolId: school.id,
          status: "ACTIVE",
        },
      })

      await tx.userRole.create({
        data: { userId: admin.id, roleId: adminRoleId },
      })

      await tx.tenantMembership.create({
        data: {
          userId: admin.id,
          schoolId: school.id,
          roleId: adminRoleId,
          status: "ACTIVE",
        },
      })

      return school
    },
    { maxWait: 15_000, timeout: 120_000 },
  )

  console.log(
    `Onboard complete: school="${school.name}" code=${school.code} schoolId=${school.id} ` +
      `session=${session.code} admin=${input.adminEmail} role=${ADMIN_ROLE}`,
  )
}

async function main(): Promise<void> {
  try {
    process.loadEnvFile()
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code !== "ENOENT") throw error
  }

  const args = parseArgs(process.argv.slice(2))
  const input = readInput()
  const prisma = new PrismaClient()
  try {
    if (args.check) {
      await preflight(prisma, input)
      return
    }
    await onboard(prisma, input)
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((error: unknown) => {
  console.error("Onboard failed:", error instanceof Error ? error.message : error)
  process.exitCode = 1
})
