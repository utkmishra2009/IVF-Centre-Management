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
import type { Appointment, Consent, Couple, Embryo, FertilisationResult, HmisPatient, Patient, Payment } from '../types/entities';
import { hmis, linkProblems, type HmisMatch } from './integrations/hmis';

export type ActionType =
  | 'couple.registered'
  | 'appointment.updated'
  | 'scan.reviewed'
  | 'medication.administered'
  | 'lab.fertilisation'
  | 'lab.disposition'
  | 'consent.verified'
  | 'consent.signed'
  | 'payment.recorded'
  | 'appointment.booked'
  | 'package.assigned'
  | 'estimate.generated'
  | 'lab.oocytes'
  | 'lab.embryo'
  | 'procedure.completed'
  | 'cycle.trigger'
  | 'scan.recorded'
  | 'tank.updated'
  | 'lab.inseminated'
  | 'lab.planned'
  | 'lab.frozen'
  | 'iui.sample'
  | 'storage.renewed'
  | 'medication.prescribed'
  | 'cycle.thawed'
  | 'outcome.recorded'
  | 'emr.saved'
  | 'refund.approved';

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
/** A partner is either an existing HMIS patient (linked by UHID) or a new registration. */
export type PartnerRef =
  | { source: 'hmis'; uhid: string; completion?: { dob?: string; phone?: string; bloodGroup?: Patient['bloodGroup'] }; history?: Partial<PartnerInput> }
  | ({ source?: 'new' } & PartnerInput);

