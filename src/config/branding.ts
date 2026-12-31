// Neutral, product-level fallback only. Tenant identity always comes from the
// server branding projection (`useBranding`), and this config must never show a
// specific school's name to another school. It is used on public pages that
// have no tenant yet (login, portal activation) and while branding loads.

export const branding = {
  schoolName: "School Management System",
  schoolTagline: "School administration portal",
  schoolInitials: "SMS",
} as const

/**
 * Words that carry no identity in a school's name, so the derived monogram is not
 * dominated by them. "Bright Future International School" must read "BF", not
 * "BFI" or "BFIS".
 */
const MONOGRAM_STOPWORDS = new Set([
  "the",
  "and",
  "of",
  "for",
  "a",
  "an",
  "international",
  "school",
  "academy",
  "college",
  "institute",
  "institution",
  "public",
  "private",
  "senior",
  "primary",
])

/**
 * Derives a deterministic monogram from an explicitly-configured short identity
 * or from the school name. No new branding source is introduced: it only reads
 * values the server already returns. A short single-token identity ("PSA", "BFIS")
 * is taken verbatim because it is already an acronym; anything else falls back to
 * initials of the significant words.
 */
export function deriveSchoolMonogram(shortName: string | null, schoolName: string): string {
  const from = (source: string): string | null => {
    const tokens = source.split(/[^A-Za-z0-9]+/).filter((token) => token !== "")
    if (tokens.length === 0) return null
    const compact = tokens.join("")
    if (tokens.length === 1 && compact.length >= 2 && compact.length <= 4) {
      return compact.toUpperCase()
    }
    const significant = tokens.filter(
      (token) => token.length > 1 && !MONOGRAM_STOPWORDS.has(token.toLowerCase()),
    )
    const initials = (significant.length > 0 ? significant : tokens)
      .slice(0, 3)
      .map((token) => token.charAt(0).toUpperCase())
      .join("")
    return initials === "" ? null : initials
  }

  return from(shortName ?? "") ?? from(schoolName) ?? branding.schoolInitials
}
