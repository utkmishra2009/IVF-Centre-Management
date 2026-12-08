/* ==========================================================================
   IVF package engine — a package is a set of services with quantities,
   exclusions, validity, milestones and a refund policy; NOT a discount.
   The assignment keeps a snapshot, so later price changes never alter an
   assigned package.
   ========================================================================== */
import { db } from '../../data/db';
import { can, type Action } from '../../config/permissions';
import { getActor, nextId, writeAudit } from '../repository';
import { emitAction } from '../workflows';
import { getConfig } from '../config';
import { createInvoiceInternal, invoiceCalc, requestRefund, refundable } from './service';
import { r2 } from './calc';
import { addDays, diffDays, nowISO, todayIST } from '../../utils/format';
import type { PackageAssignment, PackageUtilisation } from '../../types/entities';

const need = (a: Action) => {
  if (!can(getActor().roleId, a)) throw new Error('Your current role is not permitted to perform this action.');
};

export function effectiveStatus(a: PackageAssignment, today = todayIST()): PackageAssignment['status'] {
  return a.status === 'Active' && a.validTill < today ? 'Expired' : a.status;
}

export interface ItemUse { serviceCode: string; allowed: number; used: number; remaining: number }
export async function utilisationOf(a: PackageAssignment): Promise<{ items: ItemUse[]; records: PackageUtilisation[]; pct: number }> {
  const records = (await db.packageUtilisation.where('assignmentId').equals(a.id).toArray()).sort((x, y) => x.date.localeCompare(y.date));
  const items = a.items.map((i) => {
    const used = records.filter((r) => r.serviceCode === i.serviceCode && r.status === 'Utilised').reduce((s, r) => s + r.qty, 0);
    return { serviceCode: i.serviceCode, allowed: i.qty, used, remaining: Math.max(0, i.qty - used) };
  });
  const total = items.reduce((s, i) => s + i.allowed, 0);
  return { items, records, pct: total ? Math.round((items.reduce((s, i) => s + i.used, 0) / total) * 100) : 0 };
}

export type Coverage =
  | { covered: true; assignment: PackageAssignment; remaining: number }
  | { covered: false; reason: string; kind: 'none' | 'excluded' | 'not-included' | 'exhausted' | 'expired' | 'inactive'; assignment?: PackageAssignment };

/** Is a service covered by an active package for this couple (and cycle)? */
export async function coverage(coupleId: string, serviceCode: string, date = todayIST(), cycleId?: string | null): Promise<Coverage> {
  const all = await db.packageAssignments.where('coupleId').equals(coupleId).toArray();
  if (!all.length) return { covered: false, kind: 'none', reason: 'No package is assigned to this couple.' };
  const candidates = all.filter((a) => !cycleId || !a.cycleId || a.cycleId === cycleId).sort((a, b) => (a.cycleId === cycleId ? -1 : 0) - (b.cycleId === cycleId ? -1 : 0) || a.validTill.localeCompare(b.validTill));
  let last: Coverage = { covered: false, kind: 'none', reason: 'No package applies to this treatment cycle.' };
  for (const a of candidates) {
    const item = a.items.find((i) => i.serviceCode === serviceCode);
    if (a.excluded.includes(serviceCode)) { last = { covered: false, kind: 'excluded', reason: `Excluded from ${a.packageName} — chargeable separately.`, assignment: a }; continue; }
    if (!item) { if (last.kind === 'none') last = { covered: false, kind: 'not-included', reason: `Not included in ${a.packageName}.`, assignment: a }; continue; }
    if (a.status !== 'Active') { last = { covered: false, kind: 'inactive', reason: `${a.packageName} is ${a.status}.`, assignment: a }; continue; }
    if (date > a.validTill) { last = { covered: false, kind: 'expired', reason: `${a.packageName} expired on ${a.validTill}.`, assignment: a }; continue; }
    const { items } = await utilisationOf(a);
    const rem = items.find((i) => i.serviceCode === serviceCode)!.remaining;
    if (rem <= 0) { last = { covered: false, kind: 'exhausted', reason: `All ${item.qty} included ${item.qty === 1 ? 'unit is' : 'units are'} used in ${a.packageName}.`, assignment: a }; continue; }
    return { covered: true, assignment: a, remaining: rem };
  }
  return last;
}

