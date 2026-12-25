import { Prisma } from "@prisma/client"
import { badRequestError, notFoundError } from "../../lib/ApiError.js"
import { getPrisma } from "../../lib/database.js"
import type { AuthUser } from "../../types/auth.js"
import { recordAudit, resolveAuditActor } from "../audit-logs/audit-log.service.js"
import { listStudents } from "../students/student.service.js"
import { buildCardNumber, generateCardToken } from "./student-card.rules.js"
import type { BatchIssueStudentCardsInput, ListStudentCardsQuery } from "./student-card.schema.js"
import type {
  BatchIssueStudentCardsResult,
  StudentCardDto,
  StudentCardItem,
  StudentCardListResult,
  StudentCardStatusValue,
} from "./student-card.types.js"

type PrismaClient = NonNullable<Awaited<ReturnType<typeof getPrisma>>>

async function requirePrisma(): Promise<PrismaClient> {
  const prisma = await getPrisma()
  if (!prisma) throw new Error("Database is not configured")
  return prisma
}

function fullName(firstName: string, middleName: string | null, lastName: string | null): string {
  return [firstName, middleName, lastName].filter(Boolean).join(" ")
}

function toCardDto(row: {
  id: string
  cardNumber: string
  token: string
  status: StudentCardStatusValue
  issuedAt: Date
  revokedAt: Date | null
}): StudentCardDto {
  return {
    id: row.id,
    cardNumber: row.cardNumber,
    token: row.token,
    status: row.status,
    issuedAt: row.issuedAt.toISOString(),
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
  }
}

const CARD_SELECT = {
  id: true,
  cardNumber: true,
  token: true,
  status: true,
  issuedAt: true,
  revokedAt: true,
} satisfies Prisma.StudentCardSelect

export async function listStudentCards(
  query: ListStudentCardsQuery,
  schoolId: string,
  actor: AuthUser,
): Promise<StudentCardListResult> {
  const prisma = await requirePrisma()
  const studentQuery = {
    page: query.page,
    pageSize: query.pageSize,
    search: query.search,
    status: "ACTIVE" as const,
    sessionId: query.sessionId,
    classId: query.classId,
    sectionId: query.sectionId,
    sortBy: "name" as const,
    sortDir: "asc" as const,
  }
  const result = await listStudents(studentQuery, schoolId, actor)

  const session = query.sessionId
    ? await prisma.academicSession.findFirst({
        where: { id: query.sessionId, schoolId },
        select: { id: true, name: true },
      })
    : await prisma.academicSession.findFirst({
        where: { schoolId, status: "ACTIVE" },
        select: { id: true, name: true },
      })

  const studentIds = result.items.map((item) => item.id)
  const cards = studentIds.length
    ? await prisma.studentCard.findMany({
        where: { schoolId, studentId: { in: studentIds }, status: "ACTIVE" },
        select: { ...CARD_SELECT, studentId: true },
      })
    : []
  const cardByStudent = new Map(cards.map((card) => [card.studentId, card]))

  return {
    items: result.items.map((student) => {
      const card = cardByStudent.get(student.id)
      return {
        studentId: student.id,
        name: student.name,
        admissionNumber: student.admissionNumber,
        photoUrl: student.photoUrl,
        class: student.class,
        section: student.section,
        session,
        card: card ? toCardDto(card) : null,
      }
    }),
    pagination: result.pagination,
  }
}

export async function getStudentCardItem(
  studentId: string,
  schoolId: string,
): Promise<StudentCardItem> {
  const prisma = await requirePrisma()
  const student = await prisma.student.findFirst({
    where: { id: studentId, schoolId },
    select: {
      id: true,
      firstName: true,
      middleName: true,
      lastName: true,
      admissionNumber: true,
      photoUrl: true,
    },
  })
  if (!student) throw notFoundError("Student not found")

  const [card, enrollments] = await Promise.all([
    prisma.studentCard.findFirst({
      where: { schoolId, studentId, status: "ACTIVE" },
      select: CARD_SELECT,
    }),
    prisma.studentEnrollment.findMany({
      where: { studentId, academicSession: { schoolId } },
      include: {
        academicSession: { select: { id: true, name: true, status: true, startDate: true } },
        class: { select: { id: true, name: true } },
        section: { select: { id: true, name: true } },
      },
      orderBy: { academicSession: { startDate: "desc" } },
    }),
  ])

  const placement = enrollments.find((row) => row.academicSession.status === "ACTIVE") ?? enrollments[0]

  return {
    studentId: student.id,
    name: fullName(student.firstName, student.middleName, student.lastName),
    admissionNumber: student.admissionNumber,
    photoUrl: student.photoUrl,
    class: placement ? { id: placement.class.id, name: placement.class.name } : null,
    section: placement?.section ? { id: placement.section.id, name: placement.section.name } : null,
    session: placement
      ? { id: placement.academicSession.id, name: placement.academicSession.name }
      : null,
    card: card ? toCardDto(card) : null,
  }
}

