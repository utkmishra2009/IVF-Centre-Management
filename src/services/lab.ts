/* ==========================================================================
   Clinical & laboratory workflows — guided steps that record what staff do.
   Oocyte grading, insemination, day-wise embryo grading, selection and
   witnessing, trigger / IUI / transfer, freeze-all, outcomes, medication
   timeline, tanks (LN2, alarms, maintenance) and storage renewal billing.
   Nothing here grades, decides or predicts: it validates and records.
   ========================================================================== */
import { db } from '../data/db';
import { can, type Action } from '../config/permissions';
import { getActor, nextId, writeAudit } from './repository';
import { getConfig, HardStop, type EmbryoGradingSystem } from './config';
import { advanceStage, completeProcedure, freezeEmbryos, locationFree, recordSemenAnalysis, registerSemenSample, renewStorage, thawItem } from './operations';
import { emitAction } from './workflows';
import { USERS } from '../data/reference';
import { addDays, diffDays, nowISO, todayIST } from '../utils/format';
import type { CryoItem, CryoMaterial, CryostorageLocation, Embryo, MedicationOrder, Oocyte, OocyteGrading, Procedure, ProcedureType, StageKey, TankAlarm, TreatmentCycle, WitnessEvent } from '../types/entities';

const need = (...a: Action[]) => {
  if (!a.some((x) => can(getActor().roleId, x))) throw new Error('Your current role is not permitted to perform this action.');
};
const me = () => getActor().userId;
async function activeCycle(id: string): Promise<TreatmentCycle> {
  const c = await db.cycles.get(id);
  if (!c) throw new Error(`Cycle ${id} not found.`);
  if (c.status !== 'Active') throw new Error(`Cycle ${id} is ${c.status} — this step can only be recorded while the cycle is Active.`);
  return c;
}
/** Complete a stage if it is the next one and its evidence is in place; never throws (the guided step already succeeded). */
async function tryAdvance(cycleId: string, key: StageKey, note: string) {
  const c = await db.cycles.get(cycleId);
  const s = c?.stages.find((x) => x.key === key);
  if (!c || !s || s.status === 'Completed') return;
  try { await advanceStage(cycleId, key, note); } catch { /* evidence still missing — the stage stays open */ }
}

/* ------------------------------------------------------------ witnessing */
export const LAB_WITNESS_ROLES = ['embryologist', 'andrologist', 'specialist', 'nurse', 'ot', 'admin'];
export function witnessCandidates(excludeId?: string) {
  return USERS.filter((u) => u.active && LAB_WITNESS_ROLES.includes(u.roleId) && u.id !== (excludeId ?? me()));
}
export async function recordWitness(step: WitnessEvent['step'], i: { cycleId: string | null; coupleId: string; witnessId: string; reference: string; note?: string }): Promise<string> {
  if (!i.witnessId) {
    if (getConfig().lab.witnessRequired) throw new HardStop([{ level: 'hard', ruleId: 'R-WITNESS', message: `${step}: a second person must witness this step.`, fix: 'Choose the witnessing colleague.' }]);
    return '';
  }
  if (i.witnessId === me()) throw new Error('The witness must be a different person from the one performing the step.');
  const w = USERS.find((u) => u.id === i.witnessId);
  if (!w || !w.active || !LAB_WITNESS_ROLES.includes(w.roleId)) throw new Error('The witness must be an active clinical or laboratory staff member.');
  const id = await nextId('WIT', 5);
  await db.witnessEvents.add({ id, cycleId: i.cycleId, coupleId: i.coupleId, step, byUserId: me(), witnessId: i.witnessId, at: nowISO(), reference: i.reference, note: i.note });
  return id;
}

/* ------------------------------------------------------------ oocytes */
export interface OocyteEntry { maturity: Oocyte['maturity']; features: Record<string, string>; overall: string; notes?: string }

function checkGrading(e: OocyteEntry, n: number) {
  const lab = getConfig().lab;
  if (e.maturity === 'Degenerated') return;
  for (const f of lab.oocyteFields) {
    const v = e.features[f.key];
    if (!v) throw new Error(`Egg ${n}: choose “${f.label}”.`);
    if (!f.options.includes(v)) throw new Error(`Egg ${n}: “${v}” is not an option for ${f.label} in the grading master.`);
  }
  if (!lab.oocyteOverall.some((o) => o.value === e.overall)) throw new Error(`Egg ${n}: choose the overall grade (${lab.oocyteOverall.map((o) => o.value).join(' / ')}).`);
}

/** OPU workflow: register every retrieved egg with maturity and morphology grading, witnessed at dish labelling. */
export async function gradeOpuOocytes(cycleId: string, entries: OocyteEntry[], o: { witnessId: string }): Promise<string[]> {
  need('lab.oocyte');
  const c = await activeCycle(cycleId);
  if (c.type !== 'IVF' && c.type !== 'ICSI') throw new Error(`Eggs are not collected in a ${c.type} cycle.`);
  const opu = (await db.procedures.where('cycleId').equals(cycleId).toArray()).find((p) => p.type === 'OPU' && p.status === 'Completed');
  if (!opu) throw new Error('The OPU has not been completed yet — eggs are graded after the pick-up is documented.');
  if (await db.oocytes.where('cycleId').equals(cycleId).count()) throw new Error('Eggs for this OPU are already registered. Open an egg to correct its grading instead of registering again.');
  if (!entries.length) throw new Error('Add the eggs found in the dish (or record 0 retrieved on the OPU).');
  if (opu.oocytesRetrieved != null && entries.length !== opu.oocytesRetrieved) throw new Error(`The OPU record says ${opu.oocytesRetrieved} egg(s) were retrieved, but ${entries.length} are entered. Recount the dish or correct the OPU record.`);
  entries.forEach((e, k) => checkGrading(e, k + 1));
  await recordWitness('OPU dish labelling', { cycleId, coupleId: c.coupleId, witnessId: o.witnessId, reference: opu.id });
  const ids: string[] = [];
  const part = cycleId.replace('CYC-', '');
  const at = nowISO();
  await db.oocytes.bulkAdd(entries.map((e, k) => {
    const id = `OOC-${part}-${String(k + 1).padStart(2, '0')}`;
    ids.push(id);
    return { id, cycleId, coupleId: c.coupleId, patientId: c.femaleId, retrievalDate: opu.date, maturity: e.maturity, embryologistId: me(), remarks: e.notes ?? '', disposition: e.maturity === 'Degenerated' ? 'Not used' : undefined, grading: e.maturity === 'Degenerated' ? undefined : { features: e.features, overall: e.overall, notes: e.notes, gradedById: me(), gradedAt: at } } as Oocyte;
  }));
  const mii = entries.filter((e) => e.maturity === 'MII').length;
  await writeAudit('Oocyte', cycleId, 'Graded', `${entries.length} egg(s) registered from ${opu.id}: ${mii} MII; graded by embryologist, witnessed`);
  emitAction('lab.oocytes', cycleId);
  await tryAdvance(cycleId, 'opu', `${entries.length} egg(s) graded`);
  return ids;
}

