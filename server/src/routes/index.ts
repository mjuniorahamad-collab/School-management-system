import { Router } from "express"
import { authRouter } from "./auth.route.js"
import { healthRouter } from "./health.route.js"
import { studentsRouter } from "../modules/students/student.route.js"
import { academicSessionsRouter } from "../modules/academic-sessions/academic-session.route.js"
import { classesRouter } from "../modules/classes/class.route.js"
import { sectionsRouter } from "../modules/sections/section.route.js"
import { subjectsRouter } from "../modules/subjects/subject.route.js"
import { teachersRouter } from "../modules/teachers/teacher.route.js"
import { teacherSelfRouter } from "../modules/teachers/teacher-self.route.js"
import { staffRouter } from "../modules/staff/staff.route.js"
import { usersRouter } from "../modules/users/user.route.js"
import { rolesRouter } from "../modules/roles/role.route.js"
import { feeHeadsRouter } from "../modules/fee-heads/fee-head.route.js"
import { examTypesRouter } from "../modules/exam-types/exam-type.route.js"
import { gradingBandsRouter } from "../modules/grading-bands/grading-band.route.js"
import { periodSlotsRouter } from "../modules/period-slots/period-slot.route.js"
import { settingsRouter } from "../modules/settings/setting.route.js"
import { brandingRouter } from "../modules/settings/branding.route.js"
import { noticesRouter } from "../modules/notices/notice.route.js"
import { eventsRouter } from "../modules/events/event.route.js"
import { admissionsRouter } from "../modules/admissions/admission.route.js"
import { timetableRouter } from "../modules/timetable/timetable.route.js"
import { attendanceRouter } from "../modules/attendance/attendance.route.js"
import { academicCalendarRouter } from "../modules/academic-calendar/academic-calendar.route.js"
import { enrollmentHistoryRouter } from "../modules/enrollment-history/enrollment-history.route.js"
import { homeworkRouter } from "../modules/homework/homework.route.js"
import { assignmentRouter } from "../modules/assignments/assignment.route.js"
import { examRouter } from "../modules/exams/exam.route.js"
import { resultRouter } from "../modules/results/result.route.js"
import { feeStructuresRouter } from "../modules/fee-structures/fee-structure.route.js"
import { feeInvoicesRouter } from "../modules/fee-invoices/fee-invoice.route.js"
import { feeAdjustmentsRouter } from "../modules/fee-adjustments/fee-adjustment.route.js"
import { paymentsRouter } from "../modules/payments/payment.route.js"
import { receiptsRouter } from "../modules/receipts/receipt.route.js"
import { dashboardRouter } from "../modules/dashboard/dashboard.route.js"
import { auditLogsRouter } from "../modules/audit-logs/audit-log.route.js"
import { messagesRouter } from "../modules/messages/message.route.js"
import { notificationsRouter } from "../modules/notifications/notification.route.js"
import { libraryRouter } from "../modules/library/library.route.js"
import { transportRouter } from "../modules/transport/transport.route.js"
import { reportsRouter } from "../modules/reports/report.route.js"
import { portalLinksRouter, portalMeRouter } from "../modules/portal/portal.route.js"
import { portalAccountRouter, portalActivationRouter } from "../modules/portal/portal-provisioning.route.js"
import { reportCardsRouter } from "../modules/report-cards/report-card.route.js"
import { reportCardSchemesRouter } from "../modules/report-card-schemes/report-card-scheme.route.js"
import { studentCardsRouter } from "../modules/student-cards/student-card.route.js"
import { gateRouter } from "../modules/gate/gate.route.js"

// Feature modules register their routers here (e.g. apiRouter.use(studentsRouter)).
export const apiRouter: Router = Router()

apiRouter.use(healthRouter)
apiRouter.use("/auth", authRouter)
apiRouter.use("/students", studentsRouter)
apiRouter.use("/academic-sessions", academicSessionsRouter)
apiRouter.use("/classes", classesRouter)
apiRouter.use("/sections", sectionsRouter)
apiRouter.use("/subjects", subjectsRouter)
apiRouter.use("/teachers", teachersRouter)
apiRouter.use("/teacher", teacherSelfRouter)
apiRouter.use("/staff", staffRouter)
apiRouter.use("/users", usersRouter)
apiRouter.use("/roles", rolesRouter)
apiRouter.use("/fee-heads", feeHeadsRouter)
apiRouter.use("/exam-types", examTypesRouter)
apiRouter.use("/grading-bands", gradingBandsRouter)
apiRouter.use("/period-slots", periodSlotsRouter)
apiRouter.use("/settings", settingsRouter)
apiRouter.use("/branding", brandingRouter)
apiRouter.use("/notices", noticesRouter)
apiRouter.use("/events", eventsRouter)
apiRouter.use("/admissions", admissionsRouter)
apiRouter.use("/timetable", timetableRouter)
apiRouter.use("/attendance", attendanceRouter)
apiRouter.use("/academic-calendar", academicCalendarRouter)
apiRouter.use("/enrollment-history", enrollmentHistoryRouter)
apiRouter.use("/homework", homeworkRouter)
apiRouter.use("/assignments", assignmentRouter)
apiRouter.use("/exams", examRouter)
apiRouter.use("/results", resultRouter)
apiRouter.use("/fees/structures", feeStructuresRouter)
apiRouter.use("/fees/invoices", feeInvoicesRouter)
apiRouter.use("/fees/adjustments", feeAdjustmentsRouter)
apiRouter.use("/payments", paymentsRouter)
apiRouter.use("/receipts", receiptsRouter)
apiRouter.use("/dashboard", dashboardRouter)
apiRouter.use("/audit-logs", auditLogsRouter)
apiRouter.use("/messages", messagesRouter)
apiRouter.use("/notifications", notificationsRouter)
apiRouter.use("/library", libraryRouter)
apiRouter.use("/transport", transportRouter)
apiRouter.use("/reports", reportsRouter)
apiRouter.use("/me", portalMeRouter)
apiRouter.use("/portal/links", portalLinksRouter)
apiRouter.use("/portal/accounts", portalAccountRouter)
apiRouter.use("/portal/activate", portalActivationRouter)
apiRouter.use("/report-cards", reportCardsRouter)
apiRouter.use("/report-card-schemes", reportCardSchemesRouter)
apiRouter.use("/student-cards", studentCardsRouter)
apiRouter.use("/gate", gateRouter)
