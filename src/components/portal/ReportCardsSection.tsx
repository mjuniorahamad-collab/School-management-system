import { Download } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { usePortalReportCards } from "@/hooks/usePortal"
import { API_BASE_URL } from "@/lib/apiClient"
import { formatFullDate, formatPercentString } from "@/lib/format"
import { reportCardSubjectOutcomeLabel } from "@/lib/reportCardStatus"
import { buildPortalReportCardArchiveUrl } from "@/services/portalService"
import type { PortalReportCardView } from "@/types/portal"

function ResultBadge({ result }: { result: PortalReportCardView["overallResult"] }) {
  if (result === "PASS") {
    return (
      <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
        Pass
      </Badge>
    )
  }
  if (result === "FAIL") {
    return (
      <Badge variant="outline" className="bg-destructive/10 text-destructive">
        Fail
      </Badge>
    )
  }
  return (
    <Badge variant="outline" className="bg-muted text-muted-foreground">
      {result ? result.toLowerCase().replace(/_/g, " ") : "Pending"}
    </Badge>
  )
}

function ReportCardCard({ studentId, card }: { studentId: string; card: PortalReportCardView }) {
  const subjects = card.snapshotV2?.subjects ?? []
  const placement = [card.className, card.sectionName ? `Section ${card.sectionName}` : null]
    .filter(Boolean)
    .join(" · ")

  return (
    <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      <div className="flex flex-col gap-2 border-b px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm font-medium text-foreground">
            Annual Report Card · Version {card.version}
          </p>
          <p className="text-xs text-muted-foreground">
            {card.sessionName}
            {placement ? ` · ${placement}` : ""}
            {card.issuedAt ? ` · Issued ${formatFullDate(card.issuedAt)}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {card.overallPercentage !== null && (
            <span className="text-sm font-semibold tabular-nums text-foreground">
              {formatPercentString(String(card.overallPercentage))}
            </span>
          )}
          <ResultBadge result={card.overallResult} />
        </div>
      </div>

      {subjects.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs font-medium text-muted-foreground uppercase">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">Subject</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">%</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Grade</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {subjects.map((subject) => (
                <tr key={subject.subjectId} className="transition-colors hover:bg-muted/40">
                  <td className="px-4 py-3 font-medium text-foreground">{subject.subjectName}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                    {formatPercentString(subject.percentage)}
                  </td>
                  <td className="px-4 py-3">{subject.grade ?? "—"}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {reportCardSubjectOutcomeLabel(subject.outcome)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        {card.hasArchive ? (
          <Button variant="outline" size="sm" asChild>
            <a
              href={`${API_BASE_URL}${buildPortalReportCardArchiveUrl(studentId, card.id)}`}
              download
            >
              <Download className="size-4" aria-hidden="true" />
              Download PDF
            </a>
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">
            No archived PDF is available for this report card.
          </p>
        )}
      </div>
    </div>
  )
}

export function ReportCardsSection({ studentId }: { studentId: string }) {
  const { data, isLoading, isError } = usePortalReportCards(studentId)

  if (isLoading) {
    return <div className="h-48 animate-pulse rounded-xl bg-muted" />
  }
  if (isError || !data) {
    return (
      <p className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
        Could not load report cards.
      </p>
    )
  }

  if (data.cards.length === 0) {
    return (
      <p className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
        No report cards have been issued yet.
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>
          {data.student.name} · {data.student.admissionNumber}
        </span>
      </div>
      {data.cards.map((card) => (
        <ReportCardCard key={card.id} studentId={studentId} card={card} />
      ))}
    </div>
  )
}
