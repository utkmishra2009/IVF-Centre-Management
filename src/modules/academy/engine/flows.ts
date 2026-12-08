/* ==========================================================================
   Central flow configuration — every tutorial, journey, role tour and
   scenario demo is data here; the engine (GuideOverlay) is generic.
   Steps reference real UI elements through data-tour keys and real demo
   records through tokens resolved at start ({couple:N}, {cycle:KEY},
   {embryo:KEY:N}). No flow creates its own patient data.
   ========================================================================== */
import { SCENARIOS, SCENARIO_BY_ID, resolveTokens, type DemoContext, type TourStep } from '../../../data/scenarios';
import type { GuideFlow, GuideStep } from './types';

/* ------------------------------------------------------------------ */
/* Master journey — one fictional couple (Couple 12, cycle D2)        */
/* ------------------------------------------------------------------ */
const J = (
  stageNo: number,
  title: string,
  body: string,
  route: string,
  target: string,
  action: 'click' | 'read',
  meta: GuideStep['meta'],
  branches?: GuideStep['branches'],
): GuideStep => ({ stageNo, title, body, route, target, action, meta, branches });

const JOURNEY: GuideStep[] = [
  J(1, 'Couple registration', 'Farah and Imran were registered as two individual patients linked under one Couple ID. Open their record.', '/patients?q={couple:12}', 'row-{couple:12}', 'click',
    { why: 'Treatment involves both partners; each needs an accurate personal record.', department: 'Front Office', role: 'Receptionist', patient: 'Farah & Imran Qureshi', screen: 'Couples & patients', entry: 'Names, dates of birth, contacts, basic history, consultant', output: 'Couple ID + two Patient IDs', next: 'Initial consultation' }),
  J(2, 'Initial consultation', 'Their first visit with the fertility specialist is recorded as a completed appointment.', '/appointments?q={couple:12}', 'table', 'read',
    { why: 'The specialist takes the history and decides which tests are needed.', department: 'Reproductive Medicine', role: 'Fertility Specialist', screen: 'Appointments', entry: 'Appointment type, doctor, room, status', output: 'Completed consultation', next: 'Fertility assessment' }),
  J(3, 'Female fertility assessment', 'The specialist documents menstrual and obstetric history, examination and ultrasound findings.', '/clinical?q={couple:12}', 'table', 'read',
    { why: 'Ovarian reserve, uterus and tubes guide the choice of treatment.', department: 'Reproductive Medicine', role: 'Fertility Specialist', screen: 'Clinical assessment', entry: 'History, examination, ultrasound, diagnosis', output: 'Finalised female assessment', next: 'Male assessment' }),
  J(4, 'Male fertility assessment', 'The andrology lab analysed a semen sample: volume, concentration, motility and morphology.', '/andrology?q={couple:12}', 'table', 'read',
    { why: 'Sperm quality decides whether conventional IVF or ICSI is suitable.', department: 'Andrology Laboratory', role: 'Andrologist', screen: 'Andrology', entry: 'Sample details and analysis results', output: 'Semen analysis report', next: 'Investigations' }),
  J(5, 'Investigation recording', 'Hormone tests such as AMH, FSH and TSH are stored per patient. Open the Investigations tab.', '/clinical?q={couple:12}', 'tab-investigations', 'click',
    { why: 'Results are reviewed together before planning treatment.', department: 'Laboratory / Reproductive Medicine', role: 'Specialist reviews', screen: 'Clinical assessment → Investigations', entry: 'Test, value, unit, date (from a mock LIS)', output: 'Reviewed results', next: 'Treatment planning' }),
  J(6, 'Treatment planning', 'The working diagnosis and plan are recorded on the couple profile.', '/patients?couple={couple:12}', 'drawer', 'read',
    { why: 'Everyone in the centre sees the same agreed plan.', department: 'Reproductive Medicine', role: 'Fertility Specialist', screen: 'Couple profile', entry: 'Diagnosis and plan', output: 'Documented plan (IVF)', next: 'Cycle creation' }),
  J(7, 'IVF cycle creation', 'A treatment cycle was created for this attempt. Open it.', '/cycles?q={cycle:D2}', 'row-{cycle:D2}', 'click',
    { why: 'One Cycle ID collects every scan, drug, procedure, egg and embryo of this attempt.', department: 'Reproductive Medicine', role: 'Fertility Specialist', screen: 'Treatment cycles', entry: 'Couple, type, protocol, start date', output: 'Cycle ID and stage timeline', next: 'Ovarian stimulation' }),
  J(8, 'Ovarian stimulation', 'The timeline shows each stage, who was responsible and when it was completed.', '/cycles?cycle={cycle:D2}', 'cycle-timeline', 'read',
    { why: 'Daily injections help several follicles grow at once.', department: 'Nursing', role: 'IVF Nurse', screen: 'Cycle timeline', entry: 'Protocol and stimulation start', output: 'Stimulation in progress', next: 'Medication administration' }),
  J(9, 'Medication administration', 'Every prescribed medicine and each dose given is recorded. Doses are entered by the prescribing clinician — the system never calculates them.', '/cycles?cycle={cycle:D2}', 'cycle-meds', 'read',
    { why: 'Nurses must know exactly what is due and record what was given.', department: 'Nursing', role: 'IVF Nurse', screen: 'Cycle → Medication', entry: 'Drug, dose, route, frequency, administration', output: 'Medication administration record', next: 'Follicular monitoring' }),
  J(10, 'Follicular monitoring', 'Repeat scans measured follicles in each ovary and the lining of the uterus.', '/monitoring?q={cycle:D2}', 'table', 'read',
    { why: 'Shows how the ovaries respond to stimulation.', department: 'Ultrasound', role: 'Sonographer records, specialist reviews', screen: 'Monitoring', entry: 'Follicle sizes per ovary, endometrium, hormones', output: 'Monitoring visits', next: 'Clinical review' }),
  J(11, 'Clinical review & trigger decision', 'Each scan was reviewed by the specialist, who documented the decision. The software never decides trigger timing.', '/monitoring?q={cycle:D2}', 'table', 'read',
    { why: 'The trigger completes egg maturation; timing is a clinical judgement.', department: 'Reproductive Medicine', role: 'Fertility Specialist', screen: 'Monitoring → review', entry: 'Clinician decision (free text)', output: 'Reviewed scans; trigger documented', next: 'OPU' },
    [{ label: 'What if the cycle is cancelled here?', flowId: 'scenario-S10' }]),
  J(12, 'OPU procedure', 'Eggs were collected under sedation. The note records follicles aspirated and oocytes retrieved.', '/procedures?q={cycle:D2}', 'table', 'read',
    { why: 'Eggs must be outside the body for IVF.', department: 'Procedure Theatre', role: 'Fertility Specialist', screen: 'Procedures', entry: 'Anaesthesia, follicles, oocytes, findings', output: 'Oocytes handed to the lab', next: 'Sperm collection' }),
  J(13, 'Sperm collection', 'On the same morning the partner provided a sample, labelled with its own Sample ID.', '/andrology?q={cycle:D2}', 'table', 'read',
    { why: 'Fresh sperm is needed to fertilise the eggs.', department: 'Andrology Laboratory', role: 'Andrologist', screen: 'Andrology', entry: 'Collection time, method, abstinence, condition', output: 'Sample received', next: 'Sperm preparation' }),
  J(14, 'Sperm preparation', 'The sample was washed and concentrated; post-preparation results are recorded.', '/andrology?q={cycle:D2}', 'table', 'read',
    { why: 'Only the healthiest moving sperm are used.', department: 'Andrology Laboratory', role: 'Andrologist', screen: 'Andrology', entry: 'Method, post-prep concentration and motility', output: 'Prepared sample for the lab', next: 'Fertilisation' }),
  J(15, 'Fertilisation', 'Each egg has its own ID, maturity and fertilisation result. 2PN means normal fertilisation.', '/embryology?view=oocytes&cycle={cycle:D2}', 'table', 'read',
    { why: 'Only normally fertilised eggs become embryos.', department: 'Embryology Laboratory', role: 'Embryologist', screen: 'Embryology → Oocytes', entry: 'Method (IVF/ICSI), result per egg', output: 'Fertilisation results', next: 'Embryo creation' },
    [{ label: 'What if no egg fertilises?', flowId: 'scenario-S11' }]),
  J(16, 'Embryo creation', 'Every 2PN egg became an embryo record linked to its egg. Open the Embryos tab.', '/embryology?view=oocytes&cycle={cycle:D2}', 'tab-embryos', 'click',
    { why: 'Each embryo must be traceable to its source egg and cycle.', department: 'Embryology Laboratory', role: 'Embryologist', screen: 'Embryology → Embryos', entry: 'Created automatically from 2PN results', output: 'Embryo IDs', next: 'Day-wise development' }),
  J(17, 'Day-wise embryo development', 'Open the first embryo to see its development day by day.', '/embryology?cycle={cycle:D2}', 'row-{embryo:D2:1}', 'click',
    { why: 'Development over days 1–6 informs which embryo to use.', department: 'Embryology Laboratory', role: 'Embryologist', screen: 'Embryo record', entry: 'Stage, cell count, fragmentation per day', output: 'Development history', next: 'Grading' }),
  J(18, 'Embryo grading', 'Grades are recorded by the embryologist using the centre’s grading system. A grade is an observation, not a promise of pregnancy.', '/embryology?cycle={cycle:D2}&embryo={embryo:D2:1}', 'embryo-days', 'read',
    { why: 'Gives a structured, comparable description of each embryo.', department: 'Embryology Laboratory', role: 'Embryologist', screen: 'Embryo record', entry: 'Grade from the configured grading master', output: 'Graded embryos', next: 'Embryo selection' }),
  J(19, 'Embryo selection', 'The clinician and embryologist agreed which embryo to transfer and which to freeze.', '/cycles?cycle={cycle:D2}', 'cycle-timeline', 'read',
    { why: 'Usually one embryo is transferred; suitable others may be frozen.', department: 'Embryology + Reproductive Medicine', role: 'Specialist and embryologist', screen: 'Cycle timeline', entry: 'Selection decision', output: 'Embryos allocated', next: 'Transfer / freezing' },
    [{ label: 'What if no embryo is suitable?', flowId: 'scenario-S14' }]),
  J(20, 'Embryo freezing or transfer', 'One embryo was transferred; two were vitrified and stored with exact tank positions.', '/cryostorage?q={couple:12}', 'table', 'read',
    { why: 'Frozen embryos can be used later without another egg collection.', department: 'Embryology / Procedure Room', role: 'Embryologist and specialist', screen: 'Cryostorage', entry: 'Embryo IDs, device, location, witness', output: 'Transfer note and stored inventory', next: 'Follow-up' },
    [
      { label: 'What if all embryos are frozen?', flowId: 'scenario-S08' },
      { label: 'How is a frozen embryo used later?', flowId: 'scenario-S09' },
    ]),
  J(21, 'Follow-up', 'Follow-up appointments are booked after the transfer.', '/appointments?q={couple:12}', 'table', 'read',
    { why: 'The couple is supported and monitored after transfer.', department: 'Reproductive Medicine', role: 'Specialist / nurse', screen: 'Appointments', entry: 'Follow-up date and purpose', output: 'Scheduled follow-up', next: 'Pregnancy test' }),
  J(22, 'Pregnancy testing record', 'The beta-hCG result and later milestones are each recorded separately. Nothing is assumed.', '/cycles?cycle={cycle:D2}', 'cycle-outcome', 'read',
    { why: 'Outcome data must come from real results.', department: 'Reproductive Medicine', role: 'Fertility Specialist', screen: 'Cycle → Outcome', entry: 'Beta-hCG value and date; scan findings', output: 'Recorded outcome', next: 'Cycle summary' },
    [{ label: 'See how each pregnancy milestone is recorded', flowId: 'scenario-S13' }]),
  J(23, 'Treatment cycle summary', 'The whole attempt — every stage, record and person — is visible in one place. Not every cycle follows this path, and no outcome is guaranteed.', '/cycles?cycle={cycle:D2}', 'drawer', 'read',
    { why: 'A complete, auditable summary of the treatment attempt.', department: 'All departments', role: 'Everyone involved', screen: 'Cycle record', entry: '—', output: 'Complete cycle history', next: 'Explore the alternative scenarios' }),
];

