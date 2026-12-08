/* ==========================================================================
   Billing transactions. Every money movement is its own record (payment,
   allocation, refund) — nothing is deleted or overwritten. Totals and
   statuses always come from calc.ts.
   ========================================================================== */
import { db } from '../../data/db';
import { can, type Action } from '../../config/permissions';
import { getActor, nextId, writeAudit } from '../repository';
import { emitAction } from '../workflows';
import { getConfig } from '../config';
import { calcInvoice, deriveStatus, r2, validateLine, type InvoiceCalc } from './calc';
import { paymentGatewayCharge } from '../integrations/systems';
import { addDays, nowISO, todayIST } from '../../utils/format';
import type { Invoice, InvoiceLine, Payment, Refund } from '../../types/entities';

const need = (a: Action) => {
  if (!can(getActor().roleId, a)) throw new Error('Your current role is not permitted to perform this action.');
};
const time = () => new Date().toTimeString().slice(0, 5);

export async function invoiceCalc(invoiceId: string): Promise<{ inv: Invoice; c: InvoiceCalc }> {
  const inv = await db.invoices.get(invoiceId);
  if (!inv) throw new Error(`Invoice ${invoiceId} not found.`);
  const [p, a, r] = await Promise.all([db.payments.where('invoiceId').equals(invoiceId).toArray(), db.allocations.where('invoiceId').equals(invoiceId).toArray(), db.refunds.where('invoiceId').equals(invoiceId).toArray()]);
  return { inv, c: calcInvoice(inv, p, a, r) };
}

/** Recalculates and stores the invoice status from money records. */
export async function syncInvoice(invoiceId: string): Promise<Invoice['status']> {
  const { inv, c } = await invoiceCalc(invoiceId);
  const st = deriveStatus(inv, c, todayIST());
  if (st !== inv.status) {
    await db.invoices.update(invoiceId, { status: st });
    await writeAudit('Invoice', invoiceId, 'Status', `Status recalculated: ${inv.status} → ${st}`, { prevStatus: inv.status, newStatus: st });
  }
  return st;
}

export function lineFromService(s: import('../../types/entities').ServiceItem, qty = 1, discount = 0): InvoiceLine {
  const rate = getConfig().taxes.find((t) => t.code === s.taxCode)?.rate ?? 0;
  const cat: Record<string, InvoiceLine['category']> = { Consultation: 'Consultation', Investigation: 'Investigation', Ultrasound: 'Procedure', Procedure: 'Procedure', Laboratory: 'Laboratory', Embryology: 'Laboratory', Cryostorage: 'Cryostorage', Medication: 'Medication', Consumables: 'Medication', Additional: 'Consultation' };
  return { description: s.name, category: cat[s.category], qty, rate: s.price, serviceCode: s.code, discount, taxCode: s.taxCode, taxRate: rate };
}

export interface NewInvoice {
  coupleId: string;
  patientId?: string | null;
  cycleId?: string | null;
  source: NonNullable<Invoice['source']>;
  sourceId?: string;
  items: { serviceCode: string; qty: number; discount?: number; rateOverride?: number; description?: string; packageAssignmentId?: string }[];
  invoiceDiscount?: number;
  discountReason?: string;
  draft?: boolean;
  estimateId?: string;
  packageId?: string | null;
  packageAssignmentId?: string;
}

