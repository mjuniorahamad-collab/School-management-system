const DEFAULT_CURRENCY = "INR"

let activeCurrency = DEFAULT_CURRENCY
const currencyListeners = new Set<() => void>()

export function normalizeCurrency(code: string | null | undefined): string {
  const normalized = (code ?? "").trim().toUpperCase()
  return /^[A-Z]{3}$/.test(normalized) ? normalized : DEFAULT_CURRENCY
}

export function getCurrency(): string {
  return activeCurrency
}

export function setCurrency(code: string | null | undefined): void {
  const next = normalizeCurrency(code)
  if (next === activeCurrency) return
  activeCurrency = next
  for (const listener of currencyListeners) listener()
}

export function subscribeCurrency(listener: () => void): () => void {
  currencyListeners.add(listener)
  return () => currencyListeners.delete(listener)
}

function localeForCurrency(code: string): string {
  if (code === "INR") return "en-IN"
  return "en-US"
}

function currencyLabelFor(code: string): string {
  if (code === "INR") return "Rupees"
  if (code === "USD") return "Dollars"
  if (code === "EUR") return "Euros"
  if (code === "GBP") return "Pounds"
  return code
}

function buildCurrencyFormatter(compact: boolean): Intl.NumberFormat {
  return new Intl.NumberFormat(localeForCurrency(activeCurrency), {
    style: "currency",
    currency: activeCurrency,
    ...(compact ? { notation: "compact", maximumFractionDigits: 1 } : { maximumFractionDigits: 0 }),
  })
}

let cachedCurrency = ""
let cachedFormatter: Intl.NumberFormat | null = null
let cachedCompactFormatter: Intl.NumberFormat | null = null

function getFormatter(compact: boolean): Intl.NumberFormat {
  if (cachedCurrency !== activeCurrency) {
    cachedCurrency = activeCurrency
    cachedFormatter = null
    cachedCompactFormatter = null
  }
  if (compact) {
    if (!cachedCompactFormatter) cachedCompactFormatter = buildCurrencyFormatter(true)
    return cachedCompactFormatter
  }
  if (!cachedFormatter) cachedFormatter = buildCurrencyFormatter(false)
  return cachedFormatter
}

const numberFormatter = new Intl.NumberFormat("en-IN")

/** Formats a money value in the tenant's configured currency (INR by default). */
export function formatINR(value: number): string {
  return getFormatter(false).format(value)
}

export function formatNumber(value: number): string {
  return numberFormatter.format(value)
}

export function formatINRCompact(value: number): string {
  return getFormatter(true).format(value)
}

function trimTrailingDecimalZeros(formatted: string): string {
  // Drop meaningless trailing zeros (80.0 → 80) while keeping real precision.
  return formatted.includes(".") ? formatted.replace(/\.?0+$/, "") : formatted
}

/** Formats a number as a percentage value without the suffix (2 decimals max). */
export function formatPercentValue(value: number, fractionDigits = 2): string {
  return trimTrailingDecimalZeros(value.toFixed(fractionDigits))
}

export function formatPercent(value: number, fractionDigits = 2): string {
  return `${formatPercentValue(value, fractionDigits)}%`
}

/**
 * Formats a server decimal percentage string with at most two decimal places
 * and no meaningless trailing zeros. Missing values render as an em-dash.
 */
export function formatPercentString(value: string | null | undefined): string {
  if (value === null || value === undefined || value.trim() === "") return "—"
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return `${value}%`
  return formatPercent(numeric, 2)
}

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
]

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/** Parses a canonical calendar date; returns null for timestamps or invalid months. */
function parseCalendarDate(dateOnly: string): { year: number; month: number; day: number } | null {
  if (!DATE_ONLY_PATTERN.test(dateOnly)) return null
  const parts = dateOnly.split("-")
  const year = Number(parts[0])
  const month = Number(parts[1])
  const day = Number(parts[2])
  if (!year || !month || !day || month < 1 || month > 12) return null
  return { year, month, day }
}

