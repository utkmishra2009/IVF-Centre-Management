/* Embryology workbench — one screen for a cycle's eggs and embryos, Day 0 to Day 6.
   The screen shows only the task that is due now: inseminate → Day-1 check → daily grading → plan → freeze / transfer. */
import { PrintLink } from '../../components/ui/PrintLink';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CircleCheck, FlaskConical, Info, Snowflake, Syringe, Trash2 } from 'lucide-react';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { useSession } from '../../store/session';
import { useConfig } from '../../services/config';
import { inseminate, planEmbryos, recordCultureDay, requestDiscard, freezeSelected, suggestLocations, systemsForDay, type DayEntry } from '../../services/lab';
import { ActionDialog, Choice, WitnessSelect, defaultWitness } from '../../components/ui/ActionDialog';
import { StatusBadge } from '../../components/ui/Badge';
import { Term } from '../../components/ui/Term';
import { FertilisationDrawer } from './EmbryologyPage';
import { TransferDialog } from '../treatment-cycles/CycleActions';
import { addDays, diffDays, fmtDate, todayIST } from '../../utils/format';
import type { CryostorageLocation, Embryo, Oocyte, SemenSample, TreatmentCycle } from '../../types/entities';

type Plan = NonNullable<Embryo['plan']>;

export function WorkbenchPage() {
  const { cycleId = '' } = useParams();
  const nav = useNavigate();
  const L = useLookups();
  const { can } = useSession();
  const d = useLive(async () => {
    const c = await db.cycles.get(cycleId);
    if (!c) return null;
    const [oocytes, embryos, samples] = await Promise.all([db.oocytes.where('cycleId').equals(cycleId).toArray(), db.embryos.where('cycleId').equals(cycleId).toArray(), db.semenSamples.where('coupleId').equals(c.coupleId).toArray()]);
    return { c, oocytes: oocytes.sort((a, b) => a.id.localeCompare(b.id)), embryos: embryos.sort((a, b) => a.id.localeCompare(b.id)), samples };
  }, [cycleId]);
  const [dlg, setDlg] = useState<null | 'insem' | 'fert' | 'day' | 'freeze' | 'discard' | 'transfer'>(null);
  const [plan, setPlan] = useState<Record<string, Plan>>({});
  const [planErr, setPlanErr] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  if (d === undefined) return null;
  const back = <Link className="btn btn--ghost btn--sm" to={`/cycles?cycle=${cycleId}`}><ArrowLeft aria-hidden /> Back to cycle</Link>;
  if (!d) return <div className="empty"><p>Cycle {cycleId} not found.</p>{back}</div>;
  const { c, oocytes, embryos } = d;
  const opuDate = oocytes[0]?.retrievalDate;
  const today = opuDate ? diffDays(todayIST(), opuDate) : 0;
  const inseminated = oocytes.some((o) => o.fertilisationMethod);
  const pendingFert = oocytes.filter((o) => o.fertilisationResult === 'Pending');
  const culture = embryos.filter((e) => e.status === 'In Culture');
  const lastDay = culture.length ? Math.min(...culture.map((e) => Math.max(1, ...e.observations.map((o) => o.day)))) : 0;
  const nextDay = Math.max(2, lastDay + 1);
  const dayDue = culture.length > 0 && nextDay <= 6 && nextDay <= today;
  const planned = (p: Plan) => culture.filter((e) => (plan[e.id] ?? e.plan) === p);
  const live = c.status === 'Active';

  const phase = !oocytes.length ? 'none' : !inseminated ? 'insem' : pendingFert.length ? 'fert' : dayDue ? 'day' : culture.length ? 'plan' : 'done';
  const task = {
    none: { title: 'No eggs registered yet', text: 'Grade the eggs from the pick-up first.', btn: can('lab.oocyte') ? <Link className="btn btn--primary" to={`/embryology/opu/${cycleId}`}>Grade eggs</Link> : null },
    insem: { title: 'Day 0 · Record insemination', text: `${oocytes.filter((o) => o.maturity === 'MII').length} mature egg(s) are ready. Choose the eggs used and the witness for the sperm–egg match.`, btn: <button type="button" className="btn btn--primary" disabled={!can('lab.fertilisation') || !live} onClick={() => setDlg('insem')} data-tour="btn-inseminate"><Syringe aria-hidden /> Record insemination</button> },
    fert: { title: 'Day 1 · Fertilisation check', text: `${pendingFert.length} egg(s) to check. Only normally fertilised (2PN) eggs become embryos.`, btn: <button type="button" className="btn btn--primary" disabled={!can('lab.fertilisation')} onClick={() => setDlg('fert')} data-tour="btn-record-fert">Record Day-1 check</button> },
    day: { title: `Day ${nextDay} · Record development`, text: `${culture.length} embryo(s) in culture. One form for all of them — usual stage and grade are pre-set.`, btn: <button type="button" className="btn btn--primary" disabled={!can('lab.embryo') || !live} onClick={() => setDlg('day')} data-tour="btn-record-day">Record Day {nextDay}</button> },
    plan: { title: c.freezeAll ? 'Freeze-all · plan the embryos' : 'Decide each embryo’s plan', text: c.freezeAll ? 'No fresh transfer in this cycle. Mark embryos to freeze, then freeze them.' : nextDay <= 6 ? `Day ${nextDay} is not due yet (${opuDate ? fmtDate(addDays(opuDate, nextDay)) : ''}). Meanwhile, plan transfer / freeze / culture below.` : 'Agree the plan with the clinician: transfer, freeze or keep in culture.', btn: null },
    done: { title: 'No embryo left in culture', text: `${embryos.filter((e) => e.status === 'Transferred').length} transferred · ${embryos.filter((e) => e.status === 'Frozen').length} frozen · ${embryos.filter((e) => e.status === 'Arrested').length} arrested.`, btn: <Link className="btn" to={`/cycles?cycle=${cycleId}`}>Back to cycle</Link> },
  }[phase];

  const savePlan = async () => {
    setPlanErr(null);
    try { await planEmbryos(cycleId, Object.fromEntries(culture.map((e) => [e.id, plan[e.id] ?? e.plan ?? 'Culture']))); setPlan({}); } catch (e) { setPlanErr(e instanceof Error ? e.message : String(e)); }
  };
  const dirty = Object.keys(plan).some((k) => plan[k] !== culture.find((e) => e.id === k)?.plan);

  return (
    <div className="flowpage" data-tour="workbench">
      <div className="flowpage__head">
        {back}
        <div>
          <span className="eyebrow">Embryology workbench</span>
          <h1>{L.coupleName(c.coupleId)}</h1>
          <PrintLink kind="embryology" id={cycleId} className="btn btn--sm btn--ghost flowpage__print">Embryology report</PrintLink>
          <p className="subtle"><span className="mono">{cycleId}</span> · {c.type}{opuDate && <> · egg pick-up {fmtDate(opuDate)} · today is <strong>Day {today}</strong></>}{c.freezeAll && <> · <span className="badge badge--info"><Snowflake size={12} aria-hidden /> Freeze-all</span></>}</p>
        </div>
      </div>

      <ol className="daystrip" aria-label="Culture days">
        {[0, 1, 2, 3, 4, 5, 6].map((n) => <li key={n} className={`${n === today ? 'is-today' : ''} ${n < today ? 'is-past' : ''}`}><b>D{n}</b><span>{opuDate ? fmtDate(addDays(opuDate, n)).slice(0, 6) : ''}</span></li>)}
      </ol>

      <section className={`now ${phase === 'done' ? 'is-done' : ''}`} data-tour="wb-task">
        <span className="now__icon" aria-hidden>{phase === 'done' ? <CircleCheck /> : <FlaskConical />}</span>
        <div className="now__main"><span className="now__eyebrow">Due now · Embryologist</span><h2>{task.title}</h2><p>{task.text}</p></div>
        <div className="now__actions">{task.btn}{!can('lab.embryo') && phase !== 'none' && phase !== 'done' && <span className="act__why">Done by: Embryologist</span>}</div>
      </section>

      {embryos.length > 0 && (
        <section className="card" data-tour="wb-grid">
          <div className="card__head"><h2>Embryos</h2>
            <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {live && planned('Freeze').length > 0 && <button type="button" className="btn btn--sm btn--primary" disabled={!can('cryo.store')} onClick={() => setDlg('freeze')} data-tour="btn-freeze"><Snowflake aria-hidden /> Freeze {planned('Freeze').length}</button>}
              {live && !c.freezeAll && planned('Transfer').length > 0 && <button type="button" className="btn btn--sm" disabled={!can('procedure.document')} title={!can('procedure.document') ? 'The transfer is documented by the fertility specialist' : undefined} onClick={() => setDlg('transfer')}><Syringe aria-hidden /> Record transfer</button>}
              {live && picked.length > 0 && <button type="button" className="btn btn--sm btn--danger-ghost" disabled={!can('lab.embryo')} onClick={() => setDlg('discard')}><Trash2 aria-hidden /> Request discard ({picked.length})</button>}
            </span>
          </div>
          <div className="wbgrid-wrap">
            <table className="wbgrid">
              <thead><tr><th aria-label="Select" /><th>Embryo</th>{[1, 2, 3, 4, 5, 6].map((n) => <th key={n} className={n === today ? 'is-today' : ''}>D{n}</th>)}<th>Status</th><th>Plan</th></tr></thead>
              <tbody>
                {embryos.map((e) => {
                  const inC = e.status === 'In Culture';
                  const cur = plan[e.id] ?? e.plan;
                  return (
                    <tr key={e.id} className={!inC ? 'is-out' : ''}>
                      <td>{['In Culture', 'Arrested'].includes(e.status) && !e.pendingDisposition && <input type="checkbox" aria-label={`Select ${e.id}`} checked={picked.includes(e.id)} onChange={(x) => setPicked(x.target.checked ? [...picked, e.id] : picked.filter((y) => y !== e.id))} />}</td>
                      <td><Link className="mono" to={`/embryology?cycle=${cycleId}&embryo=${e.id}`}>{e.id.replace(`EMB-${cycleId.replace('CYC-', '')}-`, 'E')}</Link></td>
                      {[1, 2, 3, 4, 5, 6].map((n) => { const o = e.observations.find((x) => x.day === n); const st = o?.stage.startsWith('Zygote') ? '2PN' : o?.stage; return <td key={n} className={`wbcell ${n === today ? 'is-today' : ''}`}>{o ? <>{o.grade ? <b className="wbcell__g">{o.grade.replace('Grade ', 'G')}</b> : <b className={st === 'Arrested' ? 'is-arrested' : ''}>{st}</b>}{o.grade && <small>{st}</small>}</> : <span className="wbcell__empty" aria-hidden>·</span>}</td>; })}
                      <td><StatusBadge status={e.pendingDisposition ? 'Pending Authorisation' : e.status} size="sm" /></td>
                      <td>{inC && live ? (
                        <div className="segmented segmented--xs" role="radiogroup" aria-label={`Plan for ${e.id}`} data-tour={e === culture[0] ? 'wb-plan' : undefined}>
                          {(c.freezeAll ? ['Freeze', 'Culture'] : ['Transfer', 'Freeze', 'Culture']).map((p) => <button key={p} type="button" role="radio" aria-checked={cur === p} aria-pressed={cur === p} disabled={!can('lab.embryo')} onClick={() => setPlan({ ...plan, [e.id]: p as Plan })}>{p}</button>)}
                        </div>
                      ) : <span className="subtle">{e.plan ?? '—'}</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {live && culture.length > 0 && (
            <div className="card__foot">
              {planErr && <span className="field__error">{planErr}</span>}
              <span className="subtle" style={{ fontSize: 12 }}>Transfer {planned('Transfer').length} · Freeze {planned('Freeze').length} · Culture {planned('Culture').length + culture.filter((e) => !(plan[e.id] ?? e.plan)).length}</span>
              <button type="button" className="btn btn--sm btn--primary" disabled={!dirty || !can('lab.embryo')} onClick={savePlan} data-tour="btn-save-plan">Save plan</button>
            </div>
          )}
        </section>
      )}

      {oocytes.length > 0 && (
        <details className="card fold" open={!embryos.length}>
          <summary className="card__head"><h2>Eggs ({oocytes.length})</h2></summary>
          <div className="card__body"><EggList oocytes={oocytes} /></div>
        </details>
      )}

      {dlg === 'insem' && <InseminateDialog cycle={c} oocytes={oocytes} samples={d.samples.filter((s) => s.status !== 'Used' && s.purpose !== 'Diagnostic analysis')} onClose={() => setDlg(null)} />}
      {dlg === 'fert' && <FertilisationDrawer cycleId={cycleId} oocytes={pendingFert} onClose={() => setDlg(null)} />}
      {dlg === 'day' && <DayDialog cycleId={cycleId} day={nextDay} embryos={culture} onClose={() => setDlg(null)} />}
      {dlg === 'freeze' && <FreezeDialog cycleId={cycleId} embryos={planned('Freeze')} onClose={() => setDlg(null)} />}
      {dlg === 'transfer' && <TransferDialog cycle={c} onClose={() => { setDlg(null); nav(`/cycles?cycle=${cycleId}`); }} />}
      {dlg === 'discard' && <DiscardDialog ids={picked} onClose={() => { setDlg(null); setPicked([]); }} />}
    </div>
  );
}

function EggList({ oocytes }: { oocytes: Oocyte[] }) {
  return (
    <ul className="egglist">
      {oocytes.map((o) => (
        <li key={o.id}>
          <span className={`egg-dot egg--${o.maturity.toLowerCase()}`}>{Number(o.id.slice(-2))}</span>
          <span className="egglist__t"><strong>{o.maturity}</strong>{o.grading && <span className={`overall overall--${o.grading.overall.toLowerCase()}`}>{o.grading.overall}</span>}</span>
          <span className="subtle">{o.fertilisationMethod ? `${o.fertilisationMethod} · ${o.fertilisationResult}` : o.disposition ?? 'Awaiting insemination'}</span>
        </li>
      ))}
    </ul>
  );
}

function InseminateDialog({ cycle, oocytes, samples, onClose }: { cycle: TreatmentCycle; oocytes: Oocyte[]; samples: SemenSample[]; onClose: () => void }) {
  const [method, setMethod] = useState<'ICSI' | 'Conventional IVF'>(cycle.type === 'ICSI' ? 'ICSI' : 'Conventional IVF');
  const usable = (o: Oocyte) => o.maturity !== 'Degenerated' && (method === 'Conventional IVF' || o.maturity === 'MII');
  const [sel, setSel] = useState<string[] | null>(null);
  const chosen = sel ?? oocytes.filter(usable).map((o) => o.id);
  const [sample, setSample] = useState(samples.slice().sort((a, b) => b.collectedAt.localeCompare(a.collectedAt))[0]?.id ?? '');
  const [w, setW] = useState(defaultWitness('embryologist'));
  return (
    <ActionDialog title="Day 0 · Insemination" tour="insem-dialog" intro="All usable eggs are pre-selected. Untick any egg not used. The witness confirms the sperm sample belongs to this couple." submitLabel={`Inseminate ${chosen.length} egg(s)`} onClose={onClose}
      blocked={!chosen.length ? 'Choose at least one egg.' : !w ? 'Choose the witness.' : null}
      onSubmit={async () => { const n = await inseminate(cycle.id, { method, oocyteIds: chosen, witnessId: w, sampleId: sample || undefined }); return ['Insemination recorded', `${n} egg(s) by ${method} · Day-1 check due tomorrow`]; }}>
      {cycle.type !== 'ICSI' && <Choice label="Method" value={method} options={['Conventional IVF', 'ICSI'] as const} onChange={(m) => { setMethod(m); setSel(null); }} />}
      {cycle.type === 'ICSI' && <p className="subtle" style={{ margin: 0 }}>ICSI cycle — only mature (<Term k="MII">MII</Term>) eggs can be injected.</p>}
      <div className="eggs eggs--sm">
        {oocytes.map((o) => {
          const ok = usable(o);
          const on = chosen.includes(o.id);
          return <button key={o.id} type="button" className={`egg egg--${o.maturity.toLowerCase()} ${on ? 'is-on' : ''}`} disabled={!ok} title={!ok ? `${o.maturity} — cannot be used for ${method}` : undefined} aria-pressed={on} onClick={() => setSel(on ? chosen.filter((x) => x !== o.id) : [...chosen, o.id])}><span className="egg__n">{Number(o.id.slice(-2))}</span><span className="egg__m">{o.maturity === 'Degenerated' ? 'Deg' : o.maturity}</span></button>;
        })}
      </div>
      <div className="form-grid">
        <label className="field"><span className="field__label">Sperm sample</span><select className="select" value={sample} onChange={(e) => setSample(e.target.value)}><option value="">Not linked</option>{samples.map((s) => <option key={s.id} value={s.id}>{s.id} · {fmtDate(s.collectedAt.slice(0, 10))} · {s.status}</option>)}</select></label>
        <WitnessSelect value={w} onChange={setW} prefer="embryologist" />
      </div>
    </ActionDialog>
  );
}

function DayDialog({ cycleId, day, embryos, onClose }: { cycleId: string; day: number; embryos: Embryo[]; onClose: () => void }) {
  const cfg = useConfig();
  const stages = cfg.lab.stagesByDay[day] ?? [];
  const systems = useMemo(() => systemsForDay(day), [day, cfg]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sysId, setSysId] = useState(systems[0]?.id ?? '');
  const sys = systems.find((s) => s.id === sysId);
  const cleavage = day <= 3;
  const init = () => Object.fromEntries(embryos.map((e) => [e.id, { embryoId: e.id, stage: stages[0], cellCount: cleavage ? Number(stages[0].match(/^\d+/)?.[0]) || undefined : undefined, fragmentationPct: cleavage ? 5 : undefined, parts: {} as Record<string, string> } as DayEntry]));
  const [rows, setRows] = useState<Record<string, DayEntry>>(init);
  const set = (id: string, p: Partial<DayEntry>) => setRows((r) => ({ ...r, [id]: { ...r[id], ...p } }));
  const missing = sys ? embryos.filter((e) => rows[e.id].stage !== 'Arrested' && sys.parts.some((p) => !rows[e.id].parts?.[p.key])).length : 0;
  return (
    <ActionDialog wide title={`Day ${day} · development`} tour="day-dialog" intro="The usual stage for today is pre-set for every embryo. Change what differs, then pick the grade parts. Grades are always chosen by you — the system never grades." submitLabel={`Save Day ${day} for ${embryos.length}`} onClose={onClose}
      blocked={missing ? `Choose the grade for ${missing} embryo(s).` : null}
      onSubmit={async () => { const n = await recordCultureDay(cycleId, day, embryos.map((e) => ({ ...rows[e.id], systemId: rows[e.id].stage === 'Arrested' ? undefined : sys?.id, parts: rows[e.id].stage === 'Arrested' ? undefined : rows[e.id].parts }))); return [`Day ${day} recorded`, `${n} embryo(s)`]; }}>
      {systems.length > 1 && <Choice label="Grading system" value={sysId} options={systems.map((s) => s.id)} labels={Object.fromEntries(systems.map((s) => [s.id, s.name]))} onChange={(v) => { setSysId(v); setRows((r) => Object.fromEntries(Object.entries(r).map(([k, x]) => [k, { ...x, parts: {} }]))); }} />}
      {sys && <p className="subtle" style={{ margin: 0, fontSize: 12 }}>{sys.parts.map((p) => `${p.label}: ${p.options.map((o) => `${o.value} = ${o.help}`).join(', ')}`).join(' · ')}</p>}
      <div className="dayrows">
        {embryos.map((e, k) => {
          const r = rows[e.id];
          const arrested = r.stage === 'Arrested';
          const prev = e.observations[e.observations.length - 1];
          return (
            <div key={e.id} className={`dayrow ${arrested ? 'is-arrested' : ''}`} data-tour={k === 0 ? 'day-row' : undefined}>
              <div className="dayrow__id"><span className="mono">{e.id.slice(-2)}</span><small>{prev ? `D${prev.day}: ${prev.grade ?? prev.stage}` : ''}</small></div>
              <select className="select select--sm" aria-label={`${e.id} stage`} value={r.stage} onChange={(x) => set(e.id, { stage: x.target.value, cellCount: cleavage ? Number(x.target.value.match(/^\d+/)?.[0]) || r.cellCount : undefined })}>{stages.map((s) => <option key={s}>{s}</option>)}</select>
              {cleavage && !arrested && <label className="dayrow__num"><span>Frag %</span><input className="input input--sm" type="number" min={0} max={100} value={r.fragmentationPct ?? ''} onChange={(x) => set(e.id, { fragmentationPct: x.target.value === '' ? undefined : Number(x.target.value) })} /></label>}
              {!arrested && sys?.parts.map((p) => (
                <div key={p.key} className="segmented segmented--xs" role="radiogroup" aria-label={`${e.id} ${p.label}`} title={p.label}>
                  {p.options.map((o) => <button key={o.value} type="button" role="radio" aria-checked={r.parts?.[p.key] === o.value} aria-pressed={r.parts?.[p.key] === o.value} title={`${p.label} ${o.value}: ${o.help}`} onClick={() => set(e.id, { parts: { ...r.parts, [p.key]: o.value } })}>{o.value}</button>)}
                </div>
              ))}
              {arrested && <span className="subtle">Marked arrested — no grade.</span>}
            </div>
          );
        })}
      </div>
    </ActionDialog>
  );
}

function FreezeDialog({ cycleId, embryos, onClose }: { cycleId: string; embryos: Embryo[]; onClose: () => void }) {
  const loc = useLive(() => suggestLocations('Embryo', 1), []);
  const [device, setDevice] = useState<'Cryotop' | 'Straw' | 'Vial'>('Cryotop');
  const [w, setW] = useState(defaultWitness('embryologist'));
  const l: CryostorageLocation | undefined = loc?.[0];
  return (
    <ActionDialog title={`Freeze ${embryos.length} embryo(s)`} tour="freeze-dialog" intro="All embryos go on one labelled device at the first free position. A witness checks the label against the couple." submitLabel="Vitrify & store" onClose={onClose}
      blocked={!l ? 'No free storage position in an in-service tank.' : !w ? 'Choose the witness.' : null}
      onSubmit={async () => { const id = await freezeSelected(cycleId, embryos.map((e) => e.id), { witnessId: w, location: l, device }); return ['Embryos stored', `${id} · ${l!.tankId} C${l!.canister}/G${l!.goblet}/P${l!.position}`]; }}>
      <p style={{ margin: 0 }}>{embryos.map((e) => <span key={e.id} className="badge" style={{ marginRight: 4 }}>{e.id.slice(-2)} · {e.observations.at(-1)?.grade ?? e.observations.at(-1)?.stage}</span>)}</p>
      {l && <div className="picked"><div className="picked__t"><strong>Position {l.tankId} · canister {l.canister} · goblet {l.goblet} · slot {l.position}</strong><span>First free position in an in-service tank</span></div></div>}
      <Choice label="Device" value={device} options={['Cryotop', 'Straw', 'Vial'] as const} onChange={setDevice} />
      <div style={{ maxWidth: 320 }}><WitnessSelect value={w} onChange={setW} prefer="embryologist" /></div>
    </ActionDialog>
  );
}

function DiscardDialog({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const [reason, setReason] = useState('');
  return (
    <ActionDialog danger title={`Request discard (${ids.length})`} intro={<><Info size={14} aria-hidden /> A second authorised person must approve before anything is discarded. Consent for disposition is checked at authorisation.</>} submitLabel="Request discard" onClose={onClose}
      blocked={reason.trim().length < 5 ? 'Give the reason.' : null}
      onSubmit={async () => { await requestDiscard(ids, reason); return ['Discard requested', 'Awaiting authorisation by a second person']; }}>
      <div className="choice choice--wrap">{['Development arrested', 'Degenerated on assessment', 'Couple’s written instruction'].map((r) => <button key={r} type="button" className={reason === r ? 'is-on' : ''} onClick={() => setReason(r)}>{r}</button>)}</div>
      <label className="field"><span className="field__label">Reason</span><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
    </ActionDialog>
  );
}
