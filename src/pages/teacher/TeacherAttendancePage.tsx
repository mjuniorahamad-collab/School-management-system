import { useState } from "react"
import { useSearchParams } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { PageContainer } from "@/components/layout/PageContainer"
import { PageHeader } from "@/components/layout/PageHeader"
import { AttendanceToolbar } from "@/components/attendance/AttendanceToolbar"
import { AttendanceMarking } from "@/components/attendance/AttendanceMarking"
import type { MarkingStudentRow } from "@/components/attendance/AttendanceMarking"
import { AttendanceSummaryView } from "@/components/attendance/AttendanceSummary"
import { AttendanceRegisterPrintDocument } from "@/components/attendance/AttendanceRegisterPrintDocument"
import { PrintButton } from "@/components/print/PrintButton"
import { AttendanceList } from "@/components/attendance/AttendanceList"
import { AttendanceFormDialog } from "@/components/attendance/AttendanceFormDialog"
import { ConfirmDialog } from "@/components/shared/ConfirmDialog"
import { useAuth } from "@/auth/useAuth"
import {
  useAttendanceRecords,
  useAttendanceSummary,
  useBulkMarkAttendance,
  useDeleteAttendanceRecord,
} from "@/hooks/useAttendance"
import { attendanceBulkMarkToPayload, buildAttendanceRosterQuery } from "@/lib/attendanceFormRules"
import { studentsService } from "@/services/studentsService"
import type { AttendanceRecordListItem, AttendanceStatusType } from "@/types/attendance"

type AttendanceTab = "marking" | "summary" | "records"

