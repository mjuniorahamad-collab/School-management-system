export type StudentCardStatusValue = "ACTIVE" | "REVOKED"

export interface StudentCardDto {
  id: string
  cardNumber: string
  token: string
  status: StudentCardStatusValue
  issuedAt: string
  revokedAt: string | null
}

export interface StudentCardClassRef {
  id: string
  name: string
}

export interface StudentCardSessionRef {
  id: string
  name: string
}

export interface StudentCardItem {
  studentId: string
  name: string
  admissionNumber: string
  photoUrl: string | null
  class: StudentCardClassRef | null
  section: StudentCardClassRef | null
  session: StudentCardSessionRef | null
  card: StudentCardDto | null
}

export interface StudentCardListResult {
  items: StudentCardItem[]
  pagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
}

export interface BatchIssueStudentCardsResult {
  items: StudentCardItem[]
}
