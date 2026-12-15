/* ==========================================================================
   Operational workflows with real validations — appointments, clinical
   records, cycles, procedures, laboratory, cryostorage and billing.
   Rules distinguish HARD STOPS (block), WARNINGS (allowed, recorded) and
   INFORMATION. Severity comes from the configurable rules master.
   No function here makes a clinical decision: they record what staff decide.
   ========================================================================== */
import { db } from '../data/db';
import { can, type Action } from '../config/permissions';
import { STAGE_TEMPLATES, blankStages } from '../config/workflow';
import { getActor, nextId, writeAudit } from './repository';
import { getConfig, HardStop, raise, rule, type Finding } from './config';
import { effectiveStatus } from './consents';
import { TEMPLATE_BY_ID } from '../data/consentTemplates';
import { USERS } from '../data/reference';
import { addDays, diffDays, nowISO, todayIST } from '../utils/format';
import { emitAction } from './workflows';
import type { ClinicalAssessment, CryoItem, CryostorageLocation, CycleType, Embryo, EmbryoDayObservation, Investigation, IvfPackage, MonitoringVisit, Oocyte, SemenSample, StageKey, TreatmentCycle } from '../types/entities';

const need = (a: Action) => {
  if (!can(getActor().roleId, a)) throw new Error('Your current role is not permitted to perform this action.');
};
const hard = (findings: (Finding | null)[]) => {
  const f = findings.filter(Boolean) as Finding[];
  if (f.some((x) => x.level === 'hard')) throw new HardStop(f);
  return f;
};
const ACTIVE_COUPLE_STATES = ['New', 'Under Assessment', 'In Treatment', 'Follow-up'];

/* ===================================================== Appointments */
export { bookAppointment, checkSlot, rescheduleAppointment, type BookInput } from './scheduling';

/* ===================================================== Clinical */
const FEMALE_REQUIRED = ['Menstrual history', 'Obstetric history', 'Examination'];
const MALE_REQUIRED = ['Reproductive history', 'Examination'];

export async function saveAssessment(i: { coupleId: string; patientId: string; kind: 'female' | 'male'; findings: Record<string, string>; diagnosis: string; plan: string; finalise: boolean }): Promise<string> {
  need('clinical.write');
  const p = await db.patients.get(i.patientId);
  if (!p || p.coupleId !== i.coupleId) throw new Error('Patient does not belong to this couple — assessment not saved.');
  if ((i.kind === 'female') !== (p.sex === 'F')) throw new Error(`A ${i.kind} assessment cannot be recorded for ${p.firstName} ${p.lastName}.`);
  if (i.finalise) {
    if (!can(getActor().roleId, 'clinical.finalise')) throw new Error('Only a specialist can finalise an assessment.');
    const req = i.kind === 'female' ? FEMALE_REQUIRED : MALE_REQUIRED;
    const missing = req.filter((k) => !(i.findings[k] ?? '').trim());
    if (!i.diagnosis.trim()) missing.push('Working diagnosis');
    if (!i.plan.trim()) missing.push('Plan');
    if (missing.length) throw new Error(`Complete before finalising: ${missing.join(', ')}.`);
  }
  const id = await nextId('ASM');
  const rec: ClinicalAssessment = { id, coupleId: i.coupleId, patientId: i.patientId, kind: i.kind, date: todayIST(), authorId: getActor().userId, state: i.finalise ? 'Final' : 'Draft', findings: i.findings, diagnosis: i.diagnosis, plan: i.plan, finalisedAt: i.finalise ? nowISO() : undefined };
  await db.assessments.add(rec);
  if (i.finalise) await db.couples.where('id').equals(i.coupleId).modify((c) => { if (c.status === 'New') c.status = 'Under Assessment'; });
  await writeAudit('Assessment', id, i.finalise ? 'Finalised' : 'Draft saved', `${i.kind} assessment for ${p.firstName} ${p.lastName}`, { newStatus: rec.state });
  return id;
}

/** Final clinical records are never overwritten — changes go in an addendum. */
export async function amendAssessment(id: string, changes: Partial<Pick<ClinicalAssessment, 'diagnosis' | 'plan' | 'findings'>>): Promise<void> {
  need('clinical.write');
  const a = await db.assessments.get(id);
  if (!a) throw new Error('Assessment not found.');
  if (a.state === 'Final') throw new Error('This assessment is Final. Final clinical records cannot be modified — add an addendum instead.');
  if (a.authorId !== getActor().userId && getActor().roleId !== 'specialist') throw new Error('Only the author or a specialist can edit a draft assessment.');
  await db.assessments.update(id, changes);
  await writeAudit('Assessment', id, 'Edited', 'Draft assessment edited', { prevStatus: 'Draft', newStatus: 'Draft' });
}

