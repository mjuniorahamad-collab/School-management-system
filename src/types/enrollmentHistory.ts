export interface EnrollmentPeriodDetail {
  id: string
  studentId: string
  academicSessionId: string
  enrollmentId: string
  classId: string
  sectionId: string | null
  effectiveFrom: string
  effectiveTo: string | null
  source: string
  confirmedAt: string | null
  confirmedByUserId: string | null
  createdAt: string
  updatedAt: string
}

export interface EnrollmentPeriodListRow extends EnrollmentPeriodDetail {
  studentName: string
  admissionNumber: string
  className: string
  sectionName: string | null
  academicSessionName: string
}

export interface EnrollmentPeriodListResult {
  items: EnrollmentPeriodListRow[]
  total: number
}

export interface EnrollmentPeriodListQuery {
  studentId?: string
  academicSessionId?: string
}

export interface EnrollmentPeriodsConfirmResult {
  items: EnrollmentPeriodDetail[]
  confirmedCount: number
}
