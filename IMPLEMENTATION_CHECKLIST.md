# Implementation checklist

Last updated: **15-Dec-2026** · … + Product consolidation + **UI/UX refinement (motion, screen space, Appointments workspace with doctor-wise waiting list, one-screen walk-in)** — see `DEVELOPER_HANDOVER.md`

Legend: ✅ done · 🟡 live register (real, linked data; full entry forms in the batch shown) · ⏳ scheduled · 🔌 simulated / mock

## Build status

| Item | Result |
| --- | --- |
| `npm run build` (tsc strict + Vite) | ✅ success |
| `npm test` | ✅ 9 files · 49 tests passing — including the scenario suite, which executes all **345** Test Lab scenarios (149 core clinical + 120 appointment / waiting list / billing / package / estimate + 56 clinical & lab + 20 EMR / print / access) and verifies the demo data is unchanged afterwards |
| Browser walkthrough of every guided flow (Playwright, production build) | ✅ 72 / 72 flows complete (re-run after the UI/UX refinement, incl. the one-screen walk-in) — journey (23 stages), 25 tutorials with real transactions (incl. product tour, EMR hand-off IVF → EMR → IVF, egg grading, culture day, plan & freeze, trigger, IUI hand-over, LN2 refill, renew & bill, outcome), 11 role tours, 30 scenario demos, 5 library demos; no console errors |
| Route sweep | ✅ 1,134 route-views (11 roles × 82 routes at 1366 px + 375 / 1024 / 1920 px, incl. the 4 simulated EMR screens and 13 print documents) — no console errors, no empty pages; horizontal overflow of wide print tables at 375 px fixed and re-checked. Re-run after the UI/UX refinement: one overflow (estimate filters at 375 px) found and fixed |

## Batch status

| Batch | Scope | Status |
| --- | --- | --- |
| 1 | Foundation: login, design system, shell, navigation, roles, demo data, persistence | ✅ |
| — | **Redesign**: official logo, brand spectrum identity, decluttered screens, mobile-first navigation | ✅ |
| — | **IVF Academy & Guided Demonstration Engine** (separate brief) | ✅ |
| — | **Demo Data & Scenario Simulation Engine** (separate brief) | ✅ |
| — | **Master Enhancement** (HMIS integration, Couple 360°, journey, consents, Demo Centre testing, configuration) | ✅ phases 1–7 — see below |
| — | **Appointments, Billing, Packages & Billing Estimation** (two briefs) | ✅ phases A–F — see below |
| — | **Clinical & Lab** (oocyte grading, embryology workbench, IUI, cryo tanks, cycles & monitoring) | ✅ phases L1–L6 — see below |
| — | **Product consolidation** (HMIS/EMR systems of record, RBAC, print, Demo Centre, handover) | ✅ phases P1–P7 — see below |
| — | **UI/UX refinement** (motion, screen space, Appointments workspace, waiting list, walk-in) | ✅ R1–R6 — see below |
| 2 | Patient & couple editing, clinical assessment forms | ⏳ (registration, full appointment management already live) |
| 3 | Cycle creation & stage completion, medication orders, monitoring entry, procedure documentation | ✅ cycle cockpit: prescribe, scans, review, trigger, transfer, IUI, hold / resume / cancel / freeze-all / close, outcomes |
| 4 | Oocyte grid, day-wise observation entry, grading forms | ✅ OPU grading wizard + embryology workbench |
| 5 | Tank map, freeze / move / thaw entry, consent templates editor | ✅ tank map, LN2 log, alarms, maintenance, renewals, freeze / move / thaw (template text editor still ⏳) |
| 6 | Package master editing UI, report builder | ⏳ (invoices, payments, refunds, packages, estimates, real PDF already live) |
| 8 | Final QA, code-splitting, Slate deployment | ⏳ |


## UI/UX refinement — phase report (15-Dec-2026)

Rule applied: nothing was added unless it removes a step, a screen or a doubt. No new module, navigation item, dashboard or dependency.

