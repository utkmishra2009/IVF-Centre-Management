# Sofscript IVF Centre Management — Developer Handover

Status as of **15-Dec-2026**. This document describes what the React frontend does today, which parts are simulated, and what the backend team must build. Each statement is labelled as one of:

- **Working** — real logic in the browser, validated by the scenario suite.
- **Simulated** — an adapter that stands in for an external system; replace it with the real API.
- **Backend required** — not possible in a frontend-only prototype.

---

## 1. Product architecture

```
┌──────────────────────── Existing Sofscript products (systems of record) ────────────────────────┐
│  HMIS: patient master (UHID), demographics, hospital registration, hospital billing ledger     │
│  EMR : consultations, clinical notes, assessments, diagnoses, prescriptions, orders, documents  │
└───────────────▲───────────────────────────────▲───────────────────────────────────────────────┘
                │ search / link / register-route │ launch with context · read-only summaries
┌───────────────┴───────────────────────────────┴───────────────────────────────────────────────┐
│  IVF application (this repository) — specialised workflow & operations layer                   │
│  Couples · cycles & stages · monitoring coordination · IVF scheduling · andrology · embryology │
│  · witnessing · cryostorage & tanks · consents · IVF estimates / packages / IVF billing ·      │
│  IVF reports · Academy · Demo Centre                                                           │
└────────────────────────────────────────────────────────────────────────────────────────────────┘
```

**Stack.** React 19, TypeScript, Vite, Dexie (IndexedDB) for demo persistence, HashRouter. Hosting is static (Zoho Catalyst Slate). There is no backend.

**Layers.**

| Folder | Responsibility |
|---|---|
| `src/modules/*` | Screens (UI only; they call services) |
| `src/components/*` | Shared UI: `ActionDialog`, `Wizard`, `DataTable`, `EmrLaunch`, `PrintLink`, … |
| `src/services/*` | Business logic and validation — **the code the backend must re-implement server-side** |
| `src/services/integrations/*` | HMIS, EMR, LIS, RIS, payment, messaging, ART-registry adapters (**Simulated**) |
| `src/config/permissions.ts` | Central RBAC matrix used by menus, routes, buttons and services |
| `src/data/*` | Demo repositories: Dexie schema, deterministic seed, masters |
| `src/modules/print/*` | A4 print templates |
| `src/services/testing/*` | Scenario engine and the 345 executable scenarios |

## 2. HMIS responsibilities (system of record)

- Patient registration, UHID generation, demographics, patient search, existing records, hospital administration.
- Hospital-level appointments and the general billing ledger where the centre already uses them (see §11 and §13).
- **IVF behaviour.** The IVF app searches the HMIS by UHID, name or mobile. It supports all four pairings (existing/new × male/female). Existing patients are linked and never re-registered; duplicates are blocked. New patients go through the HMIS registration call. Demographic edits go back to the HMIS.
- Implementation: `src/services/integrations/hmis.ts` (`HmisAdapter` interface; `MockHmisAdapter` is **Simulated**). The screens are `PartnerSource.tsx` and `RegisterCouple.tsx`.

## 3. EMR responsibilities (system of record)

- Consultations, clinical notes, clinical assessments, diagnoses, prescriptions and medication orders, investigation orders, clinical authorisation and signed clinical documents.
- **The IVF app holds no clinical note or prescription editor.** It does two things:
  1. **Launches the EMR with context.** The launch carries patient ID, UHID, couple ID, treatment cycle ID, encounter ID (the appointment ID when launched from a consultation), the signed-in user and role, and the return address. See `emrContext` and `emrLaunchPath`.
  2. **Shows read-only summaries** returned by the EMR (`emrSummary`): latest final diagnosis, drafts, last consultation, investigation counts, prescriptions and signed documents.
- **Simulation.** The `/emr/*` screens (`src/modules/emr/EmrPage.tsx`) represent the existing EMR. They use a different look from the IVF app, show a banner saying "Simulated screen — no real EMR is connected", and always offer **Return to IVF application**. They save through the integration gate, so a simulated outage saves nothing.
- **Where the IVF app launches the EMR:**
  - Couple 360° → Clinical: consultation, investigation order, clinical record and new prescription.
  - Cycle → "Prescribe in EMR": the prescription carries the cycle; on signing, its orders appear on the IVF dose timeline with the `EMR-RX-…` reference.
  - Appointment in consultation → "Write note in EMR".
  - Clinical records (EMR) register → "Open in EMR".
