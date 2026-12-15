import { PrintLink } from '../../components/ui/PrintLink';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck2, CalendarClock, CircleSlash, IndianRupee, Play, Ban, UserCheck, CheckCheck, BadgePercent, MessageSquare, Undo2, Hourglass } from 'lucide-react';
import { Drawer } from '../../components/ui/Overlay';
import { KV } from '../../components/ui/Misc';
import { IdChip } from '../../components/ui/IdChip';
import { useLookups } from '../../hooks/useLookups';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { EmrLaunch } from '../../components/ui/EmrLaunch';
import { confirmAppointment, startConsultation, completeAppointment, returnToWaiting, markWaiting, queue, typeName } from '../../services/scheduling';
import { fmtDate, fmtDateTime, fmtINR, fmtTime, todayIST } from '../../utils/format';
import { ApptStatus, apptLabel, CancelDialog, CheckInDialog, CollectFeeDialog, errText, FeeTag, NoShowDialog, RescheduleDialog, WaiveFeeDialog } from './shared';
import type { Appointment } from '../../types/entities';

type Dlg = 'checkin' | 'reschedule' | 'cancel' | 'noshow' | 'fee' | 'waive' | null;

/** A contextual action: hidden when irrelevant, disabled with a reason when not allowed. */
function Act({ show, why, onClick, children, primary, danger, tour }: { show: boolean; why?: string | null; onClick: () => void; children: ReactNode; primary?: boolean; danger?: boolean; tour?: string }) {
  if (!show) return null;
  return (
    <span className="act" title={why ?? undefined}>
      <button type="button" className={`btn btn--sm ${primary ? 'btn--primary' : danger ? 'btn--danger-ghost' : ''}`} disabled={!!why} onClick={onClick} data-tour={tour}>{children}</button>
      {why && <span className="act__why">{why}</span>}
    </span>
  );
}