export interface CoupleInput {
  female: PartnerRef;
  male: PartnerRef;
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

/** Returns existing IVF patients that look like the same person (phone, or name + DOB). */
export async function findDuplicates(p: Pick<PartnerInput, 'firstName' | 'lastName' | 'dob' | 'phone'>): Promise<Patient[]> {
  const all = await db.patients.toArray();
  return all.filter(
    (x) =>
      (normPhone(x.phone) && normPhone(x.phone) === normPhone(p.phone)) ||
      (x.firstName.toLowerCase() === p.firstName.trim().toLowerCase() && x.lastName.toLowerCase() === p.lastName.trim().toLowerCase() && x.dob === p.dob),
  );
}

/** HMIS-side duplicate check before anything is written. */
async function hmisLookalike(p: Pick<PartnerInput, 'firstName' | 'lastName' | 'dob' | 'phone'>) {
  const all = await db.hmis.toArray();
  return all.find(
    (x) =>
      (normPhone(x.mobile) && normPhone(x.mobile) === normPhone(p.phone) && x.firstName.toLowerCase() === p.firstName.trim().toLowerCase()) ||
      (x.firstName.toLowerCase() === p.firstName.trim().toLowerCase() && x.lastName.toLowerCase() === p.lastName.trim().toLowerCase() && x.dob === p.dob),
  );
}

/**
 * Creates an IVF couple from two partners. Each partner is either linked from
 * the HMIS master patient index (no duplicate patient is created) or
 * registered new (HMIS issues a simulated UHID). Every rule is checked for
 * BOTH partners before anything is written, so a failure never leaves half a
 * couple behind.
 */
export async function registerCouple(input: CoupleInput): Promise<string> {
  requirePermission('patient.register');
  const slots = [
    ['Female partner', 'F', input.female],
    ['Male partner', 'M', input.male],
  ] as const;

  if (input.female.source === 'hmis' && input.male.source === 'hmis' && input.female.uhid.trim().toUpperCase() === input.male.uhid.trim().toUpperCase())
    throw new Error('The same patient was selected for both partners. Select two different people.');
  // 1. Validate both partners
  const resolved: { label: string; sex: 'F' | 'M'; hmisRec?: HmisMatch; ref: PartnerRef }[] = [];
  for (const [label, sex, ref] of slots) {
    if (ref.source === 'hmis') {
      const rec = await hmis.get(ref.uhid);
      const problems = linkProblems(rec, sex);
      if (problems.length) throw new Error(`${label}: ${problems[0]}`);
      const dob = rec.dob ?? ref.completion?.dob;
      const phone = rec.mobile || ref.completion?.phone;
      if (!dob || !phone) throw new Error(`${label}: HMIS record ${rec.uhid} has incomplete demographics (${[!dob && 'date of birth', !phone && 'mobile'].filter(Boolean).join(', ')} missing). Complete them before linking.`);
      resolved.push({ label, sex, hmisRec: rec, ref });
    } else {
      const d = await findDuplicates(ref);
      if (d.length) throw new Error(`${label} matches existing patient ${d[0].id} (${d[0].firstName} ${d[0].lastName}, ${d[0].uhid}). Link the existing record instead of registering again.`);
      const h = await hmisLookalike(ref);
      if (h) throw new Error(`${label} matches HMIS patient ${h.uhid} (${h.firstName} ${h.lastName}). Choose “Existing HMIS patient” and link that UHID — registering again would create a duplicate UHID.`);
      resolved.push({ label, sex, ref });
    }
  }
  const [fr, mr] = resolved;
  if (fr.hmisRec && mr.hmisRec && fr.hmisRec.uhid === mr.hmisRec.uhid) throw new Error('The same patient was selected for both partners. Select two different people.');

  // 2. Complete HMIS demographics where needed, register new patients in HMIS
  const toPatient = async (r: (typeof resolved)[number], id: string, coupleId: string, now: string): Promise<Patient> => {
    if (r.hmisRec) {
      const ref = r.ref as Extract<PartnerRef, { source: 'hmis' }>;
      let h: HmisPatient = r.hmisRec;
      if (!h.dob || !h.mobile || (!h.bloodGroup && ref.completion?.bloodGroup)) {
        h = await hmis.updateDemographics(h.uhid, { dob: h.dob ?? ref.completion?.dob, mobile: h.mobile || ref.completion?.phone, bloodGroup: h.bloodGroup ?? ref.completion?.bloodGroup ?? null });
      }
      const hist = ref.history ?? {};
      return {
        id, uhid: h.uhid, coupleId, sex: r.sex, firstName: h.firstName, lastName: h.lastName, dob: h.dob!, phone: h.mobile, email: h.email,
        address: h.address || input.address, city: h.city || input.city, bloodGroup: (h.bloodGroup ?? 'O+') as Patient['bloodGroup'], occupation: '',
        medicalHistory: hist.medicalHistory || 'Not recorded', surgicalHistory: hist.surgicalHistory || 'Not recorded', allergyHistory: hist.allergyHistory || 'Not recorded',
        menstrualHistory: r.sex === 'F' ? hist.menstrualHistory || 'Not recorded' : undefined,
        obstetricHistory: r.sex === 'F' ? hist.obstetricHistory || 'G0 P0 L0 A0' : undefined,
        reproductiveHistory: r.sex === 'M' ? hist.reproductiveHistory || 'Not recorded' : undefined,
        hmisSource: 'Existing HMIS', createdAt: now, updatedAt: now,
      };
    }
    const p = r.ref as PartnerInput;
    const h = await hmis.register({ sex: r.sex, firstName: p.firstName, lastName: p.lastName, dob: p.dob, mobile: p.phone, email: p.email, address: input.address, city: input.city, bloodGroup: p.bloodGroup });
    return {
      id, uhid: h.uhid, coupleId, sex: r.sex, firstName: p.firstName.trim(), lastName: p.lastName.trim(), dob: p.dob, phone: p.phone.trim(), email: p.email?.trim() ?? '',
      address: input.address, city: input.city, bloodGroup: p.bloodGroup, occupation: '',
      medicalHistory: p.medicalHistory || 'Not recorded', surgicalHistory: p.surgicalHistory || 'Not recorded', allergyHistory: p.allergyHistory || 'Not recorded',
      menstrualHistory: r.sex === 'F' ? p.menstrualHistory || 'Not recorded' : undefined,
      obstetricHistory: r.sex === 'F' ? p.obstetricHistory || 'G0 P0 L0 A0' : undefined,
      reproductiveHistory: r.sex === 'M' ? p.reproductiveHistory || 'Not recorded' : undefined,
      hmisSource: 'New registration', createdAt: now, updatedAt: now,
    };
  };

  const coupleId = await nextId('CPL');
  const fId = await nextId('PAT', 6, { year: false });
  const mId = await nextId('PAT', 6, { year: false });
  const now = nowISO();
  const female = await toPatient(fr, fId, coupleId, now);
  const male = await toPatient(mr, mId, coupleId, now);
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
    version: 1,
    stage: 'registration',
    createdAt: now,
  };
  await db.transaction('rw', db.patients, db.couples, db.consents, async () => {
    await db.patients.bulkAdd([female, male]);
    await db.couples.add(couple);
    await db.consents.add(consent);
  });
  const how = (p: Patient) => `${p.uhid} (${p.hmisSource === 'Existing HMIS' ? 'linked from HMIS' : 'new HMIS registration'})`;
  await writeAudit('Couple', coupleId, 'Registered', `Couple ${coupleId} created — female ${how(female)}, male ${how(male)}`, { newStatus: 'New' });
  emitAction('couple.registered', coupleId);
  return coupleId;
}