export async function issueStudentCard(
  studentId: string,
  schoolId: string,
  actor: AuthUser,
): Promise<StudentCardItem> {
  const prisma = await requirePrisma()
  const student = await prisma.student.findFirst({
    where: { id: studentId, schoolId },
    select: { id: true, firstName: true, lastName: true, admissionNumber: true, status: true },
  })
  if (!student) throw notFoundError("Student not found")
  if (student.status !== "ACTIVE") {
    throw badRequestError("Only active students can receive an ID card")
  }

  const existing = await prisma.studentCard.findFirst({
    where: { schoolId, studentId, status: "ACTIVE" },
    select: { id: true },
  })
  if (existing) return getStudentCardItem(studentId, schoolId)

  const auditActor = await resolveAuditActor(prisma, schoolId, actor)
  const token = generateCardToken()
  const cardNumber = buildCardNumber(token)

  try {
    await prisma.$transaction(async (tx) => {
      const row = await tx.studentCard.create({
        data: {
          schoolId,
          studentId,
          token,
          cardNumber,
          status: "ACTIVE",
          createdByUserId: actor.id,
        },
        select: { id: true },
      })
      const name = [student.firstName, student.lastName].filter(Boolean).join(" ")
      await recordAudit(tx, {
        schoolId,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRole: auditActor.role,
        actorEmail: auditActor.email,
        action: "CREATE",
        entityType: "STUDENT_CARD",
        entityId: row.id,
        summary: `Issued student ID card for ${name} (${student.admissionNumber})`,
        metadata: { cardNumber, studentId },
      })
    })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      // A concurrent request issued the active card first; return it.
      const active = await prisma.studentCard.findFirst({
        where: { schoolId, studentId, status: "ACTIVE" },
        select: { id: true },
      })
      if (active) return getStudentCardItem(studentId, schoolId)
    }
    throw error
  }

  return getStudentCardItem(studentId, schoolId)
}

export async function reissueStudentCard(
  studentId: string,
  schoolId: string,
  actor: AuthUser,
): Promise<StudentCardItem> {
  const prisma = await requirePrisma()
  const student = await prisma.student.findFirst({
    where: { id: studentId, schoolId },
    select: { id: true, firstName: true, lastName: true, admissionNumber: true, status: true },
  })
  if (!student) throw notFoundError("Student not found")
  if (student.status !== "ACTIVE") {
    throw badRequestError("Only active students can receive an ID card")
  }

  const auditActor = await resolveAuditActor(prisma, schoolId, actor)
  const token = generateCardToken()
  const cardNumber = buildCardNumber(token)

  await prisma.$transaction(async (tx) => {
    await tx.studentCard.updateMany({
      where: { schoolId, studentId, status: "ACTIVE" },
      data: { status: "REVOKED", revokedAt: new Date() },
    })
    const row = await tx.studentCard.create({
      data: {
        schoolId,
        studentId,
        token,
        cardNumber,
        status: "ACTIVE",
        createdByUserId: actor.id,
      },
      select: { id: true },
    })
    const name = [student.firstName, student.lastName].filter(Boolean).join(" ")
    await recordAudit(tx, {
      schoolId,
      actorId: auditActor.id,
      actorName: auditActor.name,
      actorRole: auditActor.role,
      actorEmail: auditActor.email,
      action: "UPDATE",
      entityType: "STUDENT_CARD",
      entityId: row.id,
      summary: `Reissued student ID card for ${name} (${student.admissionNumber})`,
      metadata: { cardNumber, studentId },
    })
  })

  return getStudentCardItem(studentId, schoolId)
}

export async function revokeStudentCard(
  studentId: string,
  schoolId: string,
  actor: AuthUser,
): Promise<StudentCardItem> {
  const prisma = await requirePrisma()
  const student = await prisma.student.findFirst({
    where: { id: studentId, schoolId },
    select: { id: true, firstName: true, lastName: true, admissionNumber: true },
  })
  if (!student) throw notFoundError("Student not found")

  const active = await prisma.studentCard.findFirst({
    where: { schoolId, studentId, status: "ACTIVE" },
    select: { id: true, cardNumber: true },
  })
  if (!active) return getStudentCardItem(studentId, schoolId)

  const auditActor = await resolveAuditActor(prisma, schoolId, actor)
  await prisma.$transaction(async (tx) => {
    await tx.studentCard.update({
      where: { id: active.id },
      data: { status: "REVOKED", revokedAt: new Date() },
    })
    const name = [student.firstName, student.lastName].filter(Boolean).join(" ")
    await recordAudit(tx, {
      schoolId,
      actorId: auditActor.id,
      actorName: auditActor.name,
      actorRole: auditActor.role,
      actorEmail: auditActor.email,
      action: "UPDATE",
      entityType: "STUDENT_CARD",
      entityId: active.id,
      summary: `Revoked student ID card for ${name} (${student.admissionNumber})`,
      metadata: { cardNumber: active.cardNumber, studentId },
    })
  })

  return getStudentCardItem(studentId, schoolId)
}

/**
 * Issues a card for each selected student that does not already have an active
 * one. Existing active cards are returned unchanged (idempotent), so the print
 * page can call this before printing a whole selection.
 */
export async function batchIssueStudentCards(
  input: BatchIssueStudentCardsInput,
  schoolId: string,
  actor: AuthUser,
): Promise<BatchIssueStudentCardsResult> {
  const uniqueIds = [...new Set(input.studentIds)]
  const items: StudentCardItem[] = []
  for (const studentId of uniqueIds) {
    items.push(await issueStudentCard(studentId, schoolId, actor))
  }
  return { items }
}
