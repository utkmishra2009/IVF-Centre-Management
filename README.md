# Sofscript · IVF Centre Management — Phase 1 (demonstration build)

> **Every Journey. Every Embryo. Every Detail.**
>
> DEMONSTRATION ENVIRONMENT — fictional patients and data. Not a clinically validated medical device or production EMR. Authentication and role switching are simulated in the browser and are **not** production-grade security.

A React + TypeScript + Vite single-page application that runs entirely in the browser. Data persists in IndexedDB (Dexie). No backend server is required.

Current build: **Batch 1 foundation + IVF Academy & Guided Demonstration Engine + Demo Data & Scenario Engine** (08-Dec-2026). See `IMPLEMENTATION_CHECKLIST.md` for what is complete and what each later batch adds.

---

## Requirements

- Node.js **22.12+** (`.nvmrc` provided)
- npm 10+

## Install & run locally

```bash
npm install
npm run dev          # http://localhost:5173
```

## Tests, type-check and production build

```bash
npm test             # Vitest + React Testing Library (38 tests)
npm run typecheck    # tsc -b
npm run build        # type-check + production build → dist/
npm run preview      # serve dist/ locally on :4173
```

`dist/` is the production output. All asset paths are relative (`base: './'`) and routing uses `HashRouter` (`/#/patients`), so the build works from any static host or sub-path **without server rewrite rules**.

Optional: `npm run build:preview-single` creates `dist-single/index.html`, one self-contained file for quick sharing.

---

## Deploying to Zoho Catalyst Slate

Slate hosts static/front-end apps from a Git repository or a ZIP upload. Menu labels can differ slightly between Catalyst console versions; the values below are what matter.

### Option A — Git integration (recommended)

1. Push this project to GitHub / GitLab / Bitbucket.
2. In the Catalyst console open your project → **Slate** → create a new app → connect the repository and branch.
3. Choose the **React / Vite** (or static) framework preset and set:
   - **Install command:** `npm install`
   - **Build command:** `npm run build`
   - **Output / publish directory:** `dist`
   - **Node version:** 22
4. Deploy. Every push to the branch rebuilds the app.

### Option B — ZIP upload

1. Zip the **project source** (without `node_modules` and `dist`) and upload it with the same build settings as above, **or**
2. Run `npm run build` locally and upload a ZIP of the **contents of `dist/`** as a static site (no build command).

### Routing / SPA fallback

No rewrite rule is needed: every route lives after `#` and is served by `index.html`. No local development URL is hard-coded anywhere.

---

## Using the demo

### Sign in / switch roles

On the login screen choose one of the eight demo roles (Administrator, Specialist, Nurse, Embryologist, Andrologist, Front Desk, Billing, Management) or type a username. Every account's password is **`Demo@123`**.

| Role | Username |
| --- | --- |
| IVF Administrator | `admin.rhea` |
| Fertility Specialist | `dr.ananya` |
| IVF Nurse | `nurse.priya` |
| Embryologist | `embryo.arjun` |
| Andrologist | `andro.rohit` |
| Receptionist | `reception.pooja` |
| Billing Executive | `billing.nikhil` |
| Clinic Management | `manager.lata` |

After sign-in, the **role switcher** in the top bar changes the signed-in demo user. Menus, dashboard, worklists and permitted actions change with it. Direct URLs to modules a role cannot open show an access notice.

### Reset demo data

**Settings → Demonstration data → Reset demo data** restores the original fictional dataset (dated relative to today). **Load fresh sample dataset** generates new values with the same relationships. Both ask for confirmation.

### IVF Academy — “Understand IVF. Learn the workflow. Experience the product.”

**Learn IVF** (sidebar → IVF Academy)
- 25 lessons, each answering the same 12 questions (what, why, how, when, who, department, data collected, module, output, next, exceptions, terms), with simple visuals and a 3-question knowledge check. A 25-question final assessment.
- Progress per demo user (completed / in progress / scores / recent / bookmarks), stored in this browser. Reset from the Academy page.
- Searchable glossary of 48 terms. Underlined terms anywhere in the app show the definition, clinical relevance, where the term appears in the application and its workflow stage.
- **Learn about this module** on every screen (and the **?** in the top bar): what, why, department, who operates it, mandatory fields, after Save, after Finalise, receiving modules, next step and mistakes to avoid.

**Experience IVF**
- **Complete IVF journey**: one fictional couple (Farah & Imran Qureshi) through 23 stages on the real screens, with branches to alternative paths (cancellation, failed fertilisation, no suitable embryo, freeze-all, FET, pregnancy milestones).
  - *Self-running*: navigates, spotlights, clicks and narrates on its own. Play / pause / previous / next / restart / exit, speed control, jump to any stage.
  - *Interactive*: you do each action. Clicks outside the spotlight are explained politely; Hint and Show me are always available. It never advances by itself.
