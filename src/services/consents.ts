/* ==========================================================================
   Consent engine: stage-wise availability, document lifecycle, versioning.
   Never signs automatically. Never re-uses a consent for a different
   procedure unless the template is applicable to it. All rules come from the
   configurable consent-mapping master and are DEMO rules.
   ========================================================================== */
import { db } from '../data/db';
import { TEMPLATE_BY_ID, type ConsentTemplate } from '../data/consentTemplates';
import { can } from '../config/permissions';
import { getActor, nextId, writeAudit } from './repository';
import { emitAction } from './workflows';
import { getConfig, templateOn, type ConsentRule } from './config';
import { fmtINR, nowISO, todayIST } from '../utils/format';
import type { Consent, Couple, Procedure, TreatmentCycle } from '../types/entities';
import { USERS } from '../data/reference';

const need = (a: Parameters<typeof can>[1]) => {
  if (!can(getActor().roleId, a)) throw new Error('Your current role is not permitted to perform this action.');
};
const userName = (id: string) => USERS.find((u) => u.id === id)?.name ?? id;

export type ConsentState = 'Valid' | 'Awaiting verification' | 'Awaiting signature' | 'In progress' | 'Not generated' | 'Expired' | 'Withdrawn';

export interface RequiredConsent {
  key: string;
  stage: string;
  stageLabel: string;
  stageReached: boolean;
  template: ConsentTemplate;
  level: ConsentRule['level'];
  cycleId: string | null;
  procedureId: string | null;
  state: ConsentState;
  consent?: Consent;
  why: string;
}

/** Signed/verified consents past their expiry date are treated as expired. */
export function effectiveStatus(c: Consent): Consent['status'] {
  if ((c.status === 'Signed' || c.status === 'Verified') && c.expiresOn && c.expiresOn < todayIST()) return 'Expired';
  return c.status;
}
const OPEN: Consent['status'][] = ['Pending', 'Draft', 'Pending Signature'];

function stateOf(c?: Consent): ConsentState {
  if (!c) return 'Not generated';
  const s = effectiveStatus(c);
  if (s === 'Verified') return 'Valid';
  if (s === 'Signed') return 'Awaiting verification';
  if (s === 'Pending Signature') return 'Awaiting signature';
  if (s === 'Expired') return 'Expired';
  if (s === 'Withdrawn') return 'Withdrawn';
  return 'In progress';
}

/** Has the couple / cycle reached a given journey stage? */
function reached(stage: string, couple: Couple, cycle?: TreatmentCycle): boolean {
  if (!cycle) return stage === 'registration' || couple.status !== 'New' || stage === 'planning' ? true : false;
  const map: Record<string, string[]> = {
    initiated: ['initiated'], opu: ['opu', 'trigger'], iui: ['iui', 'trigger'], thaw: ['thaw', 'endometrial_prep'], transfer: ['transfer', 'selection', 'development', 'thaw'], cryo: ['selection', 'transfer', 'development'],
  };
  const keys = map[stage] ?? [stage];
  return cycle.stages.some((s) => keys.includes(s.key) && s.status !== 'Not Started') || cycle.status !== 'Planned';
}

