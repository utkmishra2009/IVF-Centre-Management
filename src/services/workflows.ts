/* ==========================================================================
   Transactions. Each one checks the actor's permission, validates its
   preconditions, writes through the repository (audited) and emits an
   `ivf:action` event so tutorials and guided demos can validate user actions.
   None of these make a clinical decision — they record what staff decide.
   ========================================================================== */
import { db } from '../data/db';
import { can, type Action } from '../config/permissions';
import { getActor, nextId, writeAudit } from './repository';
import { addDays, nowISO, todayIST } from '../utils/format';
import type { Appointment, Consent, Couple, Embryo, FertilisationResult, Patient, Payment } from '../types/entities';

export type ActionType =
  | 'couple.registered'
  | 'appointment.updated'
  | 'scan.reviewed'
  | 'medication.administered'
  | 'lab.fertilisation'
  | 'lab.disposition'
  | 'consent.verified'
  | 'consent.signed'
  | 'payment.recorded';

export function emitAction(type: ActionType, id: string) {
  window.dispatchEvent(new CustomEvent('ivf:action', { detail: { type, id } }));
}

function requirePermission(action: Action) {
  const { roleId } = getActor();
  if (!can(roleId, action)) throw new Error('Your current role is not permitted to perform this action.');
}

/* ---------- Couple registration ---------- */
export interface PartnerInput {
  firstName: string;
  lastName: string;
  dob: string;
  phone: string;
  email?: string;
  bloodGroup: Patient['bloodGroup'];
  medicalHistory?: string;
  surgicalHistory?: string;
  allergyHistory?: string;
  menstrualHistory?: string;
  obstetricHistory?: string;
  reproductiveHistory?: string;
}
export interface CoupleInput {
  female: PartnerInput;
  male: PartnerInput;
  address: string;
  city: string;
  marriageDate?: string;
  consultantId: string;
  branchId: string;
  infertilityYears: number;
  infertilityType: Couple['infertilityType'];
  referralSource: string;
}

const normPhone = (p: string) => p.replace(/\D/g, '').slice(-10);

/** Returns existing patients that look like the same person (phone, or name + DOB). */
export async function findDuplicates(p: Pick<PartnerInput, 'firstName' | 'lastName' | 'dob' | 'phone'>): Promise<Patient[]> {
  const all = await db.patients.toArray();
  return all.filter(
    (x) =>
      (normPhone(x.phone) && normPhone(x.phone) === normPhone(p.phone)) ||
      (x.firstName.toLowerCase() === p.firstName.trim().toLowerCase() && x.lastName.toLowerCase() === p.lastName.trim().toLowerCase() && x.dob === p.dob),
  );
}

