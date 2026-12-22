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
import { useOpenAttendanceRegister } from "@/hooks/useAcademicCalendar"
import type { ClassOption } from "@/types/students"

interface OpenRegisterDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sessionId: string
  classes: ClassOption[]
  defaultClassId?: string
  defaultSectionId?: string
  defaultDate?: string
  onSuccess?: () => void
}

export function OpenRegisterDialog({
  open,
  onOpenChange,
  sessionId,
  classes,
  defaultClassId,
  defaultSectionId,
  defaultDate,
  onSuccess,
}: OpenRegisterDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && (
        <OpenRegisterForm
          sessionId={sessionId}
          classes={classes}
          onOpenChange={onOpenChange}
          defaultClassId={defaultClassId}
          defaultSectionId={defaultSectionId}
          defaultDate={defaultDate}
          onSuccess={onSuccess}
        />
      )}
    </Dialog>
  )
}

function OpenRegisterForm({
  sessionId,
  classes,
  onOpenChange,
  defaultClassId,
  defaultSectionId,
  defaultDate,
  onSuccess,
}: {
  sessionId: string
  classes: ClassOption[]
  onOpenChange: (open: boolean) => void
  defaultClassId?: string
  defaultSectionId?: string
  defaultDate?: string
  onSuccess?: () => void
}) {
  const [classId, setClassId] = useState(defaultClassId ?? "")
  const [sectionId, setSectionId] = useState(defaultSectionId ?? "all")
  const [date, setDate] = useState(defaultDate ?? new Date().toISOString().slice(0, 10))
  const openMutation = useOpenAttendanceRegister()

  const sections = classes.find((cls) => cls.id === classId)?.sections ?? []

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!classId || !date) return
    openMutation.mutate(
      {
        academicSessionId: sessionId,
        classId,
        sectionId: sectionId === "all" ? null : sectionId,
        date,
      },
      {
        onSuccess: () => {
          onOpenChange(false)
          onSuccess?.()
        },
      },
    )
  }

  return (
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Open attendance register</DialogTitle>
        <DialogDescription>
          Create or refresh the register for a class and date. The expected roster comes from
          current placement history.
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="register-class">Class</Label>
          <Select
            value={classId}
            onValueChange={(value) => {
              setClassId(value)
              setSectionId("all")
            }}
          >
            <SelectTrigger id="register-class" className="w-full">
              <SelectValue placeholder="Select class" />
            </SelectTrigger>
            <SelectContent>
              {classes.map((cls) => (
                <SelectItem key={cls.id} value={cls.id}>
                  {cls.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="register-section">Section</Label>
          <Select value={sectionId} onValueChange={setSectionId}>
            <SelectTrigger id="register-section" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Whole class</SelectItem>
              {sections.map((section) => (
                <SelectItem key={section.id} value={section.id}>
                  {section.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="register-date">Date</Label>
          <Input
            id="register-date"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            required
          />
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={openMutation.isPending}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={openMutation.isPending || !classId || !date}>
            {openMutation.isPending ? "Opening…" : "Open register"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}
