import { useEffect, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { useAuth } from "@/auth/useAuth"
import { PageContainer } from "@/components/layout/PageContainer"
import { PageHeader } from "@/components/layout/PageHeader"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AttendanceRegistersCard } from "@/components/academicCalendar/AttendanceRegistersCard"
import { CalendarDayFormDialog } from "@/components/academicCalendar/CalendarDayFormDialog"
import { CalendarDaysCard } from "@/components/academicCalendar/CalendarDaysCard"
import { WorkingWeekdaysCard } from "@/components/academicCalendar/WorkingWeekdaysCard"
import { ConfirmDialog } from "@/components/shared/ConfirmDialog"
import {
  useAcademicCalendar,
  useCalendarDays,
  useConfirmCalendarDay,
  useDeleteCalendarDay,
} from "@/hooks/useAcademicCalendar"
import { academicSessionsService } from "@/services/academicSessionsService"
import type { CalendarDayDetail } from "@/types/academicCalendar"

export function AcademicCalendarPage() {
  const { can } = useAuth()
  const [searchParams] = useSearchParams()
  const requestedSessionId = searchParams.get("sessionId") ?? ""
  const canManageCalendar = can("calendar:manage")
  const canViewAttendance = can("attendance:view")
  const canUpdateAttendance = can("attendance:update")

  const { data: sessionsData, isPending: sessionsPending, isError: sessionsError } = useQuery({
    queryKey: ["academic-sessions", "options"],
    queryFn: () => academicSessionsService.list({}),
  })
  const sessions = sessionsData?.items ?? []

  const [sessionId, setSessionId] = useState("")
  const [tab, setTab] = useState(
    searchParams.get("tab") === "registers" && canViewAttendance ? "registers" : "calendar",
  )
  const [dayDialogOpen, setDayDialogOpen] = useState(false)
  const [editingDay, setEditingDay] = useState<CalendarDayDetail | null>(null)
  const [deletingDay, setDeletingDay] = useState<CalendarDayDetail | null>(null)

  /* eslint-disable react-hooks/set-state-in-effect -- Pick the requested or active session once the session list loads. */
  useEffect(() => {
    if (sessionId || sessions.length === 0) return
    const requested = sessions.find((session) => session.id === requestedSessionId)
    const active = sessions.find((session) => session.status === "ACTIVE")
    setSessionId(requested?.id ?? active?.id ?? sessions[0].id)
  }, [sessionId, sessions, requestedSessionId])
  /* eslint-enable react-hooks/set-state-in-effect */

  const calendarQuery = useAcademicCalendar(sessionId)
  const daysQuery = useCalendarDays(sessionId)
  const confirmDayMutation = useConfirmCalendarDay(sessionId)
  const deleteDayMutation = useDeleteCalendarDay(sessionId)
  const days = daysQuery.data?.items ?? []

  const openAddDay = () => {
    setEditingDay(null)
    setDayDialogOpen(true)
  }

  const openEditDay = (day: CalendarDayDetail) => {
    setEditingDay(day)
    setDayDialogOpen(true)
  }

  return (
    <PageContainer>
      <PageHeader
        title="Academic Calendar"
        description="Author the school calendar and verify attendance completeness for each instructional date."
      />

      <div className="max-w-sm">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="calendar-session">Academic session</Label>
          <Select value={sessionId} onValueChange={setSessionId}>
            <SelectTrigger id="calendar-session" className="w-full">
              <SelectValue
                placeholder={sessionsPending ? "Loading sessions…" : "Select academic session"}
              />
            </SelectTrigger>
            <SelectContent>
              {sessions.map((session) => (
                <SelectItem key={session.id} value={session.id}>
                  {session.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {sessionsError && (
        <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          Could not load academic sessions. Refresh the page to try again.
        </p>
      )}

      {!sessionsPending && !sessionsError && sessions.length === 0 && (
        <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          Create an academic session first, then author its calendar here.
        </p>
      )}

      {sessionId && (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="calendar">Calendar</TabsTrigger>
            {canViewAttendance && <TabsTrigger value="registers">Attendance validity</TabsTrigger>}
          </TabsList>

          <TabsContent value="calendar" className="mt-4 flex flex-col gap-4">
            {canManageCalendar ? (
              <>
                <WorkingWeekdaysCard
                  sessionId={sessionId}
                  calendar={calendarQuery.data}
                  isPending={calendarQuery.isPending}
                  isError={calendarQuery.isError}
                  onRetry={() => void calendarQuery.refetch()}
                />
                <CalendarDaysCard
                  items={days}
                  isPending={daysQuery.isPending}
                  isError={daysQuery.isError}
                  canManage={canManageCalendar}
                  onRetry={() => void daysQuery.refetch()}
                  onAdd={openAddDay}
                  onEdit={openEditDay}
                  onDelete={setDeletingDay}
                  onConfirm={(day) => confirmDayMutation.mutate(day.id)}
                />
                <CalendarDayFormDialog
                  open={dayDialogOpen}
                  onOpenChange={setDayDialogOpen}
                  sessionId={sessionId}
                  editing={editingDay}
                />
                <ConfirmDialog
                  open={Boolean(deletingDay)}
                  onOpenChange={(open) => {
                    if (!open) setDeletingDay(null)
                  }}
                  title="Delete calendar day?"
                  description={`This removes the override for ${deletingDay?.date ?? ""} and reopens any verified registers on that date.`}
                  confirmLabel="Delete day"
                  isPending={deleteDayMutation.isPending}
                  onConfirm={() => {
                    if (deletingDay) {
                      deleteDayMutation.mutate(deletingDay.id, {
                        onSuccess: () => setDeletingDay(null),
                      })
                    }
                  }}
                />
              </>
            ) : (
              <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                You do not have permission to manage the academic calendar.
              </p>
            )}
          </TabsContent>

          {canViewAttendance && (
            <TabsContent value="registers" className="mt-4">
              <AttendanceRegistersCard
                key={sessionId}
                sessionId={sessionId}
                canUpdate={canUpdateAttendance}
              />
            </TabsContent>
          )}
        </Tabs>
      )}
    </PageContainer>
  )
}