export async function createInvoice(i: NewInvoice): Promise<string> {
  need('billing.invoice');
  return createInvoiceInternal(i);
}
/** Used by workflows that raise charges on behalf of the patient (appointment fee, package). */
export async function createInvoiceInternal(i: NewInvoice): Promise<string> {
  const couple = await db.couples.get(i.coupleId);
  if (!couple) throw new Error('Select a patient or couple before creating an invoice.');
  if (i.patientId && i.patientId !== couple.femaleId && i.patientId !== couple.maleId) throw new Error('The patient is not a partner of this couple — incorrect association.');
  if (i.cycleId) {
    const cy = await db.cycles.get(i.cycleId);
    if (!cy || cy.coupleId !== i.coupleId) throw new Error(`Cycle ${i.cycleId} does not belong to couple ${i.coupleId} — incorrect association.`);
  }
  if (!i.items.length) throw new Error('Add at least one service.');
  const lines: InvoiceLine[] = [];
  const seen = new Set<string>();
  for (const it of i.items) {
    const s = await db.services.get(it.serviceCode);
    if (!s) throw new Error(`Service ${it.serviceCode} is not in the service catalogue.`);
    if (!s.active) throw new Error(`${s.name} is inactive in the service master and cannot be billed.`);
    if (!s.allowDuplicate && seen.has(s.code)) throw new Error(`${s.name} appears twice; this service cannot be duplicated on one invoice.`);
    seen.add(s.code);
    const l = { ...lineFromService(s, it.qty, it.discount ?? 0), ...(it.rateOverride !== undefined ? { rate: it.rateOverride } : {}), ...(it.description ? { description: it.description } : {}), packageAssignmentId: it.packageAssignmentId };
    if (!getConfig().taxes.some((t) => t.code === l.taxCode)) throw new Error(`Tax code ${l.taxCode} for ${s.name} is not configured.`);
    const err = validateLine(l);
    if (err) throw new Error(`${s.name}: ${err}`);
    lines.push(l);
  }
  const pre = calcInvoice({ id: 'x', lines, discount: 0 });
  const disc = i.invoiceDiscount ?? 0;
  if (disc < 0) throw new Error('Discount cannot be negative.');
  if (disc > pre.taxable) throw new Error('Discount cannot exceed the invoice amount — the total would become negative.');
  const id = await nextId('INV');
  const inv: Invoice = { id, coupleId: i.coupleId, patientId: i.patientId ?? couple.femaleId, cycleId: i.cycleId ?? null, packageId: i.packageId ?? null, date: todayIST(), lines, discount: disc, discountReason: i.discountReason, status: i.draft ? 'Draft' : 'Issued', createdById: getActor().userId, source: i.source, sourceId: i.sourceId, estimateId: i.estimateId, packageAssignmentId: i.packageAssignmentId, dueDate: addDays(todayIST(), getConfig().billingRules.invoiceDueDays) };
  await db.invoices.add(inv);
  const c = calcInvoice(inv);
  await writeAudit('Invoice', id, i.draft ? 'Draft created' : 'Generated', `${i.source} invoice · ${lines.length} item(s) · total ₹${c.grand.toLocaleString('en-IN')}`, { newStatus: inv.status });
  return id;
}

export async function issueInvoice(id: string): Promise<void> {
  need('billing.invoice');
  const inv = await db.invoices.get(id);
  if (!inv || inv.status !== 'Draft') throw new Error('Only a draft invoice can be generated.');
  await db.invoices.update(id, { status: 'Issued', date: todayIST() });
  await writeAudit('Invoice', id, 'Generated', 'Draft invoice generated', { prevStatus: 'Draft', newStatus: 'Issued' });
}

export async function addInvoiceLine(invoiceId: string, serviceCode: string, qty: number): Promise<void> {
  need('billing.invoice');
  const inv = await db.invoices.get(invoiceId);
  if (!inv) throw new Error('Invoice not found.');
  if (!['Draft', 'Issued', 'Partially Paid', 'Overdue'].includes(inv.status)) throw new Error(`Items cannot be added to a ${inv.status} invoice.`);
  const s = await db.services.get(serviceCode);
  if (!s || !s.active) throw new Error('Service is not active in the catalogue.');
  if (!s.allowDuplicate && inv.lines.some((l) => l.serviceCode === serviceCode)) throw new Error(`${s.name} is already on this invoice.`);
  const l = lineFromService(s, qty);
  const err = validateLine(l);
  if (err) throw new Error(err);
  await db.invoices.update(invoiceId, { lines: [...inv.lines, l] });
  await writeAudit('Invoice', invoiceId, 'Item added', `${s.name} × ${qty}`);
  await syncInvoice(invoiceId);
}

