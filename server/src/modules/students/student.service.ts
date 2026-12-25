import { Prisma } from "@prisma/client"
import type { Guardian } from "@prisma/client"
import { badRequestError, forbiddenError, notFoundError } from "../../lib/ApiError.js"
import { getPrisma } from "../../lib/database.js"
import { lockSessionForUpdate } from "../../lib/db-locks.js"
import { rowsToCsv } from "../../lib/csv.js"
import type { AuthUser } from "../../types/auth.js"
import { recordAudit, resolveAuditActor } from "../audit-logs/audit-log.service.js"
import {
  createInitialPeriod,
  recordPlacementChange,
} from "../enrollment-history/enrollment-history.service.js"
import { buildAdmissionNumber } from "./admission-number.js"
import { normalizeGuardianPrimaries, resolveActiveSession, resolveClassAndSection } from "./student-rules.js"
import {
  resolveStudentReadScope,
  resolveStudentReadSessionId,
  scopedStudentEnrollmentWhere,
  type StudentReadScope,
} from "./student.scope.js"
import type { CreateStudentInput, GuardianInput, ListStudentsQuery, UpdateStudentInput } from "./student.schema.js"
import type {
  Pagination,
  StudentDetail,
  StudentFiltersMeta,
  StudentListItem,
  StudentListResult,
} from "./student.types.js"
import {
  LIST_INCLUDE,
  buildStudentDetailInclude,
  mapStudentDetail,
  mapStudentListItem,
  type StudentDetailRow,
  type StudentListItemRow,
} from "./student.mapper.js"

type PrismaClient = NonNullable<Awaited<ReturnType<typeof getPrisma>>>
type Tx = Prisma.TransactionClient

const EXPORT_LIMIT = 10_000

// Remote/pooled databases add ~300ms per query. Admission and placement writes
// run many sequential statements inside one interactive transaction, so the
// Prisma default 5s timeout is too tight. Keep maxWait bounded for the pool.
const WRITE_TRANSACTION_OPTIONS = { maxWait: 20_000, timeout: 60_000 }

async function requirePrisma(): Promise<PrismaClient> {
  const prisma = await getPrisma()
  if (!prisma) throw new Error("Database is not configured")
  return prisma
}

function toUtcDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`)
}

function startOfTodayUtc(): Date {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
}

/** Reuses an existing school-scoped guardian by name+contact, else creates it. */
async function resolveGuardian(tx: Tx | PrismaClient, schoolId: string, input: GuardianInput) {
  const where: Prisma.GuardianWhereInput = { schoolId, name: input.name }
  if (input.phone) where.phone = input.phone
  else if (input.email) where.email = input.email

  const existing = await tx.guardian.findFirst({ where })
  if (existing) return existing

  return tx.guardian.create({
    data: {
      schoolId,
      name: input.name,
      email: input.email ?? null,
      phone: input.phone ?? null,
      address: input.address ?? null,
    },
  })
}

async function assertStudentExists(prisma: PrismaClient, id: string, schoolId: string): Promise<void> {
  const student = await prisma.student.findFirst({ where: { id, schoolId }, select: { id: true } })
  if (!student) throw notFoundError("Student not found")
}

export async function getStudentById(
  id: string,
  schoolId: string,
  actor: AuthUser,
): Promise<StudentDetail> {
  const prisma = await requirePrisma()
  const scope = await resolveStudentReadScope(prisma, actor)
  const sessionId = scope ? await resolveStudentReadSessionId(prisma, schoolId) : null
  const student = await prisma.student.findFirst({
    where: { id, schoolId },
    include: buildStudentDetailInclude(scope, sessionId),
  })
  if (!student) throw notFoundError("Student not found")
  if (scope && student.enrollments.length === 0) {
    throw forbiddenError("You can only view students in your assigned classes")
  }
  return mapStudentDetail(student as unknown as StudentDetailRow)
}

export async function createStudent(
  input: CreateStudentInput,
  schoolId: string,
  actor: AuthUser,
): Promise<StudentDetail> {
  const prisma = await requirePrisma()
  const status = input.status ?? "ACTIVE"
  const dateOfBirth = toUtcDate(input.dateOfBirth)
  const admissionDate = input.admissionDate ? toUtcDate(input.admissionDate) : startOfTodayUtc()
  const guardians = normalizeGuardianPrimaries(input.guardians)

  const [session, resolvedPlacement, auditActor] = await Promise.all([
    resolveActiveSession(prisma, schoolId, input.academicSessionId),
    resolveClassAndSection(prisma, schoolId, input.classId, input.sectionId),
    resolveAuditActor(prisma, schoolId, actor),
  ])
  const { classId, sectionId } = resolvedPlacement

  try {
    const created = await prisma.$transaction(async (tx) => {
      // Lock the session before any roster-affecting write so a concurrent
      // verify/calendar/placement writer serializes after this admission.
      await lockSessionForUpdate(tx, { schoolId, academicSessionId: session.id })
      const school = await tx.school.update({
        where: { id: schoolId },
        data: { admissionCounter: { increment: 1 } },
      })
      const admissionNumber = buildAdmissionNumber(
        admissionDate.getUTCFullYear(),
        school.admissionCounter,
      )

      const student = await tx.student.create({
        data: {
          schoolId,
          admissionNumber,
          firstName: input.firstName,
          middleName: input.middleName ?? null,
          lastName: input.lastName ?? null,
          dateOfBirth,
          gender: input.gender,
          photoUrl: input.photoUrl ?? null,
          status,
          email: input.email ?? null,
          phone: input.phone ?? null,
          addressLine1: input.addressLine1 ?? null,
          addressLine2: input.addressLine2 ?? null,
          city: input.city ?? null,
          state: input.state ?? null,
          postalCode: input.postalCode ?? null,
          admissionDate,
          emergencyContactName: input.emergencyContactName ?? null,
          emergencyContactPhone: input.emergencyContactPhone ?? null,
          createdBy: actor.id,
          updatedBy: actor.id,
        },
      })

      const enrollment = await tx.studentEnrollment.create({
        data: {
          studentId: student.id,
          academicSessionId: session.id,
          classId,
          ...(sectionId ? { sectionId } : {}),
        },
      })

      // First placement period, effective from the admission date (docs §7).
      await createInitialPeriod(tx, {
        schoolId,
        studentId: student.id,
        academicSessionId: session.id,
        enrollmentId: enrollment.id,
        classId,
        sectionId,
        effectiveFrom: admissionDate,
        source: "AUTHORED",
        actorId: actor.id,
        auditActor,
      })

      const guardianRows: Guardian[] = []
      for (const guardian of guardians) {
        guardianRows.push(await resolveGuardian(tx, schoolId, guardian))
      }
      await tx.studentGuardian.createMany({
        data: guardians.map((guardian, index) => ({
          studentId: student.id,
          guardianId: guardianRows[index].id,
          relationshipType: guardian.relationshipType,
          isPrimary: guardian.isPrimary,
          isEmergencyContact: guardian.isEmergencyContact,
        })),
      })

      await recordAudit(tx, {
        schoolId,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRole: auditActor.role,
        actorEmail: auditActor.email,
        action: "CREATE",
        entityType: "STUDENT",
        entityId: student.id,
        summary: `Admitted student ${student.firstName} ${student.lastName ?? ""} (${admissionNumber})`,
        metadata: {
          admissionNumber,
          status,
          academicSessionId: session.id,
          classId,
          sectionId: sectionId ?? null,
          guardianCount: guardians.length,
        },
      })

      return student
    }, WRITE_TRANSACTION_OPTIONS)

    return getStudentById(created.id, schoolId, actor)
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw badRequestError("A student with this admission number already exists")
    }
    throw error
  }
}

export async function updateStudent(
  id: string,
  input: UpdateStudentInput,
  schoolId: string,
  actor: AuthUser,
): Promise<StudentDetail> {
  const prisma = await requirePrisma()
  await assertStudentExists(prisma, id, schoolId)

  const { classId, sectionId } = input
  const wantsPlacementChange = classId !== undefined || sectionId !== undefined
  if (wantsPlacementChange && classId === undefined) {
    throw badRequestError("Changing placement requires a class")
  }

  const auditActor = await resolveAuditActor(prisma, schoolId, actor)

  await prisma.$transaction(async (tx) => {
    if (wantsPlacementChange) {
      const session = await resolveActiveSession(prisma, schoolId)
      const resolved = await resolveClassAndSection(prisma, schoolId, classId!, sectionId)
      await lockSessionForUpdate(tx, { schoolId, academicSessionId: session.id })
      const enrollment = await tx.studentEnrollment.upsert({
        where: { studentId_academicSessionId: { studentId: id, academicSessionId: session.id } },
        update: { classId: resolved.classId, sectionId: resolved.sectionId },
        create: {
          studentId: id,
          academicSessionId: session.id,
          classId: resolved.classId,
          ...(resolved.sectionId ? { sectionId: resolved.sectionId } : {}),
        },
      })

      // Placement change is a close/open of the authoritative period history
      // (docs §7), never an in-place overwrite of the current period.
      const studentRow = await tx.student.findUnique({
        where: { id },
        select: { admissionDate: true },
      })
      await recordPlacementChange(
        tx,
        {
          schoolId,
          studentId: id,
          academicSessionId: session.id,
          enrollmentId: enrollment.id,
          classId: resolved.classId,
          sectionId: resolved.sectionId,
          changeDate: startOfTodayUtc(),
          fallbackEffectiveFrom: studentRow?.admissionDate ?? startOfTodayUtc(),
          source: "AUTHORED",
        },
        auditActor,
      )
    }

    const data: Prisma.StudentUncheckedUpdateInput = { updatedBy: actor.id }
    const scalarFields = [
      "firstName",
      "middleName",
      "lastName",
      "dateOfBirth",
      "gender",
      "status",
      "photoUrl",
      "email",
      "phone",
      "addressLine1",
      "addressLine2",
      "city",
      "state",
      "postalCode",
      "admissionDate",
      "emergencyContactName",
      "emergencyContactPhone",
    ] as const satisfies readonly (keyof UpdateStudentInput)[]
    // Columns that are nullable in the Student model and may be explicitly cleared.
    const nullableFields = new Set<string>([
      "middleName",
      "lastName",
      "photoUrl",
      "email",
      "phone",
      "addressLine1",
      "addressLine2",
      "city",
      "state",
      "postalCode",
      "emergencyContactName",
      "emergencyContactPhone",
    ])
    for (const field of scalarFields) {
      if (field in input && input[field] !== undefined) {
        const value = input[field]
        if (value === null && nullableFields.has(field)) {
          data[field] = null as never
        } else if (field === "dateOfBirth" || field === "admissionDate") {
          data[field] = toUtcDate(value as string)
        } else {
          data[field] = value as never
        }
      }
    }

    await tx.student.update({ where: { id }, data })

    if (input.guardians) {
      const guardians = normalizeGuardianPrimaries(input.guardians)
      const guardianRows: Guardian[] = []
      for (const guardian of guardians) {
        guardianRows.push(await resolveGuardian(tx, schoolId, guardian))
      }
      await tx.studentGuardian.deleteMany({ where: { studentId: id } })
      await tx.studentGuardian.createMany({
        data: guardians.map((guardian, index) => ({
          studentId: id,
          guardianId: guardianRows[index].id,
          relationshipType: guardian.relationshipType,
          isPrimary: guardian.isPrimary,
          isEmergencyContact: guardian.isEmergencyContact,
        })),
      })
    }

    const diffFields: { field: string; before?: unknown; after?: unknown }[] = []
    if (input.status) {
      diffFields.push({ field: "status", before: undefined, after: input.status })
    }
    if (wantsPlacementChange) {
      diffFields.push({
        field: "placement",
        after: { classId: classId!, sectionId: sectionId ?? null },
      })
    }
    if (input.guardians) {
      diffFields.push({ field: "guardians", after: { count: input.guardians.length } })
    }
    await recordAudit(tx, {
      schoolId,
      actorId: auditActor.id,
      actorName: auditActor.name,
      actorRole: auditActor.role,
      actorEmail: auditActor.email,
      action: input.status ? "STATUS_CHANGE" : "UPDATE",
      entityType: "STUDENT",
      entityId: id,
      summary: input.status
        ? `Changed student status to ${input.status}`
        : `Updated student record`,
      diff: diffFields.length > 0 ? { fields: diffFields } : null,
    })
  }, WRITE_TRANSACTION_OPTIONS)

  return getStudentById(id, schoolId, actor)
}

export async function listStudents(
  query: ListStudentsQuery,
  schoolId: string,
  actor: AuthUser,
): Promise<StudentListResult> {
  const prisma = await requirePrisma()
  const scope = await resolveStudentReadScope(prisma, actor)
  const resolvedSessionId = await resolveListSession(prisma, schoolId, query.sessionId)
  const where = buildListWhere(schoolId, query, resolvedSessionId, scope)
  const orderBy = buildListOrder(query)

  const page = query.page
  const pageSize = query.pageSize
  const [total, rows] = await prisma.$transaction([
    prisma.student.count({ where }),
    prisma.student.findMany({
      where,
      include: LIST_INCLUDE(resolvedSessionId),
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ])

  const items = rows.map((row) => mapStudentListItem(row as StudentListItemRow))
  const pagination: Pagination = {
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
  }
  return { items, pagination }
}

/** Resolves the session the list defaults to (the school's ACTIVE session). */
async function resolveListSession(
  prisma: PrismaClient,
  schoolId: string,
  sessionId?: string,
): Promise<string | null> {
  if (sessionId) {
    const session = await prisma.academicSession.findFirst({ where: { id: sessionId, schoolId } })
    if (!session) throw badRequestError("Academic session is not valid for this school")
    return session.id
  }
  const active = await prisma.academicSession.findFirst({
    where: { schoolId, status: "ACTIVE" },
    select: { id: true },
  })
  return active?.id ?? null
}

function buildListWhere(
  schoolId: string,
  query: ListStudentsQuery,
  resolvedSessionId: string | null,
  scope: StudentReadScope | null,
): Prisma.StudentWhereInput {
  const where: Prisma.StudentWhereInput = { schoolId }
  if (query.status) where.status = query.status

  const search = query.search?.trim()
  if (search) {
    // Each word must match somewhere in the student's name, admission number or
    // guardian name. This lets "Hamza Ali" find a student whose first and last
    // name are stored in separate columns (a single substring match would not).
    const terms = search.split(/\s+/).filter(Boolean)
    where.AND = terms.map((term) => ({
      OR: [
        { firstName: { contains: term, mode: "insensitive" as const } },
        { middleName: { contains: term, mode: "insensitive" as const } },
        { lastName: { contains: term, mode: "insensitive" as const } },
        { admissionNumber: { contains: term, mode: "insensitive" as const } },
        {
          studentGuardians: {
            some: { guardian: { name: { contains: term, mode: "insensitive" as const } } },
          },
        },
      ],
    }))
  }

  const hasAcademicFilter =
    resolvedSessionId !== null || query.classId !== undefined || query.sectionId !== undefined
  if (scope) {
    where.enrollments = {
      some: scopedStudentEnrollmentWhere(scope, {
        sessionId: resolvedSessionId,
        classId: query.classId,
        sectionId: query.sectionId,
      }),
    }
  } else if (hasAcademicFilter) {
    where.enrollments = {
      some: {
        ...(resolvedSessionId ? { academicSessionId: resolvedSessionId } : {}),
        ...(query.classId ? { classId: query.classId } : {}),
        ...(query.sectionId ? { sectionId: query.sectionId } : {}),
      },
    }
  }

  return where
}

function buildListOrder(query: ListStudentsQuery): Prisma.StudentOrderByWithRelationInput[] {
  const dir = query.sortDir
  switch (query.sortBy) {
    case "admissionNumber":
      return [{ admissionNumber: dir }]
    case "admissionDate":
      return [{ admissionDate: dir }]
    default:
      return [{ lastName: dir }, { firstName: dir }]
  }
}

export async function getStudentsMeta(
  schoolId: string,
  actor: AuthUser,
): Promise<StudentFiltersMeta> {
  const prisma = await requirePrisma()
  const scope = await resolveStudentReadScope(prisma, actor)
  const [academicSessions, classes] = await Promise.all([
    prisma.academicSession.findMany({
      where: { schoolId },
      orderBy: { startDate: "desc" },
      select: { id: true, name: true, code: true, status: true },
    }),
    prisma.class.findMany({
      where: scope
        ? { schoolId, id: { in: [...new Set(scope.classes.map((item) => item.classId))] } }
        : { schoolId },
      orderBy: { sortOrder: "asc" },
      include: {
        sections: { orderBy: { name: "asc" }, select: { id: true, name: true } },
      },
    }),
  ])

  return {
    academicSessions,
    classes: classes.map((cls) => {
      if (!scope) return { id: cls.id, name: cls.name, sections: cls.sections }
      const assignments = scope.classes.filter((item) => item.classId === cls.id)
      const wholeClass = assignments.some((item) => item.sectionId === null)
      const allowedSectionIds = new Set(
        assignments.map((item) => item.sectionId).filter((id): id is string => id !== null),
      )
      return {
        id: cls.id,
        name: cls.name,
        sections: wholeClass
          ? cls.sections
          : cls.sections.filter((section) => allowedSectionIds.has(section.id)),
      }
    }),
  }
}

export async function exportStudentsCsv(query: ListStudentsQuery, schoolId: string): Promise<string> {
  const prisma = await requirePrisma()
  const resolvedSessionId = await resolveListSession(prisma, schoolId, query.sessionId)
  const where = buildListWhere(schoolId, query, resolvedSessionId, null)

  const rows = await prisma.student.findMany({
    where,
    include: LIST_INCLUDE(resolvedSessionId),
    orderBy: buildListOrder(query),
    take: EXPORT_LIMIT,
  })
  const items = rows.map((row) => mapStudentListItem(row as StudentListItemRow))
  return studentListToCsv(items)
}

/** Serializes the current student list to a CSV document (BOM-prefixed for Excel). */
export function studentListToCsv(items: StudentListItem[]): string {
  const header = [
    "Admission No.",
    "Name",
    "Class",
    "Section",
    "Gender",
    "Status",
    "Primary Guardian",
    "Email",
    "Phone",
    "City",
    "State",
    "Admission Date",
    "Date of Birth",
  ]
  const rows = items.map((item) => [
    item.admissionNumber,
    item.name,
    item.class?.name ?? "",
    item.section?.name ?? "",
    item.gender,
    item.status,
    item.primaryGuardian?.name ?? "",
    item.email,
    item.phone,
    item.city,
    item.state,
    item.admissionDate,
    item.dateOfBirth,
  ])
  return rowsToCsv(header, rows)
}
