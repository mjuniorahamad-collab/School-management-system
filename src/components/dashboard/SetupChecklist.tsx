import { Link } from "react-router-dom"
import { ArrowRight, CheckCircle2, Circle } from "lucide-react"
import { useAuth } from "@/auth/useAuth"
import { useDashboardStats } from "@/hooks/useDashboardData"
import { Button } from "@/components/ui/button"

interface ChecklistStep {
  id: string
  label: string
  description: string
  to: string
  requiredPermission: string
  done: boolean
}

function numericStat(stats: { id: string; value: string }[] | undefined, id: string): number {
  const raw = stats?.find((stat) => stat.id === id)?.value ?? "0"
  const parsed = Number(raw.replace(/[^0-9]/g, ""))
  return Number.isFinite(parsed) ? parsed : 0
}

/**
 * A short setup checklist for a brand-new school. It only appears while the
 * school has no classes, teachers or students yet, so established schools
 * never see it. Class/teacher/student steps tick themselves off from the
 * dashboard counts; the remaining steps hide once the school is in use.
 */
export function SetupChecklist() {
  const { can } = useAuth()
  const { data: stats } = useDashboardStats()

  if (!stats) return null

  const classes = numericStat(stats, "total-classes")
  const teachers = numericStat(stats, "total-teachers")
  const students = numericStat(stats, "total-students")
  if (classes > 0 || teachers > 0 || students > 0) return null

  const allSteps: ChecklistStep[] = [
    {
      id: "profile",
      label: "Save your school profile",
      description: "Add your school name, logo and contact details in Settings.",
      to: "/settings",
      requiredPermission: "settings:update",
      done: false,
    },
    {
      id: "session",
      label: "Review your academic session",
      description: "An active session is already created for you — adjust dates if needed.",
      to: "/academic-sessions",
      requiredPermission: "academic-sessions:view",
      done: false,
    },
    {
      id: "classes",
      label: "Create your classes",
      description: "Add classes and sections for the current session.",
      to: "/classes",
      requiredPermission: "classes:view",
      done: classes > 0,
    },
    {
      id: "teachers",
      label: "Add your teachers",
      description: "Create teacher profiles and link their login accounts.",
      to: "/teachers",
      requiredPermission: "teachers:view",
      done: teachers > 0,
    },
    {
      id: "students",
      label: "Add your first student",
      description: "Enrol a student to start attendance, fees and results.",
      to: "/students/new",
      requiredPermission: "students:create",
      done: students > 0,
    },
    {
      id: "users",
      label: "Invite your team",
      description: "Create logins for staff, parents and students in Users & Roles.",
      to: "/users",
      requiredPermission: "users:create",
      done: false,
    },
  ]

  const steps = allSteps.filter((step) => can(step.requiredPermission))
  if (steps.length === 0) return null

  return (
    <section className="rounded-xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-semibold">Set up your school</h2>
        <p className="text-sm text-muted-foreground">
          Your school space is ready and empty. Follow these quick steps to get started.
        </p>
      </div>
      <ul className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        {steps.map((step) => (
          <li
            key={step.id}
            className="flex items-start justify-between gap-3 rounded-lg border p-3"
          >
            <div className="flex min-w-0 items-start gap-2.5">
              {step.done ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              ) : (
                <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <p className="text-sm font-medium">{step.label}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{step.description}</p>
              </div>
            </div>
            {!step.done && (
              <Button asChild variant="outline" size="sm" className="shrink-0">
                <Link to={step.to} aria-label={`Go to ${step.label}`}>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
