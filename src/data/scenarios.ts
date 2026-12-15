/* ==========================================================================
   Scenario registry — ONE source of truth for the Demo Scenario Manager,
   the Academy scenario library and the guided demonstrations.
   Scenarios point at records that the deterministic seed already creates
   (by couple number and cycle key), so no tutorial invents its own data.
   Tokens: {couple:N} → Couple ID, {cycle:KEY} → Cycle ID.
   ========================================================================== */
import type { RoleId } from '../types/entities';

export interface ScenarioExplain {
  what: string;
  why: string;
  clinical: string;
  department: string;
  role: string;
  entered: string;
  afterSave: string;
  outcome: string;
  ifFails: string;
  next: string;
}

export interface Scenario {
  id: string;
  kind: 'primary' | 'exception';
  title: string;
  summary: string;
  couple: number;
  cycleKey?: string;
  treatment: string;
  department: string;
  role: RoleId;
  /** Route that shows the scenario's own records. */
  open: string;
  explain?: ScenarioExplain;
  /** Stage list for scenarios without a treatment cycle. */
  stages?: { label: string; done: boolean }[];
  /** Guided demonstration steps (shared with the Academy library). */
  tour: TourStep[];
}

export interface TourStep {
  title: string;
  body: string;
  route?: string;
  target?: string;
  action?: 'click' | 'read' | 'event';
  event?: string;
  hint?: string;
}

const learn = (route: string, title = 'Learn about this module'): TourStep => ({
  title,
  body: 'Every screen has its own guide: what it is for, who uses it, what each field means and what happens next. Open it whenever you are unsure.',
  route,
  target: 'learn-screen',
  action: 'read',
});

