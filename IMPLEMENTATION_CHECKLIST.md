# Implementation checklist

Last updated: **08-Dec-2026** · Batch 1 + IVF Academy & Guided Demonstration Engine + Demo Data & Scenario Engine + UX polish round

Legend: ✅ done · 🟡 live register (real, linked data; full entry forms in the batch shown) · ⏳ scheduled · 🔌 simulated / mock

## Build status

| Item | Result |
| --- | --- |
| `npm run build` (tsc strict + Vite) | ✅ success |
| `npm test` | ✅ 8 files · 47 tests passing · no React warnings |
| Browser walkthrough of every guided flow (Playwright, production build) | ✅ 52 / 52 flows complete — journey (23 stages), 8 tutorials with real transactions, 8 role tours, 30 scenario demos, 5 library demos; every spotlight target found |
| Self-running journey (auto mode, fast) | ✅ all 23 stages, 77 s, no missing targets |
| Route sweep | ✅ 264 route-views (8 roles × 25 routes at 1366 px + 375 / 1024 / 1920 px) — no console errors, no horizontal overflow, no empty pages |

## Batch status

| Batch | Scope | Status |
| --- | --- | --- |
| 1 | Foundation: login, design system, shell, navigation, roles, demo data, persistence | ✅ |
| — | **Redesign**: official logo, brand spectrum identity, decluttered screens, mobile-first navigation | ✅ |
| — | **IVF Academy & Guided Demonstration Engine** (separate brief) | ✅ |
| — | **Demo Data & Scenario Simulation Engine** (separate brief) | ✅ |
| 2 | Patient & couple editing, appointment calendars, clinical assessment forms | ⏳ (registration + arrivals already live) |
| 3 | Cycle creation & stage completion, medication orders, monitoring entry, procedure documentation | ⏳ (scan review + dose recording already live) |
| 4 | Oocyte grid, day-wise observation entry, grading forms | ⏳ (fertilisation check + disposition authorisation already live) |
| 5 | Tank map, freeze / move / thaw entry, consent templates editor | ⏳ (consent sign + verify already live) |
| 6 | Package editing, invoice generation, report builder, PDF | ⏳ (payment recording already live) |
| 8 | Final QA, code-splitting, Slate deployment | ⏳ |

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

Register couple (with duplicate prevention) · mark arrived / no-show / complete · scan review with documented decision · record medication dose · fertilisation check (creates embryos for 2PN only) · two-person disposition authorisation · consent sign + verify (unblocks procedure) · record payment (balance-checked) · master configuration

## Known limitations

- One-tap dashboard actions exist for consent verification and check-in only; other worklist items open their screen (full entry forms arrive with batches 2–6).
- Drag-to-dismiss applies to drawers / bottom sheets on phones; dialogs keep the standard close.


- Not every module has full entry forms yet (see batches 2–6 above); registers are live and linked.
- Lesson and glossary content is a simplified educational draft — requires IVF clinical review.
- Learning progress lives in the browser (per demo user), not on a server.
- Authentication and role permissions are browser simulations, not security controls.
- Consent templates are DEMO – REQUIRES LEGAL VALIDATION; no government registry, LIS, payment gateway or messaging is connected (mock adapters only).
- Bundle ~1.4 MB (≈417 KB gzipped); route-level code-splitting planned for Batch 8.
- In the hosted claude.ai preview, CSV downloads are blocked by the viewer sandbox (they work in the real build).