/* ---------- payments ---------- */
export async function collectPayment(invoiceId: string, amount: number, mode: Payment['mode'], reference: string, opts: { internal?: boolean; cardLast4?: string } = {}): Promise<string> {
  if (!opts.internal) need('billing.payment');
  const { inv, c } = await invoiceCalc(invoiceId);
  if (inv.status === 'Cancelled') throw new Error('Cannot record a payment against a cancelled invoice.');
  if (inv.status === 'Draft') throw new Error('Generate the invoice before collecting payment.');
  if (!(amount > 0)) throw new Error('Enter an amount greater than zero.');
  if (r2(amount) > c.outstanding + 0.001) throw new Error(`Amount exceeds the outstanding balance (₹ ${c.outstanding.toLocaleString('en-IN')}).`);
  let ref = reference.trim();
  let simulatedGateway = false;
  if (mode === 'Payment Gateway') {
    ref = (await paymentGatewayCharge({ invoiceId, amount, method: 'Card', cardLast4: opts.cardLast4 })).txnId;
    simulatedGateway = true;
  } else if (mode !== 'Cash' && ref.length < 4) throw new Error('Enter the transaction reference.');
  const id = await nextId('RCP');
  await db.payments.add({ id, invoiceId, coupleId: inv.coupleId, date: todayIST(), time: time(), amount: r2(amount), mode, reference: ref || 'CASH', receivedById: getActor().userId, simulatedGateway });
  await writeAudit('Payment', id, 'Received', `₹ ${amount} against ${invoiceId} (${mode}${simulatedGateway ? ', simulated gateway' : ''})`);
  await syncInvoice(invoiceId);
  emitAction('payment.recorded', id);
  return id;
}

export async function recordAdvance(coupleId: string, amount: number, mode: Payment['mode'], reference: string, note = 'Advance'): Promise<string> {
  need('billing.payment');
  if (!(await db.couples.get(coupleId))) throw new Error('Select a couple.');
  if (!(amount > 0)) throw new Error('Advance must be greater than zero.');
  if (mode !== 'Cash' && reference.trim().length < 4) throw new Error('Enter the transaction reference.');
  const id = await nextId('RCP');
  await db.payments.add({ id, invoiceId: '', coupleId, date: todayIST(), time: time(), amount: r2(amount), mode, reference: reference.trim() || 'CASH', receivedById: getActor().userId, advance: true, note });
  await writeAudit('Payment', id, 'Advance received', `₹ ${amount} advance for ${coupleId}`);
  emitAction('payment.recorded', id);
  return id;
}

export async function advanceBalance(paymentId: string): Promise<{ amount: number; allocated: number; refunded: number; available: number }> {
  const p = await db.payments.get(paymentId);
  if (!p || !p.advance) throw new Error('Not an advance payment.');
  const allocated = r2((await db.allocations.where('paymentId').equals(paymentId).toArray()).reduce((a, x) => a + x.amount, 0));
  const refunded = r2((await db.refunds.where('paymentId').equals(paymentId).toArray()).filter((r) => r.status !== 'Rejected').reduce((a, x) => a + x.amount, 0));
  return { amount: p.amount, allocated, refunded, available: r2(p.amount - allocated - refunded) };
}

export async function allocateAdvance(paymentId: string, invoiceId: string, amount: number, opts: { internal?: boolean } = {}): Promise<string> {
  if (!opts.internal) need('billing.payment');
  const p = await db.payments.get(paymentId);
  if (!p?.advance) throw new Error('Select an advance payment.');
  const { inv, c } = await invoiceCalc(invoiceId);
  if (inv.coupleId !== p.coupleId) throw new Error('An advance can only be allocated to the same couple’s invoices.');
  if (inv.status === 'Cancelled' || inv.status === 'Draft') throw new Error(`Cannot allocate to a ${inv.status} invoice.`);
  const bal = await advanceBalance(paymentId);
  if (!(amount > 0)) throw new Error('Allocation must be greater than zero.');
  if (amount > bal.available + 0.001) throw new Error(`Only ₹ ${bal.available.toLocaleString('en-IN')} of this advance is still available — an advance cannot be allocated twice.`);
  if (amount > c.outstanding + 0.001) throw new Error(`Allocation exceeds the outstanding balance (₹ ${c.outstanding.toLocaleString('en-IN')}).`);
  const id = await nextId('ALC');
  await db.allocations.add({ id, paymentId, invoiceId, coupleId: p.coupleId, amount: r2(amount), at: nowISO(), byUserId: getActor().userId });
  await writeAudit('Allocation', id, 'Allocated', `₹ ${amount} of advance ${paymentId} allocated to ${invoiceId}`);
  await syncInvoice(invoiceId);
  return id;
}

