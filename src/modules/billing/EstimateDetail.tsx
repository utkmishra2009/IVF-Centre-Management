/* Estimate document: A4 preview, real PDF, share (simulated), acknowledge, revise with change highlighting, convert, compare. */
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Copy, Download, Printer, Send, CheckCircle2, GitBranch, Files, Ban, ReceiptText, PenLine, CircleAlert, BarChart3 } from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Dialog } from '../../components/ui/Overlay';
import { StatusBadge } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/Misc';
import { useLookups } from '../../hooks/useLookups';
import { useLive } from '../../hooks/useLive';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { db } from '../../data/db';
import { calcEstimate } from '../../services/billing/calc';
import { acknowledgeEstimate, cancelEstimate, compareWithActual, convertToInvoice, duplicateEstimate, effectiveEstimateStatus, generateEstimate, shareEstimate } from '../../services/billing/estimates';
import { estimatePdf } from '../../services/billing/pdf';
import { fmtDate, fmtDateTime } from '../../utils/format';
import { EstimateSheet } from './EstimateSheet';
import { errText, money, pdfCtx, printPdf, savePdf } from './shared';
import type { Estimate } from '../../types/entities';

type Dlg = null | 'share' | 'ack' | 'convert' | 'cancel';

export function EstimateDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const L = useLookups();
  const { can } = useSession();
  const toast = useToast();
  const d = useLive(async () => {
    const e = await db.estimates.get(id);
    if (!e) return null;
    const [services, packages, versions, couple, cycles] = await Promise.all([db.services.toArray(), db.packages.toArray(), db.estimates.where('rootId').equals(e.rootId).toArray(), db.couples.get(e.coupleId), db.cycles.where('coupleId').equals(e.coupleId).toArray()]);
    const [female, male] = await Promise.all([db.patients.get(couple!.femaleId), db.patients.get(couple!.maleId)]);
    const audit = (await db.audit.where('entityId').equals(id).toArray()).sort((a, b) => b.at.localeCompare(a.at));
    const prev = versions.find((v) => v.supersededBy === e.id);
    const cmp = e.status === 'Converted to Invoice' || e.status === 'Accepted' ? await compareWithActual(id) : null;
    return { e, services, packages, cycles: cycles.filter((y) => ['Active', 'Planned', 'On Hold'].includes(y.status)), versions: versions.sort((a, b) => b.version - a.version), couple: couple!, female: female!, male: male!, audit, prev, cmp };
  }, [id]);
  const [dlg, setDlg] = useState<Dlg>(null);
  const [by, setBy] = useState('');
  const [decision, setDecision] = useState<'Accepted' | 'Rejected' | 'Pending Discussion'>('Accepted');
  const [remarks, setRemarks] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [approve, setApprove] = useState(false);
  const [cyc, setCyc] = useState('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const name = useMemo(() => {
    const m = new Map<string, string>([...(d?.services ?? []).map((s) => [s.code, s.name] as [string, string]), ...(d?.packages ?? []).map((p) => [`PKG:${p.id}`, p.name] as [string, string])]);
    return (c: string) => m.get(c) ?? c;
  }, [d]);
  const catOf = useMemo(() => { const m = new Map((d?.services ?? []).map((s) => [s.code, s.category as string])); return (c: string) => m.get(c) ?? 'Additional'; }, [d]);
  if (d === undefined) return null;
  if (!d) return <EmptyState title={`Estimate ${id} not found`} action={<Link className="btn btn--primary" to="/billing?view=estimates">All estimates</Link>} />;
  const { e } = d;
  const st = effectiveEstimateStatus(e);
  const c = calcEstimate(e, catOf);
  const canEdit = can('billing.invoice');
  const run = async (f: () => Promise<unknown>, ok: string, msg?: (r: unknown) => string) => {
    setErr(null);
    try { const r = await f(); toast.success(ok, msg?.(r)); setDlg(null); return r; } catch (x) { setErr(errText(x)); return undefined; }
  };
  const pdf = async (print?: boolean) => {
    try {
      const doc = await estimatePdf(e, c, await pdfCtx(e.coupleId), L.userName(e.createdById));
      if (print) { const r = printPdf(doc, `${e.id}-v${e.version}`); toast.info(r === 'opened' ? 'Print preview opened in a new tab' : 'Pop-up blocked — PDF downloaded instead'); }
      else toast.success('PDF downloaded', savePdf(doc, `${e.id}-v${e.version}`));
    } catch (x) { toast.error('PDF not generated', errText(x)); }
  };
  const live = ['Generated', 'Shared', 'Pending Discussion'].includes(st);
  const why = (ok: boolean, w: string) => (ok ? undefined : w);
  const billable = e.items.filter((i) => !i.packageCovered && (i.kind === 'Included' || (i.kind === 'Optional' && i.include)));
  // change highlighting vs previous version
  const diff = d.prev ? (() => {
    const before = new Map(d.prev!.items.map((i) => [i.serviceCode, i]));
    const after = new Map(e.items.map((i) => [i.serviceCode, i]));
    const rows: { code: string; kind: 'add' | 'del' | 'diff'; text: string }[] = [];
    for (const [k, v] of after) { const b = before.get(k); if (!b) rows.push({ code: k, kind: 'add', text: `Added × ${v.qty} (${v.kind})` }); else if (b.qty !== v.qty || b.kind !== v.kind || b.discount !== v.discount || b.include !== v.include) rows.push({ code: k, kind: 'diff', text: `${b.qty} → ${v.qty}${b.kind !== v.kind ? ` · ${b.kind} → ${v.kind}` : ''}${b.discount !== v.discount ? ` · discount ${b.discount} → ${v.discount}` : ''}${b.include !== v.include ? ` · ${v.include ? 'now included' : 'no longer included'}` : ''}` }); }
    for (const [k] of before) if (!after.has(k)) rows.push({ code: k, kind: 'del', text: 'Removed' });
    const pc = calcEstimate(d.prev!, catOf);
    return { rows, before: pc.total };
  })() : null;
  return (
    <>
      <PageHeader title={<>Estimate <span className="mono">{e.id}</span></>} description={<>{L.coupleName(e.coupleId)} · {e.treatmentType} · v{e.version} <StatusBadge status={st} size="sm" /></>} crumbs={[{ label: 'Operations' }, { label: 'Billing', to: '/billing?view=estimates' }, { label: e.id }]} />
      <div className="doc-toolbar no-print" data-tour="estimate-toolbar">
        {st === 'Draft' && <>
          <button type="button" className="btn btn--primary" disabled={!canEdit} title={why(canEdit, 'Billing role required')} onClick={() => run(() => generateEstimate(e.id), 'Estimate generated', () => 'Validity set; this version is now frozen')} data-tour="btn-generate-estimate"><ReceiptText aria-hidden /> Generate</button>
          <button type="button" className="btn" disabled={!canEdit} onClick={() => nav(`/billing/estimates/new?edit=${e.id}`)}><PenLine aria-hidden /> Edit draft</button>
        </>}
        <button type="button" className="btn" onClick={() => pdf()} data-tour="btn-estimate-pdf"><Download aria-hidden /> PDF</button>
        <button type="button" className="btn" onClick={() => pdf(true)}><Printer aria-hidden /> Print</button>
        <button type="button" className="btn" disabled={!live || !canEdit} title={why(live, st === 'Expired' ? 'Expired — revise first' : `Not shareable while ${st}`)} onClick={() => setDlg('share')}><Send aria-hidden /> Share</button>
        <button type="button" className="btn" disabled={!live || !canEdit} title={why(live, st === 'Expired' ? 'Expired — revise to issue a current version' : `Cannot acknowledge a ${st} estimate`)} onClick={() => { setBy(`${d.female.firstName} ${d.female.lastName}`); setDlg('ack'); }} data-tour="btn-ack"><CheckCircle2 aria-hidden /> Acknowledge</button>
        <button type="button" className="btn" disabled={!(st === 'Accepted' || st === 'Expired') || !!e.convertedInvoiceId || !canEdit} title={e.convertedInvoiceId ? `Already converted to ${e.convertedInvoiceId}` : why(st === 'Accepted' || st === 'Expired', 'Only an accepted estimate can be converted')} onClick={() => { setPicked([...billable.map((i) => i.serviceCode), ...(e.method === 'Package' ? ['PACKAGE'] : [])]); setDlg('convert'); }} data-tour="btn-convert"><ReceiptText aria-hidden /> Convert to invoice</button>
        <button type="button" className="btn" disabled={['Draft', 'Revised', 'Converted to Invoice', 'Cancelled'].includes(e.status) || !canEdit} title={why(!['Draft', 'Revised', 'Converted to Invoice', 'Cancelled'].includes(e.status), e.status === 'Draft' ? 'Edit the draft instead' : `A ${e.status} estimate cannot be revised`)} onClick={() => nav(`/billing/estimates/new?revise=${e.id}`)} data-tour="btn-revise"><GitBranch aria-hidden /> Revise</button>
        <button type="button" className="btn btn--ghost" disabled={!canEdit} onClick={async () => { const nid = await run(() => duplicateEstimate(e.id), 'Duplicated as a new draft'); if (nid) nav(`/billing/estimates/${nid as string}`); }}><Files aria-hidden /> Duplicate</button>
        <button type="button" className="btn btn--ghost" onClick={async () => { try { await navigator.clipboard.writeText(e.id); toast.success('Estimate number copied', e.id); } catch { toast.warning('Clipboard unavailable', `Copy manually: ${e.id}`); } }}><Copy aria-hidden /> Copy no.</button>
        <button type="button" className="btn btn--danger-ghost" disabled={['Converted to Invoice', 'Cancelled', 'Revised'].includes(e.status) || !canEdit} onClick={() => setDlg('cancel')}><Ban aria-hidden /> Cancel</button>
      </div>
      {err && <div className="finding finding--hard" style={{ marginBottom: 12 }}><CircleAlert aria-hidden /><div><strong>{err}</strong></div></div>}
      <div className="est-layout">
        <div className="a4-wrap"><EstimateSheet e={e} c={c} couple={d.couple} female={d.female} male={d.male} name={name} status={st} preparedBy={L.userName(e.createdById)} /></div>
        <div className="stack">
          <section className="card">
            <div className="card__head"><h2>Summary</h2></div>
            <div className="card__body summary-list">
              <div className="summary-list__row"><span>Expected</span><strong>{money(c.total)}</strong></div>
              <div className="summary-list__row"><span>Range</span><strong>{money(c.scenarios.min)} – {money(c.scenarios.max)}</strong></div>
              <div className="summary-list__row"><span>Valid until</span><strong>{e.validTill ? fmtDate(e.validTill) : 'Draft'}</strong></div>
              <div className="summary-list__row"><span>Shared</span><strong>{e.sharedVia?.length ? e.sharedVia.join(', ') : '—'}</strong></div>
              <div className="summary-list__row"><span>Acknowledged</span><strong>{e.acknowledgement ? `${e.acknowledgement.decision} · ${e.acknowledgement.by}` : '—'}</strong></div>
              <div className="summary-list__row"><span>Invoice</span><strong>{e.convertedInvoiceId ? <Link className="linklike mono" to={`/billing?invoice=${e.convertedInvoiceId}`}>{e.convertedInvoiceId}</Link> : '—'}</strong></div>
            </div>
          </section>
          {diff && (
            <section className="card" data-tour="estimate-diff">
              <div className="card__head"><h2>Changes from v{d.prev!.version}</h2></div>
              <div className="card__body stack">
                <p className="subtle" style={{ margin: 0, fontSize: 12.5 }}>Reason: {e.revisionReason}</p>
                <table className="cmp"><tbody>{diff.rows.map((r) => <tr key={r.code} className={`is-${r.kind}`}><td>{name(r.code)}</td><td>{r.text}</td></tr>)}{!diff.rows.length && <tr><td colSpan={2}>No item changes (discount or notes only)</td></tr>}</tbody>
                  <tfoot><tr><td>Total</td><td className="num">{money(diff.before)} → {money(c.total)}</td></tr></tfoot></table>
              </div>
            </section>
          )}
          <section className="card">
            <div className="card__head"><h2>Versions</h2></div>
            <div className="card__body"><ul className="versions">{d.versions.map((v: Estimate) => <li key={v.id} className={v.id === e.id ? 'is-current' : ''}><Link className="linklike mono" to={`/billing/estimates/${v.id}`}>v{v.version} · {v.id}</Link><StatusBadge status={effectiveEstimateStatus(v)} size="sm" /><span className="subtle">{fmtDate(v.createdAt)}</span></li>)}</ul></div>
          </section>
          {d.cmp && (
            <section className="card" data-tour="estimate-vs-actual">
              <div className="card__head"><h2><BarChart3 size={16} aria-hidden /> Estimate vs actual</h2></div>
              <div className="card__body dt__scroll">
                <table className="cmp"><thead><tr><th>Category</th><th className="num">Estimated</th><th className="num">Billed</th><th className="num">Variance</th></tr></thead>
                  <tbody>{d.cmp.rows.map((r) => <tr key={r.category} className={r.variance > 0 ? 'is-diff' : ''}><td>{r.category}</td><td className="num">{money(r.estimated)}</td><td className="num">{money(r.actual)}</td><td className="num">{r.variance > 0 ? '+' : ''}{money(r.variance)}</td></tr>)}</tbody>
                  <tfoot><tr><td>Total</td><td className="num">{money(d.cmp.total.estimated)}</td><td className="num">{money(d.cmp.total.actual)}</td><td className="num">{money(d.cmp.total.variance)}</td></tr></tfoot></table>
                <p className="subtle" style={{ fontSize: 11.5 }}>Billed = invoices linked to this estimate or its cycle ({d.cmp.invoices.join(', ') || 'none yet'}).</p>
              </div>
            </section>
          )}
          <details className="fold">
            <summary>Audit trail ({d.audit.length})</summary>
            <div className="fold__body"><ol className="audit-tl">{d.audit.map((a) => <li key={a.id}><span className="audit-tl__dot" aria-hidden /><div><strong>{a.action}</strong><p className="subtle">{fmtDateTime(a.at)} · {L.userName(a.userId)} · {a.summary}</p></div></li>)}</ol></div>
          </details>
        </div>
      </div>
      {dlg === 'share' && (
        <Dialog title="Share the estimate" onClose={() => setDlg(null)} footer={<button type="button" className="btn" onClick={() => setDlg(null)}>Close</button>}>
          <div className="stack">
            <p className="subtle">Email and WhatsApp are <strong>simulated</strong> — nothing leaves this browser. Switch the messaging integration to “failure” in the Demo Centre to see the error path.</p>
            <div className="row-actions" style={{ justifyContent: 'flex-start' }}>
              {(['Email', 'WhatsApp', 'Printed copy'] as const).map((ch) => <button key={ch} type="button" className="btn" onClick={() => run(() => shareEstimate(e.id, ch), 'Estimate shared', (r) => r as string)}>{ch}</button>)}
            </div>
            {err && <p className="field__error">{err}</p>}
          </div>
        </Dialog>
      )}
      {dlg === 'ack' && (
        <Dialog title="Record the couple’s acknowledgement" onClose={() => setDlg(null)} footer={<>
          <button type="button" className="btn" onClick={() => setDlg(null)}>Cancel</button>
          <button type="button" className="btn btn--primary" onClick={() => run(() => acknowledgeEstimate(e.id, { decision, by, remarks }), `Marked ${decision.toLowerCase()}`, () => 'No invoice was created')}>Save</button>
        </>}>
          <div className="stack">
            <div className="segmented" role="group">{(['Accepted', 'Pending Discussion', 'Rejected'] as const).map((k) => <button key={k} type="button" aria-pressed={decision === k} onClick={() => setDecision(k)}>{k}</button>)}</div>
            <label className="field"><span className="field__label">Acknowledged by</span><input className="input" value={by} onChange={(x) => setBy(x.target.value)} /></label>
            <label className="field"><span className="field__label">Remarks</span><input className="input" value={remarks} onChange={(x) => setRemarks(x.target.value)} /></label>
            <p className="subtle" style={{ fontSize: 12 }}>Acceptance never creates an invoice or collects payment.</p>
            {err && <p className="field__error">{err}</p>}
          </div>
        </Dialog>
      )}
      {dlg === 'convert' && (
        <Dialog title="Convert to invoice" onClose={() => setDlg(null)} footer={<>
          <button type="button" className="btn" onClick={() => setDlg(null)}>Cancel</button>
          <button type="button" className="btn btn--primary" disabled={!picked.length} onClick={async () => { const inv = await run(() => convertToInvoice(e.id, { serviceCodes: picked, coupleId: e.coupleId, approveExpired: approve, cycleId: cyc || undefined }), 'Invoice created from estimate', (r) => r as string); if (inv) nav(`/billing?invoice=${inv as string}`); }} data-tour="btn-confirm-convert">Create invoice</button>
        </>}>
          <div className="stack">
            <p className="subtle">Confirm the services actually billable now. Package-covered items are never billed again. The estimate is preserved and linked.</p>
            <ul className="checklist">
              {e.method === 'Package' && <li><label className="check"><input type="checkbox" checked={picked.includes('PACKAGE')} onChange={(x) => setPicked((p) => (x.target.checked ? [...p, 'PACKAGE'] : p.filter((y) => y !== 'PACKAGE')))} /> {name(`PKG:${e.packageId}`)} — assign package & invoice {money(e.packagePrice ?? 0)}</label></li>}
              {e.items.filter((i) => !i.packageCovered && i.kind !== 'Excluded').map((i) => (
                <li key={i.serviceCode}><label className="check"><input type="checkbox" checked={picked.includes(i.serviceCode)} onChange={(x) => setPicked((p) => (x.target.checked ? [...p, i.serviceCode] : p.filter((y) => y !== i.serviceCode)))} /> {name(i.serviceCode)} × {i.qty} {i.kind !== 'Included' && <span className="badge">{i.kind}</span>}</label></li>
              ))}
            </ul>
            {!e.cycleId && e.method === 'Package' && picked.includes('PACKAGE') && (
              <label className="field"><span className="field__label">Treatment cycle for the package <span className="field__req">*</span></span>
                <select className="select" value={cyc} onChange={(x) => setCyc(x.target.value)}><option value="">Select the cycle…</option>{d.cycles.map((y) => <option key={y.id} value={y.id}>{y.id} · {y.type} · {y.status}</option>)}</select>
                {!d.cycles.length && <span className="field__hint">No open cycle yet — start the cycle first, or untick the package to bill only the additional items.</span>}
              </label>
            )}
            {st === 'Expired' && <label className="check"><input type="checkbox" checked={approve} disabled={!can('billing.approve')} onChange={(x) => setApprove(x.target.checked)} /> I approve converting this expired estimate {!can('billing.approve') && '(manager / administrator only)'}</label>}
            {err && <p className="field__error">{err}</p>}
          </div>
        </Dialog>
      )}
      {dlg === 'cancel' && (
        <Dialog title="Cancel estimate" onClose={() => setDlg(null)} footer={<>
          <button type="button" className="btn" onClick={() => setDlg(null)}>Keep</button>
          <button type="button" className="btn btn--danger" disabled={reason.trim().length < 5} onClick={() => run(() => cancelEstimate(e.id, reason), 'Estimate cancelled')}>Cancel estimate</button>
        </>}>
          <label className="field"><span className="field__label">Reason <span className="field__req">*</span></span><input className="input" value={reason} onChange={(x) => setReason(x.target.value)} /></label>
          {err && <p className="field__error">{err}</p>}
        </Dialog>
      )}
    </>
  );
}