- **Replacement point.** Swap `emrLaunchPath` for the approved EMR deep link, and swap `emrSummary`, `emrSaveAssessment`, `emrSavePrescription` and `emrOrderInvestigation` for EMR API calls (or webhooks into the IVF backend). No screen changes are needed.

## 4. IVF application responsibilities

Couple coordination, IVF journey and cycle-stage tracking, stimulation and monitoring coordination (scans, review, trigger), IVF-specific scheduling (monitoring, OPU, ET/FET, IUI, andrology), andrology, embryology, witnessing, oocyte and embryo traceability, transfer, cryopreservation, cryostorage and tanks, consent coordination, IVF estimates, packages and package utilisation, IVF-specific invoices, payments and refunds, IVF reports, administration of IVF masters, the Academy and the Demo Centre.

## 5. Integration boundaries and data ownership

| Data / transaction | Owner (system of record) | IVF app role | Status in prototype |
|---|---|---|---|
| Patient identity, UHID, demographics | HMIS | search, link, display, route to registration | Simulated adapter |
| Couple, cycle, stages, monitoring scans, trigger record | IVF | create / own | Working |
| Consultation note, assessment, diagnosis | EMR | launch + read-only summary | Simulated EMR screens |
| Prescription / medication order | EMR | receives orders; nurses record administration on the IVF dose timeline (stimulation coordination) | Simulated sync |
| Medication administration record (IVF stimulation doses) | IVF (mirror to EMR MAR if the hospital requires it) | own | Working; MAR sync is Backend required |
| Investigation order | EMR | launch | Simulated |
| Investigation result | LIS → EMR | read-only | Simulated (LIS adapter) |
| Procedure documentation (OPU, ET, IUI) | IVF (procedure-specific structured data); clinical narrative stays in EMR | own | Working |
| Oocytes, embryos, grading, witnessing, cryo devices, tanks | IVF | own | Working |
| Consent documents | IVF prepares from versioned templates; the signed document should be filed in the EMR document repository | own workflow, link signed copy | Working workflow; EMR filing is Backend required |
| IVF estimates, packages, utilisation | IVF | own | Working |
| IVF invoices, receipts, refunds | IVF, **or** posted to the HMIS ledger where the HMIS is the financial system of record | own or post | Working; ledger posting is Backend required |
| General hospital appointments | HMIS where available | IVF schedules IVF-specific visits; configurable | Working (IVF scheduling) |

## 6. Role and permission matrix

There are 11 roles: System Administrator, Clinic Manager, Receptionist, Fertility Specialist, IVF Nurse, OT/Procedure Staff, Embryologist, Andrologist, Billing Executive, Accounts Manager and Counsellor. **Administration → Roles & permissions** shows the live matrix, and `src/config/permissions.ts` is the source.

- **Module access** is `full`, `view` or none. It drives the sidebar, route guards (an access-denied screen is shown on a direct URL) and the "view" badge.
- **Actions** (36) map the requested verbs:

  | Verb | Actions |
  |---|---|
  | create / edit | `patient.register`, `cycle.create`, `monitoring.record`, `lab.*`, … |
  | submit | `consent.record`, `procedure.document` |
  | authorise | `consent.verify`, `lab.disposition.authorise`, `cryo.dispose.authorise`, `billing.approve`, `cycle.authoriseException` |
  | cancel | covered by `appointment.manage`, `cycle.advance` and `billing.approve` (refunds) |
  | print | `document.print` (+ module access, `canPrint()`) |
  | export | `data.export` (CSV buttons) |
  | configure | `admin.masters`, `admin.users`, `billing.packages` |

  Save Draft is part of each create action. Draft state is held per record (estimates, consents, EMR assessments).
- **The same check runs in the service layer.** `need()` in services throws "not permitted", so a hidden button is never the only protection in the demo.
- **Separations of duty** (tested): the requester cannot approve their own refund; the witness must be a different, clinical or laboratory user; only specialists finalise assessments and prescribe; only embryologists grade; billing roles cannot see embryology; OT staff cannot document procedures.
- **Frontend RBAC demonstrates the intended backend permissions; it is not security.** The server must enforce the same matrix.

## 7. Module and screen inventory

