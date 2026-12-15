/* ==========================================================================
   Print templates. Each loader reads the live records and returns one A4
   document. Clinical notes and prescriptions are NOT here — they print from
   the EMR (system of record). Every document carries patient identifiers,
   a document reference, the print date/time and the "DEMO" marking.
   ========================================================================== */
import type { ReactNode } from 'react';
import { db } from '../../data/db';
import { BRANCHES, USERS } from '../../data/reference';
import { SERVICE_BY_CODE } from '../../data/billingMasters';
import { calcInvoice } from '../../services/billing/calc';
import { compareWithActual, estimateCalc, loadServices } from '../../services/billing/estimates';
import { effectiveStatus, utilisationOf } from '../../services/billing/packages';
import { addDays, fmtDate, fmtDateTime, fmtINR, fmtTime, todayIST } from '../../utils/format';
import { can, moduleAccess, type ModuleKey } from '../../config/permissions';
import type { Couple, Patient, RoleId } from '../../types/entities';

export interface Party { couple: Couple; female: Patient; male: Patient }
export interface PrintDoc {
  title: string;
  ref: string;
  /** Who the document is about (identifiers block). */
  party?: Party;
  /** Which partner the document concerns, if only one. */
  focus?: 'F' | 'M';
  meta?: [string, ReactNode][];
  body: ReactNode;
  /** Patient-facing documents get a signature block. */
  signatures?: string[];
  note?: string;
}
export interface PrintKind { label: string; module: ModuleKey; load: (id: string) => Promise<PrintDoc | null> }