export async function registerCouple(input: CoupleInput): Promise<string> {
  requirePermission('patient.register');
  for (const [label, p] of [['Female partner', input.female], ['Male partner', input.male]] as const) {
    const d = await findDuplicates(p);
    if (d.length) throw new Error(`${label} matches existing patient ${d[0].id} (${d[0].firstName} ${d[0].lastName}). Link the existing record instead of registering again.`);
  }
  const coupleId = await nextId('CPL');
  const fId = await nextId('PAT', 6, { year: false });
  const mId = await nextId('PAT', 6, { year: false });
  const now = nowISO();
  const mk = (id: string, sex: 'F' | 'M', p: PartnerInput): Patient => ({
    id,
    uhid: '',
    coupleId,
    sex,
    firstName: p.firstName.trim(),
    lastName: p.lastName.trim(),
    dob: p.dob,
    phone: p.phone.trim(),
    email: p.email?.trim() ?? '',
    address: input.address,
    city: input.city,
    bloodGroup: p.bloodGroup,
    occupation: '',
    medicalHistory: p.medicalHistory || 'Not recorded',
    surgicalHistory: p.surgicalHistory || 'Not recorded',
    allergyHistory: p.allergyHistory || 'Not recorded',
    menstrualHistory: sex === 'F' ? p.menstrualHistory || 'Not recorded' : undefined,
    obstetricHistory: sex === 'F' ? p.obstetricHistory || 'G0 P0 L0 A0' : undefined,
    reproductiveHistory: sex === 'M' ? p.reproductiveHistory || 'Not recorded' : undefined,
    createdAt: now,
    updatedAt: now,
  });
  const female = mk(fId, 'F', input.female);
  const male = mk(mId, 'M', input.male);
  female.uhid = await nextId('UHID', 5);
  male.uhid = await nextId('UHID', 5);
  const couple: Couple = {
    id: coupleId,
    femaleId: fId,
    maleId: mId,
    marriageDate: input.marriageDate || null,
    relationshipNote: 'Documentation to be verified at first visit',
    registeredOn: todayIST(),
    consultantId: input.consultantId,
    branchId: input.branchId,
    status: 'New',
    infertilityYears: input.infertilityYears,
    infertilityType: input.infertilityType,
    workingDiagnosis: 'Not yet assessed',
    previousIvfCycles: 0,
    currentPlan: 'Initial consultation to be scheduled',
    referralSource: input.referralSource,
    createdAt: now,
    updatedAt: now,
  };
  const consent: Consent = {
    id: await nextId('CNS'),
    consentTypeId: 'CT-GEN',
    coupleId,
    cycleId: null,
    procedureId: null,
    status: 'Pending',
    signedOn: null,
    signatories: [],
    witnessName: '',
    documentName: null,
    verifiedById: null,
    verifiedOn: null,
    expiresOn: null,
  };
  await db.transaction('rw', db.patients, db.couples, db.consents, async () => {
    await db.patients.bulkAdd([female, male]);
    await db.couples.add(couple);
    await db.consents.add(consent);
  });
  await writeAudit('Couple', coupleId, 'Registered', `Couple ${coupleId} registered (${fId}, ${mId})`);
  emitAction('couple.registered', coupleId);
  return coupleId;
}

/* ---------- Appointments ---------- */
export async function setAppointmentStatus(id: string, status: Appointment['status']): Promise<void> {
  requirePermission('appointment.arrive');
  const a = await db.appointments.get(id);
  if (!a) throw new Error('Appointment not found.');
  const allowed: Record<string, Appointment['status'][]> = {
    Scheduled: ['Arrived', 'No Show', 'Cancelled'],
    Arrived: ['In Consultation', 'Completed'],
    'In Consultation': ['Completed'],
  };
  if (!allowed[a.status]?.includes(status)) throw new Error(`An appointment that is ${a.status} cannot be marked ${status}.`);
  await db.appointments.update(id, { status });
  await writeAudit('Appointment', id, status, `${a.type} on ${a.date} marked ${status}`);
  emitAction('appointment.updated', id);
}

/* ---------- Follicular monitoring review ---------- */
export async function reviewScan(visitId: string, decision: string): Promise<void> {
  requirePermission('monitoring.review');
  if (decision.trim().length < 10) throw new Error('Document the clinical decision (at least 10 characters).');
  const v = await db.monitoring.get(visitId);
  if (!v) throw new Error('Monitoring visit not found.');
  if (v.reviewStatus === 'Reviewed') throw new Error('This scan has already been reviewed.');
  await db.monitoring.update(visitId, { reviewStatus: 'Reviewed', reviewedById: getActor().userId, clinicianDecision: decision.trim() });
  await writeAudit('MonitoringVisit', visitId, 'Reviewed', `Scan ${visitId} reviewed; decision documented by clinician`);
  emitAction('scan.reviewed', visitId);
}

