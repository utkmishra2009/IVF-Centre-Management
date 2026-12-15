/* ==========================================================================
   Appointment scheduling & lifecycle.
   Slots come from the doctor-schedule master (working days and hours,
   breaks, holidays, blocks, slot length, capacity, buffer) and existing
   bookings. One couple visit = one appointment record (never duplicated).
   ========================================================================== */
import { db } from '../data/db';
import { can, type Action } from '../config/permissions';
import { getActor, nextId, writeAudit } from './repository';
import { emitAction, APPOINTMENT_TRANSITIONS } from './workflows';
import { getConfig, saveConfig, type AppointmentTypeDef, type DoctorSchedule } from './config';
import { coverage, utilise, reverseUtilisation } from './billing/packages';
import { allocateAdvance, collectPayment, createInvoiceInternal, invoiceCalc, refundable, requestRefund } from './billing/service';
import { sendMessage } from './integrations/systems';
import { USERS } from '../data/reference';
import { nowISO, todayIST } from '../utils/format';
import type { Appointment, AppointmentType, Payment } from '../types/entities';

const need = (...a: Action[]) => {
  if (!a.some((x) => can(getActor().roleId, x))) throw new Error('Your current role is not permitted to perform this action.');
};
const DAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
export const LIVE: Appointment['status'][] = ['Draft', 'Scheduled', 'Confirmed', 'Arrived', 'Waiting', 'In Consultation', 'Completed'];
export const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const toHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const nowHHMM = () => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date());
const docName = (id: string) => USERS.find((u) => u.id === id)?.name ?? id;

export const typeDef = (id?: string | null): AppointmentTypeDef | undefined => getConfig().appointmentTypes.find((t) => t.id === id);
export const typeForLegacy = (t: AppointmentType) => getConfig().appointmentTypes.find((x) => x.legacyType === t && x.active);
export const typeName = (a: Pick<Appointment, 'typeId' | 'type'>) => typeDef(a.typeId)?.name ?? a.type;
export const scheduleOf = (doctorId: string): DoctorSchedule | undefined => getConfig().schedules.find((s) => s.doctorId === doctorId);

export interface Slot { time: string; state: 'free' | 'full' | 'break' | 'blocked' | 'past'; booked: number; capacity: number; note?: string }

/** Whole-day availability for a doctor (null = available). */
export function dayUnavailable(doctorId: string, date: string): string | null {
  const cfg = getConfig();
  const sch = scheduleOf(doctorId);
  const doc = USERS.find((u) => u.id === doctorId);
  if (!doc || !doc.active || !sch) return 'Select an available doctor.';
  const h = cfg.holidays.find((x) => x.date === date);
  if (h) return `${date} is a centre holiday (${h.name}).`;
  const wd = new Date(`${date}T12:00:00`).getDay();
  if (!sch.workDays.includes(wd) || (cfg.doctorOffDays[doctorId] ?? []).includes(wd)) return `${doc.name} does not consult on ${DAYS[wd]}.`;
  return null;
}

export async function slotsFor(doctorId: string, date: string, durationMin?: number): Promise<{ slots: Slot[]; reason: string | null }> {
  const reason = dayUnavailable(doctorId, date);
  if (reason) return { slots: [], reason };
  const sch = scheduleOf(doctorId)!;
  const cfg = getConfig();
  const dur = durationMin ?? sch.slotMin;
  const appts = (await db.appointments.where('date').equals(date).toArray()).filter((a) => a.doctorId === doctorId && LIVE.includes(a.status));
  const blocks = cfg.blocks.filter((b) => b.doctorId === doctorId && b.date === date);
  const out: Slot[] = [];
  const isToday = date === todayIST();
  const now = toMin(nowHHMM());
  for (let m = toMin(sch.start); m + dur <= toMin(sch.end); m += sch.slotMin) {
    const t = toHHMM(m);
    const brk = sch.breaks.find((b) => m < toMin(b.end) && m + dur > toMin(b.start));
    const blk = blocks.find((b) => m < toMin(b.end) && m + dur > toMin(b.start));
    const booked = appts.filter((a) => { const s = toMin(a.time); return m >= s && m < s + Math.max(sch.slotMin, a.durationMin) + sch.bufferMin; }).length;
    out.push({ time: t, booked, capacity: sch.capacity, state: brk ? 'break' : blk ? 'blocked' : isToday && m < now ? 'past' : booked >= sch.capacity ? 'full' : 'free', note: brk?.label ?? blk?.reason });
  }
  return { slots: out, reason: null };
}

