/* ==========================================================================
   SIMULATED Sofscript EMR screens.
   These stand in for the existing EMR (the system of record for clinical
   documentation) so the IVF → EMR → IVF hand-off can be demonstrated. The
   chrome is deliberately different from the IVF application, and every
   screen says it is a simulation. Replace the launch with the EMR's
   approved deep link in production (see services/integrations/emr.ts).
   ========================================================================== */
import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CircleAlert, CircleCheck, Plus, Printer, RotateCw, Trash2 } from 'lucide-react';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useSession } from '../../store/session';
import { ROLE_BY_ID, USERS } from '../../data/reference';
import { EMR_SCREEN_LABEL, emrContext, emrHandshake, emrOrderInvestigation, emrSaveAssessment, emrSavePrescription, type EmrContext, type EmrScreen } from '../../services/integrations/emr';
import { IntegrationError } from '../../services/integrations/simulation';
import { FindingList } from '../patients/WorkspaceActions';
import { HardStop, type Finding } from '../../services/config';
import { ageOn, fmtDate, todayIST } from '../../utils/format';
import { GuideOverlay } from '../academy/engine/GuideOverlay';

const userName = (id?: string | null) => USERS.find((u) => u.id === id)?.name ?? '—';
const SCREENS: EmrScreen[] = ['consultation', 'prescription', 'investigation', 'record'];

type Load = { state: 'loading' } | { state: 'error'; message: string; recovery: string } | { state: 'ready'; ctx: EmrContext };

export function EmrPage() {
  const { screen = 'record' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user, role } = useSession();
  const patientId = params.get('patient') ?? '';
  const returnTo = params.get('return') || '/';
  const cycleId = params.get('cycle') ?? undefined;
  const encounterId = params.get('encounter') ?? undefined;
  const sc = (SCREENS.includes(screen as EmrScreen) ? screen : 'record') as EmrScreen;
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [saved, setSaved] = useState<string | null>(null);
  const patient = useLive(() => db.patients.get(patientId), [patientId]);

  useEffect(() => {
    let live = true;
    setLoad({ state: 'loading' });
    (async () => {
      try {
        const ctx = await emrContext(sc, patientId, { cycleId, encounterId, returnTo });
        await emrHandshake(ctx);
        if (live) setLoad({ state: 'ready', ctx });
      } catch (e) {
        if (live) setLoad({ state: 'error', message: e instanceof Error ? e.message : String(e), recovery: e instanceof IntegrationError ? e.recovery : 'Return to the IVF application and try again.' });
      }
    })();
    return () => { live = false; };
  }, [sc, patientId, cycleId, encounterId, returnTo, attempt]);

  const back = () => navigate(returnTo);
  const enc = encounterId ?? 'New encounter (created by the EMR on save)';

  return (
    <div className="emr" data-tour="emr-screen">
      <header className="emr__bar">
        <div className="emr__brand"><span className="emr__mark" aria-hidden>EMR</span><div><strong>Sofscript EMR</strong><span>Electronic Medical Record</span></div></div>
        <span className="emr__sim" role="note">Simulated screen — represents the existing Sofscript EMR. No real EMR is connected.</span>
        <button type="button" className="btn btn--sm emr__return" onClick={back} data-tour="emr-return"><ArrowLeft aria-hidden /> Return to IVF application</button>
      </header>

      {patient && (
        <section className="emr__patient" aria-label="Patient context">
          <div><strong>{patient.firstName} {patient.lastName}</strong><span>{patient.sex === 'F' ? 'Female' : 'Male'} · {ageOn(patient.dob)} y</span></div>
          <dl>
            <div><dt>UHID</dt><dd className="mono">{patient.uhid}</dd></div>
            <div><dt>IVF couple</dt><dd className="mono">{patient.coupleId}</dd></div>
            {cycleId && <div><dt>Treatment cycle</dt><dd className="mono">{cycleId}</dd></div>}
            <div><dt>Encounter</dt><dd className={encounterId ? 'mono' : undefined}>{enc}</dd></div>
            <div><dt>Signed in</dt><dd>{user?.name} · {ROLE_BY_ID[role].name}</dd></div>
          </dl>
        </section>
      )}

      <nav className="emr__tabs" aria-label="EMR screens">
        {SCREENS.map((s) => (
          <button key={s} type="button" aria-current={s === sc} className={s === sc ? 'is-on' : ''} onClick={() => { setSaved(null); navigate(`/emr/${s}?${params.toString()}`); }}>{EMR_SCREEN_LABEL[s]}</button>
        ))}
      </nav>

      <main className="emr__main">
        {load.state === 'loading' && <p className="emr__status">Connecting to the EMR…</p>}
        {load.state === 'error' && (
          <div className="emr__error" role="alert" data-tour="emr-error">
            <CircleAlert aria-hidden />
            <div><strong>The EMR could not be opened</strong><p>{load.message}</p><p className="subtle">{load.recovery}</p></div>
            <div className="emr__error-actions"><button type="button" className="btn btn--sm" onClick={() => setAttempt((x) => x + 1)}><RotateCw aria-hidden /> Retry</button><button type="button" className="btn btn--sm btn--primary" onClick={back}>Return to IVF application</button></div>
          </div>
        )}
        {load.state === 'ready' && saved && (
          <div className="emr__done" role="status" data-tour="emr-saved">
            <CircleCheck aria-hidden />
            <div><strong>Saved in the EMR</strong><p>{saved}</p><p className="subtle">The IVF application shows this record read-only. Edits are made here, in the EMR.</p></div>
            <button type="button" className="btn btn--primary" onClick={back} data-tour="emr-return-after-save"><ArrowLeft aria-hidden /> Return to IVF application</button>
          </div>
        )}
        {load.state === 'ready' && !saved && sc === 'consultation' && <ConsultationForm ctx={load.ctx} onSaved={setSaved} />}
        {load.state === 'ready' && !saved && sc === 'prescription' && <PrescriptionForm ctx={load.ctx} onSaved={setSaved} />}
        {load.state === 'ready' && !saved && sc === 'investigation' && <InvestigationForm ctx={load.ctx} onSaved={setSaved} />}
        {load.state === 'ready' && sc === 'record' && <ClinicalRecord ctx={load.ctx} />}
      </main>
      <GuideOverlay />
    </div>
  );
}