/** Every consent the configured mapping requires for a couple, with its current state. */
export async function requiredConsents(coupleId: string): Promise<RequiredConsent[]> {
  const cfg = getConfig();
  const [couple, cycles, procedures, consents] = await Promise.all([
    db.couples.get(coupleId),
    db.cycles.where('coupleId').equals(coupleId).toArray(),
    db.procedures.where('coupleId').equals(coupleId).toArray(),
    db.consents.where('coupleId').equals(coupleId).toArray(),
  ]);
  if (!couple) return [];
  const stageLabel = (k: string) => cfg.stages.find((s) => s.key === k)?.label ?? k;
  const stageOn = (k: string) => cfg.stages.find((s) => s.key === k)?.enabled !== false;
  const live = consents.filter((c) => c.status !== 'Superseded');
  const pick = (templateId: string, cycleId: string | null, t: ConsentTemplate) =>
    live
      .filter((c) => c.consentTypeId === templateId && (t.appliesTo === 'Couple' ? true : c.cycleId === cycleId))
      .sort((a, b) => (b.version ?? 1) - (a.version ?? 1) || b.id.localeCompare(a.id))[0];
  const out: RequiredConsent[] = [];
  for (const r of cfg.consentMapping) {
    const t = TEMPLATE_BY_ID[r.templateId];
    if (!t || !templateOn(t) || r.level === 'off' || !stageOn(r.stage)) continue;
    const coupleLevel = !cfg.stages.find((s) => s.key === r.stage)?.cycleTypes.length;
    if (coupleLevel) {
      const c = pick(r.templateId, null, t);
      out.push({ key: `${r.stage}:${r.templateId}`, stage: r.stage, stageLabel: stageLabel(r.stage), stageReached: reached(r.stage, couple), template: t, level: r.level, cycleId: null, procedureId: null, state: stateOf(c), consent: c, why: `${stageLabel(r.stage)}: ${t.summary}` });
      continue;
    }
    for (const cy of cycles.filter((x) => x.status !== 'Cancelled')) {
      if (r.when?.cycleTypes && !r.when.cycleTypes.includes(cy.type)) continue;
      const proc = procedures.find((p) => p.cycleId === cy.id && t.procedureTypes.includes(p.type));
      if (r.when?.anaesthesia && !(proc?.anaesthesia || cy.type === 'IVF' || cy.type === 'ICSI')) continue;
      if (r.stage === 'transfer' && !cy.stages.some((s) => s.key === 'transfer')) continue;
      const c = pick(r.templateId, cy.id, t);
      out.push({ key: `${r.stage}:${r.templateId}:${cy.id}`, stage: r.stage, stageLabel: stageLabel(r.stage), stageReached: reached(r.stage, couple, cy), template: t, level: r.level, cycleId: cy.id, procedureId: proc?.id ?? null, state: stateOf(c), consent: c, why: `${stageLabel(r.stage)} for ${cy.id} (${cy.type}): ${t.summary}` });
    }
  }
  return out;
}

/** Builds pre-filled field values from the couple / cycle / procedure records. */
async function prefill(t: ConsentTemplate, couple: Couple, cycle?: TreatmentCycle, proc?: Procedure): Promise<Record<string, string>> {
  const pkg = cycle ? (await db.invoices.where('coupleId').equals(couple.id).toArray()).find((i) => i.packageId && i.cycleId === cycle.id) : undefined;
  const pkgRec = pkg?.packageId ? await db.packages.get(pkg.packageId) : undefined;
  const cryo = (await db.cryoItems.where('coupleId').equals(couple.id).toArray()).filter((x) => x.status === 'Stored');
  const emb = cycle ? (await db.embryos.where('cycleId').equals(cycle.id).toArray()).filter((e) => e.status === 'In Culture' || e.status === 'Frozen').length : 0;
  const v: Record<string, string> = {};
  for (const f of t.fields) {
    switch (f.prefill) {
      case 'consultant': v[f.key] = userName(cycle?.consultantId ?? couple.consultantId); break;
      case 'cycleId': if (cycle) v[f.key] = `${cycle.id} (${cycle.type})`; break;
      case 'cycleType': if (cycle) v[f.key] = cycle.type; break;
      case 'protocol': if (cycle) v[f.key] = cycle.protocol; break;
      case 'procedureDate': if (proc) v[f.key] = proc.date; break;
      case 'procedureType': if (proc) v[f.key] = proc.type; else if (t.procedureTypes[0]) v[f.key] = t.procedureTypes[0]; break;
      case 'embryosAvailable': if (cycle) v[f.key] = String(emb); break;
      case 'storageTill': if (cryo[0]) v[f.key] = cryo.map((c) => `${c.id}: ${c.storageValidTill}`).join('; '); break;
      case 'packageName': v[f.key] = pkgRec?.name ?? ''; break;
      case 'packagePrice': v[f.key] = pkgRec ? fmtINR(pkgRec.price) : ''; break;
    }
  }
  return v;
}

