/* ==========================================================================
   Journey engine: the couple’s IVF journey, computed from actual records and
   the configurable stage master. Stages that do not apply to the cycle type
   are left out — not every couple follows the same pathway.
   ========================================================================== */
import { db } from '../data/db';
import { getConfig, type JourneyStageDef } from './config';
import { requiredConsents, type RequiredConsent } from './consents';
import type { Appointment, ClinicalAssessment, Couple, CryoItem, Embryo, Investigation, MonitoringVisit, Oocyte, Patient, Procedure, StageKey, TreatmentCycle } from '../types/entities';

export type JState = 'Completed' | 'In Progress' | 'Pending' | 'Not Started' | 'On Hold' | 'Cancelled' | 'Failed' | 'Not applicable';

export interface JourneyRecord {
  label: string;
  to: string;
  status?: string;
}
export interface JourneyStage {
  def: JourneyStageDef;
  state: JState;
  summary: string;
  records: JourneyRecord[];
  docs: { label: string; done: boolean }[];
  consents: RequiredConsent[];
  responsible: string;
  next?: string;
  cycleStage?: StageKey;
}

export interface CoupleData {
  couple: Couple;
  female: Patient;
  male: Patient;
  cycles: TreatmentCycle[];
  appointments: Appointment[];
  assessments: ClinicalAssessment[];
  investigations: Investigation[];
  procedures: Procedure[];
  monitoring: MonitoringVisit[];
  oocytes: Oocyte[];
  embryos: Embryo[];
  cryo: CryoItem[];
  consents: RequiredConsent[];
}

export async function loadCoupleData(coupleId: string): Promise<CoupleData | null> {
  const couple = await db.couples.get(coupleId);
  if (!couple) return null;
  const by = <T,>(t: { where: (k: string) => { equals: (v: string) => { toArray: () => Promise<T[]> } } }) => t.where('coupleId').equals(coupleId).toArray();
  const [female, male, cycles, appointments, assessments, investigations, procedures, monitoring, oocytes, embryos, cryo, consents] = await Promise.all([
    db.patients.get(couple.femaleId), db.patients.get(couple.maleId),
    by<TreatmentCycle>(db.cycles), by<Appointment>(db.appointments), by<ClinicalAssessment>(db.assessments), by<Investigation>(db.investigations), by<Procedure>(db.procedures), by<MonitoringVisit>(db.monitoring), by<Oocyte>(db.oocytes), by<Embryo>(db.embryos), by<CryoItem>(db.cryoItems),
    requiredConsents(coupleId),
  ]);
  return { couple, female: female!, male: male!, cycles: cycles.sort((a, b) => b.createdAt.localeCompare(a.createdAt)), appointments, assessments, investigations, procedures, monitoring, oocytes, embryos, cryo, consents };
}

const CYCLE_KEY: Record<string, StageKey[]> = {
  initiated: ['initiated', 'protocol'], stimulation: ['stimulation'], monitoring: ['monitoring'], trigger: ['trigger'], opu: ['opu'], fertilisation: ['fertilisation'], development: ['development', 'selection'], iui: ['iui'], thaw: ['endometrial_prep', 'thaw'], transfer: ['transfer'],
};