- 8 hands-on tutorials that perform real, validated transactions: register a couple, mark an arrival, review a scan, record a dose, record a fertilisation check, verify a consent, record a payment, use contextual help. Each restores its scenario first, so it can be repeated.
- 8 role tours (they switch to that role, so permissions are real) and an 18-item scenario library.

**Starting a client presentation:** sign in as Management, open **IVF Academy → Experience IVF → Self-running demonstration**, pick *Fast* or *Normal* speed. Press Esc to pause; *Back to journey* returns from an alternative path.

### Demo Centre (sidebar → Learn & demo)

- **Scenarios**: 15 clinical + 15 operational-exception scenarios. Each shows couple, cycle, status, department, completed / pending stages and a plain-language explanation. Actions: Open scenario, Start guided demo, Self-running, View complete history, Load scenario, Reset scenario (only that couple's records).
- **Data health**: 12 integrity checks (embryo lineage, fertilisation records, cryostorage material and positions, dispositions, inventory counts, duplicate IDs, procedure / cycle / invoice links). Reports only — it never changes records.
- **Reset & restore**: full environment, fresh dataset, default users, masters, packages & consent templates, dashboard state.

### Global search

Press **Ctrl/⌘ + K** (or `/`) to search by name, phone, Couple ID, Patient ID, UHID, Cycle ID, Embryo ID or Cryo ID. Results respect the current role's permissions; recently opened couples and cycles appear first.

---

## Master enhancement — where things are

| Capability | Where in the app | Code |
| --- | --- | --- |
| HMIS search & couple linking (simulated) | Couples & patients → Register couple | `src/services/integrations/hmis.ts`, `src/modules/patients/PartnerSource.tsx` |
| Couple 360° workspace & journey | Open any couple → workspace | `src/modules/patients/CoupleWorkspace.tsx`, `src/services/journey.ts` |
| Consent documents & lifecycle | Workspace → Consents; Compliance → Template library | `src/data/consentTemplates.ts`, `src/services/consents.ts`, `src/modules/consents/` |
| Workflow validations | Everywhere (hard stop / warning / info) | `src/services/operations.ts`, `src/services/config.ts` |
| My Pending Tasks & smart alerts | Sidebar → My tasks; bell | `src/services/tasks.ts`, `src/modules/tasks/TasksPage.tsx` |
| Configuration masters | Administration → Configuration | `src/modules/administration/ConfigPanel.tsx` |
| Developer handover (architecture, HMIS/EMR ownership, APIs) | `DEVELOPER_HANDOVER.md` | — |
| Simulated Sofscript EMR (consultation, prescription, investigation order, clinical record) | Couple 360° → Clinical, cycle → Prescribe in EMR | `src/modules/emr/EmrPage.tsx`, `src/services/integrations/emr.ts` |
| A4 print preview (15 documents) | Print buttons across the app (`/print/:kind/:id`) | `src/modules/print/*` |
| Test Lab (345 executable scenarios) | Demo Centre → Test Lab (suites: Core clinical / Clinical & lab release / Front office & billing) | `src/services/testing/engine.ts`, `library.ts`, `commerce.ts`, `labTests.ts` |
| Cycle cockpit (next step, follicle chart, dose timeline, trigger, transfer, IUI, outcome, freeze-all) | Treatment cycles → open a cycle (`/cycles?cycle=ID`) | `src/modules/treatment-cycles/CycleCockpit.tsx`, `CycleActions.tsx`, `CycleCharts.tsx` |
| OPU egg grading (embryologists) | Cycle → “Grade eggs” (`/embryology/opu/:cycleId`) | `src/modules/embryology/OpuGradingPage.tsx` |
| Embryology workbench (Day 0–6) | Cycle → Lab → “Open embryo workbench” (`/embryology/workbench/:cycleId`) | `src/modules/embryology/WorkbenchPage.tsx` |
| Tank map, LN2 log, alarms & maintenance, renewals | Cryostorage | `src/modules/cryostorage/TankViews.tsx` |
| Lab services & masters | Administration → Configuration → Lab masters | `src/services/lab.ts`, `src/services/config.ts` (`lab`) |
| Clinical & lab guided demos | Demo Centre → F · Clinical & lab | `src/modules/academy/engine/flows.ts` |
| Appointments workspace (day / week / month / list, check-in, doctor-wise waiting list) | Appointments | `src/modules/appointments/`, `WaitingList.tsx`, `src/services/scheduling.ts` |
| 6-step booking · one-screen walk-in | Appointments → Book appointment / Walk-in (`/appointments/book`, `?walkin=1`) | `BookAppointmentPage.tsx`, `WalkInPage.tsx` |
| Motion (sliding indicators, sidebar tab, name tips, content fades) | Everywhere; respects reduced motion | `src/utils/glide.ts`, `src/styles/motion.css` |
| Billing dashboard, invoices, payments, advances, refunds, service catalogue | Billing | `src/modules/billing/`, `src/services/billing/service.ts`, `calc.ts` |
| Packages (assign, compare, utilisation, milestones, extend / hold / close / cancel) | Billing → IVF packages | `src/modules/billing/Packages.tsx`, `src/services/billing/packages.ts` |
| Treatment cost estimates (wizard, A4, real PDF, revise, convert) | Billing → Estimates (`/billing/estimates/new`, `/billing/estimates/:id`) | `src/modules/billing/Estimate*.tsx`, `src/services/billing/estimates.ts`, `pdf.ts` |
| Appointment / billing configuration | Seeded defaults in `DEFAULT_CONFIG` (types, schedules, holidays, rules, taxes, limits) | `src/services/config.ts`, `src/data/billingMasters.ts` |
| Integration simulator | Demo Centre → Integrations | `src/services/integrations/simulation.ts`, `systems.ts` |

Replacing a simulated system: implement the same interface (e.g. `HmisAdapter`) against the real API and export it instead of the mock — screens and tests stay the same.

## Architecture

```
src/
  app/              App bootstrap (DB init → providers → router)
  assets/brand/     Official Sofscript logo (supplied) + mark cropped from it
  components/       UI primitives, DataTable, Register frame, LearnPanel, brand
  config/           navigation, role permissions, cycle stage templates
  data/             Dexie database, reference masters, deterministic demo-data generator
  hooks/            useLive (reactive IndexedDB queries), useLookups
  layouts/          AppShell (sidebar, top bar, notifications, role switcher), GlobalSearch
  modules/          one folder per functional module (dashboard, patients, … administration)
  routes/           route table, auth + permission guards, HashRouter
  services/         repository (single data-access layer + audit), api/ (MOCK integrations)
  store/            session (simulated auth), toasts, UI state
  styles/           tokens.css (design tokens) → base → components → layout → login → modules
  types/            central entity model
  test/             Vitest suites
```

- **Single data layer.** Components never write to IndexedDB directly; `services/repository.ts` persists, generates IDs and writes an audit event for every change. Biological-material tables (embryos, oocytes, cryostorage, semen samples, movements, audit) **cannot be deleted** through the repository.
- **Live everywhere.** `useLive` subscribes to Dexie `liveQuery`, so a change in one module is reflected in every open screen and on the dashboard.
- **Consistent demo data.** `data/seed.ts` builds every record from the couple → cycle → procedure → oocyte → embryo → cryostorage chain. Tests verify that every embryo in cryostorage belongs to a real cycle and couple and that no identifier repeats.
- **Scenario engine.** `data/seed.ts` is deterministic (date + seed stored in IndexedDB), so any couple can be regenerated exactly — that is how *Reset scenario* works without touching other couples. `data/scenarios.ts` is the single registry used by the Demo Centre, the Academy library and the guided demos.
- **Guide engine.** `modules/academy/engine/` — flows are configuration (`flows.ts`); the overlay is generic. Steps target `data-tour` attributes and resolve `{couple:N}` / `{cycle:KEY}` / `{embryo:KEY:N}` tokens to real records. A test fails if any step points at a UI element that does not exist.
- **Transactions.** `services/workflows.ts` (permission-checked, audited) emits `ivf:action` events that tutorials use to validate the user's action.
- **Mock integrations.** `services/api` defines an integration interface (HMIS, LIS, messaging, payment gateway, national ART registry) with clearly marked mock implementations. Nothing external is connected.

### Brand & design system

The identity is taken from the supplied Sofscript logo: its eight bars run coral → brick → rose → plum → aubergine → indigo → navy (sampled exactly). That spectrum is the brand thread — the top ribbon, the journey bars on login, progress bars, the Academy mark. Everyday UI stays calm (ink on warm paper, white sheets) so clinical content leads. Plum is the interaction accent; coral is reserved for “now / today” and brand moments; status colours are separate.

Type: **Saira** (display — echoes the squared wordmark), **Fira Sans** (UI — echoes “Systems & Services Ltd.”), **Fira Mono** (identifiers). All bundled via Fontsource; no external requests. Tokens live in `src/styles/tokens.css`. Chart colours are brand-derived and checked with a colour-vision validator; every chart has a table view.

Icons & tags: every module has an app-icon tile (colour + glyph) used consistently across sidebar, headers, search and worklists; domain glyphs live in `src/components/icons/IvfIcons.tsx`. Status tags always pair a glyph with the word. Motion helpers (spring, momentum projection, rubber-band, velocity tracking) are in `src/utils/motion.ts`; polish styles in `src/styles/polish.css`.

Mobile: bottom tab bar (Today, two role-specific modules, Academy, Menu), navigation and drawers as bottom sheets, 44px touch targets, 16px inputs. Motion is critically damped and respects `prefers-reduced-motion` / `prefers-reduced-transparency`.

---

## Clinical safety notes

- The system never prescribes, never calculates doses, never decides trigger timing and never grades embryos. Clinical values in the demo dataset are illustrative and are labelled as clinician- or embryologist-entered.
- Consent templates are marked **DEMO – REQUIRES LEGAL VALIDATION**; they are not statutory forms and do not claim ART Act compliance.
- Success figures always state their denominator; the demo never marks a cycle successful without a recorded result.
