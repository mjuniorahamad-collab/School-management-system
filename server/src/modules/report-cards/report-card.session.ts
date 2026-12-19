// Academic-session timing rule for the Annual Report Card.
//
// An annual report card freezes the whole session's attendance summary, so
// generation is allowed only after the session end date has passed. Dates are
// canonical `YYYY-MM-DD` strings in UTC, like the rest of the report-card module.

export function utcDateString(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10)
}

/**
 * True when the academic session has ended. The end date itself is still a
 * session day (attendance windows include it), so generation opens on the
 * first day after `sessionEndDate`.
 */
export function isAcademicSessionEnded(
  sessionEndDate: string,
  today: string = utcDateString(),
): boolean {
  return today > sessionEndDate
}

export function describeSessionNotEnded(sessionName: string, endDate: string): string {
  return `Annual report cards can only be generated after the academic session ends. ${sessionName} ends on ${endDate}; generate after that date when the full-session attendance is complete.`
}
