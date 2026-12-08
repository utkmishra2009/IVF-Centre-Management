/* ==========================================================================
   Treatment cost estimates. An estimate is never a payment, a balance or an
   invoice. Generated versions are immutable — changes create a new version.
   Conversion to invoice is an explicit, authorised, one-time action.
   ========================================================================== */
import { db } from '../../data/db';
import { can, type Action } from '../../config/permissions';
import { getActor, nextId, writeAudit } from '../repository';
import { emitAction } from '../workflows';
import { getConfig } from '../config';
import { calcEstimate, calcInvoice, r2, validateLine } from './calc';
import { createInvoiceInternal } from './service';
import { sendMessage } from '../integrations/systems';
import { addDays, nowISO, todayIST } from '../../utils/format';
import type { Estimate, EstimateItem, ServiceItem } from '../../types/entities';

const need = (a: Action) => {
  if (!can(getActor().roleId, a)) throw new Error('Your current role is not permitted to perform this action.');
};
let services: Record<string, ServiceItem> = {};
export async function loadServices() {
  services = Object.fromEntries((await db.services.toArray()).map((s) => [s.code, s]));
  return services;
}
export const categoryOf = (code: string) => {
  const c = services[code]?.category ?? 'Additional';
  return c === 'Ultrasound' ? 'Investigation' : c === 'Consumables' ? 'Additional' : c;
};
export const estimateCalc = (e: Estimate) => calcEstimate(e, categoryOf);

/** Effective status: generated/shared/accepted estimates past their validity are Expired. */
export function effectiveEstimateStatus(e: Estimate, today = todayIST()): Estimate['status'] {
  return ['Generated', 'Shared', 'Pending Discussion', 'Accepted'].includes(e.status) && e.validTill && e.validTill < today ? 'Expired' : e.status;
}

export async function estimateItem(code: string, qty: number, kind: EstimateItem['kind'] = 'Included', o: Partial<EstimateItem> = {}): Promise<EstimateItem> {
  const s = (await db.services.get(code))!;
  return { serviceCode: code, qty, unitPrice: s.price, discount: 0, taxRate: getConfig().taxes.find((t) => t.code === s.taxCode)?.rate ?? 0, kind, include: kind === 'Optional' ? false : true, ...o };
}

export interface EstimateInput {
  coupleId: string;
  cycleId?: string | null;
  doctorId?: string;
  treatmentType: Estimate['treatmentType'];
  method: Estimate['method'];
  packageId?: string | null;
  items: EstimateItem[];
  overallDiscount?: number;
  notes?: string;
}

async function validate(i: EstimateInput): Promise<{ packagePrice: number | null }> {
  await loadServices();
  const couple = await db.couples.get(i.coupleId ?? '');
  if (!couple) throw new Error('Select a patient or couple for the estimate.');
  if (i.cycleId) { const cy = await db.cycles.get(i.cycleId); if (!cy || cy.coupleId !== i.coupleId) throw new Error(`Cycle ${i.cycleId} does not belong to couple ${i.coupleId} — incorrect association.`); }
  let packagePrice: number | null = null;
  if (i.method === 'Package') {
    const p = i.packageId ? await db.packages.get(i.packageId) : undefined;
    if (!p) throw new Error('Select a package for a package-based estimate.');
    if (!p.active) throw new Error(`${p.name} is inactive and cannot be estimated.`);
    packagePrice = p.price;
  }
  const seen = new Set<string>();
  for (const it of i.items) {
    const s = services[it.serviceCode];
    if (!s) throw new Error(`Service ${it.serviceCode} is not in the price master.`);
    if (!s.active) throw new Error(`${s.name} is inactive in the service master.`);
    const err = validateLine({ qty: it.qty, rate: it.unitPrice, discount: it.discount, taxRate: it.taxRate });
    if (err) throw new Error(`${s.name}: ${err}`);
    if ((it.qtyMin ?? it.qty) < 0 || (it.qtyMax ?? it.qty) < (it.qtyMin ?? 0)) throw new Error(`${s.name}: minimum / maximum quantities are invalid.`);
    if (!s.allowDuplicate && seen.has(s.code) ) throw new Error(`${s.name} is listed twice — duplicates are not allowed for this service.`);
    if (it.kind === 'Conditional' && !(it.condition ?? '').trim()) throw new Error(`${s.name}: state the condition under which this charge applies.`);
    if (!getConfig().taxes.some((t) => t.rate === it.taxRate)) throw new Error(`${s.name}: tax rate ${it.taxRate}% is not configured.`);
    seen.add(s.code);
  }
  if (!i.items.length && i.method === 'Itemised') throw new Error('Add at least one service.');
  const c = calcEstimate({ items: i.items, overallDiscount: 0, packagePrice, method: i.method }, categoryOf);
  if ((i.overallDiscount ?? 0) < 0 || (i.overallDiscount ?? 0) > c.taxable) throw new Error('Overall discount is invalid — it cannot be negative or exceed the estimate.');
  return { packagePrice };
}