export async function addInvestigation(i: { coupleId: string; patientId: string; test: string; value: string; unit: string; date: string; cycleId?: string | null }): Promise<string> {
  need('clinical.write');
  const missing = (['test', 'value', 'unit', 'date'] as const).filter((k) => !String(i[k] ?? '').trim());
  if (missing.length) throw new Error(`Investigation incomplete: ${missing.join(', ')} required.`);
  if (i.date > todayIST()) throw new Error('A result date cannot be in the future.');
  const p = await db.patients.get(i.patientId);
  if (!p || p.coupleId !== i.coupleId) throw new Error('Patient does not belong to this couple.');
  const dup = (await db.investigations.where('patientId').equals(i.patientId).toArray()).find((x) => x.test === i.test && x.date === i.date);
  if (dup) throw new Error(`${i.test} for this patient on ${i.date} is already recorded (${dup.id}). Duplicate entry blocked.`);
  const id = await nextId('INV-LAB', 6, { year: false });
  const rec: Investigation = { id, coupleId: i.coupleId, patientId: i.patientId, cycleId: i.cycleId ?? null, test: i.test, value: i.value, unit: i.unit, referenceRange: '—', date: i.date, status: 'Resulted', source: 'External report' };
  await db.investigations.add(rec);
  await writeAudit('Investigation', id, 'Recorded', `${i.test} = ${i.value} ${i.unit}`);
  return id;
}

/* ===================================================== Treatment cycles */
export async function checkCycleInitiation(coupleId: string, type: CycleType): Promise<Finding[]> {
  const cfg = getConfig();
  const out: (Finding | null)[] = [];
  const [couple, cycles, consents, inv, asm] = await Promise.all([
    db.couples.get(coupleId),
    db.cycles.where('coupleId').equals(coupleId).toArray(),
    db.consents.where('coupleId').equals(coupleId).toArray(),
    db.investigations.where('coupleId').equals(coupleId).toArray(),
    db.assessments.where('coupleId').equals(coupleId).toArray(),
  ]);
  if (!couple) return [{ level: 'hard', ruleId: 'R-COUPLE', message: 'Couple not found.', fix: 'Select a registered couple.' }];
  if (!ACTIVE_COUPLE_STATES.includes(couple.status)) out.push({ level: 'hard', ruleId: 'R-COUPLE', message: `Couple is ${couple.status}.`, fix: 'Re-activate the couple before starting treatment.' });
  const open = cycles.find((c) => c.status === 'Active' || c.status === 'Planned' || c.status === 'On Hold');
  if (open) out.push(raise('R-DUP-CYCLE', `${open.id} (${open.type}) is already ${open.status} for this couple.`, 'Close, cancel or complete that cycle first, or change the rule in Configuration if your centre allows parallel cycles.'));
  const gen = consents.find((c) => c.consentTypeId === 'CT-GEN' && effectiveStatus(c) === 'Verified');
  if (!gen) out.push(raise('R-CONSENT-CYCLE', 'General ART consent is not verified.', 'Prepare, sign and verify the General ART consent (Consents tab).'));
  for (const r of cfg.requiredInvestigations) {
    if (type === 'FET' && r.test === 'AMH') continue;
    const pid = r.partner === 'F' ? couple.femaleId : couple.maleId;
    const latest = inv.filter((x) => x.patientId === pid && x.test === r.test).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!latest) out.push(raise('R-INV-EXPIRY', `${r.test} (${r.partner === 'F' ? 'female' : 'male'} partner) not on record.`, 'Order the investigation or record an external report.'));
    else if (diffDays(todayIST(), latest.date) > r.validityDays) out.push(raise('R-INV-EXPIRY', `${r.test} (${r.partner === 'F' ? 'female' : 'male'}) is ${diffDays(todayIST(), latest.date)} days old — older than ${r.validityDays} days.`, 'Repeat the investigation (demo validity rule — confirm with your specialists).'));
  }
  const finals = asm.filter((a) => a.state === 'Final');
  if (type !== 'FET' && (!finals.some((a) => a.kind === 'female') || !finals.some((a) => a.kind === 'male'))) out.push(raise('R-ASSESS-FINAL', 'Both partner assessments are not yet Final.', 'Finalise the female and male assessments.'));
  return out.filter(Boolean) as Finding[];
}

export async function createCycle(i: { coupleId: string; type: CycleType; protocol: string; startDate: string; linkedFromCycleId?: string }): Promise<{ id: string; findings: Finding[] }> {
  need('cycle.create');
  if (!i.protocol.trim()) throw new Error('Enter the protocol documented by the specialist.');
  if (i.startDate < addDays(todayIST(), -7)) throw new Error('Start date cannot be more than 7 days in the past.');
  const findings = hard(await checkCycleInitiation(i.coupleId, i.type));
  const couple = (await db.couples.get(i.coupleId))!;
  if (i.type === 'FET') {
    const frozen = (await db.cryoItems.where('coupleId').equals(i.coupleId).toArray()).filter((x) => x.materialType === 'Embryo' && x.status === 'Stored');
    if (!frozen.length) throw new HardStop([{ level: 'hard', ruleId: 'R-FET-STOCK', message: 'No stored embryos for this couple.', fix: 'FET needs at least one stored embryo.' }]);
  }
  const id = await nextId('CYC');
  const stages = blankStages(i.type);
  stages[0] = { ...stages[0], status: 'Completed', date: todayIST(), responsibleUserId: getActor().userId };
  if (stages[1]) stages[1] = { ...stages[1], status: 'In Progress' };
  const c: TreatmentCycle = { id, coupleId: i.coupleId, femaleId: couple.femaleId, maleId: couple.maleId, consultantId: couple.consultantId, branchId: couple.branchId, type: i.type, embryoSource: i.type === 'FET' ? 'Frozen' : i.type === 'IUI' ? 'Not applicable' : 'Fresh', protocol: i.protocol.trim(), startDate: i.startDate, lmpDate: null, status: 'Active', currentStage: stages[1]?.key ?? stages[0].key, stages, notes: findings.length ? `Started with ${findings.length} warning(s): ${findings.map((f) => f.message).join(' | ')}` : '', linkedFromCycleId: i.linkedFromCycleId, createdAt: nowISO(), updatedAt: nowISO() };
  await db.cycles.add(c);
  await db.couples.update(i.coupleId, { status: 'In Treatment', updatedAt: nowISO() });
  await writeAudit('Cycle', id, 'Initiated', `${i.type} cycle started (${i.protocol})${findings.length ? ` with ${findings.length} acknowledged warning(s)` : ''}`, { newStatus: 'Active' });
  return { id, findings };
}

