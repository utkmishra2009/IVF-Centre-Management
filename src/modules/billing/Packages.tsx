/* Package master, assignment workflow (compare → review → confirm → invoice) and assignment detail. */
import { PrintLink } from '../../components/ui/PrintLink';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Minus, PackagePlus, CalendarPlus2, PauseCircle, PlayCircle, Ban, Lock, Receipt, CircleAlert } from 'lucide-react';
import { Drawer, Dialog } from '../../components/ui/Overlay';
import { StatusBadge, TypeTag } from '../../components/ui/Badge';
import { DataTable } from '../../components/data/DataTable';
import { CouplePicker } from '../../components/data/CouplePicker';
import { StepRail, WizardFoot } from '../../components/ui/Wizard';
import { SpectrumRing } from '../../components/ui/Graphics';
import { useLookups } from '../../hooks/useLookups';
import { useLive } from '../../hooks/useLive';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { db } from '../../data/db';
import { assignPackage, cancelPackage, chargeService, ChargeConfirmationRequired, closePackage, effectiveStatus, extendPackage, milestones, refundEligibility, setPackageHold, utilisationOf } from '../../services/billing/packages';
import { diffDays, fmtDate, fmtDateTime, todayIST } from '../../utils/format';
import { errText, money, ServiceSearch } from './shared';
import type { IvfPackage, PackageAssignment, ServiceItem } from '../../types/entities';

function useSvcNames() {
  const s = useLive(() => db.services.toArray(), []);
  return useMemo(() => new Map((s ?? []).map((x) => [x.code, x])), [s]);
}

export function PackageCard({ p, on, onPick, compact }: { p: IvfPackage; on?: boolean; onPick?: () => void; compact?: boolean }) {
  const svc = useSvcNames();
  return (
    <section className={`pkg ${on ? 'is-on' : ''}`} data-tour={`pkg-${p.code ?? p.id}`}>
      <div className="pkg__head">
        <div><div className="pkg__name">{p.name}</div><div className="pkg__meta mono">{p.code} · {p.category}</div></div>
        <span style={{ display: 'flex', gap: 6 }}>{!p.active && <StatusBadge status="Inactive" size="sm" />}<TypeTag type={p.cycleType} /></span>
      </div>
      <div className="pkg__price">{money(p.price)}{p.basePrice && p.basePrice > p.price && <s>{money(p.basePrice)}</s>}</div>
      <div className="pkg__meta">Valid {p.validityDays ?? 180} days · {p.cyclesIncluded ?? 1} cycle{(p.cyclesIncluded ?? 1) > 1 ? 's' : ''} · {p.milestones?.length ?? 0} payment milestone{p.milestones?.length === 1 ? '' : 's'}</div>
      {!compact && p.description && <p className="pkg__meta" style={{ margin: 0 }}>{p.description}</p>}
      <div className="grid grid--2" style={{ gap: 10 }}>
        <div><h4 className="mini-title">Included</h4><ul>{(p.items ?? []).map((i) => <li key={i.serviceCode}><Check aria-hidden /> {svc.get(i.serviceCode)?.name ?? i.serviceCode}{i.qty > 1 ? ` × ${i.qty}` : ''}</li>)}{!p.items?.length && p.inclusions.map((x) => <li key={x}><Check aria-hidden /> {x}</li>)}</ul></div>
        <div><h4 className="mini-title">Excluded</h4><ul>{(p.excluded ?? []).map((c) => <li key={c} className="is-ex"><Minus aria-hidden /> {svc.get(c)?.name ?? c}</li>)}{!p.excluded?.length && p.exclusions.map((x) => <li key={x} className="is-ex"><Minus aria-hidden /> {x}</li>)}</ul></div>
      </div>
      {!compact && p.refundPolicy && <p className="pkg__meta" style={{ margin: 0 }}><strong>Refund policy:</strong> {p.refundPolicy}</p>}
      {onPick && <button type="button" className={`btn btn--sm ${on ? 'btn--primary' : ''}`} disabled={!p.active} title={!p.active ? 'Inactive package — cannot be assigned' : undefined} onClick={onPick}>{on ? 'Selected' : 'Choose this package'}</button>}
    </section>
  );
}