export async function regradeOocyte(oocyteId: string, e: OocyteEntry, reason: string): Promise<void> {
  need('lab.oocyte');
  const o = await db.oocytes.get(oocyteId);
  if (!o) throw new Error('Egg not found.');
  if (o.fertilisationMethod) throw new Error('This egg has already been inseminated — its grading is locked.');
  if (reason.trim().length < 5) throw new Error('Give the reason for the correction.');
  checkGrading(e, 1);
  const grading: OocyteGrading | undefined = e.maturity === 'Degenerated' ? undefined : { features: e.features, overall: e.overall, notes: e.notes, gradedById: me(), gradedAt: nowISO() };
  await db.oocytes.update(oocyteId, { maturity: e.maturity, grading, disposition: e.maturity === 'Degenerated' ? 'Not used' : undefined });
  await writeAudit('Oocyte', oocyteId, 'Grading corrected', `${o.maturity} → ${e.maturity}; ${reason.trim()}`);
}

/** Insemination / ICSI: which eggs were used, with the sperm–oocyte match witnessed. */
export async function inseminate(cycleId: string, i: { method: 'Conventional IVF' | 'ICSI'; oocyteIds: string[]; witnessId: string; sampleId?: string }): Promise<number> {
  need('lab.fertilisation');
  const c = await activeCycle(cycleId);
  const all = await db.oocytes.where('cycleId').equals(cycleId).toArray();
  if (!all.length) throw new Error('Grade the eggs from the OPU first.');
  if (all.some((o) => o.fertilisationMethod)) throw new Error('Insemination is already recorded for this cycle.');
  if (!i.oocyteIds.length) throw new Error('Choose the eggs that were inseminated.');
  if (c.type === 'ICSI' && i.method !== 'ICSI') throw new Error('This is an ICSI cycle — record the insemination as ICSI.');
  const chosen = all.filter((o) => i.oocyteIds.includes(o.id));
  if (chosen.length !== i.oocyteIds.length) throw new Error('One or more selected eggs do not belong to this cycle.');
  const deg = chosen.find((o) => o.maturity === 'Degenerated');
  if (deg) throw new Error(`${deg.id} is degenerated and cannot be inseminated.`);
  if (i.method === 'ICSI') { const imm = chosen.find((o) => o.maturity !== 'MII'); if (imm) throw new Error(`${imm.id} is ${imm.maturity} — only mature (MII) eggs can be injected (ICSI).`); }
  if (i.sampleId) { const s = await db.semenSamples.get(i.sampleId); if (!s || s.coupleId !== c.coupleId) throw new Error(`Sample ${i.sampleId} does not belong to this couple — sperm–oocyte mismatch blocked.`); }
  await recordWitness('Sperm–oocyte match', { cycleId, coupleId: c.coupleId, witnessId: i.witnessId, reference: i.sampleId ?? cycleId });
  await db.transaction('rw', db.oocytes, async () => {
    for (const o of all) {
      if (i.oocyteIds.includes(o.id)) await db.oocytes.update(o.id, { fertilisationMethod: i.method, fertilisationDate: todayIST(), fertilisationResult: 'Pending', disposition: 'Inseminated' });
      else if (!o.disposition) await db.oocytes.update(o.id, { disposition: 'Not used' });
    }
  });
  await writeAudit('Oocyte', cycleId, 'Inseminated', `${chosen.length} egg(s) by ${i.method}; witnessed`);
  emitAction('lab.inseminated', cycleId);
  return chosen.length;
}

/* ------------------------------------------------------------ embryos */
export function systemsForDay(day: number): EmbryoGradingSystem[] {
  return getConfig().lab.embryoSystems.filter((s) => s.active && s.days.includes(day));
}
export function gradeText(sys: EmbryoGradingSystem, parts: Record<string, string>): string {
  return sys.format.replace(/\{(\w+)\}/g, (_, k: string) => parts[k] ?? '?');
}
export interface DayEntry { embryoId: string; stage: string; cellCount?: number; fragmentationPct?: number; systemId?: string; parts?: Record<string, string>; note?: string }

/** Record one culture day for several embryos at once (the workbench “Day N” column). */
export async function recordCultureDay(cycleId: string, day: number, entries: DayEntry[]): Promise<number> {
  need('lab.embryo');
  await activeCycle(cycleId);
  if (!Number.isInteger(day) || day < 2 || day > 6) throw new Error('Culture days 2 to 6 are recorded here (day 1 is the fertilisation check).');
  if (!entries.length) throw new Error('No embryo has an entry for this day.');
  const lab = getConfig().lab;
  const oo = await db.oocytes.where('cycleId').equals(cycleId).toArray();
  const opuDate = oo[0]?.retrievalDate;
  if (opuDate && addDays(opuDate, day) > todayIST()) throw new Error(`Day ${day} falls on ${addDays(opuDate, day)} — observations cannot be recorded ahead of time.`);
  const embryos = new Map((await db.embryos.where('cycleId').equals(cycleId).toArray()).map((e) => [e.id, e]));
  const updates: { e: Embryo; obs: Embryo['observations'][number]; arrested: boolean }[] = [];
  for (const en of entries) {
    const e = embryos.get(en.embryoId);
    if (!e) throw new Error(`${en.embryoId} is not an embryo of ${cycleId}.`);
    if (e.status !== 'In Culture') throw new Error(`${e.id} is ${e.status} — only embryos in culture get a day entry.`);
    if (e.observations.some((x) => x.day === day)) throw new Error(`${e.id}: Day ${day} is already recorded.`);
    const lastDay = Math.max(0, ...e.observations.map((x) => x.day));
    if (day <= lastDay) throw new Error(`${e.id}: Day ${lastDay} is already recorded — days are recorded in order.`);
    if (!(lab.stagesByDay[day] ?? []).includes(en.stage)) throw new Error(`${e.id}: “${en.stage}” is not a Day ${day} stage in the stage master.`);
    if (en.cellCount != null && (!Number.isInteger(en.cellCount) || en.cellCount < 1 || en.cellCount > 32)) throw new Error(`${e.id}: cell count must be 1–32.`);
    if (en.fragmentationPct != null && (en.fragmentationPct < 0 || en.fragmentationPct > 100)) throw new Error(`${e.id}: fragmentation must be 0–100%.`);
    const arrested = en.stage === 'Arrested';
    let grade: string | undefined;
    if (!arrested && en.systemId) {
      const sys = lab.embryoSystems.find((s) => s.id === en.systemId && s.active);
      if (!sys) throw new Error(`${e.id}: grading system ${en.systemId} is not active.`);
      if (!sys.days.includes(day)) throw new Error(`${e.id}: ${sys.name} is not used on Day ${day}.`);
      for (const p of sys.parts) if (!p.options.some((o) => o.value === en.parts?.[p.key])) throw new Error(`${e.id}: choose “${p.label}”.`);
      grade = gradeText(sys, en.parts!);
    }
    updates.push({ e, arrested, obs: { day, date: opuDate ? addDays(opuDate, day) : todayIST(), stage: en.stage, cellCount: en.cellCount, fragmentationPct: en.fragmentationPct, grade, gradingSystemId: grade ? en.systemId : undefined, gradeParts: grade ? en.parts : undefined, observations: en.note?.trim() || (arrested ? 'Development arrested' : 'Recorded on the workbench'), embryologistId: me() } });
  }
  await db.transaction('rw', db.embryos, async () => {
    for (const u of updates) await db.embryos.update(u.e.id, { observations: [...u.e.observations, u.obs], status: u.arrested ? 'Arrested' : u.e.status });
  });
  await writeAudit('Embryo', cycleId, 'Culture day recorded', `Day ${day}: ${updates.length} embryo(s); grades entered by the embryologist`);
  emitAction('lab.embryo', cycleId);
  await tryAdvance(cycleId, 'development', `Day ${day} recorded`);
  return updates.length;
}

