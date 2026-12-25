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
  activeSessionId: string
  otherSessionId: string
  classAssignedId: string
  sectionAssignedId: string
  sectionUnassignedId: string
  classOtherId: string
  sectionOtherId: string
  studentAssignedId: string
  studentOtherId: string
  studentOtherSessionId: string
  adminPassword: string
  teacherPassword: string
  unlinkedPassword: string
}

const fixtures: Fixtures = {
  schoolId: "",
  activeSessionId: "",
  otherSessionId: "",
  classAssignedId: "",
  sectionAssignedId: "",
  sectionUnassignedId: "",
  classOtherId: "",
  sectionOtherId: "",
  studentAssignedId: "",
  studentOtherId: "",
  studentOtherSessionId: "",
  adminPassword: "stu-scope-admin-123",
  teacherPassword: "stu-scope-teacher-123",
  unlinkedPassword: "stu-scope-unlinked-123",
}

describe.skipIf(!TEST_DATABASE_URL)("Students teacher scope (integration)", () => {
  let prisma: PrismaClient
  const adminAgent = request.agent(app)
  const teacherAgent = request.agent(app)
  const unlinkedTeacherAgent = request.agent(app)

  beforeAll(async () => {
    if (!TEST_DATABASE_URL) throw new Error("TEST_DATABASE_URL is required for this suite")

    prisma = new PrismaClient()
    await resetTestDatabase(prisma)

    const school = await prisma.school.create({ data: { name: "Scope Students School" } })
    fixtures.schoolId = school.id

    const activeSession = await prisma.academicSession.create({
      data: {
        schoolId: school.id,
        name: "Scope Year",
        code: "STSC2026",
        startDate: new Date("2026-04-01T00:00:00.000Z"),
        endDate: new Date("2027-03-31T00:00:00.000Z"),
        status: "ACTIVE",
      },
    })
    fixtures.activeSessionId = activeSession.id
    const otherSession = await prisma.academicSession.create({
      data: {
        schoolId: school.id,
        name: "Next Year",
        code: "STSC2027",
        startDate: new Date("2027-04-01T00:00:00.000Z"),
        endDate: new Date("2028-03-31T00:00:00.000Z"),
        status: "UPCOMING",
      },
    })
    fixtures.otherSessionId = otherSession.id

    const classAssigned = await prisma.class.create({
      data: { schoolId: school.id, name: "6", sortOrder: 6 },
    })
    fixtures.classAssignedId = classAssigned.id
    const sectionAssigned = await prisma.section.create({
      data: { classId: classAssigned.id, name: "A" },
    })
    fixtures.sectionAssignedId = sectionAssigned.id
    const sectionUnassigned = await prisma.section.create({
      data: { classId: classAssigned.id, name: "B" },
    })
    fixtures.sectionUnassignedId = sectionUnassigned.id

    const classOther = await prisma.class.create({
      data: { schoolId: school.id, name: "7", sortOrder: 7 },
    })
    fixtures.classOtherId = classOther.id
    const sectionOther = await prisma.section.create({
      data: { classId: classOther.id, name: "A" },
    })
    fixtures.sectionOtherId = sectionOther.id

    const createStudent = async (admissionNumber: string, firstName: string) => {
      const student = await prisma.student.create({
        data: {
          schoolId: school.id,
          admissionNumber,
          firstName,
          lastName: "Scope",
          dateOfBirth: new Date("2015-05-01T00:00:00.000Z"),
          gender: "FEMALE",
          status: "ACTIVE",
          admissionDate: new Date("2026-04-01T00:00:00.000Z"),
        },
      })
      return student.id
    }

    fixtures.studentAssignedId = await createStudent("ADM-STSC-0001", "Asha")
    await prisma.studentEnrollment.create({
      data: {
        studentId: fixtures.studentAssignedId,
        academicSessionId: fixtures.activeSessionId,
        classId: fixtures.classAssignedId,
        sectionId: fixtures.sectionAssignedId,
      },
    })
    // Historical placement in another class/session must not appear to the teacher.
    await prisma.studentEnrollment.create({
      data: {
        studentId: fixtures.studentAssignedId,
        academicSessionId: fixtures.otherSessionId,
        classId: fixtures.classOtherId,
        sectionId: fixtures.sectionOtherId,
      },
    })

    fixtures.studentOtherId = await createStudent("ADM-STSC-0002", "Bilal")
    await prisma.studentEnrollment.create({
      data: {
        studentId: fixtures.studentOtherId,
        academicSessionId: fixtures.activeSessionId,
        classId: fixtures.classOtherId,
        sectionId: fixtures.sectionOtherId,
      },
    })

    // Enrolled in the teacher's class, but only in a non-active session.
    fixtures.studentOtherSessionId = await createStudent("ADM-STSC-0003", "Chand")
    await prisma.studentEnrollment.create({
      data: {
        studentId: fixtures.studentOtherSessionId,
        academicSessionId: fixtures.otherSessionId,
        classId: fixtures.classAssignedId,
        sectionId: fixtures.sectionAssignedId,
      },
    })

    const superRole = await prisma.role.create({
      data: { name: SUPER_ADMIN_ROLE, description: "Test super admin" },
    })
    const teacherRole = await prisma.role.create({
      data: { name: "TEACHER", description: "Test teacher" },
    })
    for (const code of ["students:view"]) {
      const [resource, action] = code.split(":")
      const permission = await prisma.permission.create({
        data: { code, resource, action, description: `Test ${code}` },
      })
      await prisma.rolePermission.create({
        data: { roleId: teacherRole.id, permissionId: permission.id },
      })
    }

    const admin = await prisma.user.create({
      data: {
        name: "Scope Admin",
        email: "stu.scope.admin@example.com",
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
        email: "stu.scope.teacher@example.com",
        passwordHash: hashPassword(fixtures.teacherPassword),
        status: "ACTIVE",
      },
    })
    await prisma.tenantMembership.create({
      data: { userId: linkedUser.id, schoolId: school.id, roleId: teacherRole.id, status: "ACTIVE" },
    })
    const linkedTeacher = await prisma.teacher.create({
      data: {
        schoolId: school.id,
        employeeId: "T-STSC-0001",
        firstName: "Tara",
        lastName: "Linked",
        gender: "FEMALE",
        designation: "Class Teacher",
        joiningDate: new Date("2026-04-01T00:00:00.000Z"),
        status: "ACTIVE",
        userId: linkedUser.id,
      },
    })
    // Assigned to class 6 section A only.
    await prisma.teacherClass.create({
      data: {
        teacherId: linkedTeacher.id,
        classId: fixtures.classAssignedId,
        sectionId: fixtures.sectionAssignedId,
      },
    })

    const unlinkedUser = await prisma.user.create({
      data: {
        name: "Unlinked Teacher",
        email: "stu.scope.unlinked@example.com",
        passwordHash: hashPassword(fixtures.unlinkedPassword),
        status: "ACTIVE",
      },
    })
    await prisma.tenantMembership.create({
      data: { userId: unlinkedUser.id, schoolId: school.id, roleId: teacherRole.id, status: "ACTIVE" },
    })

    await login(adminAgent, "stu.scope.admin@example.com", fixtures.adminPassword)
    await login(teacherAgent, "stu.scope.teacher@example.com", fixtures.teacherPassword)
    await login(unlinkedTeacherAgent, "stu.scope.unlinked@example.com", fixtures.unlinkedPassword)
  })

  afterAll(async () => {
    await prisma?.$disconnect()
  })

  describe("linked teacher", () => {
    it("lists only students enrolled in assigned classes/sections for the active session", async () => {
      const res = await teacherAgent.get("/api/v1/students?pageSize=50")
      expect(res.status).toBe(200)
      expect(res.body.data.pagination.total).toBe(1)
      expect(res.body.data.items.map((item: { id: string }) => item.id)).toEqual([
        fixtures.studentAssignedId,
      ])
    })

    it("does not find another class's student by search", async () => {
      const res = await teacherAgent.get("/api/v1/students?search=Bilal")
      expect(res.status).toBe(200)
      expect(res.body.data.pagination.total).toBe(0)
    })

    it("returns no students when filtering by an unassigned class or section", async () => {
      const byClass = await teacherAgent.get(`/api/v1/students?classId=${fixtures.classOtherId}`)
      expect(byClass.status).toBe(200)
      expect(byClass.body.data.pagination.total).toBe(0)

      const bySection = await teacherAgent.get(
        `/api/v1/students?classId=${fixtures.classAssignedId}&sectionId=${fixtures.sectionUnassignedId}`,
      )
      expect(bySection.status).toBe(200)
      expect(bySection.body.data.pagination.total).toBe(0)
    })

    it("opens detail for a student in an assigned class", async () => {
      const res = await teacherAgent.get(`/api/v1/students/${fixtures.studentAssignedId}`)
      expect(res.status).toBe(200)
      expect(res.body.data.id).toBe(fixtures.studentAssignedId)
    })

    it("shows only the assigned class/section enrollment of the active session", async () => {
      const res = await teacherAgent.get(`/api/v1/students/${fixtures.studentAssignedId}`)
      expect(res.status).toBe(200)
      expect(res.body.data.enrollment).toEqual({
        academicSession: expect.objectContaining({ id: fixtures.activeSessionId }),
        class: { id: fixtures.classAssignedId, name: "6" },
        section: { id: fixtures.sectionAssignedId, name: "A" },
      })
    })

    it("rejects detail for another class's student with 403", async () => {
      const res = await teacherAgent.get(`/api/v1/students/${fixtures.studentOtherId}`)
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe("FORBIDDEN")
    })

    it("rejects detail for a student enrolled only in a non-active session with 403", async () => {
      const res = await teacherAgent.get(`/api/v1/students/${fixtures.studentOtherSessionId}`)
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe("FORBIDDEN")
    })

    it("returns meta with only assigned classes and sections", async () => {
      const res = await teacherAgent.get("/api/v1/students/meta")
      expect(res.status).toBe(200)
      expect(res.body.data.classes).toEqual([
        {
          id: fixtures.classAssignedId,
          name: "6",
          sections: [{ id: fixtures.sectionAssignedId, name: "A" }],
        },
      ])
    })

    it("rejects a photo request for another class's student with 403", async () => {
      const res = await teacherAgent.get(`/api/v1/students/${fixtures.studentOtherId}/photo`)
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe("FORBIDDEN")
    })

    it("allows the photo request for an assigned student (404 when no photo is set)", async () => {
      const res = await teacherAgent.get(`/api/v1/students/${fixtures.studentAssignedId}/photo`)
      expect(res.status).toBe(404)
      expect(res.body.error.code).toBe("NOT_FOUND")
    })
  })

  describe("admin", () => {
    it("lists students of all classes for the active session", async () => {
      const res = await adminAgent.get("/api/v1/students?pageSize=50")
      expect(res.status).toBe(200)
      expect(res.body.data.pagination.total).toBe(2)
      const ids = res.body.data.items.map((item: { id: string }) => item.id)
      expect(ids).toContain(fixtures.studentAssignedId)
      expect(ids).toContain(fixtures.studentOtherId)
    })

    it("opens detail for any student", async () => {
      const res = await adminAgent.get(`/api/v1/students/${fixtures.studentOtherId}`)
      expect(res.status).toBe(200)
      expect(res.body.data.id).toBe(fixtures.studentOtherId)
    })

    it("shows the active-session placement for a student with enrollment history", async () => {
      const res = await adminAgent.get(`/api/v1/students/${fixtures.studentAssignedId}`)
      expect(res.status).toBe(200)
      expect(res.body.data.enrollment.academicSession.id).toBe(fixtures.activeSessionId)
      expect(res.body.data.enrollment.class.id).toBe(fixtures.classAssignedId)
    })

    it("returns meta with all classes", async () => {
      const res = await adminAgent.get("/api/v1/students/meta")
      expect(res.status).toBe(200)
      const ids = res.body.data.classes.map((cls: { id: string }) => cls.id)
      expect(ids).toContain(fixtures.classAssignedId)
      expect(ids).toContain(fixtures.classOtherId)
    })
  })

  describe("unlinked teacher", () => {
    it("is blocked from listing, viewing detail and reading meta", async () => {
      const list = await unlinkedTeacherAgent.get("/api/v1/students")
      expect(list.status).toBe(403)
      expect(list.body.error.code).toBe("FORBIDDEN")

      const detail = await unlinkedTeacherAgent.get(`/api/v1/students/${fixtures.studentAssignedId}`)
      expect(detail.status).toBe(403)

      const meta = await unlinkedTeacherAgent.get("/api/v1/students/meta")
      expect(meta.status).toBe(403)

      const photo = await unlinkedTeacherAgent.get(`/api/v1/students/${fixtures.studentAssignedId}/photo`)
      expect(photo.status).toBe(403)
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
