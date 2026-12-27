# Task List: Centralized Event & Certificate Portal

How we use this file:
- We do one task at a time, in the order of the groups below.
- A task is `[x]` only after it is built AND checked (by hand, and by an automated test where the task says so).
- "From you" = your point. "From me" = my pending list. "Both" = it was on both lists, so they are merged.
- Tasks marked **Needs from you** cannot start until you send that information.

Current state (before this list): Phase 1 to 5 backend built, all screens built, 308 automated tests (Phase 1 only), the rest tested by hand. Browser testing done by you.

---

## Group 0: Finish what is already built

- [ ] **T0.1 Fix failed browser test steps.** Send me the list of failed steps, and I fix them first. *Needs from you: the failed step numbers, or "none failed".*
- [x] **T0.2 Commit and push** the current working state before any new work starts.

## Group 1: Fixes and rule changes (small, do first)

- [x] **T1.1 Time shows wrongly (AM/PM and minutes).** From you.
  - Add a line under every time box that shows exactly what will be saved, for example "10 Feb 2027, 8:30 PM IST".
  - Show the same time format on the event page and Manage page.
  - *Needs from you: one example. What you picked, and what the event page showed.*
- [x] **T1.2 Organizer and faculty cannot see certificates.** From you.
  - First find which case it is: (a) the organizer's own certificate is missing in My certificates, (b) the list of organizer certificates is not visible to the organizer or faculty, (c) the faculty approver gets no certificate and cannot open the Certificates page.
  - Then fix it and add a link on the Manage page for everyone who is allowed.
  - *Needs from you: which case (a), (b) or (c).*
- [x] **T1.3 Faculty approver gets the organizer's powers as a backup.** From you. This is a rule change.
  - The assigned faculty can edit, submit, cancel and complete the event, mark attendance, import CSV, generate and revoke certificates, and see registrations and feedback.
  - Update `can()` and `canDetailed()`, the unit tests, and `ROLES_AND_PERMISSIONS.md`.
  - Every action done by the faculty in this way is written to the audit log.
  - *Needs from you: `packages/shared/src/permissions/can.ts` and `ROLES_AND_PERMISSIONS.md`.*
  - Open question: should the faculty still be blocked from joining the team list as a normal member? (My assumption: yes, the faculty stays the approver and is not added to the team.)
- [x] **T1.4 The assigned faculty can add, change and remove volunteers.** From you.
  - Add volunteers and coordinators, change a member between volunteer and coordinator, and remove members.
  - Needs a "change role" action in the team API and a button on the Manage page.
  - Depends on T1.3.
- [x] **T1.5 Roll number and profile page.** From me.
  - Add a roll number field to registration and a profile page to edit name, roll number, department and year.
  - After this, a CSV with a `rollNo` column works.
- [x] **T1.6 "Registration closed" status.** From me.
  - Set the status automatically when the deadline passes, or when the event starts, so the badge is correct.

## Group 2: Notifications (email and in-app)

- [ ] **T2.1 In-app notifications.** Both.
  - Bell icon with an unread count, a list page, and "mark as read".
  - Backend: list, mark read, and a helper that creates a notification row inside the same transaction as the change.
- [ ] **T2.2 Email notifications.** From you.
  - Send an email as well as the in-app notification.
  - In development all emails go to Mailpit. A real inbox needs a real mail server setting (SMTP) later.
  - A mail failure must never fail the action.
- [ ] **T2.3 Events that send notifications.**
  - Event submitted: to the approver.
  - Approved or rejected (with remarks): to the owner and team.
  - Event cancelled or completed: to registered students.
  - Registration confirmed, waitlisted, promoted from the waitlist.
  - Added to or removed from an event team.
  - Certificates generated, revoked, reissued.
  - Feedback is open (event completed).
- [ ] **T2.4 Automated tests** for notifications (rows created, email called, mail failure ignored).

## Group 3: Scanner and certificate design

- [ ] **T3.1 Camera scanner for volunteers.** Both.
  - A scanner on the Scan page that reads the student's QR with the camera.
  - Works on the laptop webcam on `localhost`. A phone camera needs HTTPS, so phone scanning needs the setup in T3.2.
  - Keeps the paste box as a backup.
- [ ] **T3.2 QR codes that a phone can open.** From me.
  - Use an address the phone can reach, for example the laptop's local network address, instead of `localhost`.
  - Add a `PUBLIC_URL` setting for the QR links and the certificate verify link.
  - Document the HTTPS option for phone cameras.
- [ ] **T3.3 Issued certificate design.** Both.
  - New layout with the college logo, signatures (names and titles), event name, date, certificate type, QR code and the code.
  - A different look for each type: participant, winner, volunteer, organizer.
  - Optional later: a template per event or club.
  - *Needs from you: a sample certificate or the list of what it must contain, the college logo file, and the signature names and titles.*

## Group 4: Data and features that are missing