/* ---------- Medication administration (nurse) ---------- */
export async function recordAdministration(orderId: string, adminId: string, status: 'Given' | 'Missed', note = ''): Promise<void> {
  requirePermission('medication.administer');
  const m = await db.medications.get(orderId);
  if (!m) throw new Error('Medication order not found.');
  const a = m.administrations.find((x) => x.id === adminId);
  if (!a || a.status !== 'Pending') throw new Error('Only pending doses can be recorded.');
  if (status === 'Missed' && note.trim().length < 5) throw new Error('Record why the dose was missed.');
  const administrations = m.administrations.map((x) => (x.id === adminId ? { ...x, status, byUserId: getActor().userId, note: note || undefined } : x));
  await db.medications.update(orderId, { administrations });
  await writeAudit('MedicationOrder', orderId, `Dose ${status}`, `${m.drug} ${m.dose} on ${a.date} recorded as ${status}`);
  emitAction('medication.administered', adminId);
}

/* ---------- Fertilisation check (embryologist) ---------- */
export async function recordFertilisation(cycleId: string, results: Record<string, FertilisationResult>): Promise<string[]> {
  requirePermission('lab.fertilisation');
  const pending = (await db.oocytes.where('cycleId').equals(cycleId).toArray()).filter((o) => o.fertilisationResult === 'Pending');
  if (!pending.length) throw new Error('No oocytes are awaiting a fertilisation check in this cycle.');
  const missing = pending.filter((o) => !results[o.id] || results[o.id] === 'Pending');
  if (missing.length) throw new Error(`Record a result for every oocyte (${missing.length} missing).`);
  const cycle = await db.cycles.get(cycleId);
  if (!cycle) throw new Error('Cycle not found.');
  const actor = getActor().userId;
  const existing = await db.embryos.where('cycleId').equals(cycleId).toArray();
  const created: Embryo[] = [];
  let n = existing.length;
  const cyclePart = cycleId.replace('CYC-', '');
  for (const o of pending) {
    if (results[o.id] !== '2PN') continue;
    n++;
    const id = `EMB-${cyclePart}-${String(n).padStart(2, '0')}`;
    if (await db.embryos.get(id)) throw new Error(`Embryo ID ${id} already exists — duplicate identifiers are not permitted.`);
    created.push({
      id,
      cycleId,
      coupleId: o.coupleId,
      patientId: o.patientId,
      oocyteId: o.id,
      fertilisationMethod: o.fertilisationMethod ?? (cycle.type === 'ICSI' ? 'ICSI' : 'Conventional IVF'),
      createdOn: todayIST(),
      gradingSystem: 'Gardner (blastocyst) + Istanbul consensus (cleavage)',
      observations: [{ day: 1, date: todayIST(), stage: 'Zygote (pronuclear)', observations: '2PN observed at fertilisation check', embryologistId: actor }],
      status: 'In Culture',
      dispositions: [],
    });
  }
  const stages = cycle.stages.map((s) =>
    s.key === 'fertilisation' ? { ...s, status: 'Completed' as const, date: todayIST(), pending: [] } : s.key === 'development' && created.length ? { ...s, status: 'In Progress' as const, date: todayIST(), responsibleUserId: actor, pending: ['Record day-wise embryo observations'] } : s,
  );
  await db.transaction('rw', db.oocytes, db.embryos, db.cycles, async () => {
    for (const o of pending) await db.oocytes.update(o.id, { fertilisationResult: results[o.id] });
    if (created.length) await db.embryos.bulkAdd(created);
    await db.cycles.update(cycleId, { stages, currentStage: created.length ? 'development' : 'fertilisation', updatedAt: nowISO() });
  });
  await writeAudit('Oocyte', cycleId, 'Fertilisation recorded', `${pending.length} oocytes assessed; ${created.length} embryos created`);
  emitAction('lab.fertilisation', cycleId);
  return created.map((e) => e.id);
}

