import { z } from "zod"
import {
  CONCESSION_SELF_APPROVAL_VALUES,
  MAX_REPORT_CARD_SIGNATORIES,
} from "../../lib/school-settings.js"

const requiredText = (label: string, max: number) =>
  z.string().trim().min(1, `${label} is required`).max(max)

const optionalText = (max: number) => z.string().trim().max(max).optional()

const colorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Use a hex color like #4f46e5")
  .optional()

// An empty logo URL means "no logo" and must be accepted so the school profile
// form can be saved while the logo field is blank (or after clearing a logo).
const urlSchema = z
  .string()
  .trim()
  .transform((value) => (value === "" ? undefined : value))
  .pipe(z.union([z.undefined(), z.string().url("Enter a valid URL")]))
  .optional()

const flag = z.boolean().optional()

export const schoolSettingsSchema = z.object({
  schoolName: requiredText("School name", 200),
  schoolShortName: optionalText(50),
  tagline: optionalText(200),
  contactPhone: optionalText(30),
  contactEmail: z.string().trim().email("Enter a valid email address").max(200).or(z.literal("")).transform((v) => (v === "" ? undefined : v)).optional(),
  addressLine1: optionalText(200),
  addressLine2: optionalText(200),
  city: optionalText(100),
  state: optionalText(100),
  postalCode: optionalText(20),
  country: optionalText(100),
  logoUrl: urlSchema,
  primaryColor: colorSchema,
  academicTermLabel: optionalText(50),
  academicCurrentSession: optionalText(100),
  attendanceWorkdays: optionalText(100),
  attendanceDefaultMarking: z.enum(["daily", "period"]).optional(),
  attendanceLateGraceMinutes: z.number().int().min(0).max(120).optional(),
  timetablePeriodsPerDay: z.number().int().min(1).max(12).optional(),
  timetableStartTime: z.string().trim().max(5).optional(),
  timetableEndTime: z.string().trim().max(5).optional(),
  gradingPassPercent: z.number().int().min(0).max(100).optional(),
  gradingScale: z.enum(["100", "4.0"]).optional(),
  feeCurrency: optionalText(10),
  feeDefaultDueDay: z.number().int().min(1).max(31).optional(),
  feeEnableOnlinePayments: flag,
  // Segregation-of-duties control for fee concessions. Not a permission: it
  // only relaxes the self-approval guard for actors who already hold
  // `concessions:approve`. The value set and default are owned by
  // lib/school-settings.ts so the settings module and the fee-adjustment
  // service can never disagree about them.
  feeConcessionSelfApproval: z.enum(CONCESSION_SELF_APPROVAL_VALUES).optional(),
  // Whether a report card must have an archived, human-confirmed PDF before it
  // may be ISSUED (docs/report-card.md §9, §9a). Default true. Owned by
  // lib/school-settings.ts so the settings UI and the issuance service resolve
  // it identically; a missing or corrupt stored value fails safe to `true`.
  requireReportCardPdfArchive: flag,
  // Report card signatory names, frozen into every newly generated card
  // (docs/report-card.md §8a). At least one is required and the list is bounded:
  // a report card prints only a few signatures. Stored as a JSON string in the
  // key/value store and validated by `parseReportCardSignatories` on read.
  reportCardSignatories: z
    .array(
      z.object({
        role: requiredText("Signatory role", 60),
        name: requiredText("Signatory name", 120),
      }),
    )
    .min(1, "Add at least one signatory")
    .max(MAX_REPORT_CARD_SIGNATORIES)
    .optional(),
})

export const updateSettingsSchema = schoolSettingsSchema.partial().strict()

export type SchoolSettings = z.infer<typeof schoolSettingsSchema>
export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>
