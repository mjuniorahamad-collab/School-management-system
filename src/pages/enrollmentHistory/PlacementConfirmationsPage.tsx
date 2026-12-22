import { useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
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
  useEnrollmentPeriods,
} from "@/hooks/useEnrollmentHistory"
import { formatCalendarDate } from "@/lib/format"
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

export function PlacementConfirmationsPage() {
  const { can } = useAuth()
  const canManage = can("enrollment:history:manage")
  const [searchParams] = useSearchParams()
  const requestedSessionId = searchParams.get("sessionId") ?? ""
  const classFilter = searchParams.get("classId") ?? ""
  const sectionFilter = searchParams.get("sectionId") ?? ""
  const dateFilter = searchParams.get("date") ?? ""

  const sessionsQuery = useAcademicSessions({})
  const sessions = sessionsQuery.data?.items ?? []
  const defaultSessionId =
    sessions.find((session) => session.status === "ACTIVE")?.id ?? sessions[0]?.id ?? ""
  const [selectedSessionId, setSelectedSessionId] = useState(requestedSessionId)
  const sessionId = selectedSessionId || defaultSessionId

  const [confirming, setConfirming] = useState<EnrollmentPeriodListRow | null>(null)
  const confirmMutation = useConfirmEnrollmentPeriod()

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
              <Link
                to={`/placement-confirmations?${new URLSearchParams({ sessionId }).toString()}`}
              >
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
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">Student</th>
                      <th className="py-2 pr-3 font-medium">Placement</th>
                      <th className="py-2 pr-3 font-medium">Date range</th>
                      <th className="py-2 font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {unconfirmed.map((period) => (
                      <tr key={period.id} className="border-b last:border-b-0">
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
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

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
              onSuccess: () => setConfirming(null),
            })
          }
        }}
      />
    </PageContainer>
  )
}
