/* ==========================================================================
   My Pending Tasks + Smart alerts. Generated from live demo records and
   workflow statuses — never static. Each task knows who should act, its
   priority, due date and the exact screen that resolves it.
   ========================================================================== */
import { db } from '../data/db';
import { getConfig, rule } from './config';
import { effectiveStatus } from './consents';
import { readIntegrationLog } from './integrations/simulation';
import { addDays, todayIST } from '../utils/format';
import type { RoleId } from '../types/entities';
import { TEMPLATE_BY_ID } from '../data/consentTemplates';
import { calcInvoice } from './billing/calc';

export type Priority = 'Critical' | 'High' | 'Normal' | 'Low';
export type AlertCategory = 'Critical' | 'Action required' | 'Reminder' | 'Informational';

export interface Task {
  id: string;
  kind: string;
  title: string;
  detail: string;
  coupleId: string | null;
  cycleId: string | null;
  priority: Priority;
  due: string; // ISO date
  department: string;
  roles: RoleId[];
  assigneeId: string | null;
  status: 'Open' | 'Overdue' | 'Due today' | 'Upcoming';
  to: string;
  alertRule?: string;
}

const MGMT: RoleId[] = ['admin', 'manager'];

export async function buildTasks(): Promise<Task[]> {
  const today = todayIST();
  const [couples, patients, consents, procedures, monitoring, samples, embryos, oocytes, cryo, tanks, invoices, payments, appts, assessments, investigations, cycles] = await Promise.all([
    db.couples.toArray(), db.patients.toArray(), db.consents.toArray(), db.procedures.toArray(), db.monitoring.toArray(), db.semenSamples.toArray(), db.embryos.toArray(), db.oocytes.toArray(), db.cryoItems.toArray(), db.cryoTanks.toArray(), db.invoices.toArray(), db.payments.toArray(), db.appointments.toArray(), db.assessments.toArray(), db.investigations.toArray(), db.cycles.toArray(),
  ]);
  const pmap = new Map(patients.map((p) => [p.id, p]));
  const name = (cid: string | null) => {
    const c = couples.find((x) => x.id === cid);
    if (!c) return cid ?? '';
    const f = pmap.get(c.femaleId);
    const m = pmap.get(c.maleId);
    return `${f?.firstName} & ${m?.firstName} ${f?.lastName}`;
  };
  const status = (due: string): Task['status'] => (due < today ? 'Overdue' : due === today ? 'Due today' : due <= addDays(today, 3) ? 'Upcoming' : 'Open');
  const out: Task[] = [];
  const push = (t: Omit<Task, 'status' | 'detail'> & { detail?: string }) => out.push({ ...t, detail: t.detail ?? name(t.coupleId), status: status(t.due) });

  // Registration completeness
  for (const p of patients) if (!p.phone || !p.dob) push({ id: `T-REG-${p.id}`, kind: 'Incomplete registration', title: `Complete registration – ${p.firstName} ${p.lastName}`, coupleId: p.coupleId, cycleId: null, priority: 'High', due: today, department: 'Front Office', roles: [...MGMT, 'receptionist'], assigneeId: null, to: `/patients/${p.coupleId}?tab=partners` });
  // Clinical assessment pending for new couples
  for (const c of couples.filter((x) => x.status === 'New' || x.status === 'Under Assessment')) {
    const fin = assessments.filter((a) => a.coupleId === c.id && a.state === 'Final');
    if (fin.length < 2) push({ id: `T-ASM-${c.id}`, kind: 'Pending clinical assessment', title: `${2 - fin.length} partner assessment(s) to finalise`, coupleId: c.id, cycleId: null, priority: 'Normal', due: addDays(c.registeredOn, 14), department: 'Reproductive Medicine', roles: [...MGMT, 'specialist'], assigneeId: c.consultantId, to: `/patients/${c.id}?tab=clinical` });
  }
  for (const a of assessments.filter((x) => x.state === 'Draft')) push({ id: `T-DRAFT-${a.id}`, kind: 'Pending clinical documentation', title: `Clinical note in draft (${a.kind})`, coupleId: a.coupleId, cycleId: null, priority: 'Low', due: addDays(a.date, 2), department: 'Reproductive Medicine', roles: [...MGMT, 'specialist'], assigneeId: a.authorId, to: `/clinical?q=${a.id}` });
  // Consents
  for (const c of consents) {
    const st = effectiveStatus(c);
    const t = TEMPLATE_BY_ID[c.consentTypeId];
    const proc = procedures.find((p) => p.id === c.procedureId || (p.cycleId === c.cycleId && t?.procedureTypes.includes(p.type) && p.status === 'Scheduled'));
    const due = proc?.date ?? addDays((c.createdAt ?? today).slice(0, 10), 7);
    if (['Pending', 'Draft', 'Pending Signature'].includes(st)) push({ id: `T-CNS-${c.id}`, kind: 'Pending consent', title: `${st === 'Pending Signature' ? 'Collect signatures' : 'Complete consent'}: ${t?.title ?? c.consentTypeId}`, coupleId: c.coupleId, cycleId: c.cycleId, priority: proc && proc.date <= addDays(today, 2) ? 'Critical' : 'High', due, department: 'Reproductive Medicine', roles: [...MGMT, 'specialist', 'nurse', 'receptionist'], assigneeId: null, to: `/patients/${c.coupleId}?tab=consents&consent=${c.id}`, alertRule: proc ? 'A-CONSENT-PROC' : undefined });
    if (st === 'Signed') push({ id: `T-VER-${c.id}`, kind: 'Pending consultant authorisation', title: `Verify signed consent: ${t?.title ?? c.consentTypeId}`, coupleId: c.coupleId, cycleId: c.cycleId, priority: proc && proc.date <= addDays(today, 2) ? 'Critical' : 'High', due, department: 'Reproductive Medicine', roles: [...MGMT, 'specialist', 'nurse'], assigneeId: null, to: `/patients/${c.coupleId}?tab=consents&consent=${c.id}`, alertRule: proc ? 'A-CONSENT-PROC' : 'A-AUTH' });
    if (st === 'Expired') push({ id: `T-EXP-${c.id}`, kind: 'Expired consent', title: `Renew expired consent: ${t?.title ?? c.consentTypeId}`, coupleId: c.coupleId, cycleId: c.cycleId, priority: 'High', due: c.expiresOn ?? today, department: 'Reproductive Medicine', roles: [...MGMT, 'specialist', 'receptionist'], assigneeId: null, to: `/patients/${c.coupleId}?tab=consents&consent=${c.id}` });
  }
  // Procedures needing documentation
  for (const p of procedures.filter((x) => x.status === 'Scheduled' && x.date < today)) push({ id: `T-PRC-${p.id}`, kind: 'Pending procedure documentation', title: `${p.type} on ${p.date} not documented`, coupleId: p.coupleId, cycleId: p.cycleId, priority: 'High', due: p.date, department: 'Procedure Theatre', roles: [...MGMT, 'specialist', 'nurse'], assigneeId: p.doctorId, to: `/procedures?q=${p.id}` });
  // Monitoring
  for (const v of monitoring.filter((x) => x.reviewStatus === 'Pending Review')) push({ id: `T-MON-${v.id}`, kind: 'Scan awaiting review', title: `Review scan – cycle day ${v.cycleDay}`, coupleId: v.coupleId, cycleId: v.cycleId, priority: 'High', due: v.date, department: 'Reproductive Medicine', roles: [...MGMT, 'specialist'], assigneeId: null, to: `/monitoring?visit=${v.id}`, alertRule: 'A-REVIEW' });
  for (const a of appts.filter((x) => x.type === 'Follicular Monitoring' && x.status === 'Scheduled' && x.date >= today && x.date <= addDays(today, 2))) push({ id: `T-MONDUE-${a.id}`, kind: 'Upcoming follicular monitoring', title: `Monitoring scan ${a.date === today ? 'today' : a.date} at ${a.time}`, coupleId: a.coupleId, cycleId: a.cycleId, priority: 'Normal', due: a.date, department: 'Ultrasound', roles: [...MGMT, 'nurse', 'specialist'], assigneeId: a.doctorId, to: `/appointments?q=${a.id}`, alertRule: 'A-MONITOR' });
  // Andrology
  for (const s of samples.filter((x) => x.status === 'Collected')) push({ id: `T-SMP-${s.id}`, kind: 'Pending semen analysis', title: `Analyse / prepare sample ${s.id}`, coupleId: s.coupleId, cycleId: s.cycleId, priority: s.cycleId ? 'High' : 'Normal', due: s.collectedAt.slice(0, 10), department: 'Andrology', roles: [...MGMT, 'andrologist'], assigneeId: null, to: `/andrology?q=${s.id}`, alertRule: 'A-LAB-DOC' });
  // Embryology
  const fert = new Set(oocytes.filter((o) => o.fertilisationResult === 'Pending').map((o) => o.cycleId));
  for (const cid of fert) push({ id: `T-FERT-${cid}`, kind: 'Pending fertilisation check', title: `Day-1 fertilisation check (${oocytes.filter((o) => o.cycleId === cid && o.fertilisationResult === 'Pending').length} oocytes)`, coupleId: oocytes.find((o) => o.cycleId === cid)!.coupleId, cycleId: cid, priority: 'Critical', due: today, department: 'Embryology Laboratory', roles: [...MGMT, 'embryologist'], assigneeId: null, to: `/embryology/workbench/${cid}`, alertRule: 'A-LAB-DOC' });
  const culture = new Set(embryos.filter((e) => e.status === 'In Culture' && !e.observations.some((o) => o.date === today)).map((e) => e.cycleId));
  for (const cid of culture) push({ id: `T-EMB-${cid}`, kind: 'Pending embryo observation', title: `Record today’s embryo observations`, coupleId: embryos.find((e) => e.cycleId === cid)!.coupleId, cycleId: cid, priority: 'High', due: today, department: 'Embryology Laboratory', roles: [...MGMT, 'embryologist'], assigneeId: null, to: `/embryology/workbench/${cid}`, alertRule: 'A-LAB-DOC' });
  for (const e of embryos.filter((x) => x.pendingDisposition)) push({ id: `T-AUTH-${e.id}`, kind: 'Pending authorisation', title: `Authorise ${e.pendingDisposition!.type.toLowerCase()} of ${e.id}`, coupleId: e.coupleId, cycleId: e.cycleId, priority: 'High', due: e.pendingDisposition!.at.slice(0, 10), department: 'Embryology Laboratory', roles: [...MGMT, 'embryologist'], assigneeId: null, to: `/embryology?embryo=${e.id}`, alertRule: 'A-AUTH' });
  // Cryostorage
  const win = rule('R-STORAGE-RENEWAL').param ?? 60;
  for (const it of cryo.filter((x) => x.status === 'Stored' && x.storageValidTill <= addDays(today, win))) push({ id: `T-REN-${it.id}`, kind: 'Storage renewal', title: `${it.storageValidTill < today ? 'Storage expired' : 'Storage expires'} ${it.storageValidTill} – ${it.id}`, coupleId: it.coupleId, cycleId: it.cycleId, priority: it.storageValidTill < today ? 'Critical' : 'Normal', due: it.storageValidTill, department: 'Embryology Laboratory', roles: [...MGMT, 'embryologist', 'receptionist'], assigneeId: null, to: '/cryostorage?tab=renewals', alertRule: 'A-RENEWAL' });
  for (const it of cryo.filter((x) => x.auditFlag)) push({ id: `T-AUD-${it.id}`, kind: 'Pending cryostorage documentation', title: `Resolve audit finding on ${it.id}`, detail: it.auditFlag!, coupleId: it.coupleId, cycleId: it.cycleId, priority: 'High', due: today, department: 'Embryology Laboratory', roles: [...MGMT, 'embryologist'], assigneeId: null, to: '/cryostorage?flag=1', alertRule: 'A-LAB-DOC' });
  for (const t of tanks.filter((x) => x.status === 'Alert')) push({ id: `T-TANK-${t.id}`, kind: 'Equipment alert', title: `${t.name}: equipment alert`, detail: t.alertNote ?? '', coupleId: null, cycleId: null, priority: 'Critical', due: today, department: 'Embryology Laboratory', roles: [...MGMT, 'embryologist'], assigneeId: null, to: '/cryostorage?tab=alarms', alertRule: 'A-TANK' });
  for (const m of (await db.tankMaintenance.toArray()).filter((x) => x.status !== 'Done' && x.due < today)) push({ id: `T-MNT-${m.id}`, kind: 'Tank maintenance overdue', title: `${m.kind} overdue – ${tanks.find((t) => t.id === m.tankId)?.name ?? m.tankId}`, detail: `Due ${m.due}`, coupleId: null, cycleId: null, priority: 'High', due: m.due, department: 'Embryology Laboratory', roles: [...MGMT, 'embryologist'], assigneeId: null, to: '/cryostorage?tab=alarms', alertRule: 'A-TANK' });
  for (const p of procedures.filter((x) => x.type === 'OPU' && x.status === 'Completed' && (x.oocytesRetrieved ?? 0) > 0 && !oocytes.some((o) => o.cycleId === x.cycleId))) push({ id: `T-OPU-${p.id}`, kind: 'Egg grading due', title: `Grade ${p.oocytesRetrieved} egg(s) from ${p.id}`, coupleId: p.coupleId, cycleId: p.cycleId, priority: 'Critical', due: p.date, department: 'Embryology Laboratory', roles: [...MGMT, 'embryologist'], assigneeId: null, to: `/embryology/opu/${p.cycleId}`, alertRule: 'A-LAB-DOC' });
  // Billing
  const [allocs, refunds] = await Promise.all([db.allocations.toArray(), db.refunds.toArray()]);
  for (const r of refunds.filter((x) => x.status === 'Pending Approval' || x.status === 'Approved')) push({ id: `T-RFD-${r.id}`, kind: r.status === 'Approved' ? 'Refund to process' : 'Refund approval', title: `${r.status === 'Approved' ? 'Process' : 'Approve'} refund ₹${r.amount.toLocaleString('en-IN')} (${r.source})`, detail: r.reason, coupleId: r.coupleId, cycleId: null, priority: 'High', due: r.requestedAt.slice(0, 10), department: 'Billing', roles: r.status === 'Approved' ? [...MGMT, 'billing'] : MGMT, assigneeId: null, to: `/billing?view=refunds` });
  for (const inv of invoices.filter((x) => x.pendingDiscount)) push({ id: `T-DSC-${inv.id}`, kind: 'Discount approval', title: `Approve ${inv.pendingDiscount!.kind.toLowerCase()} ₹${inv.pendingDiscount!.amount.toLocaleString('en-IN')} on ${inv.id}`, detail: inv.pendingDiscount!.reason, coupleId: inv.coupleId, cycleId: inv.cycleId, priority: 'High', due: inv.pendingDiscount!.at.slice(0, 10), department: 'Billing', roles: MGMT, assigneeId: null, to: `/billing?invoice=${inv.id}` });
  const { effectiveStatus: pkgStatus, milestones: pkgMilestones } = await import('./billing/packages');
  for (const a of (await db.packageAssignments.toArray()).filter((x) => pkgStatus(x) === 'Active')) {
    if (a.validTill <= addDays(today, 14)) push({ id: `T-PKX-${a.id}`, kind: 'Package expiring', title: `${a.packageName} expires ${a.validTill}`, detail: 'Extend (approval), close, or review unused services.', coupleId: a.coupleId, cycleId: a.cycleId, priority: a.validTill <= addDays(today, 3) ? 'High' : 'Normal', due: a.validTill, department: 'Billing', roles: [...MGMT, 'billing'], assigneeId: null, to: `/billing?view=packages&assignment=${a.id}` });
    for (const m of (await pkgMilestones(a)).filter((x) => x.status === 'Overdue')) push({ id: `T-PKM-${a.id}-${m.key}`, kind: 'Payment milestone overdue', title: `${m.label}: ₹${m.outstanding.toLocaleString('en-IN')} due since ${m.due}`, detail: 'Financial follow-up only — clinical work is not blocked.', coupleId: a.coupleId, cycleId: a.cycleId, priority: 'Normal', due: m.due ?? today, department: 'Billing', roles: [...MGMT, 'billing'], assigneeId: null, to: a.invoiceId ? `/billing?invoice=${a.invoiceId}` : '/billing?view=packages' });
  }
  for (const e of (await db.estimates.toArray()).filter((x) => ['Generated', 'Shared', 'Pending Discussion'].includes(x.status) && x.validTill && x.validTill >= today && x.validTill <= addDays(today, 7))) push({ id: `T-EST-${e.id}`, kind: 'Estimate follow-up', title: `Estimate ${e.id} (${e.treatmentType}) expires ${e.validTill}`, coupleId: e.coupleId, cycleId: e.cycleId, priority: 'Normal', due: e.validTill!, department: 'Billing', roles: [...MGMT, 'billing'], assigneeId: null, to: `/billing/estimates/${e.id}` });
  for (const a of appts.filter((x) => x.status === 'Scheduled' && x.date >= today && x.date <= addDays(today, 2))) push({ id: `T-CNF-${a.id}`, kind: 'Pending confirmation', title: `Confirm ${a.type} on ${a.date} ${a.time}`, coupleId: a.coupleId, cycleId: a.cycleId, priority: 'Normal', due: a.date, department: 'Front Office', roles: [...MGMT, 'receptionist'], assigneeId: null, to: `/appointments?appt=${a.id}` });
  for (const inv of invoices.filter((x) => ['Issued', 'Partially Paid', 'Overdue'].includes(x.status))) {
    const c = calcInvoice(inv, payments, allocs, refunds);
    const net = c.grand;
    const paid = c.netReceived;
    if (net - paid > 0) push({ id: `T-BIL-${inv.id}`, kind: 'Pending billing', title: `Collect ₹${(net - paid).toLocaleString('en-IN')} on ${inv.id}`, coupleId: inv.coupleId, cycleId: inv.cycleId, priority: 'Low', due: addDays(inv.date, 15), department: 'Billing', roles: [...MGMT, 'billing'], assigneeId: null, to: `/billing?invoice=${inv.id}` });
  }
  // Follow-ups
  for (const a of appts.filter((x) => (x.status === 'No Show' || (x.status === 'Scheduled' && x.date < today)))) push({ id: `T-FU-${a.id}`, kind: 'Overdue follow-up', title: `${a.status === 'No Show' ? 'Missed' : 'Overdue'}: ${a.type}`, coupleId: a.coupleId, cycleId: a.cycleId, priority: 'Normal', due: a.date, department: 'Front Office', roles: [...MGMT, 'receptionist', 'specialist'], assigneeId: null, to: `/appointments?q=${a.id}`, alertRule: 'A-FOLLOWUP' });
  // Investigations pending
  for (const i of investigations.filter((x) => x.status === 'Ordered')) push({ id: `T-INV-${i.id}`, kind: 'Investigation report pending', title: `${i.test} report awaited`, coupleId: i.coupleId, cycleId: i.cycleId, priority: 'Low', due: addDays(i.date, 3), department: 'Laboratory', roles: [...MGMT, 'specialist', 'nurse'], assigneeId: null, to: `/patients/${i.coupleId}?tab=clinical`, alertRule: 'A-INVESTIGATION' });
  // Doses due today (nursing)
  void cycles;
  const order: Record<Priority, number> = { Critical: 0, High: 1, Normal: 2, Low: 3 };
  return out.sort((a, b) => order[a.priority] - order[b.priority] || a.due.localeCompare(b.due));
}

