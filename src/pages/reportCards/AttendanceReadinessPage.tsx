import { useEffect, useState } from "react"
import { Link, useLocation, useSearchParams } from "react-router-dom"
import { RefreshCw, UserCheck } from "lucide-react"
import { useAuth } from "@/auth/useAuth"
import { PageContainer } from "@/components/layout/PageContainer"
import { PageHeader } from "@/components/layout/PageHeader"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { useAcademicSessions } from "@/hooks/useAcademicSessions"
import { useAttendanceReadiness } from "@/hooks/useReportCards"
import { formatCalendarDate } from "@/lib/format"
import { buildReadinessReturnTo } from "@/lib/readinessReturn"
import { cn } from "@/lib/utils"
import type {
  AttendanceReadinessDateRow,
  AttendanceReadinessGroup,
  AttendanceReadinessRegisterActionStatus,
} from "@/types/attendanceReadiness"

function groupKey(group: Pick<AttendanceReadinessGroup, "classId" | "sectionId">): string {
  return `${group.classId}::${group.sectionId ?? "__NONE__"}`
}

function groupLabel(group: Pick<AttendanceReadinessGroup, "className" | "sectionName">): string {
  return group.sectionName ? `${group.className} — ${group.sectionName}` : group.className
}

function formatMonthLabel(month: string): string {
  return formatCalendarDate(`${month}-01`).split(" ").slice(1).join(" ")
}

function students(count: number): string {
  return `${count} student${count === 1 ? "" : "s"}`
}

function nextPendingGroup(
  groups: AttendanceReadinessGroup[],
  activeGroup: AttendanceReadinessGroup | null,
): AttendanceReadinessGroup | null {
  if (!activeGroup) return null
  const activeIndex = groups.findIndex((group) => groupKey(group) === groupKey(activeGroup))
  if (activeIndex === -1) return null
  for (let step = 1; step < groups.length; step += 1) {
    const candidate = groups[(activeIndex + step) % groups.length]!
    if (candidate.pendingDates.registerPastDue > 0) return candidate
  }
  return null
}

function placementConfirmationsUrl(
  sessionId: string,
  group: Pick<AttendanceReadinessGroup, "classId" | "sectionId">,
  date?: string,
): string {
  const params = new URLSearchParams({ sessionId, classId: group.classId })
  if (group.sectionId) params.set("sectionId", group.sectionId)
  if (date) params.set("date", date)
  params.set("returnTo", buildReadinessReturnTo({ sessionId, ...group }))
  return `/placement-confirmations?${params.toString()}`
}

function attendanceRegistersUrl(
  sessionId: string,
  group: Pick<AttendanceReadinessGroup, "classId" | "sectionId">,
  date?: string,
  status?: "OPEN" | "SUBMITTED",
): string {
  const params = new URLSearchParams({
    sessionId,
    tab: "registers",
    classId: group.classId,
  })
  if (group.sectionId) params.set("sectionId", group.sectionId)
  if (date) {
    params.set("dateFrom", date)
    params.set("dateTo", date)
  }
  if (status) params.set("status", status)
  params.set("returnTo", buildReadinessReturnTo({ sessionId, ...group }))
  return `/academic-calendar?${params.toString()}`
}

function attendanceReviewUrl(
  sessionId: string,
  group: Pick<AttendanceReadinessGroup, "classId" | "sectionId">,
  date: string,
): string {
  const params = new URLSearchParams({
    sessionId,
    tab: "records",
    classId: group.classId,
    date,
  })
  if (group.sectionId) params.set("sectionId", group.sectionId)
  return `/attendance?${params.toString()}`
}

function registerActionUrl(
  sessionId: string,
  group: Pick<AttendanceReadinessGroup, "classId" | "sectionId">,
  row: AttendanceReadinessDateRow,
): string {
  if (row.pendingRegisterStatus === "RECORD_ISSUE") {
    return attendanceReviewUrl(sessionId, group, row.date)
  }
  return attendanceRegistersUrl(
    sessionId,
    group,
    row.date,
    row.pendingRegisterStatus === "OPEN" || row.pendingRegisterStatus === "SUBMITTED"
      ? row.pendingRegisterStatus
      : undefined,
  )
}