| Area | Routes | Notes |
|---|---|---|
| Work | `/dashboard`, `/tasks` | Role dashboards with live counts; task engine (`services/tasks.ts`) |
| Patients & couples | `/patients`, `/patients/:coupleId` (Couple 360°: Journey, Partners, Clinical, Cycles, Laboratory, Consents, Billing, Documents, Audit) | HMIS-linked |
| Appointments | `/appointments`, `/appointments/book` | IVF scheduling, queue, walk-in |
| Clinical records (EMR) | `/clinical` | Read-only mirror + "Open in EMR" |
| IVF operations | `/cycles`, `/cycles?cycle=ID` (cockpit), `/monitoring`, `/procedures` | |
| Laboratory | `/embryology`, `/embryology/opu/:cycleId`, `/embryology/workbench/:cycleId`, `/andrology`, `/cryostorage` | |
| Finance & compliance | `/billing` (invoices, dues, payments, advances, refunds, packages, estimates, services), `/billing/estimates/new`, `/billing/estimates/:id`, `/compliance`, `/reports` | |
| EMR (simulated) | `/emr/consultation`, `/emr/prescription`, `/emr/investigation`, `/emr/record` | outside the IVF shell |
| Print | `/print/:kind/:id` | outside the shell; A4 |
| Learning & demo | `/academy`, `/demo` | |
| Administration | `/administration` (Configuration incl. Lab masters, Masters, Roles & permissions, Users, Audit), `/settings` | |

## 8. End-to-end workflows (Working unless marked)

1. **Identify both partners in the HMIS** (UHID, name or mobile), link them or route to registration, then create the couple.
2. **Book the first consultation** (IVF scheduling), check the couple in and start the consultation.
3. **Write the consultation and assessment in the EMR** *(Simulated)*. Investigations are ordered there too; results come back read-only.
4. **Prepare and accept a billing estimate** (package or itemised; minimum, expected and maximum cost). Then assign the package.
5. **Generate the stage consents**, then sign and verify them. Nothing is signed automatically.
6. **Start the cycle.** The cockpit shows one plain-language next step per stage.
7. **Prescribe in the EMR** *(Simulated)*. Orders arrive on the dose timeline and nurses record each dose as given or missed.
8. **Scans, specialist review, then trigger.** Recording the trigger books the OPU or IUI about 36 hours later.
9. **OPU:** documentation with a readiness checklist, then OPU egg grading (witnessed).
10. **Insemination (IVF or ICSI) and the Day-1 check** create embryos from 2PN eggs. Days 2–6 are graded from the grading masters.
11. **Plan each embryo** as Transfer, Freeze or Culture. Then record the transfer (witnessed) and/or freeze at the suggested position.
12. **FET:** thaw with a label scan and witness, then transfer.
13. **IUI pathway:** trigger, then andrology sample preparation, then witnessed insemination.
14. **Outcome:** beta-hCG, then clinical scan, ongoing pregnancy and birth, or a recorded loss.
15. **Settle finances:** invoices, partial payments, allocations and refunds. Then close the cycle.

**Alternative paths:** cancel or hold with a reason; no mature eggs (ICSI blocked on immature eggs); failed fertilisation (no 2PN means no embryos); no suitable embryo (arrested or discard request with second-person authorisation); freeze-all; failed transfer or negative beta, then a new linked cycle (`linkedFromCycleId`); additional cycles.

## 9. Business rules (selection; full list in `services/*` and the scenario library)

- **Doses** are entered by clinicians and are never calculated. Duplicate drug orders over overlapping dates are blocked.
- **Scans:** one per cycle per day. The trigger is blocked while a scan awaits review.
- **Eggs:** the OPU egg count must equal the eggs registered; grading values must come from the master; eggs cannot be registered twice.
- **Culture:** a culture day cannot be recorded ahead of time; days are recorded in order; the maximum number transferred is a configurable rule.
- **Witnessing** (rule `R-WITNESS`, configurable) is required for dish labelling, sperm–egg match, transfer, freezing, thaw, IUI sample match and disposition.
- **Tanks:**
  - A Low LN2 alarm opens and clears itself from LN2 readings.
  - Other alarms must be acknowledged before they can be resolved.
  - A tank holding material cannot be taken out of service.
- **Storage renewal** needs a signed renewal consent and is billed once per period.
- **Estimates and invoices:** an estimate never becomes an invoice automatically. Conversion is explicit, and an expired estimate needs approval. Package utilisation cannot be duplicated.
- **Clinical records:** final records are never overwritten — an addendum is required. Biological material history is never deleted (moves, thaws and dispositions are logged).