export async function utilise(assignmentId: string, serviceCode: string, sourceType: PackageUtilisation['sourceType'], sourceId: string, date = todayIST()): Promise<string> {
  const a = await db.packageAssignments.get(assignmentId);
  if (!a) throw new Error('Package assignment not found.');
  if (a.status !== 'Active') throw new Error(`${a.packageName} is ${a.status}; services cannot be utilised.`);
  if (date > a.validTill) throw new Error(`${a.packageName} expired on ${a.validTill} — extend it (with approval) or charge the service.`);
  const item = a.items.find((i) => i.serviceCode === serviceCode);
  if (!item) throw new Error(`This service is not included in ${a.packageName}.`);
  const dup = (await db.packageUtilisation.where('sourceId').equals(sourceId).toArray()).find((u) => u.serviceCode === serviceCode && u.status === 'Utilised');
  if (dup) throw new Error(`Already utilised for ${sourceId} (${dup.id}) — duplicate utilisation blocked.`);
  const { items } = await utilisationOf(a);
  if (items.find((i) => i.serviceCode === serviceCode)!.remaining <= 0) throw new Error(`Quantity exhausted: all ${item.qty} included units are used.`);
  const id = await nextId('PKU', 5);
  await db.packageUtilisation.add({ id, assignmentId, serviceCode, qty: 1, date, sourceType, sourceId, cycleId: a.cycleId, byUserId: getActor().userId, status: 'Utilised' });
  await writeAudit('Package', assignmentId, 'Utilised', `${serviceCode} for ${sourceType} ${sourceId}`);
  return id;
}

export async function reverseUtilisation(sourceId: string, reason: string): Promise<number> {
  const rows = (await db.packageUtilisation.where('sourceId').equals(sourceId).toArray()).filter((u) => u.status === 'Utilised');
  for (const u of rows) {
    await db.packageUtilisation.update(u.id, { status: 'Reversed' });
    await writeAudit('Package', u.assignmentId, 'Utilisation reversed', `${u.serviceCode} for ${sourceId}: ${reason}`);
  }
  return rows.length;
}

