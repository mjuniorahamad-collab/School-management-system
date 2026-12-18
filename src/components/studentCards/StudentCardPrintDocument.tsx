import { StudentCardBack, StudentCardFront } from "@/components/studentCards/StudentCardFace"
import { useBranding } from "@/hooks/useBranding"
import { PRINT_ONLY } from "@/lib/print"
import type { PrintableStudentCard } from "@/types/studentCard"

/**
 * Print-format sheet for student ID cards.
 *
 * Layout: fronts first, then backs, each on its own page(s) at the exact CR80
 * size (85.6 mm × 54 mm two-up on A4). The QRs arrive pre-rendered in the items
 * so the sheet is complete before printDocument() opens the dialog.
 */
export function StudentCardPrintDocument({ items }: { items: PrintableStudentCard[] }) {
  const { data: branding } = useBranding()
  if (!branding) return null

  return (
    <div className={PRINT_ONLY} data-print-card-sheet>
      <div className="print-card-sheet-face">
        <div className="print-card-sheet">
          {items.map((item) => (
            <div key={`${item.studentId}-front`} className="print-card-sheet-item">
              <StudentCardFront item={item} branding={branding} />
            </div>
          ))}
        </div>
      </div>
      <div className="print-card-sheet-face">
        <div className="print-card-sheet">
          {items.map((item) => (
            <div key={`${item.studentId}-back`} className="print-card-sheet-item">
              <StudentCardBack item={item} branding={branding} qrDataUrl={item.qrDataUrl} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