/** Selection plan agreed between clinician and embryologist. */
export async function planEmbryos(cycleId: string, plan: Record<string, NonNullable<Embryo['plan']>>): Promise<void> {
  need('lab.embryo', 'procedure.document');
  const c = await activeCycle(cycleId);
  const list = await db.embryos.where('cycleId').equals(cycleId).toArray();
  for (const [id, p] of Object.entries(plan)) {
    const e = list.find((x) => x.id === id);
    if (!e) throw new Error(`${id} is not an embryo of ${cycleId}.`);
    if (e.status !== 'In Culture') throw new Error(`${id} is ${e.status} — only embryos in culture can be planned.`);
    if (p === 'Transfer' && c.freezeAll) throw new Error('This cycle is freeze-all — no fresh transfer is planned.');
  }
  const max = getConfig().rules.find((r) => r.id === 'R-MAX-TRANSFER')?.param ?? 3;
  const transfer = Object.values(plan).filter((p) => p === 'Transfer').length;
  if (transfer > max) throw new Error(`At most ${max} embryo(s) may be transferred under the centre’s policy.`);
  await db.transaction('rw', db.embryos, async () => { for (const [id, p] of Object.entries(plan)) await db.embryos.update(id, { plan: p }); });
  await writeAudit('Embryo', cycleId, 'Selection plan', Object.entries(plan).map(([id, p]) => `${id}: ${p}`).join(', '));
  emitAction('lab.planned', cycleId);
  await tryAdvance(cycleId, 'selection', 'Selection plan recorded');
}

/** Request a discard (needs a second person to authorise). */
export async function requestDiscard(embryoIds: string[], reason: string): Promise<void> {
  need('lab.embryo');
  if (reason.trim().length < 5) throw new Error('Give the reason for discarding (at least 5 characters).');
  for (const id of embryoIds) {
    const e = await db.embryos.get(id);
    if (!e) throw new Error(`${id} not found.`);
    if (!['In Culture', 'Arrested', 'Thawed'].includes(e.status)) throw new Error(`${id} is ${e.status} and cannot be discarded.`);
    if (e.pendingDisposition) throw new Error(`${id} already has a request awaiting authorisation.`);
    await db.embryos.update(id, { pendingDisposition: { type: 'Discarded', requestedById: me(), at: nowISO(), reason: reason.trim() } });
  }
  await writeAudit('Embryo', embryoIds.join(','), 'Discard requested', `${embryoIds.length} embryo(s): ${reason.trim()} — awaiting authorisation`);
}

/** First free storage positions (tank, canister, goblet, position) for this material. */
export async function suggestLocations(material: CryoMaterial, count = 1): Promise<CryostorageLocation[]> {
  const tanks = (await db.cryoTanks.toArray()).filter((t) => t.status === 'In service').sort((a, b) => (material === 'Embryo' ? a.id.localeCompare(b.id) : b.id.localeCompare(a.id)));
  const used = new Set((await db.cryoItems.toArray()).filter((x) => x.status === 'Stored').map((x) => `${x.location.tankId}/${x.location.canister}/${x.location.goblet}/${x.location.position}`));
  const out: CryostorageLocation[] = [];
  for (const t of tanks) for (let c = 1; c <= t.canisters; c++) for (let g = 1; g <= t.gobletsPerCanister; g++) for (let p = 1; p <= t.positionsPerGoblet; p++) {
    if (!used.has(`${t.id}/${c}/${g}/${p}`)) out.push({ tankId: t.id, canister: c, goblet: g, position: p });
    if (out.length >= count) return out;
  }
  return out;
}

/** Freeze embryos at the suggested (or chosen) free position — wraps the witnessed vitrification record. */
export async function freezeSelected(cycleId: string, embryoIds: string[], i: { witnessId: string; location?: CryostorageLocation; device?: CryoItem['device'] }): Promise<string> {
  const loc = i.location ?? (await suggestLocations('Embryo', 1))[0];
  if (!loc) throw new Error('No free storage position in an in-service tank.');
  const id = await freezeEmbryos({ embryoIds, location: loc, device: i.device ?? 'Cryotop', witnessId: i.witnessId });
  const c = await db.cycles.get(cycleId);
  if (c) await recordWitness('Embryo freezing', { cycleId, coupleId: c.coupleId, witnessId: i.witnessId, reference: id });
  for (const e of embryoIds) await db.embryos.update(e, { plan: undefined });
  await tryAdvance(cycleId, 'transfer', 'Embryos frozen');
  emitAction('lab.frozen', id);
  return id;
}

