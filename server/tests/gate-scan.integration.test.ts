import { PrismaClient } from "@prisma/client"
import request from "supertest"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createApp } from "../src/app.js"
import { hashPassword } from "../src/auth/password.js"
import {
  generateCardToken,
  isCardTokenFormat,
} from "../src/modules/student-cards/student-card.rules.js"
import {
  generateGateDeviceKey,
  hashGateDeviceKey,
} from "../src/modules/gate/gate.rules.js"
import { resetTestDatabase } from "./helpers/reset-test-database.js"

// QR gate attendance phase 3 integration coverage: device-key auth, scan
// outcomes, duplicate window, attendance creation and scan records listing.
// DB-gated like the other integration suites.
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
const app = createApp()

describe.skipIf(!TEST_DATABASE_URL)("QR gate scans (integration)", () => {
  let prisma: PrismaClient
  let schoolId = ""
  let deviceKey = ""
  let adminAgent: ReturnType<typeof request.agent>

  let classId = ""
  let sectionId = ""
  let sessionId = ""
  let studentAId = ""
  let studentBId = ""
  let studentCId = ""
  const cardAToken = generateCardToken()
  const cardBToken = generateCardToken()
  const cardCToken = generateCardToken()

  beforeAll(async () => {
    if (!TEST_DATABASE_URL) throw new Error("TEST_DATABASE_URL is required for this suite")
    prisma = new PrismaClient()
    await resetTestDatabase(prisma)

    const school = await prisma.school.create({ data: { name: "Gate Scan Test School" } })
    schoolId = school.id

    // Admin with gate:view for the scan records list and gate:manage for timing updates.
    for (const code of ["gate:view", "gate:manage"]) {
      const [resource, action] = code.split(":")
      await prisma.permission.create({ data: { code, resource, action, description: code } })
    }
    const viewerRole = await prisma.role.create({
      data: { name: "GATE_VIEWER", description: "Gate scan viewer" },
    })
    const permissions = await prisma.permission.findMany({
      where: { code: { in: ["gate:view", "gate:manage"] } },
    })
    await prisma.rolePermission.createMany({
      data: permissions.map((permission) => ({ roleId: viewerRole.id, permissionId: permission.id })),
    })
    const admin = await prisma.user.create({
      data: {
        name: "Gate Viewer",
        email: "gate.viewer@example.com",
        passwordHash: hashPassword("password-123456"),
        status: "ACTIVE",
      },
    })
    await prisma.tenantMembership.create({
      data: { userId: admin.id, schoolId, roleId: viewerRole.id, status: "ACTIVE" },
    })
    adminAgent = request.agent(app)
    const login = await adminAgent
      .post("/api/v1/auth/login")
      .send({ email: "gate.viewer@example.com", password: "password-123456" })
    expect(login.status).toBe(200)

    const session = await prisma.academicSession.create({
      data: {
        schoolId,
        name: "2025-2026",
        code: "2025-2026",
        startDate: new Date("2025-04-01T00:00:00.000Z"),
        endDate: new Date("2026-03-31T00:00:00.000Z"),
        status: "ACTIVE",
      },
    })
    sessionId = session.id
    const cls = await prisma.class.create({ data: { schoolId, name: "Class 5" } })
    classId = cls.id
    const section = await prisma.section.create({
      data: { classId, name: "A" },
    })
    sectionId = section.id

    const createStudent = async (
      name: string,
      admissionNumber: string,
      status: "ACTIVE" | "INACTIVE",
      token: string,
    ) => {
      const student = await prisma.student.create({
        data: {
          schoolId,
          admissionNumber,
          firstName: name.split(" ")[0],
          lastName: name.split(" ").slice(1).join(" "),
          dateOfBirth: new Date("2015-01-01T00:00:00.000Z"),
          gender: "MALE",
          status,
          admissionDate: new Date("2025-04-01T00:00:00.000Z"),
        },
      })
      await prisma.studentEnrollment.create({
        data: {
          studentId: student.id,
          academicSessionId: sessionId,
          classId,
          sectionId,
        },
      })
      await prisma.studentCard.create({
        data: {
          schoolId,
          studentId: student.id,
          token,
          cardNumber: `CARD-${token.slice(0, 8).toUpperCase()}`,
          status: "ACTIVE",
        },
      })
      return student.id
    }

    studentAId = await createStudent("Aarav Sharma", "ADM-001", "ACTIVE", cardAToken)
    studentBId = await createStudent("Bilal Khan", "ADM-002", "INACTIVE", cardBToken)
    studentCId = await createStudent("Charan Das", "ADM-003", "ACTIVE", cardCToken)

    expect(isCardTokenFormat(cardAToken)).toBe(true)
    expect(isCardTokenFormat(cardBToken)).toBe(true)
    expect(isCardTokenFormat(cardCToken)).toBe(true)

  })

  afterAll(async () => {
    await resetTestDatabase(prisma)
    await prisma?.$disconnect()
  })

  it("generates and registers a valid active gate device", async () => {
    deviceKey = generateGateDeviceKey()
    // Recreate the device with the real key generated for this suite.
    await prisma.gateDevice.deleteMany({ where: { schoolId } })
    await prisma.gateDevice.create({
      data: {
        schoolId,
        name: "Main Gate Tablet",
        keyHash: hashGateDeviceKey(deviceKey),
        keyHint: deviceKey.slice(-4),
        status: "ACTIVE",
      },
    })
  })

  it("rejects missing or invalid device keys", async () => {
    const missing = await request(app)
      .post("/api/v1/gate/scan")
      .send({ cardToken: cardAToken, localDate: "2026-03-16", localTime: "07:35" })
    expect(missing.status).toBe(401)

    const bad = await request(app)
      .post("/api/v1/gate/scan")
      .set("X-Gate-Device-Key", generateGateDeviceKey())
      .send({ cardToken: cardAToken, localDate: "2026-03-16", localTime: "07:35" })
    expect(bad.status).toBe(401)
  })

  it("rejects scans while QR mode is disabled", async () => {
    const res = await request(app)
      .post("/api/v1/gate/scan")
      .set("X-Gate-Device-Key", deviceKey)
      .send({ cardToken: cardAToken, localDate: "2026-03-16", localTime: "07:35" })
    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe("FORBIDDEN")

    await prisma.gateConfig.create({ data: { schoolId, qrEnabled: true } })
  })

  it("returns kiosk status for a valid device", async () => {
    const res = await request(app)
      .get("/api/v1/gate/kiosk/status?date=2026-03-16")
      .set("X-Gate-Device-Key", deviceKey)
    expect(res.status).toBe(200)
    expect(res.body.data.qrEnabled).toBe(true)
    expect(res.body.data.deviceName).toBe("Main Gate Tablet")
    expect(res.body.data.today.entryStart).toBe("07:30")
    expect(res.body.data.today.lateCutoff).toBe("07:45")
  })

  it("records unknown cards without student data", async () => {
    const res = await request(app)
      .post("/api/v1/gate/scan")
      .set("X-Gate-Device-Key", deviceKey)
      .send({
        cardToken: "A".repeat(32),
        localDate: "2026-03-16",
        localTime: "07:20",
      })
    expect(res.status).toBe(201)
    expect(res.body.data.result).toBe("UNKNOWN_CARD")
    expect(res.body.data.student).toBeNull()
  })

  it("marks PRESENT attendance on an on-time entry scan", async () => {
    const res = await request(app)
      .post("/api/v1/gate/scan")
      .set("X-Gate-Device-Key", deviceKey)
      .send({ cardToken: cardAToken, localDate: "2026-03-16", localTime: "07:35" })
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({
      result: "ACCEPTED",
      direction: "ENTRY",
      attendanceStatus: "PRESENT",
      attendanceUpdated: true,
    })
    expect(res.body.data.student.name).toBe("Aarav Sharma")

    const record = await prisma.attendanceRecord.findFirst({
      where: { schoolId, studentId: studentAId, date: new Date("2026-03-16T00:00:00.000Z") },
    })
    expect(record?.status).toBe("PRESENT")
    expect(record?.note).toContain("Gate scan")
  })

  it("ignores a duplicate scan within 2 minutes", async () => {
    const res = await request(app)
      .post("/api/v1/gate/scan")
      .set("X-Gate-Device-Key", deviceKey)
      .send({ cardToken: cardAToken, localDate: "2026-03-16", localTime: "07:36" })
    expect(res.status).toBe(201)
    expect(res.body.data.result).toBe("DUPLICATE")
    expect(res.body.data.attendanceUpdated).toBe(false)

    const count = await prisma.attendanceRecord.count({ where: { schoolId, studentId: studentAId } })
    expect(count).toBe(1)
  })

  it("marks LATE after the late grace period", async () => {
    const res = await request(app)
      .post("/api/v1/gate/scan")
      .set("X-Gate-Device-Key", deviceKey)
      .send({ cardToken: cardAToken, localDate: "2026-03-17", localTime: "07:46" })
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({
      result: "ACCEPTED",
      direction: "ENTRY",
      attendanceStatus: "LATE",
      attendanceUpdated: true,
    })
  })

  it("uses the configured late cutoff from a daily timing override", async () => {
    const invalid = await adminAgent.put("/api/v1/gate/timings/daily/2026-03-24").send({
      isSchoolDay: true,
      entryStart: "07:30",
      entryEnd: "09:00",
      lateCutoff: "07:00",
      exitStart: "13:00",
      exitEnd: "15:00",
    })
    expect(invalid.status).toBe(400)

    const put = await adminAgent.put("/api/v1/gate/timings/daily/2026-03-24").send({
      isSchoolDay: true,
      entryStart: "07:30",
      entryEnd: "09:00",
      lateCutoff: "08:15",
      exitStart: "13:00",
      exitEnd: "15:00",
      note: "Late cutoff test",
    })
    expect(put.status).toBe(200)
    expect(put.body.data.lateCutoff).toBe("08:15")

    const res = await request(app)
      .post("/api/v1/gate/scan")
      .set("X-Gate-Device-Key", deviceKey)
      .send({ cardToken: cardAToken, localDate: "2026-03-24", localTime: "08:00" })
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({
      result: "ACCEPTED",
      direction: "ENTRY",
      attendanceStatus: "PRESENT",
      attendanceUpdated: true,
    })
  })

  it("records exit scans without changing attendance", async () => {
    const res = await request(app)
      .post("/api/v1/gate/scan")
      .set("X-Gate-Device-Key", deviceKey)
      .send({ cardToken: cardAToken, localDate: "2026-03-16", localTime: "13:10" })
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({
      result: "ACCEPTED",
      direction: "EXIT",
      attendanceStatus: null,
      attendanceUpdated: false,
    })
    const record = await prisma.attendanceRecord.findFirst({
      where: { schoolId, studentId: studentAId, date: new Date("2026-03-16T00:00:00.000Z") },
    })
    expect(record?.status).toBe("PRESENT")
  })

  it("records scans outside the window without marking attendance", async () => {
    const res = await request(app)
      .post("/api/v1/gate/scan")
      .set("X-Gate-Device-Key", deviceKey)
      .send({ cardToken: cardCToken, localDate: "2026-03-18", localTime: "11:00" })
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({
      result: "OUTSIDE_WINDOW",
      direction: "NONE",
      attendanceStatus: null,
    })
    const count = await prisma.attendanceRecord.count({ where: { schoolId, studentId: studentCId } })
    expect(count).toBe(0)
  })

  it("records non-school-day scans without marking attendance", async () => {
    const res = await request(app)
      .post("/api/v1/gate/scan")
      .set("X-Gate-Device-Key", deviceKey)
      .send({ cardToken: cardCToken, localDate: "2026-03-21", localTime: "07:40" })
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({
      result: "NON_SCHOOL_DAY",
      direction: "NONE",
      attendanceStatus: null,
    })
  })

  it("rejects cards of inactive students", async () => {
    const res = await request(app)
      .post("/api/v1/gate/scan")
      .set("X-Gate-Device-Key", deviceKey)
      .send({ cardToken: cardBToken, localDate: "2026-03-16", localTime: "07:35" })
    expect(res.status).toBe(201)
    expect(res.body.data.result).toBe("INACTIVE_STUDENT")
    expect(res.body.data.student.admissionNumber).toBe("ADM-002")
  })

  it("rejects a revoked card", async () => {
    await prisma.studentCard.update({
      where: { token: cardCToken },
      data: { status: "REVOKED", revokedAt: new Date() },
    })
    const res = await request(app)
      .post("/api/v1/gate/scan")
      .set("X-Gate-Device-Key", deviceKey)
      .send({ cardToken: cardCToken, localDate: "2026-03-19", localTime: "07:35" })
    expect(res.status).toBe(201)
    expect(res.body.data.result).toBe("REVOKED_CARD")
  })

  it("does not write attendance behind a submitted or verified register", async () => {
    const date = new Date("2026-03-20T00:00:00.000Z")
    await prisma.attendanceRegister.create({
      data: {
        schoolId,
        academicSessionId: sessionId,
        classId,
        sectionId,
        scopeKey: sectionId,
        date,
        status: "VERIFIED",
        expectedCount: 1,
        verifiedAt: new Date(),
      },
    })
    const before = await prisma.attendanceRecord.count({
      where: { schoolId, studentId: studentAId, date },
    })
    const res = await request(app)
      .post("/api/v1/gate/scan")
      .set("X-Gate-Device-Key", deviceKey)
      .send({ cardToken: cardAToken, localDate: "2026-03-20", localTime: "07:35" })
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({
      result: "ACCEPTED",
      direction: "ENTRY",
      attendanceStatus: null,
      attendanceUpdated: false,
    })
    const after = await prisma.attendanceRecord.count({
      where: { schoolId, studentId: studentAId, date },
    })
    expect(after).toBe(before)
  })

  it("lists scan records for admins with gate:view, filtered by date and search", async () => {
    const day = await adminAgent.get("/api/v1/gate/scans?date=2026-03-16")
    expect(day.status).toBe(200)
    expect(day.body.data.pagination.total).toBeGreaterThanOrEqual(5)
    expect(day.body.data.items[0].deviceName).toBe("Main Gate Tablet")

    const searched = await adminAgent.get("/api/v1/gate/scans?search=Aarav")
    expect(searched.status).toBe(200)
    expect(searched.body.data.items.length).toBeGreaterThan(0)
    expect(
      searched.body.data.items.every(
        (item: { student: { name: string } | null }) =>
          item.student === null || item.student.name.includes("Aarav"),
      ),
    ).toBe(true)

    const cardSearch = await adminAgent.get("/api/v1/gate/scans?search=CARD-")
    expect(cardSearch.status).toBe(200)
    expect(cardSearch.body.data.pagination.total).toBeGreaterThan(0)
  })

  it("requires authentication for the scan records list", async () => {
    const res = await request(app).get("/api/v1/gate/scans")
    expect(res.status).toBe(401)
  })
})
