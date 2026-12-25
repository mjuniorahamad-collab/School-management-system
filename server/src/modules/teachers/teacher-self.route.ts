import { Router } from "express"
import { requireAuth } from "../../middleware/requireAuth.js"
import { getSelfTeacherHandler } from "./teacher.controller.js"

// Teacher self-service profile. Mounted at `/teacher`. No `teachers:view`
// permission is required because this route only returns the caller's own
// linked Teacher profile.
export const teacherSelfRouter: Router = Router()

teacherSelfRouter.use(requireAuth)
teacherSelfRouter.get("/me", getSelfTeacherHandler)