### R1 — Motion (one ~90-line observer, CSS only; no animation library)
- ✅ `utils/glide.ts` measures the selected item of every tab strip, segmented control, the sidebar, the mobile tab bar and the search palette and writes four CSS variables; `styles/motion.css` draws a sliding indicator. No component had to opt in, and without JS the static selected styles remain.
- ✅ Sidebar: the selected item is a tab that slides between items and runs into the page (concave corners, divider covered); a hover pill follows the pointer; labels fade in after the width settles on expand.
- ✅ Collapsed sidebar: a dark name tip beside the item under the pointer or keyboard focus, gliding between items; Escape hides it. Collapsed links get an `aria-label` (labels are hidden) and drop the duplicate native `title`.
- ✅ Content changes: modules fade in (opacity only, so fixed and sticky children are unaffected); tab panels, accordions (`details.fold`) and booking-wizard steps ease in; status tags cross-fade colour.
- ✅ Timing: critically damped spring (no overshoot) via CSS `linear()`, 360 ms to settle, ~120 ms to read as "arrived"; cubic-bezier fallback. Every transition retargets from where it is, so a fast second click redirects mid-flight. Nothing blocks input.
- ✅ `prefers-reduced-motion`: no travel, short fades only. Print hides all indicators.
- Already present and kept: dialog, drawer, popover, toast, skeleton and spinner animations; mobile bottom-sheet navigation.
- Not added (no user value found): collapsible navigation groups, closing animations on drawers (closing stays instant so routine work isn't slowed).

### R2 — Screen space
- ✅ Content width cap raised from 1,360 px to 1,720 px, so wide monitors use the screen instead of a central column.
- ✅ Page headers: on screens ≥ 1,200 px the actions sit beside the title instead of under it (saves ~50 px on every module).
- ✅ Billing KPIs sit in one row of eight on wide screens. IDs in tables no longer break mid-identifier.

### R3 — Appointments workspace
- ✅ Day view = schedule table + doctor-wise waiting list side by side (stacked with the waiting list first below 1,200 px). The old "Waiting queue" and "Doctor schedule" cards are merged into the waiting list.
- ✅ Schedule columns trimmed so rows stay on one or two lines: time · patient + UHID · visit (+ doctor when not filtered) · status with fee · one next action.
- ✅ One next action per status, the same in the table, the waiting list and the drawer: Booked/Confirmed → **Check in**; Checked in at the desk → **Mark waiting**; Waiting → **Start in EMR** (clinicians; opens the EMR consultation with context and a way back) or **Call in** (front desk); In consultation → **Complete**. The drawer adds **Back to waiting** (sent out for a scan; keeps the original arrival time, so the patient keeps their place).
- ✅ Status names made consistent on the dashboard (Booked / Checked in).

### R4 — Doctor-wise waiting list (inside Appointments; no queue module)
- ✅ Doctor tabs with live waiting counts (doctors off today listed separately); selection is kept in the URL (`?wl=`).
- ✅ Per doctor: hours and booked/capacity, "running late" note, **With the doctor**, **Waiting** (queue number, name, Couple/Walk-in badges, UHID, visit type, booked time, arrival time, early/late flag, waiting time refreshed every 30 s, long waits in red) and **Due next** (next three booked, with Check in).
- ✅ Completed, cancelled, rescheduled and in-consultation visits never appear as waiting. Order is arrival order; no clinical priority rules were invented (see limitations).
- ✅ Demo data: today's checked-in patients arrive a realistic 20–90 minutes before the demo is opened, not at their booked time.

### R5 — Walk-in registration (one screen)
- ✅ Replaces the six-step wizard for walk-ins with one screen and four visible steps: **Identify patient** (HMIS search / existing HMIS registration) → **Visit & doctor** (who attends, optional department filter, visit type, doctor with waiting count; the treating consultant and the only active cycle are preselected) → **Confirm** (always-visible panel: UHIDs, department, arrival "now", expected queue number, fee or package cover) → **In waiting list** (reference, arrival time, queue number, fee; "Back to appointments" opens that doctor's list).
- ✅ Cycle link and remarks are optional and collapsed. Nothing already in the HMIS is asked again.

### R6 — Verification
- ✅ `tsc -b`, `vitest` (49 tests incl. **345** scenarios; 5 new: WTL-001…005), production build.
- ✅ Playwright: 72 / 72 guided flows clean (walk-in tutorial updated for the one-screen flow); route sweep 1,134 route-views, no console errors — one 375 px overflow (estimate filter bar) found and fixed; screenshots reviewed at 375 / 1,024 / 1,440 / 1,920 px.

## Product consolidation — phase report (15-Dec-2026)

Rules applied throughout: no feature proliferation, no fake functionality, no unnecessary backend complexity.

### P1 — Audit (findings acted on)
- Clinical assessment UI was a read-only register with a "coming soon" banner, but the journey required finalised assessments → resolved by the **EMR hand-off** (assessment written in the EMR, read-only in IVF).
- Prescribing lived in the IVF cockpit (duplicate of EMR responsibility) → moved to **Prescribe in EMR**; signed EMR prescriptions arrive on the IVF dose timeline with their `EMR-RX` reference.
- Seven "What’s coming" placeholders were stale or unbuilt → removed; real gaps are listed in the handover.
- Andrology had no entry screens → receive / analysis / preparation added (existing validated services).
- Estimate and invoice "Print" opened a PDF pop-up that is blocked in many hosts → replaced by the A4 print preview (browser print); PDF download kept.
- CSV export was available to every role → gated by `data.export`.

### P2 — HMIS / EMR boundaries
- ✅ `services/integrations/emr.ts`: context launch (patient, UHID, couple, cycle, encounter, user, return), read-only summary, simulated writes behind the integration gate; EMR added to the simulation switchboard
- ✅ Simulated EMR screens `/emr/*` with distinct chrome, simulation banner, retry on failure and **Return to IVF application**
- ✅ Launch points: Couple 360° Clinical tab (EMR summary card), cycle cockpit, appointment in consultation, Clinical records (EMR) register
- ✅ Ownership matrix and replacement points in `DEVELOPER_HANDOVER.md` §3–§5

### P3 — Navigation & RBAC
- ✅ Groups: Work · Patients & couples · IVF operations · Laboratory · Finance & compliance · Learn & demo · Administration
- ✅ 11 roles (added OT/Procedure Staff, Accounts Manager, Counsellor) with dashboards, quick actions, bottom tabs, role tours and logins; `document.print`, `data.export` verbs; one `canPrint()` rule for buttons and the print page

### P4 — Print management
- ✅ `/print/:kind/:id` A4 preview + browser print for 15 document kinds (see handover §14), each with identifiers, reference, print time, signatures and DEMO footer

### P5 — Demo Centre
- ✅ Four sections: Guided product tour · Complete IVF journey · Department demonstrations (role days, front office & billing, clinical & lab) · Scenario testing
- ✅ New walkthroughs: product tour (9 stops), EMR hand-off (IVF → EMR → IVF, guide continues inside the EMR screen), OT / Accounts / Counsellor role tours; the journey now runs as Administrator regardless of the previous role

### P6 — Tests
- ✅ 20 new scenarios (EMR 9, Print 7, Access 4) — total **340**, all passing in `npx vitest run`

### P7 — Handover
- ✅ `DEVELOPER_HANDOVER.md` — 20 sections: architecture, ownership, permissions, inventory, workflows, rules, entities, appointment/consent/billing logic, print inventory, test results, API and integration requirements, limitations, remaining work, backend sequence

## Clinical & Lab release — phase report (14-Dec-2026)

Design goal: one obvious next step per screen, pre-filled normal values, bulk entry, plain language, the role that does each step named on the button, and every critical step witnessed.

### Phase L1 — Data & masters
- ✅ Dexie v4: `witnessEvents`, `ln2Log`, `tankAlarms`, `tankMaintenance`; oocyte grading, structured embryo grade parts, trigger, freeze-all, pregnancy milestones / loss, IUI and transfer details, embryo plan, tank LN2 level / capacity / threshold
- ✅ Lab masters (Administration → Configuration → **Lab masters**): oocyte feature options + normal value, embryo grading systems (Istanbul, Gardner, ASEBIR, centre scale — switch on/off), stages per culture day, witness rule, LN2 threshold, renewal window, trigger → OPU / IUI hours, beta-hCG day
- ✅ Services in `src/services/lab.ts` (all validated, permission-checked, audited); deterministic seed states for every workflow (`src/data/labSeed.ts`)

### Phase L2 — Cycles & monitoring (cycle cockpit, `/cycles?cycle=ID`)
- ✅ Stage rail + **one “Next step” card** in plain words with the responsible role and a single primary button; disabled buttons say who does the step
- ✅ Follicle chart (left / right ovary dots + leading-follicle line, hover read-out), endometrium trend, scan log
- ✅ Drug-dose timeline — tap a due dose square to record it (overdue doses can be marked missed)
- ✅ Prescribe (dose written by the clinician, never calculated; duplicates blocked), add scan (FET: lining only; one scan per day), review with phrase starters, trigger (books OPU / IUI ~36 h later), hold / resume / cancel with reasons, convert to freeze-all, close cycle
- ✅ Outcome: beta-hCG → clinical scan (sacs / heartbeats) → ongoing → birth, or pregnancy loss; each milestone separately, nothing predicted

### Phase L3 — Oocyte grading & embryology workbench
- ✅ OPU grading wizard (`/embryology/opu/:cycleId`, embryologists only): tap-to-change maturity tiles with “All mature”, quality grid pre-set to normal (non-normal highlighted), overall grade pre-filled from the master definition and overridable, witness, count must equal the OPU record; correction with reason until insemination
- ✅ Workbench (`/embryology/workbench/:cycleId`): Day 0–6 strip, “due now” task, insemination (usable eggs pre-selected, sample–couple check), Day-1 check (“Mark all 2PN, then change the exceptions”), one form per culture day for all embryos, day grid, Transfer / Freeze / Culture plan, freeze at the suggested free position, discard request (second-person authorisation unchanged)

### Phase L4 — IUI
- ✅ Trigger → andrology prepares the sample in one form (receive + analyse + prepare, label witnessed) → specialist records the IUI (sample match witnessed, volume / catheter / ease) → follow-up with beta-hCG due date

### Phase L5 — Cryo & tanks (Cryostorage)
- ✅ Tank cards with LN2 gauges (threshold line), occupancy, alarm and overdue-maintenance tags
- ✅ Tank map: canister × goblet × position, colour by material, renewal-due ring, audit-flag outline, search lights positions, tap for details and witnessed Move
- ✅ LN2 log with trend chart; refill / level check (auto-raises and auto-clears Low LN2 alarm); alarms acknowledge → resolve; maintenance tasks complete and reschedule; tank out of service blocked while it holds material
- ✅ Renewals: days left, consent status, **Renew & bill** in one step (needs signed renewal consent; one invoice per period)
- ✅ Tasks / alerts: egg grading due, tank maintenance overdue, tank alarms and renewals now open the exact tab; lab tasks open the workbench

### Phase L6 — Demo Centre, tests, QA
- ✅ 56 new executable scenarios (Test Lab suite “Clinical & lab release”): Oocyte Grading 10, Embryology Workbench 12, Witnessing 4, IUI 5, Cycle Monitoring 8, Cycle Outcome 5, Cryo Tanks 8, Storage Renewal 4 — positive, negative, boundary and role-based
- ✅ Demo Centre section **F · Clinical & lab**: 10 guided walkthroughs with real transactions (egg grading → insemination, culture day, plan & freeze, trigger, cycle review, IUI across andrology → specialist, LN2 alarm, tank map, renew & bill, outcome); each switches role (step-level hand-over supported) and restores its couple first
- ✅ Presenter notes for the cockpit, lab and tanks
- ✅ Workflow fix found in QA: a walk-in arriving during the doctor’s break is queued for the end of the break instead of being refused

## Appointments, Billing, Packages & Estimation — phase report (08-Dec-2026)

### Phase A — Data entities & central services
- ✅ Separate stores (Dexie v3): service catalogue, allocations, refunds, package assignments, package utilisation, estimates; existing invoices / payments / appointments extended (backward compatible — legacy `Scheduled` reads as Booked, `Arrived` as Checked in)
- ✅ One calculation engine (`services/billing/calc.ts`): line → discount → taxable → tax → total; invoice-level discount apportioned before tax; outstanding = total − (payments + allocations − processed refunds); status always derived from money (never “Paid” with a balance; fully waived = Adjusted)
- ✅ Configurable masters: 18 appointment types, doctor schedules (days, hours, breaks, slot length, capacity, buffer, senior fee), holidays, blocks, delays, reschedule / refund rules, tax codes, role discount limits, billing and estimate rules
- ✅ Deterministic seed (v3): 35 services, 7 packages (1 inactive), 31 assignments with utilisation from real clinical records, advances, a pending refund, 9 estimates across every status (incl. a v1→v2 revision and a converted one)

### Phase B — Appointments
- ✅ Dashboard: Day (worklist + doctor-wise waiting queue + doctor load), Week, Month and List views; date navigation; doctor filter; compact status chips; KPI strip (today, to confirm, waiting, in consultation, completed, fees pending)
- ✅ 6-step booking (`/appointments/book`): patient (IVF couple / HMIS search / new registration) → context → type (from master) → doctor (schedule, fee, queue) → date & slot grid (free / full / break / blocked / past with reasons) → review (package cover or fee) → confirmation with Appointment ID, SMS (simulated), schedule + worklist + tasks updated
- ✅ Couple visit = one shared appointment, never duplicated per partner; duplicates blocked across partners
- ✅ Statuses Draft → Booked → Confirmed → Checked in / Waiting → In consultation → Completed; Rescheduled (original kept, new record linked, package cover moves), Cancelled (reason, by whom, refund policy), No Show (explicit only, never automatic)
- ✅ Check-in with identity verification, arrival early / on time / late, queue position, waiting time incl. doctor delay; walk-ins join the queue immediately (outside slot capacity)
- ✅ Contextual drawer actions; disabled actions say why (“Check-in opens on the appointment day”)
- ✅ Fee logic: package coverage check at booking and at collection; Paid / Package covered / Waived / Refunded; completion never depends on payment

### Phase C — Billing
- ✅ Dashboard tiles (click to filter): today’s collections, billed, outstanding, paid, pending, partially paid, refunds to action (+ discount approvals), package utilisation; period filter
- ✅ Tabs: Invoices · Payments · Advances · Refunds · IVF packages · Estimates · Service catalogue
- ✅ Invoice drawer: items with discount / tax, totals, ledger (payments, allocations, refunds), partial / full payment (Cash, UPI, Card, NEFT, Bank Transfer, Cheque, simulated gateway), allocate advance, discount / waiver (role limit → approval, four-eyes), add service, refund request → approve → process, cancel (blocked when money received), audit trail, **real PDF** + print
- ✅ Manual invoice from the catalogue (draft or generated); service catalogue editor (price, tax, active) — issued invoices keep their snapshot price

### Phase D — Packages
- ✅ Master with code, category, base / discounted price, validity, inclusions with quantities, exclusions, cycles, milestones, refund policy, cancellation rules, active flag
- ✅ Assignment wizard: couple → cycle → package (fit-first, side-by-side comparison of up to 3) → review milestones → confirm (package invoice raised); duplicate / inactive / wrong-cycle blocked
- ✅ Assignment drawer: utilisation per service, milestones (financial only, never block clinical work unless configured), records, refund eligibility; charge a service (covered → utilisation; excluded / exhausted → explicit confirmation → separate invoice); extend (manager, grace period), hold / resume, close (unused listed), cancel (refund **request** per policy, never automatic)

### Phase E — Billing Estimation
- ✅ Worklist with analytics (issued, acceptance and conversion rate, average, accepted-not-invoiced, expiring ≤ 7 days) and filters
- ✅ 6-step wizard (`/billing/estimates/new`) with a running cost summary (category bar, min / expected / max); package vs itemised with typical-cost comparison; included / optional / conditional / excluded items; quantity ranges
- ✅ A4 “TREATMENT COST ESTIMATE” on screen and as a **real PDF** (jsPDF + autoTable): header, patient info, cost table, summary, scenarios, package details, terms, signatures, page numbers, demo watermark
- ✅ Share by email / WhatsApp (simulated — says so; failure path shown), copy number, reprint; acknowledgement (never invoices); revise → new version with change highlighting; duplicate; cancel; controlled conversion (confirm items, package-covered never billed, cycle picker, expired needs manager); estimate vs actual by category

### Phase F — Demo Centre, tasks, QA
- ✅ **115 new executable scenarios** in 16 categories (Appointment Booking, Doctor Scheduling, Check-in & Queue, Reschedule & Cancel, Walk-in, Consultation Billing, Invoice Management, Partial & Advance Payments, Refunds, Discounts & Waivers, Package Assignment, Package Utilisation, Package Expiry, Package Cancellation, Integrated Workflows, Billing Estimation) — positive, negative, boundary, exception, role-based and integration; each with preconditions, test data, steps, expected, actual, pass / fail and a **recovery action**; CSV export includes all fields
- ✅ Required cases: package-covered appointment (CBL-003), double-charge attempt (CBL-002 / CBL-004 / INT-104), partial → outstanding → settlement (PAY-001 / INT-106), cancellation + refund approval (RFD-001 / INT-107)
- ✅ Test Lab suite switch: All · Clinical & lab · Front office & billing
- ✅ 5 new guided demos (book, walk-in, assign package, estimate, approve refund) + updated check-in, front-desk, billing and manager tours; new “E · Front office, packages & billing” section and 5 presenter notes
- ✅ Tasks / alerts: pending confirmations, refund approval / processing, discount approvals, packages expiring, overdue payment milestones, estimates expiring
- ✅ Fixes found on the way: date-difference direction in investigation-validity and package-grace rules; dialog scrim stacking above dialogs; PDF plugin interop in the production bundle

## Master Enhancement — phase report (08-Dec-2026)

### Phase 1 — Design system & shell
- ✅ Login already had password visibility, remember me, forgot-password, validation and failure states; added a visible loading state and a help hint after repeated failures
- ✅ Selective neomorphism only on small controls: segmented toggles, chips, journey nodes, the new configuration switches. Forms, tables, worklists, modals and documents stay conventional
- ✅ Shared finding pattern (Hard stop / Warning / Information, each with “What to do” and the rule ID); toasts moved to top-centre so they never cover sheet actions
- ✅ Breadcrumbs, module tiles, contextual help (“What is OPU?” panel in the procedure drawer)

### Phase 2 — Patients, couples, HMIS
- ✅ `src/services/integrations/hmis.ts` — **HmisAdapter interface** + `MockHmisAdapter` (search, demographics, UHID validation, registration, demographic write-back). Swap the adapter for real APIs; screens are unchanged
- ✅ Simulated HMIS master patient index (`hmis` table, Dexie v2): every IVF patient plus 25 HMIS-only people, including multiple “Sharma” matches, a person registered twice, and incomplete demographics
- ✅ Registration per partner: **Existing HMIS patient** (search → select → link) or **New patient** (UHID issued by simulated HMIS). All four combinations supported; checks run for both partners before anything is written
- ✅ Blocks: duplicate UHID / HMIS look-alike, wrong sex for slot, same person twice, already linked to an active couple, incomplete demographics (complete inline → written back), HMIS timeout / failure (retry or register-new recovery)
- ✅ **Couple 360° workspace** `/patients/:coupleId`: header (IDs, UHIDs with HMIS/new badges, contacts, status, consultant), journey tracker, stage panel, tabs — Partners, Clinical, Cycles, Laboratory, Consents, Billing, Documents, Audit timeline; pin couples; recent couples
- ✅ Global search adds appointment IDs; couple results open the workspace

### Phase 3 — Workflow, tasks, alerts
- ✅ Journey engine (`src/services/journey.ts`) derived from real records and the configurable stage master (18 stages; only those applicable to IVF/ICSI/IUI/FET shown). States: Completed, In Progress, Pending, Not Started, On Hold, Cancelled, Failed
- ✅ Stage panel: status, required documentation, records, required consents, pending tasks, responsible department, next step, “Mark stage complete” (evidence-checked)
- ✅ Operations service with validations: appointments (slots, clinic hours, doctor off-days, duplicates, double-booking, walk-in, reschedule), clinical (finalise rules, final records immutable, duplicate investigations), cycles (duplicate active cycle, consent/investigation/assessment pre-checks, hold/cancel/resume, stage evidence, outcome, closure), procedures (readiness + documentation), andrology/embryology (witness, traceability, MII/2PN rules), cryostorage (occupied/out-of-range positions, consent, witness, barcode match, renewal), billing (packages, invoices, duplicates, association)
- ✅ **My Pending Tasks** `/tasks` — generated from live records with priority, due date, status, department, couple/cycle and a direct “Open”; saved filter preference
- ✅ **Smart alerts** in the bell — Critical / Action required / Reminder / Informational, configurable rules, simulated-integration failures surfaced and labelled

### Phase 4 — Consent management
- ✅ 21 fictional templates (`src/data/consentTemplates.ts`) covering all 19 requested categories + IUI + disposition: document number, version, effective date, purpose, paragraph explanations, risks, alternatives, declarations, mandatory fields with pre-fill sources, signatories
- ✅ A4 print-ready document with centre header, IDs, DEMO watermark and banner, signature blocks (patients, consultant, witness), date/time, interpreter; Print and “PDF” (print-to-PDF, simulated)
- ✅ Lifecycle: Generated (Draft) → Save draft → Submit for signature (mandatory fields enforced) → Record signatures (demo, never automatic; both partners/witness/consultant required) → Verify → New version (old Superseded) / Withdraw (procedure re-blocked) / Expired
- ✅ Consent-mapping master drives **Pending Consents** per stage and per cycle type; procedure readiness uses the same mapping; wrong patient / wrong template / outdated / expired consents are rejected
- ✅ Version history and audit history (previous → new status, reason) inside each consent

### Phase 5 — Demo Centre
- ✅ Demo dashboard: Mode A (normal application) vs Mode B (guided client demonstration with presenter notes linked to the proving tests); complete journey (self-running or presenter-driven); department demonstrations (switch role + guided tour); scenario library by type
- ✅ **Test Lab** — scenario engine (`src/services/testing`): each case has ID, title, module, department, type, role, preconditions, test data, steps, expected, actual, pass/fail, explanation, reset. Runs REAL workflow code as the scenario’s role inside a database sandbox (snapshot → execute → compare → restore)
- ✅ **149 scenarios**: Registration 18 · Appointments 14 · Clinical 12 · Treatment cycle 23 · Laboratory 18 · Cryostorage 15 · Consent 19 · Billing 13 · Integration 13 · Access 4 — Positive, Negative, Boundary, Exception, Integration and Role-based
- ✅ Coverage dashboard from execution records (total, executed, passed, failed, not executed, positive / negative pass rate, module coverage); Run one / Run all in view / Reset results / CSV / Print
- ✅ Integration simulator: HMIS, LIS, RIS, payment gateway, SMS/WhatsApp, ART registry — each switchable Normal / Timeout / Failure, try-it buttons, integration log; all labelled SIMULATED

### Phase 6 — Configuration
- ✅ Administration → **Configuration**: consent-to-stage mapping (add / remove / severity), consent template master (enable/disable; regulated templates flagged), journey stages (rename / enable), workflow validation rules (Hard / Warning / Info / Off + parameters), alert rules (category / on-off), clinic hours, slot length, doctor availability, investigation validity — stored in the demo database and **read live by the workflows** (proved by TC-CYC-003)
- ✅ Compliance → Template library (A4 preview by category) and Stage mapping view

### Phase 7 — Data, integration & QA (executed)
- ✅ Dataset v2: HMIS index, document repository (≈150 fictional documents derived from real records), `hmisSource` on every patient; automatic regeneration when an older dataset is found
- ✅ `npm test`: 49 passing (scenario suite runs 149 cases, all pass, data verified unchanged)
- ✅ Browser: Test Lab “Run all” — 149 / 149 passed in Chromium (~52 s with sandbox restore)
- ✅ Browser: consent lifecycle end-to-end through the UI (generate → complete → submit → sign → verify) succeeded
- ✅ Guided flows and route sweep re-run after the changes (results in the delivery note); a real bug found and fixed — the “Learn while you work” tutorial inherited the previous tutorial’s role and opened a screen that role cannot access

## UX polish round (apple-design)

- ✅ **Icons**: custom IVF glyph set drawn on Lucide's grid (couple, today, cycle, ovary, oocyte, embryo, blastocyst, sperm, cryo tank, consent, rupee receipt, scan) — `src/components/icons/IvfIcons.tsx`
- ✅ **App-icon tiles**: one colour + glyph per module (`src/config/moduleIcons.tsx`), used in the sidebar, page headers, mobile header, search results, quick actions, Needs-attention rows and key numbers — the same module always looks the same
- ✅ **Status tags**: every status shows a glyph + word + tint (Completed ✓✓, Pending ⧗, Frozen ❄, Missed ✕, Signed ✍ …) — never colour alone; **type tags** for IVF / ICSI / IUI / FET / procedures
- ✅ **Graphics**: couple avatars (two overlapping initials) on Today and the couples register; embryo development glyphs (zygote → 4-cell → 8-cell → morula → blastocyst; thaw tint) in the embryo register and day-wise strip; spectrum progress ring
- ✅ **Quick actions (+ New)**: role-aware menu of the 2–3 jobs each role does most (register couple, verify consents, record payment, review scans, record doses, fertilisation check, check-in…) plus the guided tour
- ✅ **One-tap actions with Undo**: Verify a signed consent and Check in an arrival directly from the dashboard; the list updates instantly, a 5-second Undo toast (with a time-left bar) appears, and the real, permission-checked transaction commits only after the grace period
- ✅ **Next-step card** in the cycle drawer: progress ring, the next stage, its department, what it's waiting on, and a button straight to the screen where it's done
- ✅ **Fluid sheets**: drawers enter and leave along the same path via a critically damped spring; on mobile they're grab-able bottom sheets (grabber + header) that track 1:1, rubber-band when pulled up, project momentum on release (fling to dismiss) and settle with a damping-0.8 spring; interruptible mid-flight
- ✅ **Feedback on pointer-down**: buttons, rows, tiles and tabs compress instantly; subtle haptic on commits where supported
- ✅ **Materials**: translucent top bar and tab bar (backdrop blur); active tab gets a tinted pill in its module colour; tab labels shortened (Today · Couples · Visits · Cycles · Embryos …)
- ✅ Respects `prefers-reduced-motion`, `prefers-reduced-transparency` and `prefers-contrast: more`
- ✅ Verified: 47 unit tests; 52 guided flows (one flaky timing in the batch run passes on re-run); 264-view route sweep clean; drag / rubber-band / fling-to-dismiss checked in a mobile browser

## Redesign (previous round)

- ✅ Official Sofscript logo on login, sidebar, mobile header, favicon, About; mark cropped from the supplied file; correct proportions verified
- ✅ Identity from the logo's sampled spectrum; Saira / Fira Sans / Fira Mono; warm paper + white sheets; plum accent; coral for “now”
- ✅ Light sidebar with shorter labels and seven groups; full module names on page titles
- ✅ Top bar reduced to search, DEMO pill, help, notifications, one account/role menu (branch moved inside)
- ✅ Dashboard decluttered: Needs attention (prioritised) · Today (merged timeline with “now” marker) · 4–5 role-specific key numbers · 2 role charts; everything else under “Filters & more numbers” / “Show all charts”
- ✅ “Coming in a later batch” notes collapsed into a quiet disclosure
- ✅ Mobile: bottom tab bar, navigation and drawers as bottom sheets, 44px targets, 16px inputs, coach card docked above the tab bar

## IVF Academy & Guided Demonstration — acceptance criteria

- ✅ Academy dashboard: welcome, progress ring, completed / in progress / not started, average score, resume, recommended next, recently accessed, bookmarks
- ✅ 25 learning categories with real content, each answering the 12 questions, simple visuals for 6 lessons
- ✅ Contextual help on every module (“Learn about this module” + top-bar ?): adds operator, mandatory fields, after Save, after Finalise, receiving modules
- ✅ Central glossary (48 terms): full form, definition, clinical relevance, where in the app, related workflow; shown on hover / focus / tap
- ✅ Reusable tutorial engine: spotlight, target lookup by `data-tour`, coach card, next / previous / skip / pause / resume / restart / minimise, progress, completion, keyboard (← → Esc)
- ✅ Action validation: clicks on targets, transaction events (`ivf:action`), wrong-click explanation, Hint, Show me, missing-target fallback
- ✅ Self-running mode: navigates, spotlights, performs clicks, narrates; speed Slow / Normal / Fast; jump to any stage
- ✅ Interactive mode never advances by itself (only Skip / Show me)
- ✅ Complete IVF journey (23 stages) with branching to 6 alternative paths and “Back to journey”
- ✅ 8 role-based demonstrations, running as that role
- ✅ 8 tutorials performing real transactions on demo data (auto-restore their scenario first)
- ✅ Scenario library: 18 demonstrations on existing records
- ✅ Knowledge assessments (3 per lesson) + 25-question final; score, explanations, retry, pass mark
- ✅ Progress per demo user persisted in localStorage; resume / restart / reset
- ✅ Test guarantees no flow points at a missing UI element or unresolved record
- 🟡 Lesson content is educational and **must be clinically reviewed** before real-world use

## Demo Data & Scenario Engine — acceptance criteria

| Entity | Required | Generated |
| --- | ---: | ---: |
| Couples / patients | 25 / 50 | 25 / 50 |
| Doctors / nurses / embryologists / andrologists | 5 / 5 / 3 / 2 | 5 / 5 / 3 / 2 (21 staff in total) |
| Appointments | 60 | 165 |
| Clinical assessments | 40 | 48 |
| Investigations | 150 | 178 |
| Treatment cycles | 25 | 32 |
| Monitoring visits | 60 | 90 |
| Medication orders / administration records | 50 / 75 | 78 / 597 |
| Procedures | 30 | 30 |
| Semen samples | 20 | 51 |
| Oocytes | 60 | 108 |
| Embryos / day-wise observations | 50 / 150 | 54 / 236 |
| Cryostorage records | 25 | 25 (+31 movement records) |
| Consents | 50 | 90 |
| Invoices | 40 | 56 (62 receipts incl. 1 refund) |

- ✅ 15 primary scenarios (S01–S15) incl. new: no suitable embryo, thawing exception, pregnancy milestones (beta-hCG ≠ clinical ≠ ongoing ≠ live birth)
- ✅ 15 exception scenarios (E01–E15): on hold, missed appointment, overdue follow-up, pending medication, missing consent, pending embryologist authorisation, incomplete documentation, duplicate registration prevention, pending lab worklist, cancelled procedure, cryostorage movement, inventory discrepancy, equipment alert, outstanding billing, package refund — all visible in worklists / dashboard / notifications
- ✅ Demo Centre scenario manager: name, description, Couple ID, patient, treatment, Cycle ID, status, department, completed / pending stages; Open, Start guided demo, View complete history, Reset scenario, Load scenario
- ✅ Deterministic seed (date + seed stored); no duplicates on re-initialisation; user-created records persist until a reset
- ✅ Reset: full environment, fresh dataset, single scenario, users, masters, packages & consent templates, dashboard state — all with confirmation
- ✅ Data health dashboard: 12 checks, status / description / affected record / suggested correction; read-only (test proves it detects an injected fault without fixing it)
- ✅ Dashboards calculate everything from stored records (tests cover updates after a transaction)
- ✅ “Demo data – fictional record” on every record view; persistent DEMO indicator in the header
- ℹ️ IDs keep the established format (CPL-26-0001, PAT-000101, CYC-26-0001, OOC-26-0004-01, EMB-26-0004-01) rather than the brief's example format, to preserve consistency with Batch 1; every ID is stable across modules

## Live transactions (validated, permission-checked, audited)

Register couple (with duplicate prevention) · prescribe · scans (incl. FET lining) · trigger · OPU egg grading · insemination · culture-day grading · embryo plan · freeze at suggested position · transfer (fresh / FET) · thaw with label scan · IUI sample prep + insemination · freeze-all · hold / resume / cancel / close cycle · pregnancy milestones · LN2 log · tank alarms & maintenance · storage move · renew & bill · book / confirm / check in / start / complete / reschedule / cancel / no-show / walk-in · collect / waive fee · invoices, payments, advances, allocations, discounts, refunds · package assign / utilise / extend / hold / close / cancel · estimates (create, generate, share, acknowledge, revise, convert) · scan review with documented decision · record medication dose · fertilisation check (creates embryos for 2PN only) · two-person disposition authorisation · consent sign + verify (unblocks procedure) · record payment (balance-checked) · master configuration

## Known limitations

- **Product consolidation:** the EMR screens are simulations of the existing Sofscript EMR; no EMR or HMIS API is connected. Consent template text editing and a cross-module report builder are not built (see handover §19).

- **Clinical & Lab release:** grading masters, stage lists, the overall-grade pre-fill (count of non-normal features), trigger → OPU / IUI timing, beta-hCG day and LN2 thresholds are illustrative demo values — validate with the embryology lead and IVF specialists. Tank levels and alarms are entered by staff (no sensor / probe integration). Witnessing is a recorded second person, not an RFID / barcode witnessing system. Andrology rebuild, sperm donor bank, egg donation and surrogacy are not part of this release.

- **HMIS, LIS, RIS, payment gateway, messaging and ART registry are simulated.** Items needing real integration: HMIS patient search / demographics / UHID issue / write-back (`HmisAdapter`), LIS results, RIS reports, payment gateway, SMS/WhatsApp provider, ART registry submission format.
- **Needs IVF-specialist validation:** journey stages, stage evidence rules, investigation validity periods, every rule in the validation master, alert rules, the MII/2PN checks, consent-to-stage mapping.
- **Needs legal validation:** all 21 consent templates (wording, signatories, validity), especially donor, embryo donation (disabled by default), disposition and storage templates, against the ART (Regulation) Act 2021 and rules.
- Documents: upload is simulated (file name and size only). Estimates and invoices produce real PDF files (jsPDF); consents and reports use print-to-PDF.
- Payment gateway, SMS / WhatsApp / e-mail sharing and refund transfers are simulated (references are generated, nothing is sent or charged). Tax codes and rates are illustrative demo configuration — confirm with finance / legal advisers.
- Money is held as rupees with 2-decimal rounding in the browser; a production ledger needs server-side accounting, numbering series and GST invoicing rules.
- PDF fonts have no ₹ glyph, so PDFs print “INR”.
- Scenario tests run in the browser against IndexedDB; they are functional checks of the prototype logic, not a substitute for backend testing.
- Some seed consents pre-date the document engine; they are populated from records the first time “Complete fields” is opened.

- One-tap dashboard actions exist for consent verification and check-in only; other worklist items open their screen (full entry forms arrive with batches 2–6).
- Drag-to-dismiss applies to drawers / bottom sheets on phones; dialogs keep the standard close.


- Not every module has full entry forms yet (see batches 2–6 above); registers are live and linked.
- Lesson and glossary content is a simplified educational draft — requires IVF clinical review.
- Learning progress lives in the browser (per demo user), not on a server.
- Authentication and role permissions are browser simulations, not security controls.
- Consent templates are DEMO – REQUIRES LEGAL VALIDATION; no government registry, LIS, payment gateway or messaging is connected (mock adapters only).
- Bundle ~1.4 MB (≈417 KB gzipped); route-level code-splitting planned for Batch 8.
- In the hosted claude.ai preview, CSV and PDF downloads are blocked by the viewer sandbox (they work in the real Slate build; Print still opens the PDF where pop-ups are allowed).
