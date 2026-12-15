/* Deterministic enrichment of the demo dataset for appointments, billing,
   packages and estimates. Everything is derived from existing records so the
   relationships stay consistent (couple → cycle → package → utilisation → invoice). */
import type { Dataset } from './seed';
import type { Appointment, Estimate, EstimateItem, Invoice, PackageAssignment, PackageUtilisation, Payment, ServiceItem } from '../types/entities';
import { PACKAGE_MASTER, SERVICES, SERVICE_BY_CODE } from './billingMasters';
import { DEFAULT_CONFIG } from '../services/config';
import { calcInvoice, deriveStatus } from '../services/billing/calc';
import { addDays, istDateTime } from '../utils/format';

const LEGACY_TO_TYPE: Record<string, string | undefined> = { 'Initial Consultation': 'AT-INIT', 'Follow-up': 'AT-FU', 'Fertility Assessment': 'AT-COUPLE', Ultrasound: 'AT-USG', 'Follicular Monitoring': 'AT-FOLL' };
const pad = (n: number, w: number) => String(n).padStart(w, '0');
const taxRate = (s: ServiceItem) => DEFAULT_CONFIG.taxes.find((t) => t.code === s.taxCode)?.rate ?? 0;
export const lineFor = (code: string, qty = 1): Invoice['lines'][number] => {
  const s = SERVICE_BY_CODE[code];
  const cat: Record<string, Invoice['lines'][number]['category']> = { Consultation: 'Consultation', Investigation: 'Investigation', Ultrasound: 'Procedure', Procedure: 'Procedure', Laboratory: 'Laboratory', Embryology: 'Laboratory', Cryostorage: 'Cryostorage', Medication: 'Medication', Consumables: 'Medication', Additional: 'Consultation' };
  return { description: s.name, category: cat[s.category], qty, rate: s.price, serviceCode: code, taxCode: s.taxCode, taxRate: taxRate(s) };
};

