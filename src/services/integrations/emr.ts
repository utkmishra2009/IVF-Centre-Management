/* ==========================================================================
   EMR integration adapter (SIMULATED).
   The existing Sofscript EMR is the system of record for consultations,
   clinical assessments, diagnoses, prescriptions, investigation orders and
   signed clinical documents. The IVF application never edits those records:
   it (1) launches the EMR with patient / couple / cycle / encounter / user
   context and (2) shows read-only summaries returned by the EMR.

   In this prototype the "EMR" is a set of screens under /emr/* that write to
   the same browser database the IVF screens read — standing in for the EMR's
   own database. To connect the real EMR, replace `emrLaunchPath` with the
   approved deep link and the read/write functions below with API calls; no
   IVF screen needs to change.
   ========================================================================== */
import { db } from '../../data/db';
import { getActor } from '../repository';
import { saveAssessment } from '../operations';
import { prescribe } from '../lab';
import { nextId, writeAudit } from '../repository';
import { todayIST } from '../../utils/format';
import { gate, IntegrationError, logIntegration } from './simulation';
import { emitAction } from '../workflows';
import type { ClinicalAssessment, Investigation, MedicationOrder } from '../../types/entities';

export type EmrScreen = 'consultation' | 'prescription' | 'investigation' | 'record';
export const EMR_SCREEN_LABEL: Record<EmrScreen, string> = {
  consultation: 'Consultation & clinical assessment',
  prescription: 'Prescription',
  investigation: 'Investigation order',
  record: 'Patient clinical record',
};

/** Context the IVF application passes to the EMR on every launch. */
export interface EmrContext {
  screen: EmrScreen;
  patientId: string;
  uhid: string;
  coupleId: string;
  cycleId?: string;
  encounterId?: string;
  userId: string;
  roleId: string;
  returnTo: string;
}

/** Builds the launch context from the IVF record — throws if the patient is unknown. */
export async function emrContext(screen: EmrScreen, patientId: string, o: { cycleId?: string; encounterId?: string; returnTo: string }): Promise<EmrContext> {
  const p = await db.patients.get(patientId);
  if (!p || !p.coupleId) throw new IntegrationError('emr', 'NOT_FOUND', `No IVF patient ${patientId} to open in the EMR.`, 'Open the couple and choose a partner.');
  const a = getActor();
  return { screen, patientId, uhid: p.uhid, coupleId: p.coupleId, cycleId: o.cycleId, encounterId: o.encounterId, userId: a.userId, roleId: a.roleId, returnTo: o.returnTo };
}

/** Where the launch goes. Simulation: an in-app EMR screen. Production: the approved EMR deep link. */
export function emrLaunchPath(c: Pick<EmrContext, 'screen' | 'patientId' | 'cycleId' | 'encounterId' | 'returnTo'>): string {
  const q = new URLSearchParams({ patient: c.patientId, return: c.returnTo });
  if (c.cycleId) q.set('cycle', c.cycleId);
  if (c.encounterId) q.set('encounter', c.encounterId);
  return `/emr/${c.screen}?${q.toString()}`;
}

/** Called when the EMR screen opens — the handshake can fail like any integration. */
export async function emrHandshake(c: EmrContext): Promise<void> {
  await gate('emr', `Open ${EMR_SCREEN_LABEL[c.screen]} for ${c.uhid}`);
  logIntegration('emr', `Open ${EMR_SCREEN_LABEL[c.screen]} for ${c.uhid}${c.cycleId ? ` (${c.cycleId})` : ''}`, 'Success');
}

/* ------------------------------------------------------------------ read-only summary */
export interface EmrPartnerSummary {
  patientId: string;
  latestFinal?: ClinicalAssessment;
  drafts: number;
  lastConsultation?: { date: string; doctorId: string; appointmentId: string };
  investigations: { resulted: number; ordered: number; latest?: Investigation };
}
export interface EmrSummary {
  partners: EmrPartnerSummary[];
  prescriptions: MedicationOrder[];
  documents: { id: string; title: string; date: string | null; status: string }[];
}