/* ------------------------------------------------------------------ */
/* Tutorials — real transactions, validated by events                 */
/* ------------------------------------------------------------------ */
const TUTORIALS: GuideFlow[] = [
  {
    id: 'tutorial-register',
    kind: 'tutorial',
    title: 'Register a new IVF couple',
    summary: 'Create two linked patient records and a Couple ID.',
    objective: 'Register a couple end-to-end and see the generated IDs.',
    prerequisites: 'None',
    minutes: 4,
    asRole: 'receptionist',
    steps: [
      { title: 'Open Couples & patients', body: 'An IVF centre manages treatment as a journey of two partners. This module keeps a separate record for each and links them under one Couple ID.', route: '/dashboard', target: 'nav-patients', action: 'click', hint: 'In the left menu (or Menu on mobile), click “Couples & patients”.' },
      { title: 'Start a registration', body: 'Click “Register couple”. The system will generate the IDs for you.', target: 'btn-register-couple', action: 'click', hint: 'The button is at the top right of the page.' },
      { title: 'Female partner details', body: 'Enter the female partner’s name, date of birth, phone and blood group. Tip: “Fill sample details” enters fictional values.', target: 'form-female', action: 'read', hint: 'Fields marked * are mandatory.' },
      { title: 'Male partner details', body: 'Enter the male partner’s details separately, so each person keeps their own medical history.', target: 'form-male', action: 'read' },
      { title: 'Save the couple', body: 'Choose the consultant and save. Duplicates (same phone, or same name and date of birth) are blocked.', target: 'drawer', action: 'event', event: 'couple.registered', hint: 'Click “Register couple” at the bottom of the form.' },
      { title: 'Done — a new Couple ID', body: 'Both patients now have IDs and UHIDs and share a Couple ID. The couple is available for appointments, assessment and billing; their general consent is pending.', action: 'read' },
    ],
  },
  {
    id: 'tutorial-arrival',
    kind: 'tutorial',
    title: 'Check a patient in',
    summary: 'Verify identity and add today’s patient to the doctor’s queue.',
    objective: 'Change an appointment status and see the dashboard update.',
    minutes: 2,
    asRole: 'receptionist',
    resetCouple: 20,
    steps: [
      { title: 'Today’s appointments', body: 'The front desk works from today’s list. The waiting queue per doctor sits alongside.', route: '/appointments?view=today', target: 'table', action: 'read' },
      { title: 'Check the patient in', body: 'Click “Check in” on a booked appointment.', target: 'btn-arrive', action: 'click', hint: 'Look for the “Check in” button on a Booked row.' },
      { title: 'Verify identity', body: 'Confirm UHID / photo ID, then “Check in”. The arrival time is recorded and the patient joins the doctor’s queue.', target: 'checkin-dialog', action: 'event', event: 'appointment.updated', hint: 'Tick “Identity verified”, then “Check in”.' },
      { title: 'Status updated everywhere', body: 'The doctor’s worklist, the waiting queue and the dashboard now show the patient as waiting.', target: 'queue', action: 'read' },
    ],
  },
  {
    id: 'tutorial-review',
    kind: 'tutorial',
    title: 'Review a scan and document the decision',
    summary: 'The specialist reviews today’s follicular scan.',
    objective: 'Complete a consultant review with a documented decision.',
    minutes: 3,
    asRole: 'specialist',
    resetCouple: 3,
    steps: [
      { title: 'Scans awaiting review', body: 'The sonographer recorded today’s scan; it waits for the specialist.', route: '/monitoring?review=Pending Review', target: 'row-first', action: 'click', hint: 'Click the first row in the list.' },
      { title: 'Read the measurements', body: 'Left and right ovary follicle sizes, endometrial thickness and hormone results.', target: 'scan-ovaries', action: 'read' },
      { title: 'Document your decision', body: 'Type the clinical decision in your own words and click “Mark reviewed”. The system records it — it never suggests one.', target: 'form-review', action: 'event', event: 'scan.reviewed', hint: 'At least 10 characters, then “Mark reviewed”.' },
      { title: 'Reviewed', body: 'The scan leaves the pending list and joins the cycle timeline with your name.', action: 'read' },
    ],
  },
  {
    id: 'tutorial-medication',
    kind: 'tutorial',
    title: 'Record medication administration',
    summary: 'The nurse records today’s injection.',
    objective: 'Record a dose as given.',
    minutes: 2,
    asRole: 'nurse',
    resetCouple: 2,
    steps: [
      { title: 'The cycle’s medication', body: 'Today’s doses are pending. One earlier dose was reported missed.', route: '/cycles?cycle={cycle:A2}', target: 'cycle-meds', action: 'read' },
      { title: 'Record the dose', body: 'Click “Record given” after the injection is administered.', target: 'btn-administer', action: 'event', event: 'medication.administered', hint: 'The button sits beside today’s pending dose.' },
      { title: 'Recorded', body: 'The administration record shows your name and time; the dashboard’s “Medication due” count drops.', action: 'read' },
    ],
  },
  {
    id: 'tutorial-fertilisation',
    kind: 'tutorial',
    title: 'Record a fertilisation check',
    summary: 'The embryologist records Day 1 results after ICSI.',
    objective: 'Record results per egg and see embryos created.',
    minutes: 4,
    asRole: 'embryologist',
    resetCouple: 7,
    steps: [
      { title: 'Eggs awaiting the check', body: 'Seven mature eggs were injected yesterday.', route: '/embryology?view=oocytes&cycle={cycle:A7}', target: 'table', action: 'read' },
      { title: 'Open the fertilisation form', body: 'Click “Record fertilisation check”.', target: 'btn-record-fert', action: 'click' },
      { title: 'Enter a result for every egg', body: '2PN = normal. Only 2PN eggs become embryos. Tip: “Fill sample results” enters fictional values.', target: 'drawer', action: 'event', event: 'lab.fertilisation', hint: 'Choose a result for each egg, then “Save results”.' },
      { title: 'Embryos created', body: 'Each 2PN egg now has an embryo record with its own ID. Open the Embryos tab to see them.', target: 'tab-embryos', action: 'click' },
    ],
  },
  {
    id: 'tutorial-consent',
    kind: 'tutorial',
    title: 'Verify a consent before a procedure',
    summary: 'An OPU consent is signed but not yet verified.',
    objective: 'Verify a consent and unblock its procedure.',
    minutes: 2,
    asRole: 'specialist',
    resetCouple: 4,
    steps: [
      { title: 'A signed consent', body: 'The OPU in two days is blocked until its consent is verified.', route: '/compliance?q={cycle:A4}&status=Signed', target: 'row-first', action: 'click' },
      { title: 'Verify it', body: 'Check the signatories, then click “Verify consent”.', target: 'btn-verify-consent', action: 'event', event: 'consent.verified' },
      { title: 'Procedure unblocked', body: 'The OPU now shows “Consent verified”.', route: '/procedures?q={cycle:A4}', target: 'table', action: 'read' },
    ],
  },
  {
    id: 'tutorial-payment',
    kind: 'tutorial',
    title: 'Record a payment',
    summary: 'Collect part of an outstanding package balance.',
    objective: 'Record a receipt and see dues update.',
    minutes: 2,
    asRole: 'billing',
    resetCouple: 1,
    steps: [
      { title: 'Open invoices', body: 'Invoices with a balance are listed here.', route: '/billing?status=dues&q={couple:1}', target: 'row-first', action: 'click' },
      { title: 'Record the payment', body: 'Enter the amount, mode and reference, then save. Amounts above the balance are refused.', target: 'form-payment', action: 'event', event: 'payment.recorded' },
      { title: 'Balance updated', body: 'A receipt ID is generated and the outstanding amount is reduced on every screen.', action: 'read' },
    ],
  },
  {
    id: 'tutorial-book',
    kind: 'tutorial',
    title: 'Book an appointment',
    summary: 'Six guided steps with live checks for hours, breaks, capacity, duplicates and package cover.',
    objective: 'Book a visit and see the Appointment ID, schedule and fee status update.',
    minutes: 3,
    asRole: 'receptionist',
    resetCouple: 16,
    steps: [
      { title: 'The day at a glance', body: 'Day, week, month and list views; status chips; doctor filter. Everything starts from here.', route: '/appointments', target: 'appt-bar', action: 'read' },
      { title: 'Start a booking', body: 'Click “Book appointment”.', target: 'btn-book', action: 'click' },
      { title: 'Patient identified', body: 'Search by name, UHID, mobile or Couple ID — or search the hospital HMIS / register a new couple. We have picked {couple:16} for you.', route: '/appointments/book?couple={couple:16}', target: 'picked-couple', action: 'read' },
      { title: 'Finish the six steps', body: 'Choose who attends (a couple visit is ONE shared appointment), the context, the type, the doctor and a free slot. Unavailable slots and blocked steps always say why.', target: 'booking-wizard', action: 'event', event: 'appointment.booked', hint: 'Continue through the steps, then “Confirm booking”.', cardAt: 'top' },
      { title: 'Booked', body: 'The Appointment ID is generated; the worklist, doctor’s schedule and tasks are updated; the SMS confirmation is simulated. The fee shows as payable — or “Package covered” when a package applies.', target: 'booking-done', action: 'read' },
    ],
  },
  {
    id: 'tutorial-walkin',
    kind: 'tutorial',
    title: 'Register a walk-in',
    summary: 'A patient without an appointment joins today’s queue immediately.',
    objective: 'See walk-ins handled outside slot capacity and placed in the doctor’s queue.',
    minutes: 2,
    asRole: 'receptionist',
    resetCouple: 18,
    steps: [
      { title: 'Today’s queue', body: 'Each doctor’s waiting list, with waiting time and any delay the doctor has reported.', route: '/appointments?view=day', target: 'queue', action: 'read' },
      { title: 'Register the walk-in', body: 'Who attends, the visit type and the doctor — the time is “now”. A doctor who is off today cannot be chosen.', route: '/appointments/book?walkin=1&couple={couple:18}', target: 'booking-wizard', action: 'event', event: 'appointment.booked', hint: 'Continue through the steps, then “Register walk-in”.', cardAt: 'top' },
      { title: 'In the queue', body: 'The walk-in is Waiting with a queue position. Completion never depends on payment.', target: 'booking-done', action: 'read' },
    ],
  },
  {
    id: 'tutorial-assign-package',
    kind: 'tutorial',
    title: 'Assign a treatment package',
    summary: 'Compare packages, confirm, and raise the package invoice — duplicates are blocked.',
    objective: 'Assign a package and see utilisation and payment milestones.',
    minutes: 3,
    asRole: 'billing',
    resetCouple: 14,
    steps: [
      { title: 'Packages', body: 'Assigned packages with utilisation and validity; the package master lists inclusions, exclusions and milestones.', route: '/billing?view=packages', target: 'tab-packages', action: 'read' },
      { title: 'Assign a package', body: 'Click “Assign package”.', target: 'btn-assign-package', action: 'click' },
      { title: 'Compare and confirm', body: 'Search {couple:14}, keep “No cycle” for the Fertility Assessment package, tick two packages to compare, then confirm. The package invoice is raised automatically.', target: 'drawer', action: 'event', event: 'package.assigned', hint: 'Couple → Cycle → Package → Review & confirm.', cardAt: 'left' },
      { title: 'Utilisation and milestones', body: 'Each included service is used up as it is delivered; excluded services need explicit confirmation before a separate charge. Milestones never block clinical work unless configured.', target: 'pkg-utilisation', action: 'read' },
    ],
  },
  {
    id: 'tutorial-estimate',
    kind: 'tutorial',
    title: 'Prepare a treatment cost estimate',
    summary: 'Six steps with a running cost summary, then a printable A4 estimate and real PDF.',
    objective: 'Generate an estimate and see min / expected / max costs.',
    minutes: 4,
    asRole: 'billing',
    resetCouple: 17,
    steps: [
      { title: 'Estimates worklist', body: 'Acceptance and conversion rates, average value, and estimates about to expire.', route: '/billing?view=estimates', target: 'estimate-analytics', action: 'read' },
      { title: 'New estimate', body: 'Couple, treatment, package vs itemised, services, review and generate — the running summary on the right updates as you go.', route: '/billing/estimates/new?couple={couple:17}', target: 'estimate-wizard', action: 'event', event: 'estimate.generated', hint: 'Choose a treatment, a method, review the services, then “Generate estimate”.', cardAt: 'top' },
      { title: 'Print, share, accept', body: 'Download the real PDF, share (simulated), record acknowledgement, revise to a new version, or convert accepted items to an invoice. Accepting never bills anyone.', target: 'estimate-toolbar', action: 'read' },
    ],
  },
  {
    id: 'tutorial-refund',
    kind: 'tutorial',
    title: 'Approve a refund',
    summary: 'A cancelled, paid visit created a refund request — approve it as a manager.',
    objective: 'See refunds handled as separate, approved transactions.',
    minutes: 2,
    asRole: 'manager',
    resetCouple: 8,
    steps: [
      { title: 'Refunds needing action', body: 'Requests raised by cancellations or package closures. The original payment is never edited or deleted.', route: '/billing?view=refunds', target: 'table', action: 'read' },
      { title: 'Approve', body: 'A different person must approve than the one who requested. Click “Approve”.', target: 'btn-approve-refund', action: 'event', event: 'refund.approved' },
      { title: 'Next: billing processes it', body: 'Billing processes the approved refund (simulated reference). The invoice and appointment update to Refunded automatically.', action: 'read' },
    ],
  },
  {
    id: 'tutorial-learn',
    kind: 'tutorial',
    title: 'Learn while you work',
    summary: 'Use screen guides, term definitions and search.',
    objective: 'Find help without leaving your screen.',
    minutes: 2,
    asRole: 'specialist',
    steps: [
      { title: 'Learn about this module', body: 'Every screen explains itself. Click the button.', route: '/cycles', target: 'learn-screen', action: 'click' },
      { title: 'Underlined terms', body: 'Terms like AMH or OPU are underlined — hover or tap them for a plain-language definition.', route: '/monitoring', target: 'page-desc', action: 'read' },
      { title: 'Find anything', body: 'Search by name, phone or any ID. Shortcut: Ctrl + K.', target: 'global-search', action: 'click' },
    ],
  },
];

