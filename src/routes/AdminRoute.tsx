import type { ReactNode } from "react"
import { Navigate } from "react-router-dom"
import { useAuth } from "@/auth/useAuth"
import { isTeacherOnlyUser } from "@/auth/routing"

/**
 * Guards the admin dashboard shell. A teacher-only user (TEACHER role with no
 * admin/staff role) who opens an admin URL is sent to the Teacher Portal.
 * Parents/students can still open `/portal` inside the shell; they are not
 * redirected here.
 */
export function AdminRoute({ children }: { children: ReactNode }) {
  const { user } = useAuth()

  if (!user) return <Navigate to="/login" replace />
  if (isTeacherOnlyUser(user)) return <Navigate to="/teacher" replace />

  return <>{children}</>
}
