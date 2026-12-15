/* Doctor-wise waiting list — part of the Appointments workspace (there is no separate queue module).
   One doctor at a time: who is with the doctor now, who is waiting (in arrival order) and who is due next. */
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Clock4, ExternalLink, UsersRound } from 'lucide-react';
import { useLookups } from '../../hooks/useLookups';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { useConfig } from '../../services/config';
import { SPECIALIST_IDS } from '../../data/reference';
import { completeAppointment, dayUnavailable, markWaiting, setDoctorDelay, startConsultation, toMin, typeName } from '../../services/scheduling';
import { emrLaunchPath } from '../../services/integrations/emr';
import { fmtTime, todayIST } from '../../utils/format';
import { errText } from './shared';
import type { Appointment } from '../../types/entities';

const PRESENT: Appointment['status'][] = ['Arrived', 'Waiting', 'In Consultation'];
const istHHMM = (iso: string) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(iso));
export const waitLabel = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} m`);
const firstName = (n: string) => n.replace(/^(?:Dr\.\s)?(\S+).*$/, '$1');

/** Waiting duration in minutes, from the recorded arrival time. */
function useMinutesSince() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 30000); return () => window.clearInterval(t); }, []);
  return (iso?: string) => (iso ? Math.max(0, Math.round((now - Date.parse(iso)) / 60000)) : 0);
}

/** Arrival compared with the booked time: early / on time / late (walk-ins have no booked slot). */
function arrivalNote(a: Appointment) {
  if (!a.checkedInAt) return null;
  const at = istHHMM(a.checkedInAt);
  if (a.walkIn) return { at, text: 'walk-in', tone: 'walkin' };
  const diff = toMin(at) - toMin(a.time);
  if (diff < -10) return { at, text: `early ${waitLabel(-diff)}`, tone: 'early' };
  if (diff > 10) return { at, text: `late ${waitLabel(diff)}`, tone: 'late' };
  return { at, text: 'on time', tone: 'ok' };
}

export function WaitingList({ appts, doctorFilter, selected, onSelect, onOpen, onCheckIn, name }: {
  appts: Appointment[];
  doctorFilter: string;
  selected: string | null;
  onSelect: (doctorId: string) => void;
  onOpen: (id: string) => void;
  onCheckIn: (a: Appointment) => void;
  name: (a: Appointment) => string;
}) {
  const L = useLookups();
  const { can } = useSession();
  const toast = useToast();
  const cfg = useConfig();
  const nav = useNavigate();
  const loc = useLocation();
  const since = useMinutesSince();
  const today = todayIST();
  const todays = appts.filter((a) => a.date === today);
  const docs = SPECIALIST_IDS.filter((d) => (!doctorFilter || d === doctorFilter));
  const onDuty = docs.filter((d) => !dayUnavailable(d, today));
  const off = docs.filter((d) => dayUnavailable(d, today));
  const present = (d: string) => todays.filter((a) => a.doctorId === d && PRESENT.includes(a.status));
  const busiest = onDuty.slice().sort((x, y) => present(y).length - present(x).length)[0];
  const doc = selected && onDuty.includes(selected) ? selected : busiest ?? docs[0];

  const canFront = can('appointment.arrive');
  const canClin = canFront || can('clinical.write');
  const clinician = can('clinical.write');
  const run = async (f: () => Promise<void>, ok: string, sub?: string) => { try { await f(); toast.success(ok, sub); } catch (e) { toast.error('Not updated', errText(e)); } };
  const start = async (a: Appointment) => {
    try {
      await startConsultation(a.id);
      if (clinician) nav(emrLaunchPath({ screen: 'consultation', patientId: a.patientId, cycleId: a.cycleId ?? undefined, encounterId: a.id, returnTo: loc.pathname + loc.search }));
      else toast.success('Called in for consultation', name(a));
    } catch (e) { toast.error('Not updated', errText(e)); }
  };

  const mine = doc ? present(doc) : [];
  const withDoctor = mine.filter((a) => a.status === 'In Consultation');
  const waiting = mine.filter((a) => a.status !== 'In Consultation').sort((x, y) => (x.checkedInAt ?? '').localeCompare(y.checkedInAt ?? '') || x.time.localeCompare(y.time));
  const due = doc ? todays.filter((a) => a.doctorId === doc && (a.status === 'Scheduled' || a.status === 'Confirmed')).sort((x, y) => x.time.localeCompare(y.time)).slice(0, 3) : [];
  const delay = doc ? cfg.delays[doc] ?? 0 : 0;
  const sch = doc ? cfg.schedules.find((s) => s.doctorId === doc) : undefined;
  const booked = doc ? todays.filter((a) => a.doctorId === doc && !['Cancelled', 'Rescheduled'].includes(a.status)).length : 0;
  const cap = sch ? Math.floor((toMin(sch.end) - toMin(sch.start) - sch.breaks.reduce((x, b) => x + toMin(b.end) - toMin(b.start), 0)) / sch.slotMin) * sch.capacity : 0;
  const uhid = (a: Appointment) => L.patients.get(a.patientId)?.uhid ?? '';

  const who = (a: Appointment, aside?: React.ReactNode) => (
    <span className="wl-who">
      <strong>{name(a)}</strong>
      {a.attendees === 'Couple' && <span className="badge">Couple</span>}
      {a.walkIn && <span className="badge badge--violet">Walk-in</span>}
      {aside}
    </span>
  );

  return (
    <section className="card wl" data-tour="queue" aria-labelledby="wl-title">
      <div className="card__head">
        <h2 id="wl-title"><UsersRound size={16} aria-hidden /> Waiting list</h2>
        <span className="subtle">Today · in arrival order</span>
      </div>
      <div className="card__body wl__body">
        {onDuty.length > 0 ? (
          <div className="segmented wl-docs" role="tablist" aria-label="Doctor">
            {onDuty.map((d) => {
              const n = present(d).filter((a) => a.status !== 'In Consultation').length;
              return (
                <button key={d} type="button" role="tab" aria-selected={d === doc} onClick={() => onSelect(d)} title={L.userName(d)} data-tour={`wl-doc-${d}`}>
                  {firstName(L.userName(d))} <span className={`wl-count ${n ? 'is-on' : ''}`}>{n}</span>
                </button>
              );
            })}
          </div>
        ) : <p className="subtle">{docs.length === 1 ? `${L.userName(docs[0])} is not available today.` : 'No doctor is available today.'}</p>}

        {doc && onDuty.includes(doc) && (
          <>
            <div className="wl-doc">
              <div>
                <strong>{L.userName(doc)}</strong>
                <span className="subtle">{sch ? `${sch.start}–${sch.end}` : ''} · {booked}/{cap} booked{delay ? ` · running ${delay} min late` : ''}</span>
              </div>
              {(can('appointment.manage') || clinician) && (
                <button type="button" className="btn btn--sm btn--ghost" title="Tell waiting patients the doctor is running late" onClick={() => void run(() => setDoctorDelay(doc, delay >= 45 ? 0 : delay + 15), delay >= 45 ? 'Delay cleared' : `Running ${delay + 15} min late`)}>
                  <Clock4 aria-hidden /> {delay >= 45 ? 'Clear delay' : delay ? `+15 min (now ${delay})` : 'Running late?'}
                </button>
              )}
            </div>

            {withDoctor.length > 0 && (
              <div className="wl-group">
                <h3 className="wl-group__h">With the doctor</h3>
                <ul className="wl-list">
                  {withDoctor.map((a) => (
                    <li key={a.id} className="wl-row is-consult">
                      <span className="wl-token wl-token--consult" aria-hidden>●</span>
                      <button type="button" className="wl-main" onClick={() => onOpen(a.id)}>
                        {who(a)}
                        <span className="wl-meta"><span className="mono">{uhid(a)}</span> · {typeName(a)}</span>
                        <span className="wl-meta">In consultation{a.consultStartAt ? ` since ${fmtTime(istHHMM(a.consultStartAt))}` : ''}</span>
                      </button>
                      <span className="wl-act">
                        {clinician && <button type="button" className="btn btn--sm btn--ghost btn--icon" aria-label="Open in EMR" title="Open the consultation in the EMR" onClick={() => nav(emrLaunchPath({ screen: 'consultation', patientId: a.patientId, cycleId: a.cycleId ?? undefined, encounterId: a.id, returnTo: loc.pathname + loc.search }))}><ExternalLink aria-hidden /></button>}
                        {canClin && <button type="button" className="btn btn--sm" onClick={() => void run(() => completeAppointment(a.id), 'Consultation completed', name(a))}>Complete</button>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="wl-group">
              <h3 className="wl-group__h">Waiting <span className="subtle">{waiting.length}</span></h3>
              {waiting.length ? (
                <ol className="wl-list">
                  {waiting.map((a, i) => {
                    const arr = arrivalNote(a);
                    const m = since(a.checkedInAt);
                    return (
                      <li key={a.id} className="wl-row">
                        <span className="wl-token" title="Queue number">{i + 1}</span>
                        <button type="button" className="wl-main" onClick={() => onOpen(a.id)}>
                          {who(a, <span className={`wl-wait ${m + delay > 30 ? 'is-long' : ''}`} title={delay ? `Waiting ${m} min + doctor ${delay} min late` : 'Waiting since arrival'}>{waitLabel(m)}</span>)}
                          <span className="wl-meta">{typeName(a)}{a.walkIn ? '' : ` · booked ${fmtTime(a.time)}`}</span>
                          <span className="wl-meta wl-meta--wrap">
                            <span className="mono">{uhid(a)}</span> · arrived {arr ? fmtTime(arr.at) : '—'}
                            {arr && arr.tone !== 'ok' && arr.tone !== 'walkin' && <em className={`wl-arr wl-arr--${arr.tone}`}>{arr.text}</em>}
                          </span>
                        </button>
                        <span className="wl-act">
                          {a.status === 'Arrived'
                            ? canClin && <button type="button" className="btn btn--sm" onClick={() => void run(() => markWaiting(a.id), 'Waiting for the doctor', name(a))}>Mark waiting</button>
                            : canClin && <button type="button" className="btn btn--sm btn--primary" onClick={() => void start(a)} data-tour={i === 0 ? 'wl-start' : undefined}>{clinician ? <>Start <ExternalLink aria-hidden /></> : 'Call in'}</button>}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              ) : <p className="subtle wl-empty">No one is waiting for {L.userName(doc)}.</p>}
            </div>

            {due.length > 0 && (
              <div className="wl-group">
                <h3 className="wl-group__h">Due next</h3>
                <ul className="wl-list wl-list--due">
                  {due.map((a) => (
                    <li key={a.id} className="wl-row is-due">
                      <span className="wl-token wl-token--due mono">{a.time}</span>
                      <button type="button" className="wl-main" onClick={() => onOpen(a.id)}>
                        {who(a)}
                        <span className="wl-meta"><span className="mono">{uhid(a)}</span> · {typeName(a)} · {a.status === 'Confirmed' ? 'confirmed' : 'not confirmed yet'}</span>
                      </button>
                      <span className="wl-act">{canFront && <button type="button" className="btn btn--sm" onClick={() => onCheckIn(a)}>Check in</button>}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        {off.length > 0 && <p className="subtle wl-off">Not available today: {off.map((d) => L.userName(d)).join(', ')}</p>}
      </div>
    </section>
  );
}
