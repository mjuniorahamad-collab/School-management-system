import type { RequestHandler } from "express"
import { parseWithZod } from "../../lib/validation.js"
import { ok } from "../../lib/response.js"
import type { AuthUser } from "../../types/auth.js"
import {
  batchIssueStudentCardsSchema,
  listStudentCardsQuerySchema,
} from "./student-card.schema.js"
import * as studentCardService from "./student-card.service.js"

function requireAuth(req: { auth?: AuthUser }): AuthUser {
  if (!req.auth) throw new Error("Expected authenticated request")
  return req.auth
}

function routeParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? ""
  return value ?? ""
}

export const listStudentCardsHandler: RequestHandler = async (req, res) => {
  const query = parseWithZod(listStudentCardsQuerySchema, req.query, "Invalid student card query")
  const auth = requireAuth(req)
  res.json(ok(await studentCardService.listStudentCards(query, auth.school.id, auth)))
}

export const issueStudentCardHandler: RequestHandler = async (req, res) => {
  const auth = requireAuth(req)
  const item = await studentCardService.issueStudentCard(
    routeParam(req.params.studentId),
    auth.school.id,
    auth,
  )
  res.status(201).json(ok(item))
}

export const reissueStudentCardHandler: RequestHandler = async (req, res) => {
  const auth = requireAuth(req)
  const item = await studentCardService.reissueStudentCard(
    routeParam(req.params.studentId),
    auth.school.id,
    auth,
  )
  res.json(ok(item))
}

export const revokeStudentCardHandler: RequestHandler = async (req, res) => {
  const auth = requireAuth(req)
  const item = await studentCardService.revokeStudentCard(
    routeParam(req.params.studentId),
    auth.school.id,
    auth,
  )
  res.json(ok(item))
}

export const batchIssueStudentCardsHandler: RequestHandler = async (req, res) => {
  const input = parseWithZod(batchIssueStudentCardsSchema, req.body, "Invalid student card selection")
  const auth = requireAuth(req)
  const result = await studentCardService.batchIssueStudentCards(input, auth.school.id, auth)
  res.json(ok(result))
}
