export type StudentCardStatus = "ACTIVE" | "REVOKED"

export interface StudentCardDto {
  id: string
  cardNumber: string
  token: string
  status: StudentCardStatus
  issuedAt: string
  revokedAt: string | null
}

export interface StudentCardRef {
  id: string
  name: string
}

export interface StudentCardItem {
  studentId: string
  name: string
  admissionNumber: string
  photoUrl: string | null
  class: StudentCardRef | null
  section: StudentCardRef | null
  session: StudentCardRef | null
  card: StudentCardDto | null
}

export interface PrintableStudentCard extends Omit<StudentCardItem, "card"> {
  card: StudentCardDto
  /** Pre-rendered QR data URL so the print sheet is complete before window.print(). */
  qrDataUrl: string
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

export interface StudentCardsQuery {
  page: number
  pageSize: number
  search?: string
  sessionId?: string
  classId?: string
  sectionId?: string
}

export interface BatchIssueStudentCardsResult {
  items: StudentCardItem[]
}
