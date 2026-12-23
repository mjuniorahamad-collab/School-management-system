import { useEffect, useState } from "react"
import { RotateCcw, Save } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import type { GateEffectiveTimingDto, SaveGateDailyTimingPayload } from "@/types/gate"

interface GateDailyTimingCardProps {
  date: string
  onDateChange: (date: string) => void
  effective: GateEffectiveTimingDto | undefined
  isLoading: boolean
  canManage: boolean
  isSaving: boolean
  isDeleting: boolean
  onSave: (payload: SaveGateDailyTimingPayload) => void
  onReset: () => void
}

function todayLocalDate(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const day = String(now.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

export function GateDailyTimingCard({
  date,
  onDateChange,
  effective,
  isLoading,
  canManage,
  isSaving,
  isDeleting,
  onSave,
  onReset,
}: GateDailyTimingCardProps) {
  const [isSchoolDay, setIsSchoolDay] = useState(true)
  const [entryStart, setEntryStart] = useState("07:30")
  const [entryEnd, setEntryEnd] = useState("09:00")
  const [lateCutoff, setLateCutoff] = useState("07:45")
  const [exitStart, setExitStart] = useState("13:00")
  const [exitEnd, setExitEnd] = useState("15:00")
  const [note, setNote] = useState("")

  /* eslint-disable react-hooks/set-state-in-effect -- Sync the daily form when the effective timing for the selected date changes. */
  useEffect(() => {
    if (!effective) return
    setIsSchoolDay(effective.isSchoolDay)
    setEntryStart(effective.entryStart)
    setEntryEnd(effective.entryEnd)
    setLateCutoff(effective.lateCutoff)
    setExitStart(effective.exitStart)
    setExitEnd(effective.exitEnd)
    setNote(effective.note ?? "")
  }, [effective])
  /* eslint-enable react-hooks/set-state-in-effect */

  return (
    <section className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
        <div>
          <h2 className="text-sm font-semibold">Daily timing</h2>
          <p className="text-xs text-muted-foreground">
            Pick a date to see its timing. Save an override for a changed day, holiday or event.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-muted-foreground" htmlFor="gate-daily-date">
            Date
          </label>
          <Input
            id="gate-daily-date"
            type="date"
            value={date}
            onChange={(event) => onDateChange(event.target.value || todayLocalDate())}
            className="h-8 w-[150px]"
          />
        </div>
      </div>

      <div className="flex flex-col gap-4 p-4">
        {isLoading && <p className="text-sm text-muted-foreground">Loading timing…</p>}

        {!isLoading && effective && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">Current source:</span>
              <Badge variant={effective.source === "DAILY" ? "default" : "secondary"}>
                {effective.source === "DAILY" ? "Daily override" : "Weekly default"}
              </Badge>
              <Badge variant={effective.isSchoolDay ? "secondary" : "outline"}>
                {effective.isSchoolDay ? "School day" : "Holiday / off day"}
              </Badge>
              {effective.note && (
                <span className="text-xs text-muted-foreground">Note: {effective.note}</span>
              )}
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-muted-foreground">School day</span>
                <Switch
                  checked={isSchoolDay}
                  disabled={!canManage}
                  onCheckedChange={setIsSchoolDay}
                  aria-label="School day"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-muted-foreground" htmlFor="daily-entry-start">
                  Entry start
                </label>
                <Input
                  id="daily-entry-start"
                  type="time"
                  value={entryStart}
                  disabled={!canManage}
                  onChange={(event) => setEntryStart(event.target.value)}
                  className="h-8 w-[110px]"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-muted-foreground" htmlFor="daily-entry-end">
                  Entry end
                </label>
                <Input
                  id="daily-entry-end"
                  type="time"
                  value={entryEnd}
                  disabled={!canManage}
                  onChange={(event) => setEntryEnd(event.target.value)}
                  className="h-8 w-[110px]"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-muted-foreground" htmlFor="daily-late-cutoff">
                  Late cutoff
                </label>
                <Input
                  id="daily-late-cutoff"
                  type="time"
                  value={lateCutoff}
                  min={entryStart}
                  max={entryEnd}
                  disabled={!canManage}
                  onChange={(event) => setLateCutoff(event.target.value)}
                  className="h-8 w-[110px]"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-muted-foreground" htmlFor="daily-exit-start">
                  Exit start
                </label>
                <Input
                  id="daily-exit-start"
                  type="time"
                  value={exitStart}
                  disabled={!canManage}
                  onChange={(event) => setExitStart(event.target.value)}
                  className="h-8 w-[110px]"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-muted-foreground" htmlFor="daily-exit-end">
                  Exit end
                </label>
                <Input
                  id="daily-exit-end"
                  type="time"
                  value={exitEnd}
                  disabled={!canManage}
                  onChange={(event) => setExitEnd(event.target.value)}
                  className="h-8 w-[110px]"
                />
              </div>
              <div className="flex min-w-[180px] flex-1 flex-col gap-1">
                <label className="text-xs font-medium text-muted-foreground" htmlFor="daily-note">
                  Note (optional)
                </label>
                <Input
                  id="daily-note"
                  value={note}
                  maxLength={200}
                  disabled={!canManage}
                  placeholder="e.g. Early dismissal"
                  onChange={(event) => setNote(event.target.value)}
                  className="h-8"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={!canManage || isSaving}
                onClick={() =>
                  onSave({
                    isSchoolDay,
                    entryStart,
                    entryEnd,
                    lateCutoff,
                    exitStart,
                    exitEnd,
                    note: note.trim() ? note.trim() : null,
                  })
                }
              >
                <Save className="size-3.5" aria-hidden="true" />
                {isSaving ? "Saving…" : "Save daily override"}
              </Button>
              {effective.source === "DAILY" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!canManage || isDeleting}
                  onClick={onReset}
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  {isDeleting ? "Removing…" : "Reset to weekly"}
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  )
}
