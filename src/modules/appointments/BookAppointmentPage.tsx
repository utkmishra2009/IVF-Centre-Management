/* Six-step booking: patient → context → type → doctor → date & time → review & confirm. */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarCheck2, CircleAlert, MessageSquare, ShieldCheck, Users, User, UserRound, Footprints } from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { StepRail, WizardFoot, OptionCard } from '../../components/ui/Wizard';
import { CouplePicker } from '../../components/data/CouplePicker';
import { EmptyState } from '../../components/ui/Misc';
import { useLookups } from '../../hooks/useLookups';
import { useLive } from '../../hooks/useLive';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { db } from '../../data/db';
import { useConfig, type AppointmentTypeDef } from '../../services/config';
import { bookAppointment, checkSlot, dayUnavailable, feeFor, nowHHMM, queue, scheduleOf, toMin, toHHMM, type BookInput } from '../../services/scheduling';
import { coverage, type Coverage } from '../../services/billing/packages';
import { addDays, fmtDate, fmtINR, fmtTime, todayIST } from '../../utils/format';
import { SlotGrid, errText } from './shared';
import type { Appointment } from '../../types/entities';

const STEPS = ['Patient', 'Visit context', 'Appointment type', 'Doctor', 'Date & time', 'Review & confirm'];
const CONTEXTS: { key: AppointmentTypeDef['context']; label: string; hint: string }[] = [
  { key: 'Couple', label: 'Couple visit', hint: 'Both partners attend — one shared appointment' },
  { key: 'Individual', label: 'Individual consultation', hint: 'Female or male partner alone' },
  { key: 'Follow-up', label: 'Follow-up', hint: 'Review after a visit, procedure or result' },
  { key: 'Procedure-related', label: 'Treatment / procedure', hint: 'Monitoring, OPU prep, transfer planning' },
  { key: 'Investigation-related', label: 'Investigation / scan', hint: 'Ultrasound, semen analysis' },
];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function BookAppointmentPage() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const L = useLookups();
  const { can } = useSession();
  const toast = useToast();
  const cfg = useConfig();
  const walkIn = params.get('walkin') === '1';
  const [step, setStep] = useState(0);
  const [coupleId, setCoupleId] = useState<string | null>(params.get('couple'));
  const [attendees, setAttendees] = useState<NonNullable<Appointment['attendees']>>('Couple');
  const [context, setContext] = useState<AppointmentTypeDef['context']>('Couple');
  const [cycleId, setCycleId] = useState<string>(params.get('cycle') ?? '');
  const [remarks, setRemarks] = useState('');
  const [typeId, setTypeId] = useState<string | null>(null);
  const [doctorId, setDoctorId] = useState<string | null>(null);
  const [date, setDate] = useState(walkIn ? todayIST() : addDays(todayIST(), 1));
  const [time, setTime] = useState<string | null>(null);
  const [errs, setErrs] = useState<string[]>([]);
  const [cov, setCov] = useState<Coverage | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Appointment | null>(null);

  const couple = coupleId ? L.couples.get(coupleId) : undefined;
  const cycles = useLive(async () => (coupleId ? (await db.cycles.where('coupleId').equals(coupleId).toArray()).filter((c) => ['Active', 'Planned', 'On Hold'].includes(c.status)) : []), [coupleId]);
  const types = useMemo(() => cfg.appointmentTypes.filter((t) => t.active && t.context === context && (attendees === 'Female' ? t.attendees !== 'Male' : attendees === 'Male' ? t.attendees !== 'Female' || t.context === 'Follow-up' : true)), [cfg, context, attendees]);
  const def = cfg.appointmentTypes.find((t) => t.id === typeId);
  const patientId = couple ? (attendees === 'Male' ? couple.maleId : couple.femaleId) : '';
  const input: BookInput | null = couple && def && doctorId && time ? { coupleId: couple.id, patientId, typeId: def.id, attendees, date, time, doctorId, cycleId: cycleId || null, walkIn, remarks: remarks.trim() || undefined } : null;
  const svcCode = def && doctorId ? feeFor(def, doctorId) : null;
  const svc = useLive(async () => (svcCode ? db.services.get(svcCode) : undefined), [svcCode]);
  const doctorQueues = useLive(() => queue(), []);

  useEffect(() => { if (walkIn) setDate(todayIST()); }, [walkIn]);
  const qCouple = params.get('couple');
  useEffect(() => { if (qCouple) { setCoupleId(qCouple); setStep(0); } }, [qCouple]);
  useEffect(() => { if (typeId && !types.some((t) => t.id === typeId)) setTypeId(null); }, [types, typeId]);
  useEffect(() => { if (!walkIn) setTime(null); }, [date, doctorId, typeId, walkIn]);
  useEffect(() => {
    if (!walkIn || !doctorId) return;
    const s = scheduleOf(doctorId);
    if (!s) return;
    const dur = def?.durationMin ?? 15;
    let now = Math.max(toMin(nowHHMM()), toMin(s.start));
    // A walk-in who arrives during the doctor's break is queued for when the break ends.
    const brk = s.breaks.find((b) => now < toMin(b.end) && now + dur > toMin(b.start));
    if (brk) now = toMin(brk.end);
    setTime(toHHMM(Math.min(now, toMin(s.end) - dur)));
  }, [walkIn, doctorId, def]);
  useEffect(() => { if (input) void checkSlot(input).then(setErrs); else setErrs([]); }, [JSON.stringify(input)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (couple && svcCode) void coverage(couple.id, svcCode, date, cycleId || null).then(setCov); else setCov(null); }, [couple, svcCode, date, cycleId]);

  if (!can('appointment.manage')) return <EmptyState title="Booking is not available for your role" action={<Link className="btn" to="/appointments">Back to appointments</Link>}>Front office, specialists, managers and administrators book appointments.</EmptyState>;

  const blockedAt = (i: number): string | null => {
    if (i === 0) return !couple ? 'Select or register the patient.' : null;
    if (i === 1) return cycleId && !cycles?.some((c) => c.id === cycleId) ? 'Select a valid cycle.' : null;
    if (i === 2) return !def ? 'Choose an appointment type.' : null;
    if (i === 3) return !doctorId ? 'Choose a doctor.' : null;
    if (i === 4) return !time ? (walkIn ? 'The doctor is not available today.' : 'Pick a free time slot.') : errs[0] ?? null;
    return errs[0] ?? null;
  };

  const confirm = async () => {
    if (!input) return;
    setBusy(true);
    try {
      const id = await bookAppointment(input);
      const a = (await db.appointments.get(id))!;
      setDone(a);
      toast.success(walkIn ? 'Walk-in registered' : 'Appointment booked', `${id} · ${def!.name}`);
    } catch (e) {
      setErrs([errText(e)]);
    } finally {
      setBusy(false);
    }
  };

  if (done) return <BookingDone a={done} walkIn={walkIn} onAnother={() => { setDone(null); setStep(0); setCoupleId(null); setTypeId(null); setDoctorId(null); setTime(null); }} />;

  return (
    <>
      <PageHeader title={walkIn ? 'Register a walk-in' : 'Book an appointment'} description={walkIn ? 'The patient is at the desk now — they join the doctor’s queue as soon as you confirm.' : 'Six short steps. Every rule (hours, breaks, capacity, duplicates, package cover) is checked as you go.'} crumbs={[{ label: 'Front office' }, { label: 'Appointments', to: '/appointments' }, { label: walkIn ? 'Walk-in' : 'Book' }]} />
      <div className="wizard" data-tour="booking-wizard">
        <StepRail steps={STEPS} current={step} onStep={setStep} done={(i) => !blockedAt(i) && i < step} />
        <div className="wizard__body">
          <div className="wizard__main card">
            <div className="card__body">
              {step === 0 && (
                <div className="stack">
                  <h2 className="wizard__h">Who is the appointment for?</h2>
                  <CouplePicker value={coupleId} onChange={(id) => { setCoupleId(id); setCycleId(''); }} />
                  {couple && (
                    <>
                      <h3 className="mini-title">Who attends</h3>
                      <div className="optgrid optgrid--3">
                        <OptionCard on={attendees === 'Couple'} onClick={() => { setAttendees('Couple'); setContext('Couple'); }} title={<><Users aria-hidden /> Couple</>} meta="One shared appointment — never duplicated per partner" tour="att-couple" />
                        <OptionCard on={attendees === 'Female'} onClick={() => { setAttendees('Female'); if (context === 'Couple') setContext('Individual'); }} title={<><UserRound aria-hidden /> {L.patientName(couple.femaleId)}</>} meta="Female partner" />
                        <OptionCard on={attendees === 'Male'} onClick={() => { setAttendees('Male'); if (context === 'Couple') setContext('Individual'); }} title={<><User aria-hidden /> {L.patientName(couple.maleId)}</>} meta="Male partner" />
                      </div>
                    </>
                  )}
                </div>
              )}
              {step === 1 && (
                <div className="stack">
                  <h2 className="wizard__h">What is this visit about?</h2>
                  <div className="optgrid">
                    {CONTEXTS.filter((c) => attendees === 'Couple' || c.key !== 'Couple').map((c) => <OptionCard key={c.key} on={context === c.key} onClick={() => setContext(c.key)} title={c.label} meta={c.hint} />)}
                  </div>
                  <div className="form-grid">
                    <label className="field"><span className="field__label">Treatment cycle</span>
                      <select className="select" value={cycleId} onChange={(e) => setCycleId(e.target.value)}>
                        <option value="">Not linked to a cycle</option>
                        {(cycles ?? []).map((c) => <option key={c.id} value={c.id}>{c.id} · {c.type} · {c.status}</option>)}
                      </select>
                    </label>
                    <label className="field"><span className="field__label">Remarks / referral</span><input className="input" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional" /></label>
                  </div>
                </div>
              )}
              {step === 2 && (
                <div className="stack">
                  <h2 className="wizard__h">Appointment type</h2>
                  <p className="subtle">From the configurable appointment-type master (Administration → Configuration). Duration and fee come from the master.</p>
                  <div className="optgrid">
                    {types.map((t) => {
                      const code = feeFor(t, doctorId ?? couple?.consultantId ?? '');
                      return <OptionCard key={t.id} on={typeId === t.id} onClick={() => setTypeId(t.id)} title={t.name} meta={<>{t.department} · {t.durationMin} min · {t.attendees === 'Couple' ? 'couple' : t.attendees.toLowerCase()}{code ? '' : ' · no fee'}</>} tour={`type-${t.id}`} />;
                    })}
                    {!types.length && <p className="subtle">No active type fits this context and attendee — go back and change the context.</p>}
                  </div>
                </div>
              )}
              {step === 3 && (
                <div className="stack">
                  <h2 className="wizard__h">Doctor</h2>
                  <div className="optgrid">
                    {cfg.schedules.map((s) => {
                      const off = walkIn ? dayUnavailable(s.doctorId, todayIST()) : null;
                      const waiting = (doctorQueues ?? []).filter((x) => x.doctorId === s.doctorId).length;
                      const code = def ? feeFor(def, s.doctorId) : null;
                      return (
                        <OptionCard key={s.doctorId} on={doctorId === s.doctorId} onClick={() => setDoctorId(s.doctorId)} disabled={!!off} why={off ?? undefined} tour={`doc-${s.doctorId}`}
                          title={<>{L.userName(s.doctorId)} {couple?.consultantId === s.doctorId && <span className="badge badge--teal">Treating consultant</span>}</>}
                          meta={<>{s.workDays.map((d) => DOW[d]).join(' ')} · {s.start}–{s.end} · {s.slotMin}-min slots{s.capacity > 1 ? ` · ${s.capacity}/slot` : ''}{s.bufferMin ? ` · ${s.bufferMin}-min buffer` : ''}</>}>
                          <span className="optcard__foot">{code ? <FeeOf code={code} /> : 'No fee'}{walkIn && ` · ${waiting} waiting${cfg.delays[s.doctorId] ? ` · ${cfg.delays[s.doctorId]} min late` : ''}`}</span>
                        </OptionCard>
                      );
                    })}
                  </div>
                </div>
              )}
              {step === 4 && doctorId && (
                <div className="stack">
                  <h2 className="wizard__h">{walkIn ? 'Today’s queue' : 'Date and time'}</h2>
                  {walkIn ? (
                    <p>Walk-ins join <strong>{L.userName(doctorId)}</strong>’s queue {time && toMin(time) > toMin(nowHHMM()) + 1 ? <>for <strong>{fmtTime(time)}</strong> — the doctor is on a break until then</> : <>now ({time ? fmtTime(time) : '—'})</>}, outside slot capacity.</p>
                  ) : (
                    <>
                      <label className="field" style={{ maxWidth: 220 }}><span className="field__label">Date</span><input type="date" className="input" value={date} min={todayIST()} onChange={(e) => setDate(e.target.value)} data-tour="book-date" /></label>
                      <SlotGrid doctorId={doctorId} date={date} durationMin={def?.durationMin} value={time} onPick={setTime} />
                    </>
                  )}
                  {time && errs.length > 0 && <ul className="findings">{errs.map((e) => <li key={e} className="finding finding--hard"><CircleAlert aria-hidden /><div><strong>{e}</strong></div></li>)}</ul>}
                </div>
              )}
              {step === 5 && input && def && (
                <div className="stack">
                  <h2 className="wizard__h">Review and confirm</h2>
                  <dl className="kv">
                    <dt>Patient</dt><dd>{attendees === 'Couple' ? <>{L.coupleName(input.coupleId)} <span className="badge">Couple</span></> : L.patientName(patientId)} <span className="mono subtle">{input.coupleId}</span></dd>
                    <dt>Type</dt><dd>{def.name} · {def.durationMin} min · {def.department}</dd>
                    <dt>Doctor</dt><dd>{L.userName(doctorId)}</dd>
                    <dt>When</dt><dd>{fmtDate(date)} · {fmtTime(time!)} {walkIn && <span className="badge badge--violet">Walk-in</span>}</dd>
                    <dt>Cycle</dt><dd>{cycleId || '—'}</dd>
                    <dt>Notification</dt><dd><MessageSquare size={13} aria-hidden /> SMS / WhatsApp confirmation <span className="sim-tag">SIMULATED</span></dd>
                  </dl>
                  <FeeBox code={svcCode} cov={cov} price={svc?.price} />
                  {errs.length > 0 && <ul className="findings">{errs.map((e) => <li key={e} className="finding finding--hard"><CircleAlert aria-hidden /><div><strong>{e}</strong></div></li>)}</ul>}
                </div>
              )}
            </div>
            <WizardFoot onBack={step > 0 ? () => setStep(step - 1) : () => nav('/appointments')} onNext={step < 5 ? () => setStep(step + 1) : confirm} nextLabel={step < 5 ? 'Continue' : walkIn ? 'Register walk-in' : 'Confirm booking'} blocked={blockedAt(step)} busy={busy} />
          </div>
          <aside className="wizard__side card">
            <div className="card__head"><h2>Booking summary</h2></div>
            <div className="card__body summary-list">
              <Row k="Patient" v={couple ? (attendees === 'Couple' ? L.coupleName(couple.id) : L.patientName(patientId)) : null} />
              <Row k="Attends" v={couple ? attendees : null} />
              <Row k="Context" v={step > 0 ? CONTEXTS.find((c) => c.key === context)?.label : null} />
              <Row k="Type" v={def?.name} />
              <Row k="Doctor" v={doctorId ? L.userName(doctorId) : null} />
              <Row k="When" v={time ? `${fmtDate(date)} ${fmtTime(time)}` : null} />
              <Row k="Fee" v={svcCode ? (cov?.covered ? 'Package covered' : svc ? fmtINR(svc.price) : '…') : def ? 'No fee' : null} />
              {walkIn && <p className="subtle" style={{ fontSize: 12, marginTop: 8 }}><Footprints size={13} aria-hidden /> Walk-in · joins the queue immediately</p>}
            </div>
          </aside>
        </div>
      </div>
    </>
  );
}