export async function setCycleStatus(id: string, status: 'On Hold' | 'Cancelled' | 'Active', reason: string): Promise<void> {
  need('cycle.advance');
  const c = await db.cycles.get(id);
  if (!c) throw new Error('Cycle not found.');
  if (reason.trim().length < 5) throw new Error('Document the reason (at least 5 characters).');
  if (c.status === 'Completed' || c.status === 'Cancelled') throw new Error(`A ${c.status.toLowerCase()} cycle cannot change status.`);
  if (status === 'Active' && c.status !== 'On Hold') throw new Error('Only a cycle on hold can be resumed.');
  const stages = c.stages.map((s) => (s.status === 'In Progress' || s.status === 'Pending' ? { ...s, status: status === 'Active' ? ('In Progress' as const) : status === 'On Hold' ? ('On Hold' as const) : ('Cancelled' as const) } : s.status === 'On Hold' && status === 'Active' ? { ...s, status: 'In Progress' as const } : s));
  await db.cycles.update(id, { status, stages, cancelReason: status === 'Active' ? undefined : reason.trim(), updatedAt: nowISO() });
  await writeAudit('Cycle', id, status === 'Active' ? 'Resumed' : status, reason.trim(), { prevStatus: c.status, newStatus: status, reason: reason.trim() });
}

/** Evidence each stage needs before it can be marked complete. */
async function stageEvidence(c: TreatmentCycle, key: StageKey): Promise<Finding[]> {
  const f: (Finding | null)[] = [];
  const tpl = STAGE_TEMPLATES[c.type].find((s) => s.key === key);
  if (!tpl) return [{ level: 'hard', ruleId: 'R-STAGE', message: `Stage ${key} is not part of a ${c.type} pathway.`, fix: 'Choose a stage from this cycle.' }];
  for (const r of tpl.requires) {
    const s = c.stages.find((x) => x.key === r);
    if (s && s.status !== 'Completed' && !s.exception) f.push({ level: 'hard', ruleId: 'R-STAGE-ORDER', message: `“${s.label}” is not complete yet.`, fix: 'Complete the earlier stage first (or record an authorised exception).' });
  }
  const mon = await db.monitoring.where('cycleId').equals(c.id).toArray();
  const procs = await db.procedures.where('cycleId').equals(c.id).toArray();
  if (key === 'monitoring' && !mon.length) f.push({ level: 'hard', ruleId: 'R-MON-DOC', message: 'No monitoring visit is recorded.', fix: 'Record at least one scan.' });
  if ((key === 'monitoring' || key === 'trigger') && mon.some((m) => m.reviewStatus === 'Pending Review')) f.push(raise('R-MON-REVIEW', 'A scan is awaiting specialist review.', 'Review the pending scan and document the decision.'));
  if (key === 'opu' && !procs.some((p) => p.type === 'OPU' && p.status === 'Completed')) f.push({ level: 'hard', ruleId: 'R-PROC-DONE', message: 'The OPU procedure has not been documented as completed.', fix: 'Complete the OPU procedure record first.' });
  if (key === 'fertilisation') {
    const oo = await db.oocytes.where('cycleId').equals(c.id).toArray();
    if (!oo.length) f.push({ level: 'hard', ruleId: 'R-LAB-DOC', message: 'No oocytes are recorded for this cycle.', fix: 'Record the oocytes retrieved.' });
    if (oo.some((o) => o.fertilisationResult === 'Pending')) f.push({ level: 'hard', ruleId: 'R-LAB-DOC', message: 'Fertilisation check is incomplete for some oocytes.', fix: 'Record the Day-1 result for every inseminated oocyte.' });
  }
  if (key === 'development') {
    const em = await db.embryos.where('cycleId').equals(c.id).toArray();
    if (em.some((e) => e.status === 'In Culture' && !e.observations.length)) f.push({ level: 'hard', ruleId: 'R-LAB-DOC', message: 'An embryo in culture has no observation recorded.', fix: 'Record the day-wise observation.' });
  }
  if (key === 'transfer') {
    const t = procs.find((p) => (p.type === 'Embryo Transfer' || p.type === 'Frozen Embryo Transfer') && p.status === 'Completed');
    const em = await db.embryos.where('cycleId').equals(c.id).toArray();
    if (!t && !(em.length && em.every((e) => e.status !== 'In Culture'))) f.push({ level: 'hard', ruleId: 'R-PROC-DONE', message: 'No completed transfer and embryos are still in culture.', fix: 'Document the transfer or the freezing of all embryos.' });
  }
  if (key === 'followup' && !c.outcome?.betaHcgResult) f.push({ level: 'hard', ruleId: 'R-OUTCOME', message: 'No beta-hCG result is recorded.', fix: 'Record the pregnancy test result.' });
  return f.filter(Boolean) as Finding[];
}