## 10. Data entities and relationships

**Dexie schema** (`src/data/db.ts`, version 4):
- People: users, branches, patients, couples.
- Clinical and cycle: appointments, assessments\*, investigations\*, cycles, medications, monitoring, procedures.
- Laboratory: semenSamples, oocytes, embryos, witnessEvents.
- Cryostorage and tanks: cryoTanks, cryoItems, cryoMovements, ln2Log, tankAlarms, tankMaintenance.
- Consents and compliance: consentTypes, consents, complianceTasks, documents.
- Finance: packages, packageAssignments, packageUtilisation, estimates, services, invoices, payments, allocations, refunds.
- System: masters, audit, notifications, meta, hmis\*.

\* These are owned by EMR, LIS or HMIS respectively; they are mirrored locally for the demo.

**Key relationships:**

```
Couple ─┬─ Patient (F) ─ UHID (HMIS)         Cycle ─┬─ MedicationOrder (emrRef → EMR prescription)
        └─ Patient (M) ─ UHID (HMIS)                ├─ MonitoringVisit
Couple ─ Cycle(s) (linkedFromCycleId)               ├─ Procedure (OPU / ET / FET / IUI)
Oocyte (cycle, OPU) ─ fertilisation ─ Embryo ─ observations[day] ─ plan ─ status
Embryo / Oocyte / SemenSample ─ CryoItem ─ CryostorageLocation ─ CryoTank ─ ln2Log / alarms / maintenance
Consent (type, version, couple, cycle, procedure) · WitnessEvent (step, by, witness, reference)
Estimate (rootId, version) → Invoice (estimateId) · PackageAssignment → PackageUtilisation(source) → Invoice line
```

IDs are stable, human-readable and prefixed: `CPL-yy-nnnn`, `CYC-yy-nnnn`, `PRC-`, `OOC-`, `EMB-`, `CRY-`, `INV-`, `RCP-`, `RFD-`, `EST-`, `PKA-`, `WIT-`, `EMR-RX-…`.

## 11. Appointment logic

- **Configuration:** working hours, slot size, buffers, breaks, holidays, blocks and capacity per doctor (`services/config.ts`).
- **Statuses:** Scheduled (shown as Booked) → Confirmed → Arrived (shown as Checked in, at the desk) / Waiting → In Consultation → Completed. In Consultation can go back to Waiting (sent out mid-visit; arrival time kept). Side states are No Show, Cancelled and Rescheduled (with a limit).
- **Waiting list:** part of Appointments (`modules/appointments/WaitingList.tsx`), one doctor at a time, in arrival order (`checkedInAt`). Shows with-the-doctor, waiting and due-next; waiting time is computed from arrival. No separate queue module or route. Backend: `GET /appointments?date=today&doctor=…&status=Arrived,Waiting,In Consultation` sorted by `checkedInAt`.
- **Walk-ins** have a one-screen flow (`WalkInPage.tsx`) and are created directly as Waiting with `checkedInAt = now`.
- **Validation (`checkSlot`):** clinic hours, slot grid, past time, breaks, blocks, overlap and capacity, duplicate same-day couple visits.
- **Walk-ins** bypass the slot grid. If a walk-in arrives during a doctor's break, they are queued for when the break ends.
- **Notifications** are simulated through the messaging adapter. A messaging failure never blocks a booking.
- **Statuses are kept separate:** appointment status, clinical status (the EMR encounter) and financial status (`feeStatus`).
- If the HMIS already owns general appointments, keep IVF-specific scheduling (monitoring, OPU, ET/FET, IUI, andrology) here and link to the HMIS for general OPD visits.

## 12. Consent logic

- Templates are versioned (`data/consentTemplates.ts`, labelled DEMO/DRAFT).
- **Required consents per stage** come from `requiredConsents()`.
- **Lifecycle:** Draft → Pending signature → Signed (demo) → Verified, plus Expired, Withdrawn and Superseded (revision).
- **Procedures** hard-stop without a verified consent of the right type.
- **Print:** A4 print from the consent document.
- **Backend:** file the signed document in the EMR document repository and store its reference on the consent.

## 13. Billing and package logic

- **Calculation engine** (`services/billing/calc.ts`):
  - Line and invoice discounts are apportioned before tax.
  - Status is derived from money — an invoice is never "Paid" while anything is outstanding.
  - Advances are allocated through allocations.
  - Refunds need approval by someone other than the requester, then processing.