/* ---------- discounts & waivers ---------- */
export async function applyDiscount(invoiceId: string, d: { kind: 'Percent' | 'Fixed' | 'Waiver'; value: number; reason: string }): Promise<'Applied' | 'Pending approval'> {
  need('billing.invoice');
  const { inv, c } = await invoiceCalc(invoiceId);
  if (['Paid', 'Cancelled', 'Refunded', 'Draft'].includes(inv.status)) throw new Error(`A discount cannot be applied to a ${inv.status} invoice.`);
  if (d.reason.trim().length < 5) throw new Error('Record the reason for the discount.');
  const base = r2(c.subtotal - c.lineDiscount); // before invoice-level discount
  const amount = r2(d.kind === 'Waiver' ? base - inv.discount : d.kind === 'Percent' ? (base * d.value) / 100 : d.value);
  if (!(amount > 0)) throw new Error('Discount must be greater than zero.');
  if (d.kind === 'Percent' && (d.value <= 0 || d.value > 100)) throw new Error('Percentage must be between 0 and 100.');
  const total = r2(inv.discount + amount);
  if (total > base + 0.001) throw new Error('Discount would make the invoice total negative.');
  if (total > r2(base - c.netReceived) + 0.001) throw new Error('Discount exceeds the unpaid amount — refund the payment instead.');
  const pct = (total / base) * 100;
  const limit = getConfig().discountLimits[getActor().roleId] ?? 0;
  if (d.kind === 'Waiver' || pct > limit + 0.001) {
    await db.invoices.update(invoiceId, { pendingDiscount: { kind: d.kind, value: d.value, amount, reason: d.reason.trim(), requestedById: getActor().userId, at: nowISO() } });
    await writeAudit('Invoice', invoiceId, 'Discount requested', `${d.kind} ₹ ${amount} (${pct.toFixed(1)}% > your ${limit}% limit) — awaiting approval`, { reason: d.reason.trim() });
    return 'Pending approval';
  }
  await db.invoices.update(invoiceId, { discount: total, discountReason: d.reason.trim() });
  await writeAudit('Invoice', invoiceId, 'Discount applied', `${d.kind} ₹ ${amount} (total discount ${pct.toFixed(1)}%)`, { reason: d.reason.trim() });
  await syncInvoice(invoiceId);
  return 'Applied';
}

export async function decideDiscount(invoiceId: string, approve: boolean, note = ''): Promise<void> {
  need('billing.approve');
  const inv = await db.invoices.get(invoiceId);
  if (!inv?.pendingDiscount) throw new Error('No discount is awaiting approval on this invoice.');
  if (inv.pendingDiscount.requestedById === getActor().userId) throw new Error('A different person must approve the discount.');
  const pd = inv.pendingDiscount;
  if (approve) await db.invoices.update(invoiceId, { discount: r2(inv.discount + pd.amount), discountReason: pd.reason, pendingDiscount: undefined });
  else await db.invoices.update(invoiceId, { pendingDiscount: undefined });
  await writeAudit('Invoice', invoiceId, approve ? (pd.kind === 'Waiver' ? 'Waiver approved' : 'Discount approved') : 'Discount rejected', `₹ ${pd.amount} ${pd.kind}${note ? ` — ${note}` : ''}`, { reason: pd.reason });
  await syncInvoice(invoiceId);
}

/* ---------- refunds (separate transactions; originals never deleted) ---------- */
export async function refundable(paymentId: string): Promise<number> {
  const p = await db.payments.get(paymentId);
  if (!p || p.amount <= 0) return 0;
  const refunds = (await db.refunds.where('paymentId').equals(paymentId).toArray()).filter((r) => r.status !== 'Rejected').reduce((a, r) => a + r.amount, 0);
  const alloc = p.advance ? (await db.allocations.where('paymentId').equals(paymentId).toArray()).reduce((a, x) => a + x.amount, 0) : 0;
  return r2(p.amount - refunds - alloc);
}

export async function requestRefund(i: { paymentId: string; amount: number; reason: string; source?: Refund['source']; sourceId?: string; internal?: boolean }): Promise<string> {
  if (!i.internal) need('billing.payment');
  const p = await db.payments.get(i.paymentId);
  if (!p) throw new Error('Select the original payment.');
  if (p.amount <= 0) throw new Error('A refund cannot be raised against a refund.');
  if (i.reason.trim().length < 5) throw new Error('Record the refund reason.');
  const max = await refundable(i.paymentId);
  if (!(i.amount > 0)) throw new Error('Refund amount must be greater than zero.');
  if (i.amount > max + 0.001) throw new Error(`Refund exceeds the refundable balance of this payment (₹ ${max.toLocaleString('en-IN')}).`);
  const id = await nextId('RFD');
  const auto = i.amount <= getConfig().billingRules.refundApprovalAbove;
  await db.refunds.add({ id, paymentId: p.id, invoiceId: p.invoiceId || null, coupleId: p.coupleId, amount: r2(i.amount), reason: i.reason.trim(), source: i.source ?? (p.advance ? 'Advance' : 'Invoice'), sourceId: i.sourceId, status: auto ? 'Approved' : 'Pending Approval', requestedById: getActor().userId, requestedAt: nowISO() });
  await writeAudit('Refund', id, 'Requested', `₹ ${i.amount} against ${p.id}${auto ? ' (within auto-approval limit)' : ' — awaiting approval'}`, { newStatus: auto ? 'Approved' : 'Pending Approval', reason: i.reason.trim() });
  if (p.invoiceId) await syncInvoice(p.invoiceId);
  return id;
}

