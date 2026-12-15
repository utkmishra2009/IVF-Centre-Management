import { PrintLink } from '../../components/ui/PrintLink';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarPlus, ChevronLeft, ChevronRight, Footprints, Clock4, UsersRound } from 'lucide-react';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { DataTable, type Column } from '../../components/data/DataTable';
import { ModulePage, SummaryStrip } from '../../components/data/Register';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { IdChip } from '../../components/ui/IdChip';
import { EmptyState } from '../../components/ui/Misc';
import { SPECIALIST_IDS } from '../../data/reference';
import { useConfig } from '../../services/config';
import { queue, setDoctorDelay, startConsultation, completeAppointment, typeName, dayUnavailable, toMin } from '../../services/scheduling';
import { addDays, dayjs, fmtDate, fmtTime, todayIST } from '../../utils/format';
import { AppointmentDrawer } from './AppointmentDrawer';
import { ApptStatus, apptLabel, CheckInDialog, errText, FeeTag } from './shared';
import type { Appointment } from '../../types/entities';

const waitLabel = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} m`);
type View = 'day' | 'week' | 'month' | 'list';
const CHIP_STATUSES: { key: string; label: string; test: (a: Appointment) => boolean }[] = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'booked', label: 'Booked', test: (a) => a.status === 'Scheduled' || a.status === 'Draft' },
  { key: 'confirmed', label: 'Confirmed', test: (a) => a.status === 'Confirmed' },
  { key: 'waiting', label: 'Waiting', test: (a) => a.status === 'Waiting' || a.status === 'Arrived' },
  { key: 'consult', label: 'In consultation', test: (a) => a.status === 'In Consultation' },
  { key: 'done', label: 'Completed', test: (a) => a.status === 'Completed' },
  { key: 'off', label: 'Cancelled / no-show', test: (a) => ['Cancelled', 'No Show', 'Rescheduled'].includes(a.status) },
];
const tone = (s: Appointment['status']) => ({ Scheduled: 'info', Draft: 'info', Confirmed: 'success', Arrived: 'teal', Waiting: 'teal', 'In Consultation': 'violet', Completed: 'done', Cancelled: 'off', 'No Show': 'danger', Rescheduled: 'off' })[s] ?? 'info';

export function AppointmentsPage() {
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const L = useLookups();
  const { can } = useSession();
  const toast = useToast();
  const cfg = useConfig();
  const today = todayIST();
  const legacy = params.get('view');
  const view: View = (['day', 'week', 'month', 'list'] as const).includes(legacy as View) ? (legacy as View) : legacy && legacy !== 'today' ? 'list' : params.get('q') ? 'list' : 'day';
  const date = params.get('date') ?? today;
  const doctor = params.get('doctor') ?? '';
  const [chip, setChip] = useState('all');
  const [checkin, setCheckin] = useState<Appointment | null>(null);
  const set = (k: Record<string, string | null>) => { const n = new URLSearchParams(params); for (const [a, b] of Object.entries(k)) if (b === null || b === '') n.delete(a); else n.set(a, b); setParams(n, { replace: true }); };
  const all = useLive(() => db.appointments.toArray(), []);
  const q = useLive(() => queue(), [all]);
  const openId = params.get('appt');
  const chipTest = CHIP_STATUSES.find((c) => c.key === chip)!.test;
  const scoped = useMemo(() => (all ?? []).filter((a) => (!doctor || a.doctorId === doctor) && chipTest(a)), [all, doctor, chipTest]);
  const dayRows = useMemo(() => scoped.filter((a) => a.date === date).sort((a, b) => a.time.localeCompare(b.time)), [scoped, date]);
  const listRows = useMemo(() => {
    const r = scoped.slice().sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
    if (legacy === 'upcoming') return r.filter((a) => a.date > today).reverse();
    if (legacy === 'overdue') return r.filter((a) => a.date < today && (a.status === 'Scheduled' || a.status === 'Confirmed'));
    return r;
  }, [scoped, legacy, today]);
  const run = async (f: () => Promise<void>, ok: string) => { try { await f(); toast.success(ok); } catch (e) { toast.error('Not updated', errText(e)); } };

  const canBook = can('appointment.manage');
  const canFront = can('appointment.arrive');
  const canClin = canFront || can('clinical.write');
  const name = (a: Appointment) => (a.attendees === 'Couple' ? L.coupleName(a.coupleId) : L.patientName(a.patientId));

  const columns: Column<Appointment>[] = [
    { key: 'when', header: view === 'day' ? 'Time' : 'Date & time', label: 'When', render: (a) => <span className="mono">{view === 'day' ? fmtTime(a.time) : `${fmtDate(a.date)} · ${fmtTime(a.time)}`}</span>, sortValue: (a) => a.date + a.time },
    { key: 'pt', header: 'Patient / couple', label: 'Patient', render: (a) => (<div><div className="cell-title">{name(a)} {a.attendees === 'Couple' && <span className="badge" style={{ height: 18 }}>Couple</span>} {a.walkIn && <span className="badge badge--violet" style={{ height: 18 }}>Walk-in</span>}</div><div className="cell-sub mono">{a.id}</div></div>), sortValue: (a) => name(a) },
    { key: 'type', header: 'Type & doctor', label: 'Type', render: (a) => <div><div>{typeName(a)}</div><div className="cell-sub">{L.userName(a.doctorId)} · {a.durationMin} min</div></div>, sortValue: (a) => typeName(a), csv: (a) => `${typeName(a)} · ${L.userName(a.doctorId)}` },
    ...(view === 'day' ? [] : [{ key: 'cycle', header: 'Cycle', label: 'Cycle', render: (a) => (a.cycleId ? <IdChip id={a.cycleId} to={`/cycles?cycle=${a.cycleId}`} /> : <span className="subtle">—</span>), csv: (a: Appointment) => a.cycleId ?? '', hideOnMobile: true } satisfies Column<Appointment>]),
    { key: 'status', header: 'Status', label: 'Status', render: (a) => <ApptStatus a={a} size="sm" />, sortValue: (a) => a.status, csv: (a) => apptLabel(a.status) },
    { key: 'fee', header: 'Fee', label: 'Fee', render: (a) => <FeeTag a={a} />, sortValue: (a) => a.feeStatus ?? '', csv: (a) => a.feeStatus ?? '' },
    { key: 'act', header: '', label: '', render: (a) => {
      if (a.date !== today) return null;
      if ((a.status === 'Scheduled' || a.status === 'Confirmed') && canFront) return <button type="button" className="btn btn--sm btn--primary" data-tour="btn-arrive" onClick={(e) => { e.stopPropagation(); setCheckin(a); }}>Check in</button>;
      if ((a.status === 'Waiting' || a.status === 'Arrived') && canClin) return <button type="button" className="btn btn--sm" onClick={(e) => { e.stopPropagation(); void run(() => startConsultation(a.id), 'Consultation started'); }}>Start</button>;
      if (a.status === 'In Consultation' && canClin) return <button type="button" className="btn btn--sm" onClick={(e) => { e.stopPropagation(); void run(() => completeAppointment(a.id), 'Completed'); }}>Complete</button>;
      return null;
    } },
  ];

  const todays = (all ?? []).filter((a) => a.date === today);
  const shift = (n: number) => set({ date: view === 'month' ? dayjs(date).add(n, 'month').format('YYYY-MM-DD') : addDays(date, view === 'week' ? 7 * n : n) });
  const weekStart = dayjs(date).startOf('week').add(1, 'day').format('YYYY-MM-DD');
  const days = Array.from({ length: 7 }, (_, i) => addDays(dayjs(weekStart).isAfter(dayjs(date)) ? addDays(weekStart, -7) : weekStart, i));
  const monthStart = dayjs(date).startOf('month');
  const gridStart = monthStart.subtract((monthStart.day() + 6) % 7, 'day');
  const monthDays = Array.from({ length: 42 }, (_, i) => gridStart.add(i, 'day').format('YYYY-MM-DD'));
  const byDate = useMemo(() => { const m = new Map<string, Appointment[]>(); for (const a of scoped) m.set(a.date, [...(m.get(a.date) ?? []), a]); for (const v of m.values()) v.sort((x, y) => x.time.localeCompare(y.time)); return m; }, [scoped]);
  const label = view === 'month' ? dayjs(date).format('MMMM YYYY') : view === 'week' ? `${fmtDate(days[0])} – ${fmtDate(days[6])}` : `${dayjs(date).format('dddd')}, ${fmtDate(date)}`;

  const toolbar = (
    <div className="appt-bar" data-tour="appt-bar">
      <div className="segmented" role="group" aria-label="View">
        {(['day', 'week', 'month', 'list'] as const).map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => set({ view: v })}>{v[0].toUpperCase() + v.slice(1)}</button>)}
      </div>
      {view !== 'list' && (
        <div className="datenav">
          <button type="button" className="btn btn--icon btn--sm btn--ghost" aria-label="Previous" onClick={() => shift(-1)}><ChevronLeft /></button>
          <button type="button" className="btn btn--sm" onClick={() => set({ date: null })} disabled={date === today}>Today</button>
          <button type="button" className="btn btn--icon btn--sm btn--ghost" aria-label="Next" onClick={() => shift(1)}><ChevronRight /></button>
          <input type="date" className="input datenav__pick" value={date} onChange={(e) => set({ date: e.target.value })} aria-label="Go to date" />
          <strong className="datenav__label">{label}</strong>
        </div>
      )}
      <select className="select appt-bar__doc" value={doctor} onChange={(e) => set({ doctor: e.target.value })} aria-label="Doctor">
        <option value="">All doctors</option>
        {SPECIALIST_IDS.map((id) => <option key={id} value={id}>{L.userName(id)}</option>)}
      </select>
      <div className="chips" role="group" aria-label="Status">
        {CHIP_STATUSES.map((c) => <button key={c.key} type="button" className={`chip ${chip === c.key ? 'is-on' : ''}`} onClick={() => setChip(c.key)}>{c.label}</button>)}
      </div>
    </div>
  );

  const queueCard = (
    <section className="card" data-tour="queue">
      <div className="card__head"><h2><UsersRound size={16} aria-hidden /> Waiting queue</h2><span className="subtle" style={{ fontSize: 12 }}>today, by doctor</span></div>
      <div className="card__body queue">
        {SPECIALIST_IDS.filter((d) => !doctor || d === doctor).map((d) => {
          const items = (q ?? []).filter((x) => x.doctorId === d);
          const off = dayUnavailable(d, today);
          const delay = cfg.delays[d] ?? 0;
          return (
            <div key={d} className="queue__doc">
              <div className="queue__head">
                <strong>{L.userName(d)}</strong>
                {off ? <span className="subtle">{off.replace(/^.*? (is|does)/, '$1')}</span> : <span className="subtle">{items.length} waiting{delay ? ` · running ${delay} min late` : ''}</span>}
                {!off && (can('appointment.manage') || can('clinical.write')) && (
                  <button type="button" className="btn btn--sm btn--ghost" title="Update the doctor's delay (shown to waiting patients)" onClick={() => void run(() => setDoctorDelay(d, delay >= 45 ? 0 : delay + 15), delay >= 45 ? 'Delay cleared' : `Delay set to ${delay + 15} min`)}><Clock4 aria-hidden /> {delay >= 45 ? 'Clear delay' : '+15 min'}</button>
                )}
              </div>
              {items.length ? (
                <ol className="queue__list">
                  {items.map((x) => (
                    <li key={x.id}><button type="button" onClick={() => set({ appt: x.id })}><span className="queue__n">{x.position}</span><span><strong>{name(x)}</strong><span className="subtle">{typeName(x)} · booked {fmtTime(x.time)}</span></span><span className={`queue__wait ${x.waitingMin + delay > 30 ? 'is-long' : ''}`} title="Waiting time incl. doctor delay">{waitLabel(x.waitingMin + delay)}</span></button></li>
                  ))}
                </ol>
              ) : !off ? <p className="subtle queue__empty">No one waiting.</p> : null}
            </div>
          );
        })}
      </div>
    </section>
  );

  const loadCard = (
    <section className="card">
      <div className="card__head"><h2>Doctor schedule · {fmtDate(date)}</h2></div>
      <div className="card__body doc-load">
        {cfg.schedules.filter((s) => !doctor || s.doctorId === doctor).map((s) => {
          const n = (all ?? []).filter((a) => a.date === date && a.doctorId === s.doctorId && !['Cancelled', 'Rescheduled'].includes(a.status)).length;
          const cap = Math.floor((toMin(s.end) - toMin(s.start) - s.breaks.reduce((x, b) => x + toMin(b.end) - toMin(b.start), 0)) / s.slotMin) * s.capacity;
          const off = dayUnavailable(s.doctorId, date);
          return (
            <div key={s.doctorId} className="doc-load__row">
              <span><strong>{L.userName(s.doctorId)}</strong><span className="subtle">{off ? 'Not available' : `${s.start}–${s.end} · ${s.slotMin}-min slots${s.capacity > 1 ? ` · ${s.capacity} per slot` : ''}`}</span></span>
              <span className="doc-load__bar" aria-label={`${n} of ${cap} booked`}><i style={{ width: off ? 0 : `${Math.min(100, (n / Math.max(1, cap)) * 100)}%` }} /></span>
              <span className="mono subtle">{off ? '—' : `${n}/${cap}`}</span>
            </div>
          );
        })}
      </div>
    </section>
  );

  let body;
  if (view === 'day') {
    body = (
      <div className="grid grid--main-side">
        <DataTable rows={L.ready ? dayRows : undefined} columns={columns} rowKey={(a) => a.id} onRowClick={(a) => set({ appt: a.id })}
          searchText={(a) => `${a.id} ${a.coupleId} ${name(a)} ${typeName(a)}`} searchPlaceholder="Search this day" exportName={`appointments-${date}`}
          emptyTitle={dayUnavailable(SPECIALIST_IDS[0], date) && date !== today ? 'No clinic on this day' : 'No appointments on this day'} />
        <div className="stack">{date === today && queueCard}{loadCard}</div>
      </div>
    );
  } else if (view === 'week') {
    body = (
      <div className="weekgrid" data-tour="table">
        {days.map((d) => {
          const items = byDate.get(d) ?? [];
          return (
            <div key={d} className={`weekgrid__day ${d === today ? 'is-today' : ''}`}>
              <button type="button" className="weekgrid__head" onClick={() => set({ view: 'day', date: d })}><span>{dayjs(d).format('ddd')}</span><strong>{dayjs(d).format('D MMM')}</strong><span className="subtle">{items.length}</span></button>
              <ul>
                {items.slice(0, 9).map((a) => <li key={a.id}><button type="button" className={`evt evt--${tone(a.status)}`} onClick={() => set({ appt: a.id })}><b>{a.time}</b> {name(a)}<span>{typeName(a)}</span></button></li>)}
                {items.length > 9 && <li><button type="button" className="linklike" onClick={() => set({ view: 'day', date: d })}>+{items.length - 9} more</button></li>}
                {!items.length && <li className="subtle weekgrid__none">—</li>}
              </ul>
            </div>
          );
        })}
      </div>
    );
  } else if (view === 'month') {
    body = (
      <div className="monthgrid" data-tour="table">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="monthgrid__dow">{d}</div>)}
        {monthDays.map((d) => {
          const items = byDate.get(d) ?? [];
          const inMonth = dayjs(d).month() === monthStart.month();
          const st = (k: string) => items.filter((a) => tone(a.status) === k).length;
          return (
            <button key={d} type="button" className={`monthgrid__cell ${inMonth ? '' : 'is-out'} ${d === today ? 'is-today' : ''}`} onClick={() => set({ view: 'day', date: d })}>
              <span className="monthgrid__n">{dayjs(d).date()}</span>
              {items.length > 0 && <strong className="monthgrid__count">{items.length}</strong>}
              <span className="monthgrid__dots">{['info', 'success', 'teal', 'violet', 'done', 'danger'].map((k) => st(k) ? <i key={k} className={`dot--${k}`} title={`${st(k)}`} /> : null)}</span>
            </button>
          );
        })}
      </div>
    );
  } else {
    body = (
      <DataTable rows={L.ready ? listRows : undefined} columns={columns.filter((c) => c.key !== 'act')} rowKey={(a) => a.id} onRowClick={(a) => set({ appt: a.id })}
        searchText={(a) => `${a.id} ${a.coupleId} ${name(a)} ${L.patientName(a.patientId)} ${typeName(a)} ${a.cycleId ?? ''}`}
        searchPlaceholder="Search patient, Couple ID, Cycle ID, appointment ID" initialSearch={params.get('q') ?? ''}
        filters={[
          { key: 'type', label: 'Type', options: cfg.appointmentTypes.map((t) => ({ value: t.id, label: t.name })), test: (a, v) => a.typeId === v },
          { key: 'fee', label: 'Fee', options: ['Payment pending', 'Paid', 'Package covered', 'Waived', 'Refunded'].map((t) => ({ value: t, label: t })), test: (a, v) => a.feeStatus === v },
          { key: 'when', label: 'Period', options: [{ value: 'today', label: 'Today' }, { value: 'future', label: 'Upcoming' }, { value: 'past', label: 'Past' }], test: (a, v) => (v === 'today' ? a.date === today : v === 'future' ? a.date > today : a.date < today) },
        ]}
        exportName="appointments" emptyTitle="No appointments match" />
    );
  }

  return (
    <ModulePage
      module="appointments"
      description="Book, confirm, check in and track every visit — linked to the patient, couple, cycle, package and bill."
      actions={<>
        <PrintLink kind="schedule" id="today" className="btn">Today’s schedule</PrintLink>
        <Link to="/appointments/book?walkin=1" className={`btn ${canBook ? '' : 'is-disabled'}`} aria-disabled={!canBook} title={canBook ? 'Register a patient who is here now' : 'Your role cannot book appointments'} onClick={(e) => !canBook && e.preventDefault()} data-tour="btn-walkin"><Footprints aria-hidden /> Walk-in</Link>
        <Link to="/appointments/book" className={`btn btn--primary ${canBook ? '' : 'is-disabled'}`} aria-disabled={!canBook} title={canBook ? undefined : 'Your role cannot book appointments'} onClick={(e) => !canBook && e.preventDefault()} data-tour="btn-book"><CalendarPlus aria-hidden /> Book appointment</Link>
      </>}
      summary={<SummaryStrip items={[
        { label: 'Today', value: todays.filter((a) => !['Cancelled', 'Rescheduled'].includes(a.status)).length },
        { label: 'To confirm', value: (all ?? []).filter((a) => a.status === 'Scheduled' && a.date >= today && a.date <= addDays(today, cfg.appointmentRules.confirmWithinDays)).length },
        { label: 'Waiting now', value: (q ?? []).length, tone: 'var(--c-accent-700)' },
        { label: 'In consultation', value: todays.filter((a) => a.status === 'In Consultation').length },
        { label: 'Completed today', value: todays.filter((a) => a.status === 'Completed').length, tone: 'var(--c-success)' },
        { label: 'Fees pending today', value: todays.filter((a) => a.feeStatus === 'Payment pending' && !['Cancelled', 'Rescheduled'].includes(a.status)).length, tone: 'var(--c-warning-700)' },
      ]} />}
    >
      {toolbar}
      {all && !all.length ? <EmptyState title="No appointments yet" action={canBook ? <button type="button" className="btn btn--primary" onClick={() => nav('/appointments/book')}>Book the first one</button> : undefined} /> : body}
      {openId && <AppointmentDrawer id={openId} onClose={() => set({ appt: null })} onOpen={(id) => set({ appt: id })} />}
      {checkin && <CheckInDialog a={checkin} name={name(checkin)} onClose={() => setCheckin(null)} />}
    </ModulePage>
  );
}