export async function createEstimate(i: EstimateInput): Promise<string> {
  need('billing.invoice');
  const { packagePrice } = await validate(i);
  const id = await nextId('EST');
  const couple = (await db.couples.get(i.coupleId))!;
  const e: Estimate = { id, rootId: id, version: 1, coupleId: i.coupleId, cycleId: i.cycleId ?? null, doctorId: i.doctorId ?? couple.consultantId, treatmentType: i.treatmentType, method: i.method, packageId: i.packageId ?? null, packagePrice, items: i.items, overallDiscount: i.overallDiscount ?? 0, status: 'Draft', createdAt: nowISO(), createdById: getActor().userId, validTill: null, notes: i.notes };
  await db.estimates.add(e);
  await writeAudit('Estimate', id, 'Draft created', `${i.method} estimate for ${i.treatmentType}`, { newStatus: 'Draft' });
  return id;
}

export async function updateDraft(id: string, i: EstimateInput): Promise<void> {
  need('billing.invoice');
  const e = await db.estimates.get(id);
  if (!e) throw new Error('Estimate not found.');
  if (e.status !== 'Draft') throw new Error(`Estimate ${id} v${e.version} is ${e.status}. Generated versions are preserved — use “Revise” to create a new version.`);
  if (i.coupleId !== e.coupleId) throw new Error('The couple of an estimate cannot be changed — create a new estimate.');
  const { packagePrice } = await validate(i);
  await db.estimates.update(id, { ...i, packagePrice, cycleId: i.cycleId ?? null, packageId: i.packageId ?? null, overallDiscount: i.overallDiscount ?? 0 });
  await writeAudit('Estimate', id, 'Draft saved', `${i.items.length} item(s)`);
}

export async function generateEstimate(id: string): Promise<void> {
  need('billing.invoice');
  const e = await db.estimates.get(id);
  if (!e) throw new Error('Estimate not found.');
  if (e.status !== 'Draft') throw new Error(`Only a draft can be generated (this is ${e.status}).`);
  await validate(e);
  const validTill = addDays(todayIST(), getConfig().estimateRules.validityDays);
  await db.estimates.update(id, { status: 'Generated', generatedAt: nowISO(), validTill });
  await writeAudit('Estimate', id, 'Generated', `Valid till ${validTill}; total ₹${(await loadServices(), estimateCalc(e).total).toLocaleString('en-IN')}`, { prevStatus: 'Draft', newStatus: 'Generated' });
  emitAction('estimate.generated', id);
}

export async function shareEstimate(id: string, channel: 'Email' | 'WhatsApp' | 'Printed copy'): Promise<string> {
  need('billing.invoice');
  const e = await db.estimates.get(id);
  if (!e) throw new Error('Estimate not found.');
  const st = effectiveEstimateStatus(e);
  if (!['Generated', 'Shared', 'Pending Discussion'].includes(st)) throw new Error(st === 'Expired' ? 'This estimate has expired — revise it before sharing.' : `A ${st} estimate cannot be shared.`);
  let note = `${channel}`;
  if (channel !== 'Printed copy') {
    const p = await db.patients.get((await db.couples.get(e.coupleId))!.femaleId);
    try {
      await sendMessage({ channel: channel === 'Email' ? 'SMS' : 'WhatsApp', to: p?.phone ?? '', template: `Treatment cost estimate ${id}`, coupleId: e.coupleId });
      note = `${channel} (simulated — nothing was actually sent)`;
    } catch (err) {
      throw new Error(`${channel} sharing failed (simulated integration): ${(err as Error).message}`);
    }
  }
  await db.estimates.update(id, { status: 'Shared', sharedVia: [...(e.sharedVia ?? []), note] });
  await writeAudit('Estimate', id, 'Shared', note, { prevStatus: e.status, newStatus: 'Shared' });
  return note;
}

