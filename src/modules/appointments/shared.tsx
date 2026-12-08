/* Appointment UI atoms and focused-task dialogs (check-in, reschedule, cancel, no-show, fee). */
import { useEffect, useMemo, useState } from 'react';
import { CircleAlert, ShieldCheck } from 'lucide-react';
import { Dialog } from '../../components/ui/Overlay';
import { StatusBadge } from '../../components/ui/Badge';
import { useToast } from '../../store/toast';
import { useSession } from '../../store/session';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useConfig } from '../../services/config';
import { cancelAppointment, checkIn, collectAppointmentFee, markNoShow, rescheduleAppointment, slotsFor, waiveFee, checkSlot, type Slot } from '../../services/scheduling';
import { advanceBalance } from '../../services/billing/service';
import { addDays, fmtDate, fmtINR, fmtTime, todayIST } from '../../utils/format';
import type { Appointment, Payment } from '../../types/entities';

export const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Business labels: legacy stored values read as the brief’s statuses. */
export const apptLabel = (s: Appointment['status']) => (s === 'Scheduled' ? 'Booked' : s === 'Arrived' ? 'Checked in' : s);
export function ApptStatus({ a, size }: { a: Pick<Appointment, 'status' | 'date'>; size?: 'sm' }) {
  if ((a.status === 'Scheduled' || a.status === 'Confirmed') && a.date < todayIST()) return <StatusBadge status="Overdue" size={size} />;
  return <StatusBadge status={apptLabel(a.status)} size={size} />;
}
export function FeeTag({ a }: { a: Appointment }) {
  if (!a.feeStatus || a.feeStatus === 'Not applicable') return <span className="subtle">—</span>;
  return <StatusBadge status={a.feeStatus} size="sm" />;
}

/** Slot picker: every state is visible, unavailable slots say why. */
export function SlotGrid({ doctorId, date, durationMin, value, onPick, ignoreId }: { doctorId: string; date: string; durationMin?: number; value: string | null; onPick: (t: string) => void; ignoreId?: string }) {
  const res = useLive(() => slotsFor(doctorId, date, durationMin), [doctorId, date, durationMin, ignoreId]);
  if (!res) return <div className="slotgrid__msg">Loading slots…</div>;
  if (res.reason) return <div className="slotgrid__msg is-off"><CircleAlert aria-hidden /> {res.reason}</div>;
  const free = res.slots.filter((s) => s.state === 'free').length;
  return (
    <div className="slotgrid-wrap">
      <div className="slotgrid__legend"><span><i className="is-free" /> Free ({free})</span><span><i className="is-full" /> Full</span><span><i className="is-break" /> Break / blocked</span><span><i className="is-past" /> Past</span></div>
      <div className="slotgrid" role="listbox" aria-label="Available times" data-tour="slot-grid">
        {res.slots.map((s: Slot) => (
          <button key={s.time} type="button" role="option" aria-selected={value === s.time} className={`slot is-${s.state} ${value === s.time ? 'is-on' : ''}`} disabled={s.state !== 'free'} onClick={() => onPick(s.time)}
            title={s.state === 'free' ? `${s.booked}/${s.capacity} booked` : s.state === 'full' ? `Full (${s.booked}/${s.capacity})` : s.state === 'past' ? 'Time has passed' : s.note ?? s.state}>
            {s.time}
            {s.capacity > 1 && s.state === 'free' && <small>{s.capacity - s.booked} left</small>}
          </button>
        ))}
      </div>
    </div>
  );
}

export function CheckInDialog({ a, name, onClose }: { a: Appointment; name: string; onClose: () => void }) {
  const toast = useToast();
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const p = useLive(() => db.patients.get(a.patientId), [a.patientId]);
  return (
    <Dialog title={`Check in ${name}`} onClose={onClose} tour="checkin-dialog" footer={<>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn btn--primary" disabled={!ok} title={!ok ? 'Confirm identity first' : undefined} data-tour="btn-confirm-checkin" onClick={async () => {
        try {
          const r = await checkIn(a.id, { identityVerified: ok });
          toast.success(`Checked in · queue #${r.position}`, `${name} arrived ${r.arrival}${r.arrival !== 'on time' ? ` (${r.minutes} min)` : ''}`);
          onClose();
        } catch (e) { setErr(errText(e)); }
      }}>Check in</button>
    </>}>
      <div className="stack">
        <p className="subtle">Appointment <span className="mono">{a.id}</span> · {fmtTime(a.time)}. Arrival time is recorded now and the patient joins the doctor’s queue.</p>
        <label className="idcheck">
          <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} data-tour="chk-identity" />
          <ShieldCheck aria-hidden />
          <span><strong>Identity verified</strong><span>UHID <b className="mono">{p?.uhid}</b> · DOB {p ? fmtDate(p.dob) : '…'} · mobile {p?.phone} matched with photo ID</span></span>
        </label>
        {err && <p className="field__error">{err}</p>}
      </div>
    </Dialog>
  );
}

