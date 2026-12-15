import { calcInvoice } from '../../services/billing/calc';
/* ==========================================================================
   Dashboard metrics — computed from live records, never stored.
   Snapshot metrics (what is true today) respect doctor / branch / type.
   Period metrics (registrations, retrievals, completions) also respect the
   selected date range.
   ========================================================================== */
import { db } from '../../data/db';
import type {
  Appointment,
  ClinicalAssessment,
  Consent,
  Couple,
  CryoItem,
  CryoTank,
  CycleType,
  Embryo,
  Invoice,
  MedicationOrder,
  MonitoringVisit,
  Oocyte,
  Patient,
  Payment,
  Procedure,
  SemenSample,
  TreatmentCycle,
} from '../../types/entities';
import { addDays, dayjs, todayIST } from '../../utils/format';

export interface DashboardFilters {
  days: number; // 0 = all time
  doctorId: string; // '' = all
  branchId: string; // 'ALL'
  type: '' | CycleType;
}

export interface DashboardData {
  today: string;
  from: string;
  patients: Map<string, Patient>;
  couples: Couple[];
  cycles: TreatmentCycle[];
  appointments: Appointment[];
  procedures: Procedure[];
  oocytes: Oocyte[];
  embryos: Embryo[];
  consents: Consent[];
  assessments: ClinicalAssessment[];
  monitoring: MonitoringVisit[];
  medications: MedicationOrder[];
  samples: SemenSample[];
  invoices: Invoice[];
  payments: Payment[];
  allocations: import('../../types/entities').PaymentAllocation[];
  refunds: import('../../types/entities').Refund[];
  tanks: CryoTank[];
  cryoItems: CryoItem[];
}

export async function loadDashboard(f: DashboardFilters): Promise<DashboardData> {
  const today = todayIST();
  const from = f.days ? addDays(today, -f.days) : '1900-01-01';
  const [patients, couplesAll, cyclesAll, appointments, procedures, oocytes, embryos, consents, assessments, monitoring, medications, samples, invoices, payments, tanks, cryoItems] = await Promise.all([
    db.patients.toArray(),
    db.couples.toArray(),
    db.cycles.toArray(),
    db.appointments.toArray(),
    db.procedures.toArray(),
    db.oocytes.toArray(),
    db.embryos.toArray(),
    db.consents.toArray(),
    db.assessments.toArray(),
    db.monitoring.toArray(),
    db.medications.toArray(),
    db.semenSamples.toArray(),
    db.invoices.toArray(),
    db.payments.toArray(),
    db.cryoTanks.toArray(),
    db.cryoItems.toArray(),
  ]);
  const [allocations, refunds] = await Promise.all([db.allocations.toArray(), db.refunds.toArray()]);
  const couples = couplesAll.filter((c) => (f.branchId === 'ALL' || c.branchId === f.branchId) && (!f.doctorId || c.consultantId === f.doctorId));
  const coupleIds = new Set(couples.map((c) => c.id));
  const cycles = cyclesAll.filter((c) => coupleIds.has(c.coupleId) && (!f.type || c.type === f.type) && (!f.doctorId || c.consultantId === f.doctorId));
  const cycleIds = new Set(cycles.map((c) => c.id));
  const inScope = <T extends { coupleId: string; cycleId?: string | null }>(r: T) => coupleIds.has(r.coupleId) && (!f.type || (r.cycleId ? cycleIds.has(r.cycleId) : false));
  return {
    today,
    from,
    patients: new Map(patients.map((p) => [p.id, p])),
    couples,
    cycles,
    appointments: appointments.filter((a) => coupleIds.has(a.coupleId) && (!f.doctorId || a.doctorId === f.doctorId) && (!f.type || (a.cycleId && cycleIds.has(a.cycleId)))),
    procedures: procedures.filter((p) => cycleIds.has(p.cycleId)),
    oocytes: oocytes.filter((o) => cycleIds.has(o.cycleId)),
    embryos: embryos.filter((e) => cycleIds.has(e.cycleId)),
    consents: consents.filter((c) => (f.type ? inScope(c) : coupleIds.has(c.coupleId))),
    assessments: assessments.filter((a) => coupleIds.has(a.coupleId)),
    monitoring: monitoring.filter((m) => cycleIds.has(m.cycleId)),
    medications: medications.filter((m) => cycleIds.has(m.cycleId)),
    samples: samples.filter((s) => coupleIds.has(s.coupleId) && (!f.type || (s.cycleId && cycleIds.has(s.cycleId)))),
    invoices: invoices.filter((i) => coupleIds.has(i.coupleId) && (!f.type || (i.cycleId && cycleIds.has(i.cycleId)))),
    payments: payments.filter((p) => coupleIds.has(p.coupleId)),
    allocations: allocations.filter((a) => coupleIds.has(a.coupleId)),
    refunds: refunds.filter((r) => coupleIds.has(r.coupleId)),
    tanks,
    cryoItems: cryoItems.filter((i) => coupleIds.has(i.coupleId)),
  };
}

