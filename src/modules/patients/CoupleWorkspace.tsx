import { calcInvoice } from '../../services/billing/calc';
/* ==========================================================================
   Couple 360° workspace — the centre of the IVF journey.
   Header (who) · Journey tracker (where they are) · Stage panel (what is
   needed and what comes next) · tabs for the full history.
   ========================================================================== */
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, Ban, CalendarPlus, Check, CircleDashed, FilePlus2, FileText, Flag, Pause, Pin, PinOff, Play, Plus, ShieldCheck, Upload, X } from 'lucide-react';
import { useLive } from '../../hooks/useLive';
import { db } from '../../data/db';
import { useSession } from '../../store/session';
import { loadCoupleData, computeJourney, nextAction, type JourneyStage, type JState } from '../../services/journey';
import { StatusBadge, TypeTag } from '../../components/ui/Badge';
import { CoupleAvatar, EmbryoGlyph, SpectrumRing } from '../../components/ui/Graphics';
import { EmptyState, Skeleton } from '../../components/ui/Misc';
import { AppIcon } from '../../config/moduleIcons';
import { ConsentPanel } from '../consents/ConsentPanel';
import { CompleteStageDialog, PrepareConsentDialog, StartCycleDialog, UploadDocumentDialog } from './WorkspaceActions';
import { fmtDate, fmtDateTime, fmtINR, ageOn } from '../../utils/format';
import { USERS } from '../../data/reference';
import { TEMPLATE_BY_ID } from '../../data/consentTemplates';
import { prepareConsent, type RequiredConsent } from '../../services/consents';
import { useToast } from '../../store/toast';
import { loadPrefs, pushRecent, savePrefs } from '../../services/repository';
import { useEffect } from 'react';
import type { Patient, StageKey } from '../../types/entities';
import { EmrLaunch } from '../../components/ui/EmrLaunch';
import { PrintLink } from '../../components/ui/PrintLink';
import { emrSummary, type EmrSummary } from '../../services/integrations/emr';
import { IntegrationError } from '../../services/integrations/simulation';

const STATE_ICON: Record<JState, typeof Check> = { Completed: Check, 'In Progress': Play, Pending: Flag, 'Not Started': CircleDashed, 'On Hold': Pause, Cancelled: Ban, Failed: X, 'Not applicable': CircleDashed };
const TABS = [
  ['overview', 'Journey'],
  ['partners', 'Partners'],
  ['clinical', 'Clinical'],
  ['cycles', 'Cycles'],
  ['lab', 'Laboratory'],
  ['consents', 'Consents'],
  ['billing', 'Billing'],
  ['documents', 'Documents'],
  ['timeline', 'Audit timeline'],
] as const;
const userName = (id?: string | null) => USERS.find((u) => u.id === id)?.name ?? '—';