/* ------------------------------------------------------------------ */
/* Role tours — run as that role so permissions apply                 */
/* ------------------------------------------------------------------ */
const ROLE_TOURS: GuideFlow[] = [
  { id: 'role-specialist', kind: 'role', asRole: 'specialist', title: 'A day as a Fertility Specialist', summary: 'History, investigations, plans, scan review and embryology reports.', minutes: 5, steps: [
    { title: 'What needs you today', body: 'Pending reviews and documentation come first.', route: '/dashboard', target: 'dash-attention', action: 'read' },
    { title: 'Patient history', body: 'Open a couple to review history and plan.', route: '/patients?couple={couple:3}', target: 'drawer', action: 'read' },
    { title: 'Investigations', body: 'Results from the (mock) laboratory system.', route: '/clinical?q={couple:3}&tab=investigations', target: 'table', action: 'read' },
    { title: 'Scan review', body: 'Scans awaiting your decision.', route: '/monitoring?review=Pending Review', target: 'table', action: 'read' },
    { title: 'Embryology reports', body: 'You can view laboratory results; recording them is the embryologist’s job.', route: '/embryology?cycle={cycle:A6}', target: 'table', action: 'read' },
  ] },
  { id: 'role-nurse', kind: 'role', asRole: 'nurse', title: 'A day as an IVF Nurse', summary: 'Assigned patients, medication schedules, administration and follow-ups.', minutes: 4, steps: [
    { title: 'Medication due today', body: 'Pending doses across active cycles.', route: '/dashboard', target: 'dash-attention', action: 'read' },
    { title: 'Medication schedule', body: 'Each cycle shows orders and every dose.', route: '/cycles?cycle={cycle:A2}', target: 'cycle-meds', action: 'read' },
    { title: 'Arrivals', body: 'Mark patients as arrived when they reach the centre.', route: '/appointments?view=today', target: 'table', action: 'read' },
    { title: 'Follow-ups', body: 'Upcoming visits for your patients.', route: '/appointments?view=upcoming', target: 'table', action: 'read' },
  ] },
  { id: 'role-embryologist', kind: 'role', asRole: 'embryologist', title: 'A day as an Embryologist', summary: 'Lab worklist, oocytes, fertilisation, embryos, grading and freezing.', minutes: 5, steps: [
    { title: 'Lab worklist', body: 'Checks due, embryos in culture, samples to prepare, authorisations pending.', route: '/dashboard', target: 'dash-attention', action: 'read' },
    { title: 'Oocytes', body: 'Maturity and fertilisation per egg.', route: '/embryology?view=oocytes&cycle={cycle:A7}', target: 'table', action: 'read' },
    { title: 'Embryos', body: 'Day-wise development and grades.', route: '/embryology?cycle={cycle:A6}', target: 'table', action: 'read' },
    { title: 'Cryostorage', body: 'Freezing details and exact locations.', route: '/cryostorage', target: 'summary', action: 'read' },
  ] },
  { id: 'role-andrologist', kind: 'role', asRole: 'andrologist', title: 'A day as an Andrologist', summary: 'Sample collection, analysis, preparation and documentation.', minutes: 3, steps: [
    { title: 'Samples', body: 'Every sample has an ID, purpose and status.', route: '/andrology', target: 'table', action: 'read' },
    { title: 'Awaiting preparation', body: 'Today’s OPU sample needs preparing.', route: '/andrology?status=Collected', target: 'table', action: 'read' },
  ] },
  { id: 'role-receptionist', kind: 'role', asRole: 'receptionist', title: 'A day at the Front Desk', summary: 'Registration, linking, scheduling and arrivals.', minutes: 3, steps: [
    { title: 'Register couples', body: 'New couples start here.', route: '/patients', target: 'btn-register-couple', action: 'read' },
    { title: 'Today’s list', body: 'Confirm, check in (with identity verification), mark no-shows, collect fees.', route: '/appointments?view=today', target: 'table', action: 'read' },
    { title: 'Waiting queue', body: 'Doctor-wise queue with waiting time and reported delays.', target: 'queue', action: 'read' },
    { title: 'Book in six steps', body: 'Booking and walk-ins open from the page header.', target: 'btn-book', action: 'read' },
    { title: 'Find anyone fast', body: 'Search by name, phone or ID.', target: 'global-search', action: 'read' },
  ] },
  { id: 'role-billing', kind: 'role', asRole: 'billing', title: 'A day in Billing', summary: 'Packages, invoices, payments and dues.', minutes: 3, steps: [
    { title: 'Billing dashboard', body: 'Collections, billed, outstanding, pending and partial invoices, refunds to action and package utilisation — click any tile to filter.', route: '/billing', target: 'summary', action: 'read' },
    { title: 'Invoices and dues', body: 'Total, received and outstanding per invoice — all from one calculation engine.', target: 'table', action: 'read' },
    { title: 'Packages', body: 'Assignments, utilisation, validity and milestones.', route: '/billing?view=packages', target: 'tab-packages', action: 'read' },
    { title: 'Estimates', body: 'Pre-treatment cost estimates with versions and controlled conversion.', route: '/billing?view=estimates', target: 'estimate-analytics', action: 'read' },
  ] },
  { id: 'role-admin', kind: 'role', asRole: 'admin', title: 'Running the system (Administrator)', summary: 'Users, roles, masters, branches and compliance.', minutes: 4, steps: [
    { title: 'Masters', body: 'Configure protocols, grading systems, rooms and more — no code changes.', route: '/administration', target: 'tab-masters', action: 'read' },
    { title: 'Roles & permissions', body: 'Who can see and do what.', route: '/administration?tab=roles', target: 'table-perm', action: 'read' },
    { title: 'Compliance', body: 'Registration validity and regulatory tasks.', route: '/compliance?tab=tasks', target: 'table', action: 'read' },
    { title: 'Demo data health', body: 'Integrity checks across every record.', route: '/demo?tab=health', target: 'health', action: 'read' },
  ] },
  { id: 'role-manager', kind: 'role', asRole: 'manager', title: 'The Centre Director’s view', summary: 'Operations, cycle and lab statistics, revenue and pending work.', minutes: 3, steps: [
    { title: 'Operational dashboard', body: 'Key numbers, all calculated from live records.', route: '/dashboard', target: 'dash-stats', action: 'read' },
    { title: 'Trends', body: 'Cycles, lab activity and outcomes with stated denominators.', route: '/dashboard', target: 'dash-charts', action: 'read' },
    { title: 'Reports', body: 'Every report opens a live, exportable register.', route: '/reports', target: 'table-reports', action: 'read' },
    { title: 'Approvals', body: 'Refunds, discounts above the billing limit, waivers and package extensions wait for a manager.', route: '/billing?view=refunds', target: 'table', action: 'read' },
  ] },
];

