import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { CalendarClock, Copy } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PageContainer } from "@/components/layout/PageContainer"
import { PageHeader } from "@/components/layout/PageHeader"
import { TimetableToolbar } from "@/components/timetable/TimetableToolbar"
import type { TimetableViewMode } from "@/components/timetable/TimetableToolbar"
import { TimetableGrid } from "@/components/timetable/TimetableGrid"
import { TimetablePrintDocument } from "@/components/timetable/TimetablePrintDocument"
import { PrintButton } from "@/components/print/PrintButton"
import { TimetableList } from "@/components/timetable/TimetableList"
import { TimetableFormDialog } from "@/components/timetable/TimetableFormDialog"
import { CopyDayDialog } from "@/components/timetable/CopyDayDialog"
import { ConfirmDialog } from "@/components/shared/ConfirmDialog"
import { useAuth } from "@/auth/useAuth"
import { useDeleteTimetableEntry, useTimetableEntries } from "@/hooks/useTimetable"
import { useTeacherMe } from "@/hooks/useTeachers"
import { periodSlotsService } from "@/services/masterDataService"
import { studentsService } from "@/services/studentsService"
import type { TimetableEntryListItem } from "@/types/timetable"

export function TeacherTimetablePage() {
  const { can } = useAuth()
  const [viewMode, setViewMode] = useState<TimetableViewMode>(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "grid"
    return window.matchMedia("(min-width: 1024px)").matches ? "grid" : "list"
  })
  const [academicSessionId, setAcademicSessionId] = useState("")
  const [classId, setClassId] = useState("all")
  const [sectionId, setSectionId] = useState("all")
  const [dialogOpen, setDialogOpen] = useState(false)
  const [copyOpen, setCopyOpen] = useState(false)
  const [editing, setEditing] = useState<TimetableEntryListItem | null>(null)
  const [deleting, setDeleting] = useState<TimetableEntryListItem | null>(null)

  // Teacher-safe reference data: /students/meta is scoped to the teacher's
  // assigned classes and sessions, and /teacher/me holds the linked profile.
  const { data: meta } = useQuery({
    queryKey: ["students", "meta"],
    queryFn: () => studentsService.meta(),
  })
  const { data: profile } = useTeacherMe()

  const sessions = meta?.academicSessions ?? []
  const classes = meta?.classes ?? []
  const classSections = classes.find((cls) => cls.id === classId)?.sections ?? []

  // Default to the active session until the teacher picks one explicitly.
  const activeSession = sessions.find((session) => session.status === "ACTIVE") ?? sessions[0]
  const effectiveSessionId = academicSessionId || activeSession?.id || ""

  const sessionSelected = effectiveSessionId !== ""
  const { data, isPending, isError, refetch } = useTimetableEntries(
    {
      academicSessionId: effectiveSessionId || undefined,
      classId: classId !== "all" ? classId : undefined,
      sectionId: sectionId !== "all" ? sectionId : undefined,
    },
    { enabled: sessionSelected },
  )

  const { data: periodSlots } = useQuery({
    queryKey: ["period-slots", "options"],
    queryFn: () => periodSlotsService.list({}),
  })

  const entries = data?.items ?? []

  const periodSlotIds = useMemo(() => {
    const ids = (periodSlots?.items ?? []).map((p) => p.id)
    const inUse = new Set((data?.items ?? []).map((e) => e.periodSlotId))
    for (const id of inUse) {
      if (!ids.includes(id)) ids.push(id)
    }
    return ids
  }, [periodSlots, data])

  const canEdit = can("timetable:update")
  const canDelete = can("timetable:delete")
  const canCreate = can("timetable:create")

  const session = sessions.find((item) => item.id === effectiveSessionId)
  const klass = classes.find((item) => item.id === classId)
  const section = classSections.find((item) => item.id === sectionId)
  const printScope = {
    academicSession: session?.name ?? effectiveSessionId ?? "Selected session",
    className: klass?.name ?? (classId === "all" ? "All classes" : "Selected class"),
    sectionName:
      sectionId === "all" ? "All sections" : (section?.name ?? entries[0]?.sectionName ?? "Selected section"),
  }
  const printLayout = classId === "all" ? "detailed" : "grid"

  const deleteMutation = useDeleteTimetableEntry()

  // A teacher can manage only periods assigned to their own profile. Entries
  // for assigned classes taught by other teachers stay visible but read-only.
  const canManageEntry = (entry: TimetableEntryListItem) =>
    Boolean(profile && entry.teacherId === profile.id)

  const handleClassChange = (value: string) => {
    setClassId(value)
    setSectionId("all")
  }

  const lookups = {
    sessions: sessions.map(({ id, name }) => ({ id, name })),
    classes,
    subjects: (profile?.subjects ?? []).map(({ id, name }) => ({ id, name })),
    teachers: profile ? [{ id: profile.id, name: profile.name }] : [],
  }

  return (
    <PageContainer>
      <div className="flex flex-col gap-4">
        <div className="print:hidden">
          <PageHeader
            title="Timetable"
            description="View your weekly teaching schedule and manage your own periods."
            actions={
              <>
                {can("timetable:view") && sessionSelected && (
                  <PrintButton
                    documentTitle={`Weekly Timetable ${printScope.className}`}
                    orientation="landscape"
                  >
                    Print timetable
                  </PrintButton>
                )}
                {canCreate && profile && effectiveSessionId ? (
                  <Button variant="outline" onClick={() => setCopyOpen(true)}>
                    <Copy className="size-4" aria-hidden="true" />
                    Copy Day
                  </Button>
                ) : undefined}
              </>
            }
          />
        </div>
        <div className="print:hidden">
          <TimetableToolbar
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            academicSessionId={effectiveSessionId}
            onAcademicSessionChange={setAcademicSessionId}
            classId={classId}
            onClassChange={handleClassChange}
            sectionId={sectionId}
            onSectionChange={setSectionId}
            sections={classSections}
            canCreate={canCreate && Boolean(profile)}
            onCreateClick={() => {
              setEditing(null)
              setDialogOpen(true)
            }}
            sessionOptions={sessions.map(({ id, name }) => ({ id, name }))}
            classOptions={classes.map(({ id, name }) => ({ id, name }))}
          />
        </div>
        {!sessionSelected ? (
          <SelectSessionPrompt />
        ) : viewMode === "grid" ? (
          <div className="print:hidden">
            <TimetableGrid
              items={entries}
              periodSlots={periodSlotIds}
              isPending={isPending}
              isError={isError}
              canEdit={canEdit}
              canDelete={canDelete}
              canManageEntry={canManageEntry}
              onRetry={() => void refetch()}
              onEdit={(entry) => {
                setEditing(entry)
                setDialogOpen(true)
              }}
              onDelete={(entry) => setDeleting(entry)}
            />
          </div>
        ) : (
          <div className="print:hidden">
            <TimetableList
              items={entries}
              periodSlots={periodSlots?.items ?? []}
              isPending={isPending}
              isError={isError}
              canEdit={canEdit}
              canDelete={canDelete}
              canManageEntry={canManageEntry}
              onRetry={() => void refetch()}
              onEdit={(entry) => {
                setEditing(entry)
                setDialogOpen(true)
              }}
              onDelete={(entry) => setDeleting(entry)}
            />
          </div>
        )}

        {sessionSelected && (
          <TimetablePrintDocument
            entries={entries}
            periodSlots={periodSlots?.items ?? []}
            scope={printScope}
            layout={printLayout}
          />
        )}

        <TimetableFormDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          editing={editing}
          lookups={lookups}
          initialAcademicSessionId={effectiveSessionId}
          initialClassId={classId !== "all" ? classId : ""}
          initialTeacherId={profile?.id ?? ""}
          lockTeacher
        />
        <CopyDayDialog
          open={copyOpen}
          onOpenChange={setCopyOpen}
          academicSessionId={effectiveSessionId}
        />
        <ConfirmDialog
          open={Boolean(deleting)}
          onOpenChange={(open) => {
            if (!open) setDeleting(null)
          }}
          title="Delete timetable entry?"
          description={`This will remove the ${deleting?.subjectName ?? ""} lesson from the timetable. This action cannot be undone.`}
          confirmLabel="Delete entry"
          isPending={deleteMutation.isPending}
          onConfirm={() => {
            if (deleting) {
              deleteMutation.mutate(deleting.id, { onSuccess: () => setDeleting(null) })
            }
          }}
        />
      </div>
    </PageContainer>
  )
}

function SelectSessionPrompt() {
  return (
    <div className="flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed py-16 text-center">
      <CalendarClock className="size-8 text-muted-foreground/60" aria-hidden="true" />
      <p className="text-sm font-medium text-foreground">
        Select an academic session to view the timetable.
      </p>
      <p className="text-sm text-muted-foreground">
        The weekly timetable is scoped to a single session.
      </p>
    </div>
  )
}