export interface BookInput {
  coupleId: string;
  patientId: string;
  type?: AppointmentType;
  typeId?: string;
  attendees?: Appointment['attendees'];
  date: string;
  time: string;
  doctorId: string;
  cycleId?: string | null;
  walkIn?: boolean;
  remarks?: string;
}

/** Every rule that decides whether this booking is allowed; returns human-readable problems. */
export async function checkSlot(i: BookInput, ignoreId?: string): Promise<string[]> {
  const errs: string[] = [];
  const def = i.typeId ? typeDef(i.typeId) : i.type ? typeForLegacy(i.type) : undefined;
  if (i.typeId && !def) errs.push('Select an appointment type.');
  if (def && !def.active) errs.push(`${def.name} is inactive in the appointment-type master.`);
  const couple = await db.couples.get(i.coupleId);
  const patient = await db.patients.get(i.patientId);
  if (!couple) errs.push('Select a couple.');
  if (!patient || patient.coupleId !== i.coupleId) errs.push('The patient is not a partner of this couple.');
  if (patient && (!patient.phone || !patient.dob)) errs.push(`${patient.firstName} ${patient.lastName} is missing a mobile number or date of birth — complete the registration first.`);
  if (i.cycleId) { const cy = await db.cycles.get(i.cycleId); if (!cy || cy.coupleId !== i.coupleId) errs.push(`Cycle ${i.cycleId} does not belong to this couple.`); }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.date)) errs.push('Select a valid date.');
  else if (i.date < todayIST()) errs.push('Appointments cannot be booked in the past.');
  if (!/^\d{2}:\d{2}$/.test(i.time)) errs.push('Select a time.');
  if (errs.length) return errs;
  const day = dayUnavailable(i.doctorId, i.date);
  if (day) return [day];
  const sch = scheduleOf(i.doctorId)!;
  const dur = def?.durationMin ?? sch.slotMin;
  const m = toMin(i.time);
  if (m < toMin(sch.start) || m >= toMin(sch.end)) errs.push(`Outside clinic hours for ${docName(i.doctorId)} (${sch.start}–${sch.end}).`);
  else if (m + dur > toMin(sch.end)) errs.push(`A ${dur}-minute visit at ${i.time} would run past ${docName(i.doctorId)}’s last slot (ends ${sch.end}).`);
  if (!i.walkIn && (m - toMin(sch.start)) % sch.slotMin !== 0) errs.push(`Slots start every ${sch.slotMin} minutes (e.g. ${sch.start}, ${toHHMM(toMin(sch.start) + sch.slotMin)}).`);
  if (!i.walkIn && i.date === todayIST() && m < toMin(nowHHMM())) errs.push('This time has already passed today.');
  const brk = sch.breaks.find((b) => m < toMin(b.end) && m + dur > toMin(b.start));
  if (brk) errs.push(`${i.time} falls in ${docName(i.doctorId)}’s ${brk.label.toLowerCase()} break (${brk.start}–${brk.end}).`);
  const blk = getConfig().blocks.find((b) => b.doctorId === i.doctorId && b.date === i.date && m < toMin(b.end) && m + dur > toMin(b.start));
  if (blk) errs.push(`${docName(i.doctorId)} is blocked ${blk.start}–${blk.end} (${blk.reason}).`);
  const sameDay = (await db.appointments.where('date').equals(i.date).toArray()).filter((a) => a.id !== ignoreId && LIVE.includes(a.status) && a.status !== 'Completed');
  if (!i.walkIn) {
    const overlapping = sameDay.filter((a) => a.doctorId === i.doctorId && m >= toMin(a.time) && m < toMin(a.time) + Math.max(sch.slotMin, a.durationMin) + sch.bufferMin);
    if (overlapping.length >= sch.capacity) errs.push(`${docName(i.doctorId)} already has an appointment at ${i.time} — slot full (capacity ${sch.capacity}).`);
  }
  const attendees = i.attendees ?? def?.attendees ?? 'Female';
  const dup = sameDay.find((a) => a.coupleId === i.coupleId && ((def && a.typeId === def.id) || (!def && a.type === i.type)) && (a.attendees === 'Couple' || attendees === 'Couple' || a.patientId === i.patientId));
  if (dup) errs.push(`A ${def?.name ?? i.type} for this couple is already booked on this date (duplicate appointment ${dup.id}).`);
  return errs;
}