/** Records the couple’s response. Acceptance NEVER creates an invoice or a payment. */
export async function acknowledgeEstimate(id: string, a: { decision: 'Accepted' | 'Rejected' | 'Pending Discussion'; by: string; remarks: string }): Promise<void> {
  need('billing.invoice');
  const e = await db.estimates.get(id);
  if (!e) throw new Error('Estimate not found.');
  const st = effectiveEstimateStatus(e);
  if (st === 'Expired') throw new Error('The estimate expired before acceptance — revise it to issue a current version.');
  if (!['Generated', 'Shared', 'Pending Discussion'].includes(st)) throw new Error(`A ${st} estimate cannot be acknowledged.`);
  if (a.by.trim().length < 2) throw new Error('Record who acknowledged the estimate.');
  await db.estimates.update(id, { status: a.decision, acknowledgement: { by: a.by.trim(), date: todayIST(), decision: a.decision, remarks: a.remarks.trim() } });
  await writeAudit('Estimate', id, a.decision, `Acknowledged by ${a.by.trim()}${a.remarks ? `: ${a.remarks}` : ''} — no invoice created`, { prevStatus: e.status, newStatus: a.decision });
}

export async function reviseEstimate(id: string, reason: string, changes?: Partial<EstimateInput>): Promise<string> {
  need('billing.invoice');
  const e = await db.estimates.get(id);
  if (!e) throw new Error('Estimate not found.');
  if (e.status === 'Draft') throw new Error('A draft can be edited directly; revise only generated estimates.');
  if (['Revised', 'Converted to Invoice', 'Cancelled'].includes(e.status)) throw new Error(e.status === 'Revised' ? `This is an old version (superseded by ${e.supersededBy}).` : `A ${e.status} estimate cannot be revised.`);
  if (reason.trim().length < 5) throw new Error('Record the revision reason.');
  const next: EstimateInput = { coupleId: e.coupleId, cycleId: e.cycleId, doctorId: e.doctorId, treatmentType: e.treatmentType, method: e.method, packageId: e.packageId, items: e.items.map((x) => ({ ...x })), overallDiscount: e.overallDiscount, ...changes };
  const { packagePrice } = await validate(next);
  const nid = await nextId('EST');
  await db.estimates.add({ ...e, ...next, id: nid, version: e.version + 1, packagePrice, status: 'Draft', createdAt: nowISO(), createdById: getActor().userId, generatedAt: undefined, validTill: null, sharedVia: [], acknowledgement: undefined, revisionReason: reason.trim(), supersededBy: undefined, cycleId: next.cycleId ?? null, packageId: next.packageId ?? null, overallDiscount: next.overallDiscount ?? 0 });
  await db.estimates.update(id, { status: 'Revised', supersededBy: nid });
  await writeAudit('Estimate', id, 'Revised', `Superseded by ${nid} (v${e.version + 1}); this version preserved`, { prevStatus: e.status, newStatus: 'Revised', reason: reason.trim() });
  await writeAudit('Estimate', nid, 'New version', `v${e.version + 1} from ${id}`, { newStatus: 'Draft', reason: reason.trim() });
  return nid;
}

export async function duplicateEstimate(id: string): Promise<string> {
  const e = await db.estimates.get(id);
  if (!e) throw new Error('Estimate not found.');
  return createEstimate({ coupleId: e.coupleId, cycleId: e.cycleId, doctorId: e.doctorId, treatmentType: e.treatmentType, method: e.method, packageId: e.packageId, items: e.items.map((x) => ({ ...x })), overallDiscount: e.overallDiscount, notes: `Copied from ${id}` });
}

export async function cancelEstimate(id: string, reason: string): Promise<void> {
  need('billing.invoice');
  const e = await db.estimates.get(id);
  if (!e) throw new Error('Estimate not found.');
  if (['Converted to Invoice', 'Cancelled', 'Revised'].includes(e.status)) throw new Error(`A ${e.status} estimate cannot be cancelled.`);
  if (reason.trim().length < 5) throw new Error('Record the reason.');
  await db.estimates.update(id, { status: 'Cancelled', cancelReason: reason.trim() });
  await writeAudit('Estimate', id, 'Cancelled', reason.trim(), { prevStatus: e.status, newStatus: 'Cancelled' });
}

/**
 * Controlled conversion. Only the items the user confirms as billable are invoiced;
 * package-covered items are never billed again. One conversion per estimate.
 */