/* ------------------------------------------------------------------ */
/* Scenario library (18) — mostly from the shared scenario registry   */
/* ------------------------------------------------------------------ */
export const LIBRARY: { title: string; flowId: string }[] = [
  { title: 'New couple registration', flowId: 'scenario-S01' },
  { title: 'Active IVF stimulation', flowId: 'scenario-S03' },
  { title: 'Follicular monitoring', flowId: 'lib-monitoring' },
  { title: 'OPU and egg retrieval', flowId: 'scenario-S04' },
  { title: 'Conventional IVF', flowId: 'scenario-S05' },
  { title: 'ICSI', flowId: 'scenario-S06' },
  { title: 'Embryo development', flowId: 'scenario-S07' },
  { title: 'Embryo grading', flowId: 'lib-grading' },
  { title: 'Embryo cryopreservation', flowId: 'scenario-S08' },
  { title: 'Frozen embryo transfer', flowId: 'scenario-S09' },
  { title: 'IUI', flowId: 'scenario-S12' },
  { title: 'Cancelled treatment cycle', flowId: 'scenario-S10' },
  { title: 'Failed fertilisation', flowId: 'scenario-S11' },
  { title: 'No suitable embryos', flowId: 'scenario-S14' },
  { title: 'Pregnancy follow-up', flowId: 'scenario-S13' },
  { title: 'Cryostorage inventory management', flowId: 'lib-cryo' },
  { title: 'Consent validation', flowId: 'lib-consent' },
  { title: 'Billing and package management', flowId: 'lib-billing' },
];