export async function assignPackage(i: { coupleId: string; cycleId: string | null; packageId: string; allowDuplicate?: boolean }): Promise<{ assignmentId: string; invoiceId: string }> {
  need('billing.invoice');
  const [couple, pkg] = await Promise.all([db.couples.get(i.coupleId), db.packages.get(i.packageId)]);
  if (!couple) throw new Error('Select a couple.');
  if (!pkg) throw new Error('Package not found.');
  if (!pkg.active) throw new Error(`${pkg.name} is cancelled / inactive and cannot be assigned.`);
  if (i.cycleId) {
    const cy = await db.cycles.get(i.cycleId);
    if (!cy || cy.coupleId !== i.coupleId) throw new Error(`Cycle ${i.cycleId} does not belong to couple ${i.coupleId} — incorrect association.`);
    if (pkg.category !== 'Assessment' && pkg.cycleType !== cy.type && !(pkg.category === 'IVF + Freezing' && (cy.type === 'IVF' || cy.type === 'ICSI'))) throw new Error(`${pkg.name} is for ${pkg.cycleType} cycles; ${cy.id} is ${cy.type} — incorrect cycle.`);
    if (cy.status === 'Cancelled' || cy.status === 'Completed') throw new Error(`Cycle ${cy.id} is ${cy.status}.`);
  } else if (pkg.category !== 'Assessment') throw new Error('Select the treatment cycle this package is for.');
  const existing = (await db.packageAssignments.where('coupleId').equals(i.coupleId).toArray()).filter((a) => (a.cycleId ?? null) === (i.cycleId ?? null) && (a.status === 'Active' || a.status === 'On Hold'));
  if (existing.length && !(i.allowDuplicate && getConfig().billingRules.allowMultiplePackagesPerCycle)) throw new Error(`${existing[0].packageName} (${existing[0].id}) is already assigned to ${i.cycleId ?? 'this couple'} — duplicate package assignment blocked.`);
  const id = await nextId('PKA');
  const a: PackageAssignment = {
    id, packageId: pkg.id, packageName: pkg.name, coupleId: i.coupleId, cycleId: i.cycleId, assignedOn: todayIST(), validTill: addDays(todayIST(), pkg.validityDays ?? 180), status: 'Active', price: pkg.price,
    items: (pkg.items ?? []).map((x) => ({ ...x })), excluded: [...(pkg.excluded ?? [])], milestones: (pkg.milestones ?? []).map((m) => ({ ...m, amount: Math.round((pkg.price * m.pct) / 100) })), invoiceId: null, assignedById: getActor().userId,
    history: [{ at: nowISO(), byUserId: getActor().userId, action: 'Assigned', note: `${pkg.name} at ₹${pkg.price.toLocaleString('en-IN')}` }],
  };
  await db.packageAssignments.add(a);
  // Package invoice — one line at the package price (snapshot)
  const svc = (await db.services.toArray()).find((s) => s.active) ?? null;
  if (!svc) throw new Error('Service catalogue is empty.');
  const invoiceId = await createInvoiceInternal({ coupleId: i.coupleId, cycleId: i.cycleId, source: 'Package', sourceId: id, packageId: pkg.id, packageAssignmentId: id, items: [{ serviceCode: svc.code, qty: 1, rateOverride: pkg.price, description: `${pkg.name} (package)` }] });
  const inv = (await db.invoices.get(invoiceId))!;
  await db.invoices.update(invoiceId, { lines: inv.lines.map((l) => ({ ...l, serviceCode: undefined, category: 'Package', taxCode: 'EXEMPT', taxRate: 0 })) });
  await db.packageAssignments.update(id, { invoiceId });
  await writeAudit('Package', id, 'Assigned', `${pkg.name} assigned to ${i.coupleId}${i.cycleId ? ` / ${i.cycleId}` : ''}; invoice ${invoiceId}`);
  emitAction('package.assigned', id);
  return { assignmentId: id, invoiceId };
}

/** Milestone schedule with paid amounts applied in order. Financial only — never blocks clinical work unless configured. */
export async function milestones(a: PackageAssignment) {
  const paid = a.invoiceId ? (await invoiceCalc(a.invoiceId)).c.netReceived : 0;
  const cy = a.cycleId ? await db.cycles.get(a.cycleId) : undefined;
  const procs = a.cycleId ? await db.procedures.where('cycleId').equals(a.cycleId).toArray() : [];
  const dueOf = (key: string): string | null => {
    if (key === 'booking' || key === 'full') return a.assignedOn;
    if (key === 'initiation') return cy?.startDate ?? null;
    if (key === 'pre-opu') return procs.find((p) => p.type === 'OPU')?.date ?? null;
    return procs.find((p) => p.type !== 'OPU')?.date ?? null;
  };
  let left = paid;
  return a.milestones.map((m) => {
    const p = r2(Math.min(m.amount, Math.max(0, left)));
    left = r2(left - p);
    const due = dueOf(m.key);
    const outstanding = r2(m.amount - p);
    return { ...m, paid: p, outstanding, due, status: outstanding <= 0 ? 'Paid' : due && due < todayIST() ? 'Overdue' : p > 0 ? 'Partially paid' : due ? 'Due' : 'Not yet due' };
  });
}