/** Generates a consent document (status Draft) populated from patient & treatment data. */
export async function prepareConsent(input: { coupleId: string; templateId: string; cycleId?: string | null; procedureId?: string | null; stage?: string; patientId?: string | null }): Promise<string> {
  need('consent.record');
  const t = TEMPLATE_BY_ID[input.templateId];
  if (!t) throw new Error(`Unknown consent template ${input.templateId}.`);
  if (!templateOn(t)) throw new Error(`${t.title} is disabled in the consent template master. Enable it (after legal review) before use.`);
  const couple = await db.couples.get(input.coupleId);
  if (!couple) throw new Error('Couple not found.');
  const cycle = input.cycleId ? await db.cycles.get(input.cycleId) : undefined;
  if (input.cycleId && (!cycle || cycle.coupleId !== couple.id)) throw new Error(`Cycle ${input.cycleId} does not belong to couple ${couple.id} — consent not generated.`);
  if (t.appliesTo !== 'Couple' && !cycle) throw new Error(`${t.title} applies to a specific treatment cycle. Select the cycle first.`);
  if (cycle && t.procedureTypes.length && t.appliesTo === 'Cycle' && !t.procedureTypes.includes(cycle.type)) throw new Error(`${t.title} does not apply to a ${cycle.type} cycle. Choose the template for ${cycle.type}.`);
  const proc = input.procedureId ? await db.procedures.get(input.procedureId) : cycle ? (await db.procedures.where('cycleId').equals(cycle.id).toArray()).find((p) => t.procedureTypes.includes(p.type)) : undefined;
  const existing = (await db.consents.where('coupleId').equals(couple.id).toArray()).find((c) => c.consentTypeId === t.id && OPEN.includes(c.status) && (t.appliesTo === 'Couple' || c.cycleId === (cycle?.id ?? null)));
  if (existing) return existing.id;
  const id = await nextId('CNS');
  const fields = await prefill(t, couple, cycle, proc);
  const prevVersions = (await db.consents.where('coupleId').equals(couple.id).toArray()).filter((c) => c.consentTypeId === t.id && (t.appliesTo === 'Couple' || c.cycleId === (cycle?.id ?? null)));
  const c: Consent = {
    id, consentTypeId: t.id, coupleId: couple.id, cycleId: cycle?.id ?? null, procedureId: proc?.id ?? null,
    status: 'Draft', signedOn: null, signatories: [], witnessName: '', documentName: null, verifiedById: null, verifiedOn: null, expiresOn: null,
    version: prevVersions.length + 1, templateVersion: t.version, stage: input.stage, patientId: input.patientId ?? (t.signatories === 'male' ? couple.maleId : couple.femaleId), fields, createdAt: nowISO(),
  };
  await db.consents.add(c);
  await writeAudit('Consent', id, 'Generated', `${t.title} generated from template ${t.docNo} v${t.version}${cycle ? ` for ${cycle.id}` : ''}; patient details populated`, { newStatus: 'Draft' });
  return id;
}

export function missingRequired(c: Consent): string[] {
  const t = TEMPLATE_BY_ID[c.consentTypeId];
  if (!t) return [];
  return t.fields.filter((f) => f.required && !(c.fields?.[f.key] ?? '').trim()).map((f) => f.label);
}

/** Populates a consent that pre-dates the document engine with data from its records. */
export async function ensureFields(consentId: string): Promise<Record<string, string>> {
  const c = await db.consents.get(consentId);
  if (!c) throw new Error('Consent not found.');
  if (c.fields) return c.fields;
  const t = TEMPLATE_BY_ID[c.consentTypeId];
  const couple = (await db.couples.get(c.coupleId))!;
  const cycle = c.cycleId ? await db.cycles.get(c.cycleId) : undefined;
  const proc = c.procedureId ? await db.procedures.get(c.procedureId) : undefined;
  const fields = t ? await prefill(t, couple, cycle, proc) : {};
  await db.consents.update(consentId, { fields, templateVersion: t?.version, version: c.version ?? 1 });
  await writeAudit('Consent', consentId, 'Populated', 'Document populated from patient and treatment records');
  return fields;
}

