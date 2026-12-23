import { useEffect, useState } from "react"
import { photoDisplayUrl } from "@/lib/photoUrl"
import { makeQrDataUrl } from "@/lib/qrCode"
import type { BrandingResponse } from "@/types/settings"
import type { StudentCardItem } from "@/types/studentCard"

/** The card-relevant slice of tenant branding. */
type CardBranding = BrandingResponse | undefined

function schoolMonogram(branding: CardBranding): string {
  const source = branding?.schoolShortName || branding?.schoolName || "School"
  const tokens = source.split(/[^A-Za-z0-9]+/).filter(Boolean)
  const compact = tokens.join("")
  if (tokens.length === 1 && compact.length <= 4) return compact.toUpperCase()
  return (tokens.length > 0 ? tokens : ["S"])
    .slice(0, 3)
    .map((token) => token.charAt(0).toUpperCase())
    .join("")
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("")
}

function classSection(item: StudentCardItem): string {
  const cls = item.class ? `Class ${item.class.name}` : "Class —"
  return item.section ? `${cls} · ${item.section.name}` : cls
}

function contactLine(branding: CardBranding): string {
  const parts = [
    branding?.contactPhone,
    branding?.addressLine1,
    branding?.city,
  ].filter((part): part is string => Boolean(part && part.trim() !== ""))
  return parts.join(" · ") || "Return to the school office if found."
}

function CardQrImage({ value }: { value: string }) {
  const [src, setSrc] = useState<string | null>(null)

  /* eslint-disable react-hooks/set-state-in-effect -- Show the placeholder while the async QR image for a new value loads. */
  useEffect(() => {
    let active = true
    setSrc(null)
    void makeQrDataUrl(value)
      .then((url) => {
        if (active) setSrc(url)
      })
      .catch(() => {
        if (active) setSrc(null)
      })
    return () => {
      active = false
    }
  }, [value])
  /* eslint-enable react-hooks/set-state-in-effect */

  if (!src) {
    return <div className="size-full animate-pulse rounded-[1mm] bg-muted" aria-hidden="true" />
  }
  return <img src={src} alt="Student QR code" className="size-full object-contain" />
}

function StudentPhoto({ item }: { item: StudentCardItem }) {
  const src = photoDisplayUrl("students", item.studentId, item.photoUrl)
  if (src) {
    return <img src={src} alt="" className="size-full object-cover" />
  }
  return (
    <span className="text-lg font-semibold text-muted-foreground" aria-hidden="true">
      {initials(item.name)}
    </span>
  )
}

/** Front face of a CR80 student ID card (85.6 mm × 54 mm). */
export function StudentCardFront({
  item,
  branding,
}: {
  item: StudentCardItem
  branding: CardBranding
}) {
  const schoolName = branding?.schoolName || "School Name"
  return (
    <div className="student-card-face flex h-[54mm] w-[85.6mm] shrink-0 overflow-hidden rounded-[3mm] bg-card text-card-foreground ring-1 ring-border">
      <div className="flex w-[13mm] shrink-0 flex-col items-center justify-between bg-primary p-[2mm] text-primary-foreground">
        <span className="text-sm font-bold tracking-tight">{schoolMonogram(branding)}</span>
        <span className="text-xs opacity-80">ID</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-[2mm]">
        <div className="min-w-0">
          <p className="truncate text-sm leading-tight font-semibold">{schoolName}</p>
          {branding?.tagline ? (
            <p className="truncate text-xs leading-tight text-muted-foreground">{branding.tagline}</p>
          ) : null}
        </div>
        <div className="mt-1.5 flex min-h-0 flex-1 gap-2">
          <div className="flex h-[21mm] w-[16mm] shrink-0 items-center justify-center overflow-hidden rounded-[1mm] bg-muted ring-1 ring-border">
            <StudentPhoto item={item} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm leading-tight font-semibold">{item.name}</p>
            <p className="mt-0.5 truncate text-xs">{classSection(item)}</p>
            <dl className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5 text-xs leading-tight">
              <div className="min-w-0">
                <dt className="text-muted-foreground">Adm. No.</dt>
                <dd className="truncate font-medium">{item.admissionNumber}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground">Session</dt>
                <dd className="truncate font-medium">{item.session?.name ?? "—"}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </div>
  )
}

/** Back face of a CR80 student ID card, carrying the opaque QR token. */
export function StudentCardBack({
  item,
  branding,
  qrDataUrl,
}: {
  item: StudentCardItem
  branding: CardBranding
  qrDataUrl?: string
}) {
  const card = item.card
  if (!card) return null
  return (
    <div className="student-card-face flex h-[54mm] w-[85.6mm] shrink-0 flex-col justify-between overflow-hidden rounded-[3mm] bg-card p-[2.5mm] text-card-foreground ring-1 ring-border">
      <p className="truncate text-xs font-semibold">{branding?.schoolName || "School Name"}</p>
      <div className="flex items-center gap-2">
        <div className="flex size-[22mm] shrink-0 items-center justify-center rounded-[1mm] bg-white p-[1mm] ring-1 ring-border">
          {qrDataUrl ? (
            <img src={qrDataUrl} alt={`QR code for ${item.name}`} className="size-full object-contain" />
          ) : (
            <CardQrImage value={card.token} />
          )}
        </div>
        <div className="min-w-0 text-xs leading-snug">
          <p className="font-mono text-xs font-semibold tracking-tight">{card.cardNumber}</p>
          <p className="mt-1">This card is the property of the school.</p>
          <p>If found, please return it to the school office.</p>
        </div>
      </div>
      <p className="truncate text-xs text-muted-foreground">{contactLine(branding)}</p>
    </div>
  )
}