export function AppointmentDrawer({ id, onClose, onOpen }: { id: string; onClose: () => void; onOpen: (id: string) => void }) {
  const L = useLookups();
  const { can } = useSession();
  const toast = useToast();
  const a = useLive(() => db.appointments.get(id), [id]);
  const q = useLive(async () => (a && (a.status === 'Waiting' || a.status === 'Arrived') ? (await queue(a.doctorId)).find((x) => x.id === a.id) : undefined), [a?.status, a?.id]);
  const [dlg, setDlg] = useState<Dlg>(null);
  if (!a) return null;
  const today = todayIST();
  const name = a.attendees === 'Couple' ? L.coupleName(a.coupleId) : L.patientName(a.patientId);
  const run = async (f: () => Promise<void>, ok: string) => { try { await f(); toast.success(ok, `${name} · ${typeName(a)}`); } catch (e) { toast.error('Not updated', errText(e)); } };
  const canManage = can('appointment.manage');
  const canFront = can('appointment.arrive');
  const canClin = can('appointment.arrive') || can('clinical.write');
  const open = ['Scheduled', 'Confirmed'].includes(a.status);
  const role = (ok: boolean) => (ok ? null : 'Your role cannot do this');
  const feeOpen = a.feeStatus === 'Payment pending';
  return (
    <Drawer wide title={<span className="mono">{a.id}</span>} subtitle={<>{name} · {typeName(a)} · {fmtDate(a.date)} {fmtTime(a.time)}</>} onClose={onClose}
      footer={
        <div className="drawer-actions" data-tour="appt-actions">
          {!['Cancelled', 'Rescheduled'].includes(a.status) && <PrintLink kind="appointment" id={a.id}>Confirmation</PrintLink>}
          <Act show={a.status === 'Scheduled'} why={role(canManage)} onClick={() => run(() => confirmAppointment(a.id), 'Confirmed')}><CalendarCheck2 aria-hidden /> Confirm</Act>
          <Act show={open} primary why={!canFront ? 'Your role cannot check patients in' : a.date !== today ? (a.date > today ? 'Check-in opens on the appointment day' : 'Past date — reschedule or mark no-show') : null} onClick={() => setDlg('checkin')} tour="btn-checkin"><UserCheck aria-hidden /> Check in</Act>
          <Act show={a.status === 'Waiting' || a.status === 'Arrived'} primary why={role(canClin)} onClick={() => run(() => startConsultation(a.id), 'Consultation started')}><Play aria-hidden /> Start consultation</Act>
          {a.status === 'In Consultation' && can('clinical.write') && <EmrLaunch screen="consultation" patientId={a.patientId} cycleId={a.cycleId ?? undefined} encounterId={a.id} className="btn btn--primary" tour="btn-consult-emr">Write note in EMR</EmrLaunch>}
          <Act show={['Waiting', 'Arrived', 'In Consultation'].includes(a.status)} why={role(canClin)} onClick={() => run(() => completeAppointment(a.id), 'Completed')}><CheckCheck aria-hidden /> Complete</Act>
          <Act show={a.status === 'Arrived'} why={role(canClin)} onClick={() => run(() => markWaiting(a.id), 'Waiting for the doctor')}><Hourglass aria-hidden /> Mark waiting</Act>
          <Act show={a.status === 'In Consultation'} why={role(canClin)} onClick={() => run(() => returnToWaiting(a.id), 'Back in the waiting list')}><Undo2 aria-hidden /> Back to waiting</Act>
          <Act show={open || a.status === 'No Show'} why={!canManage ? 'Your role cannot reschedule' : (a.rescheduleCount ?? 0) >= 2 ? 'Reschedule limit reached' : null} onClick={() => setDlg('reschedule')}><CalendarClock aria-hidden /> Reschedule</Act>
          <Act show={feeOpen} why={role(can('billing.payment'))} onClick={() => setDlg('fee')}><IndianRupee aria-hidden /> Collect {fmtINR(a.fee ?? 0)}</Act>
          <Act show={feeOpen} why={can('billing.approve') ? null : 'Needs manager approval rights'} onClick={() => setDlg('waive')}><BadgePercent aria-hidden /> Waive</Act>
          <Act show={open} why={!canFront ? 'Your role cannot do this' : a.date > today ? 'Only on or after the appointment day' : null} onClick={() => setDlg('noshow')}><CircleSlash aria-hidden /> No-show</Act>
          <Act show={open} danger why={role(canManage)} onClick={() => setDlg('cancel')}><Ban aria-hidden /> Cancel</Act>
        </div>
      }>
      <div className="stack">
        <div className="appt-hero">
          <ApptStatus a={a} />
          {a.walkIn && <span className="badge badge--violet">Walk-in</span>}
          {q && <span className="badge badge--teal">Queue #{q.position} · waiting {q.waitingMin} min{q.doctorDelay ? ` · doctor +${q.doctorDelay} min` : ''}</span>}
          <FeeTag a={a} />
        </div>
        <KV items={[
          ['Patient', a.attendees === 'Couple' ? <>{L.coupleName(a.coupleId)} <span className="badge">Couple visit</span></> : <>{L.patientName(a.patientId)} <span className="subtle">({a.attendees === 'Male' ? 'male' : 'female'} partner)</span></>],
          ['Couple', <Link key="c" className="linklike" to={`/patients/${a.coupleId}`}>{a.coupleId}</Link>],
          ['Type', <>{typeName(a)} <span className="subtle">· {a.department ?? 'Reproductive Medicine'} · {a.durationMin} min</span></>],
          ['Doctor', L.userName(a.doctorId)],
          ['When', `${fmtDate(a.date)} · ${fmtTime(a.time)}`],
          ['Cycle', a.cycleId ? <IdChip key="y" id={a.cycleId} to={`/cycles?cycle=${a.cycleId}`} /> : '—'],
          ['Fee', a.fee ? <>{fmtINR(a.fee)} {a.serviceCode && <span className="mono subtle">{a.serviceCode}</span>}</> : 'No fee'],
          ['Invoice', a.invoiceId ? <Link key="i" className="linklike mono" to={`/billing?invoice=${a.invoiceId}`}>{a.invoiceId}</Link> : a.packageAssignmentId ? <span className="mono">Package {a.packageAssignmentId}</span> : '—'],
          ['Checked in', a.checkedInAt ? `${fmtDateTime(a.checkedInAt)}${a.identityVerified ? ' · identity verified' : ''}` : '—'],
          ['Notification', a.notification ? <span><MessageSquare size={13} aria-hidden /> SMS {a.notification === 'Sent' ? 'sent' : 'failed — retry from the queue'} <span className="sim-tag">SIM</span></span> : '—'],
          ...(a.rescheduledFrom ? [['Rescheduled from', <button key="f" type="button" className="linklike mono" onClick={() => onOpen(a.rescheduledFrom!)}>{a.rescheduledFrom}</button>] as [ReactNode, ReactNode]] : []),
          ...(a.rescheduledTo ? [['Moved to', <button key="t" type="button" className="linklike mono" onClick={() => onOpen(a.rescheduledTo!)}>{a.rescheduledTo}</button>] as [ReactNode, ReactNode]] : []),
          ...(a.cancelReason ? [['Cancelled', `${a.cancelledByKind ?? ''}: ${a.cancelReason}`] as [ReactNode, ReactNode]] : []),
          ...(a.remarks ? [['Remarks', a.remarks] as [ReactNode, ReactNode]] : []),
        ]} />
        <section>
          <h3 className="mini-title">Status history</h3>
          <ol className="audit-tl">
            {(a.history ?? [{ at: a.createdAt, byUserId: '', from: null, to: a.status, note: 'Imported record' }]).slice().reverse().map((h, i) => (
              <li key={i}><span className="audit-tl__dot" aria-hidden /><div><strong>{h.from ? `${apptLabel(h.from)} → ` : ''}{apptLabel(h.to)}</strong><p className="subtle">{fmtDateTime(h.at)}{h.byUserId ? ` · ${L.userName(h.byUserId)}` : ''}{h.note ? ` · ${h.note}` : ''}</p></div></li>
            ))}
          </ol>
        </section>
      </div>
      {dlg === 'checkin' && <CheckInDialog a={a} name={name} onClose={() => setDlg(null)} />}
      {dlg === 'reschedule' && <RescheduleDialog a={a} onClose={() => setDlg(null)} onDone={(nid) => { setDlg(null); onOpen(nid); }} />}
      {dlg === 'cancel' && <CancelDialog a={a} onClose={() => setDlg(null)} />}
      {dlg === 'noshow' && <NoShowDialog a={a} onClose={() => setDlg(null)} />}
      {dlg === 'fee' && <CollectFeeDialog a={a} onClose={() => setDlg(null)} />}
      {dlg === 'waive' && <WaiveFeeDialog a={a} onClose={() => setDlg(null)} />}
    </Drawer>
  );
}

export type { Appointment };