export function CoupleWorkspace() {
  const { coupleId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { can, access } = useSession();
  const toast = useToast();
  const tab = (params.get('tab') ?? 'overview') as (typeof TABS)[number][0];
  const consentParam = params.get('consent');
  const data = useLive(() => loadCoupleData(coupleId), [coupleId]);
  const extra = useLive(async () => {
    const [invoices, payments, docs, samples] = await Promise.all([db.invoices.where('coupleId').equals(coupleId).toArray(), db.payments.where('coupleId').equals(coupleId).toArray(), db.documents.where('coupleId').equals(coupleId).toArray(), db.semenSamples.where('coupleId').equals(coupleId).toArray()]);
    return { invoices, payments, docs, samples };
  }, [coupleId]);
  const [cycleSel, setCycleSel] = useState<string | null>(null);
  const [selStage, setSelStage] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | 'cycle' | 'consent' | 'upload' | { stage: StageKey }>(null);
  const [pins, setPins] = useState(() => loadPrefs().pinnedCouples ?? []);
  const setTab = (t: string, extraParams: Record<string, string> = {}) => setParams({ tab: t, ...extraParams });

  useEffect(() => {
    if (data) pushRecent({ type: 'couple', id: data.couple.id, label: `${data.female.firstName} & ${data.male.firstName} ${data.female.lastName}` });
  }, [data?.couple.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const cycle = data ? (data.cycles.find((c) => c.id === cycleSel) ?? data.cycles.find((c) => c.status === 'Active' || c.status === 'On Hold' || c.status === 'Planned') ?? data.cycles[0]) : undefined;
  const journey = useMemo(() => (data ? computeJourney(data, cycle) : []), [data, cycle]);
  if (data === undefined) return <div className="stack" style={{ marginTop: 16 }}><Skeleton h={120} /><Skeleton h={220} /></div>;
  if (data === null) return <EmptyState title={`Couple ${coupleId} not found`} action={<Link to="/patients" className="btn btn--primary">Back to couples</Link>}>The couple may have been removed by a demo reset.</EmptyState>;
  const { couple, female, male } = data;
  const nxt = nextAction(journey);
  const stage = journey.find((s) => s.def.key === selStage) ?? nxt ?? journey[0];
  const done = journey.filter((s) => s.state === 'Completed').length;
  const pinned = pins.includes(couple.id);
  const togglePin = () => {
    const next = pinned ? pins.filter((p) => p !== couple.id) : [couple.id, ...pins].slice(0, 8);
    setPins(next);
    savePrefs({ pinnedCouples: next });
  };

  return (
    <div className="ws">
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/dashboard">Home</Link><span aria-hidden>›</span><Link to="/patients">Couples &amp; patients</Link><span aria-hidden>›</span><span aria-current="page">{couple.id}</span></nav>

      <header className="ws-head" data-tour="ws-head">
        <CoupleAvatar id={couple.id} female={female.firstName} male={male.firstName} size={52} />
        <div className="ws-head__who">
          <div className="ws-head__title">
            <h1>{female.firstName} &amp; {male.firstName} {female.lastName}</h1>
            <StatusBadge status={couple.status} />
            <span className="demo-tag">Demo data</span>
          </div>
          <div className="ws-head__ids">
            <span className="mono">{couple.id}</span>
            <span><span className="sex-dot sex-dot--f" aria-hidden />{female.firstName}, {ageOn(female.dob)} y · <span className="mono">{female.uhid}</span> <HmisTag src={female.hmisSource} /></span>
            <span><span className="sex-dot sex-dot--m" aria-hidden />{male.firstName}, {ageOn(male.dob)} y · <span className="mono">{male.uhid}</span> <HmisTag src={male.hmisSource} /></span>
          </div>
          <div className="ws-head__meta">{userName(couple.consultantId)} · {female.phone} · registered {fmtDate(couple.registeredOn)} · {couple.infertilityType} infertility, {couple.infertilityYears} y</div>
        </div>
        <div className="ws-head__actions">
          <button type="button" className={`icon-btn ${pinned ? 'is-on' : ''}`} onClick={togglePin} aria-pressed={pinned} title={pinned ? 'Unpin couple' : 'Pin couple for quick access'}>{pinned ? <PinOff /> : <Pin />}</button>
          {can('appointment.manage') && <button type="button" className="btn btn--sm" onClick={() => navigate(`/appointments/book?couple=${couple.id}`)}><CalendarPlus aria-hidden /> Appointment</button>}
          {can('consent.record') && <button type="button" className="btn btn--sm" onClick={() => setDialog('consent')}><FilePlus2 aria-hidden /> Consent</button>}
          <PrintLink kind="couple" id={couple.id} className="btn btn--sm btn--ghost">Summary</PrintLink>
          {can('cycle.create') && <button type="button" className="btn btn--sm btn--primary" onClick={() => setDialog('cycle')} data-tour="btn-new-cycle"><Plus aria-hidden /> Start cycle</button>}
        </div>
      </header>

      <div className="tabs ws-tabs" role="tablist">
        {TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-tour={`ws-tab-${k}`}>{l}{k === 'consents' && data.consents.some((c) => c.state !== 'Valid' && c.stageReached) ? <span className="tab-dot" aria-label="needs attention" /> : null}</button>)}
      </div>

      {tab === 'overview' && (
        <>
          {data.cycles.length > 1 && (
            <div className="ws-cycles" role="group" aria-label="Choose cycle">
              {data.cycles.map((c) => <button key={c.id} type="button" className={`chip ${c.id === cycle?.id ? 'is-on' : ''}`} onClick={() => (setCycleSel(c.id), setSelStage(null))}><TypeTag type={c.type} /> {c.id} · {c.status}</button>)}
            </div>
          )}
          <section className="journey card" data-tour="journey">
            <div className="journey__head">
              <SpectrumRing value={done} max={journey.length} size={54} label={`${done} of ${journey.length} journey stages complete`} />
              <div>
                <h2>Treatment journey{cycle ? <> · <span className="mono">{cycle.id}</span> <TypeTag type={cycle.type} /></> : ''}</h2>
                <p className="subtle">Stages come from the configurable stage master and only those that apply to this {cycle?.type ?? 'couple'} pathway are shown.</p>
              </div>
              {nxt && <button type="button" className="journey__next" onClick={() => setSelStage(nxt.def.key)}><span>Next</span><strong>{nxt.def.label}</strong><ArrowRight aria-hidden /></button>}
            </div>
            <ol className="journey__track" aria-label="Journey stages">
              {journey.map((s, i) => {
                const I = STATE_ICON[s.state];
                return (
                  <li key={s.def.key} className={`jstep is-${s.state.toLowerCase().replace(/\s+/g, '-')} ${stage.def.key === s.def.key ? 'is-sel' : ''}`}>
                    <button type="button" onClick={() => setSelStage(s.def.key)} aria-current={stage.def.key === s.def.key} title={`${s.def.label} — ${s.state}`} data-tour={`jstep-${s.def.key}`}>
                      <span className="jstep__dot"><I aria-hidden /></span>
                      <span className="jstep__n">{i + 1}</span>
                      <span className="jstep__label">{s.def.label}</span>
                      <span className="jstep__state">{s.state}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
            <div className="journey__legend" aria-hidden>{(['Completed', 'In Progress', 'Pending', 'Not Started', 'On Hold', 'Cancelled', 'Failed'] as JState[]).map((s) => <span key={s} className={`is-${s.toLowerCase().replace(/\s+/g, '-')}`}><i />{s}</span>)}</div>
          </section>
          <StagePanel s={stage} cycleId={cycle?.id ?? null} coupleId={couple.id} onConsent={(id) => setTab('consents', { consent: id })} onComplete={(k) => setDialog({ stage: k })} canAdvance={can('cycle.advance') && cycle?.status === 'Active'} />
        </>
      )}

      {tab === 'partners' && (
        <div className="grid grid--2">
          {[female, male].map((p) => (
            <section key={p.id} className="card">
              <div className="card__head"><h2>{p.sex === 'F' ? 'Female' : 'Male'} partner</h2><HmisTag src={p.hmisSource} /></div>
              <dl className="kv-grid">
                {[['Name', `${p.firstName} ${p.lastName}`], ['UHID (HMIS)', p.uhid], ['Patient ID (IVF)', p.id], ['Date of birth', `${fmtDate(p.dob)} (${ageOn(p.dob)} y)`], ['Mobile', p.phone || 'Missing'], ['Email', p.email || '—'], ['Blood group', p.bloodGroup], ['Address', `${p.address}, ${p.city}`], ['Medical history', p.medicalHistory], ['Surgical history', p.surgicalHistory], ['Allergies', p.allergyHistory], p.sex === 'F' ? ['Menstrual / obstetric', `${p.menstrualHistory} · ${p.obstetricHistory}`] : ['Reproductive history', p.reproductiveHistory ?? '—']].map(([k, v]) => <div key={k}><dt>{k}</dt><dd className={k.includes('ID') ? 'mono' : ''}>{v}</dd></div>)}
              </dl>
            </section>
          ))}
          <section className="card" style={{ gridColumn: '1 / -1' }}>
            <div className="card__head"><h2>Relationship within the IVF application</h2></div>
            <dl className="kv-grid">{[['Couple ID', couple.id], ['Status', couple.status], ['Working diagnosis', couple.workingDiagnosis], ['Current plan', couple.currentPlan], ['Marriage date', couple.marriageDate ? fmtDate(couple.marriageDate) : 'Not recorded'], ['Referral', couple.referralSource]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          </section>
        </div>
      )}

      {tab === 'clinical' && (
        <div className="stack">
          <EmrSummaryCard coupleId={couple.id} female={female} male={male} cycleId={cycle?.status === 'Active' ? cycle.id : undefined} />
          <div className="grid grid--2">
            <section className="card"><div className="card__head"><h2>Assessments <span className="subtle" style={{ fontWeight: 400, fontSize: 12 }}>· from EMR, read-only</span></h2>{access('clinical') && <Link to={`/clinical?q=${couple.id}`} className="btn btn--ghost btn--sm">All clinical records <ArrowRight aria-hidden /></Link>}</div>
              {data.assessments.length ? <ul className="rows">{data.assessments.map((a) => <li key={a.id}><span><strong>{a.kind === 'female' ? female.firstName : male.firstName} · {a.kind} assessment</strong><span className="subtle">{fmtDate(a.date)} · {userName(a.authorId)} · {a.diagnosis || '—'}</span></span><StatusBadge status={a.state} size="sm" /></li>)}</ul> : <EmptyState title="No assessment yet">The specialist records each partner’s assessment in the EMR after the first consultation.</EmptyState>}
            </section>
            <section className="card"><div className="card__head"><h2>Investigations <span className="subtle" style={{ fontWeight: 400, fontSize: 12 }}>· EMR / LIS, read-only</span></h2></div>
              {data.investigations.length ? <table className="table mini-table"><thead><tr><th>Test</th><th>Partner</th><th>Result</th><th>Date</th><th>Status</th></tr></thead><tbody>{data.investigations.sort((a, b) => b.date.localeCompare(a.date)).map((i) => <tr key={i.id}><td>{i.test}</td><td>{i.patientId === female.id ? 'F' : 'M'}</td><td>{i.status === 'Ordered' ? 'Awaiting result' : `${i.value} ${i.unit}`}</td><td>{fmtDate(i.date)}</td><td><StatusBadge status={i.status} size="sm" /></td></tr>)}</tbody></table> : <EmptyState title="No investigations">Investigations are ordered in the EMR; results arrive through the laboratory interface.</EmptyState>}
            </section>
            <section className="card" style={{ gridColumn: '1 / -1' }}><div className="card__head"><h2>Consultations &amp; follow-ups</h2></div>
              <ul className="rows">{data.appointments.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12).map((a) => <li key={a.id}><span><strong>{a.type}</strong><span className="subtle">{fmtDate(a.date)} {a.time} · {userName(a.doctorId)} · <span className="mono">{a.id}</span></span></span><StatusBadge status={a.status} size="sm" /></li>)}</ul>
            </section>
          </div>
        </div>
      )}

      {tab === 'cycles' && (
        data.cycles.length ? <div className="stack">{data.cycles.map((c) => {
          const meds = 0;
          return (
            <section key={c.id} className="card cyc-card">
              <div className="card__head"><div className="cyc-card__t"><TypeTag type={c.type} /><strong className="mono">{c.id}</strong><StatusBadge status={c.status} size="sm" /></div><Link to={`/cycles?cycle=${c.id}`} className="btn btn--ghost btn--sm">Open cycle <ArrowRight aria-hidden /></Link></div>
              <div className="card__body"><p className="subtle">{c.protocol} · started {fmtDate(c.startDate)}{c.outcome?.betaHcgResult ? ` · beta-hCG ${c.outcome.betaHcgResult}` : ''}{c.cancelReason ? ` · ${c.cancelReason}` : ''}{meds ? '' : ''}</p>
                <div className="mini-rail">{c.stages.map((s) => <span key={s.key} className={`is-${s.status.toLowerCase().replace(/\s+/g, '-')}`} title={`${s.label}: ${s.status}`} />)}</div>
                <div className="rows-inline">{data.procedures.filter((p) => p.cycleId === c.id).map((p) => <span key={p.id} className="chip">{p.type} · {fmtDate(p.date)} · {p.status}</span>)}{data.monitoring.filter((m) => m.cycleId === c.id).length ? <span className="chip">{data.monitoring.filter((m) => m.cycleId === c.id).length} monitoring scans</span> : null}</div>
              </div>
            </section>
          );
        })}</div> : <EmptyState title="No treatment cycle yet" action={can('cycle.create') ? <button type="button" className="btn btn--primary" onClick={() => setDialog('cycle')}><Plus aria-hidden /> Start a cycle</button> : undefined}>A cycle is started once the assessment, plan and consents are complete.</EmptyState>
      )}

      {tab === 'lab' && (
        <div className="grid grid--2">
          <section className="card"><div className="card__head"><h2>Embryos</h2></div>
            {data.embryos.length ? <ul className="rows">{data.embryos.map((e) => { const l = e.observations[e.observations.length - 1]; return <li key={e.id}><EmbryoGlyph day={l?.day ?? 0} stage={l?.stage} size={30} /><span><strong className="mono">{e.id}</strong><span className="subtle">{l ? `Day ${l.day} · ${l.stage}${l.grade ? ` · ${l.grade}` : ''}` : 'No observation'} · from {e.oocyteId}</span></span><StatusBadge status={e.status} size="sm" /></li>; })}</ul> : <EmptyState title="No embryos">Embryos appear here after a successful fertilisation check.</EmptyState>}
          </section>
          <section className="card"><div className="card__head"><h2>Semen samples &amp; cryostorage</h2></div>
            <ul className="rows">{extra?.samples.map((s) => <li key={s.id}><span><strong className="mono">{s.id}</strong><span className="subtle">{s.purpose} · {fmtDateTime(s.collectedAt)}</span></span><StatusBadge status={s.status} size="sm" /></li>)}
              {data.cryo.map((c) => <li key={c.id}><span><strong className="mono">{c.id}</strong><span className="subtle">{c.materialType} ×{c.materialIds.length} · {c.location.tankId}/C{c.location.canister}/G{c.location.goblet}/P{c.location.position} · valid till {fmtDate(c.storageValidTill)}</span></span><StatusBadge status={c.status} size="sm" /></li>)}
              {!extra?.samples.length && !data.cryo.length && <li className="subtle">No samples or stored material.</li>}</ul>
          </section>
        </div>
      )}

      {tab === 'consents' && (
        consentParam ? (
          <div className="stack">
            <button type="button" className="btn btn--ghost btn--sm" style={{ justifySelf: 'start' }} onClick={() => setTab('consents')}>← All consents</button>
            <ConsentPanel consentId={consentParam} onOpen={(id) => setTab('consents', { consent: id })} />
          </div>
        ) : (
          <ConsentList req={data.consents} onOpen={(id) => setTab('consents', { consent: id })} onGenerate={async (r) => {
            try {
              const id = await prepareConsent({ coupleId: couple.id, templateId: r.template.id, cycleId: r.cycleId, procedureId: r.procedureId, stage: r.stage });
              toast.success('Consent generated', `${id} populated from the record`);
              setTab('consents', { consent: id });
            } catch (e) {
              toast.error('Not generated', e instanceof Error ? e.message : String(e));
            }
          }} canGenerate={can('consent.record')} coupleId={couple.id} onNew={() => setDialog('consent')} />
        )
      )}

      {tab === 'billing' && (
        extra?.invoices.length ? (
          <section className="card"><div className="card__head"><h2>Invoices</h2><PrintLink kind="statement" id={couple.id}>Outstanding statement</PrintLink></div><table className="table"><thead><tr><th>Invoice</th><th>Cycle</th><th>Date</th><th className="num">Net</th><th className="num">Paid</th><th className="num">Balance</th><th>Status</th></tr></thead><tbody>
            {extra.invoices.map((i) => { const net = calcInvoice(i).grand; const paid = extra.payments.filter((p) => p.invoiceId === i.id).reduce((a, p) => a + p.amount, 0); return <tr key={i.id} onClick={() => access('billing') && navigate(`/billing?invoice=${i.id}`)} style={{ cursor: access('billing') ? 'pointer' : undefined }}><td className="mono" data-label="Invoice">{i.id}</td><td className="mono" data-label="Cycle">{i.cycleId ?? '—'}</td><td data-label="Date">{fmtDate(i.date)}</td><td className="num" data-label="Net">{fmtINR(net)}</td><td className="num" data-label="Paid">{fmtINR(paid)}</td><td className="num" data-label="Balance">{fmtINR(net - paid)}</td><td data-label="Status"><StatusBadge status={i.status} size="sm" /></td></tr>; })}
          </tbody></table></section>
        ) : <EmptyState title="No invoices yet">Invoices are raised when a package is assigned to a cycle.</EmptyState>
      )}

      {tab === 'documents' && (
        <section className="card">
          <div className="card__head"><h2>Documents</h2><button type="button" className="btn btn--sm" onClick={() => setDialog('upload')}><Upload aria-hidden /> Upload</button></div>
          {extra?.docs.length ? <ul className="rows">{extra.docs.sort((a, b) => b.uploadedOn.localeCompare(a.uploadedOn)).map((d) => <li key={d.id}><span className="doc-ico"><FileText aria-hidden /></span><span><strong>{d.title}</strong><span className="subtle">{d.category} · {d.fileName} · {d.sizeKb} KB · {fmtDate(d.uploadedOn)} · {userName(d.uploadedById)}{d.cycleId ? ` · ${d.cycleId}` : ''}</span></span><StatusBadge status={d.status === 'Available' ? 'Final' : d.status === 'Pending review' ? 'Pending Review' : d.status} size="sm" /></li>)}</ul> : <EmptyState title="No documents">Upload previous reports or prescriptions; signed consents appear here automatically.</EmptyState>}
        </section>
      )}

      {tab === 'timeline' && <AuditTimeline coupleId={couple.id} ids={[couple.id, female.uhid, male.uhid, ...data.cycles.map((c) => c.id), ...data.procedures.map((p) => p.id), ...data.consents.map((c) => c.consent?.id ?? ''), ...data.embryos.map((e) => e.id), ...data.cryo.map((c) => c.id), ...(extra?.invoices.map((i) => i.id) ?? [])].filter(Boolean)} />}

      {dialog === 'cycle' && <StartCycleDialog couple={couple} onClose={() => setDialog(null)} onDone={(id) => (setDialog(null), setCycleSel(id), setTab('overview'))} />}
      {dialog === 'consent' && <PrepareConsentDialog couple={couple} cycles={data.cycles} onClose={() => setDialog(null)} onDone={(id) => (setDialog(null), setTab('consents', { consent: id }))} />}
      {dialog === 'upload' && <UploadDocumentDialog coupleId={couple.id} onClose={() => setDialog(null)} />}
      {dialog && typeof dialog === 'object' && cycle && <CompleteStageDialog cycle={cycle} stage={dialog.stage} onClose={() => setDialog(null)} />}
    </div>
  );
}

function HmisTag({ src }: { src?: string }) {
  return src === 'New registration' ? <span className="tag tag--info tag--sm">New UHID</span> : <span className="tag tag--success tag--sm"><ShieldCheck aria-hidden />HMIS</span>;
}

function StagePanel({ s, coupleId, onConsent, onComplete, canAdvance }: { s: JourneyStage; cycleId: string | null; coupleId: string; onConsent: (id: string) => void; onComplete: (k: StageKey) => void; canAdvance: boolean }) {
  const tasks = useLive(async () => (await import('../../services/tasks')).buildTasks().then((t) => t.filter((x) => x.coupleId === coupleId)), [coupleId]);
  return (
    <section className="stage-panel card" data-tour="stage-panel">
      <div className="stage-panel__head">
        <div>
          <span className="next-step__eyebrow">{s.def.department}</span>
          <h2>{s.def.label}</h2>
          <p>{s.def.purpose}</p>
        </div>
        <StatusBadge status={s.state === 'Not applicable' ? 'Not Started' : s.state} />
      </div>
      <div className="stage-panel__grid">
        <div>
          <h3 className="mini-title">Status</h3>
          <p>{s.summary || '—'}</p>
          {s.next && <p className="stage-next"><ArrowRight aria-hidden /> {s.next}</p>}
          <p className="subtle">Responsible: {s.responsible}</p>
          {s.cycleStage && canAdvance && s.state !== 'Completed' && <button type="button" className="btn btn--sm btn--primary" onClick={() => onComplete(s.cycleStage!)} data-tour="btn-complete-stage">Mark stage complete…</button>}
        </div>
        <div>
          <h3 className="mini-title">Required documentation</h3>
          {s.docs.length ? <ul className="checklist">{s.docs.map((d) => <li key={d.label} className={d.done ? 'is-done' : ''}>{d.done ? <Check aria-hidden /> : <CircleDashed aria-hidden />}{d.label}</li>)}</ul> : <p className="subtle">No specific documents for this stage.</p>}
          <h3 className="mini-title">Records</h3>
          {s.records.length ? <ul className="links">{s.records.map((r) => <li key={r.label}><Link to={r.to}>{r.label}</Link>{r.status && <StatusBadge status={r.status} size="sm" />}</li>)}</ul> : <p className="subtle">No records yet.</p>}
        </div>
        <div>
          <h3 className="mini-title">Required consents</h3>
          {s.consents.length ? <ul className="links">{s.consents.map((c) => <li key={c.key}>{c.consent ? <button type="button" className="linklike" onClick={() => onConsent(c.consent!.id)}>{c.template.title}</button> : <span>{c.template.title}</span>}<ConsentState r={c} /></li>)}</ul> : <p className="subtle">None mapped to this stage.</p>}
          <h3 className="mini-title">Pending tasks</h3>
          {tasks?.length ? <ul className="links">{tasks.slice(0, 4).map((t) => <li key={t.id}><Link to={t.to}>{t.title}</Link><span className={`prio prio--${t.priority.toLowerCase()}`}>{t.priority}</span></li>)}</ul> : <p className="subtle">Nothing pending for this couple.</p>}
        </div>
      </div>
    </section>
  );
}

export function ConsentState({ r }: { r: RequiredConsent }) {
  const map: Record<string, string> = { Valid: 'Verified', 'Awaiting verification': 'Signed', 'Awaiting signature': 'Pending Signature', 'In progress': 'Draft', 'Not generated': 'Not Started', Expired: 'Expired', Withdrawn: 'Withdrawn' };
  return <StatusBadge status={map[r.state]} size="sm" />;
}

function ConsentList({ req, onOpen, onGenerate, canGenerate, coupleId, onNew }: { req: RequiredConsent[]; onOpen: (id: string) => void; onGenerate: (r: RequiredConsent) => void; canGenerate: boolean; coupleId: string; onNew: () => void }) {
  const all = useLive(() => db.consents.where('coupleId').equals(coupleId).toArray(), [coupleId]);
  const pending = req.filter((r) => r.state !== 'Valid');
  const mappedIds = new Set(req.map((r) => r.consent?.id).filter(Boolean));
  const others = (all ?? []).filter((c) => !mappedIds.has(c.id));
  return (
    <div className="stack">
      <section className="card" data-tour="pending-consents">
        <div className="card__head"><div><h2>Pending consents</h2><p className="subtle" style={{ fontSize: 12 }}>Generated from the consent-mapping master for the stages this couple has reached. Nothing is signed automatically.</p></div>{canGenerate && <button type="button" className="btn btn--sm" onClick={onNew}><FilePlus2 aria-hidden /> Other template</button>}</div>
        {pending.length === 0 ? <div className="empty empty--celebrate"><span className="empty__art" aria-hidden><Check /></span><h3>All mapped consents are valid</h3></div> : (
          <ul className="consent-rows">
            {pending.map((r) => (
              <li key={r.key} className={`lvl-${r.level}`}>
                <AppIcon module="compliance" size="sm" />
                <div>
                  <strong>{r.template.title}</strong>
                  <span>{r.why}</span>
                  <span className="subtle">{r.level === 'hard' ? 'Required — hard stop if missing' : 'Recommended — warning if missing'}{!r.stageReached ? ' · stage not yet reached' : ''}{r.template.regulated ? ' · regulated' : ''}</span>
                </div>
                <ConsentState r={r} />
                {r.consent ? <button type="button" className="btn btn--sm" onClick={() => onOpen(r.consent!.id)}>Open</button> : canGenerate ? <button type="button" className="btn btn--sm btn--primary" onClick={() => onGenerate(r)} data-tour="btn-generate-consent">Generate</button> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="card">
        <div className="card__head"><h2>All consent documents</h2></div>
        <table className="table mini-table"><thead><tr><th>Consent</th><th>Template</th><th>Cycle</th><th>Version</th><th>Signed</th><th>Status</th></tr></thead><tbody>
          {[...(all ?? [])].sort((a, b) => b.id.localeCompare(a.id)).map((c) => <tr key={c.id} onClick={() => onOpen(c.id)} style={{ cursor: 'pointer' }}><td className="mono" data-label="Consent">{c.id}</td><td data-label="Template">{TEMPLATE_BY_ID[c.consentTypeId]?.title ?? c.consentTypeId}</td><td className="mono" data-label="Cycle">{c.cycleId ?? '—'}</td><td data-label="Version">v{c.version ?? 1}</td><td data-label="Signed">{c.signedOn ? fmtDate(c.signedOn) : '—'}</td><td data-label="Status"><StatusBadge status={c.status} size="sm" /></td></tr>)}
        </tbody></table>
        {others.length > 0 && <p className="subtle" style={{ padding: '8px 16px' }}>{others.length} document(s) outside the current mapping (older versions or optional templates).</p>}
      </section>
    </div>
  );
}

function AuditTimeline({ ids }: { coupleId: string; ids: string[] }) {
  const events = useLive(() => db.audit.where('entityId').anyOf(ids).toArray(), [ids.join(',')]);
  if (!events) return <Skeleton h={200} />;
  if (!events.length) return <EmptyState title="No changes recorded yet">Every change to this couple’s records (who, when, previous and new status, reason) will appear here. Seeded demo records start without history.</EmptyState>;
  return (
    <section className="card">
      <ol className="audit-tl">
        {events.sort((a, b) => b.at.localeCompare(a.at)).map((e) => (
          <li key={e.id}>
            <span className="audit-tl__dot" aria-hidden />
            <div>
              <strong>{e.entity} · {e.action}</strong> <span className="mono subtle">{e.entityId}</span>
              <p>{e.summary}</p>
              <span className="subtle">{fmtDateTime(e.at)} · {userName(e.userId)}{e.prevStatus || e.newStatus ? ` · ${e.prevStatus ?? '—'} → ${e.newStatus ?? '—'}` : ''}{e.reason ? ` · reason: ${e.reason}` : ''}</span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ---------- Read-only EMR summary with contextual launches ---------- */
function EmrSummaryCard({ coupleId, female, male, cycleId }: { coupleId: string; female: Patient; male: Patient; cycleId?: string }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ s: 'loading' } | { s: 'error'; msg: string } | { s: 'ok'; d: EmrSummary }>({ s: 'loading' });
  const tick = useLive(async () => (await db.assessments.where('coupleId').equals(coupleId).count()) + (await db.investigations.where('coupleId').equals(coupleId).count()) + (await db.medications.where('coupleId').equals(coupleId).count()), [coupleId]);
  useEffect(() => {
    let live = true;
    setState({ s: 'loading' });
    emrSummary(coupleId).then((d) => live && setState({ s: 'ok', d }), (e) => live && setState({ s: 'error', msg: e instanceof IntegrationError ? `${e.message} ${e.recovery}` : String(e) }));
    return () => { live = false; };
  }, [coupleId, attempt, tick]);
  return (
    <section className="card emr-card" data-tour="emr-summary">
      <div className="card__head">
        <div><h2>Clinical summary from Sofscript EMR</h2><p className="subtle" style={{ fontSize: 12 }}>Consultations, diagnoses, prescriptions and orders live in the EMR (simulated here). The IVF application shows them read-only.</p></div>
        <EmrLaunch screen="record" patientId={female.id} cycleId={cycleId} className="btn btn--sm btn--ghost" tour="emr-open-record">Open clinical record</EmrLaunch>
      </div>
      {state.s === 'loading' && <div className="card__body"><Skeleton h={72} /></div>}
      {state.s === 'error' && <div className="card__body"><p className="callout callout--warning" role="alert">EMR summary unavailable — {state.msg} <button type="button" className="linkbtn" onClick={() => setAttempt((x) => x + 1)}>Retry</button></p></div>}
      {state.s === 'ok' && (
        <div className="emr-sum">
          {state.d.partners.map((p) => {
            const who = p.patientId === female.id ? female : male;
            return (
              <div key={p.patientId} className="emr-sum__p">
                <h3>{who.firstName} {who.lastName} <span className="mono subtle">{who.uhid}</span></h3>
                <dl className="kv-mini">
                  <dt>Diagnosis</dt><dd>{p.latestFinal?.diagnosis ?? (p.drafts ? `Draft in progress (${p.drafts})` : 'Not yet assessed')}</dd>
                  <dt>Last consultation</dt><dd>{p.lastConsultation ? `${fmtDate(p.lastConsultation.date)} · ${userName(p.lastConsultation.doctorId)}` : '—'}</dd>
                  <dt>Investigations</dt><dd>{p.investigations.resulted} resulted{p.investigations.ordered ? ` · ${p.investigations.ordered} awaiting result` : ''}</dd>
                </dl>
                <div className="emr-sum__acts">
                  <EmrLaunch screen="consultation" patientId={who.id} cycleId={cycleId} tour={who.sex === 'F' ? 'emr-open-consultation' : undefined}>Consultation in EMR</EmrLaunch>
                  <EmrLaunch screen="investigation" patientId={who.id} cycleId={cycleId} className="btn btn--sm btn--ghost">Order investigation</EmrLaunch>
                </div>
              </div>
            );
          })}
          <div className="emr-sum__p">
            <h3>Prescriptions</h3>
            {state.d.prescriptions.length ? <ul className="plain-list">{state.d.prescriptions.slice(0, 4).map((m) => <li key={m.id}><strong>{m.drug} {m.dose}</strong><span className="subtle">{m.frequency} · {fmtDate(m.startDate)}–{fmtDate(m.endDate)}{m.emrRef ? ` · ${m.emrRef}` : ''}</span></li>)}</ul> : <p className="subtle">None.</p>}
            {cycleId && <EmrLaunch screen="prescription" patientId={female.id} cycleId={cycleId}>New prescription in EMR</EmrLaunch>}
          </div>
        </div>
      )}
    </section>
  );
}
