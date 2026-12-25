import { PrismaClient } from "@prisma/client"
import request from "supertest"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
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
  subjectId: string
  periodSlotId: string
  secondPeriodSlotId: string
  teacherLinkedId: string
  teacherOtherId: string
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
  subjectId: "",
  periodSlotId: "",
  secondPeriodSlotId: "",
  teacherLinkedId: "",
  teacherOtherId: "",
  adminPassword: "tt-scope-admin-123",
  teacherPassword: "tt-scope-teacher-123",
  unlinkedPassword: "tt-scope-unlinked-123",
}

describe.skipIf(!TEST_DATABASE_URL)("Timetable teacher scope (integration)", () => {
  let prisma: PrismaClient
  const adminAgent = request.agent(app)
  const teacherAgent = request.agent(app)
  const unlinkedTeacherAgent = request.agent(app)

  let ownEntryId = ""
  let otherEntryId = ""

  beforeAll(async () => {
    if (!TEST_DATABASE_URL) throw new Error("TEST_DATABASE_URL is required for this suite")

    prisma = new PrismaClient()
    await resetTestDatabase(prisma)

    const school = await prisma.school.create({ data: { name: "Scope Timetable School" } })
    fixtures.schoolId = school.id

    const session = await prisma.academicSession.create({
      data: {
        schoolId: school.id,
        name: "Scope Year",
        code: "TTSC2026",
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

    const subject = await prisma.subject.create({
      data: { schoolId: school.id, code: "MAT", name: "Mathematics" },
    })
    fixtures.subjectId = subject.id

    const slot = await prisma.periodSlot.create({
      data: {
        schoolId: school.id,
        name: "Period 1",
        startTime: "08:00",
        endTime: "08:45",
        sortOrder: 1,
      },
    })
    fixtures.periodSlotId = slot.id

    const secondSlot = await prisma.periodSlot.create({
      data: {
        schoolId: school.id,
        name: "Period 2",
        startTime: "08:45",
        endTime: "09:30",
        sortOrder: 2,
      },
    })
    fixtures.secondPeriodSlotId = secondSlot.id

    const superRole = await prisma.role.create({
      data: { name: SUPER_ADMIN_ROLE, description: "Test super admin" },
    })
    const teacherRole = await prisma.role.create({
      data: { name: "TEACHER", description: "Test teacher" },
    })
    for (const code of [
      "timetable:view",
      "timetable:create",
      "timetable:update",
      "timetable:delete",
    ]) {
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
        email: "tt.scope.admin@example.com",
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
        email: "tt.scope.teacher@example.com",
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
        employeeId: "T-TTSC-0001",
        firstName: "Tara",
        lastName: "Linked",
        gender: "FEMALE",
        designation: "Teacher",
        joiningDate: new Date("2026-04-01T00:00:00.000Z"),
        status: "ACTIVE",
        userId: linkedUser.id,
        teacherClasses: {
          create: { classId: classAssigned.id, sectionId: sectionAssigned.id },
        },
      },
    })
    fixtures.teacherLinkedId = linkedTeacher.id

    const otherTeacher = await prisma.teacher.create({
      data: {
        schoolId: school.id,
        employeeId: "T-TTSC-0002",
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
        email: "tt.scope.unlinked@example.com",
        passwordHash: hashPassword(fixtures.unlinkedPassword),
        status: "ACTIVE",
      },
    })
    await prisma.tenantMembership.create({
      data: { userId: unlinkedUser.id, schoolId: school.id, roleId: teacherRole.id, status: "ACTIVE" },
    })

    await login(adminAgent, "tt.scope.admin@example.com", fixtures.adminPassword)
    await login(teacherAgent, "tt.scope.teacher@example.com", fixtures.teacherPassword)
    await login(unlinkedTeacherAgent, "tt.scope.unlinked@example.com", fixtures.unlinkedPassword)
  })

  beforeEach(async () => {
    await prisma.timetableEntry.deleteMany()
    const own = await prisma.timetableEntry.create({
      data: {
        schoolId: fixtures.schoolId,
        academicSessionId: fixtures.sessionId,
        dayOfWeek: "MONDAY",
        periodSlotId: fixtures.periodSlotId,
        classId: fixtures.classAssignedId,
        sectionId: fixtures.sectionAssignedId,
        subjectId: fixtures.subjectId,
        teacherId: fixtures.teacherLinkedId,
      },
    })
    ownEntryId = own.id
    const other = await prisma.timetableEntry.create({
      data: {
        schoolId: fixtures.schoolId,
        academicSessionId: fixtures.sessionId,
        dayOfWeek: "MONDAY",
        periodSlotId: fixtures.periodSlotId,
        classId: fixtures.classOtherId,
        sectionId: fixtures.sectionOtherId,
        subjectId: fixtures.subjectId,
        teacherId: fixtures.teacherOtherId,
      },
    })
    otherEntryId = other.id
  })

  afterAll(async () => {
    await prisma?.$disconnect()
  })

  function entryPayload(overrides: Record<string, unknown> = {}) {
    return {
      academicSessionId: fixtures.sessionId,
      dayOfWeek: "TUESDAY",
      periodSlotId: fixtures.secondPeriodSlotId,
      classId: fixtures.classAssignedId,
      sectionId: fixtures.sectionAssignedId,
      subjectId: fixtures.subjectId,
      teacherId: fixtures.teacherLinkedId,
      ...overrides,
    }
  }

  describe("linked teacher", () => {
    it("creates a period only for their own teacher profile", async () => {
      const res = await teacherAgent.post("/api/v1/timetable").send(entryPayload())
      expect(res.status).toBe(201)
      expect(res.body.data.teacherId).toBe(fixtures.teacherLinkedId)
    })

    it("rejects creating a period for another teacher with 403", async () => {
      const res = await teacherAgent
        .post("/api/v1/timetable")
        .send(entryPayload({ teacherId: fixtures.teacherOtherId }))
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe("FORBIDDEN")
    })

    it("updates their own period", async () => {
      const res = await teacherAgent
        .patch(`/api/v1/timetable/${ownEntryId}`)
        .send({ dayOfWeek: "FRIDAY" })
      expect(res.status).toBe(200)
      expect(res.body.data.dayOfWeek).toBe("FRIDAY")
    })

    it("rejects updating another teacher's period with 403", async () => {
      const res = await teacherAgent
        .patch(`/api/v1/timetable/${otherEntryId}`)
        .send({ dayOfWeek: "FRIDAY" })
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe("FORBIDDEN")
    })

    it("rejects moving their own period to another teacher with 403", async () => {
      const res = await teacherAgent
        .patch(`/api/v1/timetable/${ownEntryId}`)
        .send({ teacherId: fixtures.teacherOtherId })
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe("FORBIDDEN")
    })

    it("deletes their own period", async () => {
      const res = await teacherAgent.delete(`/api/v1/timetable/${ownEntryId}`)
      expect(res.status).toBe(200)
      const after = await prisma.timetableEntry.findUnique({ where: { id: ownEntryId } })
      expect(after).toBeNull()
    })

    it("rejects deleting another teacher's period with 403", async () => {
      const res = await teacherAgent.delete(`/api/v1/timetable/${otherEntryId}`)
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe("FORBIDDEN")
      const stillThere = await prisma.timetableEntry.findUnique({ where: { id: otherEntryId } })
      expect(stillThere).not.toBeNull()
    })

    it("copies only their own periods and keeps other teachers' target-day periods", async () => {
      const otherWednesday = await prisma.timetableEntry.create({
        data: {
          schoolId: fixtures.schoolId,
          academicSessionId: fixtures.sessionId,
          dayOfWeek: "WEDNESDAY",
          periodSlotId: fixtures.secondPeriodSlotId,
          classId: fixtures.classOtherId,
          sectionId: fixtures.sectionOtherId,
          subjectId: fixtures.subjectId,
          teacherId: fixtures.teacherOtherId,
        },
      })

      const res = await teacherAgent.post("/api/v1/timetable/copy-day").send({
        academicSessionId: fixtures.sessionId,
        sourceDay: "MONDAY",
        targetDay: "WEDNESDAY",
      })
      expect(res.status).toBe(200)
      expect(res.body.data.copied).toBe(1)

      const wednesday = await prisma.timetableEntry.findMany({
        where: {
          schoolId: fixtures.schoolId,
          academicSessionId: fixtures.sessionId,
          dayOfWeek: "WEDNESDAY",
        },
        select: { teacherId: true, periodSlotId: true, id: true },
      })
      expect(wednesday).toHaveLength(2)
      expect(wednesday).toContainEqual({
        teacherId: fixtures.teacherLinkedId,
        periodSlotId: fixtures.periodSlotId,
        id: expect.any(String),
      })
      expect(wednesday).toContainEqual({
        teacherId: fixtures.teacherOtherId,
        periodSlotId: fixtures.secondPeriodSlotId,
        id: otherWednesday.id,
      })
    })
  })

  describe("linked teacher reads", () => {
    async function createEntry(overrides: {
      dayOfWeek: string
      periodSlotId: string
      classId: string
      sectionId: string | null
      teacherId: string
    }) {
      return prisma.timetableEntry.create({
        data: {
          schoolId: fixtures.schoolId,
          academicSessionId: fixtures.sessionId,
          subjectId: fixtures.subjectId,
          dayOfWeek: overrides.dayOfWeek as never,
          periodSlotId: overrides.periodSlotId,
          classId: overrides.classId,
          sectionId: overrides.sectionId,
          teacherId: overrides.teacherId,
        },
      })
    }

    it("lists own periods and assigned-class entries, but not other classes", async () => {
      const assignedOther = await createEntry({
        dayOfWeek: "TUESDAY",
        periodSlotId: fixtures.secondPeriodSlotId,
        classId: fixtures.classAssignedId,
        sectionId: fixtures.sectionAssignedId,
        teacherId: fixtures.teacherOtherId,
      })
      const res = await teacherAgent.get("/api/v1/timetable")
      expect(res.status).toBe(200)
      const ids = res.body.data.items.map((item: { id: string }) => item.id)
      expect(ids).toContain(ownEntryId)
      expect(ids).toContain(assignedOther.id)
      expect(ids).not.toContain(otherEntryId)
    })

    it("includes the teacher's own period even outside assigned classes", async () => {
      const ownElsewhere = await createEntry({
        dayOfWeek: "TUESDAY",
        periodSlotId: fixtures.secondPeriodSlotId,
        classId: fixtures.classOtherId,
        sectionId: fixtures.sectionOtherId,
        teacherId: fixtures.teacherLinkedId,
      })
      const res = await teacherAgent.get("/api/v1/timetable")
      expect(res.status).toBe(200)
      const ids = res.body.data.items.map((item: { id: string }) => item.id)
      expect(ids).toContain(ownEntryId)
      expect(ids).toContain(ownElsewhere.id)
      expect(ids).not.toContain(otherEntryId)
    })

    it("returns detail for own periods and assigned-class periods", async () => {
      const assignedOther = await createEntry({
        dayOfWeek: "TUESDAY",
        periodSlotId: fixtures.secondPeriodSlotId,
        classId: fixtures.classAssignedId,
        sectionId: fixtures.sectionAssignedId,
        teacherId: fixtures.teacherOtherId,
      })
      const own = await teacherAgent.get(`/api/v1/timetable/${ownEntryId}`)
      expect(own.status).toBe(200)
      expect(own.body.data.id).toBe(ownEntryId)
      const assigned = await teacherAgent.get(`/api/v1/timetable/${assignedOther.id}`)
      expect(assigned.status).toBe(200)
      expect(assigned.body.data.id).toBe(assignedOther.id)
    })

    it("rejects detail for an entry outside assigned classes and not own with 403", async () => {
      const res = await teacherAgent.get(`/api/v1/timetable/${otherEntryId}`)
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe("FORBIDDEN")
    })

    it("keeps admin list and detail school-wide", async () => {
      const list = await adminAgent.get("/api/v1/timetable")
      expect(list.status).toBe(200)
      const ids = list.body.data.items.map((item: { id: string }) => item.id)
      expect(ids).toContain(ownEntryId)
      expect(ids).toContain(otherEntryId)
      const detail = await adminAgent.get(`/api/v1/timetable/${otherEntryId}`)
      expect(detail.status).toBe(200)
    })
  })

  describe("admin", () => {
    it("can create, update and delete any teacher's period", async () => {
      const created = await adminAgent
        .post("/api/v1/timetable")
        .send(entryPayload({ teacherId: fixtures.teacherOtherId, classId: fixtures.classOtherId, sectionId: fixtures.sectionOtherId }))
      expect(created.status).toBe(201)

      const updated = await adminAgent
        .patch(`/api/v1/timetable/${otherEntryId}`)
        .send({ dayOfWeek: "FRIDAY" })
      expect(updated.status).toBe(200)
      expect(updated.body.data.dayOfWeek).toBe("FRIDAY")

      const removed = await adminAgent.delete(`/api/v1/timetable/${otherEntryId}`)
      expect(removed.status).toBe(200)
    })
  })

  describe("unlinked teacher", () => {
    it("is blocked from creating a period", async () => {
      const res = await unlinkedTeacherAgent.post("/api/v1/timetable").send(entryPayload())
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe("FORBIDDEN")
    })

    it("is blocked from updating and deleting a period", async () => {
      const update = await unlinkedTeacherAgent
        .patch(`/api/v1/timetable/${ownEntryId}`)
        .send({ dayOfWeek: "FRIDAY" })
      expect(update.status).toBe(403)
      const remove = await unlinkedTeacherAgent.delete(`/api/v1/timetable/${ownEntryId}`)
      expect(remove.status).toBe(403)
    })

    it("is blocked from copying a day", async () => {
      const res = await unlinkedTeacherAgent.post("/api/v1/timetable/copy-day").send({
        academicSessionId: fixtures.sessionId,
        sourceDay: "MONDAY",
        targetDay: "TUESDAY",
      })
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe("FORBIDDEN")
    })

    it("is blocked from listing and reading timetable entries", async () => {
      const list = await unlinkedTeacherAgent.get("/api/v1/timetable")
      expect(list.status).toBe(403)
      expect(list.body.error.code).toBe("FORBIDDEN")
      const detail = await unlinkedTeacherAgent.get(`/api/v1/timetable/${ownEntryId}`)
      expect(detail.status).toBe(403)
      expect(detail.body.error.code).toBe("FORBIDDEN")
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