/* ------------------------------------------------------------ cycle steps */
export async function scheduleProcedure(i: { cycleId: string; type: ProcedureType; date: string; time: string; doctorId: string }): Promise<string> {
  need('procedure.document', 'appointment.manage');
  const c = await activeCycle(i.cycleId);
  const ok: Record<ProcedureType, TreatmentCycle['type'][]> = { OPU: ['IVF', 'ICSI'], IUI: ['IUI'], 'Embryo Transfer': ['IVF', 'ICSI'], 'Frozen Embryo Transfer': ['FET'] };
  if (!ok[i.type].includes(c.type)) throw new Error(`${i.type} is not part of a ${c.type} cycle.`);
  if (i.date < todayIST()) throw new Error('A procedure cannot be scheduled in the past.');
  if (!/^\d{2}:\d{2}$/.test(i.time)) throw new Error('Enter the time as HH:MM.');
  const existing = (await db.procedures.where('cycleId').equals(i.cycleId).toArray()).find((p) => p.type === i.type && p.status !== 'Cancelled');
  if (existing) throw new Error(`${i.type} is already ${existing.status.toLowerCase()} for this cycle (${existing.id}).`);
  if (i.type === 'Embryo Transfer' && c.freezeAll) throw new Error('This cycle is freeze-all — a fresh transfer cannot be scheduled.');
  const doc = USERS.find((u) => u.id === i.doctorId);
  if (!doc || doc.roleId !== 'specialist') throw new Error('Choose the fertility specialist performing the procedure.');
  const id = await nextId('PRC');
  await db.procedures.add({ id, type: i.type, cycleId: c.id, coupleId: c.coupleId, patientId: c.femaleId, date: i.date, time: i.time, doctorId: i.doctorId, status: 'Scheduled', findings: '', complications: '', notes: '', consentIds: [], consentVerified: false });
  await writeAudit('Procedure', id, 'Scheduled', `${i.type} on ${i.date} ${i.time}`, { newStatus: 'Scheduled' });
  return id;
}

/** Trigger: the clinician’s decision, as administered. Completes monitoring + trigger stages and books the OPU / IUI. */
export async function recordTrigger(cycleId: string, i: { drug: string; dose: string; at: string; decidedById: string; doctorId?: string }): Promise<{ procedureId: string | null; suggested: string }> {
  need('cycle.advance', 'medication.administer');
  const c = await activeCycle(cycleId);
  if (c.type === 'FET') throw new Error('A FET cycle has no trigger step.');
  if (c.trigger) throw new Error(`Trigger already recorded at ${c.trigger.at.slice(0, 16).replace('T', ' ')}.`);
  if (!i.drug.trim() || !i.dose.trim()) throw new Error('Enter the drug and the dose exactly as prescribed.');
  const decider = USERS.find((u) => u.id === i.decidedById);
  if (!decider || decider.roleId !== 'specialist') throw new Error('The trigger decision must be documented by a fertility specialist.');
  const at = new Date(i.at);
  if (Number.isNaN(at.getTime())) throw new Error('Enter the date and time the trigger was given.');
  if (at.getTime() > Date.now() + 36e5) throw new Error('The trigger time cannot be in the future — record it once given.');
  if (at.getTime() < Date.now() - 3 * 864e5) throw new Error('The trigger time is more than 3 days ago — check the date.');
  const scans = await db.monitoring.where('cycleId').equals(cycleId).toArray();
  if (!scans.length) throw new Error('No monitoring scan is recorded — the trigger decision needs at least one scan.');
  if (scans.some((s) => s.reviewStatus === 'Pending Review')) throw new Error('A scan is waiting for specialist review — review it before recording the trigger.');
  await db.cycles.update(cycleId, { trigger: { drug: i.drug.trim(), dose: i.dose.trim(), at: at.toISOString(), byUserId: me(), decidedById: i.decidedById }, updatedAt: nowISO() });
  emitAction('cycle.trigger', cycleId);
  await writeAudit('Cycle', cycleId, 'Trigger recorded', `${i.drug} ${i.dose} at ${i.at} (decided by ${decider.name})`);
  await tryAdvance(cycleId, 'monitoring', 'Monitoring complete — trigger decided');
  await tryAdvance(cycleId, 'trigger', `${i.drug} ${i.dose}`);
  const lab = getConfig().lab;
  const when = new Date(at.getTime() + (c.type === 'IUI' ? lab.triggerToIuiHours : lab.triggerToOpuHours) * 36e5);
  const ist = new Date(when.getTime() + 5.5 * 36e5).toISOString();
  const date = ist.slice(0, 10) < todayIST() ? todayIST() : ist.slice(0, 10);
  const time = ist.slice(11, 13) + ':' + (Number(ist.slice(14, 16)) < 30 ? '00' : '30');
  let procedureId: string | null = null;
  try { procedureId = await scheduleProcedure({ cycleId, type: c.type === 'IUI' ? 'IUI' : 'OPU', date, time, doctorId: i.doctorId ?? c.consultantId }); } catch { /* already scheduled */ }
  return { procedureId, suggested: `${date} ${time}` };
}

export async function freezeAll(cycleId: string, reason: string): Promise<void> {
  need('cycle.advance');
  const c = await activeCycle(cycleId);
  if (c.type !== 'IVF' && c.type !== 'ICSI') throw new Error('Freeze-all applies to IVF / ICSI cycles.');
  if (c.freezeAll) throw new Error('This cycle is already freeze-all.');
  if (reason.trim().length < 5) throw new Error('Document the clinical reason (at least 5 characters).');
  const procs = await db.procedures.where('cycleId').equals(cycleId).toArray();
  if (procs.some((p) => p.type === 'Embryo Transfer' && p.status === 'Completed')) throw new Error('A fresh transfer is already done — freeze-all no longer applies.');
  for (const p of procs.filter((x) => x.type === 'Embryo Transfer' && x.status === 'Scheduled')) await db.procedures.update(p.id, { status: 'Cancelled', notes: `Cancelled — freeze-all: ${reason.trim()}` });
  for (const e of (await db.embryos.where('cycleId').equals(cycleId).toArray()).filter((x) => x.plan === 'Transfer')) await db.embryos.update(e.id, { plan: 'Freeze' });
  await db.cycles.update(cycleId, { freezeAll: { reason: reason.trim(), at: nowISO(), byUserId: me() }, updatedAt: nowISO() });
  await writeAudit('Cycle', cycleId, 'Converted to freeze-all', reason.trim());
}

