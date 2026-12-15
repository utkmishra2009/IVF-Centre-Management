/* One screen per cycle: where it is, what to do next (one button), and everything else one tab away. */
import { PrintLink } from '../../components/ui/PrintLink';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CalendarClock, ClipboardCheck, FlaskConical, Microscope, MoreHorizontal, Pill, ScanLine, Snowflake, Syringe, TestTubes, UserRound, CircleCheck } from 'lucide-react';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { useSession } from '../../store/session';
import { StatusBadge, TypeTag } from '../../components/ui/Badge';
import { Term } from '../../components/ui/Term';
import { CompleteStageDialog } from '../patients/WorkspaceActions';
import { ProcedureDrawer } from '../procedures/ProcedureDrawer';
import { getConfig } from '../../services/config';
import type { Action } from '../../config/permissions';
import { addDays, fmtDate, fmtDateTime, todayIST } from '../../utils/format';
import { EndometriumSpark, FollicleChart, MedTimeline } from './CycleCharts';
import { EmrLaunch } from '../../components/ui/EmrLaunch';
import { emrLaunchPath } from '../../services/integrations/emr';

const rxPath = (c: TreatmentCycle) => emrLaunchPath({ screen: 'prescription', patientId: c.femaleId, cycleId: c.id, returnTo: `/cycles?cycle=${c.id}&tab=meds` });
import { CloseCycleDialog, CycleStatusDialog, FreezeAllDialog, IuiDialog, IuiPrepDialog, OutcomeDialog, ReviewScanDialog, ScanDialog, ThawDialog, TransferDialog, TriggerDialog, cycleDay } from './CycleActions';
import type { CryoItem, Embryo, MonitoringVisit, Oocyte, SemenSample, StageKey, TreatmentCycle, WitnessEvent } from '../../types/entities';

type Dlg = null | 'scan' | 'review' | 'trigger' | 'transfer' | 'thaw' | 'iuiprep' | 'iui' | 'outcome' | 'hold' | 'resume' | 'cancel' | 'freezeall' | 'close' | 'stage' | 'opu';
type Tab = 'monitoring' | 'meds' | 'lab' | 'procedures' | 'outcome' | 'history';
interface Step { title: string; explain: string; who: string; icon: typeof Pill; primary?: { label: string; act: Dlg | string; need: Action[] }; secondary?: { label: string; act: Dlg | string; need: Action[] }[]; tab?: Tab }

const ROLE_OF: Partial<Record<Action, string>> = { 'medication.prescribe': 'Fertility specialist', 'monitoring.record': 'Nurse / sonographer', 'monitoring.review': 'Fertility specialist', 'cycle.advance': 'Fertility specialist', 'lab.oocyte': 'Embryologist', 'lab.fertilisation': 'Embryologist', 'lab.embryo': 'Embryologist', 'procedure.document': 'Fertility specialist', 'andrology.record': 'Andrologist', 'cryo.move': 'Embryologist', 'medication.administer': 'Nurse' };

