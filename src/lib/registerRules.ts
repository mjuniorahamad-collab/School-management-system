// Client-side validation for the public school sign-up form. Mirrors the
// backend `registerSchoolSchema` so the user gets fast feedback; the server
// remains authoritative.

export interface RegisterFormValue {
  name: string
  schoolName: string
  email: string
  password: string
  confirmPassword: string
}

export type RegisterField = keyof RegisterFormValue

export interface RegisterFormErrors {
  name?: string
  schoolName?: string
  email?: string
  password?: string
  confirmPassword?: string
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function validateRegisterForm(value: RegisterFormValue): RegisterFormErrors {
  const errors: RegisterFormErrors = {}

  const name = value.name.trim()
  if (!name) errors.name = "Your name is required"
  else if (name.length > 150) errors.name = "Name must be 150 characters or fewer"

  const schoolName = value.schoolName.trim()
  if (!schoolName) errors.schoolName = "School name is required"
  else if (schoolName.length < 2) errors.schoolName = "School name must be at least 2 characters"
  else if (schoolName.length > 150) errors.schoolName = "School name must be 150 characters or fewer"

  const email = value.email.trim()
  if (!email) errors.email = "Email is required"
  else if (!EMAIL_PATTERN.test(email)) errors.email = "Enter a valid email address"
  else if (email.length > 254) errors.email = "Email must be 254 characters or fewer"

  if (!value.password) errors.password = "Password is required"
  else if (value.password.length < 8) errors.password = "Password must be at least 8 characters"
  else if (value.password.length > 200) errors.password = "Password must be 200 characters or fewer"

  if (!value.confirmPassword) errors.confirmPassword = "Confirm your password"
  else if (value.confirmPassword !== value.password) errors.confirmPassword = "Passwords do not match"

  return errors
}
