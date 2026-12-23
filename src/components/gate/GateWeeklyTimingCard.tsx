import { useEffect, useState } from "react"
import { Save } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import type { GateWeeklyTimingDto } from "@/types/gate"

const DAY_LABELS: Record<number, string> = {
  0: "Sunday",
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
}

/** Monday-first order; values match JavaScript Date.getDay(). */
const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0]

interface GateWeeklyTimingCardProps {
  weekly: GateWeeklyTimingDto[]
  canManage: boolean
  isSaving: boolean
  onSave: (days: GateWeeklyTimingDto[]) => void
}

export function GateWeeklyTimingCard({
  weekly,
  canManage,
  isSaving,
  onSave,
}: GateWeeklyTimingCardProps) {
  const [days, setDays] = useState<GateWeeklyTimingDto[]>(weekly)

  /* eslint-disable react-hooks/set-state-in-effect -- Sync local weekly edits when the saved weekly timing reloads. */
  useEffect(() => {
    setDays(weekly)
  }, [weekly])
  /* eslint-enable react-hooks/set-state-in-effect */

  const ordered = WEEKDAY_ORDER.map(
    (dayOfWeek) => days.find((day) => day.dayOfWeek === dayOfWeek) ?? weekly.find((day) => day.dayOfWeek === dayOfWeek),
  ).filter((day): day is GateWeeklyTimingDto => Boolean(day))

  const updateDay = (dayOfWeek: number, patch: Partial<GateWeeklyTimingDto>) => {
    setDays((current) =>
      current.map((day) => (day.dayOfWeek === dayOfWeek ? { ...day, ...patch } : day)),
    )
  }

  return (
    <section className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
        <div>
          <h2 className="text-sm font-semibold">Weekly default timing</h2>
          <p className="text-xs text-muted-foreground">
            Saved once and used every week. A daily override can change any single date.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          disabled={!canManage || isSaving}
          onClick={() => onSave(ordered)}
        >
          <Save className="size-3.5" aria-hidden="true" />
          {isSaving ? "Saving…" : "Save weekly timing"}
        </Button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="p-3 font-medium">Day</th>
              <th className="p-3 font-medium">School day</th>
              <th className="p-3 font-medium">Entry window</th>
              <th className="p-3 font-medium">Late cutoff</th>
              <th className="p-3 font-medium">Exit window</th>
            </tr>
          </thead>
          <tbody>
            {ordered.map((day) => (
              <tr key={day.dayOfWeek} className="border-b last:border-b-0">
                <td className="p-3 font-medium">{DAY_LABELS[day.dayOfWeek]}</td>
                <td className="p-3">
                  <Switch
                    checked={day.isSchoolDay}
                    disabled={!canManage}
                    onCheckedChange={(checked) => updateDay(day.dayOfWeek, { isSchoolDay: checked })}
                    aria-label={`${DAY_LABELS[day.dayOfWeek]} is a school day`}
                  />
                </td>
                <td className="p-3">
                  <div className="flex items-center gap-2">
                    <Input
                      type="time"
                      value={day.entryStart}
                      disabled={!canManage}
                      onChange={(event) =>
                        updateDay(day.dayOfWeek, { entryStart: event.target.value })
                      }
                      aria-label={`${DAY_LABELS[day.dayOfWeek]} entry start`}
                      className="h-8 w-[110px]"
                    />
                    <span className="text-muted-foreground">to</span>
                    <Input
                      type="time"
                      value={day.entryEnd}
                      disabled={!canManage}
                      onChange={(event) =>
                        updateDay(day.dayOfWeek, { entryEnd: event.target.value })
                      }
                      aria-label={`${DAY_LABELS[day.dayOfWeek]} entry end`}
                      className="h-8 w-[110px]"
                    />
                  </div>
                </td>
                <td className="p-3">
                  <Input
                    type="time"
                    value={day.lateCutoff}
                    min={day.entryStart}
                    max={day.entryEnd}
                    disabled={!canManage}
                    onChange={(event) =>
                      updateDay(day.dayOfWeek, { lateCutoff: event.target.value })
                    }
                    aria-label={`${DAY_LABELS[day.dayOfWeek]} late cutoff`}
                    className="h-8 w-[110px]"
                  />
                </td>
                <td className="p-3">
                  <div className="flex items-center gap-2">
                    <Input
                      type="time"
                      value={day.exitStart}
                      disabled={!canManage}
                      onChange={(event) =>
                        updateDay(day.dayOfWeek, { exitStart: event.target.value })
                      }
                      aria-label={`${DAY_LABELS[day.dayOfWeek]} exit start`}
                      className="h-8 w-[110px]"
                    />
                    <span className="text-muted-foreground">to</span>
                    <Input
                      type="time"
                      value={day.exitEnd}
                      disabled={!canManage}
                      onChange={(event) =>
                        updateDay(day.dayOfWeek, { exitEnd: event.target.value })
                      }
                      aria-label={`${DAY_LABELS[day.dayOfWeek]} exit end`}
                      className="h-8 w-[110px]"
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