export function formatShortDate(isoDate: string): string {
  const calendar = parseCalendarDate(isoDate)
  if (calendar) return `${calendar.day} ${MONTHS_SHORT[calendar.month - 1]}`
  const date = new Date(isoDate)
  return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`
}

export function formatDateDay(isoDate: string): string {
  const calendar = parseCalendarDate(isoDate)
  if (calendar) return String(calendar.day).padStart(2, "0")
  return String(new Date(isoDate).getDate()).padStart(2, "0")
}

export function formatDateMonth(isoDate: string): string {
  const calendar = parseCalendarDate(isoDate)
  if (calendar) return MONTHS_SHORT[calendar.month - 1]
  return MONTHS_SHORT[new Date(isoDate).getMonth()]
}

export function formatFullDate(isoDate: string): string {
  // Canonical date-only values are calendar dates, not UTC instants. Format
  // them directly so a negative UTC-offset timezone cannot shift the day back.
  if (DATE_ONLY_PATTERN.test(isoDate)) return formatCalendarDate(isoDate)
  const date = new Date(isoDate)
  return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`
}

/** Formats a canonical `YYYY-MM-DD` date without local-timezone day shift. */
export function formatCalendarDate(dateOnly: string): string {
  const calendar = parseCalendarDate(dateOnly)
  if (!calendar) return dateOnly
  return `${calendar.day} ${MONTHS_SHORT[calendar.month - 1]} ${calendar.year}`
}

export function formatTime(timeLabel: string): string {
  return timeLabel
}

export function timeAgo(isoDate: string): string {
  const then = new Date(isoDate).getTime()
  const diffSeconds = Math.round((Date.now() - then) / 1000)

  if (diffSeconds < 60) return "Just now"
  const minutes = Math.round(diffSeconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.round(hours / 24)
  if (days === 1) return "Yesterday"
  if (days < 7) return `${days}d ago`
  return formatFullDate(isoDate)
}

export function getInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("")
}

/* ── Amount in words ───────────────────────────────────────────────────────────
 * Pure RENDERING of an authoritative amount for a printed financial document.
 * It performs no arithmetic of its own: it does not round, does not re-derive the
 * figure, and does not touch the payment. The value passed in is the value the
 * server returned and that `formatINR` already prints; this only spells it out.
 *
 * Indian numbering (lakh/crore) because that is the target market of the school
 * fee documents these appear on.
 *
 * The currency label follows the same tenant currency setting as `formatINR`.
 * The number words stay in the Indian lakh/crore system.
 */

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
]

const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"]

/** 0-99. A tens+unit compound is hyphenated: "Twenty-Five", not "Twenty Five". */
function twoDigitWords(value: number): string {
  if (value < 20) return ONES[value]
  const tens = TENS[Math.floor(value / 10)]
  const ones = ONES[value % 10]
  return ones === "" ? tens : `${tens}-${ones}`
}

/** 0-999. */
function threeDigitWords(value: number): string {
  const hundreds = Math.floor(value / 100)
  const rest = value % 100
  const head = hundreds === 0 ? "" : `${ONES[hundreds]} Hundred`
  if (rest === 0) return head
  return head === "" ? twoDigitWords(rest) : `${head} ${twoDigitWords(rest)}`
}

/** "Rupees" → "Rupee" for a single unit, so a ₹1 receipt reads correctly. */
function singularCurrency(label: string): string {
  return label.endsWith("s") ? label.slice(0, -1) : label
}

/**
 * Spells an amount in Indian words, e.g. 125000 → "One Lakh Twenty-Five Thousand".
 * Rounds to the nearest rupee to match `formatINR`'s `maximumFractionDigits: 0`,
 * so the words and the printed figure can never disagree.
 */
export function formatAmountInWords(value: number, currencyLabel?: string): string {
  const labelForWords = currencyLabel ?? currencyLabelFor(activeCurrency)
  if (!Number.isFinite(value)) return `${labelForWords} only`

  const negative = value < 0
  const rounded = Math.abs(Math.round(value))
  const label = rounded === 1 ? singularCurrency(labelForWords) : labelForWords

  if (rounded === 0) return `Zero ${label} only`

  const crore = Math.floor(rounded / 10_000_000)
  const remainderAfterCrore = rounded % 10_000_000
  const lakh = Math.floor(remainderAfterCrore / 100_000)
  const remainderAfterLakh = remainderAfterCrore % 100_000
  const thousand = Math.floor(remainderAfterLakh / 1000)
  const hundred = remainderAfterLakh % 1000

  const parts: string[] = []
  if (crore > 0) parts.push(`${threeDigitWords(crore)} Crore`)
  if (lakh > 0) parts.push(`${twoDigitWords(lakh)} Lakh`)
  if (thousand > 0) parts.push(`${twoDigitWords(thousand)} Thousand`)
  if (hundred > 0) parts.push(threeDigitWords(hundred))

  const words = parts.join(" ")
  return `${negative === true ? "Minus " : ""}${words} ${label} only`
}
