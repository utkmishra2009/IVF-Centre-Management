/* Walk-in registration on one screen: identify the patient → visit and doctor → confirm → in the doctor's waiting list.
   Everything already known from the HMIS (identity, mobile, consultant) is reused, never re-typed. */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CircleAlert, Footprints, ListChecks, User, UserRound, Users } from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { OptionCard } from '../../components/ui/Wizard';
import { CouplePicker } from '../../components/data/CouplePicker';
import { EmptyState } from '../../components/ui/Misc';
import { useLookups } from '../../hooks/useLookups';
import { useLive } from '../../hooks/useLive';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { db } from '../../data/db';
import { useConfig } from '../../services/config';
import { bookAppointment, checkSlot, dayUnavailable, feeFor, nowHHMM, queue, scheduleOf, toHHMM, toMin, typeName, type BookInput } from '../../services/scheduling';
import { coverage, type Coverage } from '../../services/billing/packages';
import { fmtINR, fmtTime, todayIST } from '../../utils/format';
import { errText } from './shared';
import { FeeBox } from './BookAppointmentPage';
import type { Appointment } from '../../types/entities';

const STEPS = ['Identify patient', 'Visit & doctor', 'Confirm', 'In waiting list'];

/** Walk-ins join now; during the doctor's break they are queued for when it ends. */
function walkInTime(doctorId: string, durationMin: number): string | null {
  const s = scheduleOf(doctorId);
  if (!s) return null;
  let now = Math.max(toMin(nowHHMM()), toMin(s.start));
  const brk = s.breaks.find((b) => now < toMin(b.end) && now + durationMin > toMin(b.start));
  if (brk) now = toMin(brk.end);
  return toHHMM(Math.min(now, toMin(s.end) - durationMin));
}

