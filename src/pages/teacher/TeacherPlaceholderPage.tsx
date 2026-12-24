import { useLocation } from "react-router-dom"
import { PageContainer } from "@/components/layout/PageContainer"
import { findTeacherNavItem } from "@/routes/teacherNavigation"

/**
 * Temporary landing for Teacher Portal routes that will be built in the next
 * phases. The shell, nav and guard are live so navigation already works.
 */
export function TeacherPlaceholderPage() {
  const location = useLocation()
  const title = findTeacherNavItem(location.pathname)?.label ?? "Teacher Portal"

  return (
    <PageContainer>
      <div className="flex flex-col gap-2">
        <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">{title}</h1>
        <p className="text-sm text-muted-foreground">
          This teacher page is next in the plan. The Teacher Portal shell is ready.
        </p>
      </div>
    </PageContainer>
  )
}
