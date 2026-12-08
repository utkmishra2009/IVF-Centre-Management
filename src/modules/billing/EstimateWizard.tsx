/* Six-step estimate creation with a live running cost summary. Also edits a draft (?edit=) and revises a generated estimate (?revise=). */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CircleAlert, Trash2, Package, ListChecks } from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { StepRail, WizardFoot, OptionCard } from '../../components/ui/Wizard';
import { CouplePicker } from '../../components/data/CouplePicker';
import { EmptyState } from '../../components/ui/Misc';
import { useLookups } from '../../hooks/useLookups';
import { useLive } from '../../hooks/useLive';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { db } from '../../data/db';
import { useConfig } from '../../services/config';
import { SPECIALIST_IDS } from '../../data/reference';
import { calcEstimate } from '../../services/billing/calc';
import { createEstimate, generateEstimate, reviseEstimate, updateDraft, type EstimateInput } from '../../services/billing/estimates';
import { errText, money, ServiceSearch } from './shared';
import { CAT_TINT } from './EstimateSheet';
import type { Estimate, EstimateItem, ServiceItem } from '../../types/entities';

const TYPES: { key: Estimate['treatmentType']; hint: string; pkgCat: string[] }[] = [
  { key: 'Fertility Assessment', hint: 'Consultation, hormones, AMH, scans, semen analysis', pkgCat: ['Assessment'] },
  { key: 'IUI', hint: 'Monitoring, sperm preparation and insemination', pkgCat: ['IUI'] },
  { key: 'IVF', hint: 'Stimulation, OPU, conventional IVF and transfer', pkgCat: ['IVF'] },
  { key: 'IVF with ICSI', hint: 'As IVF, with ICSI fertilisation', pkgCat: ['ICSI'] },
  { key: 'IVF with Embryo Freezing', hint: 'ICSI cycle with vitrification and first-year storage', pkgCat: ['IVF + Freezing'] },
  { key: 'Frozen Embryo Transfer', hint: 'Endometrial preparation, thaw and transfer', pkgCat: ['FET'] },
  { key: 'Additional IVF Cycle', hint: 'A repeat stimulation cycle', pkgCat: ['IVF', 'ICSI'] },
];
type T = [string, number, EstimateItem['kind'], number?, number?, string?];
const IVF_BASE: T[] = [['SRV-CON-002', 3, 'Included', 2, 5], ['SRV-USG-002', 5, 'Included', 4, 8], ['SRV-PRC-001', 1, 'Included'], ['SRV-PRC-004', 1, 'Included'], ['SRV-LAB-001', 1, 'Included'], ['SRV-LAB-003', 1, 'Optional'], ['SRV-PRC-002', 1, 'Included'], ['SRV-MED-001', 1, 'Included', 1, 1], ['SRV-MED-002', 1, 'Included'], ['SRV-CNS-001', 1, 'Included'], ['SRV-CRY-001', 1, 'Conditional', 0, 1, 'If surplus good-quality embryos are available'], ['SRV-INV-005', 1, 'Included', 1, 2]];
const TEMPLATE: Record<Estimate['treatmentType'], T[]> = {
  'Fertility Assessment': [['SRV-CON-004', 1, 'Included'], ['SRV-INV-002', 1, 'Included'], ['SRV-INV-003', 1, 'Included'], ['SRV-INV-004', 1, 'Included'], ['SRV-INV-001', 1, 'Included'], ['SRV-USG-001', 1, 'Included'], ['SRV-CON-005', 1, 'Optional']],
  IUI: [['SRV-CON-002', 2, 'Included', 1, 3], ['SRV-USG-002', 3, 'Included', 2, 5], ['SRV-LAB-005', 1, 'Included'], ['SRV-PRC-005', 1, 'Included'], ['SRV-MED-002', 1, 'Optional'], ['SRV-INV-005', 1, 'Included']],
  IVF: IVF_BASE,
  'IVF with ICSI': [...IVF_BASE, ['SRV-LAB-002', 1, 'Included']],
  'IVF with Embryo Freezing': [...IVF_BASE.filter((x) => x[0] !== 'SRV-CRY-001'), ['SRV-LAB-002', 1, 'Included'], ['SRV-CRY-001', 1, 'Included'], ['SRV-CRY-003', 1, 'Included']],
  'Frozen Embryo Transfer': [['SRV-CON-002', 2, 'Included', 1, 3], ['SRV-USG-002', 3, 'Included', 2, 5], ['SRV-CRY-002', 1, 'Included'], ['SRV-PRC-003', 1, 'Included'], ['SRV-MED-002', 1, 'Included'], ['SRV-INV-005', 1, 'Included', 1, 2], ['SRV-LAB-004', 1, 'Optional']],
  'Additional IVF Cycle': IVF_BASE,
};
const STEPS = ['Patient', 'Treatment', 'Method', 'Services', 'Review', 'Generate'];