export function RescheduleDialog({ a, onClose, onDone }: { a: Appointment; onClose: () => void; onDone: (id: string) => void }) {
  const toast = useToast();
  const { role } = useSession();
  const cfg = useConfig();
  const [date, setDate] = useState(a.date >= todayIST() ? addDays(a.date, 1) : addDays(todayIST(), 1));
  const [time, setTime] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [errs, setErrs] = useState<string[]>([]);
  const used = a.rescheduleCount ?? 0;
  const left = cfg.appointmentRules.maxReschedules - used;
  useEffect(() => setTime(null), [date]);
  useEffect(() => { if (time) void checkSlot({ ...a, date, time, typeId: a.typeId }, a.id).then(setErrs); else setErrs([]); }, [a, date, time]);
  const blocked = left <= 0 ? `Reschedule limit reached (${cfg.appointmentRules.maxReschedules}).` : !time ? 'Pick a new time.' : reason.trim().length < 3 ? 'Record a reason.' : errs[0] ?? null;
  return (
    <Dialog title="Reschedule appointment" onClose={onClose} footer={<>
      <span className="subtle" style={{ marginRight: 'auto', fontSize: 12 }}>{left > 0 ? `${left} reschedule${left === 1 ? '' : 's'} left` : 'No reschedules left'}</span>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn btn--primary" disabled={!!blocked} title={blocked ?? undefined} onClick={async () => {
        try {
          const id = await rescheduleAppointment(a.id, date, time!, reason, { authorised: a.status === 'Completed' && role === 'admin' });
          toast.success('Rescheduled', `New ${id} on ${fmtDate(date)} ${time}. Original kept as Rescheduled.`);
          onDone(id);
        } catch (e) { setErrs([errText(e)]); }
      }}>Move appointment</button>
    </>}>
      <div className="stack">
        <p className="subtle">Currently {fmtDate(a.date)} at {fmtTime(a.time)}. The original record is kept with its history; package coverage moves with the visit.</p>
        <label className="field"><span className="field__label">New date</span><input type="date" className="input" value={date} min={todayIST()} onChange={(e) => setDate(e.target.value)} /></label>
        <SlotGrid doctorId={a.doctorId} date={date} durationMin={a.durationMin} value={time} onPick={setTime} ignoreId={a.id} />
        <label className="field"><span className="field__label">Reason <span className="field__req">*</span></span><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Patient request — travelling" /></label>
        {errs.length > 0 && <ul className="findings">{errs.map((e) => <li key={e} className="finding finding--hard"><CircleAlert aria-hidden /><div><strong>{e}</strong></div></li>)}</ul>}
      </div>
    </Dialog>
  );
}

export function CancelDialog({ a, onClose }: { a: Appointment; onClose: () => void }) {
  const toast = useToast();
  const { can } = useSession();
  const cfg = useConfig().appointmentRules;
  const [reason, setReason] = useState('');
  const [by, setBy] = useState<NonNullable<Appointment['cancelledByKind']>>('Patient');
  const [err, setErr] = useState<string | null>(null);
  const hours = (Date.parse(`${a.date}T${a.time}:00+05:30`) - Date.now()) / 36e5;
  const pct = hours >= cfg.cancelFullRefundHours ? 100 : hours > 0 ? cfg.cancelPartialRefundPct : 0;
  return (
    <Dialog title="Cancel appointment" onClose={onClose} footer={<>
      <button type="button" className="btn" onClick={onClose}>Keep appointment</button>
      <button type="button" className="btn btn--danger" disabled={reason.trim().length < 3} title={reason.trim().length < 3 ? 'Record the reason' : undefined} onClick={async () => {
        try {
          const r = await cancelAppointment(a.id, { reason, by });
          toast.success('Appointment cancelled', r.refundId ? `Slot released. Refund ${r.refundId} for ${fmtINR(r.refundAmount)} sent for approval.` : 'Slot released. No refund due.');
          onClose();
        } catch (e) { setErr(errText(e)); }
      }}>Cancel appointment</button>
    </>}>
      <div className="stack">
        <div className="segmented" role="group" aria-label="Cancelled by">
          {(['Patient', 'Reception', 'Authorised staff'] as const).map((k) => (
            <button key={k} type="button" aria-pressed={by === k} disabled={k === 'Authorised staff' && !can('billing.approve')} title={k === 'Authorised staff' && !can('billing.approve') ? 'Manager / administrator only' : undefined} onClick={() => setBy(k)}>{k}</button>
          ))}
        </div>
        <label className="field"><span className="field__label">Reason <span className="field__req">*</span></span><textarea className="textarea" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is the visit cancelled?" /></label>
        {a.feeStatus === 'Paid' ? (
          <div className="finding finding--info"><CircleAlert aria-hidden /><div><strong>Refund policy: {pct}% of the fee</strong><span>{hours >= cfg.cancelFullRefundHours ? `Cancelled ≥ ${cfg.cancelFullRefundHours} h before the visit.` : hours > 0 ? `Less than ${cfg.cancelFullRefundHours} h before the visit.` : 'The visit time has passed — no refund.'} A refund request is raised for approval; nothing is refunded automatically.</span></div></div>
        ) : a.feeStatus === 'Package covered' ? (
          <p className="subtle">Package utilisation for this visit will be reversed.</p>
        ) : null}
        {err && <p className="field__error">{err}</p>}
      </div>
    </Dialog>
  );
}