function Row({ k, v }: { k: string; v?: string | null }) {
  return <div className={`summary-list__row ${v ? '' : 'is-empty'}`}><span>{k}</span><strong>{v ?? '—'}</strong></div>;
}
function FeeOf({ code }: { code: string }) {
  const s = useLive(() => db.services.get(code), [code]);
  return <>{s ? fmtINR(s.price) : '…'}</>;
}
function FeeBox({ code, cov, price }: { code: string | null; cov: Coverage | null; price?: number }) {
  if (!code) return <div className="feebox"><strong>No fee</strong><span>This appointment type has no charge.</span></div>;
  if (cov?.covered) return <div className="feebox is-covered" data-tour="fee-covered"><ShieldCheck aria-hidden /><div><strong>Covered by {cov.assignment.packageName}</strong><span>{cov.remaining} included unit{cov.remaining === 1 ? '' : 's'} left — recorded as package utilisation, no charge raised.</span></div></div>;
  return <div className="feebox is-due"><div><strong>{price !== undefined ? fmtINR(price) : '…'} payable</strong><span>{cov ? cov.reason : 'Checking package…'} Payment can be collected now or later — it never blocks the visit.</span></div></div>;
}

function BookingDone({ a, walkIn, onAnother }: { a: Appointment; walkIn: boolean; onAnother: () => void }) {
  const L = useLookups();
  const live = useLive(() => db.appointments.get(a.id), [a.id]) ?? a;
  const q = useLive(async () => (walkIn ? (await queue(a.doctorId)).find((x) => x.id === a.id) : undefined), [a.id]);
  return (
    <div className="booked" data-tour="booking-done">
      <span className="booked__icon"><CalendarCheck2 aria-hidden /></span>
      <h1>{walkIn ? 'Walk-in registered' : 'Appointment booked'}</h1>
      <p className="mono booked__id">{a.id}</p>
      <dl className="kv booked__kv">
        <dt>Patient</dt><dd>{a.attendees === 'Couple' ? L.coupleName(a.coupleId) : L.patientName(a.patientId)}</dd>
        <dt>When</dt><dd>{fmtDate(a.date)} · {fmtTime(a.time)} with {L.userName(a.doctorId)}</dd>
        {q && <><dt>Queue</dt><dd>Position {q.position} for {L.userName(a.doctorId)}</dd></>}
        <dt>Fee</dt><dd>{live.feeStatus === 'Package covered' ? 'Covered by package' : live.feeStatus === 'Payment pending' ? `${fmtINR(live.fee ?? 0)} pending` : live.feeStatus}</dd>
        <dt>Notification</dt><dd>{live.notification === 'Failed' ? 'SMS failed (simulated) — retry from the appointment' : 'SMS / WhatsApp sent (simulated)'}</dd>
      </dl>
      <p className="subtle">The worklist, doctor’s schedule{walkIn ? ', waiting queue' : ''} and task list are updated.</p>
      <div className="booked__actions">
        <Link className="btn btn--primary" to={`/appointments?date=${a.date}&appt=${a.id}`}>Open appointment</Link>
        <button type="button" className="btn" onClick={onAnother}>Book another</button>
        <Link className="btn btn--ghost" to={`/patients/${a.coupleId}`}>Couple 360°</Link>
      </div>
    </div>
  );
}