/* ---------- Appointments ---------- */
/** Permitted status transitions (Scheduled = Booked, Arrived = Checked in). */
export const APPOINTMENT_TRANSITIONS: Record<Appointment['status'], Appointment['status'][]> = {
  Draft: ['Scheduled', 'Cancelled'],
  Scheduled: ['Confirmed', 'Arrived', 'Waiting', 'Cancelled', 'No Show', 'Rescheduled'],
  Confirmed: ['Arrived', 'Waiting', 'Cancelled', 'No Show', 'Rescheduled'],
  Arrived: ['Waiting', 'In Consultation', 'Completed'],
  Waiting: ['In Consultation', 'Completed'],
  'In Consultation': ['Waiting', 'Completed'],
  'No Show': ['Rescheduled'],
  Completed: [],
  Rescheduled: [],
  Cancelled: [],
};
export async function setAppointmentStatus(id: string, status: Appointment['status']): Promise<void> {
  requirePermission('appointment.arrive');
  const a = await db.appointments.get(id);
  if (!a) throw new Error('Appointment not found.');
  if (!APPOINTMENT_TRANSITIONS[a.status]?.includes(status)) throw new Error(`An appointment that is ${a.status} cannot be marked ${status}.`);
  await db.appointments.update(id, { status, ...(status === 'Arrived' || status === 'Waiting' ? { checkedInAt: a.checkedInAt ?? nowISO() } : {}), ...(status === 'Completed' ? { completedAt: nowISO() } : {}), history: [...(a.history ?? []), { at: nowISO(), byUserId: getActor().userId, from: a.status, to: status }] });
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
  if (cycle.status !== 'Active') throw new Error(`Cycle is ${cycle.status}; laboratory results cannot be recorded.`);
  if (cycle.type === 'ICSI' && !pending.some((o) => o.maturity === 'MII')) throw new Error('No mature (MII) oocytes are available — ICSI cannot be performed. Record the outcome and discuss with the couple.');
  const notMature = pending.filter((o) => cycle.type === 'ICSI' && o.maturity !== 'MII' && results[o.id] === '2PN');
  if (notMature.length) throw new Error(`${notMature.map((o) => o.id).join(', ')} ${notMature.length > 1 ? 'are' : 'is'} not mature (MII) and cannot show 2PN after ICSI — check the entry.`);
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
  if (!c || !['Pending', 'Pending Signature'].includes(c.status)) throw new Error(c?.status === 'Draft' ? 'Submit the document for signature first.' : 'Only a consent awaiting signature can be signed.');
  const type = await db.consentTypes.get(c.consentTypeId);
  await db.consents.update(consentId, { status: 'Signed', signedOn: todayIST(), signatories, witnessName: witness.trim(), documentName: `${consentId}_signed_DEMO.pdf`, expiresOn: type?.validityMonths ? addDays(todayIST(), type.validityMonths * 30) : null });
  await writeAudit('Consent', consentId, 'Signed', `Consent ${consentId} signed`, { prevStatus: c.status, newStatus: 'Signed' });
  emitAction('consent.signed', consentId);
}

export async function verifyConsent(consentId: string): Promise<void> {
  requirePermission('consent.verify');
  const c = await db.consents.get(consentId);
  if (!c) throw new Error('Consent not found.');
  if (c.status === 'Signed' && c.expiresOn && c.expiresOn < todayIST()) throw new Error(`Consent expired on ${c.expiresOn}. A renewed consent is required.`);
  if (c.status !== 'Signed') throw new Error(['Pending', 'Draft', 'Pending Signature'].includes(c.status) ? 'The consent must be signed before it can be verified.' : `Consent is already ${c.status}.`);
  if (c.fields && !c.consultantSigned) throw new Error('Consultant countersignature missing — cannot verify.');
  await db.transaction('rw', db.consents, db.procedures, async () => {
    await db.consents.update(consentId, { status: 'Verified', verifiedById: getActor().userId, verifiedOn: todayIST() });
    if (c.procedureId) await db.procedures.update(c.procedureId, { consentVerified: true });
  });
  await writeAudit('Consent', consentId, 'Verified', `Consent ${consentId} verified${c.procedureId ? `; procedure ${c.procedureId} unblocked` : ''}`, { prevStatus: 'Signed', newStatus: 'Verified' });
  emitAction('consent.verified', consentId);
}

/* ---------- Payments ---------- */
export async function recordPayment(invoiceId: string, amount: number, mode: Payment['mode'], reference: string): Promise<string> {
  const { collectPayment } = await import('./billing/service');
  return collectPayment(invoiceId, amount, mode, reference);
}
