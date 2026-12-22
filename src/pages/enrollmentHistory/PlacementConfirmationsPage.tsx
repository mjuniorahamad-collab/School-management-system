import { Fragment, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { Check, RefreshCw } from "lucide-react"
import { useAuth } from "@/auth/useAuth"
import { PageContainer } from "@/components/layout/PageContainer"
import { PageHeader } from "@/components/layout/PageHeader"
import { ConfirmDialog } from "@/components/shared/ConfirmDialog"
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
import {
  useConfirmEnrollmentPeriod,
  useConfirmEnrollmentPeriods,
  useEnrollmentPeriods,
} from "@/hooks/useEnrollmentHistory"
import { formatCalendarDate } from "@/lib/format"
import { readSafeReturnTo } from "@/lib/readinessReturn"
import { cn } from "@/lib/utils"
import type { EnrollmentPeriodListRow } from "@/types/enrollmentHistory"

function placementLabel(row: Pick<EnrollmentPeriodListRow, "className" | "sectionName">): string {
  return row.sectionName ? `${row.className} — ${row.sectionName}` : row.className
}

function dateRangeLabel(row: Pick<EnrollmentPeriodListRow, "effectiveFrom" | "effectiveTo">): string {
  const from = formatCalendarDate(row.effectiveFrom)
  if (!row.effectiveTo) return `${from} → Open`
  return `${from} → ${formatCalendarDate(row.effectiveTo)}`
}

function placementGroupKey(
  row: Pick<
    EnrollmentPeriodListRow,
    "academicSessionId" | "classId" | "sectionId" | "effectiveFrom" | "effectiveTo"
  >,
): string {
  return [
    row.academicSessionId,
    row.classId,
    row.sectionId ?? "",
    row.effectiveFrom,
    row.effectiveTo ?? "",
  ].join("|")
}

function groupRows(rows: EnrollmentPeriodListRow[]): Array<{
  key: string
  label: string
  rows: EnrollmentPeriodListRow[]
}> {
  const groups = new Map<string, EnrollmentPeriodListRow[]>()
  for (const row of rows) {
    const key = placementGroupKey(row)
    const existing = groups.get(key)
    if (existing) existing.push(row)
    else groups.set(key, [row])
  }
  return [...groups.entries()].map(([key, groupRows]) => {
    const first = groupRows[0]
    return {
      key,
      label: `${placementLabel(first)} · ${dateRangeLabel(first)}`,
      rows: groupRows,
    }
  })
}

export function PlacementConfirmationsPage() {
  const { can } = useAuth()
  const canManage = can("enrollment:history:manage")
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const requestedSessionId = searchParams.get("sessionId") ?? ""
  const classFilter = searchParams.get("classId") ?? ""
  const sectionFilter = searchParams.get("sectionId") ?? ""
  const dateFilter = searchParams.get("date") ?? ""
  const returnTo = readSafeReturnTo(searchParams.get("returnTo"))

  const sessionsQuery = useAcademicSessions({})
  const sessions = sessionsQuery.data?.items ?? []
  const defaultSessionId =
    sessions.find((session) => session.status === "ACTIVE")?.id ?? sessions[0]?.id ?? ""
  const [selectedSessionId, setSelectedSessionId] = useState(requestedSessionId)
  const sessionId = selectedSessionId || defaultSessionId
  const clearFilterParams = new URLSearchParams({ sessionId })
  if (returnTo) clearFilterParams.set("returnTo", returnTo)

  const [confirming, setConfirming] = useState<EnrollmentPeriodListRow | null>(null)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const confirmMutation = useConfirmEnrollmentPeriod()
  const bulkConfirmMutation = useConfirmEnrollmentPeriods()

  const periodsQuery = useEnrollmentPeriods({ academicSessionId: sessionId }, canManage)
  const hasFilters = Boolean(classFilter || sectionFilter || dateFilter)
  const unconfirmed = (periodsQuery.data?.items ?? []).filter(
    (period) =>
      period.confirmedAt === null &&
      (!classFilter || period.classId === classFilter) &&
      (!sectionFilter || period.sectionId === sectionFilter) &&
      (!dateFilter ||
        (period.effectiveFrom <= dateFilter &&
          (period.effectiveTo === null || dateFilter < period.effectiveTo))),
  )

  const isLoading = sessionsQuery.isLoading || (Boolean(sessionId) && periodsQuery.isLoading)
  const error = sessionsQuery.error ?? periodsQuery.error

  const groups = groupRows(unconfirmed)
  const selectedRows = unconfirmed.filter((row) => selectedIds.has(row.id))
  const selectedCount = selectedRows.length

  function toggleRow(row: EnrollmentPeriodListRow, checked: boolean) {
    setSelectedIds((current) => {
      const rowGroupKey = placementGroupKey(row)
      const firstSelected = unconfirmed.find((item) => current.has(item.id))
      if (checked && firstSelected && placementGroupKey(firstSelected) !== rowGroupKey) {
        return new Set([row.id])
      }
      const next = new Set(current)
      if (checked) next.add(row.id)
      else next.delete(row.id)
      return next
    })
  }

  function toggleGroup(group: { key: string; rows: EnrollmentPeriodListRow[] }, checked: boolean) {
    setSelectedIds((current) => {
      const firstSelected = unconfirmed.find((item) => current.has(item.id))
      if (checked) {
        return new Set(group.rows.map((row) => row.id))
      }
      if (firstSelected && placementGroupKey(firstSelected) !== group.key) return current
      return new Set<string>()
    })
  }

  if (!canManage) {
    return (
      <PageContainer>
        <PageHeader
          title="Placement Confirmations"
          description="Confirm unconfirmed placement periods so attendance and report cards can use them."
        />
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">
            You do not have permission to manage placement history.
          </CardContent>
        </Card>
      </PageContainer>
    )
  }

  return (
    <PageContainer>
      <PageHeader
        title="Placement Confirmations"
        description="Confirm unconfirmed placement periods so attendance and report cards can use them."
        actions={
          <>
            <Badge variant="outline">Audited action</Badge>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void periodsQuery.refetch()}
              disabled={periodsQuery.isFetching || !sessionId}
            >
              <RefreshCw className={cn("size-4", periodsQuery.isFetching && "animate-spin")} />
              Refresh
            </Button>
          </>
        }
      />

      <Card>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex w-full max-w-sm flex-col gap-1.5">
            <Label htmlFor="placements-session">Academic session</Label>
            <Select value={sessionId} onValueChange={setSelectedSessionId}>
              <SelectTrigger id="placements-session" className="w-full">
                <SelectValue placeholder={sessionsQuery.isPending ? "Loading sessions…" : "Select session"} />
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
          <p className="max-w-md text-sm text-muted-foreground sm:text-right">
            An unconfirmed placement period blocks attendance validity on the dates it covers.
            Confirmation is recorded in the audit log.
          </p>
        </CardContent>
      </Card>

      {hasFilters && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
            <span>
              Showing filtered placement periods
              {dateFilter ? ` covering ${formatCalendarDate(dateFilter)}` : ""}.
            </span>
            <Button asChild variant="outline" size="sm">
              <Link to={`/placement-confirmations?${clearFilterParams.toString()}`}>
                Clear filters
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {error && (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-6 text-center text-sm text-destructive">
            <p>Could not load placement periods: {(error as Error).message}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void periodsQuery.refetch()}
            >
              Try again
            </Button>
          </CardContent>
        </Card>
      )}

      {!error && !isLoading && !sessionId && (
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">
            No academic session found. Create an academic session first.
          </CardContent>
        </Card>
      )}

      {!error && isLoading && (
        <Skeleton className="h-48 w-full" />
      )}

      {!error && !isLoading && sessionId && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <CardTitle>Unconfirmed placement periods</CardTitle>
                <CardDescription>
                  Review the student, class, section and date range before you confirm.
                </CardDescription>
              </div>
              <Badge variant={unconfirmed.length > 0 ? "secondary" : "default"}>
                {unconfirmed.length > 0
                  ? `${unconfirmed.length} pending`
                  : hasFilters
                    ? "No matches"
                    : "All confirmed"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            {unconfirmed.length === 0 ? (
              <div className="flex flex-col items-center gap-1 rounded-lg border border-dashed py-10 text-center">
                <p className="text-sm font-medium text-foreground">
                  {hasFilters ? "No matching placement periods" : "No unconfirmed placement periods"}
                </p>
                <p className="text-sm text-muted-foreground">
                  {hasFilters
                    ? "No unconfirmed placement period matches these filters."
                    : "Every placement period in this session is confirmed."}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {selectedCount > 0 && selectedRows[0] && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
                    <span>
                      {selectedCount} selected · {placementLabel(selectedRows[0])} ·{" "}
                      {dateRangeLabel(selectedRows[0])}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedIds(new Set())}
                      >
                        Clear selection
                      </Button>
                      <Button type="button" size="sm" onClick={() => setBulkOpen(true)}>
                        <Check aria-hidden="true" />
                        Confirm selected ({selectedCount})
                      </Button>
                    </div>
                  </div>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b text-xs text-muted-foreground">
                        <th className="w-8 py-2 pr-3 font-medium">
                          <span className="sr-only">Select</span>
                        </th>
                        <th className="py-2 pr-3 font-medium">Student</th>
                        <th className="py-2 pr-3 font-medium">Placement</th>
                        <th className="py-2 pr-3 font-medium">Date range</th>
                        <th className="py-2 font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {groups.map((group) => {
                        const groupSelectedCount = group.rows.filter((row) =>
                          selectedIds.has(row.id),
                        ).length
                        const allSelected = groupSelectedCount === group.rows.length
                        return (
                          <Fragment key={group.key}>
                            {group.rows.length > 1 && (
                              <tr className="border-b bg-muted/40">
                                <td colSpan={5} className="py-2 pr-3">
                                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-muted-foreground">
                                    <input
                                      type="checkbox"
                                      className="size-4 accent-primary"
                                      checked={allSelected}
                                      onChange={(event) =>
                                        toggleGroup(group, event.target.checked)
                                      }
                                    />
                                    <span>
                                      {group.label} · {group.rows.length} pending
                                      {groupSelectedCount > 0 && !allSelected
                                        ? ` (${groupSelectedCount} selected)`
                                        : ""}
                                    </span>
                                  </label>
                                </td>
                              </tr>
                            )}
                            {group.rows.map((period) => (
                              <tr key={period.id} className="border-b last:border-b-0">
                                <td className="py-3 pr-3">
                                  <input
                                    type="checkbox"
                                    className="size-4 accent-primary"
                                    aria-label={`Select ${period.studentName}`}
                                    checked={selectedIds.has(period.id)}
                                    onChange={(event) =>
                                      toggleRow(period, event.target.checked)
                                    }
                                  />
                                </td>
                                <td className="py-3 pr-3">
                                  <div className="font-medium">{period.studentName}</div>
                                  <div className="text-xs text-muted-foreground">
                                    {period.admissionNumber}
                                  </div>
                                </td>
                                <td className="py-3 pr-3">{placementLabel(period)}</td>
                                <td className="py-3 pr-3 whitespace-nowrap">
                                  {dateRangeLabel(period)}
                                </td>
                                <td className="py-3">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setConfirming(period)}
                                  >
                                    <Check aria-hidden="true" />
                                    Confirm
                                  </Button>
                                </td>
                              </tr>
                            ))}
                          </Fragment>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={bulkOpen}
        onOpenChange={(open) => {
          if (!open && !bulkConfirmMutation.isPending) setBulkOpen(false)
        }}
        title={`Confirm ${selectedCount} placement period${selectedCount === 1 ? "" : "s"}?`}
        description={
          selectedRows[0]
            ? `${placementLabel(selectedRows[0])} · ${dateRangeLabel(selectedRows[0])} · ${selectedCount} pending student${selectedCount === 1 ? "" : "s"}. This makes these placements authoritative for attendance and report cards.`
            : ""
        }
        confirmLabel={`Confirm ${selectedCount} placement${selectedCount === 1 ? "" : "s"}`}
        pendingLabel="Confirming…"
        confirmVariant="default"
        isPending={bulkConfirmMutation.isPending}
        onConfirm={() => {
          if (selectedRows.length === 0) return
          bulkConfirmMutation.mutate(
            selectedRows.map((row) => row.id),
            {
              onSuccess: () => {
                setSelectedIds(new Set())
                setBulkOpen(false)
                if (returnTo) navigate(returnTo)
              },
            },
          )
        }}
      />

      <ConfirmDialog
        open={Boolean(confirming)}
        onOpenChange={(open) => {
          if (!open) setConfirming(null)
        }}
        title="Confirm placement period?"
        description={
          confirming
            ? `${confirming.studentName} · ${placementLabel(confirming)} · ${dateRangeLabel(confirming)}. This makes the placement authoritative for attendance and report cards.`
            : ""
        }
        confirmLabel="Confirm placement"
        pendingLabel="Confirming…"
        confirmVariant="default"
        isPending={confirmMutation.isPending}
        onConfirm={() => {
          if (confirming) {
            confirmMutation.mutate(confirming.id, {
              onSuccess: () => {
                setConfirming(null)
                if (returnTo) navigate(returnTo)
              },
            })
          }
        }}
      />
    </PageContainer>
  )
}
