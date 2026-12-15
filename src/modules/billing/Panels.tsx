/* Billing panels: manual invoice, advance receipt, advances, refunds and the service catalogue. */
import { PrintLink } from '../../components/ui/PrintLink';
import { useMemo, useState } from 'react';
import { CircleAlert, Trash2 } from 'lucide-react';
import { Drawer, Dialog } from '../../components/ui/Overlay';
import { StatusBadge } from '../../components/ui/Badge';
import { DataTable } from '../../components/data/DataTable';
import { CouplePicker } from '../../components/data/CouplePicker';
import { useLookups } from '../../hooks/useLookups';
import { useLive } from '../../hooks/useLive';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { db } from '../../data/db';
import { useConfig } from '../../services/config';
import { advanceBalance, createInvoice, decideRefund, processRefund, recordAdvance, updateService } from '../../services/billing/service';
import { calcInvoice } from '../../services/billing/calc';
import { lineFromService } from '../../services/billing/service';
import { fmtDate, fmtDateTime } from '../../utils/format';
import { errText, money, ServiceSearch } from './shared';
import type { Payment, Refund, ServiceItem } from '../../types/entities';

export function NewInvoiceDrawer({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const toast = useToast();
  const [coupleId, setCoupleId] = useState<string | null>(null);
  const [cycleId, setCycleId] = useState('');
  const [items, setItems] = useState<{ s: ServiceItem; qty: number; discount: number }[]>([]);
  const [draft, setDraft] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const cycles = useLive(async () => (coupleId ? await db.cycles.where('coupleId').equals(coupleId).toArray() : []), [coupleId]);
  const preview = useMemo(() => calcInvoice({ id: 'x', discount: 0, lines: items.map((i) => lineFromService(i.s, i.qty, i.discount)) }), [items]);
  return (
    <Drawer wide title="New invoice" subtitle="Manual entry from the service catalogue — totals come from the central calculation engine" onClose={onClose}
      footer={<div className="drawer-actions" style={{ justifyContent: 'flex-end' }}>
        <label className="check" style={{ marginRight: 'auto' }}><input type="checkbox" checked={draft} onChange={(e) => setDraft(e.target.checked)} /> Save as draft</label>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="button" className="btn btn--primary" disabled={!coupleId || !items.length} title={!coupleId ? 'Select the couple' : !items.length ? 'Add at least one service' : undefined} onClick={async () => {
          try { const id = await createInvoice({ coupleId: coupleId!, cycleId: cycleId || null, source: 'Manual', items: items.map((i) => ({ serviceCode: i.s.code, qty: i.qty, discount: i.discount })), draft }); toast.success(draft ? 'Draft saved' : 'Invoice generated', id); onDone(id); }
          catch (e) { setErr(errText(e)); }
        }}>{draft ? 'Save draft' : 'Generate invoice'}</button>
      </div>}>
      <div className="stack">
        <CouplePicker value={coupleId} onChange={(id) => { setCoupleId(id); setCycleId(''); }} allowRegister={false} />
        {coupleId && (
          <>
            <label className="field" style={{ maxWidth: 360 }}><span className="field__label">Cycle (optional)</span><select className="select" value={cycleId} onChange={(e) => setCycleId(e.target.value)}><option value="">Not linked</option>{(cycles ?? []).map((c) => <option key={c.id} value={c.id}>{c.id} · {c.type} · {c.status}</option>)}</select></label>
            <ServiceSearch exclude={items.map((i) => i.s.code)} onAdd={(s) => setItems((x) => [...x, { s, qty: 1, discount: 0 }])} />
            {items.length > 0 && (
              <div className="dt__scroll">
                <table className="est-items">
                  <thead><tr><th>Service</th><th className="num">Qty</th><th className="num">Rate</th><th className="num">Discount ₹</th><th className="num">Tax</th><th className="num">Total</th><th /></tr></thead>
                  <tbody>{items.map((i, k) => (
                    <tr key={i.s.code}>
                      <td>{i.s.name}<div className="subtle mono" style={{ fontSize: 11 }}>{i.s.code}</div></td>
                      <td className="num"><input className="input" type="number" min={1} value={i.qty} onChange={(e) => setItems((x) => x.map((y, j) => (j === k ? { ...y, qty: Number(e.target.value) } : y)))} /></td>
                      <td className="num">{money(i.s.price)}</td>
                      <td className="num"><input className="input" type="number" min={0} value={i.discount} onChange={(e) => setItems((x) => x.map((y, j) => (j === k ? { ...y, discount: Number(e.target.value) } : y)))} /></td>
                      <td className="num">{money(preview.lines[k]?.tax ?? 0)}</td>
                      <td className="num"><strong>{money(preview.lines[k]?.total ?? 0)}</strong></td>
                      <td><button type="button" className="btn btn--icon btn--sm btn--ghost" aria-label="Remove" onClick={() => setItems((x) => x.filter((_, j) => j !== k))}><Trash2 /></button></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            <div className="inv-totals"><div><span>Subtotal</span><span>{money(preview.subtotal)}</span></div><div><span>Discount</span><span>− {money(preview.discount)}</span></div><div><span>Tax</span><span>{money(preview.tax)}</span></div><div className="is-grand"><span>Total</span><span>{money(preview.grand)}</span></div></div>
          </>
        )}
        {err && <div className="finding finding--hard"><CircleAlert aria-hidden /><div><strong>{err}</strong></div></div>}
      </div>
    </Drawer>
  );
}

export function AdvanceDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [coupleId, setCoupleId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<Payment['mode']>('UPI');
  const [ref, setRef] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <Dialog title="Record an advance payment" onClose={onClose} footer={<>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn btn--primary" disabled={!coupleId} onClick={async () => {
        try { const id = await recordAdvance(coupleId!, Number(amount), mode, ref); toast.success('Advance recorded', `${id} — allocate it to invoices later`); onClose(); } catch (e) { setErr(errText(e)); }
      }}>Save advance</button>
    </>}>
      <div className="stack">
        <CouplePicker value={coupleId} onChange={setCoupleId} allowRegister={false} />
        <div className="form-grid">
          <label className="field"><span className="field__label">Amount (₹)</span><input className="input" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <label className="field"><span className="field__label">Mode</span><select className="select" value={mode} onChange={(e) => setMode(e.target.value as Payment['mode'])}>{(['UPI', 'Card', 'Cash', 'NEFT', 'Bank Transfer', 'Cheque'] as const).map((m) => <option key={m}>{m}</option>)}</select></label>
          <label className="field"><span className="field__label">Reference</span><input className="input" value={ref} onChange={(e) => setRef(e.target.value)} placeholder={mode === 'Cash' ? 'Optional' : 'Required'} /></label>
        </div>
        {err && <p className="field__error">{err}</p>}
      </div>
    </Dialog>
  );
}

export function AdvancesTab() {
  const L = useLookups();
  const rows = useLive(async () => {
    const ps = (await db.payments.toArray()).filter((p) => p.advance);
    return Promise.all(ps.map(async (p) => ({ ...p, ...(await advanceBalance(p.id)) })));
  }, []);
  return (
    <DataTable rows={L.ready ? rows : undefined} rowKey={(r) => r.id} exportName="advances" emptyTitle="No advances recorded"
      searchText={(r) => `${r.id} ${r.coupleId} ${L.coupleName(r.coupleId)}`}
      columns={[
        { key: 'id', header: 'Receipt', render: (r) => <span className="mono">{r.id}</span>, sortValue: (r) => r.id },
        { key: 'c', header: 'Couple', render: (r) => <div><div className="cell-title">{L.coupleName(r.coupleId)}</div><div className="cell-sub mono">{r.coupleId}</div></div> },
        { key: 'd', header: 'Date', render: (r) => fmtDate(r.date), sortValue: (r) => r.date },
        { key: 'a', header: 'Advance', render: (r) => <span className="money">{money(r.amount)}</span>, sortValue: (r) => r.amount, align: 'right' },
        { key: 'al', header: 'Allocated', render: (r) => <span className="money">{money(r.allocated)}</span>, align: 'right' },
        { key: 'rf', header: 'Refunded', render: (r) => <span className="money">{money(r.refunded)}</span>, align: 'right', hideOnMobile: true },
        { key: 'av', header: 'Available', render: (r) => <strong className="money">{money(r.available)}</strong>, sortValue: (r) => r.available, align: 'right' },
      ]} />
  );
}

export function RefundsTab({ onInvoice }: { onInvoice: (id: string) => void }) {
  const L = useLookups();
  const { can, user } = useSession();
  const toast = useToast();
  const rows = useLive(() => db.refunds.toArray(), []);
  const act = async (f: () => Promise<void>, ok: string) => { try { await f(); toast.success(ok); } catch (e) { toast.error('Not done', errText(e)); } };
  const actions = (r: Refund) => (
    <span className="row-actions" style={{ marginTop: 0 }} onClick={(e) => e.stopPropagation()}>
      {r.status === 'Pending Approval' && <>
        <button type="button" className="btn btn--sm btn--primary" data-tour="btn-approve-refund" disabled={!can('billing.approve') || r.requestedById === user?.id} title={!can('billing.approve') ? 'Manager approval required' : r.requestedById === user?.id ? 'The requester cannot approve' : undefined} onClick={() => act(() => decideRefund(r.id, true), 'Refund approved')}>Approve</button>
        <button type="button" className="btn btn--sm" disabled={!can('billing.approve')} onClick={() => act(() => decideRefund(r.id, false, 'Rejected'), 'Refund rejected')}>Reject</button>
      </>}
      {r.status === 'Approved' && <button type="button" className="btn btn--sm btn--primary" disabled={!can('billing.payment')} onClick={() => act(() => processRefund(r.id), 'Refund processed (simulated)')}>Process</button>}
      <PrintLink kind="refund" id={r.id} className="btn btn--sm btn--ghost" />
    </span>
  );
  return (
    <DataTable rows={L.ready ? rows : undefined} rowKey={(r) => r.id} onRowClick={(r) => r.invoiceId && onInvoice(r.invoiceId)} exportName="refunds" emptyTitle="No refunds"
      searchText={(r) => `${r.id} ${r.coupleId} ${r.invoiceId ?? ''} ${r.paymentId} ${L.coupleName(r.coupleId)}`}
      initialFilters={{ st: 'open' }}
      filters={[{ key: 'st', label: 'Status', options: [{ value: 'open', label: 'Needs action' }, ...['Pending Approval', 'Approved', 'Rejected', 'Processed'].map((s) => ({ value: s, label: s }))], test: (r, v) => (v === 'open' ? r.status === 'Pending Approval' || r.status === 'Approved' : r.status === v) }]}
      columns={[
        { key: 'id', header: 'Refund', render: (r) => <span className="mono">{r.id}</span>, sortValue: (r) => r.id },
        { key: 'c', header: 'Couple', render: (r) => <div><div className="cell-title">{L.coupleName(r.coupleId)}</div><div className="cell-sub mono">{r.source} · {r.sourceId ?? r.invoiceId}</div></div> },
        { key: 'p', header: 'Against', render: (r) => <span className="mono">{r.paymentId}</span>, hideOnMobile: true },
        { key: 'why', header: 'Reason', render: (r) => <span style={{ fontSize: 12 }}>{r.reason}</span>, hideOnMobile: true },
        { key: 'when', header: 'Requested', render: (r) => <span>{fmtDateTime(r.requestedAt)}<div className="cell-sub">{L.userName(r.requestedById)}</div></span>, sortValue: (r) => r.requestedAt },
        { key: 'a', header: 'Amount', render: (r) => <strong className="money">{money(r.amount)}</strong>, sortValue: (r) => r.amount, align: 'right' },
        { key: 's', header: 'Status', render: (r) => <StatusBadge status={r.status} size="sm" />, sortValue: (r) => r.status },
        { key: 'x', header: '', render: actions },
      ]} />
  );
}

export function ServicesTab() {
  const { can } = useSession();
  const toast = useToast();
  const cfg = useConfig();
  const rows = useLive(() => db.services.toArray(), []);
  const [edit, setEdit] = useState<ServiceItem | null>(null);
  const [price, setPrice] = useState('');
  const [tax, setTax] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const editable = can('billing.packages');
  return (
    <>
      <DataTable rows={rows} rowKey={(r) => r.code} onRowClick={editable ? (r) => { setEdit(r); setPrice(String(r.price)); setTax(r.taxCode); setErr(null); } : undefined} exportName="service-catalogue"
        searchText={(r) => `${r.code} ${r.name} ${r.category} ${r.department}`} searchPlaceholder="Search the service catalogue"
        filters={[
          { key: 'cat', label: 'Category', options: Array.from(new Set((rows ?? []).map((r) => r.category))).map((c) => ({ value: c, label: c })), test: (r, v) => r.category === v },
          { key: 'act', label: 'Active', options: [{ value: 'y', label: 'Active' }, { value: 'n', label: 'Inactive' }], test: (r, v) => r.active === (v === 'y') },
        ]}
        toolbar={!editable ? <span className="subtle" style={{ fontSize: 12 }}>View only — price changes need the Billing role</span> : <span className="subtle" style={{ fontSize: 12 }}>Click a service to edit its price, tax or status</span>}
        columns={[
          { key: 'code', header: 'Code', render: (r) => <span className="mono">{r.code}</span>, sortValue: (r) => r.code },
          { key: 'n', header: 'Service', render: (r) => <div><div className="cell-title">{r.name}</div><div className="cell-sub">{r.department} · {r.chargingRule}</div></div>, sortValue: (r) => r.name },
          { key: 'c', header: 'Category', render: (r) => r.category, sortValue: (r) => r.category, hideOnMobile: true },
          { key: 't', header: 'Tax', render: (r) => <span className="mono">{r.taxCode}</span>, hideOnMobile: true },
          { key: 'pk', header: 'Package-eligible', render: (r) => (r.packageEligible ? 'Yes' : 'No'), hideOnMobile: true },
          { key: 'p', header: 'Price', render: (r) => <span className="money">{money(r.price)}</span>, sortValue: (r) => r.price, align: 'right' },
          { key: 's', header: 'Status', render: (r) => <StatusBadge status={r.active ? 'Active' : 'Inactive'} size="sm" />, sortValue: (r) => String(r.active) },
        ]} />
      {edit && (
        <Dialog title={`${edit.name}`} onClose={() => setEdit(null)} footer={<>
          <button type="button" className="btn" onClick={() => setEdit(null)}>Cancel</button>
          <button type="button" className="btn" onClick={async () => { try { await updateService(edit.code, { active: !edit.active }); toast.success(edit.active ? 'Service deactivated' : 'Service activated', edit.code); setEdit(null); } catch (e) { setErr(errText(e)); } }}>{edit.active ? 'Deactivate' : 'Activate'}</button>
          <button type="button" className="btn btn--primary" onClick={async () => { try { await updateService(edit.code, { price: Number(price), taxCode: tax }); toast.success('Service updated', `${edit.code} · future invoices use the new price`); setEdit(null); } catch (e) { setErr(errText(e)); } }}>Save</button>
        </>}>
          <div className="stack">
            <p className="subtle mono">{edit.code} · {edit.category}</p>
            <div className="form-grid">
              <label className="field"><span className="field__label">Price (₹)</span><input className="input" type="number" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
              <label className="field"><span className="field__label">Tax</span><select className="select" value={tax} onChange={(e) => setTax(e.target.value)}>{cfg.taxes.map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}</select></label>
            </div>
            <p className="subtle" style={{ fontSize: 12 }}>Issued invoices and estimates keep the price they were created with.</p>
            {err && <p className="field__error">{err}</p>}
          </div>
        </Dialog>
      )}
    </>
  );
}
