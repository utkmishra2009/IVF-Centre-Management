/* ==========================================================================
   Central billing calculation engine — the ONLY place money is computed.
   Pure functions (no database access) so invoices, estimates, dashboards,
   the seed generator and tests all calculate identically.

   Line:   gross = qty × unitPrice
           taxable = gross − line discount
           tax = taxable × taxRate%            (only if the tax code applies)
           total = taxable + tax
   Invoice: subtotal = Σ gross · discount = Σ line discounts + invoice discount
           taxable = Σ line taxable − invoice discount (apportioned to taxable lines
           before tax) · tax = Σ line tax · grand = taxable + tax
           outstanding = grand − (payments + allocations − processed refunds)
   Rounding: every money value rounded to 2 decimals (paise), half away from zero.
   ========================================================================== */
import type { Estimate, EstimateItem, Invoice, InvoiceLine, Payment, PaymentAllocation, Refund } from '../../types/entities';

export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export interface LineCalc {
  gross: number;
  discount: number;
  taxable: number;
  tax: number;
  total: number;
}
export interface InvoiceCalc {
  lines: LineCalc[];
  subtotal: number;
  lineDiscount: number;
  invoiceDiscount: number;
  discount: number;
  taxable: number;
  tax: number;
  grand: number;
  paid: number;
  allocated: number;
  refunded: number;
  refundPending: number;
  netReceived: number;
  outstanding: number;
  taxBreakup: { rate: number; taxable: number; tax: number }[];
}

export function validateLine(l: Pick<InvoiceLine, 'qty' | 'rate' | 'discount' | 'taxRate'>): string | null {
  if (!Number.isFinite(l.qty) || l.qty <= 0) return 'Quantity must be greater than zero.';
  if (!Number.isInteger(l.qty)) return 'Quantity must be a whole number.';
  if (!Number.isFinite(l.rate) || l.rate < 0) return 'Unit price cannot be negative.';
  const d = l.discount ?? 0;
  if (!Number.isFinite(d) || d < 0) return 'Discount cannot be negative.';
  if (d > l.qty * l.rate + 0.001) return 'Discount cannot exceed the line amount.';
  const t = l.taxRate ?? 0;
  if (!Number.isFinite(t) || t < 0 || t > 40) return 'Tax rate must be between 0% and 40%.';
  return null;
}

export function calcLine(l: Pick<InvoiceLine, 'qty' | 'rate' | 'discount' | 'taxRate'>, extraDiscount = 0): LineCalc {
  const gross = r2(l.qty * l.rate);
  const discount = r2(Math.min(gross, (l.discount ?? 0) + extraDiscount));
  const taxable = r2(gross - discount);
  const tax = r2((taxable * (l.taxRate ?? 0)) / 100);
  return { gross, discount, taxable, tax, total: r2(taxable + tax) };
}

/** Invoice-level discount is apportioned across lines by taxable value, so tax is charged on the discounted amount. */
export function calcInvoice(inv: Pick<Invoice, 'lines' | 'discount' | 'id'>, payments: Payment[] = [], allocations: PaymentAllocation[] = [], refunds: Refund[] = []): InvoiceCalc {
  const pre = inv.lines.map((l) => calcLine(l));
  const preTaxable = pre.reduce((a, l) => a + l.taxable, 0);
  const invDisc = r2(Math.min(Math.max(0, inv.discount ?? 0), preTaxable));
  let left = invDisc;
  const lines = inv.lines.map((l, i) => {
    if (!invDisc || !preTaxable) return pre[i];
    const share = i === inv.lines.length - 1 ? left : r2((invDisc * pre[i].taxable) / preTaxable);
    left = r2(left - share);
    return calcLine(l, share);
  });
  const subtotal = r2(lines.reduce((a, l) => a + l.gross, 0));
  const lineDiscount = r2(pre.reduce((a, l) => a + l.discount, 0));
  const taxable = r2(lines.reduce((a, l) => a + l.taxable, 0));
  const tax = r2(lines.reduce((a, l) => a + l.tax, 0));
  const grand = r2(taxable + tax);
  const mine = payments.filter((p) => p.invoiceId === inv.id);
  const paid = r2(mine.reduce((a, p) => a + p.amount, 0)); // legacy refunds are negative payments
  const allocated = r2(allocations.filter((a) => a.invoiceId === inv.id).reduce((a, x) => a + x.amount, 0));
  const refunded = r2(refunds.filter((r) => r.invoiceId === inv.id && r.status === 'Processed').reduce((a, r) => a + r.amount, 0));
  const refundPending = r2(refunds.filter((r) => r.invoiceId === inv.id && (r.status === 'Pending Approval' || r.status === 'Approved')).reduce((a, r) => a + r.amount, 0));
  const netReceived = r2(paid + allocated - refunded);
  const rates = new Map<number, { taxable: number; tax: number }>();
  inv.lines.forEach((l, i) => {
    const k = l.taxRate ?? 0;
    const cur = rates.get(k) ?? { taxable: 0, tax: 0 };
    rates.set(k, { taxable: r2(cur.taxable + lines[i].taxable), tax: r2(cur.tax + lines[i].tax) });
  });
  return { lines, subtotal, lineDiscount, invoiceDiscount: invDisc, discount: r2(lineDiscount + invDisc), taxable, tax, grand, paid, allocated, refunded, refundPending, netReceived, outstanding: r2(Math.max(0, grand - netReceived)), taxBreakup: [...rates.entries()].map(([rate, v]) => ({ rate, ...v })) };
}