/** Embryo transfer (fresh or frozen) in one step: witnessed, documented, embryos dispositioned. */
export async function performTransfer(cycleId: string, i: { embryoIds: string[]; catheter: string; ease: 'Easy' | 'Moderate' | 'Difficult'; witnessId: string; notes: string }): Promise<string> {
  need('procedure.document');
  const c = await activeCycle(cycleId);
  if (c.freezeAll) throw new Error('This cycle is freeze-all — record a frozen transfer in a FET cycle later.');
  if (!i.embryoIds.length) throw new Error('Choose the embryo(s) transferred.');
  const max = getConfig().rules.find((r) => r.id === 'R-MAX-TRANSFER')?.param ?? 3;
  if (i.embryoIds.length > max) throw new Error(`At most ${max} embryo(s) may be transferred under the centre’s policy.`);
  const embryos = (await db.embryos.bulkGet(i.embryoIds)).filter(Boolean) as Embryo[];
  if (embryos.length !== i.embryoIds.length) throw new Error('One or more embryos were not found.');
  for (const e of embryos) {
    if (e.coupleId !== c.coupleId) throw new Error(`${e.id} belongs to couple ${e.coupleId} — wrong-embryo transfer blocked.`);
    const ok = c.type === 'FET' ? e.status === 'Thawed' : e.cycleId === cycleId && e.status === 'In Culture';
    if (!ok) throw new Error(`${e.id} is ${e.status}${c.type === 'FET' ? ' — only thawed embryos can be transferred in a FET cycle' : ' — only embryos in culture from this cycle can be transferred'}.`);
  }
  const type: ProcedureType = c.type === 'FET' ? 'Frozen Embryo Transfer' : 'Embryo Transfer';
  let p: Procedure | undefined = (await db.procedures.where('cycleId').equals(cycleId).toArray()).find((x) => x.type === type && x.status === 'Scheduled');
  if (!p) { const id = await scheduleProcedure({ cycleId, type, date: todayIST(), time: '11:00', doctorId: USERS.find((u) => u.id === me() && u.roleId === 'specialist') ? me() : c.consultantId }); p = (await db.procedures.get(id))!; }
  if (p.date > todayIST()) throw new Error(`The transfer is scheduled for ${p.date} — record it on the day.`);
  if (i.notes.trim().length < 5) throw new Error('Add a short procedure note (at least 5 characters).');
  await recordWitness('Embryo transfer', { cycleId, coupleId: c.coupleId, witnessId: i.witnessId, reference: i.embryoIds.join(',') });
  const findings = `${i.embryoIds.length} embryo(s) transferred (${i.embryoIds.join(', ')}) under ultrasound guidance; catheter ${i.catheter}; ${i.ease.toLowerCase()} transfer.`;
  await completeProcedure(p.id, { findings, notes: i.notes.trim().length >= 15 ? i.notes.trim() : `${i.notes.trim()} — embryo identity witnessed at loading.` });
  await db.procedures.update(p.id, { transfer: { embryoIds: i.embryoIds, catheter: i.catheter, ease: i.ease, witnessId: i.witnessId }, embryoIds: i.embryoIds });
  for (const e of embryos) await db.embryos.update(e.id, { status: 'Transferred', plan: undefined, dispositions: [...e.dispositions, { id: `DSP-${e.id}-T`, type: 'Transferred', at: nowISO(), byUserId: me(), authorisedById: i.witnessId, reason: 'Embryo transfer', reference: p.id }] });
  await tryAdvance(cycleId, 'selection', 'Embryos selected for transfer');
  await tryAdvance(cycleId, 'thaw', 'Thawed embryo transferred');
  await tryAdvance(cycleId, 'transfer', `${i.embryoIds.length} embryo(s) transferred`);
  emitAction('procedure.completed', p.id);
  return p.id;
}

/** FET thaw from the cycle: label scan + witness + consent checks (thawItem), then the witness log and the stage. */
export async function thawForCycle(cycleId: string, itemId: string, i: { witnessId: string; scannedBarcode: string }): Promise<void> {
  const c = await activeCycle(cycleId);
  if (c.type !== 'FET') throw new Error('Embryos are thawed for a frozen embryo transfer (FET) cycle.');
  await thawItem(itemId, { forCoupleId: c.coupleId, witnessId: i.witnessId, scannedBarcode: i.scannedBarcode });
  await recordWitness('Thaw', { cycleId, coupleId: c.coupleId, witnessId: i.witnessId, reference: itemId });
  emitAction('cycle.thawed', itemId);
  await tryAdvance(cycleId, 'thaw', `${itemId} thawed`);
}

/* ------------------------------------------------------------ IUI */
/** Andrology for IUI in one step: receive the sample (witnessed label), analyse and prepare it. */
export async function prepareIuiSample(cycleId: string, i: { abstinenceDays: number; witnessId: string; volumeMl: number; concentration: number; motilityPct: number; normalFormsPct: number; method: string; postPrepConcentration: number; postPrepMotilityPct: number }): Promise<string> {
  need('andrology.record');
  const c = await activeCycle(cycleId);
  if (c.type !== 'IUI') throw new Error('This preparation is for an IUI cycle.');
  if (!c.trigger) throw new Error('Record the trigger first — the sample is prepared on the insemination day.');
  if ((await db.semenSamples.where('cycleId').equals(cycleId).toArray()).some((s) => s.status === 'Prepared')) throw new Error('A prepared sample already exists for this IUI. Use it, or record why a second sample is needed.');
  if (!i.method.trim()) throw new Error('Choose the preparation method.');
  if (!(i.postPrepConcentration > 0) || i.postPrepMotilityPct < 0 || i.postPrepMotilityPct > 100) throw new Error('Enter the post-preparation concentration (> 0) and motility (0–100%).');
  const id = await registerSemenSample({ coupleId: c.coupleId, patientId: c.maleId, cycleId, purpose: 'IUI', abstinenceDays: i.abstinenceDays, witnessId: i.witnessId });
  await recordSemenAnalysis(id, { volumeMl: i.volumeMl, concentrationMillionPerMl: i.concentration, progressiveMotilityPct: i.motilityPct, normalFormsPct: i.normalFormsPct });
  await db.semenSamples.update(id, { preparationMethod: i.method.trim(), postPrepConcentration: i.postPrepConcentration, postPrepMotilityPct: i.postPrepMotilityPct, status: 'Prepared' });
  await writeAudit('SemenSample', id, 'Prepared', `${i.method}: ${i.postPrepConcentration} M/mL, ${i.postPrepMotilityPct}% motile (for IUI)`, { prevStatus: 'Analysed', newStatus: 'Prepared' });
  emitAction('iui.sample', id);
  return id;
}

/** Sperm preparation for an analysed IVF / ICSI / IUI sample (andrology worklist). */
export async function prepareSample(sampleId: string, i: { method: string; postPrepConcentration: number; postPrepMotilityPct: number }): Promise<void> {
  need('andrology.record');
  const s = await db.semenSamples.get(sampleId);
  if (!s) throw new Error('Sample not found.');
  if (s.status !== 'Analysed') throw new Error(`Sample is ${s.status} — record the analysis first; a sample is prepared once.`);
  if (s.purpose === 'Diagnostic analysis') throw new Error('A diagnostic sample is not prepared for treatment.');
  if (!i.method.trim()) throw new Error('Choose the preparation method.');
  if (!(i.postPrepConcentration > 0) || i.postPrepMotilityPct < 0 || i.postPrepMotilityPct > 100) throw new Error('Enter the post-preparation concentration (> 0) and motility (0–100%).');
  await db.semenSamples.update(sampleId, { preparationMethod: i.method.trim(), postPrepConcentration: i.postPrepConcentration, postPrepMotilityPct: i.postPrepMotilityPct, status: 'Prepared' });
  await writeAudit('SemenSample', sampleId, 'Prepared', `${i.method}: ${i.postPrepConcentration} M/mL, ${i.postPrepMotilityPct}% motile`, { prevStatus: 'Analysed', newStatus: 'Prepared' });
}

