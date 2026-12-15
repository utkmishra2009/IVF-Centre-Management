/* ==========================================================================
   Demo data consistency checker. Read-only: it reports problems and
   suggests corrections, but never modifies or fabricates clinical records.
   ========================================================================== */
import { db } from '../data/db';

export interface Issue {
  record: string;
  description: string;
  suggestion: string;
}
export interface CheckResult {
  id: string;
  title: string;
  status: 'pass' | 'error';
  checked: number;
  issues: Issue[];
}

export async function runValidation(): Promise<CheckResult[]> {
  const [patients, couples, cycles, procedures, oocytes, embryos, cryoItems, moves, invoices, samples] = await Promise.all([
    db.patients.toArray(),
    db.couples.toArray(),
    db.cycles.toArray(),
    db.procedures.toArray(),
    db.oocytes.toArray(),
    db.embryos.toArray(),
    db.cryoItems.toArray(),
    db.cryoMovements.toArray(),
    db.invoices.toArray(),
    db.semenSamples.toArray(),
  ]);
  const P = new Map(patients.map((p) => [p.id, p]));
  const C = new Map(couples.map((c) => [c.id, c]));
  const Y = new Map(cycles.map((c) => [c.id, c]));
  const O = new Map(oocytes.map((o) => [o.id, o]));
  const E = new Map(embryos.map((e) => [e.id, e]));
  const S = new Map(samples.map((s) => [s.id, s]));
  const I = new Map(cryoItems.map((i) => [i.id, i]));
  const results: CheckResult[] = [];
  const check = (id: string, title: string, checked: number, issues: Issue[]) => results.push({ id, title, status: issues.length ? 'error' : 'pass', checked, issues });

  check('V01', 'Embryos have a valid parent oocyte', embryos.length,
    embryos.filter((e) => !O.has(e.oocyteId)).map((e) => ({ record: e.id, description: `Source oocyte ${e.oocyteId} not found`, suggestion: 'Link the embryo to its recorded oocyte, or investigate the laboratory record.' })));

  check('V02', 'Embryos belong to a valid treatment cycle', embryos.length,
    embryos.filter((e) => !Y.has(e.cycleId) || Y.get(e.cycleId)!.coupleId !== e.coupleId).map((e) => ({ record: e.id, description: `Cycle ${e.cycleId} missing or belongs to a different couple`, suggestion: 'Correct the cycle link through an authorised amendment.' })));

  check('V03', 'Fertilisation records exist for every embryo', embryos.length,
    embryos.filter((e) => { const o = O.get(e.oocyteId); return o && (o.fertilisationResult !== '2PN' || !o.fertilisationMethod); }).map((e) => ({ record: e.id, description: `Oocyte ${e.oocyteId} has no normal (2PN) fertilisation record`, suggestion: 'Record the fertilisation assessment on the source oocyte.' })));

  check('V04', 'Cryostorage items reference real biological material', cryoItems.length,
    cryoItems.flatMap((i) => i.materialIds.filter((m) => !(i.materialType === 'Embryo' ? E.has(m) : i.materialType === 'Oocyte' ? O.has(m) : S.has(m))).map((m) => ({ record: i.id, description: `${i.materialType} ${m} not found`, suggestion: 'Reconcile the storage label against laboratory records with a witness.' }))));

  const idCount = new Map<string, number>();
  [...patients.map((p) => p.id), ...embryos.map((e) => e.id)].forEach((id) => idCount.set(id, (idCount.get(id) ?? 0) + 1));
  const dupPatients = patients.filter((p, i) => patients.findIndex((q) => q.phone === p.phone && q.dob === p.dob && q.lastName === p.lastName) !== i);
  check('V05', 'No duplicate patient or embryo identifiers / registrations', patients.length + embryos.length, [
    ...[...idCount].filter(([, n]) => n > 1).map(([id]) => ({ record: id, description: 'Identifier used more than once', suggestion: 'Assign a new identifier and merge references.' })),
    ...dupPatients.map((p) => ({ record: p.id, description: 'Same name, date of birth and phone as another patient', suggestion: 'Review for duplicate registration and link records.' })),
  ]);

  check('V06', 'Procedures are linked to patient, couple and cycle', procedures.length,
    procedures.filter((p) => !P.has(p.patientId) || !C.has(p.coupleId) || !Y.has(p.cycleId)).map((p) => ({ record: p.id, description: 'Missing patient, couple or cycle link', suggestion: 'Link the procedure to the correct cycle.' })));

  check('V07', 'Cycles have consistent couple and partner links', cycles.length,
    cycles.filter((y) => { const c = C.get(y.coupleId); return !c || c.femaleId !== y.femaleId || c.maleId !== y.maleId; }).map((y) => ({ record: y.id, description: 'Partner IDs do not match the couple record', suggestion: 'Correct the cycle partners to match the couple.' })));

  const dispIssues: Issue[] = [];
  embryos.forEach((e) => {
    const stored = cryoItems.find((i) => i.materialIds.includes(e.id));
    if (e.status === 'Frozen' && stored?.status !== 'Stored') dispIssues.push({ record: e.id, description: 'Embryo marked Frozen but no stored cryostorage item', suggestion: 'Record the freezing location or correct the embryo status.' });
    if (e.status !== 'Frozen' && stored?.status === 'Stored') dispIssues.push({ record: e.id, description: `Embryo is ${e.status} but its storage item is still Stored`, suggestion: 'Record the thaw / disposal movement.' });
    if (['Transferred', 'Frozen', 'Discarded'].includes(e.status) && !e.dispositions.some((d) => d.type === (e.status === 'Frozen' ? 'Frozen' : e.status))) dispIssues.push({ record: e.id, description: `Status ${e.status} has no matching disposition record`, suggestion: 'Record an authorised disposition.' });
    e.dispositions.forEach((d) => { if (!d.authorisedById) dispIssues.push({ record: e.id, description: `${d.type} disposition without authorisation`, suggestion: 'Obtain authorisation.' }); });
  });
  check('V08', 'Embryo dispositions are complete and authorised', embryos.length, dispIssues);

  const posKey = (l: { tankId: string; canister: number; goblet: number; position: number }) => `${l.tankId}/C${l.canister}/G${l.goblet}/P${l.position}`;
  const occupied = new Map<string, string>();
  const moveIssues: Issue[] = [];
  cryoItems.filter((i) => i.status === 'Stored').forEach((i) => {
    const k = posKey(i.location);
    if (occupied.has(k)) moveIssues.push({ record: i.id, description: `Shares position ${k} with ${occupied.get(k)}`, suggestion: 'Physically verify and record a corrective move.' });
    occupied.set(k, i.id);
  });
  moves.filter((m) => !I.has(m.itemId)).forEach((m) => moveIssues.push({ record: m.id, description: `Movement refers to unknown item ${m.itemId}`, suggestion: 'Investigate the movement log.' }));
  check('V09', 'Cryostorage positions and movements are valid', cryoItems.length + moves.length, moveIssues);

  const countIssues: Issue[] = [];
  cycles.forEach((y) => {
    const frozen = embryos.filter((e) => e.cycleId === y.id && e.status === 'Frozen').length;
    const stored = cryoItems.filter((i) => i.cycleId === y.id && i.materialType === 'Embryo' && i.status === 'Stored').reduce((a, i) => a + i.materialIds.length, 0);
    if (frozen !== stored) countIssues.push({ record: y.id, description: `${frozen} embryos marked Frozen but ${stored} embryos in storage`, suggestion: 'Reconcile laboratory and cryostorage records.' });
    const opu = procedures.find((p) => p.cycleId === y.id && p.type === 'OPU' && p.status === 'Completed');
    const n = oocytes.filter((o) => o.cycleId === y.id).length;
    const awaitingGrading = n === 0 && y.status === 'Active' && y.stages.some((s) => s.key === 'opu' && s.status !== 'Completed');
    if (opu && opu.oocytesRetrieved !== undefined && opu.oocytesRetrieved !== n && !awaitingGrading) countIssues.push({ record: y.id, description: `OPU recorded ${opu.oocytesRetrieved} oocytes but ${n} oocyte records exist`, suggestion: 'Reconcile the OPU note with the oocyte records.' });
  });
  check('V10', 'Embryo and oocyte inventory counts are consistent', cycles.length, countIssues);

  check('V11', 'Invoices are linked to valid couples and cycles', invoices.length,
    invoices.filter((i) => !C.has(i.coupleId) || (i.cycleId && Y.get(i.cycleId)?.coupleId !== i.coupleId)).map((i) => ({ record: i.id, description: 'Invoice couple / cycle link invalid', suggestion: 'Re-link the invoice to the correct couple.' })));

  check('V12', 'Patients and couples are linked both ways', couples.length,
    couples.filter((c) => P.get(c.femaleId)?.coupleId !== c.id || P.get(c.maleId)?.coupleId !== c.id).map((c) => ({ record: c.id, description: 'Partner record does not point back to this couple', suggestion: 'Correct the partner’s couple link.' })));

  return results;
}
