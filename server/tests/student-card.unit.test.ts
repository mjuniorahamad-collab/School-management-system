import { describe, expect, it } from "vitest"
import {
  buildCardNumber,
  generateCardToken,
  isCardTokenFormat,
} from "../src/modules/student-cards/student-card.rules.js"

describe("student card token rules", () => {
  it("generates an opaque base64url token of the expected length", () => {
    const token = generateCardToken()
    expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/)
    expect(isCardTokenFormat(token)).toBe(true)
  })

  it("generates a different token every time", () => {
    const tokens = new Set(Array.from({ length: 50 }, () => generateCardToken()))
    expect(tokens.size).toBe(50)
  })

  it("carries no personal data in the token", () => {
    const token = generateCardToken()
    // Only URL-safe random characters; never letters that spell student fields.
    expect(token).not.toMatch(/@|\s|[+=/]/)
    expect(token.length).toBe(32)
  })

  it("builds a short human-readable card number from the token", () => {
    const token = "abcdEFGHijklMNOPqrstUVWX12345678"
    expect(buildCardNumber(token)).toBe("CARD-ABCDEFGH")
    expect(buildCardNumber(token)).toBe(buildCardNumber(token))
  })

  it("rejects malformed tokens", () => {
    expect(isCardTokenFormat("short")).toBe(false)
    expect(isCardTokenFormat("has spaces and is definitely not a token")).toBe(false)
    expect(isCardTokenFormat(`${"a".repeat(31)}!`)).toBe(false)
  })
})
