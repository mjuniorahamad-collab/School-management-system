import { PrintDocument } from "@/components/print/PrintDocument"
import { PrintFieldGrid, PrintSection } from "@/components/print/PrintFields"
import { EXAM_STATUS_LABELS } from "@/types/exams"
import { formatFullDate, formatPercentString } from "@/lib/format"
import type { ResultSheet, ResultSheetRow, ResultSheetSubject } from "@/types/results"

/** Marks cells are strings in the DTO; an absent student prints as "A". */
function markText(cell: ResultSheetRow["marks"][number] | undefined): string {
  if (!cell) return "—"
  if (cell.isAbsent) return "A"
  return cell.obtainedMarks ?? "—"
}

/** The % column already names the unit, so strip the suffix from the shared format. */
function percentText(value: string | null): string {
  if (value === null) return "—"
  return formatPercentString(value).replace(/%$/, "")
}

/**
 * The printed result sheet (landscape).
 *
 * It renders exactly the server-authoritative sheet data already loaded by the
 * Results page — it never recomputes totals, percentages, grades or pass/fail.
 */
export function ResultSheetPrintDocument({
  sheet,
  subjects,
}: {
  sheet: ResultSheet
  subjects: ResultSheetSubject[]
}) {
  const infoFields = [
    { label: "Exam", value: sheet.exam.name },
    { label: "Exam Type", value: sheet.exam.examTypeName },
    { label: "Academic Session", value: sheet.exam.academicSessionName },
    {
      label: "Class / Section",
      value: `${sheet.exam.className}${sheet.exam.sectionName ? ` · Section ${sheet.exam.sectionName}` : ""}`,
    },
    { label: "Start Date", value: formatFullDate(sheet.exam.startDate) },
    { label: "End Date", value: formatFullDate(sheet.exam.endDate) },
    { label: "Status", value: EXAM_STATUS_LABELS[sheet.exam.status] },
  ]

  const hasAnyMarks = sheet.rows.some((row) => row.marks.length > 0)

  return (
    <PrintDocument title="Result Sheet" subtitle={sheet.exam.name} orientation="landscape">
      <PrintSection title="Exam Details">
        <PrintFieldGrid fields={infoFields} />
      </PrintSection>

      <PrintSection title="Marks Grid">
        <table className="w-full border-collapse text-[10px] leading-tight">
          <thead>
            <tr>
              <th className="w-[4%] border border-black/60 px-1 py-1 text-left">Roll</th>
              <th className="w-[14%] border border-black/60 px-1 py-1 text-left">Student</th>
              {subjects.map((subject) => (
                <th key={subject.id} className="border border-black/60 px-1 py-1 text-center">
                  <span className="block font-semibold">{subject.subjectName}</span>
                  <span className="block font-normal">
                    Max {subject.maxMarks} · Pass {subject.passMarks}
                  </span>
                </th>
              ))}
              <th className="w-[5%] border border-black/60 px-1 py-1 text-center">Total</th>
              <th className="w-[5%] border border-black/60 px-1 py-1 text-center">%</th>
              <th className="w-[5%] border border-black/60 px-1 py-1 text-center">Grade</th>
              <th className="w-[5%] border border-black/60 px-1 py-1 text-center">Result</th>
            </tr>
          </thead>
          <tbody>
            {sheet.rows.length === 0 ? (
              <tr>
                <td
                  colSpan={subjects.length + 6}
                  className="border border-black/60 px-2 py-2 text-center"
                >
                  No students are enrolled in this class and section for this exam.
                </td>
              </tr>
            ) : (
              sheet.rows.map((row) => {
                const marksBySubject = new Map(
                  row.marks.map((mark) => [mark.examSubjectId, mark] as const),
                )
                return (
                  <tr key={row.studentId}>
                    <td className="border border-black/60 px-1 py-1 tabular-nums">
                      {row.rollNumber ?? "—"}
                    </td>
                    <td className="border border-black/60 px-1 py-1">
                      <span className="block font-medium">{row.studentName}</span>
                      <span className="block text-[9px]">{row.admissionNumber ?? "—"}</span>
                    </td>
                    {subjects.map((subject) => (
                      <td
                        key={subject.id}
                        className="border border-black/60 px-1 py-1 text-center tabular-nums"
                      >
                        {markText(marksBySubject.get(subject.id))}
                      </td>
                    ))}
                    <td className="border border-black/60 px-1 py-1 text-right tabular-nums">
                      {row.totalObtained ?? "—"}
                    </td>
                    <td className="border border-black/60 px-1 py-1 text-right tabular-nums">
                      {percentText(row.totalPercentage)}
                    </td>
                    <td className="border border-black/60 px-1 py-1 text-center font-semibold">
                      {row.grade ?? "—"}
                    </td>
                    <td className="border border-black/60 px-1 py-1 text-center">
                      {row.isPass === null ? "—" : row.isPass ? "Pass" : "Fail"}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
        {!hasAnyMarks && sheet.rows.length > 0 ? (
          <p className="mt-2 text-[9px]">
            No marks have been saved for this exam yet. Totals, percentages, grade and result
            columns stay blank until the server calculates them.
          </p>
        ) : null}
      </PrintSection>
    </PrintDocument>
  )
}
