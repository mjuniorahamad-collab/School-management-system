# Teacher Portal — Backend Scope Audit (Phase 1)

Date: 2026-12-24

This audit checks which backend modules already restrict a TEACHER user to
their own teacher profile / assigned classes, and which modules only check the
role permission (school-wide access). The frontend is not a security boundary;
the API is authoritative.

## Summary

| Module | Permission guard | Teacher data scope | Status |
| --- | --- | --- | --- |
| Homework | `homework:*` | Write: own `Teacher.userId` only (via `requireActingTeacher`). Reads (list/detail): scoped for TEACHER to own tasks plus tasks for their `TeacherSubject` and `TeacherClass` assignments (`task.scope.ts`); out-of-scope detail returns 403. Staff roles keep school-wide access. | Scoped |
| Assignments | `assignments:*` | Write: own `Teacher.userId` only. Reads (list/detail): scoped for TEACHER to own tasks plus tasks for their `TeacherSubject` and `TeacherClass` assignments (`task.scope.ts`); out-of-scope detail returns 403. Staff roles keep school-wide access. | Scoped |
| Exams | `exams:*` | Writes (create/update/status/delete): scoped to own teacher rows (`isExamMarksScopedActor` + `requireActingTeacher`). Reads (list/detail): scoped for TEACHER to exams on their subject rows or for their `TeacherSubject` and `TeacherClass` assignments (`exam.scope.ts`); out-of-scope detail returns 403 and detail subject rows are filtered to the teacher's own/assigned subjects. Staff roles keep school-wide access. | Scoped |
| Results | `results:*` | List/marks scoped to own subjects for TEACHER. | Scoped |
| Attendance | `attendance:*` | TEACHER is scoped to `TeacherClass` assignments (`attendance.scope.ts`): list/register reads are filtered; detail, summary, record writes and register open/submit/verify reject unassigned classes. Admin/staff roles keep school-wide access. | Scoped |
| Timetable | `timetable:*` | Writes (create/update/delete/copy-day): scoped to the TEACHER's own teacher profile (`timetable.scope.ts`). A teacher cannot create, move, or delete another teacher's period, and copy-day only replaces their own periods. Reads (list/detail): scoped for TEACHER to their own periods plus entries for their assigned classes/sections (`TeacherClass`); out-of-scope detail returns 403. A whole-class entry applies to every section of that class. Admin/staff roles keep school-wide access. | Scoped |
| Students | `students:view` | Reads (list/detail/meta/photo): scoped for TEACHER to students enrolled in their `TeacherClass` assignments (`student.scope.ts`), using the ACTIVE session when one exists. Detail enrollments are filtered to the assigned class/section in the active session, so history from other classes/sessions is never loaded. List, detail, meta dropdown options and photo serving reject out-of-scope students with 403. Admin/staff roles keep school-wide access. | Scoped (reads) |
| Teacher self profile (`/teacher/me`) | authenticated session | `GET /teacher/me` returns only the caller's own linked `Teacher` profile (profile, subjects, class assignments), looked up by `{ schoolId, userId }` from the session (`teacher.scope.ts`). Unlinked accounts, including TEACHER users without a linked profile, get 403. | Scoped |
| Library | `library:view` | School-wide read-only for TEACHER (issue/return are librarian-only). | OK for read-only portal |
| Notices / Events | `notices:view`, `events:view` | School-wide read; teacher has view only. | OK for read-only portal |
| Messages | `messages:view` | Participant-scoped conversations. | Scoped |
| Notifications | `notifications:view` | Recipient-scoped (`userId`). | Scoped |
| Dashboard | `dashboard:view` | School-wide stats; fee widgets blocked by second `fees:view` guard. | OK (admin dashboard only) |
| Portal (`/me`) | `portal:view` | Parent/student ownership-scoped; TEACHER lacks `portal:view`. | Not for teachers |

## Gaps that need work before Teacher Portal pages go live

None. The self profile gap is closed:

1. **Self profile endpoint (done)** — `GET /teacher/me` (`teacherSelfRouter`
   mounted at `/teacher`) returns the authenticated user's linked Teacher
   profile with subjects and class assignments. The lookup is pinned to
   `{ schoolId, userId }` from the session, so no query parameter can read
   another teacher. Unlinked accounts get 403.

## What is already safe to reuse

- Auth/session middleware (`requireAuth`, `requirePermission`).
- Backend teacher linking: `Teacher.userId` is unique and the API validates
  that the linked user has an ACTIVE TEACHER membership in the school. The
  admin Teacher form has a "Login account" dropdown that lists active
  TEACHER-role users and saves `Teacher.userId`.
- Frontend services for attendance, timetable, homework, assignments, exams,
  results, students, notices, events, library, messages and notifications.
- Existing Teacher permissions in `server/src/permissions/permissions.ts`.

## Phase 1 changes (done with this audit)

- `src/auth/routing.ts`: teacher-only detection, `/teacher` landing path,
  Teacher Portal access check, path access rules.
- `src/routes/teacherNavigation.ts`: Teacher Portal navigation (all paths under
  `/teacher`).
- `src/routes/TeacherRoute.tsx`: guard for `/teacher/*`.
- `src/routes/AdminRoute.tsx`: teacher-only users who open an admin URL are
  redirected to `/teacher`.
- `src/components/layout/TeacherShell.tsx`: separate teacher shell (sidebar,
  mobile sheet, header, user menu with sign out; admin link only for staff).
- `src/pages/teacher/TeacherHomePage.tsx` and placeholder pages for the routes
  that will be built in the next phases.
- `src/routes/route-tree.tsx`: `/teacher` route group with guard and shell.
- `server/src/modules/attendance/attendance.scope.ts`: teacher attendance scope
  helper; attendance and attendance-register services/controllers now enforce
  assigned classes for TEACHER users.
