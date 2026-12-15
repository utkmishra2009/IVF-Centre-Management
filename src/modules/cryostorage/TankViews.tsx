/* Visual tank map, LN2 log, alarms & maintenance and storage renewals. */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, Check, CircleAlert, Droplets, MoveRight, Receipt, Search, ShieldCheck, Wrench } from 'lucide-react';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { useConfig } from '../../services/config';
import { acknowledgeAlarm, completeMaintenance, maintenanceStatus, moveItem, raiseAlarm, recordLn2, renewAndBill, resolveAlarm, suggestLocations } from '../../services/lab';
import { ActionDialog, Choice, WitnessSelect, defaultWitness } from '../../components/ui/ActionDialog';
import { StatusBadge } from '../../components/ui/Badge';
import { addDays, diffDays, fmtDate, fmtDateTime, todayIST } from '../../utils/format';
import type { CryoItem, CryoTank, CryostorageLocation, TankAlarm, TankMaintenance } from '../../types/entities';

export const locText = (l?: CryostorageLocation) => (l ? `${l.tankId} · C${l.canister} · G${l.goblet} · P${l.position}` : '—');
const threshold = (t: CryoTank, def: number) => t.refillThresholdPct ?? def;

/** Vertical LN2 gauge with the refill threshold line. */
export function Ln2Gauge({ t, size = 'md' }: { t: CryoTank; size?: 'sm' | 'md' }) {
  const cfg = useConfig();
  const lvl = t.ln2LevelPct ?? 0;
  const th = threshold(t, cfg.lab.ln2DefaultThresholdPct);
  const tone = lvl < th ? 'is-low' : lvl < th + 15 ? 'is-mid' : 'is-ok';
  return (
    <div className={`gauge gauge--${size} ${tone}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={lvl} aria-label={`LN2 level ${lvl}%, refill below ${th}%`}>
      <span className="gauge__fill" style={{ height: `${lvl}%` }} />
      <span className="gauge__th" style={{ bottom: `${th}%` }} title={`Refill below ${th}%`} />
      <b className="gauge__v">{lvl}%</b>
    </div>
  );
}

export function TankCards({ tanks, items, alarms, maint, selected, onSelect }: { tanks: CryoTank[]; items: CryoItem[]; alarms: TankAlarm[]; maint: TankMaintenance[]; selected?: string; onSelect?: (id: string) => void }) {
  return (
    <div className="tankcards" data-tour="summary">
      {tanks.map((t) => {
        const cap = t.canisters * t.gobletsPerCanister * t.positionsPerGoblet;
        const used = items.filter((i) => i.location.tankId === t.id && i.status === 'Stored').length;
        const open = alarms.filter((a) => a.tankId === t.id && a.status !== 'Resolved');
        const overdue = maint.filter((m) => m.tankId === t.id && maintenanceStatus(m) === 'Overdue');
        return (
          <button key={t.id} type="button" className={`tankcard ${t.status === 'Alert' ? 'is-alert' : ''} ${selected === t.id ? 'is-on' : ''}`} onClick={() => onSelect?.(t.id)} aria-pressed={selected === t.id} data-tour={`tank-${t.id}`}>
            <Ln2Gauge t={t} size="sm" />
            <span className="tankcard__t">
              <strong>{t.name}</strong>
              <span className="subtle">{t.model} · {used}/{cap} positions</span>
              <span className="tankcard__meter" aria-hidden><span style={{ width: `${(used / cap) * 100}%` }} /></span>
              <span className="tankcard__tags">
                <StatusBadge status={t.status === 'In service' ? 'Active' : t.status} size="sm" />
                {open.length > 0 && <span className="badge badge--danger"><BellRing size={11} aria-hidden /> {open.length} alarm</span>}
                {overdue.length > 0 && <span className="badge badge--warning"><Wrench size={11} aria-hidden /> {overdue.length} overdue</span>}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------------------- tank map */
export function TankMap({ tanks, items, alarms, maint, initialTank }: { tanks: CryoTank[]; items: CryoItem[]; alarms: TankAlarm[]; maint: TankMaintenance[]; initialTank?: string | null }) {
  const L = useLookups();
  const [tankId, setTankId] = useState(initialTank ?? tanks.find((t) => t.status === 'Alert')?.id ?? tanks[0]?.id);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<CryoItem | null>(null);
  const [moving, setMoving] = useState<CryoItem | null>(null);
  const t = tanks.find((x) => x.id === tankId);
  const stored = useMemo(() => new Map(items.filter((i) => i.status === 'Stored' && i.location.tankId === tankId).map((i) => [`${i.location.canister}/${i.location.goblet}/${i.location.position}`, i])), [items, tankId]);
  const ql = q.trim().toLowerCase();
  const hit = (i: CryoItem) => !!ql && `${i.id} ${i.coupleId} ${L.coupleName(i.coupleId)} ${i.materialIds.join(' ')}`.toLowerCase().includes(ql);
  const hits = ql ? items.filter((i) => i.status === 'Stored' && hit(i)) : [];
  const soon = addDays(todayIST(), 60);
  return (
    <div className="stack">
      <TankCards tanks={tanks} items={items} alarms={alarms} maint={maint} selected={tankId} onSelect={(id) => { setTankId(id); setSel(null); }} />
      <div className="mapbar">
        <label className="search-field"><Search size={15} aria-hidden /><input className="input" placeholder="Find by couple, name or Cryo ID — positions light up" value={q} onChange={(e) => setQ(e.target.value)} data-tour="map-search" /></label>
        {ql && <span className="subtle" style={{ fontSize: 12.5 }}>{hits.length} match(es){hits.some((h) => h.location.tankId !== tankId) && <> — also in {[...new Set(hits.filter((h) => h.location.tankId !== tankId).map((h) => h.location.tankId))].map((id) => <button key={id} type="button" className="linkbtn" onClick={() => setTankId(id)}>{id}</button>)}</>}</span>}
        <span className="mapkey"><i className="pos is-Embryo" /> Embryo <i className="pos is-Oocyte" /> Egg <i className="pos is-Sperm" /> Sperm <i className="pos" /> Free <i className="pos is-Embryo is-due" /> renewal due</span>
      </div>
      {t && (
        <div className="tankmap-wrap">
          <section className="card tankmap" data-tour="tank-map" aria-label={`${t.name} map`}>
            <div className="card__head"><h2>{t.name} · {t.canisters} canisters × {t.gobletsPerCanister} goblets × {t.positionsPerGoblet}</h2><span className="subtle" style={{ fontSize: 12 }}>{t.laboratory}</span></div>
            <div className="canisters">
              {Array.from({ length: t.canisters }, (_, ci) => (
                <div key={ci} className="canister">
                  <span className="canister__n">C{ci + 1}</span>
                  {Array.from({ length: t.gobletsPerCanister }, (_, gi) => (
                    <div key={gi} className="goblet" title={`Canister ${ci + 1}, goblet ${gi + 1}`}>
                      <span className="goblet__n">G{gi + 1}</span>
                      <div className="goblet__pos">
                        {Array.from({ length: t.positionsPerGoblet }, (_, pi) => {
                          const it = stored.get(`${ci + 1}/${gi + 1}/${pi + 1}`);
                          if (!it) return <span key={pi} className="pos" aria-label={`C${ci + 1} G${gi + 1} P${pi + 1} free`} />;
                          return <button key={pi} type="button" className={`pos is-${it.materialType} ${it.storageValidTill <= soon ? 'is-due' : ''} ${hit(it) ? 'is-hit' : ''} ${sel?.id === it.id ? 'is-sel' : ''} ${it.auditFlag ? 'is-flag' : ''}`} aria-label={`${it.id} ${it.materialType} ${L.coupleName(it.coupleId)}`} title={`${it.id} · ${it.materialType} · ${L.coupleName(it.coupleId)}`} onClick={() => setSel(it)} />;
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </section>
          <aside className="card posinfo" data-tour="pos-info">
            {sel ? (
              <>
                <div className="card__head"><h2 className="mono">{sel.id}</h2><StatusBadge status={sel.status} size="sm" /></div>
                <div className="card__body stack" style={{ gap: 8 }}>
                  <p style={{ margin: 0 }}><strong>{L.coupleName(sel.coupleId)}</strong><br /><span className="subtle mono">{sel.coupleId}</span></p>
                  <dl className="kv-mini">
                    <dt>Position</dt><dd>{locText(sel.location)}</dd>
                    <dt>Material</dt><dd>{sel.materialType} × {sel.materialIds.length} on {sel.device}</dd>
                    <dt>Frozen</dt><dd>{fmtDate(sel.frozenOn)} · {L.userName(sel.frozenById)}</dd>
                    <dt>Valid till</dt><dd className={sel.storageValidTill <= soon ? 'is-warn' : ''}>{fmtDate(sel.storageValidTill)} ({diffDays(sel.storageValidTill, todayIST())} days)</dd>
                  </dl>
                  {sel.auditFlag && <p className="callout callout--warning" style={{ margin: 0 }}>{sel.auditFlag}</p>}
                  <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn--sm" onClick={() => setMoving(sel)}><MoveRight aria-hidden /> Move</button>
                    <Link className="btn btn--sm btn--ghost" to={`/patients/${sel.coupleId}`}>Couple 360°</Link>
                  </span>
                </div>
              </>
            ) : (
              <div className="card__body"><p className="subtle" style={{ margin: 0 }}>Tap a filled position to see what is stored there. Search lights up every device of a couple.</p></div>
            )}
          </aside>
        </div>
      )}
      {moving && <MoveDialog item={moving} tanks={tanks} onClose={() => { setMoving(null); setSel(null); }} />}
    </div>
  );
}

function MoveDialog({ item, tanks, onClose }: { item: CryoItem; tanks: CryoTank[]; onClose: () => void }) {
  const { can } = useSession();
  const free = useLive(() => suggestLocations(item.materialType, 40), [item.id]);
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const [w, setW] = useState(defaultWitness('embryologist'));
  const loc = free?.find((l) => locText(l) === to);
  return (
    <ActionDialog title={`Move ${item.id}`} intro="Choose a free position. A witness confirms the label at both positions." submitLabel="Move" onClose={onClose}
      blocked={!can('cryo.move') ? 'Moves are done by embryologists.' : !loc ? 'Choose the new position.' : reason.trim().length < 5 ? 'Give the reason.' : !w ? 'Choose the witness.' : null}
      onSubmit={async () => { await moveItem(item.id, loc!, { witnessId: w, reason }); return ['Moved', `${item.id} → ${locText(loc)}`]; }}>
      <p style={{ margin: 0 }}>Now at <strong>{locText(item.location)}</strong></p>
      <label className="field"><span className="field__label">New position (free)</span><select className="select" value={to} onChange={(e) => setTo(e.target.value)}><option value="">Choose…</option>{(free ?? []).filter((l) => l.tankId !== item.location.tankId || tanks.length === 1).concat((free ?? []).filter((l) => l.tankId === item.location.tankId)).slice(0, 40).map((l) => <option key={locText(l)}>{locText(l)}</option>)}</select></label>
      <div className="choice choice--wrap">{['Tank alarm — moving to a safe tank', 'Tank maintenance', 'Consolidating storage'].map((r) => <button key={r} type="button" className={reason === r ? 'is-on' : ''} onClick={() => setReason(r)}>{r}</button>)}</div>
      <label className="field"><span className="field__label">Reason</span><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      <WitnessSelect value={w} onChange={setW} />
    </ActionDialog>
  );
}

/* ---------------------------------------------------------------- LN2 */
export function Ln2Panel({ tanks }: { tanks: CryoTank[] }) {
  const L = useLookups();
  const cfg = useConfig();
  const { can } = useSession();
  const log = useLive(() => db.ln2Log.orderBy('at').reverse().toArray(), []);
  const [tankId, setTankId] = useState(tanks.find((t) => t.status === 'Alert')?.id ?? tanks[0]?.id);
  const [open, setOpen] = useState(false);
  const t = tanks.find((x) => x.id === tankId);
  const rows = (log ?? []).filter((r) => r.tankId === tankId);
  const pts = rows.slice(0, 14).reverse();
  const th = t ? threshold(t, cfg.lab.ln2DefaultThresholdPct) : 35;
  return (
    <div className="stack">
      <div className="segmented" role="tablist" aria-label="Tank">{tanks.map((x) => <button key={x.id} type="button" role="tab" aria-selected={tankId === x.id} aria-pressed={tankId === x.id} onClick={() => setTankId(x.id)}>{x.name}</button>)}</div>
      {t && (
        <div className="cockpit__grid">
          <section className="card" data-tour="ln2-chart">
            <div className="card__head"><h2>LN2 level · {t.name}</h2><button type="button" className="btn btn--sm btn--primary" disabled={!can('cryo.store')} title={!can('cryo.store') ? 'Logged by the laboratory' : undefined} onClick={() => setOpen(true)} data-tour="btn-log-ln2"><Droplets aria-hidden /> Log reading / refill</button></div>
            <div className="card__body ln2box">
              <Ln2Gauge t={t} />
              <svg className="ln2spark" viewBox="0 0 280 120" role="img" aria-label="LN2 level over the last readings">
                <line x1="0" x2="280" y1={110 - th} y2={110 - th} className="ln2spark__th" />
                <text x="276" y={106 - th} textAnchor="end" className="ln2spark__lbl">refill below {th}%</text>
                {pts.length > 1 && <polyline className="ln2spark__line" points={pts.map((p, i) => `${(i / (pts.length - 1)) * 270 + 5},${110 - p.levelPct}`).join(' ')} />}
                {pts.map((p, i) => <circle key={p.id} cx={(i / Math.max(1, pts.length - 1)) * 270 + 5} cy={110 - p.levelPct} r={p.litresAdded ? 4 : 2.5} className={p.levelPct < th ? 'is-low' : p.litresAdded ? 'is-fill' : ''}><title>{`${fmtDateTime(p.at)} · ${p.levelPct}%${p.litresAdded ? ` · +${p.litresAdded} L` : ''}`}</title></circle>)}
              </svg>
              <p className="subtle" style={{ fontSize: 12, margin: 0 }}>Large dots are refills. Capacity {t.capacityLitres ?? '—'} L · last refill {fmtDate(t.lastLN2FillDate)}.</p>
            </div>
          </section>
          <section className="card">
            <div className="card__head"><h2>Readings</h2></div>
            <ul className="plain-list ln2list">{rows.slice(0, 12).map((r) => <li key={r.id}><span className={`ln2list__v ${r.levelPct < th ? 'is-low' : ''}`}>{r.levelPct}%</span><span>{r.litresAdded ? <strong>+{r.litresAdded} L refill</strong> : 'Level check'}<span className="subtle"> · {fmtDateTime(r.at)} · {L.userName(r.byUserId)}{r.note ? ` · ${r.note}` : ''}</span></span></li>)}</ul>
          </section>
        </div>
      )}
      {open && t && <Ln2Dialog tank={t} onClose={() => setOpen(false)} />}
    </div>
  );
}

function Ln2Dialog({ tank, onClose }: { tank: CryoTank; onClose: () => void }) {
  const [kind, setKind] = useState<'Refill' | 'Level check'>('Refill');
  const [lvl, setLvl] = useState('');
  const [lit, setLit] = useState('');
  const [note, setNote] = useState('');
  return (
    <ActionDialog title={`LN2 · ${tank.name}`} tour="ln2-dialog" intro={`Current level ${tank.ln2LevelPct ?? '—'}%. Read the dipstick or gauge after filling. A Low LN2 alarm clears itself when the level is back above the threshold.`} submitLabel="Save reading" onClose={onClose}
      blocked={lvl === '' ? 'Enter the level now (%).' : kind === 'Refill' && !lit ? 'Enter the litres added.' : null}
      onSubmit={async () => { const r = await recordLn2(tank.id, { levelPct: Number(lvl), litresAdded: kind === 'Refill' ? Number(lit) : 0, note: note || undefined }); return [r.alarm ? 'Low level — alarm raised' : 'Reading saved', r.alarm ? `${r.alarm}: refill ${tank.name} now` : `${tank.name} at ${lvl}%`]; }}>
      <Choice label="What did you do?" value={kind} options={['Refill', 'Level check'] as const} onChange={setKind} />
      <div className="form-grid">
        <label className="field"><span className="field__label">Level now (%)</span><input className="input" type="number" min={0} max={100} value={lvl} onChange={(e) => setLvl(e.target.value)} autoFocus /></label>
        {kind === 'Refill' && <label className="field"><span className="field__label">Litres added</span><input className="input" type="number" min={0} step="0.5" value={lit} onChange={(e) => setLit(e.target.value)} /></label>}
      </div>
      <label className="field"><span className="field__label">Note (optional)</span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></label>
    </ActionDialog>
  );
}

/* ---------------------------------------------------------------- alarms & maintenance */
export function AlarmsPanel({ tanks }: { tanks: CryoTank[] }) {
  const L = useLookups();
  const toast = useToast();
  const { can } = useSession();
  const alarms = useLive(() => db.tankAlarms.orderBy('raisedAt').reverse().toArray(), []);
  const maint = useLive(() => db.tankMaintenance.orderBy('due').toArray(), []);
  const [resolve, setResolve] = useState<TankAlarm | null>(null);
  const [doMaint, setDoMaint] = useState<TankMaintenance | null>(null);
  const [raise, setRaise] = useState(false);
  const [refill, setRefill] = useState<CryoTank | null>(null);
  const name = (id: string) => tanks.find((t) => t.id === id)?.name ?? id;
  const open = (alarms ?? []).filter((a) => a.status !== 'Resolved');
  const ack = async (a: TankAlarm) => { try { await acknowledgeAlarm(a.id); toast.success('Alarm acknowledged', `${a.type} · ${name(a.tankId)}`); } catch (e) { toast.error('Not acknowledged', e instanceof Error ? e.message : String(e)); } };
  return (
    <div className="cockpit__grid">
      <section className="card" data-tour="alarms">
        <div className="card__head"><h2>Alarms</h2><button type="button" className="btn btn--sm" disabled={!can('cryo.store')} onClick={() => setRaise(true)}><BellRing aria-hidden /> Raise alarm</button></div>
        <div className="card__body stack" style={{ gap: 8 }}>
          {!open.length && <p className="ok-line"><ShieldCheck aria-hidden /> No open alarm.</p>}
          {open.map((a) => (
            <div key={a.id} className={`alarm alarm--${a.severity.toLowerCase()}`}>
              <CircleAlert aria-hidden />
              <div className="alarm__t"><strong>{a.type} · {name(a.tankId)}</strong><span>{a.detail}</span><span className="subtle">Raised {fmtDateTime(a.raisedAt)}{a.acknowledgedById ? ` · acknowledged by ${L.userName(a.acknowledgedById)}` : ''}</span></div>
              {a.type === 'Low LN2'
                ? <button type="button" className="btn btn--sm btn--primary" disabled={!can('cryo.store')} onClick={() => setRefill(tanks.find((t) => t.id === a.tankId) ?? null)} data-tour="btn-refill"><Droplets aria-hidden /> Log refill</button>
                : a.status === 'Open'
                ? <button type="button" className="btn btn--sm btn--primary" disabled={!can('cryo.store')} onClick={() => ack(a)} data-tour="btn-ack">Acknowledge</button>
                : <button type="button" className="btn btn--sm" disabled={!can('cryo.store')} onClick={() => setResolve(a)} data-tour="btn-resolve">Resolve…</button>}
            </div>
          ))}
          {a11yHistory(alarms ?? [], name, L.userName)}
        </div>
      </section>
      <section className="card" data-tour="maintenance">
        <div className="card__head"><h2>Maintenance</h2></div>
        <ul className="plain-list mlist">
          {(maint ?? []).filter((m) => m.status !== 'Done').map((m) => {
            const st = maintenanceStatus(m);
            return <li key={m.id}><span className={`mlist__dot is-${st.toLowerCase()}`} aria-hidden /><span><strong>{m.kind}</strong><span className="subtle"> · {name(m.tankId)} · due {fmtDate(m.due)}</span></span><StatusBadge status={st} size="sm" /><button type="button" className="btn btn--sm" disabled={!can('cryo.store')} onClick={() => setDoMaint(m)}><Check aria-hidden /> Done</button></li>;
          })}
          {(maint ?? []).filter((m) => m.status === 'Done').slice(-4).reverse().map((m) => <li key={m.id} className="is-done"><span className="mlist__dot is-done" aria-hidden /><span>{m.kind}<span className="subtle"> · {name(m.tankId)} · done {fmtDate(m.doneOn ?? m.due)}{m.findings ? ` · ${m.findings}` : ''}</span></span></li>)}
        </ul>
      </section>
      {resolve && <ResolveDialog a={resolve} name={name(resolve.tankId)} onClose={() => setResolve(null)} />}
      {doMaint && <MaintDialog m={doMaint} name={name(doMaint.tankId)} onClose={() => setDoMaint(null)} />}
      {raise && <RaiseDialog tanks={tanks} onClose={() => setRaise(false)} />}
      {refill && <Ln2Dialog tank={refill} onClose={() => setRefill(null)} />}
    </div>
  );
}
function a11yHistory(alarms: TankAlarm[], name: (id: string) => string, user: (id: string) => string) {
  const done = alarms.filter((a) => a.status === 'Resolved').slice(0, 5);
  if (!done.length) return null;
  return <details className="fold"><summary>Resolved ({done.length})</summary><ul className="plain-list">{done.map((a) => <li key={a.id}><strong>{a.type}</strong> · {name(a.tankId)} <span className="subtle">· {fmtDateTime(a.raisedAt)} · {a.action} {a.resolvedById ? `(${user(a.resolvedById)})` : ''}</span></li>)}</ul></details>;
}
function ResolveDialog({ a, name, onClose }: { a: TankAlarm; name: string; onClose: () => void }) {
  const [act, setAct] = useState('');
  return (
    <ActionDialog title={`Resolve: ${a.type} · ${name}`} intro={a.type === 'Low LN2' ? 'A Low LN2 alarm clears itself when you log the refill (LN2 log tab). Resolve here only if the level is already back above the threshold.' : 'Describe what was done.'} submitLabel="Resolve" onClose={onClose}
      blocked={act.trim().length < 5 ? 'Describe the action taken.' : null}
      onSubmit={async () => { await resolveAlarm(a.id, act); return ['Alarm resolved', name]; }}>
      <label className="field"><span className="field__label">Action taken</span><input className="input" value={act} onChange={(e) => setAct(e.target.value)} placeholder="e.g. Lid reseated, sensor re-checked" /></label>
    </ActionDialog>
  );
}
function MaintDialog({ m, name, onClose }: { m: TankMaintenance; name: string; onClose: () => void }) {
  const [f, setF] = useState('');
  return (
    <ActionDialog title={`${m.kind} · ${name}`} intro="Record what was checked and found. The next check is scheduled automatically." submitLabel="Mark done" onClose={onClose}
      blocked={f.trim().length < 5 ? 'Write what was found.' : null}
      onSubmit={async () => { await completeMaintenance(m.id, f); return ['Maintenance recorded', `${m.kind} · next one scheduled`]; }}>
      <div className="choice choice--wrap">{['No issues found', 'Minor frost on neck — cleaned', 'Lid seal replaced'].map((x) => <button key={x} type="button" className={f === x ? 'is-on' : ''} onClick={() => setF(x)}>{x}</button>)}</div>
      <label className="field"><span className="field__label">Findings</span><input className="input" value={f} onChange={(e) => setF(e.target.value)} /></label>
    </ActionDialog>
  );
}
function RaiseDialog({ tanks, onClose }: { tanks: CryoTank[]; onClose: () => void }) {
  const [tank, setTank] = useState(tanks[0]?.id ?? '');
  const [type, setType] = useState<TankAlarm['type']>('Temperature rise');
  const [detail, setDetail] = useState('');
  return (
    <ActionDialog title="Raise a tank alarm" submitLabel="Raise alarm" danger onClose={onClose}
      blocked={detail.trim().length < 5 ? 'Describe what you observed.' : null}
      onSubmit={async () => { const id = await raiseAlarm(tank, type, detail); return ['Alarm raised', id]; }}>
      <label className="field"><span className="field__label">Tank</span><select className="select" value={tank} onChange={(e) => setTank(e.target.value)}>{tanks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <Choice label="Type" value={type} options={['Temperature rise', 'Lid open', 'Sensor fault', 'Power'] as const} onChange={setType} />
      <label className="field"><span className="field__label">What did you observe?</span><input className="input" value={detail} onChange={(e) => setDetail(e.target.value)} /></label>
    </ActionDialog>
  );
}

/* ---------------------------------------------------------------- renewals */
export function RenewalsPanel() {
  const L = useLookups();
  const cfg = useConfig();
  const { can } = useSession();
  const data = useLive(async () => {
    const within = addDays(todayIST(), cfg.lab.renewalReminderDays);
    const items = (await db.cryoItems.toArray()).filter((x) => x.status === 'Stored' && x.storageValidTill <= within).sort((a, b) => a.storageValidTill.localeCompare(b.storageValidTill));
    const consents = await db.consents.where('consentTypeId').equals('CT-RENEW').toArray();
    const invoices = (await db.invoices.toArray()).filter((i) => i.source === 'Cryostorage');
    return { items, consents, invoices };
  }, [cfg.lab.renewalReminderDays]);
  const [busy, setBusy] = useState<CryoItem | null>(null);
  if (!data) return null;
  const consentFor = (it: CryoItem) => data.consents.find((c) => c.coupleId === it.coupleId && ['Signed', 'Verified'].includes(c.status) && (c.signedOn ?? '') >= addDays(it.storageValidTill, -90));
  return (
    <section className="card" data-tour="renewals">
      <div className="card__head"><h2>Storage due for renewal · next {cfg.lab.renewalReminderDays} days</h2><span className="subtle" style={{ fontSize: 12 }}>Renewal = signed consent + one year + invoice, in one step</span></div>
      {!data.items.length ? <div className="card__body"><p className="ok-line"><ShieldCheck aria-hidden /> Nothing due.</p></div> : (
        <ul className="plain-list renewlist">
          {data.items.map((it, k) => {
            const days = diffDays(it.storageValidTill, todayIST());
            const consent = consentFor(it);
            const billed = data.invoices.find((i) => i.sourceId?.startsWith(`${it.id}:`) && i.status !== 'Cancelled');
            return (
              <li key={it.id} data-tour={k === 0 ? 'renew-row' : undefined}>
                <span className={`renew__days ${days < 0 ? 'is-over' : days <= 30 ? 'is-soon' : ''}`}><b>{days < 0 ? -days : days}</b><small>{days < 0 ? 'days over' : 'days left'}</small></span>
                <span className="renew__t"><strong>{L.coupleName(it.coupleId)}</strong><span className="subtle"><span className="mono">{it.id}</span> · {it.materialType} × {it.materialIds.length} · {locText(it.location)} · valid till {fmtDate(it.storageValidTill)}</span></span>
                {consent ? <span className="badge badge--success"><Check size={11} aria-hidden /> Consent {consent.id}</span> : <Link className="badge badge--warning" to={`/consents?q=${it.coupleId}`}>Renewal consent needed</Link>}
                {billed && <Link className="badge badge--outline" to={`/billing?invoice=${billed.id}`}>{billed.id}</Link>}
                <button type="button" className="btn btn--sm btn--primary" disabled={!consent || !can('cryo.store')} title={!consent ? 'Get the storage-renewal consent signed first' : !can('cryo.store') ? 'Recorded by the laboratory' : undefined} onClick={() => setBusy(it)} data-tour={k === 0 ? 'btn-renew' : undefined}><Receipt aria-hidden /> Renew &amp; bill</button>
              </li>
            );
          })}
        </ul>
      )}
      {busy && (
        <ActionDialog title={`Renew storage · ${busy.id}`} tour="renew-dialog" intro={`Extends storage by one year from ${fmtDate(busy.storageValidTill > todayIST() ? busy.storageValidTill : todayIST())} under the signed consent, and raises the annual storage invoice (${cfg.lab.renewalServiceCode}). A renewal can be billed only once per period.`} submitLabel="Renew & raise invoice" onClose={() => setBusy(null)}
          onSubmit={async () => { const r = await renewAndBill(busy.id); return ['Storage renewed', `Valid till ${fmtDate(r.validTill)} · invoice ${r.invoiceId}`]; }} />
      )}
    </section>
  );
}
