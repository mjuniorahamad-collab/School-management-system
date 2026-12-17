import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useCreateCalendarDay, useUpdateCalendarDay } from "@/hooks/useAcademicCalendar"
import type {
  CalendarDayDetail,
  CalendarDayKindValue,
  CreateCalendarDayPayload,
  UpdateCalendarDayPayload,
} from "@/types/academicCalendar"

type DayType = "NON_INSTRUCTIONAL" | "FULL" | "HALF"

function dayTypeOf(day: CalendarDayDetail | null): DayType {
  if (!day) return "NON_INSTRUCTIONAL"
  if (day.kind === "NON_INSTRUCTIONAL") return "NON_INSTRUCTIONAL"
  return day.instructionalValue === 0.5 ? "HALF" : "FULL"
}

function kindAndValue(dayType: DayType): { kind: CalendarDayKindValue; instructionalValue: number } {
  if (dayType === "NON_INSTRUCTIONAL") return { kind: "NON_INSTRUCTIONAL", instructionalValue: 0 }
  if (dayType === "HALF") return { kind: "INSTRUCTIONAL", instructionalValue: 0.5 }
  return { kind: "INSTRUCTIONAL", instructionalValue: 1 }
}

interface CalendarDayFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sessionId: string
  editing: CalendarDayDetail | null
}

export function CalendarDayFormDialog({
  open,
  onOpenChange,
  sessionId,
  editing,
}: CalendarDayFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && (
        <CalendarDayFormContent
          key={editing?.id ?? "new"}
          sessionId={sessionId}
          editing={editing}
          onOpenChange={onOpenChange}
        />
      )}
    </Dialog>
  )
}

function CalendarDayFormContent({
  sessionId,
  editing,
  onOpenChange,
}: {
  sessionId: string
  editing: CalendarDayDetail | null
  onOpenChange: (open: boolean) => void
}) {
  const [date, setDate] = useState(editing?.date ?? "")
  const [dayType, setDayType] = useState<DayType>(() => dayTypeOf(editing))
  const [label, setLabel] = useState(editing?.label ?? "")
  const [note, setNote] = useState(editing?.note ?? "")
  const createMutation = useCreateCalendarDay(sessionId)
  const updateMutation = useUpdateCalendarDay(sessionId)
  const isSaving = createMutation.isPending || updateMutation.isPending

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!date) return
    const { kind, instructionalValue } = kindAndValue(dayType)
    const cleanLabel = label.trim()
    const cleanNote = note.trim()

    if (editing) {
      const payload: UpdateCalendarDayPayload = {
        kind,
        instructionalValue,
        label: cleanLabel || null,
        note: cleanNote || null,
      }
      updateMutation.mutate(
        { id: editing.id, payload },
        { onSuccess: () => onOpenChange(false) },
      )
      return
    }

    const payload: CreateCalendarDayPayload = {
      academicSessionId: sessionId,
      date,
      kind,
      instructionalValue,
      ...(cleanLabel ? { label: cleanLabel } : {}),
      ...(cleanNote ? { note: cleanNote } : {}),
    }
    createMutation.mutate(payload, { onSuccess: () => onOpenChange(false) })
  }

  return (
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{editing ? "Edit calendar day" : "Add calendar day"}</DialogTitle>
        <DialogDescription>
          {editing
            ? "Changing a date resets its confirmation and reopens verified registers on this date."
            : "Add a holiday, half-day, or an explicit instructional date."}
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="calendar-day-date">Date</Label>
          <Input
            id="calendar-day-date"
            type="date"
            value={date}
            disabled={Boolean(editing)}
            onChange={(event) => setDate(event.target.value)}
            required
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="calendar-day-type">Day type</Label>
          <Select value={dayType} onValueChange={(value) => setDayType(value as DayType)}>
            <SelectTrigger id="calendar-day-type" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="NON_INSTRUCTIONAL">Holiday / non-instructional</SelectItem>
              <SelectItem value="FULL">Full instructional day</SelectItem>
              <SelectItem value="HALF">Half day</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="calendar-day-label">Label</Label>
          <Input
            id="calendar-day-label"
            value={label}
            maxLength={120}
            placeholder="e.g. Independence Day, Half day"
            onChange={(event) => setLabel(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="calendar-day-note">Note</Label>
          <Textarea
            id="calendar-day-note"
            value={note}
            maxLength={500}
            rows={3}
            placeholder="Optional description"
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSaving || !date}>
            {isSaving ? "Saving…" : editing ? "Save changes" : "Add day"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}
