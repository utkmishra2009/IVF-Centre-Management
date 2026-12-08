/* Genuine PDF generation (jsPDF + autoTable) for estimates and invoices.
   Standard PDF fonts have no ₹ glyph, so amounts print as “INR 1,25,000.00”. */
import { jsPDF } from 'jspdf';
import * as AutoTableModule from 'jspdf-autotable';
import type { UserOptions } from 'jspdf-autotable';

/** Resolve the plugin function whichever module format the bundler picked (ESM default, CJS default.default, named). */
type AutoTableFn = (doc: jsPDF, options: UserOptions) => void;
const autoTable: AutoTableFn = (() => {
  const m = AutoTableModule as unknown as Record<string, unknown> & { default?: unknown };
  const cands = [m.default, (m.default as Record<string, unknown> | undefined)?.default, m.autoTable, (m.default as Record<string, unknown> | undefined)?.autoTable];
  const fn = cands.find((c) => typeof c === 'function');
  if (!fn) throw new Error('PDF table plugin failed to load.');
  return fn as AutoTableFn;
})();
import logoUrl from '../../assets/brand/sofscript-logo.png';
import type { Couple, Estimate, Invoice, Patient } from '../../types/entities';
import type { EstimateCalc, InvoiceCalc } from './calc';
import { BRANCHES, USERS } from '../../data/reference';
import { fmtDate } from '../../utils/format';