export async function performIui(cycleId: string, i: { sampleId: string; volumeMl: number; catheter: string; ease: 'Easy' | 'Moderate' | 'Difficult'; witnessId: string; notes: string }): Promise<string> {
  need('procedure.document');
  const c = await activeCycle(cycleId);
  if (c.type !== 'IUI') throw new Error('Insemination is recorded in an IUI cycle.');
  const s = await db.semenSamples.get(i.sampleId);
  if (!s || s.coupleId !== c.coupleId) throw new Error('This sample does not belong to the couple — sample mismatch blocked.');
  if (s.status !== 'Prepared') throw new Error(`Sample ${s.id} is ${s.status} — only a prepared sample can be inseminated.`);
  const age = (Date.now() - Date.parse(s.collectedAt)) / 36e5;
  if (age > 6) throw new Error(`The sample was collected ${Math.round(age)} h ago — prepare a fresh sample.`);
  if (!(i.volumeMl > 0 && i.volumeMl <= 1)) throw new Error('Inseminated volume is usually 0.3–1.0 mL — enter a value between 0.1 and 1.0.');
  let p = (await db.procedures.where('cycleId').equals(cycleId).toArray()).find((x) => x.type === 'IUI' && x.status === 'Scheduled');
  if (!p) { const id = await scheduleProcedure({ cycleId, type: 'IUI', date: todayIST(), time: '10:00', doctorId: c.consultantId }); p = (await db.procedures.get(id))!; }
  if (p.date > todayIST()) throw new Error(`The IUI is scheduled for ${p.date} — record it on the day.`);
  await recordWitness('IUI sample match', { cycleId, coupleId: c.coupleId, witnessId: i.witnessId, reference: s.id });
  await completeProcedure(p.id, { findings: `IUI performed with prepared sample ${s.id} (${s.postPrepConcentration} M/mL, ${s.postPrepMotilityPct}% motile); ${i.volumeMl} mL via ${i.catheter}; ${i.ease.toLowerCase()} insertion.`, notes: i.notes.trim().length >= 15 ? i.notes.trim() : `${i.notes.trim() || 'Uneventful'} — sample identity witnessed.` });
  await db.procedures.update(p.id, { iui: { sampleId: s.id, volumeMl: i.volumeMl, catheter: i.catheter, ease: i.ease, witnessId: i.witnessId } });
  await db.semenSamples.update(s.id, { status: 'Used' });
  await tryAdvance(cycleId, 'iui', 'Insemination performed');
  emitAction('procedure.completed', p.id);
  return p.id;
}

/* ------------------------------------------------------------ outcomes */
export async function recordPregnancyMilestone(cycleId: string, m: { kind: 'clinical'; date: string; sacs: number; heartbeats: number } | { kind: 'ongoing'; date: string; confirmed: boolean } | { kind: 'livebirth'; date: string; babies: number } | { kind: 'loss'; date: string; loss: 'Biochemical' | 'Miscarriage' | 'Ectopic' | 'Other'; note?: string }): Promise<void> {
  need('cycle.advance');
  const c = await db.cycles.get(cycleId);
  if (!c) throw new Error('Cycle not found.');
  const o = c.outcome ?? {};
  if (m.date > todayIST()) throw new Error('The date cannot be in the future.');
  if (!o.betaHcgResult || o.betaHcgResult === 'Pending') throw new Error('Record the beta-hCG result first.');
  if (o.betaHcgResult !== 'Positive') throw new Error('The beta-hCG is negative — no pregnancy milestones follow.');
  if (o.pregnancyLoss) throw new Error(`A pregnancy loss is already recorded (${o.pregnancyLoss.kind}).`);
  if (m.date < (o.betaHcgDate ?? '')) throw new Error('This date is before the beta-hCG date.');
  let next = { ...o };
  if (m.kind === 'clinical') {
    if (!(m.sacs >= 1) || m.heartbeats < 0 || m.heartbeats > m.sacs) throw new Error('Enter at least one gestational sac, and no more heartbeats than sacs.');
    next = { ...next, clinicalPregnancy: m.heartbeats > 0 || m.sacs > 0 ? 'Confirmed' : 'Not confirmed', clinicalPregnancyDate: m.date, gestationalSacs: m.sacs, fetalHeartbeats: m.heartbeats, ongoingPregnancy: 'Pending' };
  } else if (m.kind === 'ongoing') {
    if (o.clinicalPregnancy !== 'Confirmed') throw new Error('Confirm the clinical pregnancy (ultrasound) before the ongoing pregnancy.');
    if (m.date < (o.clinicalPregnancyDate ?? '')) throw new Error('This date is before the clinical-pregnancy scan.');
    next = { ...next, ongoingPregnancy: m.confirmed ? 'Confirmed' : 'Not confirmed', ongoingDate: m.date, liveBirth: m.confirmed ? undefined : 'Not applicable' };
  } else if (m.kind === 'livebirth') {
    if (o.ongoingPregnancy !== 'Confirmed') throw new Error('Record the ongoing pregnancy before the birth.');
    if (!(m.babies >= 1 && m.babies <= 4)) throw new Error('Number of babies must be 1–4.');
    next = { ...next, liveBirth: 'Recorded', liveBirthDate: m.date, babies: m.babies };
  } else {
    next = { ...next, pregnancyLoss: { date: m.date, kind: m.loss, note: m.note }, clinicalPregnancy: o.clinicalPregnancy === 'Confirmed' ? 'Confirmed' : 'Not confirmed', ongoingPregnancy: 'Not confirmed', liveBirth: 'Not applicable' };
  }
  await db.cycles.update(cycleId, { outcome: next, updatedAt: nowISO() });
  await writeAudit('Cycle', cycleId, 'Outcome recorded', m.kind === 'clinical' ? `Clinical pregnancy scan: ${m.sacs} sac(s), ${m.heartbeats} heartbeat(s)` : m.kind === 'ongoing' ? `Ongoing pregnancy ${m.confirmed ? 'confirmed' : 'not confirmed'}` : m.kind === 'livebirth' ? `Live birth recorded (${m.babies})` : `Pregnancy loss: ${m.loss}`);
  emitAction('outcome.recorded', cycleId);
}