export async function completeStage(cycleId: string, key: StageKey, note: string): Promise<Finding[]> {
  need('cycle.advance');
  return advanceStage(cycleId, key, note);
}

/** Stage completion after the caller has checked its own permission (used by guided lab / IUI steps). Evidence rules still apply. */
export async function advanceStage(cycleId: string, key: StageKey, note: string): Promise<Finding[]> {
  const c = await db.cycles.get(cycleId);
  if (!c) throw new Error('Cycle not found.');
  if (c.status !== 'Active') throw new Error(`The cycle is ${c.status}; stages can only be completed while it is Active.`);
  const s = c.stages.find((x) => x.key === key);
  if (!s) throw new Error('Stage not found.');
  if (s.status === 'Completed') throw new Error(`“${s.label}” is already complete.`);
  const findings = hard(await stageEvidence(c, key));
  const idx = c.stages.findIndex((x) => x.key === key);
  const stages = c.stages.map((x, i) => (i === idx ? { ...x, status: 'Completed' as const, date: todayIST(), responsibleUserId: getActor().userId, pending: [] } : i === idx + 1 && x.status === 'Not Started' ? { ...x, status: 'In Progress' as const } : x));
  const next = stages.find((x) => x.status !== 'Completed');
  await db.cycles.update(cycleId, { stages, currentStage: next?.key ?? key, updatedAt: nowISO() });
  await writeAudit('Cycle', cycleId, 'Stage completed', `${s.label} completed${note ? ` — ${note}` : ''}`, { prevStatus: s.status, newStatus: 'Completed' });
  return findings;
}

export async function recordOutcome(cycleId: string, result: 'Positive' | 'Negative', value: number | null, date: string): Promise<void> {
  need('cycle.advance');
  const c = await db.cycles.get(cycleId);
  if (!c) throw new Error('Cycle not found.');
  if (date > todayIST()) throw new Error('Result date cannot be in the future.');
  const hadTransfer = (await db.procedures.where('cycleId').equals(cycleId).toArray()).some((p) => p.status === 'Completed' && p.type !== 'OPU');
  if (!hadTransfer) throw new Error('A pregnancy test is recorded only after a completed transfer or insemination.');
  await db.cycles.update(cycleId, { outcome: { ...c.outcome, betaHcgDate: date, betaHcgValue: value ?? undefined, betaHcgResult: result, clinicalPregnancy: result === 'Positive' ? 'Pending' : 'Not confirmed' }, updatedAt: nowISO() });
  await writeAudit('Cycle', cycleId, 'Outcome recorded', `Beta-hCG ${result}${value != null ? ` (${value} mIU/mL)` : ''} — recorded, not predicted`);
  emitAction('outcome.recorded', cycleId);
}

export async function closeCycle(cycleId: string, summary: string): Promise<void> {
  need('cycle.advance');
  const c = await db.cycles.get(cycleId);
  if (!c) throw new Error('Cycle not found.');
  if (c.status !== 'Active') throw new Error(`Only an active cycle can be closed (this one is ${c.status}).`);
  if (summary.trim().length < 10) throw new Error('Write a closure summary (at least 10 characters).');
  if (!c.outcome?.betaHcgResult) throw new Error('Record the pregnancy test result (or cancel the cycle with a reason) before closure.');
  const inCulture = (await db.embryos.where('cycleId').equals(cycleId).toArray()).filter((e) => e.status === 'In Culture');
  if (inCulture.length) throw new Error(`${inCulture.length} embryo(s) are still in culture — record their disposition before closing.`);
  await db.cycles.update(cycleId, { status: 'Completed', stages: c.stages.map((s) => (s.status === 'Completed' ? s : { ...s, status: 'Completed' as const, date: todayIST() })), notes: `${c.notes}\nClosure: ${summary.trim()}`.trim(), updatedAt: nowISO() });
  await writeAudit('Cycle', cycleId, 'Closed', summary.trim(), { prevStatus: 'Active', newStatus: 'Completed' });
}

/* ===================================================== Monitoring */
export async function recordMonitoringVisit(i: { cycleId: string; cycleDay: number; left: number[]; right: number[]; endometriumMm: number; remarks?: string; estradiol?: number; lh?: number; progesterone?: number }): Promise<string> {
  need('monitoring.record');
  const c = await db.cycles.get(i.cycleId);
  if (!c) throw new Error('Cycle not found.');
  if (c.status !== 'Active') throw new Error(`Cannot record a scan for a ${c.status} cycle.`);
  if (c.type === 'FET' && (i.left.length || i.right.length)) throw new Error('A frozen-transfer cycle records the endometrium only — leave the follicle fields empty.');
  if (!Number.isFinite(i.cycleDay) || i.cycleDay < 1 || i.cycleDay > 40) throw new Error('Cycle day must be between 1 and 40.');
  const all = [...i.left, ...i.right];
  if (all.some((x) => !Number.isFinite(x) || x < 2 || x > 40)) throw new Error('Follicle sizes must be between 2 and 40 mm.');
  if (!Number.isFinite(i.endometriumMm) || i.endometriumMm <= 0 || i.endometriumMm > 25) throw new Error('Endometrial thickness is required (1–25 mm).');
  const id = await nextId('MON', 5);
  for (const [k, v, max] of [['Estradiol', i.estradiol, 20000], ['LH', i.lh, 200], ['Progesterone', i.progesterone, 100]] as const) if (v != null && (!Number.isFinite(v) || v < 0 || v > max)) throw new Error(`${k} value is outside the accepted range (0–${max}).`);
  if ((await db.monitoring.where('cycleId').equals(c.id).toArray()).some((m) => m.date === todayIST())) throw new Error('A scan is already recorded for this cycle today — open it instead of adding a duplicate.');
  const v: MonitoringVisit = { id, cycleId: c.id, coupleId: c.coupleId, patientId: c.femaleId, date: todayIST(), cycleDay: i.cycleDay, leftFollicles: i.left, rightFollicles: i.right, endometriumMm: i.endometriumMm, estradiol: i.estradiol, lh: i.lh, progesterone: i.progesterone, remarks: i.remarks ?? '', recordedById: getActor().userId, reviewStatus: 'Pending Review' };
  await db.monitoring.add(v);
  await writeAudit('Monitoring', id, 'Recorded', `Scan CD${i.cycleDay}: ${all.length} follicles, ET ${i.endometriumMm} mm`, { newStatus: 'Pending Review' });
  emitAction('scan.recorded', id);
  return id;
}

