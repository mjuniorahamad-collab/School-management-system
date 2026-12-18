import type { RequestHandler } from "express"
import { parseWithZod } from "../../lib/validation.js"
import { ok } from "../../lib/response.js"
import type { AuthUser } from "../../types/auth.js"
import {
  gateEffectiveQuerySchema,
  registerGateDeviceSchema,
  saveGateDailyTimingSchema,
  saveGateWeeklyTimingsSchema,
  updateGateSettingsSchema,
} from "./gate.schema.js"
import * as gateService from "./gate.service.js"

function requireAuth(req: { auth?: AuthUser }): AuthUser {
  if (!req.auth) throw new Error("Expected authenticated request")
  return req.auth
}

function routeParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? ""
  return value ?? ""
}

export const getGateSettingsHandler: RequestHandler = async (req, res) => {
  const { school } = requireAuth(req)
  res.json(ok(await gateService.getGateSettings(school.id)))
}

export const updateGateSettingsHandler: RequestHandler = async (req, res) => {
  const input = parseWithZod(updateGateSettingsSchema, req.body, "Invalid gate settings")
  const auth = requireAuth(req)
  res.json(ok(await gateService.updateGateSettings(input, auth.school.id, auth)))
}

export const registerGateDeviceHandler: RequestHandler = async (req, res) => {
  const input = parseWithZod(registerGateDeviceSchema, req.body, "Invalid gate device")
  const auth = requireAuth(req)
  res.status(201).json(ok(await gateService.registerGateDevice(input, auth.school.id, auth)))
}

export const disableGateDeviceHandler: RequestHandler = async (req, res) => {
  const auth = requireAuth(req)
  const device = await gateService.disableGateDevice(
    routeParam(req.params.id),
    auth.school.id,
    auth,
  )
  res.json(ok(device))
}

export const rotateGateDeviceKeyHandler: RequestHandler = async (req, res) => {
  const auth = requireAuth(req)
  const result = await gateService.rotateGateDeviceKey(
    routeParam(req.params.id),
    auth.school.id,
    auth,
  )
  res.json(ok(result))
}

export const getGateTimingsHandler: RequestHandler = async (req, res) => {
  const { school } = requireAuth(req)
  res.json(ok(await gateService.getGateTimings(school.id)))
}

export const getEffectiveGateTimingHandler: RequestHandler = async (req, res) => {
  const query = parseWithZod(gateEffectiveQuerySchema, req.query, "Invalid gate timing query")
  const { school } = requireAuth(req)
  res.json(ok(await gateService.getEffectiveGateTiming(query.date, school.id)))
}

export const saveGateWeeklyTimingsHandler: RequestHandler = async (req, res) => {
  const input = parseWithZod(saveGateWeeklyTimingsSchema, req.body, "Invalid weekly gate timing")
  const auth = requireAuth(req)
  res.json(ok(await gateService.saveGateWeeklyTimings(input, auth.school.id, auth)))
}

export const saveGateDailyTimingHandler: RequestHandler = async (req, res) => {
  const input = parseWithZod(saveGateDailyTimingSchema, req.body, "Invalid daily gate timing")
  const auth = requireAuth(req)
  const timing = await gateService.saveGateDailyTiming(
    routeParam(req.params.date),
    input,
    auth.school.id,
    auth,
  )
  res.json(ok(timing))
}

export const deleteGateDailyTimingHandler: RequestHandler = async (req, res) => {
  const auth = requireAuth(req)
  const timing = await gateService.deleteGateDailyTiming(
    routeParam(req.params.date),
    auth.school.id,
    auth,
  )
  res.json(ok(timing))
}
