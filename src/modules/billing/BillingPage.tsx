import { useMemo, useState } from 'react';
import { Drawer } from '../../components/ui/Overlay';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { recordPayment } from '../../services/workflows';
import type { Invoice, Payment } from '../../types/entities';
import { useSearchParams } from 'react-router-dom';
import { Check, Minus } from 'lucide-react';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { DataTable } from '../../components/data/DataTable';
import { ModulePage, SummaryStrip } from '../../components/data/Register';
import { Badge, StatusBadge, TypeTag } from '../../components/ui/Badge';
import { IdChip } from '../../components/ui/IdChip';
import { fmtDate, fmtINR } from '../../utils/format';
import { invoiceNet } from '../dashboard/metrics';

function InvoiceDrawer({ inv, payments, onClose }: { inv: Invoice; payments: Payment[]; onClose: () => void }) {
  const L = useLookups();
  const { can } = useSession();
  const toast = useToast();
  const net = invoiceNet(inv);
  const paid = payments.reduce((a, p) => a + p.amount, 0);
  const due = Math.max(0, net - paid);
  const [amount, setAmount] = useState(String(due));
  const [mode, setMode] = useState<Payment['mode']>('UPI');
  const [ref, setRef] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <Drawer wide title={<span className="mono">{inv.id}</span>} subtitle={`${L.coupleName(inv.coupleId)} · ${fmtDate(inv.date)}${inv.cycleId ? ` · ${inv.cycleId}` : ''}`} onClose={onClose}>
      <div className="stack">
        <table className="table invoice-lines">
          <thead><tr><th>Item</th><th>Category</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
          <tbody>
            {inv.lines.map((l, i) => <tr key={i}><td data-label="Item">{l.description}</td><td data-label="Category">{l.category}</td><td data-label="Amount" className="num" style={{ textAlign: 'right' }}>{fmtINR(l.qty * l.rate)}</td></tr>)}
            {inv.discount > 0 && <tr><td data-label="Item">Discount</td><td data-label="" /><td data-label="Amount" className="num" style={{ textAlign: 'right' }}>− {fmtINR(inv.discount)}</td></tr>}
          </tbody>
        </table>
        <SummaryStrip items={[{ label: 'Net', value: fmtINR(net) }, { label: 'Received', value: fmtINR(paid), tone: 'var(--c-success)' }, { label: 'Outstanding', value: fmtINR(due), tone: due ? 'var(--c-warning-700)' : undefined }]} />
        {payments.length > 0 && (
          <ul className="receipts">
            {payments.map((p) => <li key={p.id}><span className="mono">{p.id}</span><span>{fmtDate(p.date)} · {p.mode}{p.refund ? ' · Refund' : ''}</span><strong className="num" style={{ color: p.amount < 0 ? 'var(--c-danger-700)' : undefined }}>{fmtINR(p.amount)}</strong>{p.note && <span className="subtle">{p.note}</span>}</li>)}
          </ul>
        )}
        {due > 0 && can('billing.payment') && (
          <form className="card" data-tour="form-payment" onSubmit={async (e) => {
            e.preventDefault(); setError(null);
            try { const id = await recordPayment(inv.id, Number(amount), mode, ref); toast.success('Payment recorded', `Receipt ${id}`); }
            catch (er) { setError(er instanceof Error ? er.message : String(er)); }
          }}>
            <div className="card__head"><h2>Record payment</h2></div>
            <div className="card__body form-grid">
              <label className="field"><span className="field__label">Amount (₹) <span className="field__req">*</span></span><input className="input" type="number" min={1} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
              <label className="field"><span className="field__label">Mode <span className="field__req">*</span></span><select className="select" value={mode} onChange={(e) => setMode(e.target.value as Payment['mode'])}>{['UPI', 'Card', 'Cash', 'NEFT', 'Cheque'].map((m) => <option key={m}>{m}</option>)}</select></label>
              <label className="field"><span className="field__label">Reference {mode !== 'Cash' && <span className="field__req">*</span>}</span><input className="input" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Transaction / cheque no." /></label>
            </div>
            <div className="card__foot">
              {error && <span className="field__error" style={{ marginRight: 'auto' }}>{error}</span>}
              <button type="submit" className="btn btn--primary">Save receipt</button>
            </div>
          </form>
        )}
        <p className="subtle" style={{ fontSize: 12 }}>Demonstration billing — not a replacement for a production accounting system. No payment gateway is connected.</p>
      </div>
    </Drawer>
  );
}