/* ===================================================== Procedures */
export async function procedureReadiness(procedureId: string, doc?: { findings?: string; notes?: string; anaesthesia?: string }): Promise<Finding[]> {
  const p = await db.procedures.get(procedureId);
  if (!p) return [{ level: 'hard', ruleId: 'R-PROC', message: 'Procedure not found.', fix: '' }];
  const f: (Finding | null)[] = [];
  const consents = await db.consents.where('coupleId').equals(p.coupleId).toArray();
  const mapped = getConfig().consentMapping.filter((m) => TEMPLATE_BY_ID[m.templateId]?.procedureTypes.includes(p.type) && m.level !== 'off');
  for (const m of mapped) {
    const t = TEMPLATE_BY_ID[m.templateId];
    const ok = consents.find((c) => c.consentTypeId === m.templateId && (c.cycleId === p.cycleId || c.procedureId === p.id) && effectiveStatus(c) === 'Verified');
    if (!ok) {
      const any = consents.find((c) => c.consentTypeId === m.templateId && c.cycleId === p.cycleId && c.status !== 'Superseded');
      const st = any ? effectiveStatus(any) : 'missing';
      const lvl = m.level === 'hard' ? rule('R-CONSENT-PROC').level : m.level;
      if (lvl !== 'off') f.push({ level: lvl === 'info' ? 'info' : lvl, ruleId: 'R-CONSENT-PROC', message: `${t.title}: ${st === 'missing' ? 'not generated' : st}.`, fix: st === 'missing' ? 'Generate the consent from the couple’s Consents tab, have it signed and verified.' : st === 'Expired' ? 'Renew the consent.' : 'Complete signature and verification.' });
    }
  }
  if (doc) {
    const min = rule('R-PROC-DOC').param ?? 15;
    if ((doc.findings ?? '').trim().length < min) f.push(raise('R-PROC-DOC', `Findings must be documented (at least ${min} characters).`, 'Write the procedure findings.'));
    if ((doc.notes ?? '').trim().length < min) f.push(raise('R-PROC-DOC', `Procedure note must be documented (at least ${min} characters).`, 'Write the procedure note.'));
    if (p.type === 'OPU' && !(doc.anaesthesia ?? p.anaesthesia ?? '').trim()) f.push(raise('R-PROC-DOC', 'Anaesthesia record is missing for OPU.', 'Record the anaesthesia given.'));
  }
  if (p.date > todayIST()) f.push({ level: 'warn', ruleId: 'R-PROC-DATE', message: `Procedure is scheduled for ${p.date} (future).`, fix: 'Complete it on the day it is performed.' });
  return f.filter(Boolean) as Finding[];
}

export async function completeProcedure(procedureId: string, doc: { findings: string; notes: string; anaesthesia?: string; complications?: string; oocytesRetrieved?: number }): Promise<Finding[]> {
  need('procedure.document');
  const p = await db.procedures.get(procedureId);
  if (!p) throw new Error('Procedure not found.');
  if (p.status !== 'Scheduled') throw new Error(`Procedure is already ${p.status}.`);
  const cy = await db.cycles.get(p.cycleId);
  if (cy && cy.status !== 'Active') throw new Error(`Cycle ${cy.id} is ${cy.status} — treatment was stopped, so this procedure cannot be completed.`);
  const findings = hard(await procedureReadiness(procedureId, doc));
  if (p.type === 'OPU' && (doc.oocytesRetrieved == null || doc.oocytesRetrieved < 0)) throw new HardStop([{ level: 'hard', ruleId: 'R-PROC-DOC', message: 'Number of oocytes retrieved is required (0 is allowed).', fix: 'Enter the count from the laboratory.' }]);
  await db.procedures.update(procedureId, { status: 'Completed', findings: doc.findings.trim(), notes: doc.notes.trim(), anaesthesia: doc.anaesthesia ?? p.anaesthesia, complications: doc.complications?.trim() || 'None', oocytesRetrieved: doc.oocytesRetrieved ?? p.oocytesRetrieved });
  await writeAudit('Procedure', procedureId, 'Completed', `${p.type} documented and completed`, { prevStatus: 'Scheduled', newStatus: 'Completed' });
  return findings;
}

