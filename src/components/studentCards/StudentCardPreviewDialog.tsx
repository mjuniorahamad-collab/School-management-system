import { Printer, RotateCcw } from "lucide-react"
import { StudentCardBack, StudentCardFront } from "@/components/studentCards/StudentCardFace"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { BrandingResponse } from "@/types/settings"
import type { StudentCardItem } from "@/types/studentCard"

export function StudentCardPreviewDialog({
  item,
  branding,
  canManage,
  isReissuing,
  onClose,
  onReissue,
  onPrint,
}: {
  item: StudentCardItem | null
  branding: BrandingResponse | undefined
  canManage: boolean
  isReissuing: boolean
  onClose: () => void
  onReissue: () => void
  onPrint: () => void
}) {
  if (!item) return null
  const card = item.card

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-[calc(100vw-2rem)] print:hidden sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{item.name}</DialogTitle>
          <DialogDescription>
            {item.admissionNumber} · ID card preview (front and back)
          </DialogDescription>
        </DialogHeader>

        {card === null ? (
          <p className="text-sm text-muted-foreground">
            This student has no active ID card yet. Create a card first.
          </p>
        ) : (
          <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start sm:justify-center">
            <div className="flex flex-col items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">Front</span>
              <StudentCardFront item={item} branding={branding} />
            </div>
            <div className="flex flex-col items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">Back</span>
              <StudentCardBack item={item} branding={branding} />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
          <Badge variant={card ? "secondary" : "outline"}>
            {card ? card.cardNumber : "No active card"}
          </Badge>
          <div className="flex flex-wrap items-center gap-2">
            {canManage && card && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onReissue}
                disabled={isReissuing}
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                {isReissuing ? "Reissuing…" : "Reissue card"}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              onClick={onPrint}
              disabled={!card || !branding}
            >
              <Printer className="size-3.5" aria-hidden="true" />
              Print card
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