export function BillingPage() {
  const [params, setParams] = useSearchParams();
  const L = useLookups();
  const invoices = useLive(() => db.invoices.toArray(), []);
  const payments = useLive(() => db.payments.toArray(), []);
  const packages = useLive(() => db.packages.toArray(), []);
  const paid = useMemo(() => {
    const m = new Map<string, number>();
    payments?.forEach((p) => m.set(p.invoiceId, (m.get(p.invoiceId) ?? 0) + p.amount));
    return m;
  }, [payments]);
  const due = (id: string, net: number) => Math.max(0, net - (paid.get(id) ?? 0));
  const view = params.get('view');
  const openInv = invoices?.find((i) => i.id === params.get('invoice'));
  const setOpenInv = (id: string | null) => { const n = new URLSearchParams(params); if (id) n.set('invoice', id); else n.delete('invoice'); setParams(n, { replace: true }); };
  const tab = view === 'payments' ? 'payments' : view === 'packages' ? 'packages' : 'invoices';
  const totalNet = (invoices ?? []).reduce((a, i) => a + invoiceNet(i), 0);
  const totalPaid = (payments ?? []).reduce((a, p) => a + p.amount, 0);
  return (
    <ModulePage
      module="billing"
      description="IVF packages, invoices, payments and outstanding dues per couple. A frontend demonstration — not a replacement for a production accounting system."
      upcoming="Package editing, invoice generation and printable receipts"
      summary={invoices && payments && <SummaryStrip items={[
        { label: 'Invoiced (net)', value: fmtINR(totalNet) },
        { label: 'Received', value: fmtINR(totalPaid), tone: 'var(--c-success)' },
        { label: 'Outstanding', value: fmtINR(Math.max(0, totalNet - totalPaid)), tone: 'var(--c-warning-700)' },
        { label: 'Open invoices', value: invoices.filter((i) => i.status === 'Issued' || i.status === 'Partially Paid').length },
      ]} />}
      activeTab={tab}
      onTab={(k) => { const n = new URLSearchParams(params); if (k === 'invoices') n.delete('view'); else n.set('view', k); setParams(n, { replace: true }); }}
      tabs={[
        { key: 'invoices', label: 'Invoices', count: invoices?.length, content: (
          <DataTable rows={L.ready && payments ? invoices : undefined} rowKey={(i) => i.id} onRowClick={(i) => setOpenInv(i.id)} initialSearch={params.get('q') ?? ''}
            columns={[
              { key: 'id', header: 'Invoice', label: 'Invoice', render: (i) => <IdChip id={i.id} />, sortValue: (i) => i.id },
              { key: 'couple', header: 'Couple', label: 'Couple', render: (i) => (<div><div className="cell-title">{L.coupleName(i.coupleId)}</div><div className="cell-sub mono">{i.coupleId}{i.cycleId ? ` · ${i.cycleId}` : ''}</div></div>), sortValue: (i) => L.coupleName(i.coupleId) },
              { key: 'date', header: 'Date', label: 'Date', render: (i) => fmtDate(i.date), sortValue: (i) => i.date },
              { key: 'net', header: 'Net amount', label: 'Net amount', render: (i) => <span className="num">{fmtINR(invoiceNet(i))}</span>, sortValue: (i) => invoiceNet(i), align: 'right' },
              { key: 'paid', header: 'Received', label: 'Received', render: (i) => <span className="num">{fmtINR(paid.get(i.id) ?? 0)}</span>, sortValue: (i) => paid.get(i.id) ?? 0, align: 'right', hideOnMobile: true },
              { key: 'due', header: 'Outstanding', label: 'Outstanding', render: (i) => <span className="num" style={{ color: due(i.id, invoiceNet(i)) ? 'var(--c-warning-700)' : undefined, fontWeight: 500 }}>{fmtINR(due(i.id, invoiceNet(i)))}</span>, sortValue: (i) => due(i.id, invoiceNet(i)), align: 'right' },
              { key: 'status', header: 'Status', label: 'Status', render: (i) => <StatusBadge status={i.status} />, sortValue: (i) => i.status },
            ]}
            searchText={(i) => `${i.id} ${i.coupleId} ${i.cycleId ?? ''} ${L.coupleName(i.coupleId)}`}
            initialFilters={{ status: params.get('status') ?? (view === 'dues' ? 'dues' : '') }}
            filters={[{ key: 'status', label: 'Status', options: [{ value: 'dues', label: 'Has outstanding' }, { value: 'open', label: 'Issued or partially paid' }, ...['Issued', 'Partially Paid', 'Paid', 'Cancelled'].map((s) => ({ value: s, label: s }))], test: (i, v) => (v === 'dues' ? due(i.id, invoiceNet(i)) > 0 : v === 'open' ? i.status === 'Issued' || i.status === 'Partially Paid' : i.status === v) }]}
            exportName="invoices" />
        ) },
        { key: 'payments', label: 'Payments', count: payments?.length, content: (
          <DataTable rows={L.ready ? payments : undefined} rowKey={(p) => p.id}
            columns={[
              { key: 'id', header: 'Receipt', label: 'Receipt', render: (p) => <IdChip id={p.id} />, sortValue: (p) => p.id },
              { key: 'inv', header: 'Invoice', label: 'Invoice', render: (p) => <span className="mono">{p.invoiceId}</span>, sortValue: (p) => p.invoiceId },
              { key: 'couple', header: 'Couple', label: 'Couple', render: (p) => L.coupleName(p.coupleId), sortValue: (p) => L.coupleName(p.coupleId) },
              { key: 'date', header: 'Date', label: 'Date', render: (p) => fmtDate(p.date), sortValue: (p) => p.date },
              { key: 'mode', header: 'Mode', label: 'Mode', render: (p) => <Badge tone="outline">{p.mode}</Badge>, sortValue: (p) => p.mode },
              { key: 'ref', header: 'Reference', label: 'Reference', render: (p) => <span className="mono subtle">{p.reference}</span>, csv: (p) => p.reference, hideOnMobile: true },
              { key: 'amt', header: 'Amount', label: 'Amount', render: (p) => <span className="num">{fmtINR(p.amount)}</span>, sortValue: (p) => p.amount, align: 'right' },
            ]}
            searchText={(p) => `${p.id} ${p.invoiceId} ${p.coupleId} ${L.coupleName(p.coupleId)}`}
            initialSearch={params.get('q') ?? ''}
            exportName="payments" />
        ) },
        { key: 'packages', label: 'IVF packages', count: packages?.length, content: (
          <div className="grid grid--2">
            {(packages ?? []).map((p) => (
              <section key={p.id} className="card package-card">
                <div className="card__head"><h2>{p.name}</h2><TypeTag type={p.cycleType} /></div>
                <div className="card__body" style={{ display: 'grid', gap: 12 }}>
                  <div className="package-card__price">{fmtINR(p.price)}</div>
                  <div className="grid grid--2" style={{ gap: 12 }}>
                    <div><h3 className="package-card__h">Inclusions</h3><ul className="package-card__list">{p.inclusions.map((x) => <li key={x}><Check size={13} aria-hidden /> {x}</li>)}</ul></div>
                    <div><h3 className="package-card__h">Exclusions</h3><ul className="package-card__list is-ex">{p.exclusions.map((x) => <li key={x}><Minus size={13} aria-hidden /> {x}</li>)}</ul></div>
                  </div>
                </div>
              </section>
            ))}
          </div>
        ) },
      ]}
    >
      {openInv && payments && <InvoiceDrawer inv={openInv} payments={payments.filter((p) => p.invoiceId === openInv.id)} onClose={() => setOpenInv(null)} />}
    </ModulePage>
  );
}