/* ===================================================== Andrology */
export async function registerSemenSample(i: { sampleId?: string; coupleId: string; patientId: string; cycleId?: string | null; purpose: SemenSample['purpose']; abstinenceDays: number; witnessId: string; method?: SemenSample['collectionMethod'] }): Promise<string> {
  need('andrology.record');
  const p = await db.patients.get(i.patientId);
  const couple = await db.couples.get(i.coupleId);
  if (!p || !couple || couple.maleId !== p.id) throw new Error('Sample must be linked to the male partner of the selected couple — incorrect patient/couple association.');
  if (i.cycleId) {
    const c = await db.cycles.get(i.cycleId);
    if (!c || c.coupleId !== i.coupleId) throw new Error(`Cycle ${i.cycleId} does not belong to this couple.`);
  }
  const w = raise('R-WITNESS', 'A witness is required to confirm the label.', 'Select a second staff member as witness.');
  if (!i.witnessId && w) hard([w]);
  if (i.witnessId && i.witnessId === getActor().userId) throw new Error('The witness must be a different person from the person registering the sample.');
  if (!Number.isFinite(i.abstinenceDays) || i.abstinenceDays < 0 || i.abstinenceDays > 30) throw new Error('Abstinence days must be between 0 and 30.');
  const id = i.sampleId?.trim() || (await nextId('SMP'));
  if (await db.semenSamples.get(id)) throw new Error(`Sample ID ${id} already exists. Duplicate sample IDs break traceability — use the next label.`);
  const s: SemenSample = { id, coupleId: i.coupleId, patientId: i.patientId, cycleId: i.cycleId ?? null, purpose: i.purpose, collectedAt: nowISO(), collectionMethod: i.method ?? 'Masturbation (on-site)', abstinenceDays: i.abstinenceDays, condition: 'Received intact', technicianId: getActor().userId, status: 'Collected', remarks: `Label witnessed by ${USERS.find((u) => u.id === i.witnessId)?.name ?? i.witnessId}` };
  await db.semenSamples.add(s);
  await writeAudit('SemenSample', id, 'Registered', `Sample received for ${p.firstName} ${p.lastName}; label witnessed`, { newStatus: 'Collected' });
  return id;
}

export async function recordSemenAnalysis(sampleId: string, v: { volumeMl?: number; concentrationMillionPerMl?: number; progressiveMotilityPct?: number; normalFormsPct?: number }): Promise<void> {
  need('andrology.record');
  const s = await db.semenSamples.get(sampleId);
  if (!s) throw new Error('Sample not found.');
  if (s.status !== 'Collected') throw new Error(`Sample is already ${s.status}.`);
  const missing = (['volumeMl', 'concentrationMillionPerMl', 'progressiveMotilityPct', 'normalFormsPct'] as const).filter((k) => v[k] == null || !Number.isFinite(v[k]!));
  if (missing.length) throw new Error(`Analysis incomplete: ${missing.join(', ')} required.`);
  if (v.progressiveMotilityPct! > 100 || v.normalFormsPct! > 100) throw new Error('Percentages cannot exceed 100.');
  await db.semenSamples.update(sampleId, { ...v, status: 'Analysed', completedAt: nowISO() });
  await writeAudit('SemenSample', sampleId, 'Analysed', 'Semen analysis recorded', { prevStatus: 'Collected', newStatus: 'Analysed' });
}

/* ===================================================== Embryology */
export async function registerOocytes(cycleId: string, maturities: Oocyte['maturity'][]): Promise<string[]> {
  need('lab.oocyte');
  const c = await db.cycles.get(cycleId);
  if (!c) throw new Error(`Cycle ${cycleId} not found — oocytes must link to a valid cycle.`);
  if (c.type !== 'IVF' && c.type !== 'ICSI') throw new Error(`Oocytes cannot be registered against a ${c.type} cycle.`);
  const opu = (await db.procedures.where('cycleId').equals(cycleId).toArray()).find((p) => p.type === 'OPU' && p.status === 'Completed');
  if (!opu) throw new Error('No completed OPU for this cycle — oocytes cannot be registered without a retrieval record.');
  if (!maturities.length) throw new Error('Enter at least one oocyte (or record 0 retrieved on the OPU).');
  const existing = await db.oocytes.where('cycleId').equals(cycleId).count();
  const ids: string[] = [];
  for (const [k, m] of maturities.entries()) {
    const id = `OOC-${cycleId.replace('CYC-', '')}-${String(existing + k + 1).padStart(2, '0')}`;
    await db.oocytes.add({ id, cycleId, coupleId: c.coupleId, patientId: c.femaleId, retrievalDate: opu.date, maturity: m, embryologistId: getActor().userId, remarks: '' });
    ids.push(id);
  }
  await writeAudit('Oocyte', cycleId, 'Registered', `${ids.length} oocytes registered from ${opu.id}`);
  return ids;
}

