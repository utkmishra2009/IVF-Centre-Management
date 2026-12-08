/* Billing UI helpers: live money calculations, service search, genuine PDF output. */
import { useMemo, useState } from 'react';
import { Search, Plus } from 'lucide-react';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { calcInvoice, type InvoiceCalc } from '../../services/billing/calc';
import { fmtINR } from '../../utils/format';
import type { Invoice, ServiceItem } from '../../types/entities';
import type { jsPDF } from 'jspdf';

export const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
export const money = (n: number) => fmtINR(Math.round(n * 100) / 100);

/** Every invoice’s calculation from the central engine (live). */
export function useMoney() {
  const data = useLive(async () => {
    const [invoices, payments, allocations, refunds] = await Promise.all([db.invoices.toArray(), db.payments.toArray(), db.allocations.toArray(), db.refunds.toArray()]);
    return { invoices, payments, allocations, refunds };
  }, []);
  return useMemo(() => {
    if (!data) return undefined;
    const by = <T extends { invoiceId: string | null }>(xs: T[]) => { const m = new Map<string, T[]>(); for (const x of xs) if (x.invoiceId) m.set(x.invoiceId, [...(m.get(x.invoiceId) ?? []), x]); return m; };
    const P = by(data.payments), A = by(data.allocations), R = by(data.refunds);
    const calc = new Map<string, InvoiceCalc>(data.invoices.map((i) => [i.id, calcInvoice(i, P.get(i.id), A.get(i.id), R.get(i.id))]));
    return { ...data, calc, of: (i: Invoice) => calc.get(i.id)! };
  }, [data]);
}

/** Search the service catalogue and add an item. Inactive services are shown but cannot be added (with the reason). */
export function ServiceSearch({ onAdd, exclude = [], note }: { onAdd: (s: ServiceItem) => void; exclude?: string[]; note?: (s: ServiceItem) => string | null }) {
  const services = useLive(() => db.services.toArray(), []);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const cats = Array.from(new Set((services ?? []).map((s) => s.category)));
  const hits = (services ?? []).filter((s) => (!cat || s.category === cat) && (!q.trim() || `${s.code} ${s.name} ${s.category}`.toLowerCase().includes(q.trim().toLowerCase()))).slice(0, 40);
  return (
    <div className="svc-search">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <div className="psrc__search" style={{ flex: 1, minWidth: 200 }}><Search aria-hidden /><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search services by name or code" aria-label="Search services" data-tour="svc-search" /></div>
        <select className="select" style={{ width: 'auto' }} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category"><option value="">All categories</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>
      </div>
      <ul className="svc-hits">
        {hits.map((s) => {
          const why = !s.active ? 'Inactive in the service master' : exclude.includes(s.code) && !s.allowDuplicate ? 'Already added' : null;
          const extra = note?.(s);
          return (
            <li key={s.code}>
              <button type="button" disabled={!!why} title={why ?? undefined} onClick={() => onAdd(s)}>
                <span><strong>{s.name}</strong><span className="subtle mono" style={{ fontSize: 11 }}>{s.code} · {s.category} · {s.chargingRule}{why ? ` · ${why}` : extra ? ` · ${extra}` : ''}</span></span>
                <span className="money" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>{fmtINR(s.price)} <Plus size={14} aria-hidden /></span>
              </button>
            </li>
          );
        })}
        {!hits.length && <li className="subtle" style={{ fontSize: 12 }}>No service matches.</li>}
      </ul>
    </div>
  );
}

/** Build the patient context a PDF needs. */
export async function pdfCtx(coupleId: string) {
  const couple = (await db.couples.get(coupleId))!;
  const [female, male] = await Promise.all([db.patients.get(couple.femaleId), db.patients.get(couple.maleId)]);
  const [services, packages] = await Promise.all([db.services.toArray(), db.packages.toArray()]);
  const name = new Map<string, string>([...services.map((s) => [s.code, s.name] as [string, string]), ...packages.map((p) => [`PKG:${p.id}`, p.name] as [string, string])]);
  return { couple, female: female!, male: male!, serviceName: (c: string) => name.get(c) ?? c };
}

/** Save a real PDF file; returns the filename (no success is reported unless the file was produced). */
export function savePdf(doc: jsPDF, name: string): string {
  const file = `${name}.pdf`;
  doc.save(file);
  return file;
}
/** Open the PDF in a new tab with the print dialog. Falls back to download if pop-ups are blocked. */
export function printPdf(doc: jsPDF, name: string): 'opened' | 'downloaded' {
  doc.autoPrint();
  const w = window.open(String(doc.output('bloburl')), '_blank');
  if (!w) { doc.save(`${name}.pdf`); return 'downloaded'; }
  return 'opened';
}