/* ---------------- assignment wizard ---------------- */
export function AssignPackageDrawer({ initialCouple, onClose, onDone }: { initialCouple?: string | null; onClose: () => void; onDone: (assignmentId: string, invoiceId: string) => void }) {
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [coupleId, setCoupleId] = useState<string | null>(initialCouple ?? null);
  const [cycleId, setCycleId] = useState('');
  const [pkgId, setPkgId] = useState<string | null>(null);
  const [cmp, setCmp] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cycles = useLive(async () => (coupleId ? (await db.cycles.where('coupleId').equals(coupleId).toArray()).filter((c) => ['Active', 'Planned', 'On Hold'].includes(c.status)) : []), [coupleId]);
  const existing = useLive(async () => (coupleId ? (await db.packageAssignments.where('coupleId').equals(coupleId).toArray()).filter((a) => ['Active', 'On Hold'].includes(effectiveStatus(a))) : []), [coupleId]);
  const packages = useLive(() => db.packages.toArray(), []);
  const svc = useSvcNames();
  const cycle = cycles?.find((c) => c.id === cycleId);
  const fit = (p: IvfPackage) => !cycle ? p.category === 'Assessment' : p.category !== 'Assessment' && (p.cycleType === cycle.type || (p.category === 'IVF + Freezing' && (cycle.type === 'IVF' || cycle.type === 'ICSI')));
  const pkg = packages?.find((p) => p.id === pkgId);
  const dup = existing?.find((a) => (a.cycleId ?? '') === cycleId);
  const blocked = step === 0 ? (!coupleId ? 'Select the couple.' : null) : step === 1 ? (dup ? `${dup.packageName} (${dup.id}) is already active for ${cycleId || 'this couple'} — duplicate assignment blocked.` : null) : step === 2 ? (!pkg ? 'Choose a package.' : null) : null;
  const toggleCmp = (id: string) => setCmp((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id].slice(-3)));
  const cmpPkgs = (packages ?? []).filter((p) => cmp.includes(p.id));
  const allCodes = Array.from(new Set(cmpPkgs.flatMap((p) => (p.items ?? []).map((i) => i.serviceCode))));
  return (
    <Drawer wide title="Assign a treatment package" subtitle="Compare, review and confirm — the package invoice is raised on confirmation" onClose={onClose}>
      <div className="stack">
        <StepRail steps={['Couple', 'Cycle', 'Package', 'Review & confirm']} current={step} onStep={setStep} />
        {step === 0 && <CouplePicker value={coupleId} onChange={(id) => { setCoupleId(id); setCycleId(''); setPkgId(null); }} />}
        {step === 1 && (
          <div className="stack">
            <label className="field"><span className="field__label">Treatment cycle</span>
              <select className="select" value={cycleId} onChange={(e) => { setCycleId(e.target.value); setPkgId(null); }}>
                <option value="">No cycle — fertility assessment package</option>
                {(cycles ?? []).map((c) => <option key={c.id} value={c.id}>{c.id} · {c.type} · {c.status}</option>)}
              </select>
            </label>
            {(existing ?? []).length > 0 && <div className="finding finding--info"><CircleAlert aria-hidden /><div><strong>Existing packages</strong><span>{existing!.map((a) => `${a.packageName} (${a.id}${a.cycleId ? ` · ${a.cycleId}` : ''})`).join('; ')}</span></div></div>}
            {dup && <div className="finding finding--hard"><CircleAlert aria-hidden /><div><strong>{blocked}</strong></div></div>}
          </div>
        )}
        {step === 2 && (
          <div className="stack">
            <p className="subtle">Packages that fit {cycle ? `a ${cycle.type} cycle` : 'an assessment'} are listed first. Tick up to three to compare side by side.</p>
            <div className="pkg-grid">
              {(packages ?? []).slice().sort((a, b) => Number(fit(b)) - Number(fit(a))).map((p) => (
                <div key={p.id} style={{ display: 'grid', gap: 6, opacity: fit(p) ? 1 : 0.55 }}>
                  <PackageCard p={p} compact on={pkgId === p.id} onPick={fit(p) ? () => setPkgId(p.id) : undefined} />
                  <label className="check" style={{ fontSize: 12 }}><input type="checkbox" checked={cmp.includes(p.id)} onChange={() => toggleCmp(p.id)} /> Compare{!fit(p) ? ' · does not fit this cycle' : ''}</label>
                </div>
              ))}
            </div>
            {cmpPkgs.length > 1 && (
              <section className="card" data-tour="pkg-compare">
                <div className="card__head"><h2>Comparison</h2></div>
                <div className="card__body dt__scroll">
                  <table className="cmp">
                    <thead><tr><th>Service</th>{cmpPkgs.map((p) => <th key={p.id} className="num">{p.code}</th>)}</tr></thead>
                    <tbody>
                      <tr><td>Price</td>{cmpPkgs.map((p) => <td key={p.id} className="num"><strong>{money(p.price)}</strong></td>)}</tr>
                      <tr><td>Validity</td>{cmpPkgs.map((p) => <td key={p.id} className="num">{p.validityDays} d</td>)}</tr>
                      {allCodes.map((c) => <tr key={c}><td>{svc.get(c)?.name ?? c}</td>{cmpPkgs.map((p) => { const it = p.items?.find((i) => i.serviceCode === c); return <td key={p.id} className="num">{it ? `✓ ${it.qty > 1 ? `× ${it.qty}` : ''}` : p.excluded?.includes(c) ? 'Excluded' : '—'}</td>; })}</tr>)}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        )}
        {step === 3 && pkg && coupleId && (
          <div className="stack">
            <PackageCard p={pkg} />
            <section className="card"><div className="card__head"><h2>Payment milestones</h2></div>
              <div className="card__body"><ul className="ms">{(pkg.milestones ?? []).map((m) => <li key={m.key}><span className="badge">{m.pct}%</span><span><strong>{m.label}</strong><span className="subtle">{m.trigger}</span></span><strong className="money">{money(Math.round((pkg.price * m.pct) / 100))}</strong><span /></li>)}</ul>
                <p className="subtle" style={{ fontSize: 12 }}>Milestones are financial only; they never block clinical work unless the centre configures it.</p></div>
            </section>
            {err && <div className="finding finding--hard"><CircleAlert aria-hidden /><div><strong>{err}</strong></div></div>}
          </div>
        )}
        <WizardFoot onBack={step ? () => setStep(step - 1) : onClose} nextLabel={step < 3 ? 'Continue' : 'Assign package & raise invoice'} blocked={blocked} busy={busy}
          onNext={step < 3 ? () => setStep(step + 1) : async () => {
            setBusy(true); setErr(null);
            try { const r = await assignPackage({ coupleId: coupleId!, cycleId: cycleId || null, packageId: pkg!.id }); toast.success('Package assigned', `${r.assignmentId} · invoice ${r.invoiceId}`); onDone(r.assignmentId, r.invoiceId); }
            catch (e) { setErr(errText(e)); } finally { setBusy(false); }
          }} />
      </div>
    </Drawer>
  );
}

/* ---------------- assignment detail ---------------- */
export function AssignmentDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const L = useLookups();
  const { can } = useSession();
  const toast = useToast();
  const svc = useSvcNames();
  const d = useLive(async () => {
    const a = await db.packageAssignments.get(id);
    if (!a) return null;
    const [u, ms, re] = await Promise.all([utilisationOf(a), milestones(a), refundEligibility(a)]);
    return { a, u, ms, re };
  }, [id]);
  const [dlg, setDlg] = useState<null | 'extend' | 'hold' | 'cancel' | 'close' | 'charge'>(null);
  const [reason, setReason] = useState('');
  const [days, setDays] = useState('30');
  const [charge, setCharge] = useState<{ s: ServiceItem; msg: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (!d) return null;
  const { a, u, ms, re } = d;
  const st = effectiveStatus(a);
  const live = st === 'Active' || st === 'On Hold';
  const left = diffDays(a.validTill, todayIST());
  const run = async (f: () => Promise<unknown>, ok: string, msg?: (r: unknown) => string) => {
    setErr(null);
    try { const r = await f(); toast.success(ok, msg?.(r)); setDlg(null); setReason(''); return true; } catch (e) { setErr(errText(e)); return false; }
  };
  const tryCharge = async (s: ServiceItem, confirmed = false) => {
    setErr(null);
    try {
      const r = await chargeService({ coupleId: a.coupleId, cycleId: a.cycleId, serviceCode: s.code, sourceType: 'Manual', sourceId: `${a.id}-${s.code}-${Date.now().toString(36)}`, confirmed });
      toast.success(r.covered ? 'Recorded as package utilisation' : 'Charged separately', r.covered ? `${s.name} — no charge` : `Invoice ${r.invoiceId}`);
      setCharge(null); setDlg(null);
    } catch (e) {
      if (e instanceof ChargeConfirmationRequired) setCharge({ s, msg: e.message }); else setErr(errText(e));
    }
  };
  return (
    <Drawer wide title={<span className="mono">{a.id}</span>} subtitle={<>{a.packageName} · {L.coupleName(a.coupleId)}{a.cycleId ? ` · ${a.cycleId}` : ''}</>} onClose={onClose}
      footer={<div className="drawer-actions">
        <PrintLink kind="package" id={a.id} tour="btn-package-print" />
        <button type="button" className="btn btn--sm" disabled={!live || !can('billing.invoice')} title={!live ? `Package is ${st}` : undefined} onClick={() => setDlg('charge')}><Receipt aria-hidden /> Charge a service</button>
        <button type="button" className="btn btn--sm" disabled={!['Active', 'On Hold', 'Expired'].includes(st) || !can('billing.approve')} title={!can('billing.approve') ? 'Manager approval rights required' : undefined} onClick={() => setDlg('extend')}><CalendarPlus2 aria-hidden /> Extend validity</button>
        {a.status === 'Active' && <button type="button" className="btn btn--sm" disabled={!can('billing.invoice')} onClick={() => setDlg('hold')}><PauseCircle aria-hidden /> Put on hold</button>}
        {a.status === 'On Hold' && <button type="button" className="btn btn--sm" disabled={!can('billing.invoice')} onClick={() => setDlg('hold')}><PlayCircle aria-hidden /> Resume</button>}
        <button type="button" className="btn btn--sm" disabled={!live || !can('billing.invoice')} onClick={() => setDlg('close')}><Lock aria-hidden /> Close</button>
        <button type="button" className="btn btn--sm btn--danger-ghost" disabled={!(live || st === 'Expired') || !can('billing.invoice')} onClick={() => setDlg('cancel')}><Ban aria-hidden /> Cancel package</button>
      </div>}>
      <div className="stack">
        <div className="appt-hero">
          <StatusBadge status={st} />
          <span className="subtle" style={{ fontSize: 12 }}>Assigned {fmtDate(a.assignedOn)} · valid till {fmtDate(a.validTill)} {live && (left < 0 ? '(expired)' : left <= 14 ? <strong className="text-warn">({left} days left)</strong> : `(${left} days left)`)}</span>
          {a.invoiceId && <Link className="linklike mono" to={`/billing?invoice=${a.invoiceId}`}>{a.invoiceId}</Link>}
        </div>
        <section className="card" data-tour="pkg-utilisation">
          <div className="card__head"><h2>Utilisation</h2><SpectrumRing value={u.pct} max={100} size={40} label={`${u.pct}%`} /></div>
          <div className="card__body util">
            {u.items.map((i) => (
              <div key={i.serviceCode} className="util__row">
                <span>{svc.get(i.serviceCode)?.name ?? i.serviceCode}</span>
                <span className="util__bar"><i className={i.remaining <= 0 ? 'is-full' : ''} style={{ width: `${(i.used / Math.max(1, i.allowed)) * 100}%` }} /></span>
                <span className="mono subtle">{i.used}/{i.allowed}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="card">
          <div className="card__head"><h2>Payment milestones</h2></div>
          <div className="card__body"><ul className="ms">{ms.map((m) => <li key={m.key}><span className="badge">{m.pct}%</span><span><strong>{m.label}</strong><span className="subtle">{m.due ? `Due ${fmtDate(m.due)}` : m.trigger}</span></span><span className="money">{money(m.paid)} / {money(m.amount)}</span><StatusBadge status={m.status === 'Not yet due' ? 'Planned' : m.status === 'Due' ? 'Pending' : m.status === 'Partially paid' ? 'Partially Paid' : m.status} size="sm" /></li>)}</ul></div>
        </section>
        <details className="fold">
          <summary>Utilisation records ({u.records.length})</summary>
          <div className="fold__body">
            <DataTable rows={u.records} rowKey={(r) => r.id} pageSize={10} columns={[
              { key: 'd', header: 'Date', render: (r) => fmtDate(r.date), sortValue: (r) => r.date },
              { key: 's', header: 'Service', render: (r) => svc.get(r.serviceCode)?.name ?? r.serviceCode },
              { key: 'src', header: 'Source', render: (r) => <span className="mono">{r.sourceType} · {r.sourceId}</span> },
              { key: 'st', header: 'Status', render: (r) => <StatusBadge status={r.status} size="sm" /> },
            ]} />
          </div>
        </details>
        <details className="fold">
          <summary>Refund eligibility & history</summary>
          <div className="fold__body">
            <p style={{ fontSize: 13, margin: 0 }}>Paid {money(re.paid)} · utilised value {money(re.usedValue)} · unutilised {money(re.unused)} · rule “{re.rule.untilStage}” {re.rule.refundPct}% → <strong>eligible {money(re.eligible)}</strong></p>
            <ol className="audit-tl">{a.history.slice().reverse().map((h, i) => <li key={i}><span className="audit-tl__dot" aria-hidden /><div><strong>{h.action}</strong><p className="subtle">{fmtDateTime(h.at)} · {L.userName(h.byUserId)}{h.note ? ` · ${h.note}` : ''}</p></div></li>)}</ol>
          </div>
        </details>
        {err && <div className="finding finding--hard"><CircleAlert aria-hidden /><div><strong>{err}</strong></div></div>}
      </div>
      {dlg && dlg !== 'charge' && (
        <Dialog title={{ extend: 'Extend package validity', hold: a.status === 'On Hold' ? 'Resume package' : 'Put package on hold', cancel: 'Cancel package', close: 'Close package' }[dlg]} onClose={() => { setDlg(null); setErr(null); }} footer={<>
          <button type="button" className="btn" onClick={() => setDlg(null)}>Back</button>
          <button type="button" className={`btn ${dlg === 'cancel' ? 'btn--danger' : 'btn--primary'}`} disabled={reason.trim().length < 5} onClick={() => {
            if (dlg === 'extend') void run(() => extendPackage(a.id, Number(days), reason), 'Validity extended');
            if (dlg === 'hold') void run(() => setPackageHold(a.id, a.status === 'Active', reason), a.status === 'Active' ? 'Package on hold' : 'Package resumed');
            if (dlg === 'close') void run(() => closePackage(a.id, reason), 'Package closed', (r) => ((r as string[]).length ? `Unused: ${(r as string[]).join(', ')}` : 'Fully utilised'));
            if (dlg === 'cancel') void run(() => cancelPackage(a.id, reason), 'Package cancelled', (r) => { const x = r as { eligible: number; refundId?: string }; return x.refundId ? `Refund request ${x.refundId} for ${money(x.eligible)} sent for approval` : 'No refund due under the policy'; });
          }}>Confirm</button>
        </>}>
          <div className="stack">
            {dlg === 'extend' && <label className="field"><span className="field__label">Extend by (days)</span><input className="input" type="number" min={1} max={180} value={days} onChange={(e) => setDays(e.target.value)} /></label>}
            {dlg === 'cancel' && <p className="subtle">Utilisation is preserved. Eligible refund under the policy: <strong>{money(re.eligible)}</strong> — raised as a refund request for approval, never refunded automatically.</p>}
            {dlg === 'close' && <p className="subtle">Closing ends the package. Unused services are listed; a refund is only possible per policy and approval.</p>}
            <label className="field"><span className="field__label">Reason <span className="field__req">*</span></span><textarea className="textarea" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
            {err && <p className="field__error">{err}</p>}
          </div>
        </Dialog>
      )}
      {dlg === 'charge' && (
        <Dialog title="Charge a service against this package" onClose={() => { setDlg(null); setCharge(null); setErr(null); }} footer={<button type="button" className="btn" onClick={() => { setDlg(null); setCharge(null); }}>Close</button>}>
          <div className="stack">
            <p className="subtle">Included services with units left are recorded as utilisation (no charge). Excluded or exhausted services need your explicit confirmation before a separate charge is raised.</p>
            {charge ? (
              <div className="finding finding--warn" data-tour="charge-confirm"><CircleAlert aria-hidden /><div><strong>{charge.msg}</strong>
                <span className="row-actions" style={{ justifyContent: 'flex-start' }}><button type="button" className="btn btn--sm btn--primary" onClick={() => tryCharge(charge.s, true)}>Confirm separate charge</button><button type="button" className="btn btn--sm" onClick={() => setCharge(null)}>Don’t charge</button></span></div></div>
            ) : <ServiceSearch onAdd={(s) => tryCharge(s)} note={(s) => (a.items.some((i) => i.serviceCode === s.code) ? 'included' : a.excluded.includes(s.code) ? 'excluded' : null)} />}
            {err && <p className="field__error">{err}</p>}
          </div>
        </Dialog>
      )}
    </Drawer>
  );
}

/* ---------------- tab ---------------- */
export function PackagesTab({ onOpen, onAssign }: { onOpen: (id: string) => void; onAssign: () => void }) {
  const L = useLookups();
  const { can } = useSession();
  const rows = useLive(async () => {
    const as = await db.packageAssignments.toArray();
    const out: (PackageAssignment & { st: PackageAssignment['status']; pct: number })[] = [];
    for (const a of as) out.push({ ...a, st: effectiveStatus(a), pct: (await utilisationOf(a)).pct });
    return out;
  }, []);
  const packages = useLive(() => db.packages.toArray(), []);
  const [mode, setMode] = useState<'assigned' | 'master'>('assigned');
  const today = todayIST();
  return (
    <div className="stack">
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <div className="segmented" role="group"><button type="button" aria-pressed={mode === 'assigned'} onClick={() => setMode('assigned')}>Assigned packages</button><button type="button" aria-pressed={mode === 'master'} onClick={() => setMode('master')} data-tour="pkg-master">Package master</button></div>
        <span style={{ marginLeft: 'auto' }} />
        <button type="button" className="btn btn--primary btn--sm" disabled={!can('billing.invoice')} title={!can('billing.invoice') ? 'Billing role required' : undefined} onClick={onAssign} data-tour="btn-assign-package"><PackagePlus aria-hidden /> Assign package</button>
      </div>
      {mode === 'assigned' ? (
        <DataTable rows={L.ready ? rows : undefined} rowKey={(r) => r.id} onRowClick={(r) => onOpen(r.id)} exportName="package-assignments"
          searchText={(r) => `${r.id} ${r.coupleId} ${r.cycleId ?? ''} ${r.packageName} ${L.coupleName(r.coupleId)}`}
          filters={[
            { key: 'st', label: 'Status', options: ['Active', 'On Hold', 'Expired', 'Cancelled', 'Closed'].map((s) => ({ value: s, label: s })), test: (r, v) => r.st === v },
            { key: 'exp', label: 'Expiry', options: [{ value: '14', label: 'Expiring in 14 days' }], test: (r) => r.st === 'Active' && r.validTill >= today && diffDays(r.validTill, today) <= 14 },
          ]}
          columns={[
            { key: 'id', header: 'Assignment', render: (r) => <span className="mono">{r.id}</span>, sortValue: (r) => r.id },
            { key: 'c', header: 'Couple', render: (r) => <div><div className="cell-title">{L.coupleName(r.coupleId)}</div><div className="cell-sub mono">{r.coupleId}{r.cycleId ? ` · ${r.cycleId}` : ''}</div></div>, sortValue: (r) => L.coupleName(r.coupleId) },
            { key: 'p', header: 'Package', render: (r) => r.packageName, sortValue: (r) => r.packageName },
            { key: 'v', header: 'Valid till', render: (r) => fmtDate(r.validTill), sortValue: (r) => r.validTill, hideOnMobile: true },
            { key: 'u', header: 'Used', render: (r) => <span className="mono">{r.pct}%</span>, sortValue: (r) => r.pct, align: 'right' },
            { key: 'st', header: 'Status', render: (r) => <StatusBadge status={r.st} size="sm" />, sortValue: (r) => r.st },
          ]} />
      ) : (
        <div className="pkg-grid">{(packages ?? []).map((p) => <PackageCard key={p.id} p={p} />)}</div>
      )}
    </div>
  );
}
