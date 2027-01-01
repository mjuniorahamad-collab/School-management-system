// HTTP-boundary schemas for the Report Card module (M3).
//
// Request shapes only: the academic rules live in the pure engine
// (report-card.schema.ts / report-card.aggregation.ts). Ids are validated as
// UUIDs and pagination follows the repo-wide `page`/`pageSize` convention.

import { z } from "zod"

const uuid = z.string().uuid()

/**
 * Generation is always scoped to a student's session placement. `sectionId` is
 * optional: absent/null means the enrollment's section is used.
 *
 * `reissueReason` is required only when generation supersedes an already
 * published version (PENDING_ARCHIVE/ISSUED); the service enforces that, so it
 * stays optional at the HTTP boundary (docs/report-card.md §8).
 */
export const generateReportCardSchema = z
  .object({
    studentId: uuid,
    academicSessionId: uuid,
    classId: uuid,
    sectionId: uuid.nullish().transform((value) => value ?? null),
    reissueReason: z.string().trim().min(1).max(500).optional(),
  })
  .strict()

/** Voiding requires an explicit reason stored on the card and in the audit trail. */
export const voidReportCardSchema = z
  .object({
    reason: z.string().trim().min(3, "A reason of at least 3 characters is required").max(500),
  })
  .strict()

export const listReportCardsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  studentId: uuid.optional(),
  academicSessionId: uuid.optional(),
  classId: uuid.optional(),
  sectionId: uuid.optional(),
  status: z.enum(["DRAFT", "PENDING_ARCHIVE", "ISSUED", "SUPERSEDED", "VOID"]).optional(),
})

export const reportCardAttendanceValidityQuerySchema = z.object({
  studentId: uuid,
  academicSessionId: uuid,
})

export const reportCardAttendanceReadinessQuerySchema = z.object({
  academicSessionId: uuid.optional(),
})

export type GenerateReportCardInput = z.infer<typeof generateReportCardSchema>
export type VoidReportCardInput = z.infer<typeof voidReportCardSchema>
export type ListReportCardsInput = z.infer<typeof listReportCardsSchema>
export type ReportCardAttendanceValidityQuery = z.infer<
  typeof reportCardAttendanceValidityQuerySchema
>
export type ReportCardAttendanceReadinessQuery = z.infer<
  typeof reportCardAttendanceReadinessQuerySchema
>