- **Estimates:** minimum, expected and maximum scenarios; validity; revisions (version chain); acceptance or rejection; explicit conversion; estimate versus actual.
- **Packages:**
  - Inclusions and exclusions with quantities, validity, milestones, hold, extension and cancellation with stage-based refund rules.
  - Utilisation is recorded per source and blocked once exhausted, expired or excluded.
- **HMIS ledger option:** where the HMIS is the financial system of record, the backend posts IVF invoices, receipts and refunds to the HMIS and keeps references. The IVF screens stay the same.

## 14. Print-format inventory (all Working; `/print/:kind/:id`, browser print / Save as PDF)

| Kind | Document | Opened from |
|---|---|---|
| `estimate` | Treatment estimate / revised estimate | Estimate detail |
| `estimate-actual` | Estimate versus actual | Estimate detail |
| `package` | Package details & utilisation | Package assignment |
| `invoice` | Invoice | Invoice drawer |
| `receipt` | Payment / advance receipt, refund voucher | Invoice ledger |
| `refund` | Refund receipt | Refunds list |
| `statement` | Outstanding statement | Couple 360° → Billing |
| `appointment` | Appointment confirmation | Appointment drawer |
| `schedule` | Daily schedule & theatre list | Appointments, Reports |
| `couple` | Couple summary | Couple 360° header |
| `cycle` | Treatment cycle summary | Cycle cockpit |
| `opu` | OPU worksheet | OPU procedure |
| `semen` | Semen analysis report | Andrology sample |
| `embryology` | Embryology report incl. grading and witnessing | Workbench |
| `cryo` | Cryostorage inventory / couple statement | Cryostorage, Reports |
| — | Consent forms | Consents (existing A4 print) |
| — | Clinical notes, prescriptions | **EMR print** (simulated "Print from EMR") |

Every document carries the centre, document reference, print date/time, the person printing, patient identifiers (name, sex, age, date of birth, UHID, couple ID) and a DEMO footer. Genuine PDF download (jsPDF) exists for estimates and invoices; in the hosted Claude preview, downloads are blocked by the viewer, but browser printing works.

## 15. Scenario test inventory and actual results

The suite has **345 executable scenarios**:

| Suite | Count |
|---|---|
| Core clinical | 149 |
| Front office & billing | 120 |
| Clinical & lab release | 56 |
| HMIS/EMR integration, print and access | 20 |

By type: Positive 111, Negative 121, Boundary 32, Exception 20, Integration 27, Role-based 34.

**How a scenario runs.** Each one runs real service code in a sandbox (snapshot → act as the role → compare actual with expected → restore). In the Test Lab, each case shows objective, preconditions, role, data, steps, expected, actual, pass/fail, explanation and a reset.

**Latest results (15-Dec-2026):**
- `npx vitest run`: 49/49 tests pass, including all 345 scenarios, with demo data verified unchanged afterwards.
- `WTL-001…005` (UI/UX refinement): walk-in lands only in the chosen doctor's list; starting a consultation removes the patient from the list; back-to-waiting keeps arrival time; completed/cancelled never listed; billing cannot call a patient in.
- Browser walkthroughs (Playwright, production build): the full guided-flow suite completes, including the product tour, the EMR hand-off and the three new role tours.

New in this release:
- `TC-EMR-001…009`: context launch, outage, assessment round-trip, prescription sync, no-cycle block, nurse block, timeout saves nothing, duplicate order.
- `TC-PRN-001…007`: invoice totals and identifiers, estimate scenarios, OPU worksheet, missing record, semen report, print rights, cryo counts.
- `TC-ACC-005…008`: OT, accounts, counsellor and export rights.

## 16. Backend API requirements (by service; mirror the function names in `src/services`)

