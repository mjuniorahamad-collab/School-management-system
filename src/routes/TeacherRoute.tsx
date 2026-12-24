import type { ReactNode } from "react"
import { Navigate } from "react-router-dom"
import { useAuth } from "@/auth/useAuth"
import { canAccessTeacherPortal, defaultLandingPath } from "@/auth/routing"

/**
 * Guards the Teacher Portal. Signed-out users go to /login (via ProtectedRoute).
 * Parents/students are sent back to their own landing page. Admins can enter.
 */
export function TeacherRoute({ children }: { children: ReactNode }) {
  const { user } = useAuth()

  if (!user) return <Navigate to="/login" replace />
  if (!canAccessTeacherPortal(user)) return <Navigate to={defaultLandingPath(user)} replace />

  return <>{children}</>
}
