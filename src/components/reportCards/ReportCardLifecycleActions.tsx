import { useState } from "react"
import { Ban, Download, FileUp, Send, Stamp } from "lucide-react"
import { useAuth } from "@/auth/useAuth"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { AttachReportCardArchiveDialog } from "@/components/reportCards/AttachReportCardArchiveDialog"
import {
  useIssueReportCard,
  usePublishReportCard,
  useVoidReportCard,
} from "@/hooks/useReportCardMutations"
import { API_BASE_URL } from "@/lib/apiClient"
import { canDownloadReportCardArchive } from "@/lib/reportCardLifecycle"
import {
  canAttachReportCardArchive,
  canIssueReportCard,
  canPublishReportCard,
  canVoidReportCard,
} from "@/lib/reportCardStatus"
import { buildReportCardArchiveUrl } from "@/services/reportCardService"
import type { ReportCardDetail } from "@/types/reportCard"

type ConfirmAction = "publish" | "issue"

const CONFIRM_COPY: Record<ConfirmAction, { title: string; description: string; label: string }> = {
  publish: {
    title: "Publish this version?",
    description:
      "Publishing validates the frozen results and moves the report card to pending archive. It cannot be reversed — a new version is required to change the results.",
    label: "Publish",
  },
  issue: {
    title: "Issue this report card?",
    description:
      "Issuing marks this version as the official one and supersedes any previously issued version for this student and session.",
    label: "Issue",
  },
}

/**
 * Lifecycle controls for a single card. Each affordance is gated on BOTH the
 * matching permission and the transition the backend allows from the current
 * status — the server remains authoritative and errors surface as toasts. There
 * is no artifact-metadata endpoint, so the download is offered whenever an
 * archive could exist; the server returns 404 when it does not.
 */
export function ReportCardLifecycleActions({ card }: { card: ReportCardDetail }) {
  const { can } = useAuth()
  const [attachOpen, setAttachOpen] = useState(false)
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null)
  const [voidOpen, setVoidOpen] = useState(false)
  const [voidReason, setVoidReason] = useState("")

  const publishMutation = usePublishReportCard()
  const issueMutation = useIssueReportCard()
  const voidMutation = useVoidReportCard()

  const canPublish = can("report-cards:publish") && canPublishReportCard(card.status)
  const canIssue = can("report-cards:publish") && canIssueReportCard(card.status)
  const canVoid = can("report-cards:publish") && canVoidReportCard(card.status)
  const canAttach = can("report-cards:archive") && canAttachReportCardArchive(card.status)
  const canDownload = can("report-cards:view") && canDownloadReportCardArchive(card.status)

  if (!canPublish && !canIssue && !canVoid && !canAttach && !canDownload) return null

  const isConfirming = publishMutation.isPending || issueMutation.isPending
  const trimmedVoidReason = voidReason.trim()

  const handleVoid = () => {
    if (trimmedVoidReason.length < 3) return
    voidMutation.mutate(
      { id: card.id, reason: trimmedVoidReason },
      {
        onSuccess: () => {
          setVoidOpen(false)
          setVoidReason("")
        },
      },
    )
  }

  const handleConfirm = () => {
    if (confirmAction === "publish") {
      publishMutation.mutate(card.id, { onSuccess: () => setConfirmAction(null) })
    } else if (confirmAction === "issue") {
      issueMutation.mutate(card.id, { onSuccess: () => setConfirmAction(null) })
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Actions</CardTitle>
        <CardDescription data-slot="card-description">
          Draft → pending archive → issued. A new version is required to change frozen results.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {canPublish && (
            <Button onClick={() => setConfirmAction("publish")}>
              <Stamp className="size-4" aria-hidden="true" />
              Publish
            </Button>
          )}

          {canIssue && (
            <Button onClick={() => setConfirmAction("issue")}>
              <Send className="size-4" aria-hidden="true" />
              Issue
            </Button>
          )}

          {canVoid && (
            <Button
              variant="outline"
              className="text-destructive hover:text-destructive"
              onClick={() => setVoidOpen(true)}
            >
              <Ban className="size-4" aria-hidden="true" />
              Void
            </Button>
          )}

          {canAttach && (
            <Button variant="outline" onClick={() => setAttachOpen(true)}>
              <FileUp className="size-4" aria-hidden="true" />
              Attach PDF archive
            </Button>
          )}

          {canDownload && (
            <Button variant="outline" asChild>
              <a href={`${API_BASE_URL}${buildReportCardArchiveUrl(card.id)}`} download>
                <Download className="size-4" aria-hidden="true" />
                Download PDF
              </a>
            </Button>
          )}
        </div>

        <p className="text-xs text-muted-foreground">
          {card.status === "DRAFT" &&
            "Publishing validates the frozen results and moves the card to pending archive."}
          {card.status === "PENDING_ARCHIVE" &&
            "Attach the official PDF, then issue it. Issuing supersedes any previously issued version of this report card."}
          {card.status === "ISSUED" &&
            "This version is issued. Re-attaching replaces the stored artifact; corrections require a new version."}
          {card.status === "SUPERSEDED" &&
            "This version was superseded by a newer one. Its PDF archive remains available for reference."}
          {card.status === "VOID" &&
            "This version is void and is no longer shown in the parent portal. Its PDF archive remains available for reference."}
        </p>
      </CardContent>

      <Dialog open={confirmAction !== null} onOpenChange={(open) => !open && setConfirmAction(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{confirmAction ? CONFIRM_COPY[confirmAction].title : ""}</DialogTitle>
            <DialogDescription>
              {confirmAction ? CONFIRM_COPY[confirmAction].description : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmAction(null)}
              disabled={isConfirming}
            >
              Cancel
            </Button>
            <Button type="button" onClick={handleConfirm} disabled={isConfirming}>
              {isConfirming
                ? confirmAction === "issue"
                  ? "Issuing…"
                  : "Publishing…"
                : confirmAction
                  ? CONFIRM_COPY[confirmAction].label
                  : ""}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={voidOpen} onOpenChange={(open) => !open && setVoidOpen(false)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Void this report card?</DialogTitle>
            <DialogDescription>
              Voiding marks this issued version as cancelled. It is removed from the parent portal,
              but its PDF archive stays available for school records. This cannot be reversed.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="report-card-void-reason" className="text-sm font-medium text-foreground">
              Reason
            </label>
            <Textarea
              id="report-card-void-reason"
              value={voidReason}
              onChange={(event) => setVoidReason(event.target.value)}
              placeholder="Why is this report card being voided?"
              maxLength={500}
            />
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setVoidOpen(false)}
              disabled={voidMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleVoid}
              disabled={voidMutation.isPending || trimmedVoidReason.length < 3}
            >
              {voidMutation.isPending ? "Voiding…" : "Void report card"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AttachReportCardArchiveDialog
        open={attachOpen}
        onOpenChange={setAttachOpen}
        reportCardId={card.id}
      />
    </Card>
  )
}
