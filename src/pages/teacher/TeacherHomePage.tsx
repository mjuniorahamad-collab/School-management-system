import { Link } from "react-router-dom"
import { ChevronRight, School } from "lucide-react"
import { useAuth } from "@/auth/useAuth"
import { useBranding } from "@/hooks/useBranding"
import { PageContainer } from "@/components/layout/PageContainer"
import { getAllTeacherNavItems } from "@/routes/teacherNavigation"

const CARD_DESCRIPTIONS: Record<string, string> = {
  "/teacher/timetable": "Your weekly class schedule.",
  "/teacher/attendance": "Take and review attendance for your classes.",
  "/teacher/homework": "Create and manage homework for your classes.",
  "/teacher/assignments": "Create and manage assignments for your classes.",
  "/teacher/exams": "Your exams and marks entry.",
  "/teacher/results": "Results for the subjects you teach.",
  "/teacher/students": "Students in your classes.",
  "/teacher/notices": "School notices for teachers.",
  "/teacher/events": "Upcoming school events.",
  "/teacher/library": "Library catalogue and your loans.",
  "/teacher/messages": "Messages from school staff.",
  "/teacher/notifications": "Your notifications.",
}

export function TeacherHomePage() {
  const { user, can } = useAuth()
  const { data: brandingData } = useBranding()

  const modules = getAllTeacherNavItems().filter(
    (item) => item.path !== "/teacher" && (!item.requiredPermission || can(item.requiredPermission)),
  )

  return (
    <PageContainer>
      <div className="flex flex-col gap-2">
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <School className="size-4" aria-hidden="true" />
          {brandingData?.schoolName ?? user?.school.name ?? "Teacher Portal"}
        </p>
        <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
          Welcome, {user?.name ?? "Teacher"}
        </h1>
        <p className="text-sm text-muted-foreground">
          Your classes, homework, attendance and results in one place.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {modules.map((item) => {
          const Icon = item.icon
          return (
            <Link
              key={item.path}
              to={item.path}
              className="group flex items-center gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10 transition-colors hover:ring-primary/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="size-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">{item.label}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {CARD_DESCRIPTIONS[item.path] ?? "Open module"}
                </p>
              </div>
              <ChevronRight
                className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
          )
        })}
      </div>
    </PageContainer>
  )
}
