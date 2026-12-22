export const READINESS_PAGE_PATH = "/attendance-readiness"

export function buildReadinessReturnTo(input: {
  sessionId: string
  classId: string
  sectionId?: string | null
}): string {
  const params = new URLSearchParams({ sessionId: input.sessionId, classId: input.classId })
  if (input.sectionId) params.set("sectionId", input.sectionId)
  return `${READINESS_PAGE_PATH}?${params.toString()}#register-action-queue`
}

export function readSafeReturnTo(value: string | null): string | null {
  if (!value) return null
  if (
    value === READINESS_PAGE_PATH ||
    value.startsWith(`${READINESS_PAGE_PATH}?`) ||
    value.startsWith(`${READINESS_PAGE_PATH}#`)
  ) {
    return value
  }
  return null
}