export function WalkInPage() {
  const [params] = useSearchParams();
  const L = useLookups();
  const { can } = useSession();
  const toast = useToast();
  const cfg = useConfig();
  const today = todayIST();
  const [coupleId, setCoupleId] = useState<string | null>(params.get('couple'));
  const [attendees, setAttendees] = useState<NonNullable<Appointment['attendees']>>('Couple');
  const [dept, setDept] = useState('');
  const [typeId, setTypeId] = useState<string | null>(null);
  const [doctorId, setDoctorId] = useState<string | null>(null);
  const [cycleId, setCycleId] = useState('');
  const [remarks, setRemarks] = useState('');
  const [errs, setErrs] = useState<string[]>([]);
  const [cov, setCov] = useState<Coverage | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const couple = coupleId ? L.couples.get(coupleId) : undefined;
  const patientId = couple ? (attendees === 'Male' ? couple.maleId : couple.femaleId) : '';
  const cycles = useLive(async () => (coupleId ? (await db.cycles.where('coupleId').equals(coupleId).toArray()).filter((c) => ['Active', 'Planned', 'On Hold'].includes(c.status)) : []), [coupleId]);
  const waiting = useLive(() => queue(), []);
  const forWho = useMemo(() => cfg.appointmentTypes.filter((t) => t.active && (attendees === 'Couple' ? t.attendees === 'Couple' : t.attendees === attendees || (t.attendees === 'Female' && t.context === 'Follow-up'))), [cfg, attendees]);
  const depts = [...new Set(forWho.map((t) => t.department))];
  const types = forWho.filter((t) => !dept || t.department === dept);
  const def = cfg.appointmentTypes.find((t) => t.id === typeId);
  const time = def && doctorId ? walkInTime(doctorId, def.durationMin) : null;
  const input: BookInput | null = couple && def && doctorId && time ? { coupleId: couple.id, patientId, typeId: def.id, attendees, date: today, time, doctorId, cycleId: cycleId || null, walkIn: true, remarks: remarks.trim() || undefined } : null;
  const svcCode = def && doctorId ? feeFor(def, doctorId) : null;
  const svc = useLive(async () => (svcCode ? db.services.get(svcCode) : undefined), [svcCode]);
  const doctors = cfg.schedules.slice().sort((a, b) => Number(b.doctorId === couple?.consultantId) - Number(a.doctorId === couple?.consultantId));

  // Sensible defaults: the active cycle, and the treating consultant when on duty today.
  useEffect(() => { if (cycles?.length === 1) setCycleId(cycles[0].id); }, [cycles]);
  useEffect(() => { if (couple && !dayUnavailable(couple.consultantId, today) && cfg.schedules.some((s) => s.doctorId === couple.consultantId)) setDoctorId(couple.consultantId); }, [couple?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (typeId && !types.some((t) => t.id === typeId)) setTypeId(null); }, [types, typeId]);
  useEffect(() => { if (input) void checkSlot(input).then(setErrs); else setErrs([]); }, [JSON.stringify(input)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (couple && svcCode) void coverage(couple.id, svcCode, today, cycleId || null).then(setCov); else setCov(null); }, [couple, svcCode, today, cycleId]);

  if (!can('appointment.manage')) return <EmptyState title="Walk-in registration is not available for your role" action={<Link className="btn" to="/appointments">Back to appointments</Link>}>Front office, specialists, managers and administrators register walk-ins.</EmptyState>;
  if (done) return <WalkInDone id={done} onAnother={() => { setDone(null); setCoupleId(null); setTypeId(null); setDoctorId(null); setDept(''); setCycleId(''); setRemarks(''); }} />;

  const missing = !couple ? 'Find the patient first.' : !def ? 'Choose the visit type.' : !doctorId ? 'Choose the doctor.' : !time ? 'The doctor is not available today.' : errs[0] ?? null;
  const stepNow = !couple ? 0 : !def || !doctorId ? 1 : 2;
  const position = doctorId ? (waiting ?? []).filter((x) => x.doctorId === doctorId).length + 1 : null;

  const register = async () => {
    if (!input) return;
    setBusy(true);
    try {
      const id = await bookAppointment(input);
      toast.success('Walk-in registered', `${id} · ${def!.name} · ${L.userName(doctorId)}`);
      setDone(id);
    } catch (e) { setErrs([errText(e)]); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Register a walk-in" description="The patient is at the desk now. Find them, choose the visit and doctor, and they join that doctor’s waiting list." crumbs={[{ label: 'Front office' }, { label: 'Appointments', to: '/appointments' }, { label: 'Walk-in' }]} />
      <ol className="reg-steps wk-steps" aria-label="Progress">
        {STEPS.map((s, i) => <li key={s} className={i < stepNow ? 'is-done' : i === stepNow ? 'is-now' : ''} aria-current={i === stepNow ? 'step' : undefined}>{i + 1}. {s}</li>)}
      </ol>
      <div className="walkin" data-tour="booking-wizard">
        <div className="walkin__main">
          <section className="card">
            <div className="card__head"><h2>1. Who is here?</h2><span className="subtle">Search the HMIS by name, UHID or mobile</span></div>
            <div className="card__body stack">
              <CouplePicker value={coupleId} onChange={(id) => { setCoupleId(id); setCycleId(''); setDoctorId(null); }} />
              {couple && (
                <div className="walkin__row">
                  <span className="field__label">Who is attending</span>
                  <div className="segmented" role="radiogroup" aria-label="Who is attending">
                    <button type="button" role="radio" aria-checked={attendees === 'Couple'} onClick={() => setAttendees('Couple')} data-tour="att-couple"><Users size={14} aria-hidden /> Both partners</button>
                    <button type="button" role="radio" aria-checked={attendees === 'Female'} onClick={() => setAttendees('Female')}><UserRound size={14} aria-hidden /> {L.patientName(couple.femaleId)}</button>
                    <button type="button" role="radio" aria-checked={attendees === 'Male'} onClick={() => setAttendees('Male')}><User size={14} aria-hidden /> {L.patientName(couple.maleId)}</button>
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className={`card ${couple ? '' : 'is-muted'}`} aria-disabled={!couple}>
            <div className="card__head"><h2>2. Visit and doctor</h2><span className="subtle">Fee and duration come from the appointment-type master</span></div>
            {couple ? (
              <div className="card__body stack">
                {depts.length > 1 && (
                  <div className="chips" role="group" aria-label="Department">
                    <button type="button" className={`chip ${dept ? '' : 'is-on'}`} onClick={() => setDept('')}>All departments</button>
                    {depts.map((d) => <button key={d} type="button" className={`chip ${dept === d ? 'is-on' : ''}`} onClick={() => setDept(d)}>{d}</button>)}
                  </div>
                )}
                <div className="optgrid walkin__types">
                  {types.map((t) => <OptionCard key={t.id} on={typeId === t.id} onClick={() => setTypeId(t.id)} title={t.name} meta={<>{t.department} · {t.durationMin} min{t.serviceCode ? '' : ' · no fee'}</>} tour={`type-${t.id}`} />)}
                  {!types.length && <p className="subtle">No active visit type fits this attendee.</p>}
                </div>
                <h3 className="mini-title">Doctor</h3>
                <div className="optgrid walkin__docs">
                  {doctors.map((s) => {
                    const off = dayUnavailable(s.doctorId, today);
                    const n = (waiting ?? []).filter((x) => x.doctorId === s.doctorId).length;
                    const late = cfg.delays[s.doctorId];
                    return (
                      <OptionCard key={s.doctorId} on={doctorId === s.doctorId} onClick={() => setDoctorId(s.doctorId)} disabled={!!off} why={off ?? undefined} tour={`doc-${s.doctorId}`}
                        title={<>{L.userName(s.doctorId)} {couple.consultantId === s.doctorId && <span className="badge badge--teal">Treating consultant</span>}</>}
                        meta={off ? undefined : <>{n ? `${n} waiting` : 'No one waiting'}{late ? ` · running ${late} min late` : ''} · {s.start}–{s.end}</>} />
                    );
                  })}
                </div>
                <details className="fold">
                  <summary>More details (optional)</summary>
                  <div className="fold__body form-grid">
                    <label className="field"><span className="field__label">Treatment cycle</span>
                      <select className="select" value={cycleId} onChange={(e) => setCycleId(e.target.value)}>
                        <option value="">Not linked to a cycle</option>
                        {(cycles ?? []).map((c) => <option key={c.id} value={c.id}>{c.id} · {c.type} · {c.status}</option>)}
                      </select>
                    </label>
                    <label className="field"><span className="field__label">Remarks / referral</span><input className="input" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional" /></label>
                  </div>
                </details>
              </div>
            ) : <div className="card__body"><p className="subtle">Find the patient first — visit types then match who is attending.</p></div>}
          </section>
        </div>

        <aside className="walkin__side card" aria-label="Confirm walk-in">
          <div className="card__head"><h2>3. Confirm</h2></div>
          <div className="card__body stack">
            <div className="summary-list">
              <Row k="Patient" v={couple ? (attendees === 'Couple' ? L.coupleName(couple.id) : L.patientName(patientId)) : null} />
              <Row k="UHID" v={couple ? (attendees === 'Couple' ? `${L.patients.get(couple.femaleId)?.uhid} / ${L.patients.get(couple.maleId)?.uhid}` : L.patients.get(patientId)?.uhid) : null} mono />
              <Row k="Visit" v={def ? `${def.name} · ${def.durationMin} min` : null} />
              <Row k="Department" v={def?.department} />
              <Row k="Doctor" v={doctorId ? L.userName(doctorId) : null} />
              <Row k="Arrival" v={couple ? `Now · ${fmtTime(nowHHMM())}` : null} />
              <Row k="Waiting list" v={position && time ? `#${position} for ${L.userName(doctorId)}${toMin(time) > toMin(nowHHMM()) + 1 ? ` · doctor back at ${fmtTime(time)}` : ''}` : null} />
            </div>
            {def && doctorId && <FeeBox code={svcCode} cov={cov} price={svc?.price} />}
            {errs.length > 0 && <ul className="findings">{errs.map((e) => <li key={e} className="finding finding--hard"><CircleAlert aria-hidden /><div><strong>{e}</strong></div></li>)}</ul>}
            <button type="button" className="btn btn--primary btn--lg" disabled={!!missing || busy} onClick={() => void register()} data-tour="wizard-next" title={missing ?? undefined}>
              <Footprints aria-hidden /> {busy ? 'Registering…' : 'Add to waiting list'}
            </button>
            {missing && <p className="subtle walkin__why">{missing}</p>}
          </div>
        </aside>
      </div>
    </>
  );
}

function Row({ k, v, mono }: { k: string; v?: string | null; mono?: boolean }) {
  return <div className={`summary-list__row ${v ? '' : 'is-empty'}`}><span>{k}</span><strong className={mono ? 'mono' : undefined}>{v ?? '—'}</strong></div>;
}

/** Step 4: the visit reference, arrival time and the patient's place in the doctor's list. */
function WalkInDone({ id, onAnother }: { id: string; onAnother: () => void }) {
  const L = useLookups();
  const nav = useNavigate();
  const a = useLive(() => db.appointments.get(id), [id]);
  const q = useLive(async () => (a ? (await queue(a.doctorId)).find((x) => x.id === id) : undefined), [a?.doctorId]);
  if (!a) return null;
  return (
    <div className="booked" data-tour="booking-done">
      <span className="booked__icon"><ListChecks aria-hidden /></span>
      <h1>In {L.userName(a.doctorId)}’s waiting list</h1>
      <p className="mono booked__id">{a.id}</p>
      <dl className="kv booked__kv">
        <dt>Patient</dt><dd>{a.attendees === 'Couple' ? L.coupleName(a.coupleId) : L.patientName(a.patientId)} <span className="mono subtle">{L.patients.get(a.patientId)?.uhid}</span></dd>
        <dt>Visit</dt><dd>{typeName(a)} · {a.department}{a.cycleId ? ` · ${a.cycleId}` : ''}</dd>
        <dt>Arrived</dt><dd>{a.checkedInAt ? new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(a.checkedInAt)) : '—'}</dd>
        <dt>Queue number</dt><dd>{q ? `#${q.position}` : '—'}</dd>
        <dt>Fee</dt><dd>{a.feeStatus === 'Package covered' ? 'Covered by package' : a.feeStatus === 'Payment pending' ? `${fmtINR(a.fee ?? 0)} — collect now or later` : a.feeStatus}</dd>
      </dl>
      <div className="booked__actions">
        <button type="button" className="btn btn--primary" onClick={() => nav(`/appointments?wl=${a.doctorId}`)}>Back to appointments</button>
        {a.feeStatus === 'Payment pending' && <Link className="btn" to={`/appointments?wl=${a.doctorId}&appt=${a.id}`}>Collect fee</Link>}
        <button type="button" className="btn btn--ghost" onClick={onAnother}>Register another walk-in</button>
      </div>
    </div>
  );
}
