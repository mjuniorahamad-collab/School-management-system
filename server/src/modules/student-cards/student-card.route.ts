import { Router } from "express"
import { requireAuth } from "../../middleware/requireAuth.js"
import { requirePermission } from "../../middleware/requirePermission.js"
import {
  batchIssueStudentCardsHandler,
  issueStudentCardHandler,
  listStudentCardsHandler,
  reissueStudentCardHandler,
  revokeStudentCardHandler,
} from "./student-card.controller.js"

// Student ID cards. The token is a gate credential, so listing/previewing cards
// is limited to roles that may issue them (`students:update`) instead of the
// broader `students:view` that teachers also hold. Printing is reading, so no
// separate print permission is added.
export const studentCardsRouter: Router = Router()

studentCardsRouter.use(requireAuth)

studentCardsRouter.get("/", requirePermission("students:update"), listStudentCardsHandler)
studentCardsRouter.post(
  "/batch-issue",
  requirePermission("students:update"),
  batchIssueStudentCardsHandler,
)
studentCardsRouter.post(
  "/:studentId/issue",
  requirePermission("students:update"),
  issueStudentCardHandler,
)
studentCardsRouter.post(
  "/:studentId/reissue",
  requirePermission("students:update"),
  reissueStudentCardHandler,
)
studentCardsRouter.post(
  "/:studentId/revoke",
  requirePermission("students:update"),
  revokeStudentCardHandler,
)