- [ ] **T4.1 Activity points total.** From me.
  - Calculate a student's total from attendance (never store it), and show it on the Dashboard and the profile.
- [ ] **T4.2 Registration list export.** From me.
  - Download the registrations and attendance as a CSV file (the permission exists already).
- [ ] **T4.3 Departments and clubs screens.** From me.
  - Admin can create and edit departments and clubs. An event can belong to a club.
- [ ] **T4.4 Transfer of ownership.** From me.
  - Owner transfers ownership to a coordinator. An event always keeps at least one owner.
- [ ] **T4.5 Excel (XLSX) import** for attendance, with the same check report and formula rejection as the CSV.
- [ ] **T4.6 Analytics page.** From me.
  - Registrations, attendance rate, feedback average, certificates issued, per event and in total.
  - [ ] **T4.7 Team events and team registration.** From you.
  - Event form: team event on or off, minimum and maximum team size.
  - A student registers a team: team name and member emails. The registering student is the leader.
  - Each member gets an in-app notification (and an email) and must approve. The registration is final only after all members approve.
  - Depends on T1.5 (profile) and T2.1 to T2.3 (notifications).
- [ ] **T4.8 "My Team" in the profile menu.** From you.
  - Shows team name, leader, members and their approval status. Visible only if the student registered as a team.
- [ ] **T1.7 "Events I approve" list for faculty.** From me.
  - The faculty needs to find the published events they approve, to use the backup powers. Today they must open the event from the Events page.

## Group 5: Background jobs and storage

- [ ] **T5.1 Background job queue (pg-boss).** From me.
  - Move certificate PDF creation, waitlist promotion and email sending into a queue.
  - Jobs are safe to repeat, and retry on failure.
- [ ] **T5.2 Certificate file storage.** From me.
  - Today PDFs are saved on the local disk only. Decide: keep local for the project, or use a cloud bucket.

## Group 6: Quality and security

- [ ] **T6.1 Automated tests for Phase 2 to 6 backend.** Events, approval, team, registrations, waitlist, attendance, CSV, certificates, feedback, admin read endpoints. Include the new faculty powers (T1.3, T1.4).
- [ ] **T6.2 Frontend tests** for the main screens (login, events, register, certificates).
- [ ] **T6.3 Security review.** Review `npm audit` (13 vulnerabilities), rate limits on the new endpoints, and check that private data never appears on the public verify page.
- [ ] **T6.4 Dockerfiles and deployment notes.** For the final release.
- [ ] **T6.5 Update README.md** and the design notes so they match what is really built.

## Group 7: Report and presentation

- [ ] **T7.1 Report content** in the VTU format (chapters 1 to 8), with the new guide name, team names and title.
- [ ] **T7.2 Report figures.** Architecture diagram, event flow chart, database diagram, and the screen figures. Screen figures must be real screenshots of the working app, or clearly marked as "design mockups".
- [ ] **T7.3 Implementation slide** and the demo script, updated after the new features.


## Group 8: Additions

### Quick fixes (next)
- [x] **A1** Notify the approver (in-app and email) when the admin assigns them.
- [x] **A2** Sidebar stays fixed while scrolling.
- [x] **A3** Day, date and time at the top right of every page.
- [x] **A4** "Save draft" button beside "Submit for approval".
- [x] **A5** Faculty-created events are approved by the admin.
- [x] **A6** Static "Hackathons" page in the menu: coming soon.

### Features (after quick fixes, in this order)
- [ ] **A7** Event poster, rules and details, and conditions. Visible to participants, approver and admin.
- [ ] **A8** Poster thumbnails on the Events page and in notifications.
- [ ] **A9** Upload a certificate background per event (with T3.3).
- [ ] **A10** My profile for student, faculty and admin. Students see participant and organizer sections (extends T1.5).
- [ ] **A11** My certificates in two lists: participant/winner and organizer/volunteer.
- [ ] **A12** Activity log with details and time for every user. Admin sees all (replaces "Audit log").

### Before the demo
- [ ] **A13** Real email sending.
- [ ] **A14** Light and dark mode (after the new screens, so it is done once).
---

## Suggested order

1. Group 0, then Group 1 (T1.1, T1.2, T1.3, T1.4), because these change rules that other tasks depend on.
2. Group 2 (notifications).
3. Group 3 (scanner and certificate design).
4. T1.5, T1.6, then Group 4.
5. Group 5, then Group 6.
6. Group 7 last, so the report matches the final system.

## Information still needed from you

| For task | What I need |
|---|---|
| T0.1 | Failed browser test steps (or "none failed") |
| T1.1 | One example of the time problem (what you picked, what was shown) |
| T1.2 | Which case: (a), (b) or (c) |
| T1.3, T1.4 | `can.ts` and `ROLES_AND_PERMISSIONS.md`, and answers to the two open questions |
| T3.3 | Certificate sample or contents, college logo, signature names and titles |