import { useState } from "react"
import { ChevronLeft, ChevronRight, Search } from "lucide-react"
import { PageContainer } from "@/components/layout/PageContainer"
import { PageHeader } from "@/components/layout/PageHeader"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useGateScans } from "@/hooks/useGate"
import type { GateScanListItem, GateScanResult } from "@/types/gate"

const PAGE_SIZE = 20

function todayLocalDate(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const day = String(now.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function resultLabel(item: GateScanListItem): string {
  switch (item.result) {
    case "ACCEPTED":
      return item.direction === "ENTRY" ? "Entry" : item.direction === "EXIT" ? "Exit" : "Accepted"
    case "DUPLICATE":
      return "Duplicate"
    case "OUTSIDE_WINDOW":
      return "Outside window"
    case "NON_SCHOOL_DAY":
      return "Non-school day"
    case "UNKNOWN_CARD":
      return "Unknown card"
    case "REVOKED_CARD":
      return "Cancelled card"
    case "INACTIVE_STUDENT":
      return "Inactive student"
  }
}

function resultVariant(result: GateScanResult): "default" | "secondary" | "destructive" | "outline" {
  if (result === "ACCEPTED") return "default"
  if (result === "REVOKED_CARD" || result === "INACTIVE_STUDENT" || result === "UNKNOWN_CARD") {
    return "destructive"
  }
  if (result === "DUPLICATE") return "outline"
  return "secondary"
}

export function GateScansPage() {
  const [date, setDate] = useState(todayLocalDate())
  const [searchInput, setSearchInput] = useState("")
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)

  const scansQuery = useGateScans({
    date: date || undefined,
    search: search || undefined,
    page,
    pageSize: PAGE_SIZE,
  })

  const items = scansQuery.data?.items ?? []
  const pagination = scansQuery.data?.pagination

  const applySearch = () => {
    setSearch(searchInput.trim())
    setPage(1)
  }

  return (
    <PageContainer>
      <PageHeader
        title="Gate Scans"
        description="Review every QR card scan at the gate, including entry, exit and rejected scans."
      />

      <section className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="gate-scans-date">
            Date
          </label>
          <Input
            id="gate-scans-date"
            type="date"
            value={date}
            onChange={(event) => {
              setDate(event.target.value)
              setPage(1)
            }}
            className="h-8 w-[160px]"
          />
        </div>
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            applySearch()
          }}
        >
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-muted-foreground" htmlFor="gate-scans-search">
              Student or card
            </label>
            <Input
              id="gate-scans-search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Name, admission no. or card no."
              className="h-8 w-[240px]"
            />
          </div>
          <Button type="submit" variant="outline" size="sm">
            <Search className="size-3.5" aria-hidden="true" />
            Search
          </Button>
        </form>
      </section>

      {scansQuery.isPending && (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          Loading gate scans…
        </p>
      )}

      {scansQuery.isError && (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-8 text-center">
          <p className="text-sm text-muted-foreground">Could not load gate scans.</p>
          <Button variant="outline" size="sm" onClick={() => void scansQuery.refetch()}>
            Try again
          </Button>
        </div>
      )}

      {scansQuery.data && items.length === 0 && (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          No gate scans found for these filters.
        </p>
      )}

      {scansQuery.data && items.length > 0 && (
        <section className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="p-3 font-medium">Time</th>
                <th className="p-3 font-medium">Student</th>
                <th className="p-3 font-medium">Card</th>
                <th className="p-3 font-medium">Result</th>
                <th className="p-3 font-medium">Direction</th>
                <th className="p-3 font-medium">Attendance</th>
                <th className="p-3 font-medium">Device</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-b last:border-b-0">
                  <td className="p-3 font-mono text-xs">
                    {item.gateDate} {item.gateTime}
                  </td>
                  <td className="p-3">
                    {item.student ? (
                      <div>
                        <p className="font-medium">{item.student.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {item.student.admissionNumber}
                        </p>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="p-3 font-mono text-xs">{item.cardNumber ?? "—"}</td>
                  <td className="p-3">
                    <Badge variant={resultVariant(item.result)}>{resultLabel(item)}</Badge>
                  </td>
                  <td className="p-3">
                    {item.direction === "NONE" ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <Badge variant={item.direction === "ENTRY" ? "default" : "secondary"}>
                        {item.direction === "ENTRY" ? "Entry" : "Exit"}
                      </Badge>
                    )}
                  </td>
                  <td className="p-3">
                    {item.attendanceStatus ? (
                      <Badge variant={item.attendanceStatus === "LATE" ? "secondary" : "default"}>
                        {item.attendanceStatus}
                      </Badge>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="p-3 text-xs text-muted-foreground">{item.deviceName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {pagination && pagination.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p className="text-muted-foreground">
            Page {pagination.page} of {pagination.totalPages} · {pagination.total} scan(s)
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              <ChevronLeft className="size-3.5" aria-hidden="true" />
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((current) => current + 1)}
            >
              Next
              <ChevronRight className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </PageContainer>
  )
}