const user = (id?: string | null) => USERS.find((u) => u.id === id)?.name ?? '—';
const svc = (code?: string) => (code ? SERVICE_BY_CODE[code]?.name ?? code : '');
export const branchOf = (c?: Couple) => BRANCHES.find((b) => b.id === c?.branchId) ?? BRANCHES[0];
async function party(coupleId: string): Promise<Party | undefined> {
  const couple = await db.couples.get(coupleId);
  if (!couple) return undefined;
  const [female, male] = await Promise.all([db.patients.get(couple.femaleId), db.patients.get(couple.maleId)]);
  return female && male ? { couple, female, male } : undefined;
}
const T = ({ head, rows, foot, num = [] }: { head: string[]; rows: ReactNode[][]; foot?: ReactNode[]; num?: number[] }) => (
  <table className="pt">
    <thead><tr>{head.map((h, i) => <th key={i} className={num.includes(i) ? 'n' : ''}>{h}</th>)}</tr></thead>
    <tbody>{rows.length ? rows.map((r, k) => <tr key={k}>{r.map((c, i) => <td key={i} className={num.includes(i) ? 'n' : ''}>{c}</td>)}</tr>) : <tr><td colSpan={head.length} className="pt__empty">No records.</td></tr>}</tbody>
    {foot && <tfoot><tr>{foot.map((c, i) => <td key={i} className={num.includes(i) ? 'n' : ''}>{c}</td>)}</tr></tfoot>}
  </table>
);
const H = ({ children }: { children: ReactNode }) => <h3 className="ph">{children}</h3>;
const KV = ({ items }: { items: [string, ReactNode][] }) => <dl className="pkv">{items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

/* ------------------------------------------------------------------ finance */
async function invoiceDoc(id: string): Promise<PrintDoc | null> {
  const inv = await db.invoices.get(id);
  if (!inv) return null;
  const [payments, allocs, refunds] = await Promise.all([db.payments.where('invoiceId').equals(id).toArray(), db.allocations.where('invoiceId').equals(id).toArray(), db.refunds.where('invoiceId').equals(id).toArray()]);
  const c = calcInvoice(inv, payments, allocs, refunds);
  return {
    title: 'Invoice', ref: inv.id, party: await party(inv.coupleId),
    meta: [['Invoice date', fmtDate(inv.date)], ['Due date', inv.dueDate ? fmtDate(inv.dueDate) : '—'], ['Status', inv.status], ['Cycle', inv.cycleId ?? '—']],
    body: (<>
      <T head={['#', 'Description', 'Qty', 'Rate', 'Discount', 'Tax', 'Amount']} num={[2, 3, 4, 5, 6]}
        rows={inv.lines.map((l, k) => [k + 1, <>{l.description}{l.packageAssignmentId && <small> · covered by package {l.packageAssignmentId}</small>}</>, l.qty, fmtINR(l.rate), fmtINR(c.lines[k].discount), fmtINR(c.lines[k].tax), fmtINR(c.lines[k].total)])} />
      <KV items={[['Subtotal', fmtINR(c.subtotal)], ['Discount', fmtINR(c.discount)], ['Tax', fmtINR(c.tax)], ['Invoice total', <strong key="g">{fmtINR(c.grand)}</strong>], ['Received', fmtINR(c.netReceived)], ['Outstanding', <strong key="o">{fmtINR(c.outstanding)}</strong>]]} />
      {inv.discountReason && <p className="pnote">Discount reason: {inv.discountReason}</p>}
    </>),
    signatures: ['Billing executive'],
  };
}
async function receiptDoc(id: string): Promise<PrintDoc | null> {
  const p = await db.payments.get(id);
  if (!p) return null;
  const allocs = await db.allocations.where('paymentId').equals(id).toArray();
  return {
    title: p.refund ? 'Refund voucher' : p.advance ? 'Advance receipt' : 'Payment receipt', ref: p.id, party: await party(p.coupleId),
    meta: [['Date', `${fmtDate(p.date)}${p.time ? ` ${p.time}` : ''}`], ['Mode', p.mode], ['Reference', p.reference || '—'], ['Received by', user(p.receivedById)]],
    body: (<>
      <p className="pbig">{p.refund ? 'Refunded' : 'Received'} <strong>{fmtINR(Math.abs(p.amount))}</strong> {p.invoiceId ? <>against invoice <strong>{p.invoiceId}</strong></> : 'as an advance'}.</p>
      {allocs.length > 0 && <><H>Allocated to</H><T head={['Invoice', 'Amount', 'On']} num={[1]} rows={allocs.map((a) => [a.invoiceId, fmtINR(a.amount), fmtDateTime(a.at)])} /></>}
      {p.note && <p className="pnote">{p.note}</p>}
    </>),
    signatures: ['Received by'],
  };
}
async function refundDoc(id: string): Promise<PrintDoc | null> {
  const r = await db.refunds.get(id);
  if (!r) return null;
  return {
    title: 'Refund receipt', ref: r.id, party: await party(r.coupleId),
    meta: [['Requested', fmtDateTime(r.requestedAt)], ['Status', r.status], ['Source', `${r.source}${r.sourceId ? ` · ${r.sourceId}` : ''}`], ['Original receipt', r.paymentId]],
    body: (<>
      <p className="pbig">Refund of <strong>{fmtINR(r.amount)}</strong>{r.status === 'Processed' ? ' processed' : ` — ${r.status.toLowerCase()}`}.</p>
      <KV items={[['Reason', r.reason], ['Requested by', user(r.requestedById)], ['Decided by', r.decidedById ? `${user(r.decidedById)} · ${fmtDateTime(r.decidedAt)}` : '—'], ['Decision note', r.decisionNote ?? '—'], ['Processed', r.processedAt ? fmtDateTime(r.processedAt) : '—'], ['Payout reference', r.reference ?? '—']]} />
      {r.status !== 'Processed' && <p className="pnote">This refund has not been paid out yet. A receipt is final only when the status is Processed.</p>}
    </>),
    signatures: ['Approved by', 'Received by (patient)'],
  };
}
async function statementDoc(coupleId: string): Promise<PrintDoc | null> {
  const pty = await party(coupleId);
  if (!pty) return null;
  const [invs, pays, allocs, refunds] = await Promise.all([db.invoices.where('coupleId').equals(coupleId).toArray(), db.payments.where('coupleId').equals(coupleId).toArray(), db.allocations.where('coupleId').equals(coupleId).toArray(), db.refunds.where('coupleId').equals(coupleId).toArray()]);
  const rows = invs.filter((i) => i.status !== 'Cancelled').sort((a, b) => a.date.localeCompare(b.date)).map((i) => ({ i, c: calcInvoice(i, pays, allocs, refunds) }));
  const tot = rows.reduce((a, r) => ({ g: a.g + r.c.grand, p: a.p + r.c.netReceived, o: a.o + r.c.outstanding }), { g: 0, p: 0, o: 0 });
  const advance = pays.filter((p) => p.advance && !p.refund).reduce((a, p) => a + p.amount, 0) - allocs.filter((a) => pays.some((p) => p.id === a.paymentId && p.advance)).reduce((a, x) => a + x.amount, 0);
  return {
    title: 'Outstanding statement', ref: `STM-${coupleId}-${todayIST()}`, party: pty,
    meta: [['As of', fmtDate(todayIST())], ['Invoices', rows.length]],
    body: (<>
      <T head={['Invoice', 'Date', 'Status', 'Total', 'Received', 'Outstanding']} num={[3, 4, 5]} rows={rows.map(({ i, c }) => [i.id, fmtDate(i.date), i.status, fmtINR(c.grand), fmtINR(c.netReceived), fmtINR(c.outstanding)])} foot={['Total', '', '', fmtINR(tot.g), fmtINR(tot.p), fmtINR(tot.o)]} />
      <KV items={[['Unallocated advance', fmtINR(Math.max(0, advance))], ['Balance due', <strong key="b">{fmtINR(tot.o)}</strong>]]} />
    </>),
  };
}
async function estimateDoc(id: string): Promise<PrintDoc | null> {
  await loadServices();
  const e = await db.estimates.get(id);
  if (!e) return null;
  const c = estimateCalc(e);
  const kindRows = (k: string) => e.items.map((it, n) => ({ it, l: c.lines[n] })).filter((x) => x.it.kind === k);
  const sect = (k: string, title: string) => { const r = kindRows(k); return r.length ? <><H>{title}</H><T head={['Service', 'Qty', 'Rate', 'Amount']} num={[1, 2, 3]} rows={r.map(({ it, l }) => [<>{svc(it.serviceCode)}{it.condition && <small> · if {it.condition}</small>}{it.packageCovered && <small> · covered by package</small>}{it.kind === 'Optional' && <small> · {it.include ? 'chosen' : 'not chosen'}</small>}</>, it.qtyMin != null || it.qtyMax != null ? `${it.qtyMin ?? it.qty}–${it.qtyMax ?? it.qty}` : it.qty, fmtINR(it.unitPrice), it.kind === 'Excluded' ? 'Not included' : fmtINR(l.total)])} /></> : null; };
  return {
    title: e.version > 1 ? `Revised treatment estimate (v${e.version})` : 'Treatment estimate', ref: e.id, party: await party(e.coupleId),
    meta: [['Treatment', e.treatmentType], ['Doctor', user(e.doctorId)], ['Prepared', fmtDate(e.createdAt.slice(0, 10))], ['Valid till', e.validTill ? fmtDate(e.validTill) : '—'], ['Status', e.status]],
    body: (<>
      {e.method === 'Package' && e.packagePrice != null && <KV items={[['Package', `${e.packageId ?? ''} · ${fmtINR(e.packagePrice)}`]]} />}
      {sect('Included', 'Included')}{sect('Optional', 'Optional')}{sect('Conditional', 'Only if needed')}{sect('Excluded', 'Not included')}
      <H>Cost range</H>
      <KV items={[['Minimum', fmtINR(c.scenarios.min)], ['Expected', <strong key="e">{fmtINR(c.scenarios.expected)}</strong>], ['Maximum', fmtINR(c.scenarios.max)], ['Discount', fmtINR(c.overallDiscount + c.itemDiscount)], ['Tax', fmtINR(c.tax)]]} />
      {e.revisionReason && <p className="pnote">Revision reason: {e.revisionReason}</p>}
      <p className="pnote">This is an estimate, not an invoice. Actual charges depend on treatment response and are billed separately. Conditional items are charged only if required.</p>
    </>),
    signatures: ['Patient / couple', 'Counsellor / billing'],
  };
}
async function estimateActualDoc(id: string): Promise<PrintDoc | null> {
  const e = await db.estimates.get(id);
  if (!e) return null;
  const r = await compareWithActual(id);
  return {
    title: 'Estimate versus actual', ref: `${e.id}-VA`, party: await party(e.coupleId),
    meta: [['Estimate', `${e.id} v${e.version}`], ['Treatment', e.treatmentType], ['Invoices compared', r.invoices.join(', ') || 'None yet']],
    body: <T head={['Category', 'Estimated', 'Actual', 'Variance']} num={[1, 2, 3]} rows={r.rows.map((x) => [x.category, fmtINR(x.estimated), fmtINR(x.actual), `${x.variance > 0 ? '+' : ''}${fmtINR(x.variance)}`])} foot={['Total', fmtINR(r.total.estimated), fmtINR(r.total.actual), `${r.total.variance > 0 ? '+' : ''}${fmtINR(r.total.variance)}`]} />,
  };
}
async function packageDoc(id: string): Promise<PrintDoc | null> {
  const a = await db.packageAssignments.get(id);
  if (!a) return null;
  const u = await utilisationOf(a);
  return {
    title: 'Package details & utilisation', ref: a.id, party: await party(a.coupleId),
    meta: [['Package', a.packageName], ['Price', fmtINR(a.price)], ['Valid', `${fmtDate(a.assignedOn)} – ${fmtDate(a.validTill)}`], ['Status', effectiveStatus(a)], ['Utilised', `${u.pct}%`]],
    body: (<>
      <H>Inclusions</H>
      <T head={['Service', 'Included', 'Used', 'Remaining']} num={[1, 2, 3]} rows={u.items.map((i) => [svc(i.serviceCode), i.allowed, i.used, i.remaining])} />
      {a.excluded.length > 0 && <><H>Not included (charged separately)</H><p>{a.excluded.map(svc).join(' · ')}</p></>}
      {a.milestones.length > 0 && <><H>Payment milestones</H><T head={['Milestone', 'When', 'Share', 'Amount']} num={[2, 3]} rows={a.milestones.map((m) => [m.label, m.trigger, `${m.pct}%`, fmtINR(m.amount)])} /></>}
      <H>Utilisation history</H>
      <T head={['Date', 'Service', 'Qty', 'Source', 'Status']} num={[2]} rows={u.records.map((r) => [fmtDate(r.date), svc(r.serviceCode), r.qty, `${r.sourceType} ${r.sourceId}`, r.status])} />
    </>),
    signatures: ['Patient / couple', 'Billing'],
  };
}

/* ------------------------------------------------------------------ front office */
async function appointmentDoc(id: string): Promise<PrintDoc | null> {
  const a = await db.appointments.get(id);
  if (!a) return null;
  const pty = await party(a.coupleId);
  const b = branchOf(pty?.couple);
  return {
    title: 'Appointment confirmation', ref: a.id, party: pty, focus: a.attendees === 'Couple' ? undefined : a.attendees === 'Male' ? 'M' : 'F',
    meta: [['Status', a.status]],
    body: (<>
      <p className="pbig"><strong>{fmtDate(a.date)}</strong> at <strong>{fmtTime(a.time)}</strong> with <strong>{user(a.doctorId)}</strong></p>
      <KV items={[['Visit', a.type], ['Who attends', a.attendees === 'Couple' ? 'Both partners' : a.attendees === 'Male' ? 'Male partner' : 'Female partner'], ['Duration', `${a.durationMin} minutes`], ['Venue', `${b.name}, ${b.address}`], ['Fee', a.fee != null ? `${fmtINR(a.fee)} · ${a.feeStatus ?? ''}` : '—']]} />
      <p className="pnote">Please arrive 15 minutes early and bring your hospital ID (UHID), previous reports and current medicines. To reschedule, call the front desk at least 24 hours in advance.</p>
    </>),
  };
}
async function scheduleDoc(date: string): Promise<PrintDoc | null> {
  const d = date === 'today' ? todayIST() : date;
  const [appts, procs, couples, patients] = await Promise.all([db.appointments.where('date').equals(d).toArray(), db.procedures.where('date').equals(d).toArray(), db.couples.toArray(), db.patients.toArray()]);
  const name = (cid: string) => { const c = couples.find((x) => x.id === cid); const f = patients.find((p) => p.id === c?.femaleId); const m = patients.find((p) => p.id === c?.maleId); return `${f?.firstName ?? ''} & ${m?.firstName ?? ''} ${f?.lastName ?? ''}`; };
  return {
    title: 'Daily schedule & theatre list', ref: `SCH-${d}`,
    meta: [['Date', fmtDate(d)], ['Appointments', appts.filter((a) => a.status !== 'Cancelled').length], ['Procedures', procs.filter((p) => p.status !== 'Cancelled').length]],
    body: (<>
      <H>Procedures</H>
      <T head={['Time', 'Procedure', 'Couple', 'Cycle', 'Doctor', 'Consent', 'Status']} rows={procs.sort((a, b) => a.time.localeCompare(b.time)).map((p) => [fmtTime(p.time), p.type, name(p.coupleId), p.cycleId, user(p.doctorId), p.consentVerified ? 'Verified' : 'Not verified', p.status])} />
      <H>Appointments</H>
      <T head={['Time', 'Visit', 'Couple', 'Doctor', 'Status', '✓']} rows={appts.filter((a) => a.status !== 'Cancelled').sort((a, b) => a.time.localeCompare(b.time)).map((a) => [fmtTime(a.time), a.type, name(a.coupleId), user(a.doctorId), a.status, '☐'])} />
    </>),
  };
}

/* ------------------------------------------------------------------ couple & cycle */
async function coupleDoc(coupleId: string): Promise<PrintDoc | null> {
  const pty = await party(coupleId);
  if (!pty) return null;
  const [cycles, consents] = await Promise.all([db.cycles.where('coupleId').equals(coupleId).toArray(), db.consents.where('coupleId').equals(coupleId).toArray()]);
  return {
    title: 'Couple summary', ref: coupleId, party: pty,
    meta: [['Registered', fmtDate(pty.couple.registeredOn)], ['Consultant', user(pty.couple.consultantId)], ['Status', pty.couple.status]],
    body: (<>
      <KV items={[['Infertility', `${pty.couple.infertilityType}, ${pty.couple.infertilityYears} years`], ['Working diagnosis (EMR)', pty.couple.workingDiagnosis || '—'], ['Current plan', pty.couple.currentPlan || '—'], ['Previous IVF cycles', pty.couple.previousIvfCycles], ['Referral', pty.couple.referralSource]]} />
      <H>Treatment cycles</H>
      <T head={['Cycle', 'Type', 'Protocol', 'Started', 'Stage', 'Status', 'Outcome']} rows={cycles.sort((a, b) => a.startDate.localeCompare(b.startDate)).map((c) => [c.id, c.type, c.protocol, fmtDate(c.startDate), c.stages.find((s) => s.key === c.currentStage)?.label ?? c.currentStage, c.status, c.outcome?.betaHcgResult ?? '—'])} />
      <H>Consents</H>
      <T head={['Consent', 'Type', 'Status', 'Signed']} rows={consents.map((c) => [c.id, c.consentTypeId, c.status, c.signedOn ? fmtDate(c.signedOn) : '—'])} />
      <p className="pnote">Clinical notes and prescriptions print from the EMR.</p>
    </>),
  };
}
async function cycleDoc(cycleId: string): Promise<PrintDoc | null> {
  const c = await db.cycles.get(cycleId);
  if (!c) return null;
  const [procs, embryos, scans, meds] = await Promise.all([db.procedures.where('cycleId').equals(cycleId).toArray(), db.embryos.where('cycleId').equals(cycleId).toArray(), db.monitoring.where('cycleId').equals(cycleId).toArray(), db.medications.where('cycleId').equals(cycleId).toArray()]);
  return {
    title: 'Treatment cycle summary', ref: c.id, party: await party(c.coupleId), focus: 'F',
    meta: [['Type', c.type], ['Protocol', c.protocol], ['Consultant', user(c.consultantId)], ['Status', c.status]],
    body: (<>
      <H>Stages</H>
      <T head={['Stage', 'Status', 'Date', 'Responsible']} rows={c.stages.map((s) => [s.label, s.status, s.date ? fmtDate(s.date) : '—', user(s.responsibleUserId)])} />
      {c.trigger && <KV items={[['Trigger', `${c.trigger.drug} ${c.trigger.dose} · ${fmtDateTime(c.trigger.at)} · decided by ${user(c.trigger.decidedById)}`]]} />}
      {c.freezeAll && <KV items={[['Freeze-all', `${c.freezeAll.reason} · ${fmtDate(c.freezeAll.at)}`]]} />}
      <H>Medication (from EMR prescriptions)</H>
      <T head={['Medicine', 'Dose', 'Frequency', 'From', 'To', 'Given']} rows={meds.map((m) => [m.drug, m.dose, m.frequency, fmtDate(m.startDate), fmtDate(m.endDate), `${m.administrations.filter((x) => x.status === 'Given').length}/${m.administrations.length}`])} />
      <H>Monitoring</H>
      <T head={['Day', 'Date', 'Follicles L / R (mm)', 'Lining', 'Review']} rows={scans.sort((a, b) => a.date.localeCompare(b.date)).map((s) => [s.cycleDay, fmtDate(s.date), `${s.leftFollicles.join(', ') || '—'} / ${s.rightFollicles.join(', ') || '—'}`, `${s.endometriumMm} mm`, s.reviewStatus])} />
      <H>Procedures</H>
      <T head={['Procedure', 'Date', 'Doctor', 'Status', 'Detail']} rows={procs.map((p) => [p.type, fmtDate(p.date), user(p.doctorId), p.status, p.oocytesRetrieved != null ? `${p.oocytesRetrieved} eggs` : p.transfer ? `${p.transfer.embryoIds.length} embryo(s)` : ''])} />
      <KV items={[['Embryos', `${embryos.length} · ${embryos.filter((e) => e.status === 'Transferred').length} transferred · ${embryos.filter((e) => e.status === 'Frozen').length} frozen`], ['Pregnancy test', c.outcome?.betaHcgResult ?? 'Not recorded'], ['Clinical pregnancy', c.outcome?.clinicalPregnancy ?? '—'], ['Live birth', c.outcome?.liveBirth ?? '—']]} />
    </>),
  };
}

/* ------------------------------------------------------------------ laboratory */
async function opuDoc(id: string): Promise<PrintDoc | null> {
  const p = id.startsWith('CYC-') ? (await db.procedures.where('cycleId').equals(id).toArray()).find((x) => x.type === 'OPU') : await db.procedures.get(id);
  if (!p || p.type !== 'OPU') return null;
  const [c, oocytes] = await Promise.all([db.cycles.get(p.cycleId), db.oocytes.where('cycleId').equals(p.cycleId).toArray()]);
  const rows = oocytes.length ? oocytes.map((o, k) => [k + 1, o.id, o.maturity, o.grading?.overall ?? '', o.fertilisationMethod ?? '', '']) : Array.from({ length: Math.max(8, p.oocytesRetrieved ?? 0) }, (_, k) => [k + 1, '', '', '', '', '']);
  return {
    title: 'OPU worksheet', ref: p.id, party: await party(p.coupleId), focus: 'F',
    meta: [['Date', `${fmtDate(p.date)} ${fmtTime(p.time)}`], ['Cycle', p.cycleId], ['Doctor', user(p.doctorId)], ['Trigger', c?.trigger ? fmtDateTime(c.trigger.at) : '—'], ['Consent', p.consentVerified ? 'Verified' : 'NOT verified — stop']],
    body: (<>
      <KV items={[['Anaesthesia', p.anaesthesia ?? '________'], ['Follicles aspirated', p.folliclesAspirated ?? '________'], ['Eggs retrieved', p.oocytesRetrieved ?? '________'], ['Status', p.status]]} />
      <H>Egg log</H>
      <T head={['#', 'Egg ID', 'Maturity', 'Grade', 'Method', 'Remarks']} rows={rows} />
      <H>Checks</H>
      <T head={['Check', 'Done', 'By', 'Witness']} rows={['Identity confirmed (name + UHID, both partners)', 'Dish labels match couple', 'Consent verified', 'Time-out completed'].map((x) => [x, '☐', '', ''])} />
    </>),
    signatures: ['Doctor', 'Embryologist', 'Witness'],
  };
}
async function semenDoc(id: string): Promise<PrintDoc | null> {
  const s = await db.semenSamples.get(id);
  if (!s) return null;
  return {
    title: 'Semen analysis report', ref: s.id, party: await party(s.coupleId), focus: 'M',
    meta: [['Collected', fmtDateTime(s.collectedAt)], ['Purpose', s.purpose], ['Method', s.collectionMethod], ['Abstinence', `${s.abstinenceDays} days`]],
    body: (<>
      <T head={['Parameter', 'Result', 'Unit']} rows={[['Volume', s.volumeMl ?? '—', 'mL'], ['Concentration', s.concentrationMillionPerMl ?? '—', 'million/mL'], ['Progressive motility', s.progressiveMotilityPct ?? '—', '%'], ['Normal forms', s.normalFormsPct ?? '—', '%']]} />
      {s.preparationMethod && <><H>Preparation</H><T head={['Method', 'Post-prep concentration', 'Post-prep motility']} rows={[[s.preparationMethod, `${s.postPrepConcentration ?? '—'} M/mL`, `${s.postPrepMotilityPct ?? '—'} %`]]} /></>}
      <KV items={[['Condition', s.condition || '—'], ['Status', s.status], ['Remarks', s.remarks || '—']]} />
      <p className="pnote">Values are measured results; interpretation is by the treating clinician. Reference ranges are illustrative demo values.</p>
    </>),
    signatures: [`Andrologist (${user(s.technicianId)})`],
  };
}
async function embryologyDoc(cycleId: string): Promise<PrintDoc | null> {
  const c = await db.cycles.get(cycleId);
  if (!c) return null;
  const [oocytes, embryos, witness] = await Promise.all([db.oocytes.where('cycleId').equals(cycleId).toArray(), db.embryos.where('cycleId').equals(cycleId).toArray(), db.witnessEvents.where('cycleId').equals(cycleId).toArray()]);
  return {
    title: 'Embryology report', ref: `EMB-RPT-${cycleId}`, party: await party(c.coupleId),
    meta: [['Cycle', `${c.id} · ${c.type}`], ['Egg pick-up', oocytes[0] ? fmtDate(oocytes[0].retrievalDate) : '—'], ['Eggs', oocytes.length], ['Mature (MII)', oocytes.filter((o) => o.maturity === 'MII').length], ['Fertilised (2PN)', oocytes.filter((o) => o.fertilisationResult === '2PN').length]],
    body: (<>
      <H>Eggs</H>
      <T head={['Egg', 'Maturity', 'Quality', 'Method', 'Day-1 result']} rows={oocytes.map((o) => [o.id, o.maturity, o.grading?.overall ?? '—', o.fertilisationMethod ?? '—', o.fertilisationResult ?? '—'])} />
      <H>Embryo development & grading</H>
      <T head={['Embryo', 'D2', 'D3', 'D5', 'D6', 'Status', 'Plan']} rows={embryos.map((e) => [e.id, ...[2, 3, 5, 6].map((d) => { const o = e.observations.find((x) => x.day === d); return o ? o.grade ?? o.stage : '—'; }), e.status, e.plan ?? '—'])} />
      <H>Witnessed steps</H>
      <T head={['Step', 'When', 'By', 'Witness', 'Reference']} rows={witness.sort((a, b) => a.at.localeCompare(b.at)).map((w) => [w.step, fmtDateTime(w.at), user(w.byUserId), user(w.witnessId), w.reference])} />
      <p className="pnote">Grades are recorded by the embryologist using the centre’s grading master; the system never assigns a grade.</p>
    </>),
    signatures: ['Embryologist', 'Senior embryologist'],
  };
}
async function cryoDoc(scope: string): Promise<PrintDoc | null> {
  const all = await db.cryoItems.toArray();
  const items = (scope === 'all' ? all : all.filter((i) => i.coupleId === scope)).filter((i) => i.status === 'Stored').sort((a, b) => a.storageValidTill.localeCompare(b.storageValidTill));
  const soon = addDays(todayIST(), 60);
  return {
    title: scope === 'all' ? 'Cryostorage inventory report' : 'Cryostorage statement', ref: `CRY-RPT-${scope}-${todayIST()}`, party: scope === 'all' ? undefined : await party(scope),
    meta: [['Devices stored', items.length], ['Renewal due ≤ 60 days', items.filter((i) => i.storageValidTill <= soon).length], ['Audit flags', items.filter((i) => i.auditFlag).length]],
    body: <T head={['Device', 'Couple', 'Material', 'Location', 'Frozen', 'Valid till', 'Flag']} rows={items.map((i) => [i.id, i.coupleId, `${i.materialType} × ${i.materialIds.length} (${i.device})`, `${i.location.tankId} C${i.location.canister} G${i.location.goblet} P${i.location.position}`, fmtDate(i.frozenOn), `${fmtDate(i.storageValidTill)}${i.storageValidTill <= soon ? ' ⚠' : ''}`, i.auditFlag ?? ''])} />,
    signatures: scope === 'all' ? ['Laboratory in-charge'] : ['Embryologist'],
  };
}

export const PRINT_KINDS: Record<string, PrintKind> = {
  invoice: { label: 'Invoice', module: 'billing', load: invoiceDoc },
  receipt: { label: 'Payment receipt', module: 'billing', load: receiptDoc },
  refund: { label: 'Refund receipt', module: 'billing', load: refundDoc },
  statement: { label: 'Outstanding statement', module: 'billing', load: statementDoc },
  estimate: { label: 'Treatment estimate', module: 'billing', load: estimateDoc },
  'estimate-actual': { label: 'Estimate versus actual', module: 'billing', load: estimateActualDoc },
  package: { label: 'Package details & utilisation', module: 'billing', load: packageDoc },
  appointment: { label: 'Appointment confirmation', module: 'appointments', load: appointmentDoc },
  schedule: { label: 'Daily schedule & theatre list', module: 'appointments', load: scheduleDoc },
  couple: { label: 'Couple summary', module: 'patients', load: coupleDoc },
  cycle: { label: 'Treatment cycle summary', module: 'cycles', load: cycleDoc },
  opu: { label: 'OPU worksheet', module: 'procedures', load: opuDoc },
  semen: { label: 'Semen analysis report', module: 'andrology', load: semenDoc },
  embryology: { label: 'Embryology report', module: 'embryology', load: embryologyDoc },
  cryo: { label: 'Cryostorage report', module: 'cryostorage', load: cryoDoc },
};
export const printPath = (kind: keyof typeof PRINT_KINDS, id: string) => `/print/${kind}/${encodeURIComponent(id)}`;
/** Same rule for the button and the print page: print rights + access to the document's module. */
export const canPrint = (role: RoleId, kind: string) => !!PRINT_KINDS[kind] && can(role, 'document.print') && !!moduleAccess(role, PRINT_KINDS[kind].module);