export async function convertToInvoice(id: string, o: { serviceCodes: string[]; coupleId: string; approveExpired?: boolean; cycleId?: string }): Promise<string> {
  need('billing.invoice');
  const e = await db.estimates.get(id);
  if (!e) throw new Error('Estimate not found.');
  if (e.convertedInvoiceId || e.status === 'Converted to Invoice') throw new Error(`Already converted to ${e.convertedInvoiceId} — duplicate conversion blocked.`);
  if (o.coupleId !== e.coupleId) throw new Error(`Estimate ${id} belongs to ${e.coupleId}, not ${o.coupleId} — incorrect patient association.`);
  const st = effectiveEstimateStatus(e);
  if (st === 'Expired') {
    if (!getConfig().estimateRules.requireApprovalToConvertExpired) { /* allowed */ } else if (!(o.approveExpired && can(getActor().roleId, 'billing.approve'))) throw new Error(`Estimate expired on ${e.validTill}. Conversion needs approval by a manager or administrator.`);
  } else if (st !== 'Accepted') throw new Error(`Only an accepted estimate can be converted (this one is ${st}).`);
  const items = e.items.filter((i) => o.serviceCodes.includes(i.serviceCode) && !i.packageCovered);
  if (!items.length && !(e.method === 'Package' && o.serviceCodes.includes('PACKAGE'))) throw new Error('Select at least one confirmed billable item.');
  const lines = items.map((i) => ({ serviceCode: i.serviceCode, qty: i.qty, discount: i.discount, rateOverride: i.unitPrice }));
  let invoiceId: string;
  if (!e.cycleId && o.cycleId) {
    const cy = await db.cycles.get(o.cycleId);
    if (!cy || cy.coupleId !== e.coupleId) throw new Error(`Cycle ${o.cycleId} does not belong to couple ${e.coupleId} — incorrect association.`);
    e.cycleId = o.cycleId;
    await db.estimates.update(id, { cycleId: o.cycleId });
  }
  if (e.method === 'Package' && o.serviceCodes.includes('PACKAGE') && e.packageId) {
    const { assignPackage } = await import('./packages');
    if (!e.cycleId) throw new Error('Link the estimate to a treatment cycle before converting a package estimate.');
    invoiceId = (await assignPackage({ coupleId: e.coupleId, cycleId: e.cycleId, packageId: e.packageId })).invoiceId;
    if (lines.length) {
      const add = await createInvoiceInternal({ coupleId: e.coupleId, cycleId: e.cycleId, source: 'Estimate', sourceId: id, estimateId: id, items: lines });
      await writeAudit('Invoice', add, 'From estimate', `Additional (non-package) items from ${id}`);
    }
  } else invoiceId = await createInvoiceInternal({ coupleId: e.coupleId, cycleId: e.cycleId, source: 'Estimate', sourceId: id, estimateId: id, items: lines, invoiceDiscount: e.overallDiscount && items.length === e.items.filter((x) => !x.packageCovered).length ? e.overallDiscount : 0 });
  await db.invoices.update(invoiceId, { estimateId: id });
  await db.estimates.update(id, { status: 'Converted to Invoice', convertedInvoiceId: invoiceId, convertedById: getActor().userId, convertedAt: nowISO() });
  await writeAudit('Estimate', id, 'Converted to invoice', `${invoiceId} created from ${items.length + (o.serviceCodes.includes('PACKAGE') ? 1 : 0)} confirmed item(s); estimate preserved`, { prevStatus: e.status, newStatus: 'Converted to Invoice' });
  return invoiceId;
}

/** Estimated vs actual billed, by category, for the estimate’s couple and cycle. */
export async function compareWithActual(id: string) {
  await loadServices();
  const e = (await db.estimates.get(id))!;
  const est = estimateCalc(e);
  const invs = (await db.invoices.where('coupleId').equals(e.coupleId).toArray()).filter((i) => i.status !== 'Cancelled' && (e.cycleId ? i.cycleId === e.cycleId || i.estimateId === id : i.estimateId === id));
  const actual = new Map<string, number>();
  for (const inv of invs) {
    const c = calcInvoice(inv);
    inv.lines.forEach((l, k) => {
      const cat = l.category === 'Package' ? 'Package' : l.serviceCode ? categoryOf(l.serviceCode) : l.category;
      actual.set(cat, r2((actual.get(cat) ?? 0) + c.lines[k].total));
    });
  }
  const cats = Array.from(new Set([...est.byCategory.map((c) => c.category), ...actual.keys()]));
  const rows = cats.map((category) => {
    const estimated = est.byCategory.find((c) => c.category === category)?.amount ?? 0;
    const act = actual.get(category) ?? 0;
    return { category, estimated, actual: act, variance: r2(act - estimated) };
  });
  const totalE = r2(rows.reduce((a, r) => a + r.estimated, 0));
  const totalA = r2(rows.reduce((a, r) => a + r.actual, 0));
  return { rows, total: { estimated: totalE, actual: totalA, variance: r2(totalA - totalE) }, invoices: invs.map((i) => i.id) };
}