export interface SmartAlert {
  id: string;
  category: AlertCategory;
  title: string;
  detail: string;
  to: string;
  simulated?: boolean;
}

/** Alerts are a filtered, categorised view of tasks plus integration failures; rules can be switched off in configuration. */
export function alertsFrom(tasks: Task[], role: RoleId): SmartAlert[] {
  const cfg = getConfig();
  const on = (id?: string) => !!id && cfg.alerts.find((a) => a.id === id)?.enabled !== false;
  const cat = (id: string) => cfg.alerts.find((a) => a.id === id)?.category ?? 'Informational';
  const out: SmartAlert[] = tasks
    .filter((t) => t.roles.includes(role) && on(t.alertRule) && (t.status !== 'Open' || t.priority === 'Critical'))
    .map((t) => ({ id: t.id, category: cat(t.alertRule!), title: t.title, detail: t.detail, to: t.to }));
  if (on('A-INTEGRATION')) {
    const fails = readIntegrationLog().filter((l) => l.result === 'Timeout' || l.result === 'Failed').slice(0, 3);
    for (const [i, f] of fails.entries()) out.unshift({ id: `INT-${i}`, category: 'Critical', title: `Integration ${f.result.toLowerCase()} – ${f.system.toUpperCase()} (simulated)`, detail: `${f.what} · ${new Date(f.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`, to: '/demo?tab=integrations', simulated: true });
  }
  return out;
}
