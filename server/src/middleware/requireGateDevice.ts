import type { RequestHandler } from "express"
import { getPrisma } from "../lib/database.js"
import { forbiddenError, unauthorizedError } from "../lib/ApiError.js"
import { hashGateDeviceKey, isGateDeviceKeyFormat } from "../modules/gate/gate.rules.js"
import type { GateDeviceContext } from "../modules/gate/gate.types.js"

export interface GateDeviceRequest {
  gateDevice?: GateDeviceContext
}

/**
 * Authenticates a kiosk request from the `X-Gate-Device-Key` header. Only the
 * SHA-256 hash is stored, so the plain key never lives in the database. A
 * disabled device or a suspended school is rejected here.
 */
export const requireGateDevice: RequestHandler = async (req, _res, next) => {
  try {
    const header = req.headers["x-gate-device-key"]
    const key = typeof header === "string" ? header.trim() : ""
    if (!key || !isGateDeviceKeyFormat(key)) {
      next(unauthorizedError("A valid gate device key is required"))
      return
    }

    const prisma = await getPrisma()
    if (!prisma) {
      next(new Error("Database is not configured"))
      return
    }

    const device = await prisma.gateDevice.findUnique({
      where: { keyHash: hashGateDeviceKey(key) },
      select: {
        id: true,
        name: true,
        status: true,
        schoolId: true,
        school: { select: { name: true, status: true } },
      },
    })

    if (!device || device.status !== "ACTIVE") {
      next(unauthorizedError("This gate device key is invalid or disabled"))
      return
    }
    if (device.school.status !== "ACTIVE") {
      next(forbiddenError("This school has been suspended"))
      return
    }

    ;(req as typeof req & GateDeviceRequest).gateDevice = {
      deviceId: device.id,
      deviceName: device.name,
      schoolId: device.schoolId,
      schoolName: device.school.name,
    }
    next()
  } catch (error) {
    next(error)
  }
}