/** Fee by appointment type, with the doctor’s senior-consultant rule for new consultations. */
export function feeFor(def: AppointmentTypeDef | undefined, doctorId: string): string | null {
  if (!def?.serviceCode) return null;
  const sch = scheduleOf(doctorId);
  if (sch?.consultFeeCode && ['AT-INIT', 'AT-FEMALE', 'AT-MALE'].includes(def.id)) return sch.consultFeeCode;
  return def.serviceCode;
}

async function notify(a: Appointment, what: string): Promise<Appointment['notification']> {
  const p = await db.patients.get(a.patientId);
  try {
    await sendMessage({ channel: 'SMS', to: p?.phone ?? '', template: what, coupleId: a.coupleId });
    return 'Sent';
  } catch {
    return 'Failed';
  }
}

export async function bookAppointment(i: BookInput): Promise<string> {
  need('appointment.manage');
  const errs = await checkSlot(i);
  if (errs.length) throw new Error(errs.join(' '));
  const def = i.typeId ? typeDef(i.typeId) : i.type ? typeForLegacy(i.type) : undefined;
  const id = await nextId('APT', 5);
  const svcCode = feeFor(def, i.doctorId);
  const svc = svcCode ? await db.services.get(svcCode) : undefined;
  const now = nowISO();
  const a: Appointment = {
    id, coupleId: i.coupleId, patientId: i.patientId, cycleId: i.cycleId ?? null, type: def?.legacyType ?? i.type ?? 'Follow-up', typeId: def?.id, department: def?.department ?? 'Reproductive Medicine',
    attendees: i.attendees ?? def?.attendees ?? 'Female', context: def?.context, date: i.date, time: i.time, durationMin: def?.durationMin ?? 15, doctorId: i.doctorId, resource: i.walkIn ? 'Walk-in' : 'OPD',
    status: i.walkIn ? 'Waiting' : 'Scheduled', remarks: i.remarks ?? '', createdAt: now, walkIn: !!i.walkIn, checkedInAt: i.walkIn ? now : undefined, identityVerified: i.walkIn ? true : undefined,
    fee: svc?.price ?? 0, serviceCode: svc?.code, feeStatus: svc ? 'Payment pending' : 'Not applicable',
    history: [{ at: now, byUserId: getActor().userId, from: null, to: 'Scheduled', note: i.walkIn ? 'Walk-in registered' : 'Booked' }, ...(i.walkIn ? [{ at: now, byUserId: getActor().userId, from: 'Scheduled' as const, to: 'Waiting' as const, note: 'Added to the waiting queue' }] : [])],
  };
  await db.appointments.add(a);
  if (svc) {
    const cov = await coverage(i.coupleId, svc.code, i.date, i.cycleId);
    if (cov.covered) {
      await utilise(cov.assignment.id, svc.code, 'Appointment', id, i.date);
      await db.appointments.update(id, { feeStatus: 'Package covered', packageAssignmentId: cov.assignment.id });
    }
  }
  const n = await notify(a, i.walkIn ? 'Walk-in registration' : `Appointment confirmation ${a.date} ${a.time}`);
  await db.appointments.update(id, { notification: n });
  await writeAudit('Appointment', id, i.walkIn ? 'Walk-in registered' : 'Booked', `${def?.name ?? a.type} · ${a.attendees === 'Couple' ? 'couple' : a.attendees?.toLowerCase() + ' partner'} · ${a.date} ${a.time} with ${docName(a.doctorId)} · SMS ${n === 'Sent' ? 'sent' : 'FAILED (retry available)'} (simulated)`, { newStatus: a.status });
  emitAction('appointment.booked', id);
  emitAction('appointment.updated', id);
  return id;
}

async function move(id: string, to: Appointment['status'], patch: Partial<Appointment> = {}, note?: string) {
  const a = await db.appointments.get(id);
  if (!a) throw new Error('Appointment not found.');
  if (!APPOINTMENT_TRANSITIONS[a.status].includes(to)) throw new Error(`An appointment that is ${a.status} cannot be marked ${to}.`);
  await db.appointments.update(id, { ...patch, status: to, history: [...(a.history ?? []), { at: nowISO(), byUserId: getActor().userId, from: a.status, to, note }] });
  await writeAudit('Appointment', id, to, note ?? `${a.status} → ${to}`, { prevStatus: a.status, newStatus: to });
  emitAction('appointment.updated', id);
  return a;
}

