// Pure aggregation for the read-only attendance-readiness dashboard.
//
// It runs the same deterministic attendance-validity engine per active student
// and aggregates only the blocker categories the setup dashboard needs:
//   - placement: PLACEMENT_* blockers
//   - register: REGISTER_* and ATTENDANCE_RECORD_* blockers
//   - other: calendar/window blockers
//
// No writes, no inferred attendance, no policy changes.

import { computeAttendanceValidity } from "./attendance-validity.rules.js"
import type {
  AttendanceCalendarDayInput,
  AttendanceCalendarInput,
  AttendancePlacementPeriodInput,
  AttendanceRecordInput,
  AttendanceRegisterInput,
} from "./attendance-validity.types.js"
import type {
  AttendanceReadinessDateRow,
  AttendanceReadinessGroup,
  AttendanceReadinessMonthSummary,
  AttendanceReadinessResult,
} from "./attendance-readiness.types.js"

export interface AttendanceReadinessStudentInput {
  studentId: string
  classId: string
  sectionId: string | null
  className: string
  sectionName: string | null
  classSortOrder: number
  admissionDate: string
  leftAt: string | null
  periods: readonly AttendancePlacementPeriodInput[]
  records: readonly AttendanceRecordInput[]
}

export interface AttendanceReadinessInput {
  academicSessionId: string
  sessionName: string
  sessionStart: string
  sessionEnd: string
  sessionEnded: boolean
  asOfDate: string
  calendar: AttendanceCalendarInput | null
  calendarDays: readonly AttendanceCalendarDayInput[]
  registers: readonly AttendanceRegisterInput[]
  students: readonly AttendanceReadinessStudentInput[]
}

interface MutableGroup {
  classId: string
  className: string
  sectionId: string | null
  sectionName: string | null
  classSortOrder: number
  studentCount: number
  blockedStudents: number
  placementPeriods: {
    total: number
    confirmed: number
    unconfirmed: number
    unconfirmedStudents: Set<string>
  }
  placementStudents: Set<string>
  registerStudents: Set<string>
  otherStudents: Set<string>
  dates: Map<
    string,
    {
      placement: Set<string>
      register: Set<string>
      other: Set<string>
    }
  >
}

type BlockerKind = "placement" | "register" | "other"

function classifyBlocker(code: string): BlockerKind {
  if (code.startsWith("PLACEMENT_")) return "placement"
  if (code.startsWith("REGISTER_") || code.startsWith("ATTENDANCE_RECORD_")) return "register"
  return "other"
}

function groupKey(student: AttendanceReadinessStudentInput): string {
  return `${student.classId}::${student.sectionId ?? "__NONE__"}`
}

function addStudentDate(
  group: MutableGroup,
  date: string,
  kind: BlockerKind,
  studentId: string,
): void {
  let bucket = group.dates.get(date)
  if (!bucket) {
    bucket = { placement: new Set(), register: new Set(), other: new Set() }
    group.dates.set(date, bucket)
  }
  bucket[kind].add(studentId)
}

