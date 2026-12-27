export type TaskStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED"

export const TASK_STATUSES: readonly TaskStatus[] = ["DRAFT", "PUBLISHED", "ARCHIVED"]

/**
 * Lifecycle rules shared by Homework and Assignments.
 *
 * DRAFT → PUBLISHED → ARCHIVED (with a DRAFT → ARCHIVED shortcut). There is no
 * stored CLOSED state — "overdue" is derived from `dueDate < today`, so the UI
 * can never drift from the real due date.
 */
const TASK_STATUS_TRANSITIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  DRAFT: ["PUBLISHED", "ARCHIVED"],
  PUBLISHED: ["ARCHIVED"],
  ARCHIVED: [],
}

export function canTransitionTaskStatus(from: TaskStatus, to: TaskStatus): boolean {
  return TASK_STATUS_TRANSITIONS[from].includes(to)
}

/**
 * Resolves a requested status update against the lifecycle rules. Sending the
 * current status back (for example, an edit form that submits an unchanged
 * status field) is a no-op, not a transition. Returns null only for an illegal
 * change.
 */
export function resolveTaskStatusUpdate(
  current: TaskStatus,
  requested: TaskStatus | undefined,
): { nextStatus: TaskStatus; changed: boolean } | null {
  if (requested === undefined || requested === current) {
    return { nextStatus: current, changed: false }
  }
  if (!canTransitionTaskStatus(current, requested)) return null
  return { nextStatus: requested, changed: true }
}

/** Compares `YYYY-MM-DD` strings (safe: both are date-only, UTC-midnight). */
export function isTaskOverdue(dueDate: string, today: string): boolean {
  return dueDate < today
}

/** Server-local calendar date as `YYYY-MM-DD` (no timezone conversion). */
export function todayLocalDate(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const day = String(now.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}