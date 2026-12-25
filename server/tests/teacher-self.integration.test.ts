import { PrismaClient } from "@prisma/client"
import request from "supertest"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createApp } from "../src/app.js"
import { resetTestDatabase } from "./helpers/reset-test-database.js"
import { hashPassword } from "../src/auth/password.js"
import { SUPER_ADMIN_ROLE } from "../src/permissions/permissions.js"

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
const app = createApp()

interface Fixtures {
  schoolId: string
  subjectId: string
  teacherLinkedId: string
  teacherOtherId: string
  linkedUserId: string
  adminPassword: string
  teacherPassword: string
  unlinkedPassword: string
}

const fixtures: Fixtures = {
  schoolId: "",
  subjectId: "",
  teacherLinkedId: "",
  teacherOtherId: "",
  linkedUserId: "",
  adminPassword: "self-admin-123",
  teacherPassword: "self-teacher-123",
  unlinkedPassword: "self-unlinked-123",
}

describe.skipIf(!TEST_DATABASE_URL)("Teacher self profile (integration)", () => {
  let prisma: PrismaClient
  const adminAgent = request.agent(app)
  const teacherAgent = request.agent(app)
  const unlinkedTeacherAgent = request.agent(app)

  beforeAll(async () => {
    if (!TEST_DATABASE_URL) throw new Error("TEST_DATABASE_URL is required for this suite")

    prisma = new PrismaClient()
    await resetTestDatabase(prisma)

    const school = await prisma.school.create({ data: { name: "Self Profile School" } })
    fixtures.schoolId = school.id

    const cls = await prisma.class.create({
      data: { schoolId: school.id, name: "6", sortOrder: 6 },
    })
    const section = await prisma.section.create({
      data: { classId: cls.id, name: "A" },
    })
    const subject = await prisma.subject.create({
      data: { schoolId: school.id, code: "MAT", name: "Mathematics" },
    })
    fixtures.subjectId = subject.id

    const superRole = await prisma.role.create({
      data: { name: SUPER_ADMIN_ROLE, description: "Test super admin" },
    })
    const teacherRole = await prisma.role.create({
      data: { name: "TEACHER", description: "Test teacher" },
    })

    const admin = await prisma.user.create({
      data: {
        name: "Self Admin",
        email: "self.admin@example.com",
        passwordHash: hashPassword(fixtures.adminPassword),
        status: "ACTIVE",
      },
    })
    await prisma.tenantMembership.create({
      data: { userId: admin.id, schoolId: school.id, roleId: superRole.id, status: "ACTIVE" },
    })

    const linkedUser = await prisma.user.create({
      data: {
        name: "Linked Teacher",
        email: "self.teacher@example.com",
        passwordHash: hashPassword(fixtures.teacherPassword),
        status: "ACTIVE",
      },
    })
    fixtures.linkedUserId = linkedUser.id
    await prisma.tenantMembership.create({
      data: { userId: linkedUser.id, schoolId: school.id, roleId: teacherRole.id, status: "ACTIVE" },
    })

    const linkedTeacher = await prisma.teacher.create({
      data: {
        schoolId: school.id,
        employeeId: "T-SELF-0001",
        firstName: "Tara",
        lastName: "Linked",
        gender: "FEMALE",
        designation: "Teacher",
        joiningDate: new Date("2026-04-01T00:00:00.000Z"),
        status: "ACTIVE",
        userId: linkedUser.id,
        teacherSubjects: { create: { subjectId: subject.id } },
        teacherClasses: { create: { classId: cls.id, sectionId: section.id } },
      },
    })
    fixtures.teacherLinkedId = linkedTeacher.id

    const otherTeacher = await prisma.teacher.create({
      data: {
        schoolId: school.id,
        employeeId: "T-SELF-0002",
        firstName: "Omar",
        lastName: "Other",
        gender: "MALE",
        designation: "Teacher",
        joiningDate: new Date("2026-04-01T00:00:00.000Z"),
        status: "ACTIVE",
      },
    })
    fixtures.teacherOtherId = otherTeacher.id

    const unlinkedUser = await prisma.user.create({
      data: {
        name: "Unlinked Teacher",
        email: "self.unlinked@example.com",
        passwordHash: hashPassword(fixtures.unlinkedPassword),
        status: "ACTIVE",
      },
    })
    await prisma.tenantMembership.create({
      data: { userId: unlinkedUser.id, schoolId: school.id, roleId: teacherRole.id, status: "ACTIVE" },
    })

    await login(adminAgent, "self.admin@example.com", fixtures.adminPassword)
    await login(teacherAgent, "self.teacher@example.com", fixtures.teacherPassword)
    await login(unlinkedTeacherAgent, "self.unlinked@example.com", fixtures.unlinkedPassword)
  })

  afterAll(async () => {
    await prisma?.$disconnect()
  })

  describe("linked teacher", () => {
    it("returns their own linked profile with subjects and class assignments", async () => {
      const res = await teacherAgent.get("/api/v1/teacher/me")
      expect(res.status).toBe(200)
      expect(res.body.data.id).toBe(fixtures.teacherLinkedId)
      expect(res.body.data.name).toBe("Tara Linked")
      expect(res.body.data.userId).toBe(fixtures.linkedUserId)
      expect(res.body.data.subjects).toEqual([
        { id: fixtures.subjectId, code: "MAT", name: "Mathematics" },
      ])
      expect(res.body.data.classAssignments).toEqual([{ className: "6", sectionName: "A" }])
    })

    it("ignores an id in the query and never returns another teacher", async () => {
      const res = await teacherAgent.get(`/api/v1/teacher/me?id=${fixtures.teacherOtherId}`)
      expect(res.status).toBe(200)
      expect(res.body.data.id).toBe(fixtures.teacherLinkedId)
    })
  })

  describe("unlinked teacher", () => {
    it("is rejected with 403", async () => {
      const res = await unlinkedTeacherAgent.get("/api/v1/teacher/me")
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe("FORBIDDEN")
    })
  })

  describe("staff without a linked teacher profile", () => {
    it("is rejected with 403", async () => {
      const res = await adminAgent.get("/api/v1/teacher/me")
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe("FORBIDDEN")
    })
  })

  describe("unauthenticated caller", () => {
    it("is rejected with 401", async () => {
      const res = await request(app).get("/api/v1/teacher/me")
      expect(res.status).toBe(401)
    })
  })
})

async function login(
  agent: ReturnType<typeof request.agent>,
  email: string,
  password: string,
): Promise<void> {
  const res = await agent.post("/api/v1/auth/login").send({ email, password })
  expect(res.status).toBe(200)
}