export function TeacherAttendancePage() {
  const { can } = useAuth()
  const [searchParams] = useSearchParams()
  const [academicSessionId, setAcademicSessionId] = useState(
    () => searchParams.get("sessionId") ?? "",
  )
  const [classId, setClassId] = useState(() => searchParams.get("classId") ?? "")
  const [sectionId, setSectionId] = useState(() => searchParams.get("sectionId") ?? "")
  const [date, setDate] = useState(
    () => searchParams.get("date") ?? new Date().toISOString().slice(0, 10),
  )
  const [tab, setTab] = useState<AttendanceTab>(() =>
    searchParams.get("tab") === "records" ? "records" : "marking",
  )

  const [rows, setRows] = useState<MarkingStudentRow[]>([])
  const [editing, setEditing] = useState<AttendanceRecordListItem | null>(null)
  const [deleting, setDeleting] = useState<AttendanceRecordListItem | null>(null)

  // Teacher-safe reference data: /students/meta is scoped to the teacher's
  // assigned classes and includes the academic sessions they may use.
  const { data: meta } = useQuery({
    queryKey: ["students", "meta"],
    queryFn: () => studentsService.meta(),
  })
  const sessions = meta?.academicSessions ?? []
  const classes = meta?.classes ?? []
  const sections = classes.find((cls) => cls.id === classId)?.sections ?? []

  // Default to the active session until the teacher picks one explicitly.
  const activeSession = sessions.find((session) => session.status === "ACTIVE") ?? sessions[0]
  const effectiveSessionId = academicSessionId || activeSession?.id || ""

  // Teacher attendance is scoped to assigned sections, so auto-select the
  // first assigned section instead of leaving the class-level "Whole class".
  const effectiveSectionId = sections.some((section) => section.id === sectionId)
    ? sectionId
    : (sections[0]?.id ?? "")

  const canCreate = can("attendance:create")
  const canEdit = can("attendance:update")
  const canView = can("attendance:view")

  const studentsReady = Boolean(effectiveSessionId && classId)
  const { data: studentsData, isPending: studentsPending, isError: studentsError, refetch: refetchStudents } = useQuery({
    queryKey: ["students", "for-attendance", effectiveSessionId, classId, effectiveSectionId],
    queryFn: () =>
      studentsService.list(
        buildAttendanceRosterQuery({
          academicSessionId: effectiveSessionId,
          classId,
          sectionId: effectiveSectionId,
        }),
      ),
    enabled: studentsReady,
  })

  const loadRoster = () => {
    setRows([])
    refetchStudents().then((result) => {
      const items = result.data?.items ?? []
      setRows(
        items.map((s) => ({
          studentId: s.id,
          studentName: s.name,
          admissionNumber: s.admissionNumber,
          status: "PRESENT" as AttendanceStatusType,
          note: "",
        })),
      )
    })
  }

  const bulkMutation = useBulkMarkAttendance()
  const deleteMutation = useDeleteAttendanceRecord()

  const setRowStatus = (studentId: string, status: AttendanceStatusType) => {
    setRows((previous) =>
      previous.map((row) => (row.studentId === studentId ? { ...row, status } : row)),
    )
  }

  const setRowNote = (studentId: string, note: string) => {
    setRows((previous) =>
      previous.map((row) => (row.studentId === studentId ? { ...row, note } : row)),
    )
  }

  const handleBulkSave = () => {
    if (!effectiveSessionId || !classId || !date) {
      return
    }
    bulkMutation.mutate(
      attendanceBulkMarkToPayload({
        academicSessionId: effectiveSessionId,
        classId,
        sectionId: effectiveSectionId || null,
        date,
        records: rows,
      }),
    )
  }

  const availableLearners = rows.length > 0 ? rows : studentsData?.items ?? []

  const summaryQuery = {
    academicSessionId: effectiveSessionId,
    classId,
    sectionId: effectiveSectionId || undefined,
    dateFrom: date,
    dateTo: date,
  }
  const summaryData = useAttendanceSummary(summaryQuery)

  const { data: recordsData, isPending: recordsPending, isError: recordsError, refetch: refetchRecords } =
    useAttendanceRecords({
      academicSessionId: effectiveSessionId || undefined,
      classId: classId || undefined,
      sectionId: effectiveSectionId || undefined,
      dateFrom: date,
      dateTo: date,
    })

  const records = recordsData?.items ?? []

  const session = sessions.find((item) => item.id === effectiveSessionId)

  return (
    <PageContainer>
      <div className="flex flex-col gap-4">
        <div className="print:hidden">
          <PageHeader
            title="Attendance"
            description="Mark and review attendance for your classes."
          />

          <AttendanceToolbar
            academicSessionId={effectiveSessionId}
            onAcademicSessionChange={(v) => {
              setAcademicSessionId(v)
              setRows([])
            }}
            classId={classId}
            onClassChange={(v) => {
              setClassId(v)
              setSectionId("")
              setRows([])
            }}
            sectionId={effectiveSectionId}
            onSectionChange={(v) => {
              setSectionId(v)
              setRows([])
            }}
            date={date}
            onDateChange={setDate}
            sections={sections}
            sessionOptions={sessions.map(({ id, name }) => ({ id, name }))}
            requireSection
          />
        </div>

        {canView && (
          <div className="print:hidden flex flex-wrap items-center gap-2">
            {(
              [
                { id: "marking", label: "Daily Marking" },
                { id: "summary", label: "Summary" },
                { id: "records", label: "Records" },
              ] as Array<{ id: AttendanceTab; label: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-full px-3 py-1 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                  tab === t.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:bg-muted/70"
                }`}
                aria-pressed={tab === t.id}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}

        {tab === "marking" && (
          <div className="flex flex-col gap-4">
            {canCreate && (
              <div className="flex items-center justify-end">
                <Button
                  onClick={loadRoster}
                  variant={availableLearners.length === 0 ? "default" : "outline"}
                >
                  Load roster
                </Button>
              </div>
            )}
            {canCreate ? (
              <AttendanceMarking
                students={rows}
                isPending={studentsPending}
                isError={studentsError}
                onRetry={loadRoster}
                onStatusChange={setRowStatus}
                onNoteChange={setRowNote}
              />
            ) : (
              <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                You do not have permission to mark attendance.
              </p>
            )}
            {canCreate && rows.length > 0 && effectiveSessionId && classId && date && (
              <div className="flex items-center justify-end">
                <Button onClick={handleBulkSave} disabled={bulkMutation.isPending}>
                  {bulkMutation.isPending ? "Saving…" : "Save attendance"}
                </Button>
              </div>
            )}
          </div>
        )}

        {tab === "summary" && (
          <AttendanceSummaryView
            items={summaryData.data?.items ?? []}
            totalDays={summaryData.data?.totalDays ?? 0}
            isPending={summaryData.isPending}
            isError={summaryData.isError}
            onRetry={() => void summaryData.refetch()}
          />
        )}

        {tab === "records" && (
          <>
            {canView && (
              <div className="flex justify-end print:hidden">
                <PrintButton documentTitle={`Attendance Register ${date}`}>
                  Print register
                </PrintButton>
              </div>
            )}
            <div className="print:hidden">
              <AttendanceList
                items={records}
                isPending={recordsPending}
                isError={recordsError}
                canEdit={canEdit}
                canDelete={canEdit}
                onRetry={() => void refetchRecords()}
                onEdit={(record) => setEditing(record)}
                onDelete={(record) => setDeleting(record)}
              />
            </div>
            <AttendanceRegisterPrintDocument
              records={records}
              scope={{
                academicSession: session?.name ?? effectiveSessionId,
                className: records[0]?.className ?? classId,
                sectionName: records[0]?.sectionName ?? (effectiveSectionId || "All sections"),
                date,
              }}
            />
          </>
        )}

        <AttendanceFormDialog
          open={Boolean(editing)}
          onOpenChange={(open) => {
            if (!open) setEditing(null)
          }}
          editing={editing}
        />
        <ConfirmDialog
          open={Boolean(deleting)}
          onOpenChange={(open) => {
            if (!open) setDeleting(null)
          }}
          title="Delete attendance record?"
          description={`This will remove the attendance record for ${deleting?.studentName ?? ""} on ${deleting?.date ?? ""}.`}
          confirmLabel="Delete record"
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
