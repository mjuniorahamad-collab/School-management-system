import { PrismaClient } from "@prisma/client"
import request from "supertest"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { ACCESS_COOKIE, REFRESH_COOKIE } from "../src/auth/cookies.js"
import { createApp } from "../src/app.js"
import { ROLE_NAMES, SUPER_ADMIN_ROLE } from "../src/permissions/permissions.js"
import { resetTestDatabase } from "./helpers/reset-test-database.js"

// Self-service school registration (public sign-up).
//
// Verifies:
//   - a new empty school + ACTIVE AcademicSession + SCHOOL_ADMIN admin are created
//   - the response signs the admin in (httpOnly cookies) and /me shows the new school
//   - no demo/business data is created
//   - duplicate email and duplicate school name are rejected without side effects
//   - input validation fails before touching the database
//   - the new admin NEVER receives SUPER_ADMIN
//   - school-generated academic codes are unique across similar school names
//   - a missing SCHOOL_ADMIN role fails cleanly (503) instead of creating an unusable school
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
const app = createApp()

describe.skipIf(!TEST_DATABASE_URL)("School registration (integration)", () => {
  let prisma: PrismaClient
  let adminRoleId = ""

  beforeAll(async () => {
    if (!TEST_DATABASE_URL) throw new Error("TEST_DATABASE_URL is required for this suite")

    prisma = new PrismaClient()
    await resetTestDatabase(prisma)

    const permission = await prisma.permission.create({
      data: {
        code: "dashboard:view",
        resource: "dashboard",
        action: "view",
        description: "View dashboard",
      },
    })
    const adminRole = await prisma.role.create({
      data: {
        name: ROLE_NAMES.SCHOOL_ADMIN,
        description: "School administrator",
        rolePermissions: { create: [{ permissionId: permission.id }] },
      },
    })
    adminRoleId = adminRole.id

    // The platform super-admin role exists in the catalog but must never be
    // handed out by public registration.
    await prisma.role.create({ data: { name: SUPER_ADMIN_ROLE, description: "Platform admin" } })
  })

  afterAll(async () => {
    if (prisma) {
      await resetTestDatabase(prisma)
      await prisma.$disconnect()
    }
  })

  function cookieHeader(
    headers: { [key: string]: string | string[] | undefined },
    name: string,
  ): string {
    const all = (headers["set-cookie"] as string[]) ?? []
    const found = all.find((h) => h.startsWith(`${name}=`))
    if (!found) throw new Error(`Expected Set-Cookie for ${name}`)
    return found
  }

  it("creates an empty tenant with a SCHOOL_ADMIN admin and signs them in", async () => {
    const agent = request.agent(app)
    const res = await agent.post("/api/v1/auth/register-school").send({
      name: "Ayesha Khan",
      schoolName: "Green Valley Public School",
      email: "Owner@GreenValley.edu",
      password: "green-valley-secret-1",
    })

    expect(res.status).toBe(201)
    expect(res.body.success).toBe(true)
    expect(res.body.data.user.email).toBe("owner@greenvalley.edu")
    expect(res.body.data.user.name).toBe("Ayesha Khan")
    expect(res.body.data.user.school.name).toBe("Green Valley Public School")
    expect(res.body.data.user.roles).toEqual([ROLE_NAMES.SCHOOL_ADMIN])
    expect(res.body.data.user.permissions).toContain("dashboard:view")
    expect(res.body.data.user.memberships).toHaveLength(1)

    for (const name of [ACCESS_COOKIE, REFRESH_COOKIE]) {
      const header = cookieHeader(res.headers, name)
      expect(header.toLowerCase()).toContain("httponly")
      expect(header.toLowerCase()).toContain("samesite=lax")
    }

    // The returned session is a working session: /me resolves the new tenant.
    const me = await agent.get("/api/v1/auth/me")
    expect(me.status).toBe(200)
    expect(me.body.data.user.school.name).toBe("Green Valley Public School")
    expect(me.body.data.user.roles).toEqual([ROLE_NAMES.SCHOOL_ADMIN])

    const school = await prisma.school.findFirst({
      where: { id: res.body.data.user.school.id },
      include: { academicSessions: true, memberships: true },
    })
    expect(school).toBeTruthy()
    expect(school?.status).toBe("ACTIVE")
    expect(school?.code).toBeTruthy()
    expect(school?.academicSessions).toHaveLength(1)
    expect(school?.academicSessions[0]?.status).toBe("ACTIVE")
    expect(school?.memberships).toHaveLength(1)
    expect(school?.memberships[0]?.roleId).toBe(adminRoleId)
    expect(school?.memberships[0]?.status).toBe("ACTIVE")

    // The admin never gets the platform role.
    const userRoles = await prisma.userRole.findMany({
      where: { userId: res.body.data.user.id },
      include: { role: { select: { name: true } } },
    })
    expect(userRoles.map((r) => r.role.name)).toEqual([ROLE_NAMES.SCHOOL_ADMIN])

    // A brand-new school starts clean: no demo/business data.
    const schoolId = res.body.data.user.school.id
    const [students, teachers, classes, guardians, invoices] = await Promise.all([
      prisma.student.count({ where: { schoolId } }),
      prisma.teacher.count({ where: { schoolId } }),
      prisma.class.count({ where: { schoolId } }),
      prisma.guardian.count({ where: { schoolId } }),
      prisma.feeInvoice.count({ where: { schoolId } }),
    ])
    expect([students, teachers, classes, guardians, invoices]).toEqual([0, 0, 0, 0, 0])

    // The sign-up is recorded in the audit log.
    const audit = await prisma.auditLog.findFirst({
      where: { schoolId, action: "CREATE", entityType: "USER" },
    })
    expect(audit).toBeTruthy()
    expect(audit?.actorEmail).toBe("owner@greenvalley.edu")
  })

  it("rejects a duplicate email and creates nothing", async () => {
    const schoolsBefore = await prisma.school.count()
    const res = await request(app).post("/api/v1/auth/register-school").send({
      name: "Second Owner",
      schoolName: "Another School",
      email: "owner@greenvalley.edu",
      password: "another-secret-1",
    })
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe("EMAIL_ALREADY_EXISTS")
    expect(await prisma.school.count()).toBe(schoolsBefore)
  })

  it("rejects a duplicate school name (case-insensitive) and creates no user", async () => {
    const usersBefore = await prisma.user.count()
    const res = await request(app).post("/api/v1/auth/register-school").send({
      name: "Different Person",
      schoolName: "green valley public school",
      email: "someone-else@example.com",
      password: "different-secret-1",
    })
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe("SCHOOL_ALREADY_EXISTS")
    expect(await prisma.school.count({ where: { name: { equals: "green valley public school", mode: "insensitive" } } })).toBe(1)
    expect(await prisma.user.count()).toBe(usersBefore)
  })

  it("validates the body before touching the database", async () => {
    const schoolsBefore = await prisma.school.count()
    const invalidBodies = [
      { name: "", schoolName: "Valid School", email: "valid@example.com", password: "valid-secret-1" },
      { name: "Valid Name", schoolName: "A", email: "valid@example.com", password: "valid-secret-1" },
      { name: "Valid Name", schoolName: "Valid School", email: "not-an-email", password: "valid-secret-1" },
      { name: "Valid Name", schoolName: "Valid School", email: "valid@example.com", password: "short" },
      { name: "Valid Name", schoolName: "Valid School", email: "valid@example.com" },
    ]
    for (const body of invalidBodies) {
      const res = await request(app).post("/api/v1/auth/register-school").send(body)
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe("VALIDATION_ERROR")
    }
    expect(await prisma.school.count()).toBe(schoolsBefore)
  })

  it("keeps similar school names as separate isolated tenants with unique codes", async () => {
    const first = await request(app).post("/api/v1/auth/register-school").send({
      name: "Green Valley Academy Owner",
      schoolName: "Green Valley Academy",
      email: "academy@greenvalley.edu",
      password: "academy-secret-1",
    })
    expect(first.status).toBe(201)

    const second = await request(app).post("/api/v1/auth/register-school").send({
      name: "Greenfield Owner",
      schoolName: "Greenfield High School",
      email: "owner@greenfield.edu",
      password: "greenfield-secret-1",
    })
    expect(second.status).toBe(201)

    const schools = await prisma.school.findMany({
      where: { name: { in: ["Green Valley Academy", "Greenfield High School"] } },
      select: { id: true, code: true },
    })
    expect(schools).toHaveLength(2)
    expect(schools[0]?.code).toBeTruthy()
    expect(schools[1]?.code).toBeTruthy()
    expect(schools[0]?.code).not.toBe(schools[1]?.code)
    expect(schools[0]?.id).not.toBe(schools[1]?.id)

    // Each admin sees only their own school membership.
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "academy@greenvalley.edu", password: "academy-secret-1" })
    expect(login.status).toBe(200)
    expect(login.body.data.user.school.name).toBe("Green Valley Academy")
    expect(login.body.data.user.memberships).toHaveLength(1)
    expect(login.body.data.user.memberships[0].name).toBe("Green Valley Academy")

    // The new admins are SCHOOL_ADMIN only, never SUPER_ADMIN.
    expect(login.body.data.user.roles).toEqual([ROLE_NAMES.SCHOOL_ADMIN])
  })

  it("fails cleanly when the SCHOOL_ADMIN role is missing", async () => {
    // Existing memberships reference the role, so rename it: the registration
    // path looks the role up by name and must refuse cleanly when it is absent.
    await prisma.role.update({
      where: { name: ROLE_NAMES.SCHOOL_ADMIN },
      data: { name: "SCHOOL_ADMIN_RETIRED" },
    })
    const schoolsBefore = await prisma.school.count()
    const res = await request(app).post("/api/v1/auth/register-school").send({
      name: "Late Owner",
      schoolName: "Role Missing School",
      email: "role-missing@example.com",
      password: "role-missing-secret-1",
    })
    expect(res.status).toBe(503)
    expect(res.body.error.code).toBe("SERVICE_UNAVAILABLE")
    expect(await prisma.school.count()).toBe(schoolsBefore)
  })
})