export function NoShowDialog({ a, onClose }: { a: Appointment; onClose: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <Dialog title="Mark as no-show" onClose={onClose} footer={<>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn btn--danger" onClick={async () => {
        try { await markNoShow(a.id, reason); toast.success('Marked no-show', 'The visit can still be rescheduled.'); onClose(); } catch (e) { setErr(errText(e)); }
      }}>Mark no-show</button>
    </>}>
      <p className="subtle">No-show is never set automatically — only by this explicit action. Any package utilisation is reversed.</p>
      <label className="field"><span className="field__label">Note (optional)</span><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Not reachable on phone" /></label>
      {err && <p className="field__error">{err}</p>}
    </Dialog>
  );
}

export function CollectFeeDialog({ a, onClose }: { a: Appointment; onClose: () => void }) {
  const toast = useToast();
  const [mode, setMode] = useState<Payment['mode']>('UPI');
  const [ref, setRef] = useState('');
  const [adv, setAdv] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const advances = useLive(async () => {
    const ps = (await db.payments.where('coupleId').equals(a.coupleId).toArray()).filter((p) => p.advance);
    const out: { p: Payment; available: number }[] = [];
    for (const p of ps) { const b = await advanceBalance(p.id); if (b.available > 0) out.push({ p, available: b.available }); }
    return out;
  }, [a.coupleId]);
  const usable = useMemo(() => (advances ?? []).filter((x) => x.available >= (a.fee ?? 0)), [advances, a.fee]);
  return (
    <Dialog title={`Collect fee · ${fmtINR(a.fee ?? 0)}`} onClose={onClose} footer={<>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn btn--primary" data-tour="btn-collect-fee" onClick={async () => {
        try {
          const r = await collectAppointmentFee(a.id, { mode, reference: ref, advancePaymentId: adv || undefined });
          toast.success('Fee collected', `Invoice ${r.invoiceId} · ${adv ? 'allocation' : 'receipt'} ${r.receiptId}. Visit status unchanged.`);
          onClose();
        } catch (e) { setErr(errText(e)); }
      }}>Collect {fmtINR(a.fee ?? 0)}</button>
    </>}>
      <div className="stack">
        <p className="subtle">Package coverage is checked again before charging — a covered or already-paid visit is never charged twice. Payment does not change the visit status.</p>
        {usable.length > 0 && (
          <label className="field"><span className="field__label">Pay from</span>
            <select className="select" value={adv} onChange={(e) => setAdv(e.target.value)}>
              <option value="">New payment</option>
              {usable.map((x) => <option key={x.p.id} value={x.p.id}>Advance {x.p.id} · {fmtINR(x.available)} available</option>)}
            </select>
          </label>
        )}
        {!adv && (
          <div className="form-grid">
            <label className="field"><span className="field__label">Mode</span><select className="select" value={mode} onChange={(e) => setMode(e.target.value as Payment['mode'])}>{(['UPI', 'Card', 'Cash', 'NEFT', 'Bank Transfer', 'Cheque', 'Payment Gateway'] as const).map((m) => <option key={m}>{m}</option>)}</select></label>
            {mode !== 'Payment Gateway' && <label className="field"><span className="field__label">Reference {mode !== 'Cash' && <span className="field__req">*</span>}</span><input className="input" value={ref} onChange={(e) => setRef(e.target.value)} placeholder={mode === 'Cash' ? 'Optional' : 'Transaction no.'} /></label>}
          </div>
        )}
        {mode === 'Payment Gateway' && !adv && <p className="subtle"><span className="sim-tag">SIMULATED</span> The gateway response is simulated; switch it to timeout/failure in the Demo Centre.</p>}
        {err && <p className="field__error">{err}</p>}
      </div>
    </Dialog>
  );
}

export function WaiveFeeDialog({ a, onClose }: { a: Appointment; onClose: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <Dialog title="Waive consultation fee" onClose={onClose} footer={<>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn btn--primary" disabled={reason.trim().length < 5} onClick={async () => {
        try { await waiveFee(a.id, reason); toast.success('Fee waived', `${fmtINR(a.fee ?? 0)} waived and audited.`); onClose(); } catch (e) { setErr(errText(e)); }
      }}>Waive fee</button>
    </>}>
      <label className="field"><span className="field__label">Reason <span className="field__req">*</span></span><textarea className="textarea" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Approved reason (minimum 5 characters)" /></label>
      {err && <p className="field__error">{err}</p>}
    </Dialog>
  );
}