const LIB_FLOWS: Record<string, { title: string; summary: string; steps: TourStep[] }> = {
  'lib-monitoring': { title: 'Follicular monitoring', summary: 'How scans track follicle growth, and who decides what.', steps: [
    { title: 'Scans for one cycle', body: 'Each row is one visit: follicle sizes per ovary, lining and hormones.', route: '/monitoring?q={cycle:A3}', target: 'table', action: 'read' },
    { title: 'Open a visit', body: 'See the ovaries side by side.', route: '/monitoring?q={cycle:A3}', target: 'row-first', action: 'click' },
    { title: 'Measurements, not decisions', body: 'The chart is a visual aid. The specialist reviews and documents the decision.', target: 'scan-ovaries', action: 'read' },
  ] },
  'lib-grading': { title: 'Embryo grading', summary: 'What a grade like 4AA means and who records it.', steps: [
    { title: 'Day 5 embryos', body: 'Grades come from the centre’s configured grading system.', route: '/embryology?cycle={cycle:A6}', target: 'table', action: 'read' },
    { title: 'One embryo, day by day', body: 'Expansion, inner cell mass and outer layer are recorded by the embryologist. A grade does not guarantee pregnancy.', route: '/embryology?cycle={cycle:A6}&embryo={embryo:A6:1}', target: 'embryo-days', action: 'read' },
  ] },
  'lib-cryo': { title: 'Cryostorage inventory', summary: 'Tanks, positions, movements and audit.', steps: [
    { title: 'Tank occupancy', body: 'Each tank shows used and free positions, and alerts.', route: '/cryostorage', target: 'summary', action: 'read' },
    { title: 'Inventory', body: 'Every stored device with its exact location. Deletion is disabled.', route: '/cryostorage', target: 'table', action: 'read' },
    { title: 'Movement history', body: 'Freeze, move, thaw, dispose and audit checks.', route: '/cryostorage', target: 'tab-moves', action: 'click' },
  ] },
  'lib-consent': { title: 'Consent validation', summary: 'Why procedures wait for verified consent.', steps: [
    { title: 'Consents for a cycle', body: 'An FET is planned, but its consent is still pending.', route: '/compliance?q={cycle:A9}', target: 'table', action: 'read' },
    { title: 'Blocked procedure', body: 'The FET shows “Not verified” until consent is signed and verified.', route: '/procedures?q={cycle:A9}', target: 'table', action: 'read' },
  ] },
  'lib-billing': { title: 'Billing and packages', summary: 'Packages, invoices, receipts, refunds and dues.', steps: [
    { title: 'Packages', body: 'Each treatment type has a package with inclusions and exclusions.', route: '/billing?view=packages', target: 'tab-packages', action: 'read' },
    { title: 'Invoices', body: 'Net value, receipts and outstanding balance.', route: '/billing', target: 'table', action: 'read' },
    { title: 'A refund', body: 'Refunds are separate, approved transactions against the original payment — never deleted payments.', route: '/billing?view=refunds', target: 'table', action: 'read' },
  ] },
};