/** Status derived from money — an invoice can never be “Paid” while anything is outstanding. */
export function deriveStatus(inv: Pick<Invoice, 'status' | 'dueDate'>, c: InvoiceCalc, today: string): Invoice['status'] {
  if (inv.status === 'Cancelled' || inv.status === 'Draft') return inv.status;
  if (c.refundPending > 0) return 'Refund Pending';
  const gross = r2(c.paid + c.allocated);
  if (c.refunded > 0 && c.refunded >= gross - 0.005) return 'Refunded';
  if (c.refunded > 0) return 'Partially Refunded';
  if (c.grand <= 0.005 && c.discount > 0) return 'Adjusted'; // fully waived — nothing owed, settled by adjustment
  if (c.grand > 0 && c.outstanding <= 0.005) return 'Paid';
  if (c.netReceived > 0) return 'Partially Paid';
  if (inv.dueDate && inv.dueDate < today) return 'Overdue';
  return 'Issued';
}

/* ---------------- estimates ---------------- */
export interface EstimateCalc {
  gross: number;
  itemDiscount: number;
  overallDiscount: number;
  taxable: number;
  tax: number;
  packagePrice: number;
  additional: number;
  total: number;
  byCategory: { category: string; amount: number }[];
  scenarios: { min: number; expected: number; max: number };
  lines: (LineCalc & { counted: boolean })[];
}

/** Which items count in the expected total: included + chosen optional (never conditional or excluded). */
export const counts = (i: EstimateItem) => !i.packageCovered && (i.kind === 'Included' || (i.kind === 'Optional' && i.include));

export function calcEstimate(e: Pick<Estimate, 'items' | 'overallDiscount' | 'packagePrice' | 'method'>, categoryOf: (code: string) => string): EstimateCalc {
  const lines = e.items.map((i) => ({ ...calcLine({ qty: i.qty, rate: i.unitPrice, discount: i.discount, taxRate: i.taxRate }), counted: counts(i) }));
  const counted = lines.filter((l) => l.counted);
  const gross = r2(counted.reduce((a, l) => a + l.gross, 0));
  const itemDiscount = r2(counted.reduce((a, l) => a + l.discount, 0));
  const packagePrice = e.method === 'Package' ? r2(e.packagePrice ?? 0) : 0;
  const base = r2(counted.reduce((a, l) => a + l.taxable, 0) + packagePrice);
  const overallDiscount = r2(Math.min(Math.max(0, e.overallDiscount ?? 0), base));
  const taxable = r2(base - overallDiscount);
  const tax = r2(counted.reduce((a, l) => a + l.tax, 0));
  const total = r2(taxable + tax);
  const cat = new Map<string, number>();
  if (packagePrice) cat.set('Package', packagePrice);
  e.items.forEach((i, k) => { if (lines[k].counted) cat.set(categoryOf(i.serviceCode), r2((cat.get(categoryOf(i.serviceCode)) ?? 0) + lines[k].total)); });
  const scen = (pick: (i: EstimateItem) => number | null) => {
    let sum = packagePrice;
    e.items.forEach((i) => {
      if (i.packageCovered || i.kind === 'Excluded') return;
      const q = pick(i);
      if (!q) return;
      sum += calcLine({ qty: q, rate: i.unitPrice, discount: i.qty ? (i.discount * q) / i.qty : 0, taxRate: i.taxRate }).total;
    });
    return r2(Math.max(0, sum - overallDiscount));
  };
  return {
    gross, itemDiscount, overallDiscount, taxable, tax, packagePrice, additional: r2(counted.reduce((a, l) => a + l.total, 0)), total,
    byCategory: [...cat.entries()].map(([category, amount]) => ({ category, amount })),
    scenarios: {
      min: scen((i) => (i.kind === 'Included' ? i.qtyMin ?? i.qty : null)),
      expected: total,
      max: scen((i) => (i.kind === 'Included' || i.kind === 'Optional' || i.kind === 'Conditional' ? i.qtyMax ?? i.qty : null)),
    },
    lines,
  };
}
