import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { formatPercentString } from "@/lib/format"
import { defaultMarkCell, subjectDraftToPayload, validateSubjectDraft } from "@/lib/resultFormRules"
import type { MarkCellDraft } from "@/lib/resultFormRules"
import type { ResultSheet, ResultSheetSubject } from "@/types/results"

interface ResultSheetGridProps {
  sheet: ResultSheet
  marks: Record<string, Record<string, MarkCellDraft>>
  onMarkChange: (studentId: string, subjectId: string, patch: Partial<MarkCellDraft>) => void
  onSaveRow: (studentId: string) => void
  savingStudentId: string | null
  rowErrors: Record<string, string>
  loadError: string | null
}

function rowHasChanges(
  sheet: ResultSheet,
  marks: Record<string, Record<string, MarkCellDraft>>,
  studentId: string,
): boolean {
  const studentMarks = marks[studentId]
  if (!studentMarks) return false
  const row = sheet.rows.find((item) => item.studentId === studentId)
  if (!row) return false
  return sheet.subjects.some((subject) => {
    const draft = studentMarks[subject.id] ?? defaultMarkCell()
    const server = row.marks.find((mark) => mark.examSubjectId === subject.id)
    const serverObtained = server?.obtainedMarks ?? ""
    const serverAbsent = server?.isAbsent ?? false
    return draft.obtainedMarks.trim() !== serverObtained || draft.isAbsent !== serverAbsent
  })
}

function rowDraftValid(
  sheet: ResultSheet,
  marks: Record<string, Record<string, MarkCellDraft>>,
  studentId: string,
): boolean {
  const studentMarks = marks[studentId]
  if (!studentMarks) return false
  return sheet.subjects.every((subject) => {
    const draft = studentMarks[subject.id] ?? defaultMarkCell()
    return validateSubjectDraft(draft, subject.maxMarks).valid
  })
}

function subjectCellError(
  marks: Record<string, Record<string, MarkCellDraft>>,
  studentId: string,
  subject: ResultSheetSubject,
): string | null {
  const draft = marks[studentId]?.[subject.id] ?? defaultMarkCell()
  return validateSubjectDraft(draft, subject.maxMarks).error
}

export function ResultSheetGrid({
  sheet,
  marks,
  onMarkChange,
  onSaveRow,
  savingStudentId,
  rowErrors,
  loadError,
}: ResultSheetGridProps) {
  if (sheet.subjects.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
        No subjects are attached to this exam. Add exam subjects before entering marks.
      </div>
    )
  }

  if (sheet.rows.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
        No students are enrolled in this class and section for this exam.
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {loadError && (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {loadError}
        </div>
      )}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left">Student</th>
              {sheet.subjects.map((subject) => (
                <th key={subject.id} className="px-3 py-2 text-left">
                  <span className="block font-medium normal-case text-foreground">
                    {subject.subjectName}
                  </span>
                  <span className="block font-normal">
                    Max {subject.maxMarks} · Pass {subject.passMarks}
                  </span>
                </th>
              ))}
              <th className="px-3 py-2 text-right">Total</th>
              <th className="px-3 py-2 text-center">Grade</th>
              <th className="px-3 py-2 text-center">Status</th>
              <th className="px-3 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {sheet.rows.map((row) => {
              const dirty = rowHasChanges(sheet, marks, row.studentId)
              const valid = rowDraftValid(sheet, marks, row.studentId)
              const saving = savingStudentId === row.studentId
              return (
                <tr key={row.studentId} className="align-top">
                  <td className="px-3 py-2">
                    <p className="font-medium">{row.studentName}</p>
                    <p className="text-xs text-muted-foreground">{row.admissionNumber ?? "—"}</p>
                  </td>
                  {sheet.subjects.map((subject) => {
                    const mark = row.marks.find((item) => item.examSubjectId === subject.id)
                    const draft = marks[row.studentId]?.[subject.id] ?? defaultMarkCell()
                    const canEdit = subject.canEdit && !saving
                    const error = subjectCellError(marks, row.studentId, subject)
                    return (
                      <td key={subject.id} className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          {canEdit && (
                            <Input
                              value={draft.obtainedMarks}
                              onChange={(event) =>
                                onMarkChange(row.studentId, subject.id, {
                                  obtainedMarks: event.target.value,
                                })
                              }
                              disabled={draft.isAbsent}
                              inputMode="decimal"
                              aria-label={`${row.studentName} ${subject.subjectName} marks`}
                              className="h-8 w-20"
                            />
                          )}
                          {canEdit && (
                            <label className="flex items-center gap-1 text-[10px] text-muted-foreground">
                              <Switch
                                checked={draft.isAbsent}
                                onCheckedChange={(checked) =>
                                  onMarkChange(row.studentId, subject.id, { isAbsent: checked })
                                }
                                aria-label={`${row.studentName} ${subject.subjectName} absent`}
                              />
                              Absent
                            </label>
                          )}
                          {!canEdit && (
                            <span className="text-sm font-medium">
                              {mark?.isAbsent ? "Absent" : mark?.obtainedMarks ?? "—"}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 space-y-0.5 text-[10px] text-muted-foreground">
                          {canEdit ? (
                            <span>
                              {draft.isAbsent
                                ? "Absent"
                                : mark?.percentage
                                  ? `${formatPercentString(mark.percentage)} · ${mark.grade ?? "—"}`
                                  : "—"}
                            </span>
                          ) : (
                            <span>
                              {mark?.isAbsent ? "Absent" : mark?.obtainedMarks ?? "—"}
                            </span>
                          )}
                          {!canEdit && (
                            <span className="block">
                              {mark?.isAbsent ? "excluded" : mark?.percentage ? `${formatPercentString(mark.percentage)} · ${mark.grade ?? "—"}` : "—"}
                            </span>
                          )}
                          {error && <span className="block text-destructive">{error}</span>}
                        </div>
                      </td>
                    )
                  })}
                  <td className="px-3 py-2 text-right">
                    <p className="font-medium tabular-nums">{row.totalObtained ?? "—"}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {row.totalMaxMarks !== null ? ` / ${row.totalMaxMarks}` : ""}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {row.totalPercentage !== null ? formatPercentString(row.totalPercentage) : "not complete"}
                    </p>
                  </td>
                  <td className="px-3 py-2 text-center">
                    {row.grade ? <Badge variant="outline">{row.grade}</Badge> : "—"}
                  </td>
                  <td className="px-3 py-2 text-center">
                    {row.isPass === null ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : row.isPass ? (
                      <Badge variant="secondary">Pass</Badge>
                    ) : (
                      <Badge variant="destructive">Fail</Badge>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!dirty || !valid || saving}
                      onClick={() => onSaveRow(row.studentId)}
                    >
                      {saving ? "Saving…" : "Save"}
                    </Button>
                    {rowErrors[row.studentId] && (
                      <p className="mt-1 max-w-[160px] text-right text-[10px] text-destructive">
                        {rowErrors[row.studentId]}
                      </p>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