export const SCENARIOS: Scenario[] = [
  /* ------------------------------ PRIMARY ------------------------------ */
  {
    id: 'S01',
    kind: 'primary',
    title: 'New couple registration',
    summary: 'A couple registered yesterday, waiting for their first consultation today.',
    couple: 19,
    treatment: 'Not started',
    department: 'Front Office',
    role: 'receptionist',
    open: '/patients?couple={couple:19}',
    stages: [
      { label: 'Female partner registered', done: true },
      { label: 'Male partner registered', done: true },
      { label: 'Couple ID linked', done: true },
      { label: 'Initial consultation booked', done: true },
      { label: 'General consent signed', done: false },
      { label: 'Fertility assessment', done: false },
    ],
    explain: {
      what: 'The first step: each partner gets their own patient record, and both are linked under one Couple ID.',
      why: 'Fertility treatment involves two people. Separate records keep each person’s history accurate; the link keeps the journey together.',
      clinical: 'Nothing clinical yet — this is identification, contact details and basic history.',
      department: 'Front Office',
      role: 'Receptionist',
      entered: 'Names, dates of birth, phone numbers, address, blood group, basic medical history, referral source and the treating consultant.',
      afterSave: 'Patient IDs, UHIDs and a Couple ID are generated. The couple appears in search, appointments and billing.',
      outcome: 'A complete couple profile, ready for fertility assessment.',
      ifFails: 'Without registration nothing else can be booked or billed. Duplicate registrations are blocked by phone number and name + date of birth.',
      next: 'Initial consultation and fertility assessment.',
    },
    tour: [
      { title: 'Open the couple register', body: 'Every couple lives in Patient & Couple Management.', route: '/patients', target: 'nav-patients', action: 'click' },
      { title: 'Find the new couple', body: 'Sanjana and Akash registered yesterday. Open their record.', route: '/patients?q={couple:19}', target: 'row-{couple:19}', action: 'click' },
      { title: 'Two people, one journey', body: 'Each partner has their own profile; the Couple ID links them. Notice the general consent is still pending.', route: '/patients?couple={couple:19}', target: 'drawer', action: 'read' },
    ],
  },
  {
    id: 'S02',
    kind: 'primary',
    title: 'Initial fertility assessment',
    summary: 'Investigations are back; the female assessment is still a draft awaiting the specialist.',
    couple: 20,
    treatment: 'Assessment',
    department: 'Reproductive Medicine',
    role: 'specialist',
    open: '/clinical?q={couple:20}',
    stages: [
      { label: 'History taken', done: true },
      { label: 'Investigations resulted', done: true },
      { label: 'Female assessment', done: false },
      { label: 'Male assessment', done: false },
      { label: 'Diagnosis & treatment plan', done: false },
    ],
    explain: {
      what: 'The specialist reviews both partners — history, examination, ultrasound, hormone tests and semen analysis.',
      why: 'The right treatment depends on understanding why the couple has not conceived.',
      clinical: 'Tests such as AMH and AFC indicate egg reserve; semen analysis checks sperm count and movement.',
      department: 'Reproductive Medicine',
      role: 'Fertility Specialist',
      entered: 'Findings, investigation results, working diagnosis and treatment plan.',
      afterSave: 'A draft can be edited; a finalised note is locked and attributed to the specialist.',
      outcome: 'A documented assessment and plan.',
      ifFails: 'A draft left unfinalised appears on the specialist’s pending documentation list.',
      next: 'Treatment cycle creation.',
    },
    tour: [
      { title: 'Clinical assessments', body: 'Assessments for both partners are stored here.', route: '/clinical?q={couple:20}', target: 'nav-clinical', action: 'read' },
      { title: 'A draft waiting for sign-off', body: 'Draft notes are not part of the signed record until the specialist finalises them.', route: '/clinical?q={couple:20}', target: 'table', action: 'read' },
      learn('/clinical?q={couple:20}'),
    ],
  },
  {
    id: 'S03',
    kind: 'primary',
    title: 'Active IVF stimulation',
    summary: 'Day 11 of stimulation. Today’s scan is recorded and waits for consultant review.',
    couple: 3,
    cycleKey: 'A3',
    treatment: 'ICSI',
    department: 'Nursing · Ultrasound · Reproductive Medicine',
    role: 'specialist',
    open: '/cycles?cycle={cycle:A3}',
    explain: {
      what: 'Daily hormone injections help several follicles grow; repeated scans track the response.',
      why: 'More mature eggs give the laboratory more chances to create embryos.',
      clinical: 'Follicles are measured in millimetres on each ovary; hormone levels are checked alongside.',
      department: 'Nursing, Ultrasound, Reproductive Medicine',
      role: 'Nurse (injections), sonographer (scans), specialist (review)',
      entered: 'Medication administration, scan measurements, endometrial thickness, hormone results.',
      afterSave: 'Scans join the cycle timeline and wait for the specialist’s review.',
      outcome: 'A traceable stimulation record ready for the trigger decision.',
      ifFails: 'An unreviewed scan stays on the specialist’s pending list.',
      next: 'Clinical review and trigger decision.',
    },
    tour: [
      { title: 'The cycle record', body: 'Every activity of this treatment attempt hangs off one Cycle ID.', route: '/cycles?q={cycle:A3}', target: 'row-{cycle:A3}', action: 'click' },
      { title: 'Where are we?', body: 'The timeline shows completed, current and upcoming stages — monitoring is in progress.', route: '/cycles?cycle={cycle:A3}', target: 'cycle-timeline', action: 'read' },
      { title: 'Today’s scan waits for review', body: 'The sonographer recorded the scan; only the specialist can review it and document the decision.', route: '/monitoring?review=Pending Review', target: 'table', action: 'read' },
    ],
  },
  {
    id: 'S04',
    kind: 'primary',
    title: 'OPU and egg retrieval',
    summary: 'Ovum pickup is happening this morning; the partner’s sample has been collected.',
    couple: 11,
    cycleKey: 'A11',
    treatment: 'IVF',
    department: 'Procedure Theatre · Embryology',
    role: 'specialist',
    open: '/procedures?cycle={cycle:A11}',
    explain: {
      what: 'Under sedation, a fine needle guided by ultrasound collects eggs from the follicles.',
      why: 'IVF needs the eggs outside the body so they can meet sperm in the laboratory.',
      clinical: 'Timed about 34–36 hours after the trigger injection, as decided by the clinician.',
      department: 'Procedure Theatre, then Embryology',
      role: 'Fertility Specialist with nursing and anaesthesia',
      entered: 'Anaesthesia, follicles aspirated, oocytes retrieved, findings, complications.',
      afterSave: 'Each egg gets its own ID and appears on the embryology worklist.',
      outcome: 'Oocytes handed over to the laboratory.',
      ifFails: 'Without a verified OPU consent the procedure cannot be completed.',
      next: 'Sperm preparation and fertilisation.',
    },
    tour: [
      { title: 'Today’s procedures', body: 'OPU is scheduled for 09:30. Its consent has been verified.', route: '/procedures?q={cycle:A11}', target: 'table', action: 'read' },
      { title: 'The partner’s sample', body: 'The andrology lab has received the sample; preparation is pending.', route: '/andrology?q={cycle:A11}', target: 'table', action: 'read' },
    ],
  },
  {
    id: 'S05',
    kind: 'primary',
    title: 'Conventional IVF',
    summary: 'Eggs were inseminated three days ago; six embryos are developing.',
    couple: 5,
    cycleKey: 'A5',
    treatment: 'IVF',
    department: 'Embryology Laboratory',
    role: 'embryologist',
    open: '/embryology?cycle={cycle:A5}',
    explain: {
      what: 'Each egg is placed with thousands of prepared sperm and fertilisation happens naturally in the dish.',
      why: 'Used when sperm quality is good enough to fertilise eggs without help.',
      clinical: 'Next morning the embryologist looks for two pronuclei (2PN) — the sign of normal fertilisation.',
      department: 'Embryology Laboratory',
      role: 'Embryologist',
      entered: 'Insemination time, fertilisation result per egg, day-wise observations.',
      afterSave: 'Every normally fertilised egg becomes an embryo record linked to its egg.',
      outcome: 'A complete conventional IVF laboratory record.',
      ifFails: 'If no egg fertilises normally, the cycle follows the failed-fertilisation pathway.',
      next: 'Day-wise embryo development.',
    },
    tour: [
      { title: 'Embryos of this cycle', body: 'Each embryo ID is derived from its cycle and its egg, so it can be traced back.', route: '/embryology?cycle={cycle:A5}', target: 'table', action: 'read' },
      { title: 'From egg to embryo', body: 'Switch to Oocytes to see which eggs fertilised normally (2PN).', route: '/embryology?cycle={cycle:A5}', target: 'tab-oocytes', action: 'click' },
    ],
  },
  {
    id: 'S06',
    kind: 'primary',
    title: 'ICSI workflow',
    summary: 'Seven mature eggs were injected yesterday. The Day 1 fertilisation check is due now.',
    couple: 7,
    cycleKey: 'A7',
    treatment: 'ICSI',
    department: 'Embryology Laboratory',
    role: 'embryologist',
    open: '/embryology?view=oocytes&cycle={cycle:A7}',
    explain: {
      what: 'An embryologist injects one sperm directly into each mature (MII) egg.',
      why: 'Used when sperm count or movement is low, or fertilisation failed before.',
      clinical: 'Only mature MII eggs can be injected. Fertilisation is checked 16–18 hours later.',
      department: 'Embryology Laboratory',
      role: 'Embryologist',
      entered: 'Maturity of each egg, ICSI time, fertilisation result per egg.',
      afterSave: 'Normally fertilised eggs (2PN) become embryos with their own IDs.',
      outcome: 'A complete ICSI record with embryos created.',
      ifFails: 'Eggs left unchecked stay on the lab worklist as “fertilisation pending”.',
      next: 'Embryo development and grading.',
    },
    tour: [
      { title: 'Eggs awaiting the Day 1 check', body: 'These injected eggs need their fertilisation result recorded.', route: '/embryology?view=oocytes&cycle={cycle:A7}', target: 'table', action: 'read' },
      { title: 'Record the check', body: 'Embryologists record the result for each egg here. Normal results create embryos automatically.', route: '/embryology?view=oocytes&cycle={cycle:A7}', target: 'btn-record-fert', action: 'read' },
    ],
  },
  {
    id: 'S07',
    kind: 'primary',
    title: 'Embryo development & selection',
    summary: 'Day 5: several blastocysts. Transfer is booked for today; arrested embryos await a disposition decision.',
    couple: 6,
    cycleKey: 'A6',
    treatment: 'ICSI',
    department: 'Embryology Laboratory · Procedure Room',
    role: 'embryologist',
    open: '/embryology?cycle={cycle:A6}',
    explain: {
      what: 'Embryos are observed on set days; the embryologist records stage, cell count, fragmentation and grade.',
      why: 'Observations help the clinician and embryologist choose which embryo to transfer or freeze.',
      clinical: 'A good grade does not guarantee pregnancy. Grading is a recorded observation, not a prediction.',
      department: 'Embryology Laboratory',
      role: 'Embryologist, with the consultant for selection',
      entered: 'Day, stage, cell count, fragmentation, grade (from the centre’s grading master), remarks, image.',
      afterSave: 'The embryo’s history grows day by day.',
      outcome: 'Embryos ready for transfer, freezing or authorised discard.',
      ifFails: 'Embryos without a disposition remain “in culture” on the worklist.',
      next: 'Transfer and / or freezing.',
    },
    tour: [
      { title: 'Day 5 embryos', body: 'Grades such as 4AA are entered by embryologists using the centre’s grading system.', route: '/embryology?cycle={cycle:A6}', target: 'table', action: 'read' },
      { title: 'Transfer today', body: 'The embryo transfer is scheduled at 12:00 with consent already verified.', route: '/procedures?q={cycle:A6}', target: 'table', action: 'read' },
    ],
  },
  {
    id: 'S08',
    kind: 'primary',
    title: 'Embryo cryopreservation',
    summary: 'A freeze-all cycle: four embryos vitrified and stored with exact tank positions.',
    couple: 9,
    cycleKey: 'D1',
    treatment: 'ICSI (freeze-all)',
    department: 'Embryology Laboratory',
    role: 'embryologist',
    open: '/cryostorage?q={couple:9}',
    explain: {
      what: 'Embryos are vitrified (flash-frozen) and stored in liquid nitrogen at −196 °C.',
      why: 'Allows transfer later — for safety reasons (e.g. OHSS risk) or to keep surplus embryos.',
      clinical: 'Each embryo sits on a labelled carrier in a precise tank → canister → goblet → position.',
      department: 'Embryology Laboratory',
      role: 'Embryologist, with a witness',
      entered: 'Embryo ID, device, freezing time, witness, storage location, consent reference.',
      afterSave: 'The embryo’s status becomes Frozen and it appears in the cryostorage inventory.',
      outcome: 'Fully traceable frozen inventory.',
      ifFails: 'Freezing without verified cryopreservation consent is blocked.',
      next: 'Frozen embryo transfer in a later cycle.',
    },
    tour: [
      { title: 'Frozen inventory for this couple', body: 'Each row is one storage device with its exact location.', route: '/cryostorage?q={couple:9}', target: 'table', action: 'read' },
      { title: 'Every movement is recorded', body: 'Freeze, move, thaw and disposal events are never deleted.', route: '/cryostorage?q={couple:9}', target: 'tab-moves', action: 'click' },
    ],
  },
  {
    id: 'S09',
    kind: 'primary',
    title: 'Frozen embryo transfer (FET)',
    summary: 'An embryo frozen in a previous cycle was thawed and transferred in a new FET cycle.',
    couple: 13,
    cycleKey: 'D5',
    treatment: 'FET',
    department: 'Embryology · Procedure Room',
    role: 'specialist',
    open: '/cycles?cycle={cycle:D5}',
    explain: {
      what: 'The uterine lining is prepared with medication, then a frozen embryo is thawed and transferred.',
      why: 'Uses embryos kept from an earlier cycle without another egg collection.',
      clinical: 'The FET cycle is linked to the cycle that created the embryo.',
      department: 'Nursing, Ultrasound, Embryology, Procedure Room',
      role: 'Specialist and embryologist',
      entered: 'Endometrial scans, thaw record, post-thaw assessment, transfer note.',
      afterSave: 'Inventory updates to Thawed; the embryo’s disposition becomes Transferred.',
      outcome: 'Complete FET history linked to the original cycle.',
      ifFails: 'If the embryo does not survive thawing, it is documented and authorised (see thawing exception).',
      next: 'Pregnancy test about 14 days later.',
    },
    tour: [
      { title: 'A cycle linked to an earlier one', body: 'See “Linked from cycle”: the embryo came from the couple’s previous ICSI cycle.', route: '/cycles?cycle={cycle:D5}', target: 'cycle-cockpit', action: 'read' },
    ],
  },
  {
    id: 'S10',
    kind: 'primary',
    title: 'Cancelled IVF cycle',
    summary: 'Poor response on the Day 8 scan. The consultant documented cancellation after counselling.',
    couple: 17,
    cycleKey: 'X1',
    treatment: 'IVF',
    department: 'Reproductive Medicine',
    role: 'specialist',
    open: '/cycles?cycle={cycle:X1}',
    explain: {
      what: 'A cycle can be stopped when continuing is unlikely to help or would be unsafe.',
      why: 'Cancelling protects the patient and avoids unnecessary procedures.',
      clinical: 'The decision is the clinician’s and is documented with a reason.',
      department: 'Reproductive Medicine',
      role: 'Fertility Specialist',
      entered: 'Cancellation reason, authorisation, counselling note.',
      afterSave: 'Remaining stages become Cancelled; medication is discontinued; billing is adjusted.',
      outcome: 'A correctly closed cycle with its history intact.',
      ifFails: 'An undocumented cancellation leaves the cycle “active” on every worklist.',
      next: 'Follow-up consultation and a new plan.',
    },
    tour: [{ title: 'A documented cancellation', body: 'Read the reason, then see how the remaining stages were closed.', route: '/cycles?cycle={cycle:X1}', target: 'cycle-timeline', action: 'read' }],
  },
  {
    id: 'S11',
    kind: 'primary',
    title: 'Failed fertilisation',
    summary: 'Five eggs were injected; none showed normal fertilisation.',
    couple: 16,
    cycleKey: 'D6',
    treatment: 'ICSI',
    department: 'Embryology · Reproductive Medicine',
    role: 'embryologist',
    open: '/embryology?view=oocytes&cycle={cycle:D6}',
    explain: {
      what: 'Sometimes no egg shows two pronuclei the morning after insemination or ICSI.',
      why: 'The record must show exactly what happened so the next attempt can be planned.',
      clinical: 'Results such as 0PN, 1PN or degenerated are recorded per egg.',
      department: 'Embryology, then Reproductive Medicine',
      role: 'Embryologist records; consultant reviews',
      entered: 'Fertilisation result per egg, embryologist authorisation, consultant review.',
      afterSave: 'No embryos are created; later stages close as not applicable.',
      outcome: 'A correctly documented unsuccessful fertilisation.',
      ifFails: 'The system never creates embryos that were not observed.',
      next: 'Counselling and planning (this couple has a new cycle planned).',
    },
    tour: [{ title: 'Results per egg', body: 'No 2PN results — therefore no embryo records exist for this cycle.', route: '/embryology?view=oocytes&cycle={cycle:D6}', target: 'table', action: 'read' }],
  },
  {
    id: 'S12',
    kind: 'primary',
    title: 'IUI treatment',
    summary: 'Trigger was given yesterday; the IUI is booked for today — andrology prepares the sample, then the specialist inseminates.',
    couple: 8,
    cycleKey: 'A8',
    treatment: 'IUI',
    department: 'Nursing · Andrology · Procedure Room',
    role: 'nurse',
    open: '/cycles?cycle={cycle:A8}',
    explain: {
      what: 'Prepared sperm is placed in the uterus around ovulation. No laboratory embryos are created.',
      why: 'A simpler, less invasive treatment that suits some couples.',
      clinical: 'Follicle growth is monitored; the clinician decides trigger timing.',
      department: 'Nursing, Andrology, Procedure Room',
      role: 'Nurse, andrologist, specialist',
      entered: 'Medication, scans, sperm preparation, IUI note.',
      afterSave: 'The IUI pathway has fewer stages than IVF — the timeline shows only those.',
      outcome: 'Complete IUI history.',
      ifFails: 'The IUI consent must be verified before the procedure.',
      next: 'Pregnancy test about 14 days later.',
    },
    tour: [{ title: 'A shorter pathway', body: 'IUI has seven stages, not eleven — no egg collection or embryo culture.', route: '/cycles?cycle={cycle:A8}', target: 'cycle-timeline', action: 'read' }],
  },
  {
    id: 'S13',
    kind: 'primary',
    title: 'Pregnancy follow-up',
    summary: 'Each milestone — positive test, clinical pregnancy, ongoing pregnancy, live birth — recorded separately.',
    couple: 23,
    cycleKey: 'P2',
    treatment: 'IVF',
    department: 'Reproductive Medicine',
    role: 'specialist',
    open: '/cycles?cycle={cycle:P2}',
    explain: {
      what: 'After transfer, a blood test (beta-hCG) and later scans record what actually happened.',
      why: 'Outcomes must be recorded from evidence, never assumed.',
      clinical: 'A positive beta-hCG is not the same as a clinical pregnancy, and neither guarantees a live birth.',
      department: 'Reproductive Medicine',
      role: 'Fertility Specialist',
      entered: 'Beta-hCG value and date, scan findings, follow-up notes.',
      afterSave: 'Each milestone is stored independently.',
      outcome: 'An honest outcome record.',
      ifFails: 'Missing results stay “pending” — the system never fills them in.',
      next: 'Ongoing antenatal care outside the IVF centre.',
    },
    tour: [{ title: 'Milestones, one by one', body: 'See the outcome section: each milestone has its own value.', route: '/cycles?cycle={cycle:P2}&tab=outcome', target: 'cycle-outcome', action: 'read' }],
  },
  {
    id: 'S14',
    kind: 'primary',
    title: 'No suitable embryo',
    summary: 'Five embryos developed but all arrested; none was suitable to transfer or freeze.',
    couple: 21,
    cycleKey: 'N1',
    treatment: 'ICSI',
    department: 'Embryology · Reproductive Medicine',
    role: 'embryologist',
    open: '/embryology?cycle={cycle:N1}',
    explain: {
      what: 'Embryos can stop developing (arrest). Sometimes none reaches a stage suitable for use.',
      why: 'The record must not invent a transfer that did not happen.',
      clinical: 'Arrested embryos are discarded only with authorisation and per the couple’s consent.',
      department: 'Embryology Laboratory',
      role: 'Embryologist and consultant',
      entered: 'Day-wise observations, final assessment, authorised discard, consultant review.',
      afterSave: 'All embryos show an authorised disposition; no transfer exists.',
      outcome: 'Complete documentation without an artificial transfer.',
      ifFails: 'Unauthorised dispositions stay pending on the lab worklist.',
      next: 'Counselling and review of options.',
    },
    tour: [{ title: 'All embryos arrested', body: 'Each embryo shows its development history and an authorised discard.', route: '/embryology?cycle={cycle:N1}', target: 'table', action: 'read' }],
  },
  {
    id: 'S15',
    kind: 'primary',
    title: 'Embryo thawing exception',
    summary: 'In an FET cycle the first embryo did not survive thawing; the second was transferred.',
    couple: 22,
    cycleKey: 'T2',
    treatment: 'FET',
    department: 'Embryology Laboratory',
    role: 'embryologist',
    open: '/cryostorage?q={couple:22}',
    explain: {
      what: 'Not every frozen embryo survives warming.',
      why: 'Inventory and embryo records must show exactly what happened to each one.',
      clinical: 'A post-thaw assessment decides whether the embryo can be used.',
      department: 'Embryology Laboratory',
      role: 'Embryologist, authorised by senior embryologist; consultant informed',
      entered: 'Thaw time, post-thaw assessment, authorised disposition.',
      afterSave: 'The storage item becomes Disposed (or Thawed), with a movement record.',
      outcome: 'Correct inventory and traceability.',
      ifFails: 'An unrecorded thaw leaves the inventory showing an embryo that no longer exists.',
      next: 'Transfer of another embryo, if available.',
    },
    tour: [{ title: 'Inventory tells the story', body: 'One item is Disposed after an unsuccessful thaw; another is Thawed and transferred.', route: '/cryostorage?q={couple:22}', target: 'table', action: 'read' }],
  },

  /* ----------------------------- EXCEPTIONS ---------------------------- */
  { id: 'E01', kind: 'exception', title: 'Cycle on hold', summary: 'Stimulation paused until thyroid levels are optimised.', couple: 15, cycleKey: 'H1', treatment: 'ICSI', department: 'Reproductive Medicine', role: 'specialist', open: '/cycles?cycle={cycle:H1}', tour: [{ title: 'Cycle on hold', body: 'The hold reason is documented; the cycle stays visible but does not progress.', route: '/cycles?cycle={cycle:H1}', target: 'cycle-cockpit', action: 'read' }] },
  { id: 'E02', kind: 'exception', title: 'Missed appointment', summary: 'Patient did not attend yesterday’s assessment (No Show).', couple: 24, treatment: 'Assessment', department: 'Front Office', role: 'receptionist', open: '/appointments?q={couple:24}', tour: [{ title: 'No Show', body: 'The front desk sees this and reschedules.', route: '/appointments?q={couple:24}', target: 'table', action: 'read' }] },
  { id: 'E03', kind: 'exception', title: 'Overdue follow-up', summary: 'A post-cancellation follow-up is four days overdue.', couple: 17, treatment: 'IVF (cancelled)', department: 'Front Office', role: 'receptionist', open: '/appointments?view=overdue', tour: [{ title: 'Overdue', body: 'Scheduled visits in the past that were never completed are flagged as overdue.', route: '/appointments?view=overdue', target: 'table', action: 'read' }] },
  { id: 'E04', kind: 'exception', title: 'Pending medication administration', summary: 'Today’s injections are not yet recorded; one dose was missed two days ago.', couple: 2, cycleKey: 'A2', treatment: 'IVF', department: 'Nursing', role: 'nurse', open: '/cycles?cycle={cycle:A2}', tour: [{ title: 'Medication record', body: 'Pending and missed doses are visible in the cycle’s medication section.', route: '/cycles?cycle={cycle:A2}&tab=meds', target: 'cycle-meds', action: 'read' }] },
  { id: 'E05', kind: 'exception', title: 'Missing consent', summary: 'FET in six days, but the transfer consent is not yet signed.', couple: 9, cycleKey: 'A9', treatment: 'FET', department: 'Reproductive Medicine', role: 'specialist', open: '/compliance?q={cycle:A9}', tour: [{ title: 'Consent pending', body: 'The procedure cannot be completed until this consent is signed and verified.', route: '/compliance?q={cycle:A9}', target: 'table', action: 'read' }] },
  { id: 'E06', kind: 'exception', title: 'Pending embryologist authorisation', summary: 'Discard of arrested embryos requested; awaiting senior authorisation.', couple: 6, cycleKey: 'A6', treatment: 'ICSI', department: 'Embryology Laboratory', role: 'embryologist', open: '/embryology?cycle={cycle:A6}&status=Arrested', tour: [{ title: 'Awaiting authorisation', body: 'A second, senior person must authorise any disposition.', route: '/embryology?cycle={cycle:A6}&status=Arrested', target: 'table', action: 'read' }] },
  { id: 'E07', kind: 'exception', title: 'Incomplete clinical documentation', summary: 'A draft assessment and an unreviewed scan.', couple: 20, treatment: 'Assessment', department: 'Reproductive Medicine', role: 'specialist', open: '/clinical?q={couple:20}', tour: [{ title: 'Drafts are not final', body: 'Draft notes are flagged until finalised.', route: '/clinical?q={couple:20}', target: 'table', action: 'read' }] },
  { id: 'E08', kind: 'exception', title: 'Duplicate registration prevention', summary: 'Try registering a patient whose phone number already exists.', couple: 1, treatment: '—', department: 'Front Office', role: 'receptionist', open: '/patients?register=duplicate', tour: [{ title: 'Duplicate blocked', body: 'The form is pre-filled with an existing patient’s phone number. Saving shows the duplicate warning.', route: '/patients?register=duplicate', target: 'drawer', action: 'read' }] },
  { id: 'E09', kind: 'exception', title: 'Pending laboratory worklist', summary: 'Fertilisation check due and a sperm sample awaiting preparation.', couple: 7, cycleKey: 'A7', treatment: 'ICSI', department: 'Embryology · Andrology', role: 'embryologist', open: '/embryology?view=oocytes&result=Pending', tour: [{ title: 'Lab worklist', body: 'Pending items surface on the dashboard and here.', route: '/embryology?view=oocytes&result=Pending', target: 'table', action: 'read' }] },
  { id: 'E10', kind: 'exception', title: 'Cancelled procedure', summary: 'OPU cancelled after a premature LH rise.', couple: 25, cycleKey: 'C2', treatment: 'ICSI', department: 'Procedure Theatre', role: 'specialist', open: '/procedures?q={cycle:C2}', tour: [{ title: 'Cancelled, not deleted', body: 'The procedure stays on record with its status and reason.', route: '/procedures?q={cycle:C2}', target: 'table', action: 'read' }] },
  { id: 'E11', kind: 'exception', title: 'Cryostorage movement', summary: 'An embryo moved between canisters during a tank audit.', couple: 12, treatment: 'IVF', department: 'Embryology Laboratory', role: 'embryologist', open: '/cryostorage?tab=moves', tour: [{ title: 'Movement history', body: 'From, to, who, witness and reason — every time.', route: '/cryostorage?tab=moves', target: 'table', action: 'read' }] },
  { id: 'E12', kind: 'exception', title: 'Inventory discrepancy', summary: 'Physical audit found an illegible vial label.', couple: 1, treatment: 'Sperm storage', department: 'Embryology Laboratory', role: 'embryologist', open: '/cryostorage?flag=1', tour: [{ title: 'Audit finding', body: 'Flagged items stay visible until resolved with a witness.', route: '/cryostorage?flag=1', target: 'table', action: 'read' }] },
  { id: 'E13', kind: 'exception', title: 'Equipment monitoring alert', summary: 'Tank B LN2 level below threshold.', couple: 1, treatment: '—', department: 'Embryology Laboratory', role: 'embryologist', open: '/cryostorage', tour: [{ title: 'Tank alert', body: 'Tank status shows the alert; a compliance task tracks the fix.', route: '/cryostorage', target: 'summary', action: 'read' }] },
  { id: 'E14', kind: 'exception', title: 'Outstanding billing', summary: 'Invoices with balances due.', couple: 1, treatment: 'ICSI', department: 'Accounts', role: 'billing', open: '/billing?view=dues', tour: [{ title: 'Dues', body: 'Outstanding = net invoice value minus receipts and refunds.', route: '/billing?view=dues', target: 'table', action: 'read' }] },
  { id: 'E15', kind: 'exception', title: 'Package refund', summary: 'Partial package refund after a cancelled OPU.', couple: 25, cycleKey: 'C2', treatment: 'ICSI', department: 'Accounts', role: 'billing', open: '/billing?view=payments&q={couple:25}', tour: [{ title: 'Refund recorded', body: 'Refunds are negative receipts with a reason — never a deleted payment.', route: '/billing?view=payments&q={couple:25}', target: 'table', action: 'read' }] },
];

export const SCENARIO_BY_ID = Object.fromEntries(SCENARIOS.map((s) => [s.id, s]));

/* ---------- token resolution ---------- */
export interface DemoContext {
  yy: string;
  cycleKeys: Record<string, string>;
}

export function coupleIdFor(ctx: DemoContext, n: number): string {
  return `CPL-${ctx.yy}-${String(n).padStart(4, '0')}`;
}

export function resolveTokens(text: string, ctx: DemoContext): string {
  return text
    .replace(/\{couple:(\d+)\}/g, (_, n) => coupleIdFor(ctx, Number(n)))
    .replace(/\{cycle:([A-Z]\d+)\}/g, (_, k) => ctx.cycleKeys[k] ?? k);
}
