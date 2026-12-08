/* ==========================================================================
   HMIS integration adapter (SIMULATED).
   The UI talks only to the `HmisAdapter` interface. `MockHmisAdapter` reads a
   fictional master patient index held in IndexedDB; a real REST/HL7/FHIR
   adapter can replace it later without touching any screen.
   ========================================================================== */
import { db } from '../../data/db';
import type { HmisPatient, Patient } from '../../types/entities';
import { nextId, writeAudit } from '../repository';
import { todayIST } from '../../utils/format';
import { gate, IntegrationError, logIntegration } from './simulation';

export interface HmisMatch extends HmisPatient {
  /** IVF linkage, resolved locally (not an HMIS field). */
  ivfPatientId: string | null;
  ivfCoupleId: string | null;
  ivfCoupleStatus: string | null;
  age: number | null;
}

export interface NewHmisPatient {
  sex: 'F' | 'M';
  firstName: string;
  lastName: string;
  dob: string;
  mobile: string;
  email?: string;
  address: string;
  city: string;
  bloodGroup: HmisPatient['bloodGroup'];
}

export interface HmisAdapter {
  readonly simulated: boolean;
  search(query: string, opts?: { sex?: 'F' | 'M' }): Promise<HmisMatch[]>;
  get(uhid: string): Promise<HmisMatch>;
  validateUhid(uhid: string): Promise<{ valid: boolean; reason?: string; patient?: HmisMatch }>;
  register(p: NewHmisPatient): Promise<HmisPatient>;
  updateDemographics(uhid: string, changes: Partial<Pick<HmisPatient, 'dob' | 'mobile' | 'bloodGroup' | 'address'>>): Promise<HmisPatient>;
}

export const UHID_PATTERN = /^UHID-\d{2}-\d{5}$/;
const digits = (s: string) => s.replace(/\D/g, '');
const ageOf = (dob: string | null) => (dob ? Math.floor((Date.parse(todayIST()) - Date.parse(dob)) / (365.25 * 864e5)) : null);
const ACTIVE_COUPLE = ['New', 'Under Assessment', 'In Treatment', 'Follow-up'];

async function enrich(rows: HmisPatient[]): Promise<HmisMatch[]> {
  const ivf = await db.patients.where('uhid').anyOf(rows.map((r) => r.uhid)).toArray();
  const couples = await db.couples.bulkGet(ivf.map((p) => p.coupleId ?? ''));
  return rows.map((r) => {
    const p = ivf.find((x) => x.uhid === r.uhid);
    const c = p ? couples.find((x) => x?.id === p.coupleId) : undefined;
    return { ...r, age: ageOf(r.dob), ivfPatientId: p?.id ?? null, ivfCoupleId: c?.id ?? null, ivfCoupleStatus: c?.status ?? null };
  });
}

export class MockHmisAdapter implements HmisAdapter {
  readonly simulated = true;

  async search(query: string, opts: { sex?: 'F' | 'M' } = {}): Promise<HmisMatch[]> {
    const q = query.trim();
    if (q.length < 3) throw new IntegrationError('hmis', 'VALIDATION', 'Enter at least 3 characters — a UHID, mobile number or name.', 'Type more of the name, the full UHID or the last 4+ digits of the mobile.');
    await gate('hmis', `Patient search “${q}”`);
    const ql = q.toLowerCase();
    const qd = digits(q);
    const all = await db.hmis.toArray();
    const hits = all.filter((p) => {
      if (opts.sex && p.sex !== opts.sex) return false;
      if (p.uhid.toLowerCase() === ql || p.uhid.toLowerCase().includes(ql)) return true;
      if (qd.length >= 4 && digits(p.mobile).endsWith(qd)) return true;
      const name = `${p.firstName} ${p.lastName}`.toLowerCase();
      return ql.split(/\s+/).every((t) => name.includes(t));
    });
    logIntegration('hmis', `Patient search “${q}”`, 'Success');
    return enrich(hits.slice(0, 25));
  }

  async get(uhid: string): Promise<HmisMatch> {
    await gate('hmis', `Demographics ${uhid}`);
    const p = await db.hmis.get(uhid.trim().toUpperCase());
    if (!p) throw new IntegrationError('hmis', 'NOT_FOUND', `No HMIS patient with UHID ${uhid}.`, 'Check the UHID on the patient’s hospital card, or search by name / mobile.');
    logIntegration('hmis', `Demographics ${uhid}`, 'Success');
    return (await enrich([p]))[0];
  }