export async function recordObservation(embryoId: string, o: Omit<EmbryoDayObservation, 'embryologistId' | 'date'> & { date?: string }): Promise<void> {
  need('lab.embryo');
  const e = await db.embryos.get(embryoId);
  if (!e) throw new Error('Embryo not found.');
  const src = await db.oocytes.get(e.oocyteId);
  if (!src || src.fertilisationResult !== '2PN') throw new Error(`Embryo ${embryoId} has no valid fertilisation record (source oocyte ${e.oocyteId} is not 2PN). Observation blocked — investigate traceability.`);
  if (e.status !== 'In Culture') throw new Error(`Embryo is ${e.status}; observations are recorded only while in culture.`);
  if (!o.stage?.trim() || !o.observations?.trim()) throw new Error('Stage and observation notes are mandatory.');
  if (!Number.isFinite(o.day) || o.day < 1 || o.day > 7) throw new Error('Day must be between 1 and 7.');
  if (e.observations.some((x) => x.day === o.day)) throw new Error(`Day ${o.day} is already recorded for this embryo.`);
  await db.embryos.update(embryoId, { observations: [...e.observations, { ...o, date: o.date ?? todayIST(), embryologistId: getActor().userId }] });
  await writeAudit('Embryo', embryoId, 'Observation', `Day ${o.day}: ${o.stage}${o.grade ? ` · grade ${o.grade} (embryologist)` : ''}`);
}

/* ===================================================== Cryostorage */
export async function locationFree(loc: CryostorageLocation, ignore?: string): Promise<string | null> {
  const tank = await db.cryoTanks.get(loc.tankId);
  if (!tank) return `Tank ${loc.tankId} does not exist.`;
  if (tank.status === 'Maintenance') return `${tank.name} is under maintenance.`;
  if (loc.canister < 1 || loc.canister > tank.canisters || loc.goblet < 1 || loc.goblet > tank.gobletsPerCanister || loc.position < 1 || loc.position > tank.positionsPerGoblet) return `Position is outside ${tank.name} (C1–${tank.canisters}, G1–${tank.gobletsPerCanister}, P1–${tank.positionsPerGoblet}).`;
  const items = (await db.cryoItems.toArray()).filter((x) => x.id !== ignore && x.status === 'Stored');
  const taken = items.find((x) => x.location.tankId === loc.tankId && x.location.canister === loc.canister && x.location.goblet === loc.goblet && x.location.position === loc.position);
  return taken ? `Position is occupied by ${taken.id} (${taken.materialType}, couple ${taken.coupleId}).` : null;
}

export async function freezeEmbryos(i: { embryoIds: string[]; location: CryostorageLocation; device: CryoItem['device']; witnessId: string }): Promise<string> {
  need('cryo.store');
  if (!i.embryoIds.length) throw new Error('Select the embryos to freeze.');
  const embryos = (await db.embryos.bulkGet(i.embryoIds)).filter(Boolean) as Embryo[];
  if (embryos.length !== i.embryoIds.length) throw new Error('One or more embryos were not found.');
  const couples = new Set(embryos.map((e) => e.coupleId));
  if (couples.size > 1) throw new Error('Embryos of different couples can never share a storage device.');
  const notCulture = embryos.find((e) => e.status !== 'In Culture');
  if (notCulture) throw new Error(`${notCulture.id} is ${notCulture.status} — only embryos in culture can be frozen.`);
  const coupleId = embryos[0].coupleId;
  const cryoConsent = (await db.consents.where('coupleId').equals(coupleId).toArray()).find((c) => c.consentTypeId === 'CT-CRYO' && effectiveStatus(c) === 'Verified');
  const f: (Finding | null)[] = [];
  if (!cryoConsent) f.push(raise('R-CRYO-CONSENT', 'No valid cryopreservation consent for this couple.', 'Generate, sign and verify the cryopreservation consent before freezing.'));
  if (!i.witnessId) f.push(raise('R-WITNESS', 'A witness is required for freezing.', 'Select a witnessing embryologist.'));
  hard(f);
  if (i.witnessId === getActor().userId) throw new Error('Witness must be a different person.');
  const busy = await locationFree(i.location);
  if (busy) throw new Error(busy);
  const id = await nextId('CRY');
  const item: CryoItem = { id, materialType: 'Embryo', materialIds: i.embryoIds, coupleId, patientId: embryos[0].patientId, cycleId: embryos[0].cycleId, device: i.device, location: i.location, frozenOn: todayIST(), frozenById: getActor().userId, status: 'Stored', storageValidTill: addDays(todayIST(), 365) };
  await db.transaction('rw', db.cryoItems, db.cryoMovements, db.embryos, async () => {
    await db.cryoItems.add(item);
    await db.cryoMovements.add({ id: `MOV-${id}`, itemId: id, action: 'Freeze', at: nowISO(), to: i.location, byUserId: getActor().userId, witnessId: i.witnessId, reason: 'Vitrification' });
    for (const e of embryos) await db.embryos.update(e.id, { status: 'Frozen', dispositions: [...e.dispositions, { id: `DSP-${e.id}-F`, type: 'Frozen', at: nowISO(), byUserId: getActor().userId, authorisedById: i.witnessId, reason: 'Vitrified', reference: id }] });
  });
  await writeAudit('CryoItem', id, 'Frozen', `${embryos.length} embryo(s) at ${i.location.tankId}/C${i.location.canister}/G${i.location.goblet}/P${i.location.position}; witnessed`, { newStatus: 'Stored' });
  return id;
}