/* ---------- Authorise a pending embryo disposition ---------- */
export async function authoriseDisposition(embryoId: string): Promise<void> {
  requirePermission('lab.disposition.authorise');
  const e = await db.embryos.get(embryoId);
  if (!e?.pendingDisposition) throw new Error('No disposition is awaiting authorisation for this embryo.');
  const actor = getActor().userId;
  if (actor === e.pendingDisposition.requestedById) throw new Error('A second person must authorise — the requester cannot authorise their own request.');
  const d = e.pendingDisposition;
  await db.embryos.update(embryoId, {
    status: d.type === 'Discarded' ? 'Discarded' : e.status,
    pendingDisposition: undefined,
    dispositions: [...e.dispositions, { id: `${e.id}-D${e.dispositions.length + 1}`, type: d.type, at: nowISO(), byUserId: d.requestedById, authorisedById: actor, reason: d.reason }],
  });
  await writeAudit('Embryo', embryoId, 'Disposition authorised', `${d.type} authorised for ${embryoId}`);
  emitAction('lab.disposition', embryoId);
}

/* ---------- Consent ---------- */
export async function signConsent(consentId: string, signatories: string[], witness: string): Promise<void> {
  requirePermission('consent.record');
  if (!signatories.length || !witness.trim()) throw new Error('Signatories and a witness are required.');
  const c = await db.consents.get(consentId);
  if (!c || c.status !== 'Pending') throw new Error('Only a pending consent can be signed.');
  const type = await db.consentTypes.get(c.consentTypeId);
  await db.consents.update(consentId, { status: 'Signed', signedOn: todayIST(), signatories, witnessName: witness.trim(), documentName: `${consentId}_signed_DEMO.pdf`, expiresOn: type?.validityMonths ? addDays(todayIST(), type.validityMonths * 30) : null });
  await writeAudit('Consent', consentId, 'Signed', `Consent ${consentId} signed`);
  emitAction('consent.signed', consentId);
}

export async function verifyConsent(consentId: string): Promise<void> {
  requirePermission('consent.verify');
  const c = await db.consents.get(consentId);
  if (!c) throw new Error('Consent not found.');
  if (c.status !== 'Signed') throw new Error(c.status === 'Pending' ? 'The consent must be signed before it can be verified.' : `Consent is already ${c.status}.`);
  await db.transaction('rw', db.consents, db.procedures, async () => {
    await db.consents.update(consentId, { status: 'Verified', verifiedById: getActor().userId, verifiedOn: todayIST() });
    if (c.procedureId) await db.procedures.update(c.procedureId, { consentVerified: true });
  });
  await writeAudit('Consent', consentId, 'Verified', `Consent ${consentId} verified${c.procedureId ? `; procedure ${c.procedureId} unblocked` : ''}`);
  emitAction('consent.verified', consentId);
}

/* ---------- Payments ---------- */
export async function recordPayment(invoiceId: string, amount: number, mode: Payment['mode'], reference: string): Promise<string> {
  requirePermission('billing.payment');
  const inv = await db.invoices.get(invoiceId);
  if (!inv) throw new Error('Invoice not found.');
  if (inv.status === 'Cancelled') throw new Error('Cannot record a payment against a cancelled invoice.');
  const net = inv.lines.reduce((a, l) => a + l.qty * l.rate, 0) - inv.discount;
  const paid = (await db.payments.where('invoiceId').equals(invoiceId).toArray()).reduce((a, p) => a + p.amount, 0);
  const due = net - paid;
  if (!(amount > 0)) throw new Error('Enter an amount greater than zero.');
  if (amount > due + 0.001) throw new Error(`Amount exceeds the outstanding balance (₹ ${due.toLocaleString('en-IN')}).`);
  if (mode !== 'Cash' && reference.trim().length < 4) throw new Error('Enter the transaction reference.');
  const id = await nextId('RCP');
  await db.transaction('rw', db.payments, db.invoices, async () => {
    await db.payments.add({ id, invoiceId, coupleId: inv.coupleId, date: todayIST(), amount, mode, reference: reference.trim() || 'CASH', receivedById: getActor().userId });
    await db.invoices.update(invoiceId, { status: amount >= due - 0.001 ? 'Paid' : 'Partially Paid' });
  });
  await writeAudit('Payment', id, 'Recorded', `₹ ${amount} received against ${invoiceId} (${mode})`);
  emitAction('payment.recorded', id);
  return id;
}
