/* Clinical & laboratory release — deterministic enrichment of the demo dataset:
   oocyte morphology grades, structured embryo grades, witness events, triggers,
   tank LN2 history / alarms / maintenance, renewal consent, IUI-day scenario. */
import type { Dataset } from './seed';
import type { Consent, Oocyte, TankMaintenance, WitnessEvent } from '../types/entities';
import { addDays, diffDays, istDateTime } from '../utils/format';

const pad = (n: number, w: number) => String(n).padStart(w, '0');
const EMB = ['USR-007', 'USR-008', 'USR-009'];

export function enrichLab(out: Dataset, today: string) {
  const yy = today.slice(2, 4);
  let wit = 0, ln2 = 0, alm = 0, mnt = 0;
  const W = (e: Omit<WitnessEvent, 'id'>) => out.witnessEvents.push({ id: `WIT-${yy}-${pad(++wit, 5)}`, ...e });

  /* oocyte grading — what an embryologist recorded (demo); most features normal */
  const VAR: Record<string, string[]> = { coc: ['Expanded', 'Expanded', 'Compact', 'Expanded', 'Sparse'], zona: ['Normal', 'Normal', 'Normal', 'Thick', 'Normal'], ooplasm: ['Clear', 'Clear', 'Granular', 'Clear', 'Vacuoles'], pvs: ['Normal', 'Normal', 'Normal', 'Large', 'Normal'], pb: ['Intact', 'Intact', 'Fragmented', 'Intact', 'Intact'], shape: ['Round', 'Round', 'Round', 'Oval', 'Round'] };
  out.oocytes.forEach((o: Oocyte, i) => {
    if (o.maturity === 'Degenerated') return;
    const features = Object.fromEntries(Object.entries(VAR).map(([k, v], j) => [k, v[(i * 3 + j * 7) % v.length]]));
    const abnormal = Object.entries(features).filter(([k, v]) => v !== VAR[k][0]).length;
    o.grading = { features, overall: abnormal === 0 ? 'Good' : abnormal <= 2 ? 'Fair' : 'Poor', gradedById: o.embryologistId, gradedAt: istDateTime(o.retrievalDate, '11:30') };
  });

  /* structured grades on existing embryo observations */
  for (const e of out.embryos) for (const ob of e.observations) {
    if (!ob.grade) continue;
    const g = /^([1-6])([ABC])([ABC])$/.exec(ob.grade);
    const ist = /Grade\s*([123])/i.exec(ob.grade);
    if (g) { ob.gradingSystemId = 'GARDNER'; ob.gradeParts = { exp: g[1], icm: g[2], te: g[3] }; }
    else if (ist) { ob.gradingSystemId = 'ISTANBUL'; ob.gradeParts = { g: ist[1] }; ob.grade = `Grade ${ist[1]}`; }
  }

  /* witness events for what already happened */
  for (const p of out.procedures.filter((x) => x.status === 'Completed')) {
    const cy = out.cycles.find((c) => c.id === p.cycleId);
    if (!cy) continue;
    if (p.type === 'OPU') {
      W({ cycleId: cy.id, coupleId: cy.coupleId, step: 'OPU dish labelling', byUserId: EMB[0], witnessId: EMB[1], at: istDateTime(p.date, '10:40'), reference: p.id });
      if (out.oocytes.some((o) => o.cycleId === cy.id && o.fertilisationMethod)) W({ cycleId: cy.id, coupleId: cy.coupleId, step: 'Sperm–oocyte match', byUserId: EMB[1], witnessId: EMB[0], at: istDateTime(p.date, '14:10'), reference: cy.id });
    }
    if (p.type === 'Embryo Transfer' || p.type === 'Frozen Embryo Transfer') W({ cycleId: cy.id, coupleId: cy.coupleId, step: 'Embryo transfer', byUserId: p.doctorId, witnessId: EMB[0], at: istDateTime(p.date, p.time), reference: (p.embryoIds ?? []).join(',') || p.id });
  }
  for (const it of out.cryoItems) W({ cycleId: it.cycleId, coupleId: it.coupleId, step: 'Embryo freezing', byUserId: it.frozenById, witnessId: EMB.find((x) => x !== it.frozenById) ?? EMB[0], at: istDateTime(it.frozenOn, '13:00'), reference: it.id });

  /* triggers on cycles that passed the trigger stage */
  for (const c of out.cycles) {
    const t = c.stages.find((s) => s.key === 'trigger' && s.status === 'Completed');
    if (t?.date) c.trigger = { drug: c.type === 'IUI' ? 'hCG (recombinant)' : c.protocol.includes('Antagonist') ? 'GnRH agonist trigger' : 'hCG (recombinant)', dose: c.type === 'IUI' ? '250 mcg SC' : '0.2 mg SC (as prescribed)', at: istDateTime(t.date, '21:00'), byUserId: 'USR-005', decidedById: c.consultantId };
  }

  /* IUI-day scenario: the IUI cycle had its trigger yesterday and insemination is booked today */
  const iui = out.cycles.find((c) => c.type === 'IUI' && c.status === 'Active');
  if (iui) {
    const y = addDays(today, -1);
    iui.stages = iui.stages.map((s) => (s.key === 'monitoring' || s.key === 'trigger' ? { ...s, status: 'Completed', date: y, responsibleUserId: iui.consultantId, pending: [] } : s.key === 'iui' ? { ...s, status: 'In Progress', pending: ['Sperm preparation', 'Insemination'] } : s));
    iui.currentStage = 'iui';
    iui.trigger = { drug: 'hCG (recombinant)', dose: '250 mcg SC', at: istDateTime(y, '21:00'), byUserId: 'USR-005', decidedById: iui.consultantId };
    for (const m of out.monitoring.filter((x) => x.cycleId === iui.id)) { m.reviewStatus = 'Reviewed'; m.reviewedById = iui.consultantId; m.clinicianDecision = m.clinicianDecision ?? 'Lead follicle mature — trigger tonight (demo)'; }
    const p = out.procedures.find((x) => x.cycleId === iui.id && x.type === 'IUI');
    if (p) { p.date = today; p.time = '11:00'; }
  }

  /* OPU-day scenario: the pick-up booked for today has just been completed — eggs are waiting to be graded */
  const opuCycle = out.cycles.find((c) => c.status === 'Active' && c.currentStage === 'opu' && out.procedures.some((p) => p.cycleId === c.id && p.type === 'OPU' && p.status === 'Scheduled' && p.date === today));
  const opu = opuCycle && out.procedures.find((p) => p.cycleId === opuCycle.id && p.type === 'OPU');
  if (opu) Object.assign(opu, { status: 'Completed', anaesthesia: 'IV sedation (propofol) — anaesthetist', folliclesAspirated: 11, oocytesRetrieved: 8, findings: 'Both ovaries accessible; 11 follicles aspirated under transvaginal ultrasound guidance.', notes: 'Uneventful pick-up; patient stable and shifted to recovery. Dish handed to embryology.', complications: 'None', consentVerified: true });

  /* the day-3 IVF cycle has its blastocyst-stage transfer booked */
  const d3 = out.cycles.find((c) => c.status === 'Active' && c.currentStage === 'development' && !out.procedures.some((p) => p.cycleId === c.id && p.type === 'Embryo Transfer'));
  const d3opu = d3 && out.procedures.find((p) => p.cycleId === d3.id && p.type === 'OPU');
  /* …and today's culture day is still to be recorded (the workbench shows “Record Day N” as the task due now) */
  if (d3 && d3opu) {
    const dayNow = diffDays(today, d3opu.date);
    for (const e of out.embryos.filter((x) => x.cycleId === d3.id && x.status === 'In Culture')) e.observations = e.observations.filter((o) => o.day < dayNow);
  }
  if (d3 && d3opu) out.procedures.push({ id: `PRC-${yy}-${pad(out.procedures.length + 900, 4)}`, type: 'Embryo Transfer', cycleId: d3.id, coupleId: d3.coupleId, patientId: d3.femaleId, date: addDays(d3opu.date, 5), time: '11:30', doctorId: d3.consultantId, status: 'Scheduled', findings: '', complications: '', notes: '', consentIds: [], consentVerified: false });

  /* tanks: capacity, LN2 history, alarms, maintenance */
  const levels: Record<string, number[]> = { 'TNK-A': [88, 84, 80, 95, 91, 87, 83, 79, 76, 72], 'TNK-B': [70, 64, 58, 52, 47, 43, 39, 35, 31, 28] };
  for (const t of out.cryoTanks) {
    t.capacityLitres = t.id === 'TNK-A' ? 47 : 35;
    t.refillThresholdPct = 35;
    const ls = levels[t.id] ?? [80];
    ls.forEach((lv, k) => out.ln2Log.push({ id: `LN2-${yy}-${pad(++ln2, 5)}`, tankId: t.id, at: istDateTime(addDays(today, -(ls.length - k) * 2), '08:30'), levelPct: lv, litresAdded: k > 0 && lv > ls[k - 1] ? 12 : 0, byUserId: EMB[k % 3], note: k > 0 && lv > ls[k - 1] ? 'Top-up from supply dewar' : 'Morning level check' }));
    t.ln2LevelPct = ls[ls.length - 1];
    const kinds: [TankMaintenance['kind'], number, boolean][] = [['Neck & lid inspection', t.id === 'TNK-A' ? -3 : 9, false], ['Physical inventory audit', 40, false], ['Sensor calibration', 120, false], ['Vacuum / insulation check', -20, true]];
    for (const [kind, d, done] of kinds) out.tankMaintenance.push({ id: `MNT-${yy}-${pad(++mnt, 4)}`, tankId: t.id, kind, due: addDays(today, d), status: done ? 'Done' : 'Scheduled', doneOn: done ? addDays(today, d + 1) : undefined, byUserId: done ? EMB[0] : undefined, findings: done ? 'Outer wall dry, no frosting; evaporation rate normal.' : undefined });
  }
  const b = out.cryoTanks.find((t) => t.id === 'TNK-B');
  if (b) out.tankAlarms.push({ id: `ALM-${yy}-${pad(++alm, 4)}`, tankId: 'TNK-B', raisedAt: istDateTime(today, '07:55'), type: 'Low LN2', severity: 'Critical', detail: `Level ${b.ln2LevelPct}% is below the 35% threshold.`, status: 'Open' });
  out.tankAlarms.push({ id: `ALM-${yy}-${pad(++alm, 4)}`, tankId: 'TNK-A', raisedAt: istDateTime(addDays(today, -9), '02:10'), type: 'Lid open', severity: 'Warning', detail: 'Lid sensor open for more than 3 minutes.', status: 'Resolved', acknowledgedById: EMB[1], acknowledgedAt: istDateTime(addDays(today, -9), '02:14'), resolvedById: EMB[1], resolvedAt: istDateTime(addDays(today, -9), '02:20'), action: 'Lid closed after night check; contents verified.' });

  /* renewal: the first item due within 60 days has a signed renewal consent (ready to renew & bill) */
  const due = out.cryoItems.filter((i) => i.status === 'Stored').sort((x, y) => x.storageValidTill.localeCompare(y.storageValidTill))[0];
  const tpl = out.consents.find((c) => c.coupleId === due?.coupleId) ?? out.consents[0];
  if (due && tpl) {
    if (due.storageValidTill > addDays(today, 60)) due.storageValidTill = addDays(today, 21);
    const c: Consent = { ...tpl, id: `CNS-${yy}-9001`, consentTypeId: 'CT-RENEW', coupleId: due.coupleId, cycleId: null, procedureId: null, status: 'Signed', signedOn: addDays(today, -3), verifiedById: null, verifiedOn: null, expiresOn: addDays(today, 362), documentName: null, version: 1, stage: undefined };
    out.consents.push(c);
  }
  /* lab-day consents already verified, so the walkthroughs reach the real step (missing consents still hard-stop elsewhere) */
  let cn = 9001;
  const ensure = (typeId: string, cyc: { id: string; coupleId: string } | undefined) => {
    if (!cyc || !tpl) return;
    if (out.consents.some((c) => c.coupleId === cyc.coupleId && c.consentTypeId === typeId && ['Verified', 'Signed'].includes(c.status))) return;
    out.consents.push({ ...tpl, id: `CNS-${yy}-${++cn}`, consentTypeId: typeId, coupleId: cyc.coupleId, cycleId: cyc.id, procedureId: null, status: 'Verified', signedOn: addDays(today, -6), verifiedById: 'USR-002', verifiedOn: addDays(today, -5), expiresOn: null, documentName: null, version: 1, stage: undefined });
  };
  const sel = out.cycles.find((c) => c.status === 'Active' && c.currentStage === 'selection');
  ensure('CT-CRYO', sel); ensure('CT-ET', sel);
  ensure('CT-CRYO', d3); ensure('CT-ET', d3);
  ensure('CT-IUI', iui);
  /* IUI day: the signed IUI consent was verified by the consultant this morning */
  for (const c of out.consents.filter((x) => iui && x.coupleId === iui.coupleId && x.consentTypeId === 'CT-IUI' && x.status === 'Signed')) Object.assign(c, { status: 'Verified', verifiedById: iui!.consultantId, verifiedOn: today });
  return { counters: { WIT: wit, LN2: ln2, ALM: alm, MNT: mnt } };
}
