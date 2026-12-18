import { z } from "zod"

const emptyToUndefined = z.literal("").transform(() => undefined)

function optionalParam<TSchema extends z.ZodType>(schema: TSchema) {
  return z.union([emptyToUndefined, schema]).optional()
}

export const listStudentCardsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: optionalParam(z.string().trim().min(1).max(100)),
  sessionId: optionalParam(z.string().min(1).max(64)),
  classId: optionalParam(z.string().min(1).max(64)),
  sectionId: optionalParam(z.string().min(1).max(64)),
})

export const batchIssueStudentCardsSchema = z
  .object({
    studentIds: z.array(z.string().uuid()).min(1, "Select at least one student").max(100),
  })
  .strict()

export type ListStudentCardsQuery = z.infer<typeof listStudentCardsQuerySchema>
export type BatchIssueStudentCardsInput = z.infer<typeof batchIssueStudentCardsSchema>