export async function saveConsentDraft(id: string, fields: Record<string, string>): Promise<void> {
  need('consent.record');
  const c = await db.consents.get(id);
  if (!c) throw new Error('Consent not found.');
  if (!OPEN.includes(c.status)) throw new Error(`A ${c.status.toLowerCase()} consent cannot be edited. Create a new version instead.`);
  await db.consents.update(id, { fields: { ...c.fields, ...fields }, status: c.status === 'Pending Signature' ? 'Pending Signature' : 'Draft' });
  await writeAudit('Consent', id, 'Draft saved', `Draft saved (${Object.keys(fields).length} fields)`, { prevStatus: c.status, newStatus: c.status === 'Pending Signature' ? 'Pending Signature' : 'Draft' });
}

export async function submitForSignature(id: string, fields?: Record<string, string>): Promise<void> {
  need('consent.record');
  const c = await db.consents.get(id);
  if (!c) throw new Error('Consent not found.');
  if (!['Pending', 'Draft'].includes(c.status)) throw new Error(`Only a draft consent can be submitted (this one is ${c.status}).`);
  const next = { ...c, fields: { ...(c.fields ?? {}), ...(fields ?? {}) } };
  const missing = missingRequired(next);
  if (missing.length) throw new Error(`Complete the mandatory fields before submitting: ${missing.join(', ')}.`);
  await db.consents.update(id, { fields: next.fields, status: 'Pending Signature' });
  await writeAudit('Consent', id, 'Submitted for signature', 'Document complete; submitted for patient, consultant and witness signatures', { prevStatus: c.status, newStatus: 'Pending Signature' });
}

/** Records demo signatures. Requires every mandatory step — never automatic. */
export async function markConsentSigned(id: string, s: { signatories: string[]; witness: string; consultantSigned: boolean; time?: string }): Promise<void> {
  need('consent.record');
  const c = await db.consents.get(id);
  if (!c) throw new Error('Consent not found.');
  const t = TEMPLATE_BY_ID[c.consentTypeId];
  if (c.status === 'Draft') throw new Error('Submit the document for signature first — mandatory fields have not been confirmed.');
  if (!['Pending', 'Pending Signature'].includes(c.status)) throw new Error(`Only a consent awaiting signature can be signed (this one is ${c.status}).`);
  const missing = missingRequired(c);
  if (missing.length) throw new Error(`Mandatory fields incomplete: ${missing.join(', ')}.`);
  const names = s.signatories.map((x) => x.trim()).filter(Boolean);
  const needN = t?.signatories === 'both' ? 2 : 1;
  if (names.length < needN) throw new Error(t?.signatories === 'both' ? 'Both partners must sign this consent.' : 'The patient’s signature is required.');
  if (!s.witness.trim()) throw new Error('A witness name is required.');
  if (!s.consultantSigned) throw new Error('The consultant must countersign the document.');
  await db.consents.update(id, {
    status: 'Signed', signedOn: todayIST(), signedAtTime: s.time ?? new Date().toTimeString().slice(0, 5), signatories: names, witnessName: s.witness.trim(), consultantSigned: s.consultantSigned,
    documentName: `${id}_v${c.version ?? 1}_signed_DEMO.pdf`, expiresOn: t?.validityMonths ? new Date(Date.parse(todayIST()) + t.validityMonths * 30 * 864e5).toISOString().slice(0, 10) : null,
  });
  await writeAudit('Consent', id, 'Signed', `Signed by ${names.join(', ')}; witness ${s.witness.trim()}${s.consultantSigned ? '; consultant countersigned' : ''} (demo signature)`, { prevStatus: c.status, newStatus: 'Signed' });
  emitAction('consent.signed', id);
}