export async function confirmAppointment(id: string): Promise<void> {
  need('appointment.manage');
  await move(id, 'Confirmed', {}, 'Confirmed with the patient');
}

export async function checkIn(id: string, o: { identityVerified: boolean }): Promise<{ position: number; arrival: 'early' | 'on time' | 'late'; minutes: number }> {
  need('appointment.arrive');
  const a = await db.appointments.get(id);
  if (!a) throw new Error('Appointment not found.');
  if (a.status === 'Cancelled' || a.status === 'Rescheduled') throw new Error(`A ${a.status.toLowerCase()} appointment cannot be checked in.`);
  if (a.date !== todayIST()) throw new Error(`This appointment is for ${a.date}. Check in on the day, or reschedule it.`);
  if (!o.identityVerified) throw new Error('Verify the patient’s identity (UHID / photo ID) before check-in.');
  const diff = toMin(nowHHMM()) - toMin(a.time);
  const arrival = diff < -10 ? 'early' : diff > 10 ? 'late' : 'on time';
  await move(id, 'Waiting', { checkedInAt: nowISO(), identityVerified: true }, `Checked in (${arrival}${arrival !== 'on time' ? `, ${Math.abs(diff)} min` : ''}); added to the queue`);
  const q = await queue(a.doctorId);
  return { position: q.findIndex((x) => x.id === id) + 1, arrival, minutes: Math.abs(diff) };
}

export async function startConsultation(id: string): Promise<void> {
  need('appointment.arrive', 'clinical.write');
  await move(id, 'In Consultation', { consultStartAt: nowISO() }, 'Called in for consultation');
}
/** A checked-in patient (desk formalities done) now waits for the doctor. */
export async function markWaiting(id: string): Promise<void> {
  need('appointment.arrive', 'clinical.write');
  await move(id, 'Waiting', {}, 'Waiting for the doctor');
}
/** Sent out mid-consultation (e.g. for a scan) — back in the doctor's list at their original arrival place. */
export async function returnToWaiting(id: string): Promise<void> {
  need('appointment.arrive', 'clinical.write');
  await move(id, 'Waiting', { consultStartAt: undefined }, 'Back to the waiting list');
}
/** Completion never depends on payment (and payment never completes a visit). */
export async function completeAppointment(id: string): Promise<void> {
  need('appointment.arrive', 'clinical.write');
  await move(id, 'Completed', { completedAt: nowISO() }, 'Consultation completed');
}

export async function markNoShow(id: string, reason: string): Promise<void> {
  need('appointment.arrive');
  const a = await db.appointments.get(id);
  if (!a) throw new Error('Appointment not found.');
  if (a.date > todayIST()) throw new Error('A future appointment cannot be marked No Show.');
  await move(id, 'No Show', { noShowReason: reason.trim() || 'Not recorded' }, `No show${reason.trim() ? `: ${reason.trim()}` : ''}`);
  if (a.serviceCode) await reverseUtilisation(id, 'No show');
}