  async validateUhid(uhid: string) {
    const u = uhid.trim().toUpperCase();
    if (!UHID_PATTERN.test(u)) return { valid: false, reason: 'UHID format should be UHID-YY-NNNNN.' };
    try {
      const patient = await this.get(u);
      return { valid: true, patient };
    } catch (e) {
      if (e instanceof IntegrationError && e.code === 'NOT_FOUND') return { valid: false, reason: e.message };
      throw e;
    }
  }

  async register(p: NewHmisPatient): Promise<HmisPatient> {
    await gate('hmis', `Register ${p.firstName} ${p.lastName}`);
    const all = await db.hmis.toArray();
    const dup = all.find(
      (x) =>
        (digits(x.mobile) && digits(x.mobile).slice(-10) === digits(p.mobile).slice(-10) && x.firstName.toLowerCase() === p.firstName.trim().toLowerCase()) ||
        (x.firstName.toLowerCase() === p.firstName.trim().toLowerCase() && x.lastName.toLowerCase() === p.lastName.trim().toLowerCase() && x.dob === p.dob),
    );
    if (dup) {
      logIntegration('hmis', `Register ${p.firstName} ${p.lastName}`, 'Rejected');
      throw new IntegrationError('hmis', 'CONFLICT', `HMIS already has ${dup.firstName} ${dup.lastName} (${dup.uhid}) with the same mobile or date of birth. A second UHID would create a duplicate medical record.`, `Switch to “Existing HMIS patient” and link ${dup.uhid} instead.`);
    }
    const rec: HmisPatient = {
      uhid: await nextId('UHID', 5),
      sex: p.sex,
      firstName: p.firstName.trim(),
      lastName: p.lastName.trim(),
      dob: p.dob,
      mobile: p.mobile.trim(),
      email: p.email?.trim() ?? '',
      address: p.address,
      city: p.city,
      bloodGroup: p.bloodGroup,
      registeredOn: todayIST(),
      registeredAt: 'IVF Centre (via Sofscript IVF – simulated)',
      source: 'Registered from IVF app',
    };
    if (await db.hmis.get(rec.uhid)) throw new IntegrationError('hmis', 'CONFLICT', `Duplicate UHID ${rec.uhid} returned by HMIS (simulated).`, 'Retry registration; HMIS will issue a new UHID.');
    await db.hmis.add(rec);
    await writeAudit('HMIS', rec.uhid, 'Registered', `New patient ${rec.firstName} ${rec.lastName} registered in HMIS (simulated); UHID ${rec.uhid} issued`);
    logIntegration('hmis', `Register ${rec.uhid}`, 'Success');
    return rec;
  }

  async updateDemographics(uhid: string, changes: Partial<Pick<HmisPatient, 'dob' | 'mobile' | 'bloodGroup' | 'address'>>) {
    await gate('hmis', `Update demographics ${uhid}`);
    const p = await db.hmis.get(uhid);
    if (!p) throw new IntegrationError('hmis', 'NOT_FOUND', `No HMIS patient with UHID ${uhid}.`, 'Search again.');
    const next = { ...p, ...Object.fromEntries(Object.entries(changes).filter(([, v]) => v)) } as HmisPatient;
    if (next.dob && next.mobile) delete next.flag;
    await db.hmis.put(next);
    await writeAudit('HMIS', uhid, 'Demographics updated', `Missing demographics completed for ${uhid} (simulated write-back)`);
    logIntegration('hmis', `Update ${uhid}`, 'Success');
    return next;
  }
}

/** Swap this for a real adapter when HMIS APIs are available. */
export const hmis: HmisAdapter = new MockHmisAdapter();

/** Checks an HMIS record can be linked to a new couple in the given role. */
export function linkProblems(m: HmisMatch, slot: 'F' | 'M'): string[] {
  const out: string[] = [];
  if (m.sex !== slot) out.push(`${m.firstName} ${m.lastName} is registered as ${m.sex === 'F' ? 'female' : 'male'} in HMIS and cannot be the ${slot === 'F' ? 'female' : 'male'} partner.`);
  if (m.ivfCoupleId && ACTIVE_COUPLE.includes(m.ivfCoupleStatus ?? '')) out.push(`Already linked to active IVF couple ${m.ivfCoupleId} (${m.ivfCoupleStatus}).`);
  else if (m.ivfCoupleId) out.push(`Already part of IVF couple ${m.ivfCoupleId} (${m.ivfCoupleStatus}); continue treatment under that couple.`);
  return out;
}
export const isIncomplete = (m: Pick<HmisPatient, 'dob' | 'mobile'>) => !m.dob || !m.mobile;

export type { Patient };
