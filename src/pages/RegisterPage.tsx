import { useEffect, useState } from "react"
import type { FormEvent } from "react"
import { Link, Navigate, useNavigate } from "react-router-dom"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/auth/useAuth"
import { defaultLandingPath } from "@/auth/routing"
import { branding } from "@/config/branding"
import { ApiClientError } from "@/lib/apiClient"
import { validateRegisterForm, type RegisterFormErrors, type RegisterFormValue } from "@/lib/registerRules"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PasswordInput } from "@/components/ui/password-input"

const INITIAL_FORM: RegisterFormValue = {
  name: "",
  schoolName: "",
  email: "",
  password: "",
  confirmPassword: "",
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return <p className="text-xs font-medium text-destructive">{message}</p>
}

export default function RegisterPage() {
  const { user, isLoading, signUp } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState<RegisterFormValue>(INITIAL_FORM)
  const [fieldErrors, setFieldErrors] = useState<RegisterFormErrors>({})
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    document.title = branding.schoolName
  }, [])

  if (!isLoading && user) {
    return <Navigate to={defaultLandingPath(user)} replace />
  }

  const update = (field: keyof RegisterFormValue, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage(null)

    const errors = validateRegisterForm(form)
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return

    setSubmitting(true)
    try {
      const signedIn = await signUp({
        name: form.name.trim(),
        schoolName: form.schoolName.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
      })
      toast.success("School account created", {
        description: "Welcome! Your school space is ready.",
      })
      navigate(defaultLandingPath(signedIn), { replace: true })
    } catch (error) {
      const message =
        error instanceof ApiClientError && error.message
          ? error.message
          : "Unable to create the school account. Please try again."
      setErrorMessage(message)
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-muted px-4 py-10">
      <Card className="w-full max-w-md">
        <CardHeader className="items-center gap-3 pb-2 text-center">
          <div className="flex size-11 items-center justify-center rounded-xl bg-primary text-base font-semibold text-primary-foreground shadow-card">
            {branding.schoolInitials}
          </div>
          <div className="space-y-1">
            <CardTitle className="text-xl">Create your school account</CardTitle>
            <CardDescription>
              Start with a clean, empty school space. You become the school administrator.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="name">Your name</Label>
              <Input
                id="name"
                name="name"
                autoComplete="name"
                placeholder="e.g. Ayesha Khan"
                value={form.name}
                onChange={(event) => update("name", event.target.value)}
                aria-invalid={Boolean(fieldErrors.name)}
              />
              <FieldError message={fieldErrors.name} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="schoolName">School name</Label>
              <Input
                id="schoolName"
                name="schoolName"
                autoComplete="organization"
                placeholder="e.g. Green Valley Public School"
                value={form.schoolName}
                onChange={(event) => update("schoolName", event.target.value)}
                aria-invalid={Boolean(fieldErrors.schoolName)}
              />
              <FieldError message={fieldErrors.schoolName} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@school.edu"
                value={form.email}
                onChange={(event) => update("email", event.target.value)}
                aria-invalid={Boolean(fieldErrors.email)}
              />
              <FieldError message={fieldErrors.email} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <PasswordInput
                id="password"
                name="password"
                autoComplete="new-password"
                placeholder="At least 8 characters"
                value={form.password}
                onChange={(event) => update("password", event.target.value)}
                aria-invalid={Boolean(fieldErrors.password)}
              />
              <FieldError message={fieldErrors.password} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirmPassword">Confirm password</Label>
              <PasswordInput
                id="confirmPassword"
                name="confirmPassword"
                autoComplete="new-password"
                value={form.confirmPassword}
                onChange={(event) => update("confirmPassword", event.target.value)}
                aria-invalid={Boolean(fieldErrors.confirmPassword)}
              />
              <FieldError message={fieldErrors.confirmPassword} />
            </div>
            {errorMessage && (
              <p
                role="alert"
                className="rounded-lg bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
              >
                {errorMessage}
              </p>
            )}
            <Button type="submit" size="lg" className="w-full" disabled={submitting || isLoading}>
              {submitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Creating your school…
                </>
              ) : (
                "Create school account"
              )}
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              Already have an account?{" "}
              <Link to="/login" className="font-medium text-primary hover:underline">
                Sign in
              </Link>
            </p>
            <p className="text-center text-xs text-muted-foreground">
              <Link to="/" className="hover:text-foreground hover:underline">
                Back to home
              </Link>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