export async function decideRefund(id: string, approve: boolean, note = ''): Promise<void> {
  need('billing.approve');
  const r = await db.refunds.get(id);
  if (!r) throw new Error('Refund not found.');
  if (r.status !== 'Pending Approval') throw new Error(`Refund is already ${r.status}.`);
  if (r.requestedById === getActor().userId) throw new Error('The person who requested a refund cannot approve it.');
  await db.refunds.update(id, { status: approve ? 'Approved' : 'Rejected', decidedById: getActor().userId, decidedAt: nowISO(), decisionNote: note });
  await writeAudit('Refund', id, approve ? 'Approved' : 'Rejected', note || (approve ? 'Approved for processing' : 'Rejected'), { prevStatus: 'Pending Approval', newStatus: approve ? 'Approved' : 'Rejected' });
  if (r.invoiceId) await syncInvoice(r.invoiceId);
  if (approve) emitAction('refund.approved', id);
}

export async function processRefund(id: string): Promise<void> {
  need('billing.payment');
  const r = await db.refunds.get(id);
  if (!r) throw new Error('Refund not found.');
  if (r.status !== 'Approved') throw new Error(r.status === 'Pending Approval' ? 'The refund must be approved before it is processed.' : `Refund is already ${r.status}.`);
  const ref = `RFND-SIM-${Date.now().toString(36).toUpperCase()}`;
  await db.refunds.update(id, { status: 'Processed', processedAt: nowISO(), reference: ref });
  await writeAudit('Refund', id, 'Processed', `₹ ${r.amount} refunded (simulated transaction ${ref}); original payment ${r.paymentId} preserved`, { prevStatus: 'Approved', newStatus: 'Processed' });
  if (r.invoiceId) await syncInvoice(r.invoiceId);
  const appt = r.source === 'Appointment' && r.sourceId ? await db.appointments.get(r.sourceId) : undefined;
  if (appt) await db.appointments.update(appt.id, { feeStatus: 'Refunded' });
}

export async function cancelInvoice(id: string, reason: string): Promise<void> {
  need('billing.invoice');
  if (reason.trim().length < 5) throw new Error('Record the cancellation reason.');
  const { inv, c } = await invoiceCalc(id);
  if (inv.status === 'Cancelled') throw new Error('Invoice is already cancelled.');
  if (c.netReceived > 0) throw new Error(`₹ ${c.netReceived.toLocaleString('en-IN')} has been received on this invoice — refund it before cancelling.`);
  await db.invoices.update(id, { status: 'Cancelled', cancelReason: reason.trim() });
  await writeAudit('Invoice', id, 'Cancelled', reason.trim(), { prevStatus: inv.status, newStatus: 'Cancelled', reason: reason.trim() });
}

/* ---------- service master ---------- */
export async function updateService(code: string, patch: { price?: number; active?: boolean; packageEligible?: boolean; taxCode?: string }): Promise<void> {
  need('billing.packages');
  const s = await db.services.get(code);
  if (!s) throw new Error('Service not found.');
  if (patch.price !== undefined && !(patch.price > 0 && patch.price <= 10000000)) throw new Error('Price must be greater than zero (and at most ₹1,00,00,000).');
  if (patch.taxCode && !getConfig().taxes.some((t) => t.code === patch.taxCode)) throw new Error(`Tax code ${patch.taxCode} is not configured.`);
  await db.services.update(code, patch);
  const what = Object.entries(patch).map(([k, v]) => `${k}: ${String((s as unknown as Record<string, unknown>)[k])} → ${String(v)}`).join('; ');
  await writeAudit('Service', code, 'Master updated', `${s.name} — ${what}. Existing invoices keep their snapshot price.`);
}