export function computeJourney(d: CoupleData, cycle: TreatmentCycle | undefined): JourneyStage[] {
  const cfg = getConfig();
  const out: JourneyStage[] = [];
  const consentsFor = (stage: string) => d.consents.filter((c) => c.stage === stage && (!c.cycleId || c.cycleId === cycle?.id));
  const finals = d.assessments.filter((a) => a.state === 'Final');
  for (const def of cfg.stages.filter((s) => s.enabled)) {
    if (def.cycleTypes.length && (!cycle || !def.cycleTypes.includes(cycle.type))) {
      if (!cycle && def.cycleTypes.length) out.push({ def, state: 'Not Started', summary: 'Starts when a treatment cycle is initiated.', records: [], docs: [], consents: [], responsible: def.department });
      continue;
    }
    const st: JourneyStage = { def, state: 'Not Started', summary: '', records: [], docs: [], consents: consentsFor(def.key), responsible: def.department };
    switch (def.key) {
      case 'registration': {
        const hmisOk = !!d.female.phone && !!d.male.phone;
        st.state = hmisOk ? 'Completed' : 'Pending';
        st.summary = `Female ${d.female.uhid} (${d.female.hmisSource ?? 'Existing HMIS'}) · Male ${d.male.uhid} (${d.male.hmisSource ?? 'Existing HMIS'})`;
        st.docs = [{ label: 'Both partners identified with UHID', done: !!d.female.uhid && !!d.male.uhid }, { label: 'Contact details complete', done: hmisOk }];
        st.records = [{ label: `Couple ${d.couple.id}`, to: `/patients/${d.couple.id}?tab=partners`, status: d.couple.status }];
        break;
      }
      case 'consultation': {
        const a = d.appointments.filter((x) => x.type === 'Initial Consultation');
        const done = a.some((x) => x.status === 'Completed') || d.assessments.length > 0;
        st.state = done ? 'Completed' : a.some((x) => x.status === 'Scheduled' || x.status === 'Arrived') ? 'In Progress' : a.some((x) => x.status === 'No Show') ? 'Pending' : 'Not Started';
        st.summary = done ? 'Consultation completed.' : a.length ? `${a[0].status} on ${a[0].date} at ${a[0].time}` : 'Book the initial consultation.';
        st.records = a.map((x) => ({ label: `${x.type} · ${x.date}`, to: `/appointments?q=${x.id}`, status: x.status }));
        st.next = done ? undefined : 'Book or complete the initial consultation.';
        break;
      }
      case 'assessment': {
        const fF = finals.some((a) => a.kind === 'female');
        const mF = finals.some((a) => a.kind === 'male');
        st.state = fF && mF ? 'Completed' : d.assessments.length || d.investigations.length ? 'In Progress' : 'Not Started';
        st.docs = [{ label: 'Female assessment final', done: fF }, { label: 'Male assessment final', done: mF }, { label: 'Investigations recorded', done: d.investigations.length > 0 }];
        st.summary = `${d.assessments.length} assessment(s), ${d.investigations.length} investigation(s)`;
        st.records = d.assessments.map((a) => ({ label: `${a.kind === 'female' ? 'Female' : 'Male'} assessment ${a.id}`, to: `/clinical?q=${a.id}`, status: a.state }));
        st.next = st.state === 'Completed' ? undefined : 'Finalise both partner assessments in the EMR (Clinical tab → Consultation in EMR).';
        break;
      }
      case 'planning': {
        const planned = d.couple.workingDiagnosis !== 'Not yet assessed' && d.cycles.length > 0;
        st.state = planned ? 'Completed' : d.couple.workingDiagnosis !== 'Not yet assessed' ? 'In Progress' : 'Not Started';
        st.summary = `${d.couple.workingDiagnosis} · ${d.couple.currentPlan}`;
        st.next = planned ? undefined : 'Specialist documents the plan and initiates a cycle.';
        break;
      }
      case 'consents': {
        const req = d.consents.filter((c) => !c.cycleId && c.level === 'hard');
        const ok = req.every((c) => c.state === 'Valid');
        st.consents = d.consents.filter((c) => !c.cycleId);
        st.state = ok ? 'Completed' : req.some((c) => c.state !== 'Not generated') ? 'In Progress' : 'Pending';
        st.summary = `${st.consents.filter((c) => c.state === 'Valid').length} of ${st.consents.length} couple-level consents valid`;
        st.next = ok ? undefined : 'Complete, sign and verify the pending consents.';
        break;
      }
      case 'cryo': {
        const cy = cycle!;
        const items = d.cryo.filter((c) => c.cycleId === cy.id);
        const surplus = d.embryos.filter((e) => e.cycleId === cy.id);
        st.state = items.length ? 'Completed' : !surplus.length ? 'Not Started' : surplus.some((e) => e.status === 'In Culture') ? 'Pending' : 'Not applicable';
        st.summary = items.length ? `${items.length} device(s) stored: ${items.map((i) => `${i.id} @ ${i.location.tankId}/C${i.location.canister}/G${i.location.goblet}/P${i.location.position}`).join('; ')}` : st.state === 'Not applicable' ? 'No embryos were frozen in this cycle.' : 'Freezing decided after embryo selection.';
        st.records = items.map((i) => ({ label: `${i.id} · valid till ${i.storageValidTill}`, to: `/cryostorage?q=${i.id}`, status: i.status }));
        break;
      }
      case 'pregnancy': {
        const r = cycle!.outcome?.betaHcgResult;
        st.state = r && r !== 'Pending' ? 'Completed' : cycle!.stages.some((s) => s.key === 'transfer' || s.key === 'iui') && cycle!.stages.find((s) => s.key === 'transfer' || s.key === 'iui')?.status === 'Completed' ? 'Pending' : 'Not Started';
        st.summary = r ? `Beta-hCG ${r}${cycle!.outcome?.betaHcgValue ? ` (${cycle!.outcome.betaHcgValue} mIU/mL)` : ''} — recorded result, not a prediction.` : 'Recorded about two weeks after transfer.';
        break;
      }
      case 'closure': {
        st.state = cycle!.status === 'Completed' ? 'Completed' : cycle!.status === 'Cancelled' ? 'Cancelled' : 'Not Started';
        st.summary = cycle!.status === 'Completed' ? 'Cycle closed with a summary.' : cycle!.status === 'Cancelled' ? `Cancelled: ${cycle!.cancelReason ?? ''}` : 'Close the cycle after the outcome is documented.';
        break;
      }
      default: {
        const cy = cycle!;
        const keys = CYCLE_KEY[def.key] ?? [];
        const stages = cy.stages.filter((s) => keys.includes(s.key));
        if (!stages.length) continue;
        const all = stages.map((s) => s.status);
        st.cycleStage = stages.find((s) => s.status !== 'Completed')?.key ?? stages[stages.length - 1].key;
        st.state = all.every((s) => s === 'Completed') ? 'Completed' : all.includes('Cancelled') ? 'Cancelled' : all.includes('On Hold') ? 'On Hold' : all.includes('In Progress') || all.includes('Pending') || all.some((s) => s === 'Completed') ? 'In Progress' : 'Not Started';
        const s0 = stages[0];
        st.responsible = s0.department;
        st.docs = stages.flatMap((s) => s.documentation.map((x) => ({ label: x, done: s.status === 'Completed' })));
        st.summary = stages.map((s) => `${s.label}: ${s.status}${s.date ? ` (${s.date})` : ''}`).join(' · ');
        if (stages.some((s) => s.pending.length)) st.next = `Waiting on: ${stages.flatMap((s) => s.pending).join(', ')}`;
        if (def.key === 'monitoring') st.records = d.monitoring.filter((m) => m.cycleId === cy.id).map((m) => ({ label: `Scan CD${m.cycleDay} · ${m.date}`, to: `/monitoring?visit=${m.id}`, status: m.reviewStatus }));
        if (def.key === 'opu' || def.key === 'transfer' || def.key === 'iui') st.records = d.procedures.filter((p) => p.cycleId === cy.id && (def.key === 'opu' ? p.type === 'OPU' : def.key === 'iui' ? p.type === 'IUI' : p.type !== 'OPU')).map((p) => ({ label: `${p.type} · ${p.date} ${p.time}`, to: `/procedures?q=${p.id}`, status: p.status }));
        if (def.key === 'fertilisation') {
          const oo = d.oocytes.filter((o) => o.cycleId === cy.id);
          const twoPn = oo.filter((o) => o.fertilisationResult === '2PN').length;
          const pending = oo.filter((o) => o.fertilisationResult === 'Pending').length;
          if (oo.length && !pending && twoPn === 0 && st.state === 'Completed') st.state = 'Failed';
          if (oo.length) st.summary = `${oo.length} oocytes (${oo.filter((o) => o.maturity === 'MII').length} MII) · ${twoPn} fertilised (2PN)${pending ? ` · ${pending} awaiting Day-1 check` : ''}`;
          st.records = oo.length ? [{ label: `Oocytes for ${cy.id}`, to: `/embryology?view=oocytes&cycle=${cy.id}` }] : [];
        }
        if (def.key === 'development') {
          const em = d.embryos.filter((e) => e.cycleId === cy.id);
          if (em.length) st.summary = `${em.length} embryo(s): ${['In Culture', 'Transferred', 'Frozen', 'Arrested', 'Discarded'].map((s) => [s, em.filter((e) => e.status === s).length] as const).filter(([, n]) => n).map(([s, n]) => `${n} ${s.toLowerCase()}`).join(', ')}`;
          st.records = em.slice(0, 6).map((e) => ({ label: e.id, to: `/embryology?embryo=${e.id}`, status: e.status }));
        }
        if (def.key === 'thaw' && cy.scenario?.toLowerCase().includes('thaw') && cy.status === 'Cancelled') st.state = 'Failed';
        if (cy.status === 'Cancelled' && st.state !== 'Completed' && st.state !== 'Failed') st.state = 'Cancelled';
        if (cy.status === 'On Hold' && st.state === 'In Progress') st.state = 'On Hold';
      }
    }
    if (!st.next && st.consents.some((c) => c.state !== 'Valid' && c.level === 'hard') && st.state !== 'Completed') st.next = 'Required consent is not yet valid.';
    out.push(st);
  }
  return out;
}

/** The single most useful next action for the couple. */
export function nextAction(j: JourneyStage[]): JourneyStage | undefined {
  return j.find((s) => ['In Progress', 'Pending', 'On Hold'].includes(s.state)) ?? j.find((s) => s.state === 'Not Started');
}
