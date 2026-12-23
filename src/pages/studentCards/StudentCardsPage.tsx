import { useEffect, useMemo, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { ChevronLeft, ChevronRight, CreditCard, Plus, Printer, RotateCcw, Search } from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/auth/useAuth"
import { PageContainer } from "@/components/layout/PageContainer"
import { PageHeader } from "@/components/layout/PageHeader"
import { PersonAvatar } from "@/components/shared/PersonAvatar"
import { StudentCardPreviewDialog } from "@/components/studentCards/StudentCardPreviewDialog"
import { StudentCardPrintDocument } from "@/components/studentCards/StudentCardPrintDocument"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useAcademicSessions } from "@/hooks/useAcademicSessions"
import { useBranding } from "@/hooks/useBranding"
import { useClassesOptions, useSections } from "@/hooks/useSections"
import {
  useBatchIssueStudentCards,
  useIssueStudentCard,
  useReissueStudentCard,
  useStudentCards,
} from "@/hooks/useStudentCards"
import { printDocument } from "@/lib/print"
import { photoDisplayUrl } from "@/lib/photoUrl"
import { makeQrDataUrl } from "@/lib/qrCode"
import type { PrintableStudentCard, StudentCardDto, StudentCardItem } from "@/types/studentCard"

const PAGE_SIZE = 20

function readParam(searchParams: URLSearchParams, key: string): string {
  return searchParams.get(key) ?? ""
}

function hasCard(item: StudentCardItem): item is StudentCardItem & { card: StudentCardDto } {
  return item.card !== null
}