/* ------------------------------------------------------------ medication timeline */
const FREQ_TIMES: Record<string, string[]> = { 'Once daily': ['20:00'], 'Twice daily': ['08:00', '20:00'], 'Single dose': ['21:00'] };
export async function prescribe(cycleId: string, i: { drug: string; category: string; dose: string; route: string; frequency: keyof typeof FREQ_TIMES; startDate: string; days: number; emrRef?: string }): Promise<string> {
  need('medication.prescribe');
  const c = await activeCycle(cycleId);
  if (!i.drug.trim() || !i.dose.trim()) throw new Error('Drug and dose are entered by the prescribing clinician — both are required.');
  if (!FREQ_TIMES[i.frequency]) throw new Error('Choose how often it is given.');
  if (!(i.days >= 1 && i.days <= 30)) throw new Error('Duration must be 1–30 days.');
  if (i.startDate < addDays(todayIST(), -2)) throw new Error('Start date cannot be more than 2 days in the past.');
  const meds = await db.medications.where('cycleId').equals(cycleId).toArray();
  const end = addDays(i.startDate, (i.frequency === 'Single dose' ? 1 : i.days) - 1);
  const dup = meds.find((m) => m.drug.toLowerCase() === i.drug.trim().toLowerCase() && m.status !== 'Discontinued' && !(m.endDate < i.startDate || m.startDate > end));
  if (dup) throw new Error(`${dup.drug} is already prescribed for these dates (${dup.id}) — duplicate order blocked.`);
  const id = await nextId('MED', 5);
  const administrations: MedicationOrder['administrations'] = [];
  for (let d = 0; d <= diffDays(end, i.startDate); d++) for (const t of FREQ_TIMES[i.frequency]) administrations.push({ id: `${id}-${d + 1}${t.replace(':', '')}`, date: addDays(i.startDate, d), time: t, status: 'Pending', byUserId: null });
  await db.medications.add({ id, cycleId, coupleId: c.coupleId, patientId: c.femaleId, drug: i.drug.trim(), category: i.category, dose: i.dose.trim(), route: i.route, frequency: i.frequency, startDate: i.startDate, endDate: end, prescriberId: me(), status: i.startDate <= todayIST() ? 'Active' : 'Upcoming', remarks: i.emrRef ? `From EMR prescription ${i.emrRef}` : '', emrRef: i.emrRef, administrations });
  await writeAudit('Medication', id, 'Prescribed', `${i.drug} ${i.dose} ${i.route}, ${i.frequency} from ${i.startDate} to ${end}`);
  await tryAdvance(cycleId, 'protocol', 'Medication plan prescribed');
  emitAction('medication.prescribed', id);
  return id;
}

/* ------------------------------------------------------------ tanks */
export async function recordLn2(tankId: string, i: { levelPct: number; litresAdded: number; note?: string }): Promise<{ alarm?: string }> {
  need('cryo.store');
  const t = await db.cryoTanks.get(tankId);
  if (!t) throw new Error('Tank not found.');
  if (!(i.levelPct >= 0 && i.levelPct <= 100)) throw new Error('Level must be 0–100%.');
  if (!(i.litresAdded >= 0 && i.litresAdded <= (t.capacityLitres ?? 60))) throw new Error(`Litres added must be 0–${t.capacityLitres ?? 60}.`);
  if (i.litresAdded > 0 && t.ln2LevelPct != null && i.levelPct <= t.ln2LevelPct) throw new Error(`After adding LN2 the level should be higher than before (${t.ln2LevelPct}%). Check the reading.`);
  const id = await nextId('LN2', 5);
  await db.ln2Log.add({ id, tankId, at: nowISO(), levelPct: i.levelPct, litresAdded: i.litresAdded, byUserId: me(), note: i.note });
  const threshold = t.refillThresholdPct ?? getConfig().lab.ln2DefaultThresholdPct;
  const open = (await db.tankAlarms.where('tankId').equals(tankId).toArray()).filter((a) => a.status !== 'Resolved');
  let alarm: string | undefined;
  if (i.levelPct < threshold && !open.some((a) => a.type === 'Low LN2')) alarm = await raiseAlarm(tankId, 'Low LN2', `Level ${i.levelPct}% is below the ${threshold}% threshold.`, true);
  if (i.levelPct >= threshold) for (const a of open.filter((x) => x.type === 'Low LN2')) await db.tankAlarms.update(a.id, { status: 'Resolved', resolvedById: me(), resolvedAt: nowISO(), action: `Refilled to ${i.levelPct}% (${i.litresAdded} L)` });
  const stillOpen = (await db.tankAlarms.where('tankId').equals(tankId).toArray()).some((a) => a.status !== 'Resolved');
  await db.cryoTanks.update(tankId, { ln2LevelPct: i.levelPct, lastLN2FillDate: i.litresAdded > 0 ? todayIST() : t.lastLN2FillDate, status: t.status === 'Maintenance' ? 'Maintenance' : stillOpen ? 'Alert' : 'In service', alertNote: stillOpen ? t.alertNote : undefined });
  emitAction('tank.updated', tankId);
  await writeAudit('CryoTank', tankId, i.litresAdded > 0 ? 'LN2 refilled' : 'LN2 level checked', `${i.levelPct}%${i.litresAdded ? `, ${i.litresAdded} L added` : ''}`);
  return { alarm };
}