/** Charge a service: covered → utilise (no charge); otherwise needs explicit confirmation, then billed. */
export class ChargeConfirmationRequired extends Error {
  constructor(public reason: string, public price: number, public serviceName: string) {
    super(`${serviceName}: ${reason} Confirm the separate charge of ₹ ${price.toLocaleString('en-IN')}.`);
    this.name = 'ChargeConfirmationRequired';
  }
}
export async function chargeService(i: { coupleId: string; cycleId: string | null; serviceCode: string; sourceType: PackageUtilisation['sourceType']; sourceId: string; confirmed?: boolean }): Promise<{ covered: boolean; utilisationId?: string; invoiceId?: string }> {
  need('billing.invoice');
  const s = await db.services.get(i.serviceCode);
  if (!s) throw new Error('Service not found.');
  const cov = await coverage(i.coupleId, i.serviceCode, todayIST(), i.cycleId);
  if (cov.covered) return { covered: true, utilisationId: await utilise(cov.assignment.id, i.serviceCode, i.sourceType, i.sourceId) };
  const already = (await db.invoices.where('coupleId').equals(i.coupleId).toArray()).find((x) => x.sourceId === i.sourceId && x.status !== 'Cancelled' && x.lines.some((l) => l.serviceCode === i.serviceCode));
  if (already) throw new Error(`${s.name} for ${i.sourceId} is already billed on ${already.id} — duplicate charge blocked.`);
  if (!i.confirmed) throw new ChargeConfirmationRequired(cov.kind === 'none' ? 'Not covered by a package.' : cov.reason, s.price, s.name);
  const invoiceId = await createInvoiceInternal({ coupleId: i.coupleId, cycleId: i.cycleId, source: i.sourceType === 'Procedure' ? 'Procedure' : 'Manual', sourceId: i.sourceId, items: [{ serviceCode: i.serviceCode, qty: 1 }] });
  await writeAudit('Invoice', invoiceId, 'Additional charge', `${s.name} charged separately (${cov.covered ? '' : cov.reason}) after confirmation`);
  return { covered: false, invoiceId };
}

export async function extendPackage(id: string, days: number, reason: string): Promise<void> {
  need('billing.approve');
  const a = await db.packageAssignments.get(id);
  if (!a) throw new Error('Package assignment not found.');
  if (!['Active', 'On Hold'].includes(a.status)) throw new Error(`A ${a.status} package cannot be extended.`);
  if (!(days > 0 && days <= 180)) throw new Error('Extension must be between 1 and 180 days.');
  if (reason.trim().length < 5) throw new Error('Record the reason for extension.');
  const grace = getConfig().billingRules.extensionGraceDays;
  if (a.validTill < todayIST() && diffDays(todayIST(), a.validTill) > grace) throw new Error(`Expired more than ${grace} days ago — beyond the configured extension grace period.`);
  const base = a.validTill > todayIST() ? a.validTill : todayIST();
  const till = addDays(base, days);
  await db.packageAssignments.update(id, { validTill: till, history: [...a.history, { at: nowISO(), byUserId: getActor().userId, action: 'Extended (approved)', note: `${a.validTill} → ${till}: ${reason.trim()}` }] });
  await writeAudit('Package', id, 'Extended', `Validity ${a.validTill} → ${till}`, { prevStatus: a.validTill, newStatus: till, reason: reason.trim() });
}

export async function setPackageHold(id: string, hold: boolean, reason: string): Promise<void> {
  need('billing.invoice');
  const a = await db.packageAssignments.get(id);
  if (!a) throw new Error('Not found.');
  if (hold ? a.status !== 'Active' : a.status !== 'On Hold') throw new Error(`Package is ${a.status}.`);
  if (reason.trim().length < 5) throw new Error('Record the reason.');
  await db.packageAssignments.update(id, { status: hold ? 'On Hold' : 'Active', history: [...a.history, { at: nowISO(), byUserId: getActor().userId, action: hold ? 'Put on hold' : 'Resumed', note: reason.trim() }] });
  await writeAudit('Package', id, hold ? 'On hold' : 'Resumed', reason.trim(), { prevStatus: a.status, newStatus: hold ? 'On Hold' : 'Active' });
}

