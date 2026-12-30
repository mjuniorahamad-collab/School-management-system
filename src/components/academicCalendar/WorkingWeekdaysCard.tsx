import { useEffect, useState } from "react"
import { CalendarCheck2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useConfirmCalendar, useUpsertCalendar } from "@/hooks/useAcademicCalendar"
import {
  WEEKDAYS,
  WEEKDAY_LABELS,
  type AcademicCalendarDetail,
  type WeekdayValue,
} from "@/types/academicCalendar"

const DEFAULT_WEEKDAYS: WeekdayValue[] = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"]

function sameSet(a: readonly WeekdayValue[], b: readonly WeekdayValue[]): boolean {
  return a.length === b.length && a.every((day) => b.includes(day))
}

interface WorkingWeekdaysCardProps {
  sessionId: string
  calendar: AcademicCalendarDetail | null | undefined
  isPending: boolean
  isError: boolean
  onRetry: () => void
}

export function WorkingWeekdaysCard({
  sessionId,
  calendar,
  isPending,
  isError,
  onRetry,
}: WorkingWeekdaysCardProps) {
  const savedWeekdays = calendar?.workingWeekdays ?? DEFAULT_WEEKDAYS
  const [selected, setSelected] = useState<WeekdayValue[]>(savedWeekdays)
  const upsertMutation = useUpsertCalendar(sessionId)
  const confirmMutation = useConfirmCalendar(sessionId)

  /* eslint-disable react-hooks/set-state-in-effect -- Sync local weekday edits when the loaded calendar changes. */
  useEffect(() => {
    setSelected(savedWeekdays)
  }, [savedWeekdays])
  /* eslint-enable react-hooks/set-state-in-effect */

  if (isPending) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Working weekdays</CardTitle>
          <CardDescription>Loading the weekly pattern…</CardDescription>
        </CardHeader>
      </Card>
    )
  }

  if (isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Working weekdays</CardTitle>
          <CardDescription>Could not load the academic calendar.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        </CardContent>
      </Card>
    )
  }

  const isConfirmed = Boolean(calendar?.confirmedAt)
  const changed = calendar ? !sameSet(selected, savedWeekdays) : true
  const canSave = selected.length > 0 && changed && !upsertMutation.isPending

  const toggleWeekday = (weekday: WeekdayValue) => {
    setSelected((previous) =>
      previous.includes(weekday)
        ? previous.filter((day) => day !== weekday)
        : [...previous, weekday],
    )
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Working weekdays</CardTitle>
            <CardDescription>
              Dates follow this weekly pattern unless a date override exists below.
            </CardDescription>
          </div>
          <Badge variant={isConfirmed ? "default" : "secondary"}>
            {isConfirmed ? "Confirmed" : calendar ? "Not confirmed" : "Not set"}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!calendar && (
          <div className="flex flex-col items-center gap-1 rounded-lg border border-dashed py-8 text-center">
            <p className="text-sm font-medium text-foreground">No calendar set</p>
            <p className="text-sm text-muted-foreground">
              Choose the working weekdays below and save to create the calendar.
            </p>
          </div>
        )}
        <div className="flex flex-wrap gap-2" role="group" aria-label="Working weekdays">
          {WEEKDAYS.map((weekday) => {
            const active = selected.includes(weekday)
            return (
              <button
                key={weekday}
                type="button"
                aria-pressed={active}
                onClick={() => toggleWeekday(weekday)}
                className={`inline-flex min-w-14 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {WEEKDAY_LABELS[weekday]}
              </button>
            )
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          Saving a new pattern resets confirmation. An unconfirmed calendar stays unknown for
          attendance validity.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            disabled={!canSave}
            onClick={() => upsertMutation.mutate({ workingWeekdays: selected })}
          >
            {upsertMutation.isPending ? "Saving…" : "Save weekdays"}
          </Button>
          {calendar && !isConfirmed && (
            <Button
              type="button"
              variant="outline"
              disabled={confirmMutation.isPending || changed}
              onClick={() => confirmMutation.mutate()}
            >
              <CalendarCheck2 aria-hidden="true" />
              {confirmMutation.isPending ? "Confirming…" : "Confirm calendar"}
            </Button>
          )}
          {changed && calendar && !isConfirmed && (
            <span className="text-xs text-muted-foreground">Save changes before confirming.</span>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