/* ------------------------------------------------------------------ */
/* Registry                                                           */
/* ------------------------------------------------------------------ */
function resolveStep(s: TourStep | GuideStep, ctx: DemoContext): GuideStep {
  const r = (x?: string) => (x ? resolveEmbryo(resolveTokens(x, ctx), ctx) : x);
  return { ...s, route: r(s.route), target: r(s.target), body: r(s.body) ?? '', title: r(s.title) ?? '' } as GuideStep;
}

function resolveEmbryo(text: string, ctx: DemoContext): string {
  return text.replace(/\{embryo:([A-Z]\d+):(\d+)\}/g, (_, k, n) => `EMB-${(ctx.cycleKeys[k] ?? k).replace('CYC-', '')}-${String(n).padStart(2, '0')}`);
}

export const JOURNEY_FLOW_META = {
  id: 'journey',
  kind: 'journey' as const,
  title: 'Experience a complete IVF journey',
  summary: 'Follow Farah and Imran (fictional) through 23 stages — from registration to the cycle summary — with alternative paths along the way.',
  minutes: 15,
  objective: 'Understand every clinical and operational stage of an IVF cycle and where it lives in the application.',
};

export function listFlows(): { journey: typeof JOURNEY_FLOW_META; tutorials: GuideFlow[]; roles: GuideFlow[] } {
  return { journey: JOURNEY_FLOW_META, tutorials: TUTORIALS, roles: ROLE_TOURS };
}