export async function cancelAppointment(id: string, o: { reason: string; by: NonNullable<Appointment['cancelledByKind']> }): Promise<{ refundId?: string; refundAmount: number }> {
  need('appointment.manage');
  if (o.reason.trim().length < 3) throw new Error('Record the cancellation reason.');
  const a = await db.appointments.get(id);
  if (!a) throw new Error('Appointment not found.');
  if (o.by === 'Authorised staff' && !can(getActor().roleId, 'billing.approve') && getActor().roleId !== 'admin') throw new Error('Only authorised staff (manager / administrator) can cancel as “Authorised staff”.');
  await move(id, 'Cancelled', { cancelReason: o.reason.trim(), cancelledBy: getActor().userId, cancelledByKind: o.by, cancelledAt: nowISO() }, `Cancelled by ${o.by.toLowerCase()}: ${o.reason.trim()} — slot released`);
  await reverseUtilisation(id, 'Appointment cancelled');
  let refundId: string | undefined;
  let refundAmount = 0;
  if (a.invoiceId && a.feeStatus === 'Paid') {
    const rules = getConfig().appointmentRules;
    const hours = (Date.parse(`${a.date}T${a.time}:00+05:30`) - Date.now()) / 36e5;
    const pct = hours >= rules.cancelFullRefundHours ? 100 : hours > 0 ? rules.cancelPartialRefundPct : 0;
    const pay = (await db.payments.where('invoiceId').equals(a.invoiceId).toArray()).find((p) => p.amount > 0);
    if (pay && pct > 0) {
      refundAmount = Math.round(((await refundable(pay.id)) * pct) / 100);
      if (refundAmount > 0) refundId = await requestRefund({ paymentId: pay.id, amount: refundAmount, reason: `Appointment ${id} cancelled ${hours >= rules.cancelFullRefundHours ? `≥ ${rules.cancelFullRefundHours} h` : `< ${rules.cancelFullRefundHours} h`} before (policy ${pct}%)`, source: 'Appointment', sourceId: id, internal: true });
    }
  }
  await db.appointments.update(id, { notification: await notify(a, 'Appointment cancelled') });
  return { refundId, refundAmount };
}

export async function rescheduleAppointment(id: string, date: string, time: string, reason: string, o: { authorised?: boolean } = {}): Promise<string> {
  need('appointment.manage');
  const a = await db.appointments.get(id);
  if (!a) throw new Error('Appointment not found.');
  if (a.status === 'Completed' && !(o.authorised && getActor().roleId === 'admin')) throw new Error('A completed appointment cannot be rescheduled without authorisation — book a follow-up instead.');
  if (!['Scheduled', 'Confirmed', 'No Show', 'Completed'].includes(a.status)) throw new Error(`A ${a.status} appointment cannot be rescheduled.`);
  if (reason.trim().length < 3) throw new Error('Record a reason for rescheduling.');
  const count = (a.rescheduleCount ?? 0) + 1;
  if (count > getConfig().appointmentRules.maxReschedules) throw new Error(`This appointment has already been rescheduled ${a.rescheduleCount} times (limit ${getConfig().appointmentRules.maxReschedules}).`);
  const errs = await checkSlot({ ...a, date, time, typeId: a.typeId }, id);
  if (errs.length) throw new Error(errs.join(' '));
  const nid = await nextId('APT', 5);
  const now = nowISO();
  await db.appointments.add({ ...a, id: nid, date, time, status: 'Scheduled', rescheduledFrom: id, rescheduledTo: undefined, rescheduleCount: count, checkedInAt: undefined, createdAt: now, history: [{ at: now, byUserId: getActor().userId, from: null, to: 'Scheduled', note: `Rescheduled from ${id} (${a.date} ${a.time}): ${reason.trim()}` }] });
  if (a.status !== 'Completed') await move(id, 'Rescheduled', { rescheduledTo: nid }, `Rescheduled to ${date} ${time} (${nid}): ${reason.trim()}`);
  // Coverage follows the visit
  for (const u of (await db.packageUtilisation.where('sourceId').equals(id).toArray()).filter((x) => x.status === 'Utilised')) await db.packageUtilisation.update(u.id, { sourceId: nid, date });
  await db.appointments.update(nid, { notification: await notify({ ...a, date, time }, `Appointment rescheduled to ${date} ${time}`) });
  await writeAudit('Appointment', nid, 'Rescheduled', `From ${id}; original preserved`, { newStatus: 'Scheduled', reason: reason.trim() });
  return nid;
}

/** Doctor-wise waiting queue (today). */
export async function queue(doctorId?: string) {
  const today = (await db.appointments.where('date').equals(todayIST()).toArray()).filter((a) => (a.status === 'Waiting' || a.status === 'Arrived') && (!doctorId || a.doctorId === doctorId));
  const delay = (d: string) => getConfig().delays[d] ?? 0;
  return today
    .sort((x, y) => (x.checkedInAt ?? '').localeCompare(y.checkedInAt ?? '') || x.time.localeCompare(y.time))
    .map((a, i, arr) => ({ ...a, position: arr.filter((b) => b.doctorId === a.doctorId).indexOf(a) + 1, waitingMin: a.checkedInAt ? Math.max(0, Math.round((Date.now() - Date.parse(a.checkedInAt)) / 60000)) : 0, doctorDelay: delay(a.doctorId), i }));
}

