import { randomBytes } from "node:crypto"

/** Length in bytes of the opaque card token (base64url encodes to 32 chars). */
const CARD_TOKEN_BYTES = 24

/**
 * Generates an opaque, unguessable QR token. The token is the only value placed
 * in the card QR code: no student id, name, phone or other personal data can be
 * read from the code if it is photographed or copied.
 */
export function generateCardToken(): string {
  return randomBytes(CARD_TOKEN_BYTES).toString("base64url")
}

/**
 * Short human-readable card number printed under the QR. Derived from the token
 * so it is unique per token and reveals no student information.
 */
export function buildCardNumber(token: string): string {
  const compact = token.replace(/[^A-Za-z0-9]/g, "").toUpperCase()
  return `CARD-${compact.slice(0, 8)}`
}

/** True when a token looks like one this module generated (for future scan input checks). */
export function isCardTokenFormat(value: string): boolean {
  return /^[A-Za-z0-9_-]{32}$/.test(value)
}