export async function renewStorage(itemId: string): Promise<void> {
  need('cryo.store');
  const it = await db.cryoItems.get(itemId);
  if (!it) throw new Error('Storage item not found.');
  if (it.status !== 'Stored') throw new Error(`Item is ${it.status}; only stored items can be renewed.`);
  const renewal = (await db.consents.where('coupleId').equals(it.coupleId).toArray()).find((c) => c.consentTypeId === 'CT-RENEW' && ['Signed', 'Verified'].includes(effectiveStatus(c)) && (c.signedOn ?? '') >= addDays(it.storageValidTill, -90));
  if (!renewal) throw new HardStop([{ level: 'hard', ruleId: 'R-RENEW-CONSENT', message: 'No signed storage-renewal consent for this period.', fix: 'Generate and sign the Storage Renewal consent first.' }]);
  const base = it.storageValidTill > todayIST() ? it.storageValidTill : todayIST();
  await db.cryoItems.update(itemId, { storageValidTill: addDays(base, 365) });
  await writeAudit('CryoItem', itemId, 'Storage renewed', `Valid till ${addDays(base, 365)} under consent ${renewal.id}`, { prevStatus: it.storageValidTill, newStatus: addDays(base, 365) });
}

export async function thawItem(itemId: string, i: { forCoupleId: string; witnessId: string; scannedBarcode: string }): Promise<void> {
  need('cryo.move');
  const it = await db.cryoItems.get(itemId);
  if (!it) throw new Error('Storage item not found.');
  if (i.scannedBarcode.trim() !== it.id) throw new Error(`Scanned label ${i.scannedBarcode || '(none)'} does not match ${it.id}. Stop — possible wrong device retrieved.`);
  if (it.coupleId !== i.forCoupleId) throw new Error(`${it.id} belongs to couple ${it.coupleId}, not ${i.forCoupleId}. Incorrect retrieval blocked.`);
  if (it.status !== 'Stored') throw new Error(`Item is ${it.status}.`);
  if (!i.witnessId || i.witnessId === getActor().userId) throw new Error('A different staff member must witness the thaw.');
  const thawConsent = (await db.consents.where('coupleId').equals(it.coupleId).toArray()).find((c) => (c.consentTypeId === 'CT-THAW' || c.consentTypeId === 'CT-FET') && effectiveStatus(c) === 'Verified');
  if (!thawConsent) throw new HardStop([{ level: 'hard', ruleId: 'R-CONSENT-PROC', message: 'No verified thaw / FET consent.', fix: 'Obtain the thawing consent from both partners.' }]);
  await db.transaction('rw', db.cryoItems, db.cryoMovements, db.embryos, async () => {
    await db.cryoItems.update(itemId, { status: 'Thawed' });
    await db.cryoMovements.add({ id: `MOV-${itemId}-T${Date.now() % 100000}`, itemId, action: 'Thaw', at: nowISO(), from: it.location, byUserId: getActor().userId, witnessId: i.witnessId, reason: 'Thawed for transfer' });
    for (const eid of it.materialIds) await db.embryos.where('id').equals(eid).modify((e) => { e.status = 'Thawed'; });
  });
  await writeAudit('CryoItem', itemId, 'Thawed', `Thawed with witness; barcode verified`, { prevStatus: 'Stored', newStatus: 'Thawed' });
}

/* ===================================================== Billing */
export async function createPackage(i: { name: string; cycleType: CycleType; price: number; inclusions: string[] }): Promise<string> {
  need('billing.packages');
  if (i.name.trim().length < 3) throw new Error('Package name is required.');
  if (!Number.isFinite(i.price) || i.price <= 0) throw new Error('Price must be greater than zero.');
  const all = await db.packages.toArray();
  if (all.some((p) => p.name.toLowerCase() === i.name.trim().toLowerCase())) throw new Error('A package with this name already exists.');
  const id = `PKG-${i.cycleType}-${all.length + 1}`;
  const p: IvfPackage = { id, name: i.name.trim(), cycleType: i.cycleType, price: i.price, inclusions: i.inclusions, exclusions: [], active: true };
  await db.packages.add(p);
  await writeAudit('Package', id, 'Created', `${p.name} at ₹${p.price}`);
  return id;
}

export async function setPackageActive(id: string, active: boolean): Promise<void> {
  need('billing.packages');
  await db.packages.update(id, { active });
  await writeAudit('Package', id, active ? 'Activated' : 'Cancelled', active ? 'Package re-activated' : 'Package withdrawn from sale', { newStatus: active ? 'Active' : 'Cancelled' });
}

export async function createPackageInvoice(i: { coupleId: string; cycleId: string; packageId: string }): Promise<string> {
  const { assignPackage } = await import('./billing/packages');
  return (await assignPackage(i)).invoiceId;
}

/* ===================================================== Documents */
export async function addDocument(i: { coupleId: string; patientId?: string | null; cycleId?: string | null; category: import('../types/entities').DocumentRecord['category']; title: string; fileName: string; sizeKb: number }): Promise<string> {
  if (!i.title.trim()) throw new Error('Enter a document title.');
  if (!/\.(pdf|jpg|jpeg|png)$/i.test(i.fileName)) throw new Error('Only PDF, JPG or PNG files are accepted.');
  if (i.sizeKb > 10240) throw new Error('File is larger than 10 MB.');
  const id = await nextId('DOC');
  await db.documents.add({ id, coupleId: i.coupleId, patientId: i.patientId ?? null, cycleId: i.cycleId ?? null, category: i.category, title: i.title.trim(), fileName: i.fileName, sizeKb: i.sizeKb, uploadedOn: nowISO(), uploadedById: getActor().userId, status: 'Pending review' });
  await writeAudit('Document', id, 'Uploaded', `${i.category}: ${i.title} (simulated upload — stored in browser only)`);
  return id;
}
