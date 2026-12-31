import { describe, expect, it } from "vitest"
import { validateRegisterForm, type RegisterFormValue } from "@/lib/registerRules"

const VALID: RegisterFormValue = {
  name: "Ayesha Khan",
  schoolName: "Green Valley Public School",
  email: "owner@greenvalley.edu",
  password: "green-valley-secret-1",
  confirmPassword: "green-valley-secret-1",
}

describe("validateRegisterForm", () => {
  it("accepts a complete valid form", () => {
    expect(validateRegisterForm(VALID)).toEqual({})
  })

  it("requires name and school name", () => {
    const errors = validateRegisterForm({ ...VALID, name: "   ", schoolName: "" })
    expect(errors.name).toBe("Your name is required")
    expect(errors.schoolName).toBe("School name is required")
  })

  it("rejects a too-short school name", () => {
    expect(validateRegisterForm({ ...VALID, schoolName: "A" }).schoolName).toBe(
      "School name must be at least 2 characters",
    )
  })

  it("rejects an invalid email", () => {
    expect(validateRegisterForm({ ...VALID, email: "not-an-email" }).email).toBe(
      "Enter a valid email address",
    )
  })

  it("requires a password of at least 8 characters", () => {
    expect(validateRegisterForm({ ...VALID, password: "short", confirmPassword: "short" }).password).toBe(
      "Password must be at least 8 characters",
    )
  })

  it("rejects a mismatched confirmation", () => {
    expect(validateRegisterForm({ ...VALID, confirmPassword: "something-else" }).confirmPassword).toBe(
      "Passwords do not match",
    )
  })
})
