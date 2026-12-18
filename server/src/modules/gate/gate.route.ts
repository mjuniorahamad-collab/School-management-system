import { Router } from "express"
import { requireAuth } from "../../middleware/requireAuth.js"
import { requirePermission } from "../../middleware/requirePermission.js"
import {
  deleteGateDailyTimingHandler,
  disableGateDeviceHandler,
  getEffectiveGateTimingHandler,
  getGateSettingsHandler,
  getGateTimingsHandler,
  registerGateDeviceHandler,
  rotateGateDeviceKeyHandler,
  saveGateDailyTimingHandler,
  saveGateWeeklyTimingsHandler,
  updateGateSettingsHandler,
} from "./gate.controller.js"

// QR gate attendance settings: school-level QR opt-in, one active gate device
// per school, weekly default timing and per-date overrides.
export const gateRouter: Router = Router()

gateRouter.use(requireAuth)

gateRouter.get("/settings", requirePermission("gate:view"), getGateSettingsHandler)
gateRouter.patch("/settings", requirePermission("gate:manage"), updateGateSettingsHandler)

gateRouter.post("/devices", requirePermission("gate:manage"), registerGateDeviceHandler)
gateRouter.post("/devices/:id/disable", requirePermission("gate:manage"), disableGateDeviceHandler)
gateRouter.post(
  "/devices/:id/rotate-key",
  requirePermission("gate:manage"),
  rotateGateDeviceKeyHandler,
)

gateRouter.get("/timings", requirePermission("gate:view"), getGateTimingsHandler)
gateRouter.get(
  "/timings/effective",
  requirePermission("gate:view"),
  getEffectiveGateTimingHandler,
)
gateRouter.put(
  "/timings/weekly",
  requirePermission("gate:manage"),
  saveGateWeeklyTimingsHandler,
)
gateRouter.put(
  "/timings/daily/:date",
  requirePermission("gate:manage"),
  saveGateDailyTimingHandler,
)
gateRouter.delete(
  "/timings/daily/:date",
  requirePermission("gate:manage"),
  deleteGateDailyTimingHandler,
)