export function EstimateWizard() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const L = useLookups();
  const { can } = useSession();
  const toast = useToast();
  const cfg = useConfig();
  const editId = params.get('edit');
  const reviseId = params.get('revise');
  const baseId = editId ?? reviseId;
  const services = useLive(() => db.services.toArray(), []);
  const packages = useLive(() => db.packages.toArray(), []);
  const svc = useMemo(() => new Map((services ?? []).map((s) => [s.code, s])), [services]);
  const [step, setStep] = useState(0);
  const [coupleId, setCoupleId] = useState<string | null>(params.get('couple'));
  const [cycleId, setCycleId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [type, setType] = useState<Estimate['treatmentType'] | null>(null);
  const [method, setMethod] = useState<Estimate['method']>('Itemised');
  const [pkgId, setPkgId] = useState<string | null>(null);
  const [items, setItems] = useState<EstimateItem[]>([]);
  const [disc, setDisc] = useState('0');
  const [notes, setNotes] = useState('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(!baseId);
  const base = useLive(async () => (baseId ? db.estimates.get(baseId) : undefined), [baseId]);
  useEffect(() => {
    if (!base || loaded) return;
    setCoupleId(base.coupleId); setCycleId(base.cycleId ?? ''); setDoctorId(base.doctorId); setType(base.treatmentType); setMethod(base.method); setPkgId(base.packageId); setItems(base.items.map((x) => ({ ...x }))); setDisc(String(base.overallDiscount)); setNotes(base.notes ?? '');
    setLoaded(true); setStep(3);
  }, [base, loaded]);
  const qCouple = params.get('couple');
  useEffect(() => { if (qCouple && !baseId) setCoupleId(qCouple); }, [qCouple, baseId]);
  const cycles = useLive(async () => (coupleId ? (await db.cycles.where('coupleId').equals(coupleId).toArray()).filter((c) => c.status !== 'Cancelled') : []), [coupleId]);
  const taxOf = (s: ServiceItem) => cfg.taxes.find((t) => t.code === s.taxCode)?.rate ?? 0;
  const mk = (s: ServiceItem, qty: number, kind: EstimateItem['kind'], o: Partial<EstimateItem> = {}): EstimateItem => ({ serviceCode: s.code, qty, unitPrice: s.price, discount: 0, taxRate: taxOf(s), kind, include: kind !== 'Optional', ...o });
  const fromTemplate = (t: Estimate['treatmentType']) => TEMPLATE[t].filter(([c]) => svc.get(c)?.active).map(([c, q, k, mn, mx, cond]) => mk(svc.get(c)!, q, k, { qtyMin: mn, qtyMax: mx, condition: cond }));
  const pkg = packages?.find((p) => p.id === pkgId);
  const fits = (packages ?? []).filter((p) => p.active && type && TYPES.find((x) => x.key === type)!.pkgCat.includes(p.category ?? ''));
  const applyMethod = (m: Estimate['method'], pid: string | null) => {
    setMethod(m); setPkgId(pid);
    if (!type) return;
    if (m === 'Itemised') { setItems(fromTemplate(type)); return; }
    const p = packages?.find((x) => x.id === pid);
    if (!p) { setItems([]); return; }
    const covered = (p.items ?? []).filter((i) => svc.get(i.serviceCode)).map((i) => mk(svc.get(i.serviceCode)!, i.qty, 'Included', { packageCovered: true }));
    const extras = fromTemplate(type).filter((x) => !p.items?.some((i) => i.serviceCode === x.serviceCode));
    setItems([...covered, ...extras]);
  };
  const c = useMemo(() => calcEstimate({ items, overallDiscount: Number(disc) || 0, packagePrice: pkg?.price ?? null, method }, (code) => svc.get(code)?.category ?? 'Additional'), [items, disc, pkg, method, svc]);
  const itemisedRef = useMemo(() => (type ? calcEstimate({ items: fromTemplate(type), overallDiscount: 0, packagePrice: null, method: 'Itemised' }, (code) => svc.get(code)?.category ?? 'Additional').total : 0), [type, svc]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!can('billing.invoice')) return <EmptyState title="Estimates are prepared by the billing team" action={<Link className="btn" to="/billing?view=estimates">View estimates</Link>}>Your role can view estimates but not create them.</EmptyState>;
  if (baseId && base === undefined) return null;
  if (baseId && !base) return <EmptyState title="Estimate not found" action={<Link className="btn" to="/billing?view=estimates">Back</Link>} />;

  const input = (): EstimateInput => ({ coupleId: coupleId!, cycleId: cycleId || null, doctorId: doctorId || L.couples.get(coupleId!)?.consultantId, treatmentType: type!, method, packageId: method === 'Package' ? pkgId : null, items, overallDiscount: Number(disc) || 0, notes: notes.trim() || undefined });
  const blockedAt = (i: number): string | null => {
    if (i === 0) return !coupleId ? 'Select the patient / couple.' : null;
    if (i === 1) return !type ? 'Choose the proposed treatment.' : null;
    if (i === 2) return method === 'Package' && !pkg ? 'Choose a package, or switch to itemised.' : null;
    if (i === 3) return !items.length && method === 'Itemised' ? 'Add at least one service.' : items.some((x) => x.kind === 'Conditional' && !x.condition?.trim()) ? 'Each conditional charge needs its condition.' : items.some((x) => x.qty < 0 || (x.qtyMax ?? x.qty) < (x.qtyMin ?? 0)) ? 'Check the quantity ranges.' : null;
    if (i === 4) return Number(disc) < 0 || Number(disc) > c.taxable + c.overallDiscount ? 'Overall discount cannot be negative or exceed the estimate.' : reviseId && reason.trim().length < 5 ? 'Record why the estimate is being revised.' : null;
    return null;
  };
  const save = async (generate: boolean) => {
    setBusy(true); setErr(null);
    try {
      let id: string;
      if (reviseId) id = await reviseEstimate(reviseId, reason, input());
      else if (editId) { await updateDraft(editId, input()); id = editId; }
      else id = await createEstimate(input());
      if (generate) await generateEstimate(id);
      toast.success(generate ? 'Estimate generated' : 'Draft saved', `${id}${reviseId ? ` (new version of ${reviseId})` : ''}`);
      nav(`/billing/estimates/${id}`);
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  const upd = (k: number, p: Partial<EstimateItem>) => setItems((x) => x.map((y, j) => (j === k ? { ...y, ...p } : y)));
  return (
    <>
      <PageHeader title={reviseId ? `Revise estimate ${reviseId}` : editId ? `Edit draft ${editId}` : 'New treatment cost estimate'} description={reviseId ? 'A new version is created; the current one is preserved and marked Revised.' : 'A transparent pre-treatment estimate. It never creates an invoice — conversion is a separate, controlled step.'} crumbs={[{ label: 'Operations' }, { label: 'Billing', to: '/billing?view=estimates' }, { label: 'Estimate' }]} />
      <div className="wizard" data-tour="estimate-wizard">
        <StepRail steps={STEPS} current={step} onStep={setStep} done={(i) => !blockedAt(i) && i < step} />
        <div className="wizard__body">
          <div className="wizard__main card">
            <div className="card__body">
              {step === 0 && (
                <div className="stack">
                  <h2 className="wizard__h">Patient or couple</h2>
                  {baseId ? <p>{L.coupleName(coupleId)} <span className="mono subtle">{coupleId}</span> — the couple of an existing estimate cannot change.</p> : <CouplePicker value={coupleId} onChange={(id) => { setCoupleId(id); setCycleId(''); }} />}
                  {coupleId && (
                    <div className="form-grid">
                      <label className="field"><span className="field__label">Treatment cycle</span><select className="select" value={cycleId} onChange={(e) => setCycleId(e.target.value)}><option value="">Not yet initiated</option>{(cycles ?? []).map((y) => <option key={y.id} value={y.id}>{y.id} · {y.type} · {y.status}</option>)}</select></label>
                      <label className="field"><span className="field__label">Treating consultant</span><select className="select" value={doctorId || L.couples.get(coupleId)?.consultantId} onChange={(e) => setDoctorId(e.target.value)}>{SPECIALIST_IDS.map((d) => <option key={d} value={d}>{L.userName(d)}</option>)}</select></label>
                    </div>
                  )}
                </div>
              )}
              {step === 1 && (
                <div className="stack">
                  <h2 className="wizard__h">Proposed treatment</h2>
                  <div className="optgrid">{TYPES.map((t) => <OptionCard key={t.key} on={type === t.key} onClick={() => { setType(t.key); if (!baseId) { setMethod('Itemised'); setPkgId(null); setItems([]); } }} title={t.key} meta={t.hint} tour={`tt-${t.key.replace(/\W+/g, '-')}`} />)}</div>
                </div>
              )}
              {step === 2 && type && (
                <div className="stack">
                  <h2 className="wizard__h">Package or itemised?</h2>
                  <div className="optgrid">
                    <OptionCard on={method === 'Itemised'} onClick={() => applyMethod('Itemised', null)} title={<><ListChecks aria-hidden /> Itemised estimate</>} meta={`Each service priced from the price master · typical ${money(itemisedRef)}`} tour="method-itemised" />
                    {fits.map((p) => (
                      <OptionCard key={p.id} on={method === 'Package' && pkgId === p.id} onClick={() => applyMethod('Package', p.id)} title={<><Package aria-hidden /> {p.name}</>} meta={<>{money(p.price)} package{itemisedRef > p.price ? ` · ${money(itemisedRef - p.price)} less than typical itemised` : ''} · valid {p.validityDays} days</>} tour={`method-${p.code}`} />
                    ))}
                  </div>
                  {!fits.length && <p className="subtle">No active package exists for {type}; the estimate will be itemised.</p>}
                  {!items.length && <button type="button" className="btn btn--sm" onClick={() => applyMethod(method, pkgId)}>Load the standard {method === 'Package' ? 'package' : type} items</button>}
                </div>
              )}
              {step === 3 && (
                <div className="stack">
                  <h2 className="wizard__h">Services</h2>
                  <p className="subtle" style={{ fontSize: 12.5 }}>Included items count in the total. Optional items count only when ticked. Conditional items count in the maximum scenario only. Min / max quantities drive the cost range.</p>
                  <div className="dt__scroll">
                    <table className="est-items" data-tour="estimate-items">
                      <thead><tr><th>Service</th><th>Type</th><th className="num">Qty</th><th className="num">Min</th><th className="num">Max</th><th className="num">Price</th><th className="num">Disc ₹</th><th className="num">Total</th><th /></tr></thead>
                      <tbody>
                        {items.map((i, k) => {
                          const s = svc.get(i.serviceCode);
                          return (
                            <tr key={`${i.serviceCode}-${k}`} className={`${c.lines[k]?.counted ? '' : 'is-off'} ${i.packageCovered ? 'is-pkg' : ''}`}>
                              <td>{s?.name ?? i.serviceCode}<div className="subtle mono" style={{ fontSize: 10.5 }}>{i.serviceCode}{i.kind === 'Optional' && <label className="check" style={{ marginLeft: 8, fontSize: 11 }}><input type="checkbox" checked={!!i.include} onChange={(e) => upd(k, { include: e.target.checked })} /> include</label>}</div>
                                {i.kind === 'Conditional' && <input className="input" style={{ marginTop: 4 }} value={i.condition ?? ''} onChange={(e) => upd(k, { condition: e.target.value })} placeholder="Applies if…" />}</td>
                              <td>{i.packageCovered ? <span className="subtle">Package</span> : <select className="select" value={i.kind} onChange={(e) => upd(k, { kind: e.target.value as EstimateItem['kind'], include: e.target.value !== 'Optional' })}>{(['Included', 'Optional', 'Conditional', 'Excluded'] as const).map((x) => <option key={x}>{x}</option>)}</select>}</td>
                              <td className="num"><input className="input" type="number" min={0} value={i.qty} disabled={i.packageCovered} onChange={(e) => upd(k, { qty: Number(e.target.value) })} /></td>
                              <td className="num">{i.packageCovered ? '—' : <input className="input" type="number" min={0} value={i.qtyMin ?? i.qty} onChange={(e) => upd(k, { qtyMin: Number(e.target.value) })} aria-label="Minimum quantity" />}</td>
                              <td className="num">{i.packageCovered ? '—' : <input className="input" type="number" min={0} value={i.qtyMax ?? i.qty} onChange={(e) => upd(k, { qtyMax: Number(e.target.value) })} aria-label="Maximum quantity" />}</td>
                              <td className="num">{money(i.unitPrice)}</td>
                              <td className="num">{i.packageCovered ? '—' : <input className="input" type="number" min={0} value={i.discount} onChange={(e) => upd(k, { discount: Number(e.target.value) })} aria-label="Discount" />}</td>
                              <td className="num">{i.packageCovered ? '—' : c.lines[k]?.counted ? money(c.lines[k].total) : '—'}</td>
                              <td><button type="button" className="btn btn--icon btn--sm btn--ghost" aria-label="Remove" disabled={i.packageCovered} onClick={() => setItems((x) => x.filter((_, j) => j !== k))}><Trash2 /></button></td>
                            </tr>
                          );
                        })}
                        {!items.length && <tr><td colSpan={9} className="subtle">No services yet — add from the price master below.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                  <h3 className="mini-title">Add from the price master</h3>
                  <ServiceSearch exclude={items.map((i) => i.serviceCode)} onAdd={(s) => setItems((x) => [...x, mk(s, 1, pkg?.excluded?.includes(s.code) ? 'Conditional' : 'Included', pkg?.excluded?.includes(s.code) ? { condition: 'Excluded from the package — charged if required' } : {})])}
                    note={(s) => (pkg?.items?.some((i) => i.serviceCode === s.code) ? 'in package' : pkg?.excluded?.includes(s.code) ? 'excluded from package' : null)} />
                </div>
              )}
              {step === 4 && (
                <div className="stack">
                  <h2 className="wizard__h">Review</h2>
                  <div className="form-grid">
                    <label className="field"><span className="field__label">Overall discount (₹)</span><input className="input" type="number" min={0} value={disc} onChange={(e) => setDisc(e.target.value)} /></label>
                    <label className="field"><span className="field__label">Notes on the estimate</span><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional — printed on the estimate" /></label>
                    {reviseId && <label className="field" style={{ gridColumn: '1 / -1' }}><span className="field__label">Revision reason <span className="field__req">*</span></span><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Added ICSI after semen analysis" /></label>}
                  </div>
                  <table className="cmp">
                    <thead><tr><th>Category</th><th className="num">Amount</th></tr></thead>
                    <tbody>{c.byCategory.map((x) => <tr key={x.category}><td><i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: CAT_TINT[x.category] ?? '#999', marginRight: 6 }} />{x.category}</td><td className="num">{money(x.amount)}</td></tr>)}</tbody>
                    <tfoot><tr><td>Total estimated amount</td><td className="num">{money(c.total)}</td></tr></tfoot>
                  </table>
                </div>
              )}
              {step === 5 && (
                <div className="stack">
                  <h2 className="wizard__h">Generate the estimate</h2>
                  <p>Generating sets the validity ({cfg.estimateRules.validityDays} days from today), freezes this version and opens the printable A4 estimate. You can also keep it as a draft and come back later.</p>
                  <ul className="doclist"><li>{items.length} service lines · {items.filter((i) => i.packageCovered).length} in package</li><li>Expected total {money(c.total)} (range {money(c.scenarios.min)} – {money(c.scenarios.max)})</li><li>The estimate never creates an invoice. Conversion happens only after acceptance, with item confirmation.</li></ul>
                  {err && <div className="finding finding--hard"><CircleAlert aria-hidden /><div><strong>{err}</strong></div></div>}
                </div>
              )}
            </div>
            <WizardFoot onBack={step ? () => setStep(step - 1) : () => nav('/billing?view=estimates')} blocked={blockedAt(step)} busy={busy}
              onNext={step < 5 ? () => setStep(step + 1) : () => save(true)} nextLabel={step < 5 ? 'Continue' : 'Generate estimate'}
              extra={step === 5 ? <button type="button" className="btn" disabled={busy} onClick={() => save(false)}>Save draft</button> : undefined} />
          </div>
          <aside className="wizard__side card" data-tour="cost-summary">
            <div className="card__head"><h2>Running cost summary</h2></div>
            <div className="card__body cost-side">
              <div className="summary-list">
                {method === 'Package' && <div className="summary-list__row"><span>Package</span><strong>{money(c.packagePrice)}</strong></div>}
                <div className="summary-list__row"><span>{method === 'Package' ? 'Additional services' : 'Services (gross)'}</span><strong>{money(c.gross)}</strong></div>
                <div className="summary-list__row"><span>Discounts</span><strong>− {money(c.itemDiscount + c.overallDiscount)}</strong></div>
                <div className="summary-list__row"><span>Tax</span><strong>{money(c.tax)}</strong></div>
                <div className="summary-list__row summary-list__row--total"><span>Expected</span><strong>{money(c.total)}</strong></div>
              </div>
              <div className="scen"><div><span>Minimum</span><strong>{money(c.scenarios.min)}</strong></div><div className="is-mid"><span>Expected</span><strong>{money(c.scenarios.expected)}</strong></div><div><span>Maximum</span><strong>{money(c.scenarios.max)}</strong></div></div>
              {c.total > 0 && (
                <>
                  <div className="catbar" aria-hidden>{c.byCategory.map((x) => <i key={x.category} style={{ width: `${(x.amount / c.total) * 100}%`, background: CAT_TINT[x.category] ?? '#999' }} />)}</div>
                  <ul className="catlegend">{c.byCategory.map((x) => <li key={x.category}><i style={{ background: CAT_TINT[x.category] ?? '#999' }} /><span>{x.category}</span><span>{money(x.amount)}</span></li>)}</ul>
                </>
              )}
              <p className="subtle" style={{ fontSize: 11 }}>Fictional demo prices from the service master. An estimate is not a guaranteed cost.</p>
            </div>
          </aside>
        </div>
      </div>
    </>
  );
}
