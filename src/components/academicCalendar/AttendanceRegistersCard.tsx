import { useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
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
import { ConfirmDialog } from "@/components/shared/ConfirmDialog"
import { OpenRegisterDialog } from "@/components/academicCalendar/OpenRegisterDialog"
import {
  useAttendanceRegisters,
  useSubmitAttendanceRegister,
  useVerifyAttendanceRegister,
} from "@/hooks/useAcademicCalendar"
import { formatCalendarDate } from "@/lib/format"
import { readSafeReturnTo } from "@/lib/readinessReturn"
import { studentsService } from "@/services/studentsService"
import type {
  AttendanceRegisterDetail,
  AttendanceRegisterStatus,
} from "@/types/academicCalendar"

const STATUS_STYLES: Record<AttendanceRegisterStatus, string> = {
  OPEN: "bg-amber-100 text-amber-800 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300",
  SUBMITTED: "bg-sky-100 text-sky-800 hover:bg-sky-100 dark:bg-sky-500/15 dark:text-sky-300",
  VERIFIED: "bg-emerald-100 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300",
}

const STATUS_LABEL: Record<AttendanceRegisterStatus, string> = {
  OPEN: "Open",
  SUBMITTED: "Submitted",
  VERIFIED: "Verified",
}

interface PendingAction {
  register: AttendanceRegisterDetail
  action: "submit" | "verify"
}

export function AttendanceRegistersCard({
  sessionId,
  canUpdate,
}: {
  sessionId: string
  canUpdate: boolean
}) {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const returnTo = readSafeReturnTo(searchParams.get("returnTo"))
  const requestedClassId = searchParams.get("classId") ?? "all"
  const requestedSectionId = searchParams.get("sectionId") ?? "all"
  const requestedStatusParam = searchParams.get("status")
  const requestedStatus =
    requestedStatusParam === "OPEN" ||
    requestedStatusParam === "SUBMITTED" ||
    requestedStatusParam === "VERIFIED"
      ? requestedStatusParam
      : "all"
  const requestedDateFrom = searchParams.get("dateFrom") ?? ""
  const requestedDateTo = searchParams.get("dateTo") ?? requestedDateFrom

  const [classId, setClassId] = useState(requestedClassId)
  const [sectionId, setSectionId] = useState(requestedSectionId)
  const [status, setStatus] = useState(requestedStatus)
  const [dateFilter, setDateFilter] = useState(
    requestedDateFrom ? { from: requestedDateFrom, to: requestedDateTo } : null,
  )
  const [openDialog, setOpenDialog] = useState(false)
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)

  const { data: meta } = useQuery({
    queryKey: ["students", "meta"],
    queryFn: () => studentsService.meta(),
  })
  const classes = meta?.classes ?? []
  const sections = classes.find((cls) => cls.id === classId)?.sections ?? []

  const registersQuery = useAttendanceRegisters(
    {
      academicSessionId: sessionId,
      classId: classId === "all" ? undefined : classId,
      sectionId: sectionId === "all" ? undefined : sectionId,
      status: status === "all" ? undefined : (status as AttendanceRegisterStatus),
      dateFrom: dateFilter?.from,
      dateTo: dateFilter?.to,
    },
    Boolean(sessionId),
  )

  const submitMutation = useSubmitAttendanceRegister()
  const verifyMutation = useVerifyAttendanceRegister()
  const items = registersQuery.data?.items ?? []
  const isActionPending = submitMutation.isPending || verifyMutation.isPending

  const className = (id: string) => classes.find((cls) => cls.id === id)?.name ?? "Class"
  const sectionName = (register: AttendanceRegisterDetail) => {
    if (!register.sectionId) return "Whole class"
    const cls = classes.find((item) => item.id === register.classId)
    return cls?.sections.find((section) => section.id === register.sectionId)?.name ?? "Section"
  }

  const confirmAction = () => {
    if (!pendingAction) return
    const { register, action } = pendingAction
    const onSuccess = () => {
      setPendingAction(null)
      if (returnTo) navigate(returnTo)
    }
    if (action === "submit") {
      submitMutation.mutate(register.id, { onSuccess })
    } else {
      verifyMutation.mutate(register.id, { onSuccess })
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Attendance registers</CardTitle>
            <CardDescription>
              A register is verified only when every expected student has one definitive record.
              Verified dates count toward attendance validity.
            </CardDescription>
          </div>
          {canUpdate && (
            <Button type="button" size="sm" onClick={() => setOpenDialog(true)}>
              Open register
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="register-filter-class">Class</Label>
            <Select
              value={classId}
              onValueChange={(value) => {
                setClassId(value)
                setSectionId("all")
              }}
            >
              <SelectTrigger id="register-filter-class" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All classes</SelectItem>
                {classes.map((cls) => (
                  <SelectItem key={cls.id} value={cls.id}>
                    {cls.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="register-filter-section">Section</Label>
            <Select value={sectionId} onValueChange={setSectionId}>
              <SelectTrigger id="register-filter-section" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All sections</SelectItem>
                {sections.map((section) => (
                  <SelectItem key={section.id} value={section.id}>
                    {section.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="register-filter-status">Status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger id="register-filter-status" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="OPEN">Open</SelectItem>
                <SelectItem value="SUBMITTED">Submitted</SelectItem>
                <SelectItem value="VERIFIED">Verified</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {dateFilter && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
            <span>
              Showing registers for{" "}
              {dateFilter.from === dateFilter.to
                ? formatCalendarDate(dateFilter.from)
                : `${formatCalendarDate(dateFilter.from)} to ${formatCalendarDate(dateFilter.to)}`}{" "}
              only.
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setDateFilter(null)}
            >
              Show all dates
            </Button>
          </div>
        )}

        {registersQuery.isPending && (
          <p className="text-sm text-muted-foreground">Loading attendance registers…</p>
        )}

        {!registersQuery.isPending && registersQuery.isError && (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-10 text-center">
            <p className="text-sm text-muted-foreground">Could not load attendance registers.</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void registersQuery.refetch()}
            >
              Try again
            </Button>
          </div>
        )}

        {!registersQuery.isPending && !registersQuery.isError && items.length === 0 && (
          <div className="flex flex-col items-center gap-1 rounded-lg border border-dashed py-10 text-center">
            <p className="text-sm font-medium text-foreground">No attendance registers</p>
            <p className="text-sm text-muted-foreground">
              {canUpdate
                ? "Open a register for a class and date to start tracking completeness."
                : "No registers have been opened for this session yet."}
            </p>
          </div>
        )}

        {!registersQuery.isPending && !registersQuery.isError && items.length > 0 && (
          <ul className="divide-y">
            {items.map((register) => (
              <li
                key={register.id}
                className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-foreground tabular-nums">
                      {formatCalendarDate(register.date)}
                    </span>
                    <Badge variant="secondary" className={STATUS_STYLES[register.status]}>
                      {STATUS_LABEL[register.status]}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {className(register.classId)} · {sectionName(register)} ·{" "}
                    {register.expectedCount} expected
                  </p>
                </div>
                {canUpdate && register.status !== "VERIFIED" && (
                  <div className="flex shrink-0 items-center gap-2">
                    {register.status === "OPEN" && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setPendingAction({ register, action: "submit" })}
                      >
                        Submit
                      </Button>
                    )}
                    {register.status === "SUBMITTED" && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setPendingAction({ register, action: "verify" })}
                      >
                        Verify
                      </Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <OpenRegisterDialog
        open={openDialog}
        onOpenChange={setOpenDialog}
        sessionId={sessionId}
        classes={classes}
        defaultClassId={classId !== "all" ? classId : undefined}
        defaultSectionId={sectionId !== "all" ? sectionId : undefined}
        defaultDate={
          dateFilter && dateFilter.from === dateFilter.to ? dateFilter.from : undefined
        }
        onSuccess={() => {
          if (returnTo) navigate(returnTo)
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingAction)}
        onOpenChange={(open) => {
          if (!open) setPendingAction(null)
        }}
        title={
          pendingAction?.action === "verify" ? "Verify attendance register?" : "Submit attendance register?"
        }
        description={
          pendingAction?.action === "verify"
            ? "Verification succeeds only when every expected student has one PRESENT, ABSENT, or LATE record for this date."
            : "Submit this register for verification. Submitted registers reject further attendance edits."
        }
        confirmLabel={pendingAction?.action === "verify" ? "Verify register" : "Submit register"}
        pendingLabel={pendingAction?.action === "verify" ? "Verifying…" : "Submitting…"}
        isPending={isActionPending}
        onConfirm={confirmAction}
      />
    </Card>
  )
}