export function StudentCardsPage() {
  const { can } = useAuth()
  const { data: branding } = useBranding()
  const canManage = can("students:update")
  const [searchParams, setSearchParams] = useSearchParams()

  const sessionsQuery = useAcademicSessions({})
  const classesQuery = useClassesOptions()
  const sectionsQuery = useSections({})

  const sessions = sessionsQuery.data?.items ?? []
  const defaultSessionId =
    sessions.find((session) => session.status === "ACTIVE")?.id ?? sessions[0]?.id ?? ""
  const sessionId = readParam(searchParams, "session") || defaultSessionId
  const classId = readParam(searchParams, "class")
  const sectionId = readParam(searchParams, "section")
  const search = readParam(searchParams, "search")
  const page = Math.max(1, Number(readParam(searchParams, "page")) || 1)

  const classes = classesQuery.data?.items ?? []
  const allSections = sectionsQuery.data?.items ?? []
  const classSections = allSections.filter((section) => section.classId === classId)

  const cardsQuery = useStudentCards({
    page,
    pageSize: PAGE_SIZE,
    search: search || undefined,
    sessionId: sessionId || undefined,
    classId: classId || undefined,
    sectionId: sectionId || undefined,
  })

  const items = cardsQuery.data?.items ?? []
  const pagination = cardsQuery.data?.pagination

  const issueMutation = useIssueStudentCard()
  const reissueMutation = useReissueStudentCard()
  const batchIssueMutation = useBatchIssueStudentCards()

  const [searchInput, setSearchInput] = useState(search)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [previewStudentId, setPreviewStudentId] = useState<string | null>(null)
  const [printItems, setPrintItems] = useState<PrintableStudentCard[]>([])

  /* eslint-disable react-hooks/set-state-in-effect -- Keep the search input and selection in sync with URL filters. */
  useEffect(() => {
    setSearchInput(search)
  }, [search])

  // Clear selection when the visible page/filter changes.
  useEffect(() => {
    setSelected(new Set())
  }, [page, sessionId, classId, sectionId, search])
  /* eslint-enable react-hooks/set-state-in-effect */

  // Printing is deferred to an animation frame so the print sheet has committed
  // to the DOM before window.print() runs.
  useEffect(() => {
    if (printItems.length === 0) return
    const frame = requestAnimationFrame(() => {
      printDocument({ title: "Student ID Cards", orientation: "portrait" })
    })
    return () => cancelAnimationFrame(frame)
  }, [printItems])

  const selectedItems = useMemo(
    () => items.filter((item) => selected.has(item.studentId)),
    [items, selected],
  )
  const selectedMissing = selectedItems.filter((item) => item.card === null)
  const previewItem = items.find((item) => item.studentId === previewStudentId) ?? null

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    next.delete("page")
    setSearchParams(next, { replace: true })
  }

  const handleClassChange = (id: string) => {
    const next = new URLSearchParams(searchParams)
    if (id) next.set("class", id)
    else next.delete("class")
    next.delete("section")
    next.delete("page")
    setSearchParams(next, { replace: true })
  }

  const goToPage = (nextPage: number) => {
    const next = new URLSearchParams(searchParams)
    next.set("page", String(nextPage))
    setSearchParams(next, { replace: true })
  }

  const toggleSelected = (studentId: string) => {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(studentId)) next.delete(studentId)
      else next.add(studentId)
      return next
    })
  }

  const allOnPageSelected = items.length > 0 && items.every((item) => selected.has(item.studentId))
  const toggleAllOnPage = () => {
    setSelected((current) => {
      if (allOnPageSelected) {
        const next = new Set(current)
        for (const item of items) next.delete(item.studentId)
        return next
      }
      const next = new Set(current)
      for (const item of items) next.add(item.studentId)
      return next
    })
  }

  const handlePrint = async (targets: StudentCardItem[]) => {
    const printable = targets.filter(hasCard)
    if (printable.length === 0) {
      toast.error("No active card to print", { description: "Create the card first." })
      return
    }
    try {
      const prepared: PrintableStudentCard[] = await Promise.all(
        printable.map(async (item) => ({
          ...item,
          card: item.card,
          qrDataUrl: await makeQrDataUrl(item.card.token),
        })),
      )
      setPrintItems(prepared)
    } catch {
      toast.error("Could not prepare QR codes for printing")
    }
  }

  return (
    <PageContainer>
      <div className="flex flex-col gap-4 print:hidden">
        <PageHeader
          title="Student ID Cards"
          description="Preview, create and print student ID cards. Each card QR carries only an opaque token."
        />

        <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-card p-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-muted-foreground" htmlFor="card-session">
              Session
            </label>
            <Select
              value={sessionId || "all"}
              onValueChange={(value) => setParam("session", value === "all" ? "" : value)}
            >
              <SelectTrigger id="card-session" size="sm" className="w-[180px]">
                <SelectValue placeholder="All sessions" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All sessions</SelectItem>
                {sessions.map((session) => (
                  <SelectItem key={session.id} value={session.id}>
                    {session.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-muted-foreground" htmlFor="card-class">
              Class
            </label>
            <Select value={classId || "all"} onValueChange={(value) => handleClassChange(value === "all" ? "" : value)}>
              <SelectTrigger id="card-class" size="sm" className="w-[160px]">
                <SelectValue placeholder="All classes" />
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

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-muted-foreground" htmlFor="card-section">
              Section
            </label>
            <Select
              value={sectionId || "all"}
              onValueChange={(value) => setParam("section", value === "all" ? "" : value)}
              disabled={!classId}
            >
              <SelectTrigger id="card-section" size="sm" className="w-[150px]">
                <SelectValue placeholder="All sections" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All sections</SelectItem>
                {classSections.map((section) => (
                  <SelectItem key={section.id} value={section.id}>
                    {section.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <form
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              setParam("search", searchInput.trim())
            }}
          >
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="card-search">
                Search
              </label>
              <Input
                id="card-search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Name or admission no."
                className="h-7 w-[200px]"
              />
            </div>
            <Button type="submit" variant="outline" size="sm">
              <Search className="size-3.5" aria-hidden="true" />
              Search
            </Button>
          </form>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={allOnPageSelected}
              onChange={toggleAllOnPage}
              disabled={items.length === 0}
              aria-label="Select all students on this page"
            />
            Select all on page
            {selected.size > 0 ? ` · ${selected.size} selected` : ""}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!canManage || selected.size === 0 || batchIssueMutation.isPending}
              onClick={() => batchIssueMutation.mutate([...selected])}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              {batchIssueMutation.isPending ? "Creating…" : "Create selected cards"}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={
                selected.size === 0 || selectedMissing.length > 0 || !branding
              }
              onClick={() => void handlePrint(selectedItems)}
              title={
                selectedMissing.length > 0
                  ? "Create cards for the selected students first"
                  : undefined
              }
            >
              <Printer className="size-3.5" aria-hidden="true" />
              Print selected
            </Button>
          </div>
        </div>

        {selected.size > 0 && selectedMissing.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {selectedMissing.length} selected student(s) have no active card yet. Create their cards
            first, then print.
          </p>
        )}

        {cardsQuery.isPending && (
          <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            Loading students…
          </p>
        )}

        {cardsQuery.isError && (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-8 text-center">
            <p className="text-sm text-muted-foreground">Could not load students.</p>
            <Button variant="outline" size="sm" onClick={() => void cardsQuery.refetch()}>
              Try again
            </Button>
          </div>
        )}

        {!cardsQuery.isPending && !cardsQuery.isError && items.length === 0 && (
          <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            No active students match these filters.
          </p>
        )}

        {items.length > 0 && (
          <div className="overflow-hidden rounded-lg border bg-card">
            {items.map((item) => {
              const card = item.card
              return (
                <div
                  key={item.studentId}
                  className="flex flex-wrap items-center gap-3 border-b p-3 last:border-b-0"
                >
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={selected.has(item.studentId)}
                    onChange={() => toggleSelected(item.studentId)}
                    aria-label={`Select ${item.name}`}
                  />
                  <PersonAvatar
                    name={item.name}
                    photoUrl={photoDisplayUrl("students", item.studentId, item.photoUrl)}
                    className="size-9 text-xs"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{item.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {item.admissionNumber}
                      {item.class ? ` · Class ${item.class.name}` : ""}
                      {item.section ? `-${item.section.name}` : ""}
                    </p>
                  </div>
                  <Badge variant={card ? "secondary" : "outline"} className="font-mono text-xs">
                    {card ? card.cardNumber : "No card"}
                  </Badge>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!card}
                      onClick={() => setPreviewStudentId(item.studentId)}
                    >
                      <CreditCard className="size-3.5" aria-hidden="true" />
                      Preview
                    </Button>
                    {canManage && card === null && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={issueMutation.isPending}
                        onClick={() => issueMutation.mutate(item.studentId)}
                      >
                        <Plus className="size-3.5" aria-hidden="true" />
                        Create card
                      </Button>
                    )}
                    {canManage && card !== null && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={reissueMutation.isPending}
                        onClick={() => reissueMutation.mutate(item.studentId)}
                      >
                        <RotateCcw className="size-3.5" aria-hidden="true" />
                        Reissue
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {pagination && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between gap-3 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => goToPage(page - 1)}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              Previous
            </Button>
            <p className="text-sm text-muted-foreground">
              Page {page} of {pagination.totalPages} · {pagination.total} student(s)
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= pagination.totalPages}
              onClick={() => goToPage(page + 1)}
            >
              Next
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>

      <StudentCardPreviewDialog
        item={previewItem}
        branding={branding}
        canManage={canManage}
        isReissuing={reissueMutation.isPending}
        onClose={() => setPreviewStudentId(null)}
        onReissue={() => {
          if (previewItem) reissueMutation.mutate(previewItem.studentId)
        }}
        onPrint={() => {
          if (previewItem) void handlePrint([previewItem])
        }}
      />

      {printItems.length > 0 && <StudentCardPrintDocument items={printItems} />}
    </PageContainer>
  )
}
