import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgePercent, Ban, CircleAlert, Download, HandCoins, Printer, ReceiptText, RotateCcw, Undo2, Wallet, PlusCircle, ArrowRightLeft } from 'lucide-react';
import { Drawer } from '../../components/ui/Overlay';
import { StatusBadge } from '../../components/ui/Badge';
import { useLookups } from '../../hooks/useLookups';
import { useLive } from '../../hooks/useLive';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { db } from '../../data/db';
import { recordPayment } from '../../services/workflows';
import { addInvoiceLine, advanceBalance, collectPayment, allocateAdvance, applyDiscount, cancelInvoice, decideDiscount, decideRefund, invoiceCalc, issueInvoice, processRefund, refundable, requestRefund } from '../../services/billing/service';
import { invoicePdf } from '../../services/billing/pdf';
import { fmtDate, fmtDateTime } from '../../utils/format';
import { errText, money, pdfCtx, printPdf, savePdf, ServiceSearch } from './shared';
import type { Payment } from '../../types/entities';

export function InvoiceDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const L = useLookups();
  const { can, user } = useSession();
  const toast = useToast();
  const d = useLive(async () => {
    const r = await invoiceCalc(id);
    const [payments, allocs, refunds] = await Promise.all([db.payments.where('invoiceId').equals(id).toArray(), db.allocations.where('invoiceId').equals(id).toArray(), db.refunds.where('invoiceId').equals(id).toArray()]);
    const refundableBy = new Map<string, number>();
    for (const p of payments) refundableBy.set(p.id, await refundable(p.id));
    const advances: { p: Payment; available: number }[] = [];
    for (const p of (await db.payments.where('coupleId').equals(r.inv.coupleId).toArray()).filter((x) => x.advance)) { const b = await advanceBalance(p.id); if (b.available > 0) advances.push({ p, available: b.available }); }
    const audit = (await db.audit.where('entityId').equals(id).toArray()).sort((a, b) => b.at.localeCompare(a.at));
    return { ...r, payments, allocs, refunds, refundableBy, advances, audit };
  }, [id]);
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<Payment['mode']>('UPI');
  const [ref, setRef] = useState('');
  const [card, setCard] = useState('4111');
  const [err, setErr] = useState<string | null>(null);
  const [dKind, setDKind] = useState<'Percent' | 'Fixed' | 'Waiver'>('Percent');
  const [dVal, setDVal] = useState('5');
  const [dReason, setDReason] = useState('');
  const [adv, setAdv] = useState('');
  const [advAmt, setAdvAmt] = useState('');
  const [rPay, setRPay] = useState('');
  const [rAmt, setRAmt] = useState('');
  const [rReason, setRReason] = useState('');
  const [cReason, setCReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (d) setAmount((a) => a || String(d.c.outstanding)); }, [d]);
  if (!d) return null;
  const { inv, c } = d;
  const open = ['Issued', 'Partially Paid', 'Overdue'].includes(inv.status);
  const act = async (f: () => Promise<unknown>, ok: string, msg?: (r: unknown) => string) => {
    setErr(null); setBusy(true);
    try { const r = await f(); toast.success(ok, msg?.(r)); return true; } catch (e) { setErr(errText(e)); toast.error('Not done', errText(e)); return false; } finally { setBusy(false); }
  };
  const pdf = async (print?: boolean) => {
    try {
      const doc = await invoicePdf(inv, c, await pdfCtx(inv.coupleId), d.payments.filter((p) => p.amount > 0).map((p) => ({ id: p.id, date: p.date, mode: p.mode, amount: p.amount, ref: p.reference })));
      if (print) { const r = printPdf(doc, inv.id); toast.info(r === 'opened' ? 'Print preview opened' : 'Pop-up blocked — PDF downloaded instead', inv.id); }
      else toast.success('PDF downloaded', savePdf(doc, inv.id));
    } catch (e) { toast.error('PDF not generated', errText(e)); }
  };
  const pd = inv.pendingDiscount;
  return (
    <Drawer wide title={<span className="mono">{inv.id}</span>} subtitle={<>{L.coupleName(inv.coupleId)} · {fmtDate(inv.date)}{inv.cycleId ? ` · ${inv.cycleId}` : ''}</>} onClose={onClose}
      footer={<div className="drawer-actions">
        <button type="button" className="btn btn--sm" onClick={() => pdf()} data-tour="btn-invoice-pdf"><Download aria-hidden /> Download PDF</button>
        <button type="button" className="btn btn--sm" onClick={() => pdf(true)}><Printer aria-hidden /> Print</button>
        {inv.status === 'Draft' && <button type="button" className="btn btn--sm btn--primary" disabled={!can('billing.invoice')} onClick={() => act(() => issueInvoice(inv.id), 'Invoice generated')}>Generate invoice</button>}
      </div>}>
      <div className="stack">
        <div className="appt-hero">
          <StatusBadge status={inv.status === 'Issued' ? 'Pending Payment' : inv.status} />
          <span className="badge badge--outline">{inv.source ?? 'Manual'}{inv.sourceId ? ` · ${inv.sourceId}` : ''}</span>
          {inv.dueDate && <span className="subtle" style={{ fontSize: 12 }}>Due {fmtDate(inv.dueDate)}</span>}
          {inv.estimateId && <Link className="linklike" to={`/billing/estimates/${inv.estimateId}`}>From estimate {inv.estimateId}</Link>}
          {inv.packageAssignmentId && <Link className="linklike" to={`/billing?view=packages&assignment=${inv.packageAssignmentId}`}>Package {inv.packageAssignmentId}</Link>}
        </div>
        <div className="dt__scroll">
          <table className="table inv-lines">
            <thead><tr><th>Item</th><th className="num">Qty</th><th className="num">Rate</th><th className="num">Discount</th><th className="num">Tax</th><th className="num">Total</th></tr></thead>
            <tbody>
              {inv.lines.map((l, i) => (
                <tr key={i}>
                  <td data-label="Item">{l.description}<small>{l.category}{l.serviceCode ? ` · ${l.serviceCode}` : ''}{l.taxCode ? ` · ${l.taxCode}` : ''}</small></td>
                  <td data-label="Qty" className="num">{l.qty}</td>
                  <td data-label="Rate" className="num">{money(l.rate)}</td>
                  <td data-label="Discount" className="num">{c.lines[i].discount ? `− ${money(c.lines[i].discount)}` : '—'}</td>
                  <td data-label="Tax" className="num">{c.lines[i].tax ? money(c.lines[i].tax) : '—'}</td>
                  <td data-label="Total" className="num"><strong>{money(c.lines[i].total)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="inv-totals" data-tour="invoice-totals">
          <div><span>Subtotal</span><span>{money(c.subtotal)}</span></div>
          {c.discount > 0 && <div><span>Discount{inv.discountReason ? ` (${inv.discountReason})` : ''}</span><span>− {money(c.discount)}</span></div>}
          {c.tax > 0 && <div><span>Tax</span><span>{money(c.tax)}</span></div>}
          <div className="is-grand"><span>Grand total</span><span>{money(c.grand)}</span></div>
          <div><span>Received</span><span className="money--pos">{money(c.paid + c.allocated)}</span></div>
          {c.refunded > 0 && <div><span>Refunded</span><span className="money--neg">− {money(c.refunded)}</span></div>}
          {c.refundPending > 0 && <div><span>Refund pending</span><span>{money(c.refundPending)}</span></div>}
          <div className={c.outstanding > 0 ? 'is-due' : ''}><span>Outstanding</span><span>{money(c.outstanding)}</span></div>
        </div>
        {pd && (
          <div className="pending-box">
            <span><strong>{pd.kind} of {money(pd.amount)} awaiting approval</strong> — requested by {L.userName(pd.requestedById)}: “{pd.reason}”</span>
            <button type="button" className="btn btn--sm btn--primary" disabled={!can('billing.approve') || pd.requestedById === user?.id || busy} title={!can('billing.approve') ? 'Manager approval required' : pd.requestedById === user?.id ? 'A different person must approve' : undefined} onClick={() => act(() => decideDiscount(inv.id, true), 'Discount approved')}>Approve</button>
            <button type="button" className="btn btn--sm" disabled={!can('billing.approve') || busy} onClick={() => act(() => decideDiscount(inv.id, false), 'Discount rejected')}>Reject</button>
          </div>
        )}
        {(d.payments.length > 0 || d.allocs.length > 0 || d.refunds.length > 0) && (
          <section>
            <h3 className="mini-title">Money received & returned</h3>
            <ul className="ledger" data-tour="ledger">
              {d.payments.map((p) => (
                <li key={p.id}><span className={`ledger__ico ${p.amount < 0 ? 'is-refund' : ''}`}>{p.amount < 0 ? <Undo2 /> : <HandCoins />}</span>
                  <span><strong className="mono">{p.id}</strong><span className="subtle">{fmtDate(p.date)} · {p.mode}{p.simulatedGateway ? ' (simulated gateway)' : ''} · {p.reference}{p.note ? ` · ${p.note}` : ''}</span></span>
                  <strong className={`money ${p.amount < 0 ? 'money--neg' : ''}`}>{money(p.amount)}</strong></li>
              ))}
              {d.allocs.map((a) => (
                <li key={a.id}><span className="ledger__ico is-alloc"><ArrowRightLeft /></span><span><strong className="mono">{a.id}</strong><span className="subtle">From advance {a.paymentId} · {fmtDateTime(a.at)}</span></span><strong className="money">{money(a.amount)}</strong></li>
              ))}
              {d.refunds.map((r) => (
                <li key={r.id}><span className="ledger__ico is-refund"><RotateCcw /></span>
                  <span><strong className="mono">{r.id} <StatusBadge status={r.status} size="sm" /></strong><span className="subtle">{r.reason} · requested by {L.userName(r.requestedById)}{r.reference ? ` · ${r.reference}` : ''}</span>
                    {(r.status === 'Pending Approval' || r.status === 'Approved') && (
                      <span className="row-actions" style={{ justifyContent: 'flex-start', marginTop: 6 }}>
                        {r.status === 'Pending Approval' && <>
                          <button type="button" className="btn btn--sm btn--primary" disabled={!can('billing.approve') || r.requestedById === user?.id} title={!can('billing.approve') ? 'Manager approval required' : r.requestedById === user?.id ? 'The requester cannot approve' : undefined} onClick={() => act(() => decideRefund(r.id, true), 'Refund approved')}>Approve</button>
                          <button type="button" className="btn btn--sm" disabled={!can('billing.approve')} onClick={() => act(() => decideRefund(r.id, false, 'Rejected from invoice'), 'Refund rejected')}>Reject</button>
                        </>}
                        {r.status === 'Approved' && <button type="button" className="btn btn--sm btn--primary" disabled={!can('billing.payment')} onClick={() => act(() => processRefund(r.id), 'Refund processed (simulated)')}>Process refund</button>}
                      </span>
                    )}
                  </span>
                  <strong className="money money--neg">− {money(r.amount)}</strong></li>
              ))}
            </ul>
          </section>
        )}
        {err && <div className="finding finding--hard"><CircleAlert aria-hidden /><div><strong>{err}</strong></div></div>}
        {open && c.outstanding > 0 && can('billing.payment') && (
          <form className="card" data-tour="form-payment" onSubmit={async (e) => {
            e.preventDefault();
            if (await act(() => (mode === 'Payment Gateway' ? collectPayment(inv.id, Number(amount), mode, ref, { cardLast4: card }) : recordPayment(inv.id, Number(amount), mode, ref)), 'Payment recorded', (r) => `Receipt ${r as string}`)) { setAmount(''); setRef(''); }
          }}>
            <div className="card__head"><h2><Wallet size={16} aria-hidden /> Record payment</h2><span className="subtle" style={{ fontSize: 12 }}>full or partial · {money(c.outstanding)} due</span></div>
            <div className="card__body form-grid">
              <label className="field"><span className="field__label">Amount (₹) <span className="field__req">*</span></span><input className="input" type="number" min={1} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
              <label className="field"><span className="field__label">Mode <span className="field__req">*</span></span><select className="select" value={mode} onChange={(e) => setMode(e.target.value as Payment['mode'])}>{(['UPI', 'Card', 'Cash', 'NEFT', 'Bank Transfer', 'Cheque', 'Payment Gateway'] as const).map((m) => <option key={m}>{m}</option>)}</select></label>
              {mode === 'Payment Gateway'
                ? <label className="field"><span className="field__label">Card last 4 <span className="sim-tag">SIM</span></span><input className="input" value={card} onChange={(e) => setCard(e.target.value)} placeholder="0002 = declined" /></label>
                : <label className="field"><span className="field__label">Reference {mode !== 'Cash' && <span className="field__req">*</span>}</span><input className="input" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Transaction / cheque no." /></label>}
            </div>
            <div className="card__foot">
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => setAmount(String(c.outstanding))}>Full balance</button>
              <button type="submit" className="btn btn--primary" disabled={busy}>Save receipt</button>
            </div>
          </form>
        )}
        {open && c.outstanding > 0 && d.advances.length > 0 && can('billing.payment') && (
          <details className="fold" open>
            <summary><ArrowRightLeft aria-hidden /> Use an advance ({d.advances.length} available)</summary>
            <div className="fold__body">
              <div className="form-grid">
                <label className="field"><span className="field__label">Advance</span><select className="select" value={adv} onChange={(e) => { setAdv(e.target.value); const x = d.advances.find((a) => a.p.id === e.target.value); setAdvAmt(x ? String(Math.min(x.available, c.outstanding)) : ''); }}><option value="">Select…</option>{d.advances.map((a) => <option key={a.p.id} value={a.p.id}>{a.p.id} · {money(a.available)} available</option>)}</select></label>
                <label className="field"><span className="field__label">Allocate (₹)</span><input className="input" type="number" value={advAmt} onChange={(e) => setAdvAmt(e.target.value)} /></label>
              </div>
              <div className="row-actions"><button type="button" className="btn btn--primary btn--sm" disabled={!adv || busy} onClick={() => act(() => allocateAdvance(adv, inv.id, Number(advAmt)), 'Advance allocated')}>Allocate</button></div>
            </div>
          </details>
        )}
        {open && (
          <details className="fold">
            <summary><BadgePercent aria-hidden /> Discount or waiver</summary>
            <div className="fold__body">
              <p className="subtle" style={{ fontSize: 12 }}>Your limit is set per role in configuration. Above it — or any full waiver — goes to a manager for approval.</p>
              <div className="segmented" role="group">{(['Percent', 'Fixed', 'Waiver'] as const).map((k) => <button key={k} type="button" aria-pressed={dKind === k} onClick={() => setDKind(k)}>{k === 'Percent' ? '%' : k === 'Fixed' ? '₹ Fixed' : 'Full waiver'}</button>)}</div>
              <div className="form-grid">
                {dKind !== 'Waiver' && <label className="field"><span className="field__label">{dKind === 'Percent' ? 'Percent' : 'Amount (₹)'}</span><input className="input" type="number" value={dVal} onChange={(e) => setDVal(e.target.value)} /></label>}
                <label className="field"><span className="field__label">Reason <span className="field__req">*</span></span><input className="input" value={dReason} onChange={(e) => setDReason(e.target.value)} placeholder="e.g. Repeat-cycle concession" /></label>
              </div>
              <div className="row-actions"><button type="button" className="btn btn--sm btn--primary" disabled={!can('billing.invoice') || busy} title={!can('billing.invoice') ? 'Billing role required' : undefined} onClick={() => act(() => applyDiscount(inv.id, { kind: dKind, value: Number(dVal), reason: dReason }), 'Discount', (r) => (r === 'Applied' ? 'Applied and totals recalculated' : 'Above your limit — sent for approval'))}>Apply</button></div>
            </div>
          </details>
        )}
        {(open || inv.status === 'Draft') && can('billing.invoice') && (
          <details className="fold">
            <summary><PlusCircle aria-hidden /> Add a service</summary>
            <div className="fold__body"><ServiceSearch exclude={inv.lines.map((l) => l.serviceCode ?? '')} onAdd={(s) => act(() => addInvoiceLine(inv.id, s.code, 1), 'Item added', () => s.name)} /></div>
          </details>
        )}
        {d.payments.some((p) => (d.refundableBy.get(p.id) ?? 0) > 0) && (
          <details className="fold">
            <summary><Undo2 aria-hidden /> Request a refund</summary>
            <div className="fold__body">
              <p className="subtle" style={{ fontSize: 12 }}>A refund is its own transaction against the original payment. It is approved by a manager, then processed — the payment is never edited or deleted.</p>
              <div className="form-grid">
                <label className="field"><span className="field__label">Original payment</span><select className="select" value={rPay} onChange={(e) => { setRPay(e.target.value); setRAmt(String(d.refundableBy.get(e.target.value) ?? '')); }}><option value="">Select…</option>{d.payments.filter((p) => (d.refundableBy.get(p.id) ?? 0) > 0).map((p) => <option key={p.id} value={p.id}>{p.id} · {p.mode} · {money(d.refundableBy.get(p.id)!)} refundable</option>)}</select></label>
                <label className="field"><span className="field__label">Amount (₹)</span><input className="input" type="number" value={rAmt} onChange={(e) => setRAmt(e.target.value)} /></label>
                <label className="field" style={{ gridColumn: '1 / -1' }}><span className="field__label">Reason <span className="field__req">*</span></span><input className="input" value={rReason} onChange={(e) => setRReason(e.target.value)} /></label>
              </div>
              <div className="row-actions"><button type="button" className="btn btn--sm btn--primary" disabled={!rPay || !can('billing.payment') || busy} onClick={() => act(() => requestRefund({ paymentId: rPay, amount: Number(rAmt), reason: rReason }), 'Refund requested', (r) => `${r as string} — awaiting approval`)}>Request refund</button></div>
            </div>
          </details>
        )}
        {inv.status !== 'Cancelled' && can('billing.invoice') && (
          <details className="fold">
            <summary><Ban aria-hidden /> Cancel invoice</summary>
            <div className="fold__body">
              {c.netReceived > 0 ? <p className="subtle">{money(c.netReceived)} has been received — refund it first; a paid invoice is never silently cancelled.</p> : <>
                <label className="field"><span className="field__label">Reason <span className="field__req">*</span></span><input className="input" value={cReason} onChange={(e) => setCReason(e.target.value)} /></label>
                <div className="row-actions"><button type="button" className="btn btn--sm btn--danger" disabled={cReason.trim().length < 5 || busy} onClick={() => act(() => cancelInvoice(inv.id, cReason), 'Invoice cancelled')}>Cancel invoice</button></div>
              </>}
            </div>
          </details>
        )}
        <details className="fold">
          <summary><ReceiptText aria-hidden /> Audit trail ({d.audit.length})</summary>
          <div className="fold__body">
            <ol className="audit-tl">{d.audit.map((a) => <li key={a.id}><span className="audit-tl__dot" aria-hidden /><div><strong>{a.action}</strong><p className="subtle">{fmtDateTime(a.at)} · {L.userName(a.userId)} · {a.summary}</p></div></li>)}</ol>
          </div>
        </details>
        <p className="subtle" style={{ fontSize: 12 }}>Demonstration billing. Tax rates are illustrative configuration. The payment gateway is simulated.</p>
      </div>
    </Drawer>
  );
}