export function invoiceNet(inv: Invoice): number {
  return calcInvoice(inv).grand;
}

export function computeMetrics(d: DashboardData) {
  const inRange = (date: string) => date >= d.from && date <= d.today;
  const active = d.cycles.filter((c) => c.status === 'Active');
  const activeCoupleIds = new Set(d.cycles.filter((c) => c.status === 'Active' || c.status === 'On Hold' || c.status === 'Planned').map((c) => c.coupleId));
  const scheduled = (types: Procedure['type'][]) => d.procedures.filter((p) => types.includes(p.type) && p.status === 'Scheduled' && p.date >= d.today);
  const completedOpu = d.procedures.filter((p) => p.type === 'OPU' && p.status === 'Completed' && inRange(p.date));
  const by = <T extends { invoiceId: string | null }>(xs: T[], id: string) => xs.filter((x) => x.invoiceId === id);
  const outstanding = d.invoices.filter((i) => i.status !== 'Cancelled' && i.status !== 'Draft').reduce((a, i) => a + calcInvoice(i, by(d.payments, i.id), by(d.allocations, i.id), by(d.refunds, i.id)).outstanding, 0);
  const collected = d.payments.filter((p) => inRange(p.date)).reduce((a, p) => a + p.amount, 0) - d.refunds.filter((r) => r.status === 'Processed' && inRange((r.processedAt ?? '').slice(0, 10))).reduce((a, r) => a + r.amount, 0);

  const withBeta = d.cycles.filter((c) => c.outcome?.betaHcgResult === 'Positive' || c.outcome?.betaHcgResult === 'Negative');
  const betaPositive = withBeta.filter((c) => c.outcome?.betaHcgResult === 'Positive');
  const awaitingBeta = d.cycles.filter((c) => c.outcome?.betaHcgResult === 'Pending');

  const pendingAdmin = d.medications.flatMap((m) => m.administrations.filter((a) => a.date === d.today && a.status === 'Pending').map((a) => ({ m, a })));

  return {
    patient: {
      totalCouples: d.couples.length,
      newRegistrations: d.couples.filter((c) => inRange(c.registeredOn)).length,
      activeTreatmentCouples: activeCoupleIds.size,
      followUp: d.couples.filter((c) => c.status === 'Follow-up').length,
    },
    treatment: {
      active: active.length,
      stimulation: active.filter((c) => c.currentStage === 'stimulation').length,
      monitoringDue: active.filter((c) => c.currentStage === 'monitoring' || c.currentStage === 'endometrial_prep' || c.currentStage === 'trigger').length,
      opuScheduled: scheduled(['OPU']).length,
      etScheduled: scheduled(['Embryo Transfer', 'Frozen Embryo Transfer']).length,
      iuiScheduled: scheduled(['IUI']).length,
      completed: d.cycles.filter((c) => c.status === 'Completed' && inRange(c.updatedAt.slice(0, 10))).length,
      completedAll: d.cycles.filter((c) => c.status === 'Completed').length,
      cancelled: d.cycles.filter((c) => c.status === 'Cancelled').length,
      onHold: d.cycles.filter((c) => c.status === 'On Hold').length,
      planned: d.cycles.filter((c) => c.status === 'Planned').length,
    },
    lab: {
      eggsRetrieved: completedOpu.reduce((a, p) => a + (p.oocytesRetrieved ?? 0), 0),
      opuCount: completedOpu.length,
      fertilisationPending: d.oocytes.filter((o) => o.fertilisationResult === 'Pending').length,
      underObservation: d.embryos.filter((e) => e.status === 'In Culture').length,
      frozen: d.embryos.filter((e) => e.status === 'Frozen').length,
      transferred: d.embryos.filter((e) => e.status === 'Transferred').length,
      samplesAwaitingPrep: d.samples.filter((s) => s.status === 'Collected').length,
    },
    outcome: { withBeta: withBeta.length, betaPositive: betaPositive.length, awaitingBeta: awaitingBeta.length, clinicalConfirmed: d.cycles.filter((c) => c.outcome?.clinicalPregnancy === 'Confirmed').length },
    ops: {
      todaysAppointments: d.appointments.filter((a) => a.date === d.today).sort((a, b) => a.time.localeCompare(b.time)),
      todaysProcedures: d.procedures.filter((p) => p.date === d.today).sort((a, b) => a.time.localeCompare(b.time)),
      pendingDocs: [
        ...d.assessments.filter((a) => a.state === 'Draft').map((a) => ({ kind: 'Assessment draft', id: a.id, coupleId: a.coupleId, to: `/clinical?q=${a.id}` })),
        ...d.monitoring.filter((m) => m.reviewStatus === 'Pending Review').map((m) => ({ kind: 'Scan awaiting review', id: m.id, coupleId: m.coupleId, to: `/monitoring?cycle=${m.cycleId}` })),
      ],
      pendingLab: [
        ...d.oocytes.filter((o) => o.fertilisationResult === 'Pending').reduce<{ cycleId: string; coupleId: string; n: number }[]>((acc, o) => {
          const x = acc.find((a) => a.cycleId === o.cycleId);
          if (x) x.n++;
          else acc.push({ cycleId: o.cycleId, coupleId: o.coupleId, n: 1 });
          return acc;
        }, []).map((x) => ({ kind: `Fertilisation check · ${x.n} oocytes`, id: x.cycleId, coupleId: x.coupleId, to: `/embryology/workbench/${x.cycleId}` })),
        ...Array.from(new Set(d.embryos.filter((e) => e.status === 'In Culture').map((e) => e.cycleId))).map((cid) => ({
          kind: `Embryo observation · ${d.embryos.filter((e) => e.cycleId === cid && e.status === 'In Culture').length} in culture`,
          id: cid,
          coupleId: d.embryos.find((e) => e.cycleId === cid)!.coupleId,
          to: `/embryology?cycle=${cid}`,
        })),
        ...d.samples.filter((s) => s.status === 'Collected').map((s) => ({ kind: 'Sperm preparation', id: s.id, coupleId: s.coupleId, to: `/andrology?q=${s.id}` })),
      ],
      pendingConsents: d.consents.filter((c) => c.status === 'Pending' || c.status === 'Signed'),
      upcomingFollowUps: d.appointments.filter((a) => a.date > d.today && a.date <= addDays(d.today, 7) && a.status === 'Scheduled').sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)),
      pendingAdmin,
      overdue: d.appointments.filter((a) => a.status === 'Scheduled' && a.date < d.today),
      missed: d.appointments.filter((a) => a.status === 'No Show' && a.date >= addDays(d.today, -7)),
      authPending: d.embryos.filter((e) => !!e.pendingDisposition),
      tankAlerts: d.tanks.filter((t) => t.status === 'Alert'),
      auditFlags: d.cryoItems.filter((i) => !!i.auditFlag),
      reviewPending: d.monitoring.filter((m) => m.reviewStatus === 'Pending Review'),
    },
    finance: { outstanding, collected, partiallyPaid: d.invoices.filter((i) => i.status === 'Partially Paid' || i.status === 'Issued').length, refunds: d.payments.filter((p) => p.refund).length + d.refunds.filter((r) => r.status === 'Processed').length },
  };
}

export type Metrics = ReturnType<typeof computeMetrics>;

export function monthlyRegistrations(d: DashboardData, months = 6) {
  const out: { month: string; couples: number }[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const m = dayjs(d.today).subtract(i, 'month');
    const key = m.format('YYYY-MM');
    out.push({ month: m.format('MMM YY'), couples: d.couples.filter((c) => c.registeredOn.startsWith(key)).length });
  }
  return out;
}

export function opuTrend(d: DashboardData, months = 6) {
  const out: { month: string; oocytes: number; mii: number; opu: number }[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const m = dayjs(d.today).subtract(i, 'month');
    const key = m.format('YYYY-MM');
    const opus = d.procedures.filter((p) => p.type === 'OPU' && p.status === 'Completed' && p.date.startsWith(key));
    const ids = new Set(opus.map((p) => p.cycleId));
    const oo = d.oocytes.filter((o) => ids.has(o.cycleId));
    out.push({ month: m.format('MMM YY'), opu: opus.length, oocytes: oo.length, mii: oo.filter((o) => o.maturity === 'MII').length });
  }
  return out;
}
