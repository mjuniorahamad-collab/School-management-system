import { Router } from "express"
import { requireAuth } from "../../middleware/requireAuth.js"
import { requireGateDevice } from "../../middleware/requireGateDevice.js"
import { requirePermission } from "../../middleware/requirePermission.js"
import {
  deleteGateDailyTimingHandler,
  disableGateDeviceHandler,
  getEffectiveGateTimingHandler,
  getGateKioskStatusHandler,
  getGateSettingsHandler,
  getGateTimingsHandler,
  listGateScansHandler,
  recordGateScanHandler,
  registerGateDeviceHandler,
  rotateGateDeviceKeyHandler,
  saveGateDailyTimingHandler,
  saveGateWeeklyTimingsHandler,
  updateGateSettingsHandler,
} from "./gate.controller.js"

// QR gate attendance: school-level QR opt-in, one active gate device per
// school, weekly default timing, per-date overrides and kiosk scans.
export const gateRouter: Router = Router()

// Kiosk routes authenticate with the device key header instead of a user
// session. They are registered before the user-session middleware below.
gateRouter.get("/kiosk/status", requireGateDevice, getGateKioskStatusHandler)
gateRouter.post("/scan", requireGateDevice, recordGateScanHandler)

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

gateRouter.get("/scans", requirePermission("gate:view"), listGateScansHandler)
