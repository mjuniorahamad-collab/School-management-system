import { z } from "zod"

const gateTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must be HH:mm")
const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")

const gateWindowShape = {
  isSchoolDay: z.boolean(),
  entryStart: gateTime,
  entryEnd: gateTime,
  lateCutoff: gateTime,
  exitStart: gateTime,
  exitEnd: gateTime,
}

export const updateGateSettingsSchema = z
  .object({
    qrEnabled: z.boolean(),
  })
  .strict()

export const registerGateDeviceSchema = z
  .object({
    name: z.string().trim().min(1, "Device name is required").max(80),
  })
  .strict()

export const saveGateWeeklyTimingsSchema = z
  .object({
    days: z
      .array(
        z
          .object({
            dayOfWeek: z.number().int().min(0).max(6),
            ...gateWindowShape,
          })
          .strict(),
      )
      .length(7, "Provide all 7 weekdays")
      .refine((days) => new Set(days.map((day) => day.dayOfWeek)).size === 7, {
        message: "Each weekday must appear exactly once",
      }),
  })
  .strict()

export const saveGateDailyTimingSchema = z
  .object({
    ...gateWindowShape,
    note: z.string().trim().max(200).nullable().optional(),
  })
  .strict()

export const gateEffectiveQuerySchema = z.object({
  date: dateString,
})

export const gateScanSchema = z
  .object({
    cardToken: z.string().trim().min(1, "Card token is required").max(128),
    localDate: dateString.optional(),
    localTime: gateTime.optional(),
  })
  .strict()
  .refine((value) => Boolean(value.localDate) === Boolean(value.localTime), {
    message: "localDate and localTime must be sent together",
    path: ["localDate"],
  })

export const gateKioskStatusQuerySchema = z.object({
  date: dateString.optional(),
})

export const listGateScansQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  date: dateString.optional(),
  search: z.string().trim().max(100).optional(),
})

export type UpdateGateSettingsInput = z.infer<typeof updateGateSettingsSchema>
export type RegisterGateDeviceInput = z.infer<typeof registerGateDeviceSchema>
export type SaveGateWeeklyTimingsInput = z.infer<typeof saveGateWeeklyTimingsSchema>
export type SaveGateDailyTimingInput = z.infer<typeof saveGateDailyTimingSchema>
export type GateEffectiveQuery = z.infer<typeof gateEffectiveQuerySchema>
export type GateScanInput = z.infer<typeof gateScanSchema>
export type GateKioskStatusQuery = z.infer<typeof gateKioskStatusQuerySchema>
export type ListGateScansQuery = z.infer<typeof listGateScansQuerySchema>
