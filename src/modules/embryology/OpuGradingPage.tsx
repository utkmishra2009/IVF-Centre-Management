/* Guided OPU egg grading — count & maturity, quality (normal pre-filled), witness, save. Embryologists only. */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Egg, Info } from 'lucide-react';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { useConfig } from '../../services/config';
import { gradeOpuOocytes, type OocyteEntry } from '../../services/lab';
import { StepRail, WizardFoot } from '../../components/ui/Wizard';
import { WitnessSelect, defaultWitness } from '../../components/ui/ActionDialog';
import { Term } from '../../components/ui/Term';
import { fmtDate } from '../../utils/format';
import type { Oocyte } from '../../types/entities';

type Mat = Oocyte['maturity'];
const MATS: { v: Mat; label: string; help: string }[] = [
  { v: 'MII', label: 'MII', help: 'Mature — polar body seen. Can be injected.' },
  { v: 'MI', label: 'MI', help: 'Not yet mature — no polar body.' },
  { v: 'GV', label: 'GV', help: 'Immature — nucleus (germinal vesicle) visible.' },
  { v: 'Degenerated', label: 'Deg', help: 'Dark or broken — not usable.' },
];

export function OpuGradingPage() {
  const { cycleId = '' } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const L = useLookups();
  const { can } = useSession();
  const cfg = useConfig();
  const lab = cfg.lab;
  const d = useLive(async () => {
    const c = await db.cycles.get(cycleId);
    const procs = await db.procedures.where('cycleId').equals(cycleId).toArray();
    const existing = await db.oocytes.where('cycleId').equals(cycleId).count();
    return { c, opu: procs.find((p) => p.type === 'OPU' && p.status === 'Completed'), existing };
  }, [cycleId]);
  const n = d?.opu?.oocytesRetrieved ?? 0;
  const normal = useMemo(() => Object.fromEntries(lab.oocyteFields.map((f) => [f.key, f.normal])), [lab]);
  const [step, setStep] = useState(0);
  const [eggs, setEggs] = useState<OocyteEntry[]>([]);
  const [overallTouched, setOverallTouched] = useState<Set<number>>(new Set());
  const [witness, setWitness] = useState(defaultWitness('embryologist'));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const suggestOverall = (f: Record<string, string>) => {
    const off = lab.oocyteFields.filter((x) => f[x.key] && f[x.key] !== x.normal).length;
    const o = lab.oocyteOverall;
    return (off === 0 ? o[0] : off <= 2 ? o[1] ?? o[0] : o[2] ?? o[o.length - 1]).value;
  };
  useEffect(() => {
    if (n && eggs.length !== n) setEggs(Array.from({ length: n }, () => ({ maturity: 'MII' as Mat, features: { ...normal }, overall: lab.oocyteOverall[0].value })));
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps

  if (d === undefined) return null;
  const back = <Link className="btn btn--ghost btn--sm" to={`/cycles?cycle=${cycleId}`}><ArrowLeft aria-hidden /> Back to cycle</Link>;
  if (!d.c) return <div className="empty"><p>Cycle {cycleId} not found.</p>{back}</div>;
  const blocker = !can('lab.oocyte') ? 'Egg grading is entered by embryologists only. Switch to an embryologist (top-right) to continue.'
    : d.existing ? 'Eggs for this pick-up are already graded. Open the embryo workbench to continue.'
    : !d.opu ? 'The egg pick-up (OPU) has not been documented yet. The specialist completes the OPU record first.'
    : !n ? 'The OPU record shows 0 eggs retrieved — nothing to grade.' : null;

  const setEgg = (i: number, patch: Partial<OocyteEntry>) => setEggs((xs) => xs.map((e, k) => {
    if (k !== i) return e;
    const next = { ...e, ...patch };
    if (patch.features && !overallTouched.has(i)) next.overall = suggestOverall(next.features);
    return next;
  }));
  const cycleMat = (i: number) => { const k = MATS.findIndex((m) => m.v === eggs[i].maturity); setEgg(i, { maturity: MATS[(k + 1) % MATS.length].v }); };
  const count = (m: Mat) => eggs.filter((e) => e.maturity === m).length;
  const gradable = eggs.map((e, i) => ({ e, i })).filter((x) => x.e.maturity !== 'Degenerated');
  const abnormal = eggs.filter((e) => e.maturity !== 'Degenerated' && lab.oocyteFields.some((f) => e.features[f.key] !== f.normal)).length;

  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const ids = await gradeOpuOocytes(cycleId, eggs, { witnessId: witness });
      toast.success('Eggs graded', `${ids.length} egg(s) registered · ${count('MII')} mature · witnessed`);
      nav(`/embryology/workbench/${cycleId}`);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  return (
    <div className="flowpage" data-tour="opu-grading">
      <div className="flowpage__head">
        {back}
        <div>
          <span className="eyebrow">Egg grading · OPU</span>
          <h1>{L.coupleName(d.c.coupleId)}</h1>
          <p className="subtle"><span className="mono">{cycleId}</span>{d.opu && <> · <span className="mono">{d.opu.id}</span> on {fmtDate(d.opu.date)} · <strong>{n}</strong> egg(s) retrieved</>}</p>
        </div>
      </div>

      {blocker ? (
        <div className="callout callout--warning" data-tour="opu-blocked"><Info aria-hidden /><span>{blocker} {d.existing > 0 && <Link to={`/embryology/workbench/${cycleId}`}>Open workbench</Link>}</span></div>
      ) : (
        <>
          <StepRail steps={['Maturity', 'Quality', 'Witness & save']} current={step} onStep={(i) => i < step && setStep(i)} />
          {step === 0 && (
            <section className="card" data-tour="opu-maturity">
              <div className="card__head"><h2>1 · Maturity of each egg</h2>
                <span style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="btn btn--sm" onClick={() => setEggs((x) => x.map((e) => ({ ...e, maturity: 'MII' })))} data-tour="opu-all-mii">All mature (MII)</button>
                </span>
              </div>
              <div className="card__body stack">
                <p className="subtle" style={{ margin: 0 }}>Every egg starts as <strong>MII</strong> (mature). <strong>Tap an egg</strong> to change it: MII → MI → GV → Degenerated.</p>
                <div className="eggs">
                  {eggs.map((e, i) => (
                    <button key={i} type="button" className={`egg egg--${e.maturity.toLowerCase()}`} onClick={() => cycleMat(i)} aria-label={`Egg ${i + 1}: ${e.maturity}. Tap to change.`} data-tour={i === 0 ? 'egg-tile' : undefined}>
                      <span className="egg__n">{i + 1}</span>
                      <span className="egg__shape" aria-hidden><Egg /></span>
                      <span className="egg__m">{e.maturity === 'Degenerated' ? 'Deg' : e.maturity}</span>
                    </button>
                  ))}
                </div>
                <dl className="statrow">{MATS.map((m) => <div key={m.v}><dt><Term k={m.v === 'Degenerated' ? 'Degenerated' : m.v}>{m.v}</Term></dt><dd>{count(m.v)}</dd><span className="statrow__h">{m.help}</span></div>)}</dl>
              </div>
              <WizardFoot onNext={() => setStep(1)} nextLabel="Next: quality" />
            </section>
          )}
          {step === 1 && (
            <section className="card" data-tour="opu-quality">
              <div className="card__head"><h2>2 · Quality</h2><span className="subtle" style={{ fontSize: 12.5 }}>{abnormal ? `${abnormal} egg(s) with a non-normal feature` : 'All features normal'}</span></div>
              <div className="card__body stack">
                <p className="subtle" style={{ margin: 0 }}>Everything is pre-set to <strong>normal</strong>. Change only what looks different. The overall grade follows the master’s definition ({lab.oocyteOverall.map((o) => `${o.value}: ${o.help.toLowerCase()}`).join('; ')}) — you can override it.</p>
                <div className="gradegrid" role="table" style={{ gridTemplateColumns: `44px repeat(${lab.oocyteFields.length}, minmax(96px, 1fr)) minmax(110px, 1fr)` }}>
                  <div className="gradegrid__h" role="columnheader">Egg</div>
                  {lab.oocyteFields.map((f) => <div key={f.key} className="gradegrid__h" role="columnheader" title={f.help}>{f.label}</div>)}
                  <div className="gradegrid__h" role="columnheader">Overall</div>
                  {gradable.map(({ e, i }) => (
                    <div key={i} role="row" style={{ display: 'contents' }}>
                      <div className="gradegrid__egg"><span className={`egg-dot egg--${e.maturity.toLowerCase()}`}>{i + 1}</span><small>{e.maturity}</small></div>
                      {lab.oocyteFields.map((f) => (
                        <select key={f.key} className={`select select--sm ${e.features[f.key] !== f.normal ? 'is-off' : ''}`} aria-label={`Egg ${i + 1} ${f.label}`} value={e.features[f.key]} onChange={(x) => setEgg(i, { features: { ...e.features, [f.key]: x.target.value } })}>
                          {f.options.map((o) => <option key={o}>{o}</option>)}
                        </select>
                      ))}
                      <select className={`select select--sm overall overall--${e.overall.toLowerCase()}`} aria-label={`Egg ${i + 1} overall grade`} value={e.overall} onChange={(x) => { setOverallTouched(new Set(overallTouched).add(i)); setEgg(i, { overall: x.target.value }); }}>
                        {lab.oocyteOverall.map((o) => <option key={o.value} value={o.value}>{o.value}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
                {count('Degenerated') > 0 && <p className="subtle" style={{ margin: 0, fontSize: 12.5 }}>{count('Degenerated')} degenerated egg(s) are registered without grading.</p>}
              </div>
              <WizardFoot onBack={() => setStep(0)} onNext={() => setStep(2)} nextLabel="Next: witness" />
            </section>
          )}
          {step === 2 && (
            <section className="card" data-tour="opu-review">
              <div className="card__head"><h2>3 · Witness &amp; save</h2></div>
              <div className="card__body stack">
                <dl className="statrow">
                  <div><dt>Eggs</dt><dd>{eggs.length}</dd></div>
                  <div><dt>Mature (MII)</dt><dd>{count('MII')}</dd></div>
                  <div><dt>Immature (MI/GV)</dt><dd>{count('MI') + count('GV')}</dd></div>
                  <div><dt>Degenerated</dt><dd>{count('Degenerated')}</dd></div>
                  {lab.oocyteOverall.map((o) => <div key={o.value}><dt>{o.value}</dt><dd>{gradable.filter((x) => x.e.overall === o.value).length}</dd></div>)}
                </dl>
                <p className="subtle" style={{ margin: 0 }}>A second person checks the couple’s name and ID on every dish before the eggs are registered.</p>
                <div style={{ maxWidth: 340 }}><WitnessSelect value={witness} onChange={setWitness} prefer="embryologist" /></div>
                {err && <p className="callout callout--danger" role="alert">{err}</p>}
              </div>
              <WizardFoot onBack={() => setStep(1)} onNext={save} busy={busy} blocked={!witness ? 'Choose the witness.' : null} nextLabel={`Register ${eggs.length} egg(s)`} />
            </section>
          )}
        </>
      )}
    </div>
  );
}