| Area | Endpoints |
|---|---|
| Identity & RBAC | login/SSO with the HMIS, session; user–role–branch; server-side permission check per action |
| Couples | `POST /couples` (from two UHIDs), `GET /couples/:id` (360 aggregate), documents |
| Cycles | create, stage complete (evidence rules), hold/resume/cancel, freeze-all, close, linked cycles |
| Monitoring | scans (one per day), review, trigger (+ auto-schedule OPU/IUI) |
| Medication | receive EMR prescription (webhook), dose timeline, administration given/missed |
| Procedures | schedule, readiness checklist, complete (consent hard stop), transfer, IUI |
| Laboratory | OPU egg grading, insemination, Day-1 results, culture days, plans, discard request/authorise, witness events |
| Andrology | receive sample, analysis, preparation |
| Cryostorage | freeze, move, thaw (barcode), renew & bill, tanks, LN2 readings, alarms, maintenance |
| Consents | templates/versions, prepare, sign, verify, withdraw, revise; EMR document filing |
| Scheduling | slots, book, confirm, check-in, queue, reschedule, cancel, no-show, walk-in, blocks |
| Finance | services, packages, assignments, utilisation, estimates (versions, convert), invoices, payments, allocations, refunds (approve/process), discounts/waivers |
| Tasks & audit | task feed per role, immutable audit log |
| Reports | registers with filters; print data endpoints per print kind |

## 17. External integration requirements

| System | Need | Pattern |
|---|---|---|
| HMIS | patient search, get by UHID, validate UHID, register route, demographics update, (optional) ledger posting, (optional) general appointments | REST/FHIR `Patient`; deep link to registration |
| EMR | contextual launch (patient, UHID, couple, cycle, encounter, user), read summaries, receive signed prescriptions and assessments, investigation orders, document filing, print | deep link + REST/webhooks; SMART-on-FHIR launch is a good fit |
| LIS | results by patient | HL7 ORU / FHIR `Observation` |
| RIS | imaging reports | FHIR `DiagnosticReport` |
| Payment gateway | card/UPI charge, refund | provider SDK; never store card data |
| SMS/WhatsApp | appointment and reminder templates | provider API with DLT templates |
| ART registry | cycle submission | as per regulator format |
| Tank sensors (optional) | LN2 level / temperature telemetry | push to the alarms endpoint |

Each has a simulation switch (normal / timeout / failure) under **Demo Centre → Integrations** so failure handling can be shown honestly.

## 18. Known limitations

- **No backend.** Data lives in the browser (IndexedDB); RBAC is enforced only in the browser.
- **Simulated integrations.** HMIS, EMR, LIS, RIS, payment, messaging and the ART registry are all simulated. The EMR screens are stand-ins, not the real EMR.
- **Unvalidated clinical content.** Consent templates, grading masters, tariffs, taxes, reference ranges and timing rules are illustrative and must be validated by the centre.
- **Witnessing** records a second person; it is not RFID or barcode witnessing hardware. Tank levels are entered by staff (no sensors).
- **Not built yet:** a consent template *text* editor (versions and preview exist), a cross-module report builder, and an EMR MAR sync for stimulation doses.
- **PDF download** works only where the browser allows downloads; printing always works.
- **Not in scope:** sperm donor bank, egg donation, surrogacy and the andrology rebuild.
- **Waiting-list priority** is arrival order only. If the centre needs priority rules (e.g. procedures before consultations), they must be defined by the centre and added as configuration; none were invented.
- **Motion** uses CSS `linear()` springs (Chrome 113+, Safari 17.2+, Firefox 112+; older browsers get a cubic-bezier) and `@starting-style` for label fades (older browsers simply show labels without the fade).

## 19. Remaining development tasks

1. Backend services and database mirroring `src/services/*` rules (start with §20).
2. Real HMIS and EMR adapters (replace `MockHmisAdapter`, `emr.ts` functions); SSO.
3. Server-side RBAC and audit; branch scoping.
4. EMR document filing for signed consents; MAR mirroring if required by the hospital.
5. HMIS ledger posting (if the HMIS is the financial system of record).
6. Notification provider, payment gateway, registry submission.
7. Consent template text editor with approval workflow; report builder.
8. Validation of all masters and templates by the centre; accessibility and security review; load testing.

## 20. Recommended backend implementation sequence

1. Identity, users, roles and permissions; audit log.
2. HMIS patient search/link; couples.
3. EMR launch context + summary read (unblocks clinicians early).
4. Cycles, stages and evidence rules; tasks.
5. Scheduling (IVF-specific) and notifications.
6. Monitoring, trigger, EMR prescription intake and the dose timeline.
7. Procedures and consents (with hard stops).
8. Laboratory: andrology, eggs, embryos, witnessing.
9. Cryostorage, tanks and renewals.
10. Finance: services, packages, estimates, invoices, payments, refunds; HMIS ledger posting if applicable.
11. Reports and print data endpoints.
12. External integrations (LIS, RIS, payment, registry), then hardening.