export async function raiseAlarm(tankId: string, type: TankAlarm['type'], detail: string, internal = false): Promise<string> {
  if (!internal) need('cryo.store');
  const t = await db.cryoTanks.get(tankId);
  if (!t) throw new Error('Tank not found.');
  const id = await nextId('ALM', 4);
  await db.tankAlarms.add({ id, tankId, raisedAt: nowISO(), type, severity: type === 'Low LN2' || type === 'Temperature rise' ? 'Critical' : 'Warning', detail, status: 'Open' });
  await db.cryoTanks.update(tankId, { status: t.status === 'Maintenance' ? 'Maintenance' : 'Alert', alertNote: `${type}: ${detail}` });
  await writeAudit('CryoTank', tankId, 'Alarm raised', `${type} — ${detail}`);
  return id;
}
export async function acknowledgeAlarm(id: string): Promise<void> {
  need('cryo.store');
  const a = await db.tankAlarms.get(id);
  if (!a) throw new Error('Alarm not found.');
  if (a.status !== 'Open') throw new Error(`Alarm is already ${a.status.toLowerCase()}.`);
  await db.tankAlarms.update(id, { status: 'Acknowledged', acknowledgedById: me(), acknowledgedAt: nowISO() });
  await writeAudit('CryoTank', a.tankId, 'Alarm acknowledged', `${a.type} (${id})`);
}
export async function resolveAlarm(id: string, action: string): Promise<void> {
  need('cryo.store');
  const a = await db.tankAlarms.get(id);
  if (!a) throw new Error('Alarm not found.');
  if (a.status === 'Resolved') throw new Error('Alarm is already resolved.');
  if (a.status === 'Open') throw new Error('Acknowledge the alarm first, so it is clear someone is attending to it.');
  if (action.trim().length < 5) throw new Error('Describe the action taken (at least 5 characters).');
  if (a.type === 'Low LN2') {
    const t = await db.cryoTanks.get(a.tankId);
    if ((t?.ln2LevelPct ?? 0) < (t?.refillThresholdPct ?? getConfig().lab.ln2DefaultThresholdPct)) throw new Error(`The level is still ${t?.ln2LevelPct}% — log the refill first; the alarm then clears itself.`);
  }
  await db.tankAlarms.update(id, { status: 'Resolved', resolvedById: me(), resolvedAt: nowISO(), action: action.trim() });
  const open = (await db.tankAlarms.where('tankId').equals(a.tankId).toArray()).some((x) => x.status !== 'Resolved');
  const t = await db.cryoTanks.get(a.tankId);
  if (!open && t?.status === 'Alert') await db.cryoTanks.update(a.tankId, { status: 'In service', alertNote: undefined });
  await writeAudit('CryoTank', a.tankId, 'Alarm resolved', `${a.type}: ${action.trim()}`);
}
export function maintenanceStatus(m: { status: string; due: string }) {
  return m.status === 'Done' ? 'Done' : m.due < todayIST() ? 'Overdue' : 'Scheduled';
}
export async function completeMaintenance(id: string, findings: string): Promise<void> {
  need('cryo.store');
  const m = await db.tankMaintenance.get(id);
  if (!m) throw new Error('Maintenance task not found.');
  if (m.status === 'Done') throw new Error('Already completed.');
  if (findings.trim().length < 5) throw new Error('Record what was checked and found (at least 5 characters).');
  await db.tankMaintenance.update(id, { status: 'Done', doneOn: todayIST(), byUserId: me(), findings: findings.trim() });
  const next = { 'Vacuum / insulation check': 180, 'Sensor calibration': 365, 'Physical inventory audit': 90, 'Neck & lid inspection': 30, Cleaning: 90 }[m.kind];
  await db.tankMaintenance.add({ id: await nextId('MNT', 4), tankId: m.tankId, kind: m.kind, due: addDays(todayIST(), next), status: 'Scheduled' });
  await writeAudit('CryoTank', m.tankId, 'Maintenance done', `${m.kind}: ${findings.trim()} · next due in ${next} days`);
}
export async function setTankService(tankId: string, inService: boolean, reason: string): Promise<void> {
  need('cryo.store');
  const t = await db.cryoTanks.get(tankId);
  if (!t) throw new Error('Tank not found.');
  if (reason.trim().length < 5) throw new Error('Give the reason.');
  if (!inService) {
    const stored = (await db.cryoItems.toArray()).filter((x) => x.status === 'Stored' && x.location.tankId === tankId).length;
    if (stored) throw new Error(`${stored} item(s) are stored in ${t.name}. Move them to another tank before taking it out of service.`);
  }
  const open = (await db.tankAlarms.where('tankId').equals(tankId).toArray()).some((a) => a.status !== 'Resolved');
  await db.cryoTanks.update(tankId, { status: inService ? (open ? 'Alert' : 'In service') : 'Maintenance' });
  await writeAudit('CryoTank', tankId, inService ? 'Returned to service' : 'Taken out of service', reason.trim());
}
export async function moveItem(itemId: string, to: CryostorageLocation, i: { witnessId: string; reason: string }): Promise<void> {
  need('cryo.move');
  const it = await db.cryoItems.get(itemId);
  if (!it) throw new Error('Storage item not found.');
  if (it.status !== 'Stored') throw new Error(`Item is ${it.status}.`);
  if (i.reason.trim().length < 5) throw new Error('Give the reason for the move.');
  const busy = await locationFree(to, itemId);
  if (busy) throw new Error(busy);
  await recordWitness('Disposition', { cycleId: it.cycleId, coupleId: it.coupleId, witnessId: i.witnessId, reference: itemId, note: 'Storage move' });
  await db.cryoItems.update(itemId, { location: to });
  await db.cryoMovements.add({ id: `MOV-${itemId}-M${Date.now() % 100000}`, itemId, action: 'Move', at: nowISO(), from: it.location, to, byUserId: me(), witnessId: i.witnessId, reason: i.reason.trim() });
  await writeAudit('CryoItem', itemId, 'Moved', `${it.location.tankId}/C${it.location.canister}/G${it.location.goblet}/P${it.location.position} → ${to.tankId}/C${to.canister}/G${to.goblet}/P${to.position}`);
}

/* ------------------------------------------------------------ storage renewal & billing */
export async function renewalsDue(withinDays = getConfig().lab.renewalReminderDays) {
  const items = (await db.cryoItems.toArray()).filter((x) => x.status === 'Stored' && x.storageValidTill <= addDays(todayIST(), withinDays));
  return items.sort((a, b) => a.storageValidTill.localeCompare(b.storageValidTill));
}
/** Renew storage for a year (needs the signed renewal consent) and raise the renewal invoice — one action. */
export async function renewAndBill(itemId: string): Promise<{ invoiceId: string; validTill: string }> {
  need('cryo.store', 'billing.invoice');
  const it = await db.cryoItems.get(itemId);
  if (!it) throw new Error('Storage item not found.');
  const period = it.storageValidTill > todayIST() ? it.storageValidTill : todayIST();
  const already = (await db.invoices.where('coupleId').equals(it.coupleId).toArray()).find((i) => i.source === 'Cryostorage' && i.sourceId === `${itemId}:${period}` && i.status !== 'Cancelled');
  if (already) throw new Error(`Renewal for this period is already billed (${already.id}).`);
  const { createInvoiceInternal } = await import('./billing/service');
  if (!can(getActor().roleId, 'cryo.store')) throw new Error('Storage renewal is recorded by the laboratory.');
  await renewStorage(itemId);
  const invoiceId = await createInvoiceInternal({ coupleId: it.coupleId, cycleId: it.cycleId, source: 'Cryostorage', sourceId: `${itemId}:${period}`, items: [{ serviceCode: getConfig().lab.renewalServiceCode, qty: 1, description: `Annual storage renewal — ${itemId} (${it.materialType}, ${it.materialIds.length} unit${it.materialIds.length > 1 ? 's' : ''})` }] });
  const validTill = (await db.cryoItems.get(itemId))!.storageValidTill;
  await writeAudit('CryoItem', itemId, 'Renewal billed', `${invoiceId} for storage until ${validTill}`);
  emitAction('storage.renewed', itemId);
  return { invoiceId, validTill };
}
