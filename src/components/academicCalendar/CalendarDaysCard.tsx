import { CalendarPlus, Check, Pencil, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatFullDate } from "@/lib/format"
import type { CalendarDayDetail } from "@/types/academicCalendar"

function dayKindLabel(day: CalendarDayDetail): string {
  if (day.kind === "NON_INSTRUCTIONAL") return "Holiday / closed"
  return day.instructionalValue === 0.5 ? "Half day" : "Instructional day"
}

interface CalendarDaysCardProps {
  items: CalendarDayDetail[]
  isPending: boolean
  isError: boolean
  canManage: boolean
  onRetry: () => void
  onAdd: () => void
  onEdit: (day: CalendarDayDetail) => void
  onDelete: (day: CalendarDayDetail) => void
  onConfirm: (day: CalendarDayDetail) => void
}

export function CalendarDaysCard({
  items,
  isPending,
  isError,
  canManage,
  onRetry,
  onAdd,
  onEdit,
  onDelete,
  onConfirm,
}: CalendarDaysCardProps) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Date overrides</CardTitle>
            <CardDescription>
              Explicit dates take priority over the weekly pattern.
            </CardDescription>
          </div>
          {canManage && (
            <Button type="button" size="sm" onClick={onAdd}>
              <CalendarPlus aria-hidden="true" />
              Add day
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {isPending && <p className="text-sm text-muted-foreground">Loading calendar days…</p>}

        {!isPending && isError && (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-10 text-center">
            <p className="text-sm text-muted-foreground">Could not load calendar days.</p>
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>
              Try again
            </Button>
          </div>
        )}

        {!isPending && !isError && items.length === 0 && (
          <div className="flex flex-col items-center gap-1 rounded-lg border border-dashed py-10 text-center">
            <p className="text-sm font-medium text-foreground">No date overrides</p>
            <p className="text-sm text-muted-foreground">
              Add holidays, half-days, or explicit instructional dates as needed.
            </p>
          </div>
        )}

        {!isPending && !isError && items.length > 0 && (
          <ul className="divide-y">
            {items.map((day) => (
              <li key={day.id} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-foreground tabular-nums">
                      {formatFullDate(day.date)}
                    </span>
                    <Badge variant={day.kind === "NON_INSTRUCTIONAL" ? "secondary" : "outline"}>
                      {dayKindLabel(day)}
                    </Badge>
                    <Badge variant={day.confirmedAt ? "default" : "secondary"}>
                      {day.confirmedAt ? "Confirmed" : day.source === "SEEDED" ? "Seeded · unconfirmed" : "Unconfirmed"}
                    </Badge>
                  </div>
                  {day.label && <p className="mt-1 text-sm text-foreground">{day.label}</p>}
                  {day.note && <p className="mt-0.5 text-xs text-muted-foreground">{day.note}</p>}
                </div>
                {canManage && (
                  <div className="flex shrink-0 flex-wrap items-center gap-1">
                    {!day.confirmedAt && (
                      <Button type="button" variant="outline" size="sm" onClick={() => onConfirm(day)}>
                        <Check aria-hidden="true" />
                        Confirm
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Edit calendar day ${day.date}`}
                      onClick={() => onEdit(day)}
                    >
                      <Pencil aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Delete calendar day ${day.date}`}
                      onClick={() => onDelete(day)}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