/* ---------------- shared save handling ---------------- */
function useSave(onSaved: (msg: string) => void) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [findings, setFindings] = useState<Finding[]>([]);
  const run = async (f: () => Promise<string>) => {
    setBusy(true); setErr(null); setFindings([]);
    try { onSaved(await f()); } catch (e) {
      if (e instanceof HardStop) setFindings(e.findings);
      else setErr(e instanceof IntegrationError ? `${e.message} ${e.recovery}` : e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  };
  const feedback = <>{findings.length > 0 && <FindingList findings={findings} />}{err && <p className="callout callout--danger" role="alert">{err}</p>}</>;
  return { busy, run, feedback };
}
function NotPermitted({ what }: { what: string }) {
  return <p className="callout callout--warning">Your role cannot {what} in the EMR. Ask the treating fertility specialist.</p>;
}

/* ---------------- consultation & clinical assessment ---------------- */
function ConsultationForm({ ctx, onSaved }: { ctx: EmrContext; onSaved: (m: string) => void }) {
  const { can } = useSession();
  const d = useLive(async () => ({ p: await db.patients.get(ctx.patientId), prior: (await db.assessments.where('patientId').equals(ctx.patientId).toArray()).sort((a, b) => b.date.localeCompare(a.date)) }), [ctx.patientId]);
  const female = d?.p?.sex === 'F';
  const fields = female ? ['Menstrual history', 'Obstetric history', 'Examination'] : ['Reproductive history', 'Examination'];
  const [f, setF] = useState<Record<string, string>>({});
  const [dx, setDx] = useState('');
  const [plan, setPlan] = useState('');
  const { busy, run, feedback } = useSave(onSaved);
  if (!d?.p) return null;
  if (!can('clinical.write')) return <NotPermitted what="write a consultation note" />;
  const save = (finalise: boolean) => run(async () => { const id = await emrSaveAssessment(ctx, { findings: f, diagnosis: dx, plan, finalise }); return `${female ? 'Female' : 'Male'} assessment ${id} saved as ${finalise ? 'Final' : 'Draft'}.`; });
  return (
    <div className="emr__grid">
      <section className="emr__card" data-tour="emr-consultation">
        <h2>{female ? 'Female' : 'Male'} fertility assessment</h2>
        {fields.map((k) => <label key={k} className="field"><span className="field__label">{k}</span><textarea className="textarea" rows={2} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>)}
        <label className="field"><span className="field__label">Working diagnosis</span><input className="input" value={dx} onChange={(e) => setDx(e.target.value)} /></label>
        <label className="field"><span className="field__label">Plan</span><textarea className="textarea" rows={2} value={plan} onChange={(e) => setPlan(e.target.value)} /></label>
        {feedback}
        <div className="emr__actions">
          <button type="button" className="btn" disabled={busy} onClick={() => save(false)}>Save draft</button>
          <button type="button" className="btn btn--primary" disabled={busy || !can('clinical.finalise')} title={!can('clinical.finalise') ? 'Only a specialist finalises' : undefined} onClick={() => save(true)} data-tour="emr-finalise">Finalise</button>
        </div>
      </section>
      <aside className="emr__card emr__side"><h3>Previous assessments</h3>
        {d.prior.length ? <ul className="emr__list">{d.prior.map((a) => <li key={a.id}><strong>{fmtDate(a.date)} · {a.state}</strong><span>{a.diagnosis || 'No diagnosis yet'} — {userName(a.authorId)}</span></li>)}</ul> : <p className="subtle">None recorded.</p>}
      </aside>
    </div>
  );
}

/* ---------------- prescription (synced to the IVF dose timeline) ---------------- */
const DRUGS = [
  { drug: 'Recombinant FSH', category: 'Gonadotropin', route: 'SC injection' },
  { drug: 'hMG', category: 'Gonadotropin', route: 'SC injection' },
  { drug: 'GnRH antagonist', category: 'Pituitary suppression', route: 'SC injection' },
  { drug: 'Letrozole', category: 'Ovulation induction', route: 'Oral' },
  { drug: 'Estradiol valerate', category: 'Endometrial preparation', route: 'Oral' },
  { drug: 'Micronised progesterone', category: 'Luteal support', route: 'Vaginal' },
];
type Freq = 'Once daily' | 'Twice daily' | 'Single dose';
interface Row { drug: string; category: string; route: string; dose: string; frequency: Freq; startDate: string; days: string }
const blank = (i = 0): Row => ({ ...DRUGS[i], dose: '', frequency: 'Once daily', startDate: todayIST(), days: '8' });

function PrescriptionForm({ ctx, onSaved }: { ctx: EmrContext; onSaved: (m: string) => void }) {
  const { can } = useSession();
  const [rows, setRows] = useState<Row[]>([blank()]);
  const { busy, run, feedback } = useSave(onSaved);
  if (!can('medication.prescribe')) return <NotPermitted what="write a prescription" />;
  if (!ctx.cycleId) return <p className="callout callout--warning">Open the prescription from a treatment cycle so the doses reach the cycle’s timeline.</p>;
  const set = (i: number, p: Partial<Row>) => setRows(rows.map((r, k) => (k === i ? { ...r, ...p } : r)));
  const missing = rows.findIndex((r) => !r.dose.trim());
  return (
    <section className="emr__card" data-tour="emr-prescription">
      <h2>Prescription · {ctx.cycleId}</h2>
      <p className="subtle">The dose is written by the prescriber — never calculated. On save the EMR sends each order to the IVF dose timeline for nurses.</p>
      {rows.map((r, i) => (
        <div key={i} className="emr__rx">
          <label className="field"><span className="field__label">Medicine</span>
            <select className="select" value={r.drug} onChange={(e) => { const d = DRUGS.find((x) => x.drug === e.target.value)!; set(i, { drug: d.drug, category: d.category, route: d.route }); }}>{DRUGS.map((d) => <option key={d.drug}>{d.drug}</option>)}</select></label>
          <label className="field"><span className="field__label">Dose</span><input className="input" value={r.dose} onChange={(e) => set(i, { dose: e.target.value })} placeholder="e.g. 225 IU" /></label>
          <label className="field"><span className="field__label">Frequency</span><select className="select" value={r.frequency} onChange={(e) => set(i, { frequency: e.target.value as Freq })}>{(['Once daily', 'Twice daily', 'Single dose'] as const).map((x) => <option key={x}>{x}</option>)}</select></label>
          <label className="field"><span className="field__label">Start</span><input className="input" type="date" value={r.startDate} onChange={(e) => set(i, { startDate: e.target.value })} /></label>
          <label className="field"><span className="field__label">Days</span><input className="input" type="number" min={1} max={30} value={r.days} disabled={r.frequency === 'Single dose'} onChange={(e) => set(i, { days: e.target.value })} /></label>
          <button type="button" className="btn btn--sm btn--ghost" aria-label="Remove medicine" disabled={rows.length === 1} onClick={() => setRows(rows.filter((_, k) => k !== i))}><Trash2 aria-hidden /></button>
        </div>
      ))}
      <button type="button" className="btn btn--sm" onClick={() => setRows([...rows, blank()])}><Plus aria-hidden /> Add medicine</button>
      {feedback}
      <div className="emr__actions">
        {missing >= 0 && <span className="dialog-why">Write the dose for medicine {missing + 1}.</span>}
        <button type="button" className="btn btn--primary" disabled={busy || missing >= 0} data-tour="emr-sign-rx"
          onClick={() => run(async () => { const r = await emrSavePrescription(ctx, rows.map((x) => ({ drug: x.drug, category: x.category, dose: x.dose, route: x.route, frequency: x.frequency, startDate: x.startDate, days: Number(x.days) }))); return `Prescription ${r.emrRef} signed · ${r.orderIds.length} order(s) sent to the IVF dose timeline.`; })}>Sign prescription</button>
      </div>
    </section>
  );
}

/* ---------------- investigation order ---------------- */
const TESTS_F = ['AMH', 'FSH', 'LH', 'E2', 'TSH', 'PRL', 'AFC', 'BHCG'];
const TESTS_M = ['Semen analysis', 'FSH', 'TSH', 'Viral markers'];
function InvestigationForm({ ctx, onSaved }: { ctx: EmrContext; onSaved: (m: string) => void }) {
  const { can } = useSession();
  const p = useLive(() => db.patients.get(ctx.patientId), [ctx.patientId]);
  const [sel, setSel] = useState<string[]>([]);
  const { busy, run, feedback } = useSave(onSaved);
  if (!p) return null;
  if (!can('clinical.write')) return <NotPermitted what="order investigations" />;
  const tests = p.sex === 'F' ? TESTS_F : TESTS_M;
  return (
    <section className="emr__card" data-tour="emr-investigation">
      <h2>Order investigations</h2>
      <div className="choice choice--wrap">{tests.map((t) => <button key={t} type="button" className={sel.includes(t) ? 'is-on' : ''} aria-pressed={sel.includes(t)} onClick={() => setSel(sel.includes(t) ? sel.filter((x) => x !== t) : [...sel, t])}>{t}</button>)}</div>
      {feedback}
      <div className="emr__actions"><button type="button" className="btn btn--primary" disabled={busy || !sel.length} onClick={() => run(async () => { const ids = await emrOrderInvestigation(ctx, sel); return `${ids.length} test(s) ordered: ${sel.join(', ')}. Results return through the laboratory interface.`; })}>Place order</button></div>
    </section>
  );
}

/* ---------------- read-only clinical record (EMR print) ---------------- */
function ClinicalRecord({ ctx }: { ctx: EmrContext }) {
  const d = useLive(async () => {
    const [asm, inv, meds] = await Promise.all([db.assessments.where('patientId').equals(ctx.patientId).toArray(), db.investigations.where('patientId').equals(ctx.patientId).toArray(), db.medications.where('patientId').equals(ctx.patientId).toArray()]);
    return { asm: asm.sort((a, b) => b.date.localeCompare(a.date)), inv: inv.sort((a, b) => b.date.localeCompare(a.date)), meds: meds.sort((a, b) => b.startDate.localeCompare(a.startDate)) };
  }, [ctx.patientId]);
  if (!d) return null;
  return (
    <div className="stack" data-tour="emr-record">
      <div className="emr__actions" style={{ justifyContent: 'flex-start' }}><button type="button" className="btn btn--sm" onClick={() => window.print()}><Printer aria-hidden /> Print from EMR</button></div>
      <section className="emr__card"><h2>Clinical notes</h2>
        {d.asm.length ? <ul className="emr__list">{d.asm.map((a) => <li key={a.id}><strong>{fmtDate(a.date)} · {a.kind} assessment · {a.state}</strong><span>{a.diagnosis || '—'}{a.plan ? ` · Plan: ${a.plan}` : ''} — {userName(a.authorId)}</span></li>)}</ul> : <p className="subtle">No notes.</p>}</section>
      <section className="emr__card"><h2>Prescriptions</h2>
        {d.meds.length ? <ul className="emr__list">{d.meds.map((m) => <li key={m.id}><strong>{m.drug} {m.dose} · {m.route} · {m.frequency}</strong><span>{fmtDate(m.startDate)} – {fmtDate(m.endDate)} · {m.emrRef ?? m.id} · {userName(m.prescriberId)}</span></li>)}</ul> : <p className="subtle">No prescriptions.</p>}</section>
      <section className="emr__card"><h2>Investigations</h2>
        {d.inv.length ? <ul className="emr__list">{d.inv.map((i) => <li key={i.id}><strong>{i.test} {i.status === 'Ordered' ? '— ordered' : `${i.value} ${i.unit}`}</strong><span>{fmtDate(i.date)} · {i.status} · {i.source}</span></li>)}</ul> : <p className="subtle">No investigations.</p>}</section>
    </div>
  );
}