const inr = (n: number) => `INR ${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
async function logo(): Promise<string | null> {
  try {
    const b = await (await fetch(logoUrl)).blob();
    return await new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(b); });
  } catch {
    return null;
  }
}

interface Ctx { couple: Couple; female: Patient; male: Patient; serviceName: (c: string) => string }

async function header(doc: jsPDF, title: string, meta: [string, string][], couple: Couple) {
  const b = BRANCHES.find((x) => x.id === couple.branchId) ?? BRANCHES[0];
  const img = await logo();
  if (img) doc.addImage(img, 'PNG', 14, 10, 42, 11, 'logo', 'FAST');
  doc.setFont('helvetica', 'bold').setFontSize(10).text(b.name, 62, 13);
  doc.setFont('helvetica', 'normal').setFontSize(8).text([b.address, 'Phone: +91 22 0000 0000 (demo) · ivf.demo@sofscript.invalid'], 62, 17);
  doc.setFontSize(8);
  meta.forEach(([k, v], i) => doc.text(`${k}: ${v}`, 196, 12 + i * 4, { align: 'right' }));
  doc.setDrawColor(28, 55, 107).setLineWidth(0.6).line(14, 31, 196, 31);
  doc.setFillColor(253, 232, 229).rect(14, 33, 182, 6, 'F');
  doc.setTextColor(155, 35, 22).setFont('helvetica', 'bold').setFontSize(7.5).text('DEMONSTRATION DOCUMENT – FICTIONAL DATA – NOT A REAL FINANCIAL DOCUMENT', 105, 37, { align: 'center' });
  doc.setTextColor(20, 22, 28).setFontSize(14).text(title, 105, 47, { align: 'center' });
}
function footer(doc: jsPDF, left: string) {
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal').setFontSize(7).setTextColor(120);
    doc.text(left, 14, 290);
    doc.text(`Page ${i} of ${n}`, 196, 290, { align: 'right' });
  }
}
function patientBlock(doc: jsPDF, y: number, ctx: Ctx, extra: [string, string][]) {
  const cons = USERS.find((u) => u.id === ctx.couple.consultantId)?.name ?? '';
  autoTable(doc, {
    startY: y, theme: 'grid', styles: { fontSize: 8, cellPadding: 1.5 }, columnStyles: { 0: { fontStyle: 'bold', fillColor: [243, 244, 246], cellWidth: 32 }, 2: { fontStyle: 'bold', fillColor: [243, 244, 246], cellWidth: 32 } },
    body: [
      ['Couple ID', ctx.couple.id, 'Treating consultant', cons],
      ['Female partner', `${ctx.female.firstName} ${ctx.female.lastName} · ${ctx.female.uhid}`, 'Male partner', `${ctx.male.firstName} ${ctx.male.lastName} · ${ctx.male.uhid}`],
      ['Mobile', ctx.female.phone, extra[0]?.[0] ?? '', extra[0]?.[1] ?? ''],
      ...(extra.length > 1 ? [[extra[1][0], extra[1][1], extra[2]?.[0] ?? '', extra[2]?.[1] ?? '']] : []),
    ],
  });
  return (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
}
const lastY = (doc: jsPDF) => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

export async function estimatePdf(e: Estimate, c: EstimateCalc, ctx: Ctx, preparedBy: string): Promise<jsPDF> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  await header(doc, 'TREATMENT COST ESTIMATE', [['Estimate No.', e.id], ['Version', `v${e.version}`], ['Estimate date', fmtDate(e.generatedAt ?? e.createdAt)], ['Valid until', e.validTill ? fmtDate(e.validTill) : 'Draft'], ['Status', e.status]], ctx.couple);
  let y = patientBlock(doc, 51, ctx, [['Proposed treatment', e.treatmentType], ['Estimation method', e.method === 'Package' ? 'Package-based' : 'Itemised'], ['Treatment cycle', e.cycleId ?? 'Not yet initiated']]);
  if (e.method === 'Package' && e.packagePrice) {
    autoTable(doc, { startY: y + 4, theme: 'plain', styles: { fontSize: 8.5 }, head: [['Package', 'Package price']], body: [[ctx.serviceName(`PKG:${e.packageId}`), inr(e.packagePrice)]], headStyles: { fillColor: [28, 55, 107], textColor: 255 } });
    y = lastY(doc);
  }
  const rows = e.items.map((i, k) => [i.serviceCode, ctx.serviceName(i.serviceCode) + (i.kind !== 'Included' ? `  [${i.kind}${i.kind === 'Optional' ? (i.include ? ' – included' : ' – not included') : ''}${i.condition ? `: ${i.condition}` : ''}]` : '') + (i.packageCovered ? '  [In package]' : ''), String(i.qty), inr(i.unitPrice), inr(c.lines[k].discount), inr(c.lines[k].tax), i.packageCovered ? 'In package' : c.lines[k].counted ? inr(c.lines[k].total) : '—']);
  autoTable(doc, { startY: y + 4, head: [['Code', 'Description', 'Qty', 'Unit price', 'Discount', 'Tax', 'Total']], body: rows, theme: 'striped', showHead: 'everyPage', styles: { fontSize: 7.5, cellPadding: 1.5 }, headStyles: { fillColor: [28, 55, 107] }, columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } } });
  autoTable(doc, { startY: lastY(doc) + 3, theme: 'grid', margin: { left: 110 }, styles: { fontSize: 8.5 }, rowPageBreak: 'avoid', body: [['Gross amount', inr(c.gross + c.packagePrice)], ['Discount', inr(c.itemDiscount + c.overallDiscount)], ['Taxable amount', inr(c.taxable)], ['Tax', inr(c.tax)], ['Additional charges (outside package)', inr(e.method === 'Package' ? c.additional : 0)], [{ content: 'Total estimated amount', styles: { fontStyle: 'bold' } }, { content: inr(c.total), styles: { fontStyle: 'bold' } }]], columnStyles: { 1: { halign: 'right' } } });
  autoTable(doc, { startY: lastY(doc) + 3, theme: 'grid', styles: { fontSize: 8 }, head: [['Scenario (estimate only — not a guaranteed cost)', 'Minimum', 'Expected', 'Maximum']], body: [['Based on configured prices and quantity ranges', inr(c.scenarios.min), inr(c.scenarios.expected), inr(c.scenarios.max)]], headStyles: { fillColor: [121, 63, 85] }, rowPageBreak: 'avoid' });
  y = lastY(doc) + 6;
  if (y > 230) { doc.addPage(); y = 20; }
  doc.setFont('helvetica', 'bold').setFontSize(9).text('Terms and conditions', 14, y);
  doc.setFont('helvetica', 'normal').setFontSize(7.5).text([
    '1. This estimate is indicative and is not a final invoice or a demand for payment.',
    '2. Actual treatment requirements may vary; additional services may attract additional charges.',
    '3. Medication and investigation costs vary according to actual utilisation.',
    `4. Valid until ${e.validTill ? fmtDate(e.validTill) : 'generation'} (validity is configurable by the centre).`,
    '5. Refunds and cancellations are governed by the centre’s published policy.',
    '6. Taxes and other charges are subject to applicable rules (demo tax configuration).',
  ], 14, y + 5);
  y += 36;
  doc.setFontSize(8).text(['Prepared by: ' + preparedBy, '', 'Authorised by: ____________________'], 14, y);
  doc.text(['Patient / couple acknowledgement', '', 'Signature: ____________________   Date: __________'], 110, y);
  footer(doc, `${e.id} v${e.version} · Sofscript IVF (demo)`);
  return doc;
}

export async function invoicePdf(inv: Invoice, c: InvoiceCalc, ctx: Ctx, receipts: { id: string; date: string; mode: string; amount: number; ref: string }[]): Promise<jsPDF> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  await header(doc, 'TAX INVOICE / BILL OF SUPPLY (DEMO)', [['Invoice No.', inv.id], ['Invoice date', fmtDate(inv.date)], ['Due date', inv.dueDate ? fmtDate(inv.dueDate) : '—'], ['Status', inv.status]], ctx.couple);
  const y = patientBlock(doc, 51, ctx, [['Treatment cycle', inv.cycleId ?? '—'], ['Source', `${inv.source ?? 'Manual'}${inv.sourceId ? ` · ${inv.sourceId}` : ''}`], ['Estimate', inv.estimateId ?? '—']]);
  autoTable(doc, { startY: y + 4, head: [['Description', 'Qty', 'Unit price', 'Discount', 'Taxable', 'Tax %', 'Tax', 'Total']], body: inv.lines.map((l, k) => [l.description, String(l.qty), inr(l.rate), inr(c.lines[k].discount), inr(c.lines[k].taxable), `${l.taxRate ?? 0}%`, inr(c.lines[k].tax), inr(c.lines[k].total)]), theme: 'striped', showHead: 'everyPage', styles: { fontSize: 7.5 }, headStyles: { fillColor: [28, 55, 107] }, columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' } } });
  autoTable(doc, { startY: lastY(doc) + 3, theme: 'grid', margin: { left: 110 }, styles: { fontSize: 8.5 }, rowPageBreak: 'avoid', body: [['Subtotal', inr(c.subtotal)], ['Discount', inr(c.discount)], ['Taxable amount', inr(c.taxable)], ['Tax', inr(c.tax)], [{ content: 'Grand total', styles: { fontStyle: 'bold' } }, { content: inr(c.grand), styles: { fontStyle: 'bold' } }], ['Received (net of refunds)', inr(c.netReceived)], [{ content: 'Outstanding', styles: { fontStyle: 'bold' } }, { content: inr(c.outstanding), styles: { fontStyle: 'bold' } }]], columnStyles: { 1: { halign: 'right' } } });
  if (receipts.length) autoTable(doc, { startY: lastY(doc) + 4, head: [['Receipt', 'Date', 'Mode', 'Reference', 'Amount']], body: receipts.map((r) => [r.id, fmtDate(r.date), r.mode, r.ref, inr(r.amount)]), theme: 'plain', styles: { fontSize: 7.5 }, headStyles: { fillColor: [121, 63, 85], textColor: 255 } });
  doc.setFontSize(7.5).setTextColor(90).text('Tax applicability and rates are illustrative demo configuration and must be validated by finance / legal advisers.', 14, lastY(doc) + 8);
  footer(doc, `${inv.id} · Sofscript IVF (demo)`);
  return doc;
}