export async function withdrawConsent(id: string, reason: string): Promise<void> {
  need('consent.record');
  if (reason.trim().length < 5) throw new Error('Record the reason for withdrawal.');
  const c = await db.consents.get(id);
  if (!c) throw new Error('Consent not found.');
  if (!['Signed', 'Verified', 'Pending Signature', 'Draft', 'Pending'].includes(c.status)) throw new Error(`A ${c.status} consent cannot be withdrawn.`);
  await db.transaction('rw', db.consents, db.procedures, async () => {
    await db.consents.update(id, { status: 'Withdrawn', withdrawnReason: reason.trim() });
    if (c.procedureId) await db.procedures.update(c.procedureId, { consentVerified: false });
  });
  await writeAudit('Consent', id, 'Withdrawn', `Consent withdrawn${c.procedureId ? `; procedure ${c.procedureId} blocked again` : ''}`, { prevStatus: c.status, newStatus: 'Withdrawn', reason: reason.trim() });
}

/** Re-issues a consent as a new version; the old one becomes Superseded (kept for history). */
export async function reviseConsent(id: string, reason: string): Promise<string> {
  need('consent.record');
  if (reason.trim().length < 5) throw new Error('Record why a new version is needed.');
  const c = await db.consents.get(id);
  if (!c) throw new Error('Consent not found.');
  if (c.status === 'Superseded') throw new Error(`This is an outdated version (superseded by ${c.supersededBy}). Open the current version instead.`);
  const t = TEMPLATE_BY_ID[c.consentTypeId];
  const nid = await nextId('CNS');
  const copy: Consent = { ...c, id: nid, status: 'Draft', version: (c.version ?? 1) + 1, templateVersion: t?.version, signatories: [], witnessName: '', signedOn: null, signedAtTime: undefined, documentName: null, verifiedById: null, verifiedOn: null, expiresOn: null, consultantSigned: false, supersedes: c.id, supersededBy: undefined, createdAt: nowISO(), fields: { ...(c.fields ?? {}) } };
  await db.transaction('rw', db.consents, db.procedures, async () => {
    await db.consents.add(copy);
    await db.consents.update(id, { status: 'Superseded', supersededBy: nid });
    if (c.procedureId && c.status === 'Verified') await db.procedures.update(c.procedureId, { consentVerified: false });
  });
  await writeAudit('Consent', id, 'Superseded', `Replaced by ${nid} (version ${copy.version})`, { prevStatus: c.status, newStatus: 'Superseded', reason: reason.trim() });
  await writeAudit('Consent', nid, 'New version', `Version ${copy.version} created from ${id}`, { newStatus: 'Draft', reason: reason.trim() });
  return nid;
}

/** Links a consent to a procedure — guards against wrong patient, wrong template, outdated or unverified consent. */
export async function attachConsentToProcedure(consentId: string, procedureId: string): Promise<void> {
  need('consent.verify');
  const [c, p] = await Promise.all([db.consents.get(consentId), db.procedures.get(procedureId)]);
  if (!c || !p) throw new Error('Consent or procedure not found.');
  if (c.coupleId !== p.coupleId) throw new Error(`Consent ${c.id} belongs to couple ${c.coupleId}, not ${p.coupleId}. A consent can never be used for another patient.`);
  const t = TEMPLATE_BY_ID[c.consentTypeId];
  if (!t || !t.procedureTypes.includes(p.type)) throw new Error(`${t?.title ?? c.consentTypeId} does not cover ${p.type}. Use the template mapped to ${p.type}.`);
  if (c.cycleId && c.cycleId !== p.cycleId) throw new Error(`Consent ${c.id} was given for ${c.cycleId}, not ${p.cycleId}. A new consent is needed for this cycle.`);
  const st = effectiveStatus(c);
  if (st === 'Superseded') throw new Error(`Consent ${c.id} is an outdated version (superseded by ${c.supersededBy}).`);
  if (st === 'Expired') throw new Error(`Consent ${c.id} expired on ${c.expiresOn}. Renew it before the procedure.`);
  if (st !== 'Verified') throw new Error(`Consent ${c.id} is ${st}; it must be signed and verified before the procedure.`);
  await db.procedures.update(procedureId, { consentIds: Array.from(new Set([...(p.consentIds ?? []), c.id])), consentVerified: true });
  await writeAudit('Procedure', procedureId, 'Consent attached', `Consent ${c.id} (${t.docNo}) linked to ${p.type}`);
}