export function CycleCockpit({ cycleId }: { cycleId: string }) {
  const nav = useNavigate();
  const L = useLookups();
  const { can } = useSession();
  const d = useLive(async () => {
    const c = await db.cycles.get(cycleId);
    if (!c) return null;
    const [scans, meds, procs, oocytes, embryos, samples, items, witness, audit] = await Promise.all([
      db.monitoring.where('cycleId').equals(cycleId).toArray(), db.medications.where('cycleId').equals(cycleId).toArray(), db.procedures.where('cycleId').equals(cycleId).toArray(),
      db.oocytes.where('cycleId').equals(cycleId).toArray(), db.embryos.where('cycleId').equals(cycleId).toArray(), db.semenSamples.where('cycleId').equals(cycleId).toArray(),
      db.cryoItems.where('coupleId').equals(c.coupleId).toArray(), db.witnessEvents.where('cycleId').equals(cycleId).toArray(), db.audit.where('entityId').equals(cycleId).toArray(),
    ]);
    const thawed = c.type === 'FET' ? (await db.embryos.where('coupleId').equals(c.coupleId).toArray()).filter((e) => e.status === 'Thawed') : [];
    return { c, scans: scans.sort((a, b) => a.date.localeCompare(b.date)), meds, procs, oocytes, embryos, samples, items, witness, audit: audit.sort((a, b) => b.at.localeCompare(a.at)), thawed };
  }, [cycleId]);
  const [dlg, setDlg] = useState<Dlg>(null);
  const [params] = useSearchParams();
  const qTab = params.get('tab') as Tab | null;
  const [tab, setTab] = useState<Tab | null>(qTab);
  useEffect(() => { if (qTab) setTab(qTab); }, [qTab, cycleId]);
  const [menu, setMenu] = useState(false);
  if (d === undefined) return null;
  if (!d) return <div className="empty"><p>Cycle {cycleId} not found.</p><Link className="btn" to="/cycles">All cycles</Link></div>;
  const { c } = d;
  const stage = c.stages.find((s) => s.key === c.currentStage && s.status !== 'Completed') ?? c.stages.find((s) => s.status !== 'Completed');
  const pendingScan = d.scans.find((s) => s.reviewStatus === 'Pending Review');
  const scanToday = d.scans.some((s) => s.date === todayIST());
  const opu = d.procs.find((p) => p.type === 'OPU' && p.status !== 'Cancelled');
  const step = nextStep(c, stage?.key, { pendingScan, scanToday, opu: opu?.status, oocytes: d.oocytes.length, inseminated: d.oocytes.some((o) => o.fertilisationMethod), pendingFert: d.oocytes.some((o) => o.fertilisationResult === 'Pending'), inCulture: d.embryos.filter((e) => e.status === 'In Culture').length, meds: d.meds.length, prepared: d.samples.some((s) => s.status === 'Prepared'), thawed: d.thawed.length, given: d.meds.some((m) => m.administrations.some((a) => a.status === 'Given')) });
  const live = c.status === 'Active';
  const defaultTab: Tab = step.tab ?? (['stimulation', 'monitoring', 'trigger', 'endometrial_prep'].includes(stage?.key ?? '') ? 'monitoring' : ['opu', 'fertilisation', 'development', 'selection', 'thaw', 'transfer', 'iui'].includes(stage?.key ?? '') ? 'lab' : 'outcome');
  const t = tab ?? defaultTab;
  const go = (act: Dlg | string) => { if (act && act.startsWith('/')) nav(act); else setDlg(act as Dlg); };
  const allowed = (need: Action[]) => need.some((a) => can(a));
  const dayOfCycle = cycleDay(c);
  const betaDue = d.procs.find((p) => p.status === 'Completed' && p.type !== 'OPU');

  return (
    <div className="cockpit" data-tour="cycle-cockpit">
      <div className="cockpit__top">
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => nav('/cycles')}><ArrowLeft aria-hidden /> All cycles</button>
        <div className="cockpit__title">
          <h1><TypeTag type={c.type} /> {L.coupleName(c.coupleId)}</h1>
          <p className="subtle"><span className="mono">{c.id}</span> · <Term k="Protocol">{c.protocol}</Term> · {L.userName(c.consultantId)} · started {fmtDate(c.startDate)}{live && ` · cycle day ${dayOfCycle}`}{c.linkedFromCycleId && <> · Linked from cycle <Link to={`/cycles?cycle=${c.linkedFromCycleId}`} className="mono">{c.linkedFromCycleId}</Link></>}</p>
        </div>
        <div className="cockpit__status">
          <StatusBadge status={c.status} />
          {c.freezeAll && <span className="badge badge--info"><Snowflake size={12} aria-hidden /> Freeze-all</span>}
          <Link className="btn btn--sm btn--ghost" to={`/patients/${c.coupleId}`}><UserRound aria-hidden /> Couple 360°</Link>
          <PrintLink kind="cycle" id={c.id} className="btn btn--sm btn--ghost">Summary</PrintLink>
          <div className="menu-wrap">
            <button type="button" className="btn btn--sm btn--icon" aria-label="More cycle actions" aria-expanded={menu} onClick={() => setMenu(!menu)} data-tour="cycle-more"><MoreHorizontal /></button>
            {menu && (
              <div className="menu" role="menu" onMouseLeave={() => setMenu(false)}>
                {c.status === 'Active' && <button role="menuitem" type="button" disabled={!can('cycle.advance')} onClick={() => { setMenu(false); setDlg('hold'); }}>Put on hold</button>}
                {c.status === 'On Hold' && <button role="menuitem" type="button" disabled={!can('cycle.advance')} onClick={() => { setMenu(false); setDlg('resume'); }}>Resume cycle</button>}
                {live && (c.type === 'IVF' || c.type === 'ICSI') && !c.freezeAll && !d.procs.some((p) => p.type === 'Embryo Transfer' && p.status === 'Completed') && <button role="menuitem" type="button" disabled={!can('cycle.advance')} onClick={() => { setMenu(false); setDlg('freezeall'); }}>Convert to freeze-all</button>}
                {live && <button role="menuitem" type="button" disabled={!can('cycle.advance')} onClick={() => { setMenu(false); setDlg('close'); }}>Close cycle</button>}
                {(c.status === 'Active' || c.status === 'On Hold') && <button role="menuitem" type="button" className="is-danger" disabled={!can('cycle.advance')} onClick={() => { setMenu(false); setDlg('cancel'); }}>Cancel cycle…</button>}
                {!can('cycle.advance') && <span className="menu__why">Only a fertility specialist changes the cycle status.</span>}
              </div>
            )}
          </div>
        </div>
      </div>

      <ol className="srail" data-tour="cycle-timeline" aria-label="Cycle stages">
        {c.stages.map((s, i) => (
          <li key={s.key} className={`srail__s is-${s.status.replace(/\s+/g, '-').toLowerCase()} ${s.key === stage?.key ? 'is-current' : ''}`} title={`${s.label} — ${s.status}${s.date ? ` · ${fmtDate(s.date)}` : ''}${s.responsibleUserId ? ` · ${L.userName(s.responsibleUserId)}` : ''}`}>
            <span className="srail__dot">{s.status === 'Completed' ? <CircleCheck aria-hidden /> : i + 1}</span>
            <span className="srail__l">{s.label.replace('Treatment protocol assigned', 'Protocol').replace('Ovarian stimulation started', 'Stimulation').replace('Follicular monitoring', 'Monitoring').replace('Pregnancy follow-up', 'Pregnancy test')}</span>
          </li>
        ))}
      </ol>

      {c.cancelReason && <div className={`callout ${c.status === 'Cancelled' ? 'callout--danger' : 'callout--warning'}`}><span><strong>{c.status === 'Cancelled' ? 'Cancelled' : 'On hold'}:</strong> {c.cancelReason}</span></div>}
      {c.freezeAll && <div className="callout callout--info"><Snowflake aria-hidden /><span><strong>Freeze-all</strong> — {c.freezeAll.reason} ({L.userName(c.freezeAll.byUserId)}, {fmtDate(c.freezeAll.at)}). No fresh transfer.</span></div>}

      {live && stage ? (
        <section className="now" data-tour="next-step">
          <span className="now__icon" aria-hidden><step.icon /></span>
          <div className="now__main">
            <span className="now__eyebrow">Next step · {step.who}</span>
            <h2>{step.title}</h2>
            <p>{step.explain}</p>
            {stage.pending.length > 0 && <p className="now__pending">Still needed: {stage.pending.join(' · ')}</p>}
          </div>
          <div className="now__actions">
            {step.primary && (
              <span className="act">
                <button type="button" className="btn btn--primary" disabled={!allowed(step.primary.need)} onClick={() => go(step.primary!.act)} data-tour="btn-next-step">{step.primary.label} <ArrowRight aria-hidden /></button>
                {!allowed(step.primary.need) && <span className="act__why">Done by: {ROLE_OF[step.primary.need[0]] ?? 'another role'}</span>}
              </span>
            )}
            {step.secondary?.map((s) => (
              <span key={s.label} className="act"><button type="button" className="btn btn--sm" disabled={!allowed(s.need)} title={!allowed(s.need) ? `Done by: ${ROLE_OF[s.need[0]] ?? 'another role'}` : undefined} onClick={() => go(s.act)}>{s.label}</button></span>
            ))}
          </div>
        </section>
      ) : (
        <section className="now is-done" data-tour="next-step">
          <span className="now__icon" aria-hidden><ClipboardCheck /></span>
          <div className="now__main"><span className="now__eyebrow">{c.status}</span><h2>{c.status === 'Completed' ? 'This cycle is closed' : c.status === 'Cancelled' ? 'No further steps' : c.status === 'On Hold' ? 'Paused — resume from the menu (⋯) when ready' : 'Every stage is complete'}</h2></div>
          {c.status === 'Active' && <div className="now__actions"><button type="button" className="btn btn--primary" disabled={!can('cycle.advance')} onClick={() => setDlg('close')}>Close cycle</button></div>}
        </section>
      )}

      <div className="segmented cockpit__tabs" role="tablist" aria-label="Cycle sections">
        {([['monitoring', 'Scans & chart', ScanLine], ['meds', 'Medication', Pill], ['lab', 'Lab', Microscope], ['procedures', 'Procedures', Syringe], ['outcome', 'Outcome', TestTubes], ['history', 'History', CalendarClock]] as const)
          .filter(([k]) => !(k === 'lab' && c.type === 'IUI' && !d.samples.length))
          .map(([k, l, I]) => <button key={k} type="button" role="tab" aria-selected={t === k} aria-pressed={t === k} onClick={() => setTab(k)} data-tour={`ctab-${k}`}><I size={14} aria-hidden /> {l}</button>)}
      </div>

      {t === 'monitoring' && (
        <div className="cockpit__grid">
          <section className="card">
            <div className="card__head"><h2>{c.type === 'FET' ? 'Endometrial scans' : 'Follicle growth'}</h2>
              {live && <span style={{ display: 'flex', gap: 6 }}>{pendingScan && <button type="button" className="btn btn--sm btn--primary" disabled={!can('monitoring.review')} title={!can('monitoring.review') ? 'Reviewed by the fertility specialist' : undefined} onClick={() => setDlg('review')}>Review day {pendingScan.cycleDay}</button>}<button type="button" className="btn btn--sm" disabled={!can('monitoring.record') || scanToday} title={scanToday ? 'Today’s scan is already recorded' : !can('monitoring.record') ? 'Recorded by nurse / sonographer' : undefined} onClick={() => setDlg('scan')}><ScanLine aria-hidden /> Add scan</button></span>}
            </div>
            <div className="card__body">{c.type === 'FET' ? <EndometriumSpark visits={d.scans} /> : <FollicleChart visits={d.scans} />}</div>
          </section>
          <section className="card">
            <div className="card__head"><h2>Scan log</h2></div>
            <div className="card__body stack" style={{ gap: 10 }}>
              {c.type !== 'FET' && <EndometriumSpark visits={d.scans} />}
              <ScanLog scans={d.scans} />
            </div>
          </section>
        </div>
      )}
      {t === 'meds' && (
        <section className="card" data-tour="cycle-meds">
          <div className="card__head"><h2>Drug-dose timeline</h2>{live && <EmrLaunch screen="prescription" patientId={c.femaleId} cycleId={c.id} disabled={!can('medication.prescribe')} title={!can('medication.prescribe') ? 'Prescribed by the fertility specialist, in the EMR' : undefined} tour="btn-prescribe-emr"><Pill aria-hidden /> Prescribe in EMR</EmrLaunch>}</div>
          <div className="card__body">{c.trigger && <p className="trigger-line"><Syringe size={14} aria-hidden /> Trigger: <strong>{c.trigger.drug} {c.trigger.dose}</strong> at {fmtDateTime(c.trigger.at)} · decided by {L.userName(c.trigger.decidedById)}</p>}<MedTimeline meds={d.meds} /></div>
        </section>
      )}
      {t === 'lab' && <LabSummary d={d} />}
      {t === 'procedures' && (
        <section className="card"><div className="card__head"><h2>Procedures</h2></div>
          <ul className="plain-list">{d.procs.map((p) => <li key={p.id}><button type="button" className="rowbtn" onClick={() => setDlg(`opu:${p.id}` as Dlg)}><span className="mono">{p.id}</span><strong>{p.type}</strong><span className="subtle">{fmtDate(p.date)} {p.time} · {L.userName(p.doctorId)}</span><StatusBadge status={p.status} size="sm" /></button></li>)}{!d.procs.length && <li className="subtle">No procedure scheduled yet.</li>}</ul>
        </section>
      )}
      {t === 'outcome' && (
        <section className="card" data-tour="cycle-outcome">
          <div className="card__head"><h2>Outcome</h2>{live && betaDue && <button type="button" className="btn btn--sm btn--primary" disabled={!can('cycle.advance')} onClick={() => setDlg('outcome')}>Record result</button>}</div>
          <div className="card__body">
            {betaDue && !['Positive', 'Negative'].includes(c.outcome?.betaHcgResult ?? '') && <p className="subtle" style={{ fontSize: 12.5 }}>Pregnancy test due around {fmtDate(addDays(betaDue.date, getConfig().lab.betaHcgAfterDays))} ({getConfig().lab.betaHcgAfterDays} days after the {betaDue.type === 'IUI' ? 'insemination' : 'transfer'}).</p>}
            <ol className="milestones">
              {([
                ['Pregnancy test (beta-hCG)', c.outcome?.betaHcgResult ? `${c.outcome.betaHcgResult}${c.outcome.betaHcgValue != null ? ` · ${c.outcome.betaHcgValue} mIU/mL` : ''}${c.outcome.betaHcgDate ? ` · ${fmtDate(c.outcome.betaHcgDate)}` : ''}` : 'Not recorded'],
                ['Clinical pregnancy (scan)', c.outcome?.clinicalPregnancy ? `${c.outcome.clinicalPregnancy}${c.outcome.gestationalSacs != null ? ` · ${c.outcome.gestationalSacs} sac(s), ${c.outcome.fetalHeartbeats} heartbeat(s)` : ''}` : 'Not recorded'],
                ['Ongoing pregnancy', c.outcome?.ongoingPregnancy ?? 'Not recorded'],
                ['Live birth', c.outcome?.liveBirth ? `${c.outcome.liveBirth}${c.outcome.babies ? ` · ${c.outcome.babies} baby(ies)` : ''}` : 'Not recorded'],
              ] as [string, string][]).map(([k, v]) => <li key={k} className={`milestone ${/Positive|Confirmed|Recorded/.test(v) && !/Not/.test(v) ? 'is-yes' : /Pending/.test(v) ? 'is-pending' : ''}`}><span className="milestone__dot" aria-hidden /><span className="milestone__label">{k}</span><strong>{v}</strong></li>)}
            </ol>
            {c.outcome?.pregnancyLoss && <p className="callout callout--warning">Pregnancy loss recorded: {c.outcome.pregnancyLoss.kind} · {fmtDate(c.outcome.pregnancyLoss.date)}</p>}
            <p className="subtle" style={{ fontSize: 11.5, marginTop: 6 }}>A positive test is not a clinical pregnancy, and neither guarantees a birth. Nothing here is predicted.</p>
          </div>
        </section>
      )}
      {t === 'history' && (
        <section className="card"><div className="card__head"><h2>History</h2><span className="subtle" style={{ fontSize: 12 }}>{d.witness.length} witnessed step(s)</span></div>
          <div className="card__body"><ol className="audit-tl">
            {[...d.audit.map((a) => ({ at: a.at, t: a.action, s: `${L.userName(a.userId)} · ${a.summary}` })), ...d.witness.map((w) => ({ at: w.at, t: `Witnessed: ${w.step}`, s: `${L.userName(w.byUserId)} with ${L.userName(w.witnessId)} · ${w.reference}` }))].sort((a, b) => b.at.localeCompare(a.at)).map((x, i) => <li key={i}><span className="audit-tl__dot" aria-hidden /><div><strong>{x.t}</strong><p className="subtle">{fmtDateTime(x.at)} · {x.s}</p></div></li>)}
          </ol></div>
        </section>
      )}

      {dlg === 'scan' && <ScanDialog cycle={c} onClose={() => setDlg(null)} />}
      {dlg === 'review' && pendingScan && <ReviewScanDialog visit={pendingScan} onClose={() => setDlg(null)} />}
      {dlg === 'trigger' && <TriggerDialog cycle={c} onClose={() => setDlg(null)} />}
      {dlg === 'transfer' && <TransferDialog cycle={c} onClose={() => setDlg(null)} />}
      {dlg === 'thaw' && <ThawDialog cycle={c} onClose={() => setDlg(null)} />}
      {dlg === 'iuiprep' && <IuiPrepDialog cycle={c} onClose={() => setDlg(null)} />}
      {dlg === 'iui' && <IuiDialog cycle={c} onClose={() => setDlg(null)} />}
      {dlg === 'outcome' && <OutcomeDialog cycle={c} onClose={() => setDlg(null)} />}
      {dlg === 'hold' && <CycleStatusDialog cycle={c} to="On Hold" onClose={() => setDlg(null)} />}
      {dlg === 'resume' && <CycleStatusDialog cycle={c} to="Active" onClose={() => setDlg(null)} />}
      {dlg === 'cancel' && <CycleStatusDialog cycle={c} to="Cancelled" onClose={() => setDlg(null)} />}
      {dlg === 'freezeall' && <FreezeAllDialog cycle={c} onClose={() => setDlg(null)} />}
      {dlg === 'close' && <CloseCycleDialog cycle={c} onClose={() => setDlg(null)} />}
      {dlg === 'stage' && stage && <CompleteStageDialog cycle={c} stage={stage.key} onClose={() => setDlg(null)} />}
      {dlg === 'opu' && opu && <ProcedureDrawer p={opu} onClose={() => setDlg(null)} />}
      {dlg?.startsWith('opu:') && (() => { const p = d.procs.find((x) => x.id === dlg.slice(4)); return p ? <ProcedureDrawer p={p} onClose={() => setDlg(null)} /> : null; })()}
    </div>
  );
}

