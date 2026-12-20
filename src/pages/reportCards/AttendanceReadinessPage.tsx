import { useState } from "react"
import { RefreshCw } from "lucide-react"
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
import { cn } from "@/lib/utils"
import type {
  AttendanceReadinessDateRow,
  AttendanceReadinessGroup,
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

function DateRow({
  row,
  asOfDate,
}: {
  row: AttendanceReadinessDateRow
  asOfDate: string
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
          <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300">
            {students(row.unconfirmedPlacementStudents)}
          </Badge>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td className="py-2 pr-3">
        {row.pendingRegisterStudents > 0 ? (
          <Badge variant="destructive">{students(row.pendingRegisterStudents)}</Badge>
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
        ) : (
          <Badge variant="destructive">{group.pendingDates.total} pending dates</Badge>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
        <div>
          Placements: <span className="font-medium text-foreground">{group.placementPeriods.confirmed}/{group.placementPeriods.total}</span>
        </div>
        <div>
          Pending (up to today): <span className="font-medium text-foreground">{group.pendingDates.pastDue}</span>
        </div>
        <div>
          Blocked students: <span className="font-medium text-foreground">{group.blockedStudents}</span>
        </div>
        <div>
          Future pending: <span className="font-medium text-foreground">{group.pendingDates.future}</span>
        </div>
      </div>
    </button>
  )
}

export function AttendanceReadinessPage() {
  const sessionsQuery = useAcademicSessions({})
  const sessions = sessionsQuery.data?.items ?? []
  const defaultSessionId =
    sessions.find((session) => session.status === "ACTIVE")?.id ?? sessions[0]?.id ?? ""
  const [selectedSessionId, setSelectedSessionId] = useState("")
  const sessionId = selectedSessionId || defaultSessionId

  const [selectedGroupKey, setSelectedGroupKey] = useState("")
  const [selectedMonth, setSelectedMonth] = useState("")

  const readinessQuery = useAttendanceReadiness(sessionId || undefined)
  const data = readinessQuery.data
  const groups = data?.groups ?? []

  const activeGroup = groups.find((group) => groupKey(group) === selectedGroupKey) ?? groups[0] ?? null
  const activeMonth =
    activeGroup?.months.find((month) => month.month === selectedMonth)?.month ??
    activeGroup?.months[0]?.month ??
    ""
  const monthRows = activeGroup
    ? activeGroup.dates.filter((row) => row.date.startsWith(activeMonth))
    : []

  const isLoading = sessionsQuery.isLoading || (Boolean(sessionId) && readinessQuery.isLoading)
  const error = sessionsQuery.error ?? readinessQuery.error

  return (
    <PageContainer>
      <PageHeader
        title="Attendance Readiness"
        description="Read-only setup tracker for unconfirmed placements and pending attendance registers, by class, section and date."
        actions={
          <>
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

      {isLoading && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((item) => (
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card size="sm">
              <CardHeader>
                <CardDescription>Active students</CardDescription>
                <CardTitle className="text-2xl">{data.totals.activeStudents}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {data.totals.blockedStudents} blocked by attendance data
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
                {data.totals.unconfirmedPlacementPeriods} unconfirmed period
                {data.totals.unconfirmedPlacementPeriods === 1 ? "" : "s"} ·{" "}
                {students(data.totals.unconfirmedPlacementStudents)}
              </CardContent>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardDescription>Pending dates (up to today)</CardDescription>
                <CardTitle className="text-2xl">{data.totals.pendingPastDueDates}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Class/section dates · {data.totals.pendingFutureDates} future dates also pending
              </CardContent>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardDescription>Students with pending registers</CardDescription>
                <CardTitle className="text-2xl">{data.totals.pendingRegisterStudents}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {data.totals.pendingRegisterDates} class/section dates need register action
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
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <CardTitle>{groupLabel(activeGroup)}</CardTitle>
                        <CardDescription>
                          {students(activeGroup.studentCount)} · {activeGroup.blockedStudents} blocked ·{" "}
                          {activeGroup.placementPeriods.unconfirmed} unconfirmed placement period
                          {activeGroup.placementPeriods.unconfirmed === 1 ? "" : "s"}
                        </CardDescription>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Badge variant="outline">
                          Pending dates: {activeGroup.pendingDates.total}
                        </Badge>
                        <Badge variant="outline">
                          Past due: {activeGroup.pendingDates.pastDue}
                        </Badge>
                        {activeGroup.pendingDates.first && activeGroup.pendingDates.last && (
                          <Badge variant="outline">
                            {formatCalendarDate(activeGroup.pendingDates.first)} →{" "}
                            {formatCalendarDate(activeGroup.pendingDates.last)}
                          </Badge>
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
                                <DateRow key={row.date} row={row} asOfDate={data.asOfDate} />
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>
              )}
            </>
          )}
        </>
      )}
    </PageContainer>
  )
}
