import type { RequestHandler } from "express"
import { z } from "zod"
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  clearAuthCookies,
  getCookie,
  setAuthCookies,
} from "../auth/cookies.js"
import { unauthorizedError } from "../lib/ApiError.js"
import { parseWithZod } from "../lib/validation.js"
import { doLogin, doLogout, doRefresh } from "../services/auth.service.js"
import { doRegisterSchool } from "../services/register-school.service.js"
import { ok } from "../lib/response.js"

const loginSchema = z.object({
  email: z.email("A valid email address is required"),
  password: z.string().min(8, "Password must be at least 8 characters").max(200, "Password is too long"),
})

export const loginHandler: RequestHandler = async (req, res) => {
  const input = parseWithZod(loginSchema, req.body, "Invalid login details")

  // A returning multi-school user sends their last-used tenant so login lands
  // on the same school. It is validated against an ACTIVE membership inside
  // `doLogin`; an unknown/foreign value falls back to the deterministic
  // default rather than leaking or failing (a bad explicit selection on an
  // authenticated request is still rejected with 403).
  const headerValue = req.headers["x-school-id"]
  const requestedSchoolId = typeof headerValue === "string" ? headerValue.trim() : undefined

  const { user, tokens } = await doLogin(input, { schoolId: requestedSchoolId || undefined })
  setAuthCookies(res, tokens.accessToken, tokens.refreshToken)
  res.json(ok({ user }))
}

const registerSchoolSchema = z.object({
  name: z.string().trim().min(1, "Your name is required").max(150, "Name is too long"),
  schoolName: z
    .string()
    .trim()
    .min(2, "School name must be at least 2 characters")
    .max(150, "School name is too long"),
  email: z
    .string()
    .trim()
    .max(254, "Email is too long")
    .pipe(z.email("A valid email address is required")),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(200, "Password is too long"),
})

/**
 * Public self-service sign-up: creates a new empty school and its SCHOOL_ADMIN
 * administrator, then signs that administrator in (same session cookies as login).
 */
export const registerSchoolHandler: RequestHandler = async (req, res) => {
  const input = parseWithZod(registerSchoolSchema, req.body, "Invalid registration details")
  const { user, tokens } = await doRegisterSchool(input)
  setAuthCookies(res, tokens.accessToken, tokens.refreshToken)
  res.status(201).json(ok({ user }))
}

export const refreshHandler: RequestHandler = async (req, res) => {
  const refreshToken = getCookie(req.headers.cookie, REFRESH_COOKIE)
  if (!refreshToken) throw unauthorizedError("Missing refresh token")

  const tokens = await doRefresh(refreshToken)
  setAuthCookies(res, tokens.accessToken, tokens.refreshToken)
  res.json(ok({ refreshed: true }))
}

export const logoutHandler: RequestHandler = async (req, res) => {
  const accessToken = getCookie(req.headers.cookie, ACCESS_COOKIE)
  await doLogout(accessToken)
  clearAuthCookies(res)
  res.json(ok({ success: true }))
}

export const meHandler: RequestHandler = (req, res) => {
  if (!req.auth) throw unauthorizedError("Authentication required")
  res.json(ok({ user: req.auth }))
}