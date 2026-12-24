import { canUser } from "@/auth/can"
import type { AuthUser } from "@/auth/types"

export const TEACHER_ROLE = "TEACHER"

/**
 * Staff roles that use the school admin dashboard. A user with one of these
 * roles keeps `/dashboard` as their landing page even if they also teach.
 */
export const ADMIN_ROLES = [
  "SUPER_ADMIN",
  "SCHOOL_ADMIN",
  "PRINCIPAL",
  "ACCOUNTANT",
  "LIBRARIAN",
  "TRANSPORT_MANAGER",
  "RECEPTIONIST",
] as const

const ADMIN_ROLE_SET = new Set<string>(ADMIN_ROLES)

export function hasAdminRole(user: AuthUser | null | undefined): boolean {
  if (!user) return false
  return user.roles.some((role) => ADMIN_ROLE_SET.has(role))
}

/** True when the user holds the TEACHER role (with or without other roles). */
export function isTeacherUser(user: AuthUser | null | undefined): boolean {
  if (!user) return false
  return user.roles.includes(TEACHER_ROLE)
}

/**
 * A "teacher-only" user holds the TEACHER role and no admin/staff role. Used to
 * route such users away from the admin dashboard to the Teacher Portal.
 */
export function isTeacherOnlyUser(user: AuthUser | null | undefined): boolean {
  return isTeacherUser(user) && !hasAdminRole(user)
}

/**
 * Guards the Teacher Portal. Teachers can enter. School staff (admins) can also
 * open it. Parents/students cannot. UI-hint only — the backend is authoritative.
 */
export function canAccessTeacherPortal(user: AuthUser | null | undefined): boolean {
  return isTeacherUser(user) || hasAdminRole(user)
}

/**
 * A "portal-only" user can view the Student/Parent Portal (`portal:view`) but
 * has no dashboard/admin scopes. Used to route such users (parents/students)
 * away from the admin dashboard to their portal landing.
 */
export function isPortalOnlyUser(user: AuthUser | null | undefined): boolean {
  return Boolean(user) && canUser(user, "portal:view") && !canUser(user, "dashboard:view")
}

/** Role-aware landing page after sign-in or on visiting the app root. */
export function defaultLandingPath(user: AuthUser | null | undefined): string {
  if (isPortalOnlyUser(user)) return "/portal"
  if (isTeacherOnlyUser(user)) return "/teacher"
  return "/dashboard"
}

/** Whether a nav path's permission allows the user to land there directly. */
export function canAccessPath(user: AuthUser | null | undefined, path: string): boolean {
  if (!user) return false
  if (path === "/portal" || path.startsWith("/portal/")) return canUser(user, "portal:view")
  if (path === "/teacher" || path.startsWith("/teacher/")) return canAccessTeacherPortal(user)
  if (path === "/dashboard") return canUser(user, "dashboard:view")
  if (isPortalOnlyUser(user) || isTeacherOnlyUser(user)) return false
  return true
}