/** Refund eligibility from the configured policy: unutilised value × stage % (capped at what was paid). Never refunded automatically. */
export async function refundEligibility(a: PackageAssignment) {
  const pkg = await db.packages.get(a.packageId);
  const { items } = await utilisationOf(a);
  const services = await db.services.bulkGet(items.map((i) => i.serviceCode));
  const listValue = items.reduce((s, i, k) => s + (services[k]?.price ?? 0) * i.allowed, 0) || a.price;
  const usedValue = r2(items.reduce((s, i, k) => s + (services[k]?.price ?? 0) * i.used, 0) * (a.price / listValue));
  const cy = a.cycleId ? await db.cycles.get(a.cycleId) : undefined;
  const opuDone = cy?.stages.some((s) => s.key === 'opu' && s.status === 'Completed');
  const stimStarted = cy?.stages.some((s) => s.key === 'stimulation' && s.status !== 'Not Started');
  const rules = pkg?.cancellationRules ?? [{ untilStage: 'Any', refundPct: 0 }];
  const rule = rules.length === 1 ? rules[0] : opuDone ? rules[rules.length - 1] : stimStarted ? rules[Math.min(1, rules.length - 1)] : rules[0];
  const paid = a.invoiceId ? (await invoiceCalc(a.invoiceId)).c.netReceived : 0;
  const unused = r2(Math.max(0, a.price - usedValue));
  const eligible = r2(Math.min(paid, (unused * rule.refundPct) / 100));
  return { usedValue, unused, paid, rule, eligible };
}

export async function cancelPackage(id: string, reason: string): Promise<{ eligible: number; refundId?: string }> {
  need('billing.invoice');
  const a = await db.packageAssignments.get(id);
  if (!a) throw new Error('Package assignment not found.');
  if (!['Active', 'On Hold'].includes(a.status) && effectiveStatus(a) !== 'Expired') throw new Error(`A ${a.status} package cannot be cancelled.`);
  if (reason.trim().length < 5) throw new Error('Record the cancellation reason.');
  const e = await refundEligibility(a);
  await db.packageAssignments.update(id, { status: 'Cancelled', cancelReason: reason.trim(), history: [...a.history, { at: nowISO(), byUserId: getActor().userId, action: 'Cancelled', note: `${reason.trim()} · eligible refund ₹${e.eligible} (${e.rule.untilStage}: ${e.rule.refundPct}% of unutilised value)` }] });
  await writeAudit('Package', id, 'Cancelled', `Utilisation preserved; eligible refund ₹${e.eligible} per policy`, { prevStatus: a.status, newStatus: 'Cancelled', reason: reason.trim() });
  let refundId: string | undefined;
  if (e.eligible > 0 && a.invoiceId) {
    const pays = (await db.payments.where('invoiceId').equals(a.invoiceId).toArray()).filter((p) => p.amount > 0);
    let best = pays[0];
    let bestAmt = 0;
    for (const p of pays) { const r = await refundable(p.id); if (r > bestAmt) { best = p; bestAmt = r; } }
    if (best && bestAmt > 0) refundId = await requestRefund({ paymentId: best.id, amount: Math.min(e.eligible, bestAmt), reason: `Package cancelled: ${reason.trim()}`, source: 'Package', sourceId: id, internal: true });
  }
  return { eligible: e.eligible, refundId };
}

export async function closePackage(id: string, note: string): Promise<string[]> {
  need('billing.invoice');
  const a = await db.packageAssignments.get(id);
  if (!a) throw new Error('Not found.');
  if (!['Active', 'On Hold'].includes(a.status)) throw new Error(`Package is ${a.status}.`);
  const { items } = await utilisationOf(a);
  const unused = items.filter((i) => i.remaining > 0).map((i) => `${i.serviceCode} × ${i.remaining}`);
  await db.packageAssignments.update(id, { status: 'Closed', history: [...a.history, { at: nowISO(), byUserId: getActor().userId, action: 'Closed', note: `${note}${unused.length ? ` · unused: ${unused.join(', ')} (refund only per policy and approval)` : ''}` }] });
  await writeAudit('Package', id, 'Closed', note, { prevStatus: a.status, newStatus: 'Closed' });
  return unused;
}