function ScanLog({ scans }: { scans: MonitoringVisit[] }) {
  const L = useLookups();
  if (!scans.length) return <p className="subtle">No scans yet.</p>;
  return (
    <ul className="scanlog">
      {scans.slice().reverse().map((s) => (
        <li key={s.id}>
          <span className="scanlog__day">D{s.cycleDay}</span>
          <span><strong>{s.leftFollicles.length + s.rightFollicles.length} follicles · lead {Math.max(0, ...s.leftFollicles, ...s.rightFollicles)} mm · lining {s.endometriumMm} mm</strong>
            <span className="subtle">{fmtDate(s.date)} · {s.reviewStatus === 'Reviewed' ? `${L.userName(s.reviewedById ?? '')}: ${s.clinicianDecision ?? 'reviewed'}` : 'Waiting for review'}</span></span>
          <StatusBadge status={s.reviewStatus} size="sm" />
        </li>
      ))}
    </ul>
  );
}

interface LabData { c: TreatmentCycle; oocytes: Oocyte[]; embryos: Embryo[]; samples: SemenSample[]; items: CryoItem[]; witness: WitnessEvent[]; thawed: Embryo[] }
function LabSummary({ d }: { d: LabData }) {
  const L = useLookups();
  const { c } = d;
  if (c.type === 'IUI') return (
    <section className="card"><div className="card__head"><h2>Andrology</h2></div>
      <div className="card__body"><ul className="plain-list">{d.samples.map((s) => <li key={s.id}><span className="mono">{s.id}</span> <StatusBadge status={s.status} size="sm" /> <span className="subtle">{s.preparationMethod ? `${s.preparationMethod} · ${s.postPrepConcentration} M/mL · ${s.postPrepMotilityPct}% motile` : 'analysis only'}</span></li>)}</ul></div>
    </section>
  );
  const mii = d.oocytes.filter((o) => o.maturity === 'MII').length;
  const pn2 = d.oocytes.filter((o) => o.fertilisationResult === '2PN').length;
  const by = (s: string) => d.embryos.filter((e) => e.status === s).length;
  const stats: [string, ReactNode][] = c.type === 'FET'
    ? [['Stored devices', d.items.filter((i) => i.status === 'Stored' && i.materialType === 'Embryo').length], ['Thawed embryos', d.thawed.length]]
    : [['Eggs', d.oocytes.length], ['Mature (MII)', mii], ['Fertilised (2PN)', pn2], ['In culture', by('In Culture')], ['Transferred', by('Transferred')], ['Frozen', by('Frozen')]];
  return (
    <section className="card">
      <div className="card__head"><h2>Laboratory</h2>{c.type !== 'FET' && d.oocytes.length > 0 && <Link className="btn btn--sm btn--primary" to={`/embryology/workbench/${c.id}`}><FlaskConical aria-hidden /> Open embryo workbench</Link>}</div>
      <div className="card__body stack">
        <dl className="statrow">{stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {d.witness.length > 0 && <p className="subtle" style={{ fontSize: 12.5, margin: 0 }}>Witnessed: {d.witness.map((w) => `${w.step} (${L.userName(w.witnessId)})`).join(' · ')}</p>}
      </div>
    </section>
  );
}

interface Ctx { pendingScan?: MonitoringVisit; scanToday: boolean; opu?: string; oocytes: number; inseminated: boolean; pendingFert: boolean; inCulture: number; meds: number; prepared: boolean; thawed: number; given: boolean }
/** Plain-language next step for the current stage — one obvious button, secondary options beside it. */
function nextStep(c: TreatmentCycle, key: StageKey | undefined, x: Ctx): Step {
  const complete = { label: 'Mark stage complete', act: 'stage' as Dlg, need: ['cycle.advance'] as Action[] };
  const wb = `/embryology/workbench/${c.id}`;
  switch (key) {
    case 'initiated':
    case 'protocol':
      return x.meds ? { title: 'Confirm the treatment plan', explain: 'Medication is prescribed. Mark the protocol stage complete so stimulation can start.', who: 'Fertility specialist', icon: ClipboardCheck, primary: complete, secondary: [{ label: 'Prescribe more in EMR', act: rxPath(c), need: ['medication.prescribe'] }], tab: 'meds' }
        : { title: c.type === 'IUI' ? 'Prescribe ovulation induction' : 'Prescribe the stimulation plan', explain: 'Prescriptions are written in the EMR. The signed prescription comes back here as doses on the timeline for nurses to give.', who: 'Fertility specialist', icon: Pill, primary: { label: 'Prescribe in EMR', act: rxPath(c), need: ['medication.prescribe'] }, tab: 'meds' };
    case 'endometrial_prep':
      return x.meds ? { title: 'Lining preparation is under way', explain: 'Give the prescribed doses (Medication tab). When the plan is running, mark this stage complete.', who: 'Fertility specialist', icon: Pill, primary: complete, tab: 'meds' }
        : { title: 'Prescribe lining preparation', explain: 'Prescribe oestrogen (and later progesterone) for the frozen transfer.', who: 'Fertility specialist', icon: Pill, primary: { label: 'Prescribe in EMR', act: rxPath(c), need: ['medication.prescribe'] }, tab: 'meds' };
    case 'stimulation':
      return { title: x.given ? 'Stimulation has started' : 'Give the first doses', explain: x.given ? 'Doses are being recorded. Mark stimulation started, then monitor with scans.' : 'Tap a due dose on the timeline to record it as given.', who: x.given ? 'Fertility specialist' : 'Nurse', icon: Syringe, primary: x.given ? complete : undefined, secondary: [{ label: 'Add a scan', act: 'scan', need: ['monitoring.record'] }], tab: 'meds' };
    case 'monitoring':
      if (x.pendingScan) return { title: `Review the day ${x.pendingScan.cycleDay} scan`, explain: 'Look at the follicle chart and write the decision: continue, change dose, or trigger.', who: 'Fertility specialist', icon: ScanLine, primary: { label: 'Review scan', act: 'review', need: ['monitoring.review'] }, tab: 'monitoring' };
      if (c.type === 'FET') return { title: x.scanToday ? 'Lining measured today' : 'Measure the lining', explain: 'When the lining is ready, mark monitoring complete and plan the thaw.', who: 'Nurse / specialist', icon: ScanLine, primary: x.scanToday ? complete : { label: 'Add today’s scan', act: 'scan', need: ['monitoring.record'] }, secondary: x.scanToday ? [] : [complete], tab: 'monitoring' };
      return { title: x.scanToday ? 'Scan reviewed — decide the next step' : 'Record today’s scan', explain: x.scanToday ? 'If the specialist decided to trigger, record it — the pick-up is booked automatically.' : 'Type the follicle sizes for each ovary and the lining. The chart updates straight away.', who: x.scanToday ? 'Fertility specialist' : 'Nurse / sonographer', icon: ScanLine, primary: x.scanToday ? { label: 'Record trigger', act: 'trigger', need: ['cycle.advance', 'medication.administer'] } : { label: 'Add today’s scan', act: 'scan', need: ['monitoring.record'] }, secondary: x.scanToday ? [] : [{ label: 'Record trigger', act: 'trigger', need: ['cycle.advance', 'medication.administer'] }], tab: 'monitoring' };
    case 'trigger':
      return { title: 'Record the trigger', explain: `Record the trigger drug and time as given. The ${c.type === 'IUI' ? 'IUI' : 'egg pick-up'} is booked about ${c.type === 'IUI' ? getConfig().lab.triggerToIuiHours : getConfig().lab.triggerToOpuHours} hours later.`, who: 'Specialist / nurse', icon: Syringe, primary: { label: 'Record trigger', act: 'trigger', need: ['cycle.advance', 'medication.administer'] }, tab: 'monitoring' };
    case 'opu':
      if (x.opu !== 'Completed') return { title: 'Document the egg pick-up', explain: 'Complete the OPU record (consent, anaesthesia, number of eggs). Then the lab grades the eggs.', who: 'Fertility specialist', icon: Syringe, primary: { label: 'Open OPU record', act: 'opu', need: ['procedure.document'] }, tab: 'procedures' };
      return { title: 'Grade the eggs', explain: 'Count the eggs in the dish, mark each one’s maturity and quality. A colleague witnesses the dish labels.', who: 'Embryologist', icon: Microscope, primary: { label: 'Grade eggs', act: `/embryology/opu/${c.id}`, need: ['lab.oocyte'] }, tab: 'lab' };
    case 'fertilisation':
      if (!x.oocytes) return { title: 'Grade the eggs', explain: 'Eggs from the pick-up are not registered yet.', who: 'Embryologist', icon: Microscope, primary: { label: 'Grade eggs', act: `/embryology/opu/${c.id}`, need: ['lab.oocyte'] }, tab: 'lab' };
      return { title: x.inseminated ? 'Record the fertilisation check' : 'Record insemination / ICSI', explain: x.inseminated ? 'Next morning, record what you see for each egg. Only normally fertilised (2PN) eggs become embryos.' : 'Choose the eggs inseminated (all mature eggs are pre-selected) with a witness for the sperm–egg match.', who: 'Embryologist', icon: Microscope, primary: { label: 'Open embryo workbench', act: wb, need: ['lab.fertilisation'] }, tab: 'lab' };
    case 'development':
    case 'selection':
      return { title: key === 'development' ? 'Record today’s embryo development' : 'Decide each embryo’s plan', explain: key === 'development' ? `${x.inCulture} embryo(s) in culture. Enter today’s stage and grade for all of them in one row.` : 'Mark each embryo for transfer, freezing or continued culture — agreed by clinician and embryologist.', who: 'Embryologist', icon: Microscope, primary: { label: 'Open embryo workbench', act: wb, need: ['lab.embryo'] }, secondary: key === 'selection' && !c.freezeAll ? [{ label: 'Record transfer', act: 'transfer', need: ['procedure.document'] }] : [], tab: 'lab' };
    case 'thaw':
      return { title: x.thawed ? 'Embryo thawed' : 'Thaw the embryo', explain: x.thawed ? 'Record the survival assessment on the workbench, then transfer.' : 'Pick the stored device, scan its label and thaw with a witness.', who: 'Embryologist', icon: Snowflake, primary: x.thawed ? { label: 'Record transfer', act: 'transfer', need: ['procedure.document'] } : { label: 'Thaw', act: 'thaw', need: ['cryo.move'] }, tab: 'lab' };
    case 'transfer':
      if (c.freezeAll || (c.type !== 'FET' && !x.inCulture)) return { title: 'Freeze the embryos', explain: 'This cycle has no fresh transfer. Freeze the planned embryos on the workbench — the stage completes when none are left in culture.', who: 'Embryologist', icon: Snowflake, primary: { label: 'Open embryo workbench', act: wb, need: ['lab.embryo'] }, tab: 'lab' };
      return { title: c.type === 'FET' && !x.thawed ? 'Thaw before transfer' : 'Record the embryo transfer', explain: 'Choose the embryo(s) loaded; the identity check is witnessed and the procedure is documented in one step.', who: 'Fertility specialist', icon: Syringe, primary: c.type === 'FET' && !x.thawed ? { label: 'Thaw', act: 'thaw', need: ['cryo.move'] } : { label: 'Record transfer', act: 'transfer', need: ['procedure.document'] }, secondary: c.type !== 'FET' ? [{ label: 'Convert to freeze-all', act: 'freezeall', need: ['cycle.advance'] }] : [], tab: 'lab' };
    case 'iui':
      return x.prepared ? { title: 'Perform the insemination', explain: 'The prepared sample is ready. Check name and sample ID with a witness, then record the IUI.', who: 'Fertility specialist', icon: Syringe, primary: { label: 'Record IUI', act: 'iui', need: ['procedure.document'] }, tab: 'lab' }
        : { title: 'Prepare the sperm sample', explain: 'Andrology receives the sample (label witnessed), analyses and prepares it — one form.', who: 'Andrologist', icon: TestTubes, primary: { label: 'Prepare sample', act: 'iuiprep', need: ['andrology.record'] }, tab: 'lab' };
    case 'followup': {
      const beta = c.outcome?.betaHcgResult === 'Positive' || c.outcome?.betaHcgResult === 'Negative';
      return { title: beta ? 'Record the next milestone' : 'Record the pregnancy test', explain: beta ? 'Record the scan, ongoing pregnancy and birth as they happen — or close the cycle.' : `Beta-hCG is usually checked ${getConfig().lab.betaHcgAfterDays} days after transfer / insemination.`, who: 'Fertility specialist', icon: TestTubes, primary: { label: beta ? 'Record milestone' : 'Record result', act: 'outcome', need: ['cycle.advance'] }, secondary: beta ? [{ label: 'Close cycle', act: 'close', need: ['cycle.advance'] }] : [], tab: 'outcome' };
    }
    default:
      return { title: 'Continue the cycle', explain: 'Complete the current stage when its documentation is in place.', who: 'Fertility specialist', icon: ClipboardCheck, primary: complete };
  }
}

