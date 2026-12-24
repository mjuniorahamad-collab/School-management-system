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
  sessionId: string
  classAssignedId: string
  sectionAssignedId: string
  classOtherId: string
  sectionOtherId: string
  studentAssignedId: string
  studentOtherId: string
  teacherLinkedId: string
  recordAssignedId: string
  recordOtherId: string
  registerAssignedId: string
  registerOtherId: string
  adminPassword: string
  teacherPassword: string
  unlinkedPassword: string
}

const fixtures: Fixtures = {
  schoolId: "",
  sessionId: "",
  classAssignedId: "",
  sectionAssignedId: "",
  classOtherId: "",
  sectionOtherId: "",
  studentAssignedId: "",
  studentOtherId: "",
  teacherLinkedId: "",
  recordAssignedId: "",
  recordOtherId: "",
  registerAssignedId: "",
  registerOtherId: "",
  adminPassword: "scope-admin-secret-123",
  teacherPassword: "scope-teacher-secret-123",
  unlinkedPassword: "scope-unlinked-secret-123",
}

describe.skipIf(!TEST_DATABASE_URL)("Attendance teacher scope (integration)", () => {
  let prisma: PrismaClient
  const adminAgent = request.agent(app)
  const teacherAgent = request.agent(app)
  const unlinkedTeacherAgent = request.agent(app)

  beforeAll(async () => {
    if (!TEST_DATABASE_URL) throw new Error("TEST_DATABASE_URL is required for this suite")

    prisma = new PrismaClient()
    await resetTestDatabase(prisma)

    const school = await prisma.school.create({ data: { name: "Scope Attendance School" } })
    fixtures.schoolId = school.id

    const session = await prisma.academicSession.create({
      data: {
        schoolId: school.id,
        name: "Scope Year",
        code: "SC2026",
        startDate: new Date("2026-04-01T00:00:00.000Z"),
        endDate: new Date("2027-03-31T00:00:00.000Z"),
        status: "ACTIVE",
      },
    })
    fixtures.sessionId = session.id

    const classAssigned = await prisma.class.create({
      data: { schoolId: school.id, name: "6", sortOrder: 6 },
    })
    fixtures.classAssignedId = classAssigned.id
    const sectionAssigned = await prisma.section.create({
      data: { classId: classAssigned.id, name: "A" },
    })
    fixtures.sectionAssignedId = sectionAssigned.id

    const classOther = await prisma.class.create({
      data: { schoolId: school.id, name: "7", sortOrder: 7 },
    })
    fixtures.classOtherId = classOther.id
    const sectionOther = await prisma.section.create({
      data: { classId: classOther.id, name: "B" },
    })
    fixtures.sectionOtherId = sectionOther.id

    const studentAssigned = await prisma.student.create({
      data: {
        schoolId: school.id,
        admissionNumber: "ADM-SC-0001",
        firstName: "Asha",
        lastName: "Assigned",
        dateOfBirth: new Date("2015-05-01T00:00:00.000Z"),
        gender: "FEMALE",
        status: "ACTIVE",
        admissionDate: new Date("2026-04-01T00:00:00.000Z"),
      },
    })
    fixtures.studentAssignedId = studentAssigned.id
    await prisma.studentEnrollment.create({
      data: {
        studentId: studentAssigned.id,
        academicSessionId: fixtures.sessionId,
        classId: fixtures.classAssignedId,
        sectionId: fixtures.sectionAssignedId,
      },
    })

    const studentOther = await prisma.student.create({
      data: {
        schoolId: school.id,
        admissionNumber: "ADM-SC-0002",
        firstName: "Bilal",
        lastName: "Other",
        dateOfBirth: new Date("2015-06-01T00:00:00.000Z"),
        gender: "MALE",
        status: "ACTIVE",
        admissionDate: new Date("2026-04-01T00:00:00.000Z"),
      },
    })
    fixtures.studentOtherId = studentOther.id
    await prisma.studentEnrollment.create({
      data: {
        studentId: studentOther.id,
        academicSessionId: fixtures.sessionId,
        classId: fixtures.classOtherId,
        sectionId: fixtures.sectionOtherId,
      },
    })

    const superRole = await prisma.role.create({
      data: { name: SUPER_ADMIN_ROLE, description: "Test super admin" },
    })
    const teacherRole = await prisma.role.create({
      data: { name: "TEACHER", description: "Test teacher" },
    })
    for (const code of ["attendance:view", "attendance:create", "attendance:update"]) {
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
        email: "scope.admin@example.com",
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
        email: "scope.teacher@example.com",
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
        employeeId: "T-SC-0001",
        firstName: "Tara",
        lastName: "Linked",
        gender: "FEMALE",
        designation: "Class Teacher",
        joiningDate: new Date("2026-04-01T00:00:00.000Z"),
        status: "ACTIVE",
        userId: linkedUser.id,
      },
    })
    fixtures.teacherLinkedId = linkedTeacher.id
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
        email: "scope.unlinked@example.com",
        passwordHash: hashPassword(fixtures.unlinkedPassword),
        status: "ACTIVE",
      },
    })
    await prisma.tenantMembership.create({
      data: { userId: unlinkedUser.id, schoolId: school.id, roleId: teacherRole.id, status: "ACTIVE" },
    })

    await login(adminAgent, "scope.admin@example.com", fixtures.adminPassword)
    await login(teacherAgent, "scope.teacher@example.com", fixtures.teacherPassword)
    await login(unlinkedTeacherAgent, "scope.unlinked@example.com", fixtures.unlinkedPassword)

    // Admin seeds one record in each class and one register in each class.
    const recordAssigned = await adminAgent.post("/api/v1/attendance").send(
      markPayload(studentAssigned.id, fixtures.classAssignedId, fixtures.sectionAssignedId, "2026-06-01"),
    )
    expect(recordAssigned.status).toBe(201)
    fixtures.recordAssignedId = recordAssigned.body.data.id

    const recordOther = await adminAgent.post("/api/v1/attendance").send(
      markPayload(studentOther.id, fixtures.classOtherId, fixtures.sectionOtherId, "2026-06-01"),
    )
    expect(recordOther.status).toBe(201)
    fixtures.recordOtherId = recordOther.body.data.id

    const registerAssigned = await adminAgent.post("/api/v1/attendance/registers").send({
      academicSessionId: fixtures.sessionId,
      classId: fixtures.classAssignedId,
      sectionId: fixtures.sectionAssignedId,
      date: "2026-06-01",
    })
    expect(registerAssigned.status).toBe(201)
    fixtures.registerAssignedId = registerAssigned.body.data.id

    const registerOther = await adminAgent.post("/api/v1/attendance/registers").send({
      academicSessionId: fixtures.sessionId,
      classId: fixtures.classOtherId,
      sectionId: fixtures.sectionOtherId,
      date: "2026-06-01",
    })
    expect(registerOther.status).toBe(201)
    fixtures.registerOtherId = registerOther.body.data.id
  })

  afterAll(async () => {
    await prisma?.$disconnect()
  })

  describe("linked teacher", () => {
    it("lists attendance only for the assigned class", async () => {
      const res = await teacherAgent.get("/api/v1/attendance").query({
        dateFrom: "2026-06-01",
        dateTo: "2026-06-01",
      })
      expect(res.status).toBe(200)
      expect(res.body.data.total).toBe(1)
      expect(res.body.data.items[0].id).toBe(fixtures.recordAssignedId)
    })

    it("opens attendance detail for the assigned class", async () => {
      const res = await teacherAgent.get(`/api/v1/attendance/${fixtures.recordAssignedId}`)
      expect(res.status).toBe(200)
      expect(res.body.data.id).toBe(fixtures.recordAssignedId)
    })

    it("marks attendance for the assigned class", async () => {
      const res = await teacherAgent
        .post("/api/v1/attendance")
        .send(
          markPayload(
            fixtures.studentAssignedId,
            fixtures.classAssignedId,
            fixtures.sectionAssignedId,
            "2026-06-02",
          ),
        )
      expect(res.status).toBe(201)
    })

    it("gets summary for the assigned class", async () => {
      const res = await teacherAgent.get("/api/v1/attendance/summary").query({
        academicSessionId: fixtures.sessionId,
        classId: fixtures.classAssignedId,
        sectionId: fixtures.sectionAssignedId,
        dateFrom: "2026-06-01",
        dateTo: "2026-06-02",
      })
      expect(res.status).toBe(200)
      expect(res.body.data.items.length).toBeGreaterThan(0)
    })

    it("rejects detail for another class with 403", async () => {
      const res = await teacherAgent.get(`/api/v1/attendance/${fixtures.recordOtherId}`)
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe("FORBIDDEN")
    })

    it("rejects marking another class with 403", async () => {
      const res = await teacherAgent
        .post("/api/v1/attendance")
        .send(
          markPayload(fixtures.studentOtherId, fixtures.classOtherId, fixtures.sectionOtherId, "2026-06-03"),
        )
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe("FORBIDDEN")
    })

    it("rejects summary for another class with 403", async () => {
      const res = await teacherAgent.get("/api/v1/attendance/summary").query({
        academicSessionId: fixtures.sessionId,
        classId: fixtures.classOtherId,
        sectionId: fixtures.sectionOtherId,
        dateFrom: "2026-06-01",
        dateTo: "2026-06-01",
      })
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe("FORBIDDEN")
    })

    it("rejects updating and deleting another class's record with 403", async () => {
      const update = await teacherAgent
        .patch(`/api/v1/attendance/${fixtures.recordOtherId}`)
        .send({ status: "LATE" })
      expect(update.status).toBe(403)
      const remove = await teacherAgent.delete(`/api/v1/attendance/${fixtures.recordOtherId}`)
      expect(remove.status).toBe(403)
    })

    it("lists attendance registers only for the assigned class", async () => {
      const res = await teacherAgent.get("/api/v1/attendance/registers").query({
        dateFrom: "2026-06-01",
        dateTo: "2026-06-01",
      })
      expect(res.status).toBe(200)
      expect(res.body.data.total).toBe(1)
      expect(res.body.data.items[0].id).toBe(fixtures.registerAssignedId)
    })

    it("opens a register for the assigned class", async () => {
      const res = await teacherAgent.post("/api/v1/attendance/registers").send({
        academicSessionId: fixtures.sessionId,
        classId: fixtures.classAssignedId,
        sectionId: fixtures.sectionAssignedId,
        date: "2026-06-02",
      })
      expect(res.status).toBe(201)
    })

    it("rejects another class's register detail and open with 403", async () => {
      const detail = await teacherAgent.get(`/api/v1/attendance/registers/${fixtures.registerOtherId}`)
      expect(detail.status).toBe(403)
      const open = await teacherAgent.post("/api/v1/attendance/registers").send({
        academicSessionId: fixtures.sessionId,
        classId: fixtures.classOtherId,
        sectionId: fixtures.sectionOtherId,
        date: "2026-06-03",
      })
      expect(open.status).toBe(403)
      expect(open.body.error.code).toBe("FORBIDDEN")
    })
  })

  describe("admin", () => {
    it("lists attendance for all classes", async () => {
      const res = await adminAgent.get("/api/v1/attendance").query({
        dateFrom: "2026-06-01",
        dateTo: "2026-06-01",
      })
      expect(res.status).toBe(200)
      const ids = (res.body.data.items as Array<{ id: string }>).map((item) => item.id)
      expect(ids).toContain(fixtures.recordAssignedId)
      expect(ids).toContain(fixtures.recordOtherId)
    })

    it("can mark attendance in any class", async () => {
      const res = await adminAgent
        .post("/api/v1/attendance")
        .send(
          markPayload(fixtures.studentOtherId, fixtures.classOtherId, fixtures.sectionOtherId, "2026-06-04"),
        )
      expect(res.status).toBe(201)
    })

    it("can open and read a register in any class", async () => {
      const detail = await adminAgent.get(`/api/v1/attendance/registers/${fixtures.registerOtherId}`)
      expect(detail.status).toBe(200)
    })
  })

  describe("unlinked teacher", () => {
    it("is blocked from listing attendance", async () => {
      const res = await unlinkedTeacherAgent.get("/api/v1/attendance")
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe("FORBIDDEN")
    })

    it("is blocked from marking attendance", async () => {
      const res = await unlinkedTeacherAgent
        .post("/api/v1/attendance")
        .send(
          markPayload(
            fixtures.studentAssignedId,
            fixtures.classAssignedId,
            fixtures.sectionAssignedId,
            "2026-06-05",
          ),
        )
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe("FORBIDDEN")
    })

    it("is blocked from reading attendance detail and summary", async () => {
      const detail = await unlinkedTeacherAgent.get(`/api/v1/attendance/${fixtures.recordAssignedId}`)
      expect(detail.status).toBe(403)
      const summary = await unlinkedTeacherAgent.get("/api/v1/attendance/summary").query({
        academicSessionId: fixtures.sessionId,
        classId: fixtures.classAssignedId,
        sectionId: fixtures.sectionAssignedId,
        dateFrom: "2026-06-01",
        dateTo: "2026-06-02",
      })
      expect(summary.status).toBe(403)
    })
  })
})

function markPayload(
  studentId: string,
  classId: string,
  sectionId: string,
  date: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    academicSessionId: fixtures.sessionId,
    classId,
    sectionId,
    studentId,
    date,
    status: "PRESENT",
    ...overrides,
  }
}

async function login(
  agent: ReturnType<typeof request.agent>,
  email: string,
  password: string,
): Promise<void> {
  const res = await agent.post("/api/v1/auth/login").send({ email, password })
  expect(res.status).toBe(200)
}