export async function setDoctorDelay(doctorId: string, minutes: number): Promise<void> {
  need('appointment.manage', 'clinical.write');
  const cfg = getConfig();
  await saveConfig({ ...cfg, delays: { ...cfg.delays, [doctorId]: Math.max(0, minutes) } }, `${docName(doctorId)} running ${minutes} min late`);
}

/** Block a doctor’s time; returns the booked appointments that now need rescheduling. */
export async function blockDoctorTime(b: { doctorId: string; date: string; start: string; end: string; reason: string }): Promise<Appointment[]> {
  need('appointment.manage');
  if (toMin(b.end) <= toMin(b.start)) throw new Error('Block end must be after its start.');
  if (b.reason.trim().length < 3) throw new Error('Record why the time is blocked.');
  const cfg = getConfig();
  await saveConfig({ ...cfg, blocks: [...cfg.blocks, { ...b, id: `BLK-${Date.now().toString(36)}` }] }, `${docName(b.doctorId)} blocked ${b.date} ${b.start}–${b.end}`);
  return (await db.appointments.where('date').equals(b.date).toArray()).filter((a) => a.doctorId === b.doctorId && ['Scheduled', 'Confirmed'].includes(a.status) && toMin(a.time) < toMin(b.end) && toMin(a.time) + a.durationMin > toMin(b.start));
}

/* ---------- fees ---------- */
export async function collectAppointmentFee(id: string, p: { mode: Payment['mode']; reference: string; advancePaymentId?: string }): Promise<{ invoiceId: string; receiptId: string }> {
  need('billing.payment');
  const a = await db.appointments.get(id);
  if (!a) throw new Error('Appointment not found.');
  if (a.feeStatus === 'Package covered') throw new Error(`This visit is covered by package ${a.packageAssignmentId} — charging it again would be a duplicate charge.`);
  if (a.feeStatus === 'Paid') throw new Error(`The fee is already paid (invoice ${a.invoiceId}) — duplicate charge blocked.`);
  if (a.feeStatus === 'Waived') throw new Error('The fee was waived for this appointment.');
  if (!a.serviceCode || !a.fee) throw new Error('No fee applies to this appointment type.');
  if (a.status === 'Cancelled' || a.status === 'Rescheduled') throw new Error(`Cannot collect a fee for a ${a.status.toLowerCase()} appointment.`);
  const cov = await coverage(a.coupleId, a.serviceCode, a.date, a.cycleId);
  if (cov.covered) {
    await utilise(cov.assignment.id, a.serviceCode, 'Appointment', id, a.date);
    await db.appointments.update(id, { feeStatus: 'Package covered', packageAssignmentId: cov.assignment.id });
    throw new Error(`Covered by ${cov.assignment.packageName} — recorded as package utilisation, no charge raised.`);
  }
  const invoiceId = a.invoiceId ?? (await createInvoiceInternal({ coupleId: a.coupleId, patientId: a.attendees === 'Couple' ? null : a.patientId, cycleId: a.cycleId, source: 'Appointment', sourceId: id, items: [{ serviceCode: a.serviceCode, qty: 1 }] }));
  if (!a.invoiceId) await db.appointments.update(id, { invoiceId });
  const { c } = await invoiceCalc(invoiceId);
  const receiptId = p.advancePaymentId ? await allocateAdvance(p.advancePaymentId, invoiceId, c.outstanding, { internal: true }) : await collectPayment(invoiceId, c.outstanding, p.mode, p.reference, { internal: true });
  await db.appointments.update(id, { feeStatus: 'Paid' });
  await writeAudit('Appointment', id, 'Fee collected', `₹ ${c.outstanding} on ${invoiceId} (${p.advancePaymentId ? 'from advance' : p.mode}) — visit status unchanged`);
  return { invoiceId, receiptId };
}

export async function waiveFee(id: string, reason: string): Promise<void> {
  need('billing.approve');
  const a = await db.appointments.get(id);
  if (!a) throw new Error('Appointment not found.');
  if (a.feeStatus !== 'Payment pending') throw new Error(`Fee is ${a.feeStatus}; only a pending fee can be waived.`);
  if (reason.trim().length < 5) throw new Error('Record the reason for the waiver.');
  await db.appointments.update(id, { feeStatus: 'Waived' });
  await writeAudit('Appointment', id, 'Fee waived', reason.trim());
}