export async function emrSummary(coupleId: string): Promise<EmrSummary> {
  await gate('emr', `Clinical summary for ${coupleId}`);
  const [patients, asm, inv, appts, meds, consents] = await Promise.all([
    db.patients.where('coupleId').equals(coupleId).toArray(),
    db.assessments.where('coupleId').equals(coupleId).toArray(),
    db.investigations.where('coupleId').equals(coupleId).toArray(),
    db.appointments.where('coupleId').equals(coupleId).toArray(),
    db.medications.where('coupleId').equals(coupleId).toArray(),
    db.consents.where('coupleId').equals(coupleId).toArray(),
  ]);
  const consultations = appts.filter((a) => a.status === 'Completed').sort((a, b) => b.date.localeCompare(a.date));
  logIntegration('emr', `Clinical summary for ${coupleId}`, 'Success');
  return {
    partners: patients.sort((a, b) => (a.sex === 'F' ? -1 : 1) - (b.sex === 'F' ? -1 : 1)).map((p) => {
      const mine = asm.filter((a) => a.patientId === p.id);
      const last = consultations.find((a) => a.attendees === 'Couple' || (p.sex === 'F' ? a.attendees !== 'Male' : a.attendees !== 'Female'));
      const pi = inv.filter((i) => i.patientId === p.id).sort((a, b) => b.date.localeCompare(a.date));
      return {
        patientId: p.id,
        latestFinal: mine.filter((a) => a.state === 'Final').sort((a, b) => b.date.localeCompare(a.date))[0],
        drafts: mine.filter((a) => a.state === 'Draft').length,
        lastConsultation: last ? { date: last.date, doctorId: last.doctorId, appointmentId: last.id } : undefined,
        investigations: { resulted: pi.filter((i) => i.status !== 'Ordered').length, ordered: pi.filter((i) => i.status === 'Ordered').length, latest: pi[0] },
      };
    }),
    prescriptions: meds.filter((m) => m.status !== 'Discontinued').sort((a, b) => b.startDate.localeCompare(a.startDate)),
    documents: consents.filter((c) => c.status === 'Signed' || c.status === 'Verified').map((c) => ({ id: c.id, title: c.documentName ?? `Consent ${c.consentTypeId}`, date: c.signedOn, status: c.status })),
  };
}

/* ------------------------------------------------------------------ simulated EMR writes
   These stand in for the EMR saving its own records. Each passes the
   integration gate first, so a simulated outage saves nothing. */
export async function emrSaveAssessment(c: EmrContext, i: { findings: Record<string, string>; diagnosis: string; plan: string; finalise: boolean }): Promise<string> {
  await gate('emr', `Save assessment ${c.uhid}`);
  const p = (await db.patients.get(c.patientId))!;
  const id = await saveAssessment({ coupleId: c.coupleId, patientId: c.patientId, kind: p.sex === 'F' ? 'female' : 'male', ...i });
  logIntegration('emr', `Assessment ${id} saved for ${c.uhid}`, 'Success');
  emitAction('emr.saved', id);
  return id;
}

export async function emrSavePrescription(c: EmrContext, items: { drug: string; category: string; dose: string; route: string; frequency: 'Once daily' | 'Twice daily' | 'Single dose'; startDate: string; days: number }[]): Promise<{ emrRef: string; orderIds: string[] }> {
  if (!c.cycleId) throw new IntegrationError('emr', 'VALIDATION', 'A stimulation prescription must be linked to a treatment cycle.', 'Open the prescription from the cycle.');
  if (!items.length) throw new IntegrationError('emr', 'VALIDATION', 'Add at least one medicine.', 'Choose a medicine and write the dose.');
  await gate('emr', `Save prescription ${c.uhid}`);
  const emrRef = `EMR-RX-${(await nextId('ERX', 5)).replace(/^ERX-/, '')}`;
  const orderIds: string[] = [];
  for (const it of items) orderIds.push(await prescribe(c.cycleId, { ...it, emrRef }));
  logIntegration('emr', `Prescription ${emrRef} → ${orderIds.length} order(s) synced to IVF`, 'Success');
  emitAction('emr.saved', emrRef);
  return { emrRef, orderIds };
}

export async function emrOrderInvestigation(c: EmrContext, tests: string[]): Promise<string[]> {
  if (!tests.length) throw new IntegrationError('emr', 'VALIDATION', 'Choose at least one test.', 'Tick the tests to order.');
  await gate('emr', `Order investigations ${c.uhid}`);
  const existing = (await db.investigations.where('patientId').equals(c.patientId).toArray()).filter((x) => x.status === 'Ordered');
  const dup = tests.find((t) => existing.some((x) => x.test === t));
  if (dup) throw new IntegrationError('emr', 'CONFLICT', `${dup} is already ordered and awaiting a result.`, 'Untick it — the open order will return the result.');
  const ids: string[] = [];
  for (const test of tests) {
    const id = await nextId('INV-LAB', 6, { year: false });
    await db.investigations.add({ id, coupleId: c.coupleId, patientId: c.patientId, cycleId: c.cycleId ?? null, test, value: '—', unit: '', referenceRange: '—', date: todayIST(), status: 'Ordered', source: 'EMR order' });
    await writeAudit('Investigation', id, 'Ordered in EMR', `${test} ordered for ${c.uhid} (simulated EMR order)`);
    ids.push(id);
  }
  logIntegration('emr', `Ordered ${tests.join(', ')} for ${c.uhid}`, 'Success');
  emitAction('emr.saved', ids[0]);
  return ids;
}