export function computeAttendanceReadiness(input: AttendanceReadinessInput): AttendanceReadinessResult {
  const groupMap = new Map<string, MutableGroup>()

  for (const student of input.students) {
    const key = groupKey(student)
    let group = groupMap.get(key)
    if (!group) {
      group = {
        classId: student.classId,
        className: student.className,
        sectionId: student.sectionId,
        sectionName: student.sectionName,
        classSortOrder: student.classSortOrder,
        studentCount: 0,
        blockedStudents: 0,
        placementPeriods: {
          total: 0,
          confirmed: 0,
          unconfirmed: 0,
          unconfirmedStudents: new Set(),
        },
        placementStudents: new Set(),
        registerStudents: new Set(),
        otherStudents: new Set(),
        dates: new Map(),
      }
      groupMap.set(key, group)
    }

    group.studentCount += 1
    for (const period of student.periods) {
      group.placementPeriods.total += 1
      if (period.confirmedAt !== null) {
        group.placementPeriods.confirmed += 1
      } else {
        group.placementPeriods.unconfirmed += 1
        group.placementPeriods.unconfirmedStudents.add(student.studentId)
      }
    }

    const result = computeAttendanceValidity({
      sessionStart: input.sessionStart,
      sessionEnd: input.sessionEnd,
      admissionDate: student.admissionDate,
      leftAt: student.leftAt,
      calendar: input.calendar,
      calendarDays: input.calendarDays,
      periods: student.periods,
      registers: input.registers,
      records: student.records,
    })

    if (result.blocked) group.blockedStudents += 1

    for (const blocker of result.blockers) {
      const kind = classifyBlocker(blocker.code)
      if (kind === "placement") group.placementStudents.add(student.studentId)
      else if (kind === "register") group.registerStudents.add(student.studentId)
      else group.otherStudents.add(student.studentId)
      if (blocker.date) addStudentDate(group, blocker.date, kind, student.studentId)
    }
  }

  const groups: AttendanceReadinessGroup[] = [...groupMap.values()]
    .sort((a, b) => a.classSortOrder - b.classSortOrder || a.className.localeCompare(b.className) || (a.sectionName ?? "").localeCompare(b.sectionName ?? ""))
    .map((group) => {
      const sortedDates = [...group.dates.keys()].sort()
      const dates: AttendanceReadinessDateRow[] = sortedDates.map((date) => {
        const bucket = group.dates.get(date)!
        return {
          date,
          unconfirmedPlacementStudents: bucket.placement.size,
          pendingRegisterStudents: bucket.register.size,
          otherBlockerStudents: bucket.other.size,
        }
      })
      const monthMap = new Map<string, AttendanceReadinessMonthSummary>()
      for (const row of dates) {
        const month = row.date.slice(0, 7)
        let summary = monthMap.get(month)
        if (!summary) {
          summary = {
            month,
            pendingDateCount: 0,
            placementDateCount: 0,
            registerDateCount: 0,
            otherDateCount: 0,
          }
          monthMap.set(month, summary)
        }
        summary.pendingDateCount += 1
        if (row.unconfirmedPlacementStudents > 0) summary.placementDateCount += 1
        if (row.pendingRegisterStudents > 0) summary.registerDateCount += 1
        if (row.otherBlockerStudents > 0) summary.otherDateCount += 1
      }
      const months = [...monthMap.values()].sort((a, b) => a.month.localeCompare(b.month))
      const placementDates = dates.filter((row) => row.unconfirmedPlacementStudents > 0)
      const registerDates = dates.filter((row) => row.pendingRegisterStudents > 0)
      const otherDates = dates.filter((row) => row.otherBlockerStudents > 0)

      return {
        classId: group.classId,
        className: group.className,
        sectionId: group.sectionId,
        sectionName: group.sectionName,
        studentCount: group.studentCount,
        blockedStudents: group.blockedStudents,
        placementPeriods: {
          total: group.placementPeriods.total,
          confirmed: group.placementPeriods.confirmed,
          unconfirmed: group.placementPeriods.unconfirmed,
          unconfirmedStudents: group.placementPeriods.unconfirmedStudents.size,
        },
        blockedStudentsByKind: {
          placement: group.placementStudents.size,
          register: group.registerStudents.size,
          other: group.otherStudents.size,
        },
        pendingDates: {
          total: dates.length,
          pastDue: dates.filter((row) => row.date <= input.asOfDate).length,
          future: dates.filter((row) => row.date > input.asOfDate).length,
          placement: placementDates.length,
          register: registerDates.length,
          other: otherDates.length,
          first: dates[0]?.date ?? null,
          last: dates[dates.length - 1]?.date ?? null,
        },
        months,
        dates,
      }
    })

  const totals = {
    activeStudents: 0,
    blockedStudents: 0,
    totalPlacementPeriods: 0,
    confirmedPlacementPeriods: 0,
    unconfirmedPlacementPeriods: 0,
    unconfirmedPlacementStudents: 0,
    pendingRegisterStudents: 0,
    pendingPlacementDates: 0,
    pendingRegisterDates: 0,
    pendingPastDueDates: 0,
    pendingFutureDates: 0,
  }
  for (const group of groups) {
    totals.activeStudents += group.studentCount
    totals.blockedStudents += group.blockedStudents
    totals.totalPlacementPeriods += group.placementPeriods.total
    totals.confirmedPlacementPeriods += group.placementPeriods.confirmed
    totals.unconfirmedPlacementPeriods += group.placementPeriods.unconfirmed
    totals.unconfirmedPlacementStudents += group.blockedStudentsByKind.placement
    totals.pendingRegisterStudents += group.blockedStudentsByKind.register
    totals.pendingPlacementDates += group.pendingDates.placement
    totals.pendingRegisterDates += group.pendingDates.register
    totals.pendingPastDueDates += group.pendingDates.pastDue
    totals.pendingFutureDates += group.pendingDates.future
  }

  return {
    academicSessionId: input.academicSessionId,
    sessionName: input.sessionName,
    sessionStart: input.sessionStart,
    sessionEnd: input.sessionEnd,
    sessionEnded: input.sessionEnded,
    asOfDate: input.asOfDate,
    totals,
    groups,
  }
}
