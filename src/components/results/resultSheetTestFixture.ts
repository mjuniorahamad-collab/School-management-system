import type { ResultSheet, ResultSheetRow, ResultSheetSubject } from "@/types/results"

const SUBJECT: ResultSheetSubject = {
  id: "subject-1",
  subjectId: "sub-1",
  subjectCode: "MATH",
  subjectName: "Mathematics",
  teacherId: "teacher-1",
  teacherName: "Teacher One",
  maxMarks: "100",
  passMarks: "33",
  sortOrder: 1,
  canEdit: true,
}

function makeRow(input: {
  enrollmentId: string
  studentId: string
  admissionNumber: string
  studentName: string
  obtainedMarks: string
  percentage: string
  grade: string
  rank: number
}): ResultSheetRow {
  return {
    enrollmentId: input.enrollmentId,
    studentId: input.studentId,
    admissionNumber: input.admissionNumber,
    studentName: input.studentName,
    marks: [
      {
        examResultId: `result-${input.studentId}`,
        examSubjectId: SUBJECT.id,
        obtainedMarks: input.obtainedMarks,
        isAbsent: false,
        percentage: input.percentage,
        grade: input.grade,
        isPass: true,
      },
    ],
    isComplete: true,
    totalObtained: input.obtainedMarks,
    totalMaxMarks: "100",
    totalPercentage: input.percentage,
    grade: input.grade,
    isPass: true,
    rank: input.rank,
  }
}

export function makePercentageResultSheet(options: { canEdit?: boolean } = {}): ResultSheet {
  return {
    exam: {
      id: "exam-1",
      name: "Final Term Examination 2026",
      examTypeName: "Final Term",
      academicSessionName: "2025-2026",
      className: "Grade 5",
      sectionName: "A",
      startDate: "2026-12-01",
      endDate: "2026-12-05",
      status: "PUBLISHED",
      publishedAt: null,
      finalizedAt: null,
    },
    subjects: [{ ...SUBJECT, canEdit: options.canEdit ?? true }],
    rows: [
      makeRow({
        enrollmentId: "enrollment-1",
        studentId: "student-1",
        admissionNumber: "ADM-1",
        studentName: "Ayesha Khan",
        obtainedMarks: "82.5",
        percentage: "82.50",
        grade: "A",
        rank: 1,
      }),
      makeRow({
        enrollmentId: "enrollment-2",
        studentId: "student-2",
        admissionNumber: "ADM-2",
        studentName: "Bilal Ahmed",
        obtainedMarks: "80",
        percentage: "80.00",
        grade: "A+",
        rank: 2,
      }),
      makeRow({
        enrollmentId: "enrollment-3",
        studentId: "student-3",
        admissionNumber: "ADM-3",
        studentName: "Sara Ali",
        obtainedMarks: "73.33",
        percentage: "73.33",
        grade: "B",
        rank: 3,
      }),
    ],
    pagination: { page: 1, pageSize: 20, total: 3, totalPages: 1 },
    canFinalize: true,
    canReopen: false,
  }
}
