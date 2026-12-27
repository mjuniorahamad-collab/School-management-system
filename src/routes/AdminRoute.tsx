import type { ReactNode } from "react"
import { Navigate, useLocation } from "react-router-dom"
import { useAuth } from "@/auth/useAuth"
import { isPortalOnlyUser, isTeacherOnlyUser } from "@/auth/routing"

const STUDENT_PORTAL_PATH = /^\/portal\/[0-9a-f-]{36}$/i

/**
 * Guards the admin dashboard shell. A teacher-only user (TEACHER role with no
 * admin/staff role) who opens an admin URL is sent to the Teacher Portal.
 * Parents/students can open `/portal` and `/notifications` inside the shell;
 * other admin URLs redirect back to their portal so they never land on 403 pages.
 */
export function AdminRoute({ children }: { children: ReactNode }) {
  const { user, can } = useAuth()
  const { pathname } = useLocation()

  if (!user) return <Navigate to="/login" replace />
  if (isTeacherOnlyUser(user)) return <Navigate to="/teacher" replace />

  if (isPortalOnlyUser(user)) {
    const isPortalPath =
      pathname === "/portal" ||
      pathname === "/portal/notices" ||
      STUDENT_PORTAL_PATH.test(pathname) ||
      (pathname === "/portal/links" && can("portal:update"))
    const isNotificationsPath = pathname === "/notifications" && can("notifications:view")
    if (!isPortalPath && !isNotificationsPath) return <Navigate to="/portal" replace />
  }

  return <>{children}</>
}