export function enrichBilling(out: Dataset, today: string) {
  const yy = today.slice(2, 4);
  const BILL = 'USR-012';
  const REC = 'USR-011';
  let inv = out.invoices.length, rcp = out.payments.length, pka = 0, pku = 0, alc = 0, rfd = 0, est = 0, apt = out.appointments.length;
  const nInv = () => `INV-${yy}-${pad(++inv, 4)}`;
  const nRcp = () => `RCP-${yy}-${pad(++rcp, 4)}`;
  out.services = SERVICES.map((s) => ({ ...s }));

  /* ---- package assignments from package invoices ---- */
  for (const i of out.invoices.filter((x) => x.packageId && x.cycleId)) {
    const cy = out.cycles.find((c) => c.id === i.cycleId)!;
    const pkg = PACKAGE_MASTER.find((p) => p.id === i.packageId) ?? PACKAGE_MASTER.find((p) => p.cycleType === cy.type)!;
    const id = `PKA-${yy}-${pad(++pka, 4)}`;
    const a: PackageAssignment = {
      id, packageId: pkg.id, packageName: pkg.name, coupleId: i.coupleId, cycleId: cy.id, assignedOn: i.date, validTill: addDays(i.date, pkg.validityDays ?? 180),
      status: cy.status === 'Completed' ? 'Closed' : cy.status === 'Cancelled' ? 'Cancelled' : cy.status === 'On Hold' ? 'On Hold' : 'Active',
      price: pkg.price, items: (pkg.items ?? []).map((x) => ({ ...x })), excluded: [...(pkg.excluded ?? [])],
      milestones: (pkg.milestones ?? []).map((m) => ({ ...m, amount: Math.round((pkg.price * m.pct) / 100) })), invoiceId: i.id, assignedById: BILL,
      history: [{ at: istDateTime(i.date, '11:00'), byUserId: BILL, action: 'Assigned', note: `${pkg.name} for ${cy.id}` }],
      cancelReason: cy.status === 'Cancelled' ? cy.cancelReason : undefined,
    };
    i.packageAssignmentId = id;
    i.source = 'Package';
    i.sourceId = id;
    i.lines[0] = { ...i.lines[0], serviceCode: undefined, description: pkg.name };
    out.packageAssignments.push(a);
    const use = (serviceCode: string, sourceType: PackageUtilisation['sourceType'], sourceId: string, date: string) => {
      const item = a.items.find((x) => x.serviceCode === serviceCode);
      if (!item) return false;
      const used = out.packageUtilisation.filter((u) => u.assignmentId === id && u.serviceCode === serviceCode && u.status === 'Utilised').reduce((s, u) => s + u.qty, 0);
      if (used >= item.qty) return false;
      out.packageUtilisation.push({ id: `PKU-${yy}-${pad(++pku, 5)}`, assignmentId: id, serviceCode, qty: 1, date, sourceType, sourceId, cycleId: cy.id, byUserId: BILL, status: 'Utilised' });
      return true;
    };
    for (const m of out.monitoring.filter((x) => x.cycleId === cy.id)) use('SRV-USG-002', 'Monitoring', m.id, m.date);
    for (const p of out.procedures.filter((x) => x.cycleId === cy.id && x.status === 'Completed')) use(p.type === 'OPU' ? 'SRV-PRC-001' : p.type === 'IUI' ? 'SRV-PRC-005' : p.type === 'Frozen Embryo Transfer' ? 'SRV-PRC-003' : 'SRV-PRC-002', 'Procedure', p.id, p.date);
    const st = (k: string) => cy.stages.find((s) => s.key === k)?.status === 'Completed';
    if (st('fertilisation')) use(cy.type === 'ICSI' ? 'SRV-LAB-002' : 'SRV-LAB-001', 'Laboratory', `${cy.id}-FERT`, cy.stages.find((s) => s.key === 'fertilisation')!.date ?? i.date);
    if (st('development')) use('SRV-LAB-003', 'Laboratory', `${cy.id}-CULT`, cy.stages.find((s) => s.key === 'development')!.date ?? i.date);
    if (st('thaw')) use('SRV-CRY-002', 'Laboratory', `${cy.id}-THAW`, cy.stages.find((s) => s.key === 'thaw')!.date ?? i.date);
    for (const s of out.semenSamples.filter((x) => x.cycleId === cy.id && (x.status === 'Prepared' || x.status === 'Used'))) use('SRV-LAB-005', 'Laboratory', s.id, s.collectedAt.slice(0, 10));
  }
  // Boundary demo data: one package expiring in 2 days, one already expired but still marked Active
  const act = out.packageAssignments.filter((a) => a.status === 'Active');
  if (act[0]) { act[0].validTill = addDays(today, 2); act[0].history.push({ at: istDateTime(today, '08:00'), byUserId: BILL, action: 'Validity note', note: 'Expires in 2 days (demo boundary case)' }); }
  if (act[1]) { act[1].validTill = addDays(today, -3); act[1].history.push({ at: istDateTime(today, '08:00'), byUserId: BILL, action: 'Validity note', note: 'Validity ended 3 days ago — extension or closure required (demo)' }); }

  /* ---- appointments: type, fee, coverage, lifecycle ---- */
  const workup = new Map(out.invoices.filter((i) => !i.packageId && !i.cycleId).map((i) => [i.coupleId, i]));
  const live = (a: PackageAssignment, date: string) => a.status === 'Active' && date <= a.validTill;
  // Latest-booked waiting patient arrived most recently.
  const waitRank = new Map(out.appointments.filter((a) => a.status === 'Arrived' && a.date === today).sort((x, y) => y.time.localeCompare(x.time)).map((a, i) => [a.id, i + 1]));
  for (const a of out.appointments) {
    const typeId = LEGACY_TO_TYPE[a.type];
    const t = DEFAULT_CONFIG.appointmentTypes.find((x) => x.id === typeId);
    a.typeId = typeId;
    a.department = t?.department ?? (['OPU', 'Embryo Transfer', 'IUI', 'Other Procedure'].includes(a.type) ? 'Procedure Theatre' : 'Laboratory');
    a.attendees = t?.attendees ?? 'Female';
    a.context = t?.context ?? (a.type === 'Blood Investigation' ? 'Investigation-related' : 'Procedure-related');
    a.history = [{ at: a.createdAt, byUserId: REC, from: null, to: 'Scheduled', note: 'Booked' }];
    if (a.status !== 'Scheduled') a.history.push({ at: istDateTime(a.date, a.time), byUserId: REC, from: 'Scheduled', to: a.status });
    if (a.status === 'Arrived' || a.status === 'In Consultation' || a.status === 'Completed') a.checkedInAt = istDateTime(a.date, a.time);
    // Patients waiting today arrived a little while ago (not hours ago when the demo is opened late in the day).
    if (a.status === 'Arrived' && a.date === today) {
      const off = (14 + (waitRank.get(a.id) ?? 1) * 9) * 60000;
      const booked = Date.parse(istDateTime(a.date, a.time)) - 12 * 60000;
      a.checkedInAt = new Date(Math.min(Date.now() - off, Math.max(Date.now() - 60 * 60000 - off, booked))).toISOString();
    }
    a.notification = 'Sent';
    if (!t?.serviceCode) { a.feeStatus = 'Not applicable'; continue; }
    const svc = SERVICE_BY_CODE[t.serviceCode];
    a.serviceCode = svc.code;
    a.fee = svc.price;
    if (a.status === 'Cancelled') { a.feeStatus = 'Not applicable'; continue; }
    const pk = a.cycleId ? out.packageAssignments.find((p) => p.cycleId === a.cycleId && live(p, a.date) && p.items.some((x) => x.serviceCode === svc.code)) : undefined;
    if (pk) {
      const already = out.packageUtilisation.some((u) => u.assignmentId === pk.id && u.sourceType === 'Monitoring' && svc.code === 'SRV-USG-002' && u.date === a.date);
      const item = pk.items.find((x) => x.serviceCode === svc.code)!;
      const used = out.packageUtilisation.filter((u) => u.assignmentId === pk.id && u.serviceCode === svc.code && u.status === 'Utilised').length;
      if (already || used < item.qty) {
        if (!already) out.packageUtilisation.push({ id: `PKU-${yy}-${pad(++pku, 5)}`, assignmentId: pk.id, serviceCode: svc.code, qty: 1, date: a.date, sourceType: 'Appointment', sourceId: a.id, cycleId: a.cycleId, byUserId: REC, status: 'Utilised' });
        a.feeStatus = 'Package covered';
        a.packageAssignmentId = pk.id;
        continue;
      }
    }
    const w = workup.get(a.coupleId);
    if (w && (a.type === 'Initial Consultation' || a.type === 'Fertility Assessment' || a.type === 'Ultrasound') && a.date <= addDays(w.date, 3)) {
      a.invoiceId = w.id;
      a.feeStatus = w.status === 'Paid' ? 'Paid' : 'Payment pending';
      continue;
    }
    if (a.status === 'Completed' || a.status === 'Arrived' || a.status === 'In Consultation') {
      const id = nInv();
      out.invoices.push({ id, coupleId: a.coupleId, cycleId: a.cycleId, packageId: null, patientId: a.patientId, date: a.date, lines: [lineFor(svc.code)], discount: 0, status: 'Paid', createdById: BILL, source: 'Appointment', sourceId: a.id, dueDate: a.date });
      out.payments.push({ id: nRcp(), invoiceId: id, coupleId: a.coupleId, date: a.date, time: a.time, amount: svc.price, mode: (['UPI', 'Card', 'Cash'] as const)[apt++ % 3], reference: `DEMO-TXN-${pad(40000 + apt, 5)}`, receivedById: REC });
      a.invoiceId = id;
      a.feeStatus = 'Paid';
    } else a.feeStatus = 'Payment pending';
  }
  // Today: some booked → confirmed, some checked-in → waiting (queue)
  out.appointments.filter((a) => a.date >= today && a.date <= addDays(today, 1) && a.status === 'Scheduled').forEach((a, k) => {
    if (k % 2 === 0) { a.status = 'Confirmed'; a.history!.push({ at: istDateTime(addDays(a.date, -1), '17:00'), byUserId: REC, from: 'Scheduled', to: 'Confirmed', note: 'Confirmed by phone' }); }
  });
  out.appointments.filter((a) => a.date === today && a.status === 'Arrived').forEach((a, k) => {
    if (k % 2 === 1) { a.status = 'Waiting'; a.history!.push({ at: istDateTime(today, a.time), byUserId: REC, from: 'Arrived', to: 'Waiting', note: 'Added to the waiting queue' }); }
  });

  /* ---- advances, allocation, pending refund ---- */
  const c21 = out.couples[20];
  out.payments.push({ id: nRcp(), invoiceId: '', coupleId: c21.id, date: addDays(today, -2), time: '11:10', amount: 20000, mode: 'UPI', reference: 'DEMO-ADV-20210', receivedById: BILL, advance: true, note: 'Advance at initial consultation' });
  const c20 = out.couples[19];
  const w20 = workup.get(c20.id);
  if (w20) {
    const pid = nRcp();
    out.payments.push({ id: pid, invoiceId: '', coupleId: c20.id, date: addDays(today, -6), time: '10:40', amount: 5000, mode: 'Cash', reference: 'CASH', receivedById: BILL, advance: true, note: 'Advance' });
    out.allocations.push({ id: `ALC-${yy}-${pad(++alc, 4)}`, paymentId: pid, invoiceId: w20.id, coupleId: c20.id, amount: 3000, at: istDateTime(addDays(today, -5), '12:00'), byUserId: BILL });
  }
  // Appointment cancelled after payment → refund awaiting approval
  {
    const c = out.couples[7];
    const id = `APT-${yy}-${pad(out.appointments.length + 900, 5)}`;
    const invId = nInv();
    const pid = nRcp();
    out.invoices.push({ id: invId, coupleId: c.id, cycleId: null, packageId: null, patientId: c.femaleId, date: addDays(today, -3), lines: [lineFor('SRV-CON-003')], discount: 0, status: 'Refund Pending', createdById: REC, source: 'Appointment', sourceId: id, dueDate: addDays(today, -3) });
    out.payments.push({ id: pid, invoiceId: invId, coupleId: c.id, date: addDays(today, -3), time: '16:20', amount: 2500, mode: 'Card', reference: 'DEMO-CARD-88421', receivedById: REC });
    out.appointments.push({ id, coupleId: c.id, patientId: c.femaleId, cycleId: null, type: 'Follow-up', typeId: 'AT-REVIEW', department: 'Reproductive Medicine', attendees: 'Female', context: 'Follow-up', date: addDays(today, 2), time: '11:00', durationMin: 15, doctorId: 'USR-002', resource: 'OPD', status: 'Cancelled', remarks: 'Patient travelling', createdAt: istDateTime(addDays(today, -3), '16:00'), fee: 2500, serviceCode: 'SRV-CON-003', feeStatus: 'Paid', invoiceId: invId, cancelReason: 'Patient travelling – will rebook', cancelledBy: REC, cancelledByKind: 'Patient', cancelledAt: istDateTime(addDays(today, -1), '10:00'), notification: 'Sent', history: [{ at: istDateTime(addDays(today, -3), '16:00'), byUserId: REC, from: null, to: 'Scheduled' }, { at: istDateTime(addDays(today, -1), '10:00'), byUserId: REC, from: 'Scheduled', to: 'Cancelled', note: 'Cancelled by patient more than 24 h before — full refund per policy' }] });
    out.refunds.push({ id: `RFD-${yy}-${pad(++rfd, 4)}`, paymentId: pid, invoiceId: invId, coupleId: c.id, amount: 2500, reason: 'Appointment cancelled by patient > 24 h before (policy: full refund)', source: 'Appointment', sourceId: id, status: 'Pending Approval', requestedById: REC, requestedAt: istDateTime(addDays(today, -1), '10:05') });
  }

  /* ---- estimates ---- */
  const item = (code: string, qty: number, kind: EstimateItem['kind'] = 'Included', o: Partial<EstimateItem> = {}): EstimateItem => { const s = SERVICE_BY_CODE[code]; return { serviceCode: code, qty, unitPrice: s.price, discount: 0, taxRate: taxRate(s), kind, include: kind !== 'Optional' ? true : !!o.include, ...o }; };
  const itemised = () => [item('SRV-CON-001', 1), item('SRV-INV-002', 1), item('SRV-USG-002', 5, 'Included', { qtyMin: 4, qtyMax: 7 }), item('SRV-PRC-001', 1), item('SRV-PRC-004', 1), item('SRV-LAB-002', 1), item('SRV-PRC-002', 1), item('SRV-MED-001', 1, 'Included', { qtyMin: 1, qtyMax: 1 }), item('SRV-CRY-001', 1, 'Optional', { include: false }), item('SRV-CRY-003', 1, 'Conditional', { condition: 'Only if surplus embryos are frozen' })];
  const pkgItems = (pid: string) => { const p = PACKAGE_MASTER.find((x) => x.id === pid)!; return [...(p.items ?? []).map((x) => item(x.serviceCode, x.qty, 'Included', { packageCovered: true })), item('SRV-PRC-004', 1), item('SRV-MED-001', 1), item('SRV-CRY-001', 1, 'Optional')]; };
  const mk = (ci: number, o: Partial<Estimate> & Pick<Estimate, 'status' | 'method' | 'treatmentType'>, ago: number): Estimate => {
    const c = out.couples[ci];
    const id = `EST-${yy}-${pad(++est, 4)}`;
    const created = addDays(today, -ago);
    const cy = out.cycles.find((x) => x.coupleId === c.id && (x.status === 'Active' || x.status === 'Planned'));
    return { id, rootId: id, version: 1, coupleId: c.id, cycleId: cy?.id ?? null, doctorId: c.consultantId, packageId: null, packagePrice: null, items: itemised(), overallDiscount: 0, createdAt: istDateTime(created, '12:00'), createdById: BILL, generatedAt: o.status === 'Draft' ? undefined : istDateTime(created, '12:30'), validTill: o.status === 'Draft' ? null : addDays(created, 30), ...o };
  };
  const ES: Estimate[] = [
    mk(19, { status: 'Draft', method: 'Itemised', treatmentType: 'IVF with ICSI' }, 0),
    mk(20, { status: 'Generated', method: 'Package', treatmentType: 'IVF with ICSI', packageId: 'PKG-ICSI', packagePrice: 175000, items: pkgItems('PKG-ICSI') }, 1),
    mk(21, { status: 'Shared', method: 'Itemised', treatmentType: 'IVF with ICSI', sharedVia: ['WhatsApp (simulated)'] }, 4),
    mk(22, { status: 'Accepted', method: 'Package', treatmentType: 'IVF with Embryo Freezing', packageId: 'PKG-IVFF', packagePrice: 210000, items: pkgItems('PKG-IVFF'), acknowledgement: { by: 'Both partners', date: addDays(today, -2), decision: 'Accepted', remarks: 'Will proceed next cycle' } }, 6),
    mk(23, { status: 'Rejected', method: 'Itemised', treatmentType: 'IVF', acknowledgement: { by: 'Female partner', date: addDays(today, -8), decision: 'Rejected', remarks: 'Seeking second opinion' } }, 12),
    mk(24, { status: 'Expired', method: 'Package', treatmentType: 'Frozen Embryo Transfer', packageId: 'PKG-FET', packagePrice: 65000, items: pkgItems('PKG-FET') }, 45),
  ];
  ES[5].validTill = addDays(today, -15);
  // Revised family: v1 Revised → v2 Generated
  const v1 = mk(18, { status: 'Revised', method: 'Itemised', treatmentType: 'IVF' }, 10);
  const v2: Estimate = { ...v1, id: `EST-${yy}-${pad(++est, 4)}`, version: 2, status: 'Generated', items: [...itemised().filter((i) => i.serviceCode !== 'SRV-MED-001'), item('SRV-MED-001', 1, 'Included', { qtyMin: 1, qtyMax: 1, unitPrice: 55000 })], revisionReason: 'Medication estimate updated after protocol change', createdAt: istDateTime(addDays(today, -3), '15:00'), generatedAt: istDateTime(addDays(today, -3), '15:10'), validTill: addDays(today, 27) };
  v1.supersededBy = v2.id;
  ES.push(v1, v2);
  // Converted: accepted estimate converted to invoice for an active ICSI cycle
  const icsi = out.cycles.find((c) => c.type === 'ICSI' && c.status === 'Active');
  if (icsi) {
    const ci = out.couples.findIndex((c) => c.id === icsi.coupleId);
    const e = mk(ci, { status: 'Converted to Invoice', method: 'Itemised', treatmentType: 'IVF with ICSI', items: [item('SRV-MED-001', 1, 'Included', { qtyMin: 1, qtyMax: 1 }), item('SRV-PRC-004', 1), item('SRV-CNS-001', 1)], acknowledgement: { by: 'Both partners', date: addDays(today, -9), decision: 'Accepted', remarks: 'Excluded items accepted' } }, 10);
    e.cycleId = icsi.id;
    const invId = nInv();
    out.invoices.push({ id: invId, coupleId: icsi.coupleId, cycleId: icsi.id, packageId: null, date: addDays(today, -8), lines: [lineFor('SRV-MED-001'), lineFor('SRV-PRC-004')], discount: 0, status: 'Issued', createdById: BILL, source: 'Estimate', sourceId: e.id, estimateId: e.id, dueDate: addDays(today, 7) });
    e.convertedInvoiceId = invId; e.convertedById = BILL; e.convertedAt = istDateTime(addDays(today, -8), '10:00');
    ES.push(e);
  }
  out.estimates.push(...ES);

  /* ---- statuses & due dates from the central engine ---- */
  for (const i of out.invoices) {
    i.dueDate ??= addDays(i.date, DEFAULT_CONFIG.billingRules.invoiceDueDays);
    i.patientId ??= out.couples.find((c) => c.id === i.coupleId)?.femaleId ?? null;
    const calc = calcInvoice(i, out.payments as Payment[], out.allocations, out.refunds);
    i.status = deriveStatus(i, calc, today);
  }
  return { counters: { INV: inv, RCP: rcp, PKA: pka, PKU: pku, ALC: alc, RFD: rfd, EST: est, APT: out.appointments.length + 900 } };
}
export type { Appointment };