const REGISTER_ACTION_ORDER: AttendanceReadinessRegisterActionStatus[] = [
  "MISSING",
  "OPEN",
  "SUBMITTED",
  "RECORD_ISSUE",
]

const REGISTER_ACTION_META: Record<
  AttendanceReadinessRegisterActionStatus,
  { label: string; action: string; className: string }
> = {
  MISSING: {
    label: "Missing",
    action: "Open register",
    className: "bg-red-100 text-red-800 hover:bg-red-100 dark:bg-red-500/15 dark:text-red-300",
  },
  OPEN: {
    label: "Open",
    action: "Submit register",
    className: "bg-amber-100 text-amber-800 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300",
  },
  SUBMITTED: {
    label: "Submitted",
    action: "Verify register",
    className: "bg-sky-100 text-sky-800 hover:bg-sky-100 dark:bg-sky-500/15 dark:text-sky-300",
  },
  RECORD_ISSUE: {
    label: "Record issue",
    action: "Review records",
    className: "bg-muted text-muted-foreground hover:bg-muted",
  },
}

function RegisterActionQueue({
  group,
  sessionId,
  asOfDate,
  canViewRegisters,
}: {
  group: AttendanceReadinessGroup
  sessionId: string
  asOfDate: string
  canViewRegisters: boolean
}) {
  const [selectedStatus, setSelectedStatus] = useState<AttendanceReadinessRegisterActionStatus | null>(
    null,
  )
  const [visibleCount, setVisibleCount] = useState(10)

  const pastDueRows = group.dates.filter(
    (row) => row.pendingRegisterStatus !== null && row.date <= asOfDate,
  )
  if (pastDueRows.length === 0) return null

  const counts = REGISTER_ACTION_ORDER.reduce(
    (acc, status) => {
      acc[status] = pastDueRows.filter((row) => row.pendingRegisterStatus === status).length
      return acc
    },
    {} as Record<AttendanceReadinessRegisterActionStatus, number>,
  )
  const effectiveStatus =
    selectedStatus ?? REGISTER_ACTION_ORDER.find((status) => counts[status] > 0) ?? "MISSING"
  const rows = pastDueRows.filter((row) => row.pendingRegisterStatus === effectiveStatus)

  return (
    <Card id="register-action-queue">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>Register action queue</CardTitle>
            <CardDescription>
              Pending registers up to today for {groupLabel(group)}, oldest first. Open the
              filtered register list to take the next action.
            </CardDescription>
          </div>
          <Badge variant="secondary">{pastDueRows.length} dates</Badge>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Register status">
          {REGISTER_ACTION_ORDER.map((status) => {
            const active = effectiveStatus === status
            return (
              <button
                key={status}
                type="button"
                aria-pressed={active}
                disabled={counts[status] === 0}
                onClick={() => {
                  setSelectedStatus(status)
                  setVisibleCount(10)
                }}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-50",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {REGISTER_ACTION_META[status].label}
                <span className="tabular-nums">{counts[status]}</span>
              </button>
            )
          })}
        </div>

        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No pending register dates with this status up to today.
          </p>
        ) : (
          <>
            <ul className="divide-y">
              {rows.slice(0, visibleCount).map((row) => {
                const status = row.pendingRegisterStatus!
                const meta = REGISTER_ACTION_META[status]
                return (
                  <li
                    key={row.date}
                    className="flex flex-col gap-2 py-3 first:pt-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium tabular-nums">
                          {formatCalendarDate(row.date)}
                        </span>
                        <Badge variant="secondary" className={meta.className}>
                          {meta.label}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {students(row.pendingRegisterStudents)} pending
                        {row.unconfirmedPlacementStudents > 0
                          ? ` · placement unconfirmed for ${students(row.unconfirmedPlacementStudents)}`
                          : ""}
                      </p>
                    </div>
                    {canViewRegisters && (
                      <Button asChild variant="outline" size="sm">
                        <Link to={registerActionUrl(sessionId, group, row)}>{meta.action}</Link>
                      </Button>
                    )}
                  </li>
                )
              })}
            </ul>
            {rows.length > visibleCount && (
              <div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setVisibleCount((count) => count + 10)}
                >
                  Show next 10
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

function DateRow({
  row,
  asOfDate,
  group,
  sessionId,
  canManagePlacements,
  canViewRegisters,
}: {
  row: AttendanceReadinessDateRow
  asOfDate: string
  group: AttendanceReadinessGroup
  sessionId: string
  canManagePlacements: boolean
  canViewRegisters: boolean
}) {
  const isFuture = row.date > asOfDate
  return (
    <tr className="border-b last:border-b-0">
      <td className="py-2 pr-3 font-medium whitespace-nowrap">
        <div>{formatCalendarDate(row.date)}</div>
        {isFuture && (
          <Badge variant="outline" className="mt-1">
            Future
          </Badge>
        )}
      </td>
      <td className="py-2 pr-3">
        {row.unconfirmedPlacementStudents > 0 ? (
          canManagePlacements ? (
            <Badge asChild className="bg-amber-100 text-amber-800 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300">
              <Link
                to={placementConfirmationsUrl(sessionId, group, row.date)}
                aria-label={`Confirm placements for ${formatCalendarDate(row.date)}`}
              >
                {students(row.unconfirmedPlacementStudents)}
              </Link>
            </Badge>
          ) : (
            <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300">
              {students(row.unconfirmedPlacementStudents)}
            </Badge>
          )
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td className="py-2 pr-3">
        {row.pendingRegisterStudents > 0 ? (
          canViewRegisters ? (
            <Badge asChild variant="destructive">
              <Link
                to={registerActionUrl(sessionId, group, row)}
                aria-label={`Open registers for ${formatCalendarDate(row.date)}`}
              >
                {students(row.pendingRegisterStudents)}
              </Link>
            </Badge>
          ) : (
            <Badge variant="destructive">{students(row.pendingRegisterStudents)}</Badge>
          )
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td className="py-2 pr-3">
        {row.otherBlockerStudents > 0 ? (
          <Badge variant="outline">{students(row.otherBlockerStudents)}</Badge>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td className="py-2">
        {row.unconfirmedPlacementStudents === 0 &&
        row.pendingRegisterStudents === 0 &&
        row.otherBlockerStudents === 0 ? (
          <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300">
            Clear
          </Badge>
        ) : (
          <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300">
            Pending
          </Badge>
        )}
      </td>
    </tr>
  )
}

function GroupSummaryCard({
  group,
  active,
  onSelect,
}: {
  group: AttendanceReadinessGroup
  active: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={cn(
        "flex w-full flex-col gap-2 rounded-xl border p-4 text-left transition-colors hover:bg-muted/50",
        active ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border bg-card",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-medium">{groupLabel(group)}</p>
          <p className="text-xs text-muted-foreground">{students(group.studentCount)}</p>
        </div>
        {group.pendingDates.total === 0 ? (
          <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300">
            Ready
          </Badge>
        ) : group.pendingDates.pastDue === 0 ? (
          <Badge variant="outline">Clear up to today</Badge>
        ) : (
          <Badge variant="destructive">{group.pendingDates.pastDue} pending up to today</Badge>
        )}
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs text-muted-foreground">
        <div>
          Placements: <span className="font-medium text-foreground">{group.placementPeriods.confirmed}/{group.placementPeriods.total}</span>
        </div>
        <div>
          Pending dates (up to today): <span className="font-medium text-foreground">{group.pendingDates.pastDue}</span>
        </div>
        <div>
          Blocked students (up to today): <span className="font-medium text-foreground">{group.blockedStudentsPastDue}</span>
        </div>
        <div>
          Future pending dates: <span className="font-medium text-foreground">{group.pendingDates.future}</span>
        </div>
        <div>
          Pending register students (up to today): <span className="font-medium text-foreground">{group.pendingRegisterStudentsPastDue}</span>
        </div>
        <div>
          Future pending register students: <span className="font-medium text-foreground">{group.pendingRegisterStudentsFuture}</span>
        </div>
      </div>
    </button>
  )
}

export function AttendanceReadinessPage() {
  const { can } = useAuth()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const requestedSessionId = searchParams.get("sessionId") ?? ""
  const requestedClassId = searchParams.get("classId") ?? ""
  const requestedSectionId = searchParams.get("sectionId") ?? ""
  const canManagePlacements = can("enrollment:history:manage")
  const canViewAttendance = can("attendance:view")
  const sessionsQuery = useAcademicSessions({})
  const sessions = sessionsQuery.data?.items ?? []
  const defaultSessionId =
    sessions.find((session) => session.status === "ACTIVE")?.id ?? sessions[0]?.id ?? ""
  const [selectedSessionId, setSelectedSessionId] = useState(requestedSessionId)
  const sessionId = selectedSessionId || defaultSessionId

  const [selectedGroupKey, setSelectedGroupKey] = useState(
    requestedClassId ? `${requestedClassId}::${requestedSectionId || "__NONE__"}` : "",
  )
  const [selectedMonth, setSelectedMonth] = useState("")

  const readinessQuery = useAttendanceReadiness(sessionId || undefined)
  const data = readinessQuery.data
  const groups = data?.groups ?? []

  const activeGroup = groups.find((group) => groupKey(group) === selectedGroupKey) ?? groups[0] ?? null
  const nextGroup = nextPendingGroup(groups, activeGroup)
  const activeGroupHasRegisterQueue = activeGroup
    ? activeGroup.dates.some(
        (row) => row.pendingRegisterStatus !== null && row.date <= (data?.asOfDate ?? ""),
      )
    : false
  const activeMonth =
    activeGroup?.months.find((month) => month.month === selectedMonth)?.month ??
    activeGroup?.months[0]?.month ??
    ""
  const monthRows = activeGroup
    ? activeGroup.dates.filter((row) => row.date.startsWith(activeMonth))
    : []

  const isLoading = sessionsQuery.isLoading || (Boolean(sessionId) && readinessQuery.isLoading)
  const error = sessionsQuery.error ?? readinessQuery.error

  useEffect(() => {
    if (location.hash !== "#register-action-queue" || isLoading || !activeGroup) return
    document.getElementById("register-action-queue")?.scrollIntoView({ block: "start" })
  }, [location.hash, isLoading, activeGroup])

  return (
    <PageContainer>
      <PageHeader
        title="Attendance Readiness"
        description="Read-only setup tracker for unconfirmed placements and pending attendance registers, by class, section and date."
        actions={
          <>
            {canManagePlacements && (
              <Button asChild variant="outline" size="sm">
                <Link to="/placement-confirmations">
                  <UserCheck aria-hidden="true" />
                  Confirm placements
                </Link>
              </Button>
            )}
            <Badge variant="outline">Read-only</Badge>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void readinessQuery.refetch()}
              disabled={readinessQuery.isFetching || !sessionId}
            >
              <RefreshCw className={cn("size-4", readinessQuery.isFetching && "animate-spin")} />
              Refresh
            </Button>
          </>
        }
      />

      <Card>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex w-full max-w-sm flex-col gap-1.5">
            <Label htmlFor="readiness-session">Academic session</Label>
            <Select
              value={sessionId}
              onValueChange={(value) => {
                setSelectedSessionId(value)
                setSelectedGroupKey("")
                setSelectedMonth("")
              }}
            >
              <SelectTrigger id="readiness-session" className="w-full">
                <SelectValue placeholder="Select session" />
              </SelectTrigger>
              <SelectContent>
                {sessions.map((session) => (
                  <SelectItem key={session.id} value={session.id}>
                    {session.name} ({session.status})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {data && (
            <div className="text-sm text-muted-foreground sm:text-right">
              <p>
                Session: {formatCalendarDate(data.sessionStart)} to{" "}
                {formatCalendarDate(data.sessionEnd)}
              </p>
              <p>
                {data.sessionEnded
                  ? "Session ended. Annual report card generation is allowed."
                  : "Session has not ended. Annual report card generation opens the day after the session end date."}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card size="sm">
        <CardHeader>
          <CardTitle className="text-sm">Legend</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-xs text-muted-foreground sm:grid-cols-2 xl:grid-cols-4">
          <p>
            <span className="font-medium text-foreground">Placement:</span> The class and section a
            student is in for a date range. Unconfirmed means the school has not confirmed it yet.
          </p>
          <p>
            <span className="font-medium text-foreground">Register:</span> The attendance sheet for
            one class or section on one date. Pending means missing, open, submitted, or record
            issue. The action queue shows the next step.
          </p>
          <p>
            <span className="font-medium text-foreground">Blocker:</span> A pending item that stops
            report-card generation for a student.
          </p>
          <p>
            <span className="font-medium text-foreground">Up to today vs future:</span> Up to today
            is backlog. Clear it first. Future dates are later school days. A student can be in both
            counts.
          </p>
        </CardContent>
      </Card>

      {isLoading && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((item) => (
            <Skeleton key={item} className="h-28 w-full" />
          ))}
        </div>
      )}

      {!isLoading && error && (
        <Card>
          <CardContent className="py-6 text-sm text-destructive">
            Could not load attendance readiness: {(error as Error).message}
          </CardContent>
        </Card>
      )}

      {!isLoading && !error && !sessionId && (
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">
            No academic session found. Create an academic session first.
          </CardContent>
        </Card>
      )}

      {!isLoading && !error && data && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <Card size="sm">
              <CardHeader>
                <CardDescription>Active students</CardDescription>
                <CardTitle className="text-2xl">{data.totals.activeStudents}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Enrolled with an active placement in this session
              </CardContent>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardDescription>Blocked students (up to today)</CardDescription>
                <CardTitle className="text-2xl">{data.totals.blockedStudentsPastDue}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Future pending: {students(data.totals.blockedStudentsFuture)}
              </CardContent>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardDescription>Students with pending registers (up to today)</CardDescription>
                <CardTitle className="text-2xl">
                  {data.totals.pendingRegisterStudentsPastDue}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                <p>
                  Future pending: {students(data.totals.pendingRegisterStudentsFuture)} ·{" "}
                  {data.totals.pendingRegisterDatesPastDue} register date
                  {data.totals.pendingRegisterDatesPastDue === 1 ? "" : "s"} up to today
                </p>
                {canViewAttendance && data.totals.pendingRegisterDatesPastDue > 0 && (
                  <p className="mt-2">
                    <Link
                      className="font-medium text-primary underline underline-offset-2"
                      to={`/academic-calendar?${new URLSearchParams({ sessionId: data.academicSessionId, tab: "registers" }).toString()}`}
                    >
                      Open registers
                    </Link>
                  </p>
                )}
              </CardContent>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardDescription>Confirmed placements</CardDescription>
                <CardTitle className="text-2xl">
                  {data.totals.confirmedPlacementPeriods}/{data.totals.totalPlacementPeriods}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                <p>
                  {data.totals.unconfirmedPlacementPeriods} unconfirmed period
                  {data.totals.unconfirmedPlacementPeriods === 1 ? "" : "s"} ·{" "}
                  {students(data.totals.unconfirmedPlacementStudents)} affected
                </p>
                {canManagePlacements && data.totals.unconfirmedPlacementPeriods > 0 && (
                  <p className="mt-2">
                    <Link
                      className="font-medium text-primary underline underline-offset-2"
                      to={`/placement-confirmations?${new URLSearchParams({ sessionId: data.academicSessionId }).toString()}`}
                    >
                      Review placements
                    </Link>
                  </p>
                )}
              </CardContent>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardDescription>Pending dates (up to today)</CardDescription>
                <CardTitle className="text-2xl">{data.totals.pendingPastDueDates}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Class/section dates · {data.totals.pendingFutureDates} future dates pending
              </CardContent>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardDescription>Future pending dates (after today)</CardDescription>
                <CardTitle className="text-2xl">{data.totals.pendingFutureDates}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Class/section dates · {students(data.totals.blockedStudentsFuture)} have future
                blockers
              </CardContent>
            </Card>
          </div>

          {groups.length === 0 ? (
            <Card>
              <CardContent className="py-6 text-sm text-muted-foreground">
                No active students are enrolled in this academic session.
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="flex flex-col gap-2">
                <h2 className="text-base font-medium">Class and section summary</h2>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {groups.map((group) => (
                    <GroupSummaryCard
                      key={groupKey(group)}
                      group={group}
                      active={activeGroup ? groupKey(group) === groupKey(activeGroup) : false}
                      onSelect={() => {
                        setSelectedGroupKey(groupKey(group))
                        setSelectedMonth("")
                      }}
                    />
                  ))}
                </div>
              </div>

              {activeGroup && (
                <>
                  <RegisterActionQueue
                    key={`${groupKey(activeGroup)}-queue`}
                    group={activeGroup}
                    sessionId={data.academicSessionId}
                    asOfDate={data.asOfDate}
                    canViewRegisters={canViewAttendance}
                  />
                  {!activeGroupHasRegisterQueue && (
                    <Card id="next-pending-group">
                      <CardContent className="flex flex-col gap-3 py-4 text-sm sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-muted-foreground">
                          No pending register dates up to today for {groupLabel(activeGroup)}.
                        </p>
                        {nextGroup ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setSelectedGroupKey(groupKey(nextGroup))
                              setSelectedMonth("")
                            }}
                          >
                            Next pending group: {groupLabel(nextGroup)}
                          </Button>
                        ) : (
                          <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300">
                            All groups clear up to today
                          </Badge>
                        )}
                      </CardContent>
                    </Card>
                  )}
                  <Card>
                    <CardHeader>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <CardTitle>{groupLabel(activeGroup)}</CardTitle>
                        <CardDescription>
                          {students(activeGroup.studentCount)} · {activeGroup.blockedStudentsPastDue}{" "}
                          blocked up to today · {students(activeGroup.blockedStudentsFuture)} future
                          pending · {activeGroup.placementPeriods.unconfirmed} unconfirmed placement
                          period{activeGroup.placementPeriods.unconfirmed === 1 ? "" : "s"}
                        </CardDescription>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Badge variant={activeGroup.pendingDates.pastDue > 0 ? "destructive" : "outline"}>
                          Pending up to today: {activeGroup.pendingDates.pastDue}
                        </Badge>
                        <Badge variant="outline">
                          Future pending: {activeGroup.pendingDates.future}
                        </Badge>
                        {activeGroup.pendingDates.first && activeGroup.pendingDates.last && (
                          <Badge variant="outline">
                            {formatCalendarDate(activeGroup.pendingDates.first)} →{" "}
                            {formatCalendarDate(activeGroup.pendingDates.last)}
                          </Badge>
                        )}
                        {canManagePlacements && activeGroup.placementPeriods.unconfirmed > 0 && (
                          <Button asChild variant="outline" size="sm">
                            <Link to={placementConfirmationsUrl(data.academicSessionId, activeGroup)}>
                              Confirm placements
                            </Link>
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-4">
                    {activeGroup.dates.length === 0 ? (
                      <p className="py-4 text-sm text-muted-foreground">
                        No pending attendance dates for this class and section.
                      </p>
                    ) : (
                      <>
                        <div className="flex w-full max-w-xs flex-col gap-1.5">
                          <Label htmlFor="readiness-month">Month</Label>
                          <Select value={activeMonth} onValueChange={setSelectedMonth}>
                            <SelectTrigger id="readiness-month" className="w-full">
                              <SelectValue placeholder="Select month" />
                            </SelectTrigger>
                            <SelectContent>
                              {activeGroup.months.map((month) => (
                                <SelectItem key={month.month} value={month.month}>
                                  {formatMonthLabel(month.month)} · {month.pendingDateCount} pending date
                                  {month.pendingDateCount === 1 ? "" : "s"}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-sm">
                            <thead>
                              <tr className="border-b text-xs text-muted-foreground">
                                <th className="py-2 pr-3 font-medium">Date</th>
                                <th className="py-2 pr-3 font-medium">Unconfirmed placements</th>
                                <th className="py-2 pr-3 font-medium">Pending registers</th>
                                <th className="py-2 pr-3 font-medium">Other blockers</th>
                                <th className="py-2 font-medium">Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {monthRows.map((row) => (
                                <DateRow
                                  key={row.date}
                                  row={row}
                                  asOfDate={data.asOfDate}
                                  group={activeGroup}
                                  sessionId={data.academicSessionId}
                                  canManagePlacements={canManagePlacements}
                                  canViewRegisters={canViewAttendance}
                                />
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                    </CardContent>
                  </Card>
                </>
              )}
            </>
          )}
        </>
      )}
    </PageContainer>
  )
}
