import { Link } from "react-router-dom"
import { BookOpen, ChevronRight, School, Users } from "lucide-react"
import { useAuth } from "@/auth/useAuth"
import { useBranding } from "@/hooks/useBranding"
import { useTeacherMe } from "@/hooks/useTeachers"
import { PageContainer } from "@/components/layout/PageContainer"
import { TeacherStatusBadge } from "@/components/teachers/TeacherStatusBadge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { getAllTeacherNavItems } from "@/routes/teacherNavigation"
import type { EmployeeStatus } from "@/types/teachers"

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
  const { data: profile, isPending, isError, refetch } = useTeacherMe()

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
          Welcome, {profile?.name ?? user?.name ?? "Teacher"}
        </h1>
        <p className="text-sm text-muted-foreground">
          Your classes, homework, attendance and results in one place.
        </p>
      </div>

      {isPending && <ProfileSkeleton />}

      {isError && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <p className="text-sm text-muted-foreground">Could not load your teacher profile.</p>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      )}

      {profile && (
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>My profile</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-lg font-semibold text-foreground">{profile.name}</p>
                <TeacherStatusBadge status={profile.status as EmployeeStatus} />
              </div>
              <p className="text-sm text-muted-foreground">
                {profile.employeeId} · {profile.designation}
              </p>
              {(profile.email || profile.phone) && (
                <p className="text-sm text-muted-foreground">
                  {[profile.email, profile.phone].filter(Boolean).join(" · ")}
                </p>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <BookOpen className="size-4" aria-hidden="true" />
                  My subjects
                </CardTitle>
              </CardHeader>
              <CardContent>
                {profile.subjects.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No subjects assigned yet.</p>
                ) : (
                  <ul className="flex flex-wrap gap-2">
                    {profile.subjects.map((subject) => (
                      <li key={subject.id}>
                        <Badge variant="outline">
                          {subject.name} ({subject.code})
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="size-4" aria-hidden="true" />
                  My classes
                </CardTitle>
              </CardHeader>
              <CardContent>
                {profile.classAssignments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No classes assigned yet.</p>
                ) : (
                  <ul className="flex flex-wrap gap-2">
                    {profile.classAssignments.map((item, index) => (
                      <li key={`${item.className}-${item.sectionName ?? "all"}-${index}`}>
                        <Badge variant="outline">
                          {item.className}
                          {item.sectionName ? ` - ${item.sectionName}` : ""}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {modules.length > 0 && (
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
      )}
    </PageContainer>
  )
}

function ProfileSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <Skeleton className="h-4 w-24" />
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-64" />
          <Skeleton className="h-4 w-40" />
        </CardContent>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <Skeleton className="h-4 w-28" />
          </CardHeader>
          <CardContent className="flex gap-2">
            <Skeleton className="h-6 w-24 rounded-full" />
            <Skeleton className="h-6 w-20 rounded-full" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <Skeleton className="h-4 w-24" />
          </CardHeader>
          <CardContent className="flex gap-2">
            <Skeleton className="h-6 w-16 rounded-full" />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