export function buildFlow(id: string, ctx: DemoContext): GuideFlow | null {
  let flow: GuideFlow | null = null;
  if (id === 'journey') flow = { ...JOURNEY_FLOW_META, steps: JOURNEY };
  else if (id.startsWith('tutorial-')) flow = TUTORIALS.find((t) => t.id === id) ?? null;
  else if (id.startsWith('role-')) flow = ROLE_TOURS.find((t) => t.id === id) ?? null;
  else if (id.startsWith('scenario-')) {
    const s = SCENARIO_BY_ID[id.slice(9)];
    if (s)
      flow = {
        id,
        kind: 'scenario',
        title: s.title,
        summary: s.summary,
        minutes: Math.max(1, s.tour.length),
        steps: [
          { title: s.title, body: `${s.summary}${s.explain ? ` ${s.explain.why}` : ''}`, action: 'read', meta: s.explain ? { why: s.explain.why, department: s.explain.department, role: s.explain.role, output: s.explain.outcome, next: s.explain.next } : undefined },
          ...s.tour,
        ],
      };
  } else if (LIB_FLOWS[id]) {
    const l = LIB_FLOWS[id];
    flow = { id, kind: 'scenario', title: l.title, summary: l.summary, minutes: l.steps.length, steps: l.steps };
  }
  if (!flow) return null;
  return { ...flow, steps: flow.steps.map((s) => resolveStep(s, ctx)) };
}

export function flowTitle(id: string): string {
  if (id === 'journey') return JOURNEY_FLOW_META.title;
  return TUTORIALS.find((t) => t.id === id)?.title ?? ROLE_TOURS.find((t) => t.id === id)?.title ?? SCENARIO_BY_ID[id.replace('scenario-', '')]?.title ?? LIB_FLOWS[id]?.title ?? id;
}

/** Every data-tour key any flow can point at (checked by tests against the UI source). */
export function allTargets(): string[] {
  const steps: (TourStep | GuideStep)[] = [...JOURNEY, ...TUTORIALS.flatMap((t) => t.steps), ...ROLE_TOURS.flatMap((t) => t.steps), ...SCENARIOS.flatMap((s) => s.tour), ...Object.values(LIB_FLOWS).flatMap((l) => l.steps)];
  return Array.from(new Set(steps.map((s) => s.target).filter((t): t is string => !!t)));
}
