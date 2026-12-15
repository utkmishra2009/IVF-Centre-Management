import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, ChartColumn, Check, ChevronDown, GraduationCap, Play, Table2, UserCheck } from 'lucide-react';
import { AppIcon } from '../../config/moduleIcons';
import type { ModuleKey } from '../../config/permissions';
import { CoupleAvatar } from '../../components/ui/Graphics';
import { useToast } from '../../store/toast';
import { setAppointmentStatus, verifyConsent } from '../../services/workflows';
import { haptic } from '../../utils/motion';
import { useLive } from '../../hooks/useLive';
import { db } from '../../data/db';
import { loadPrefs } from '../../services/repository';
import type { Couple } from '../../types/entities';
import { useSession } from '../../store/session';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/Badge';
import { Skeleton } from '../../components/ui/Misc';
import { Term } from '../../components/ui/Term';
import { computeMetrics, loadDashboard, monthlyRegistrations, opuTrend, type DashboardData, type DashboardFilters, type Metrics } from './metrics';
import { BRANCHES, ROLE_BY_ID, SPECIALIST_IDS, USERS } from '../../data/reference';
import { fmtDate, fmtINRShort, fmtTime } from '../../utils/format';
import type { RoleId } from '../../types/entities';
import { useGuide } from '../academy/engine/guide';

/* Brand-derived categorical palette — validated with the dataviz checker (all gates pass;
   ochre is below 3:1 contrast, so every chart ships value labels and a table view). */
const SERIES = ['#3a5fa8', '#de5a3f', '#9b5a86', '#c99a2e'];
const AXIS = { fontSize: 11, fill: '#737986' };

/* ---------------- Needs attention ---------------- */
type Sev = 'high' | 'med' | 'low';
interface Item {
  sev: Sev;
  title: string;
  detail: string;
  to: string;
  roles: RoleId[];
  /** Inline one-tap action (committed after an Undo grace period). */
  quick?: { kind: 'verifyConsent'; id: string };
}
const moduleOf = (to: string) => (to.split('?')[0].split('/')[1] || 'dashboard') as ModuleKey;

function attention(d: DashboardData, m: Metrics, coupleName: (id: string) => string): Item[] {
  const all: RoleId[] = ['admin', 'manager'];
  const items: Item[] = [];
  m.ops.tankAlerts.forEach((t) => items.push({ sev: 'high', title: `${t.name}: equipment alert`, detail: t.alertNote ?? '', to: '/cryostorage', roles: [...all, 'embryologist'] }));
  m.ops.reviewPending.forEach((v) => items.push({ sev: 'high', title: 'Scan awaiting your review', detail: `${coupleName(v.coupleId)} · cycle day ${v.cycleDay}`, to: `/monitoring?visit=${v.id}`, roles: [...all, 'specialist'] }));
  const fert = new Map<string, number>();
  d.oocytes.filter((o) => o.fertilisationResult === 'Pending').forEach((o) => fert.set(o.cycleId, (fert.get(o.cycleId) ?? 0) + 1));
  fert.forEach((n, cid) => items.push({ sev: 'high', title: `Fertilisation check due · ${n} oocytes`, detail: `${coupleName(d.oocytes.find((o) => o.cycleId === cid)!.coupleId)} · ${cid}`, to: `/embryology?view=oocytes&cycle=${cid}`, roles: [...all, 'embryologist'] }));
  m.ops.todaysProcedures.filter((p) => !p.consentVerified && p.status === 'Scheduled').forEach((p) => items.push({ sev: 'high', title: `${p.type} today — consent not verified`, detail: coupleName(p.coupleId), to: `/compliance?q=${p.cycleId}`, roles: [...all, 'specialist', 'nurse'] }));
  m.ops.pendingConsents.forEach((c) => items.push({ sev: 'med', title: c.status === 'Signed' ? 'Consent signed — awaiting verification' : 'Consent not signed', detail: `${coupleName(c.coupleId)} · ${c.consentTypeId}${c.cycleId ? ` · ${c.cycleId}` : ''}`, to: `/compliance?consent=${c.id}`, roles: [...all, 'specialist', 'receptionist', 'nurse'], quick: c.status === 'Signed' ? { kind: 'verifyConsent', id: c.id } : undefined }));
  if (m.ops.pendingAdmin.length) items.push({ sev: 'med', title: `${m.ops.pendingAdmin.length} medication doses due today`, detail: Array.from(new Set(m.ops.pendingAdmin.map((x) => coupleName(x.m.coupleId)))).slice(0, 3).join(', '), to: `/cycles?cycle=${m.ops.pendingAdmin[0].m.cycleId}`, roles: [...all, 'nurse'] });
  m.ops.authPending.length && items.push({ sev: 'med', title: `${m.ops.authPending.length} embryo dispositions awaiting authorisation`, detail: Array.from(new Set(m.ops.authPending.map((e) => e.cycleId))).join(', '), to: `/embryology?cycle=${m.ops.authPending[0].cycleId}&status=Arrested`, roles: [...all, 'embryologist'] });
  d.samples.filter((s) => s.status === 'Collected').forEach((s) => items.push({ sev: 'med', title: 'Sperm sample awaiting preparation', detail: `${coupleName(s.coupleId)} · ${s.id}`, to: `/andrology?q=${s.id}`, roles: [...all, 'andrologist', 'embryologist'] }));
  m.ops.auditFlags.forEach((i) => items.push({ sev: 'med', title: 'Cryostorage audit finding', detail: `${i.id} · ${i.auditFlag}`, to: '/cryostorage?flag=1', roles: [...all, 'embryologist'] }));
  m.ops.missed.forEach((a) => items.push({ sev: 'med', title: 'Missed appointment', detail: `${coupleName(a.coupleId)} · ${a.type} · ${fmtDate(a.date)}`, to: `/appointments?q=${a.coupleId}`, roles: [...all, 'receptionist', 'specialist'] }));
  m.ops.overdue.forEach((a) => items.push({ sev: 'med', title: 'Overdue follow-up', detail: `${coupleName(a.coupleId)} · ${a.type} · due ${fmtDate(a.date)}`, to: '/appointments?view=overdue', roles: [...all, 'receptionist', 'nurse'] }));
  d.assessments.filter((a) => a.state === 'Draft').forEach((a) => items.push({ sev: 'low', title: 'Clinical note still in draft', detail: `${coupleName(a.coupleId)} · ${a.id}`, to: `/clinical?q=${a.id}`, roles: [...all, 'specialist'] }));
  Array.from(new Set(d.embryos.filter((e) => e.status === 'In Culture').map((e) => e.cycleId))).forEach((cid) => items.push({ sev: 'low', title: `Embryo observation due · ${d.embryos.filter((e) => e.cycleId === cid && e.status === 'In Culture').length} in culture`, detail: `${coupleName(d.embryos.find((e) => e.cycleId === cid)!.coupleId)} · ${cid}`, to: `/embryology?cycle=${cid}`, roles: [...all, 'embryologist'] }));
  if (m.finance.outstanding > 0) items.push({ sev: 'low', title: `${fmtINRShort(m.finance.outstanding)} outstanding`, detail: `${m.finance.partiallyPaid} open invoices`, to: '/billing?view=dues', roles: ['billing', 'manager'] });
  const order = { high: 0, med: 1, low: 2 };
  return items.sort((a, b) => order[a.sev] - order[b.sev]);
}

/* ---------------- Key numbers per role ---------------- */
interface Stat {
  label: ReactNode;
  value: string | number;
  sub: string;
  to: string;
}
function keyStats(m: Metrics, role: RoleId): Stat[] {
  const s = {
    active: { label: 'Active cycles', value: m.treatment.active, sub: `${m.treatment.planned} planned · ${m.treatment.onHold} on hold`, to: '/cycles?status=Active' },
    proc: { label: <><Term k="OPU">OPU</Term> · transfers booked</>, value: `${m.treatment.opuScheduled} · ${m.treatment.etScheduled}`, sub: 'Today and upcoming', to: '/procedures?status=Scheduled' },
    culture: { label: 'Embryos in culture', value: m.lab.underObservation, sub: `${m.lab.frozen} frozen · ${m.lab.transferred} transferred`, to: '/embryology?status=In Culture' },
    dues: { label: 'Outstanding', value: fmtINRShort(m.finance.outstanding), sub: `${m.finance.partiallyPaid} open invoices`, to: '/billing?view=dues' },
    couples: { label: 'Couples', value: m.patient.totalCouples, sub: `${m.patient.newRegistrations} new in period`, to: '/patients' },
    review: { label: 'Scans to review', value: m.ops.reviewPending.length, sub: 'Awaiting your decision', to: '/monitoring?review=Pending Review' },
    doses: { label: 'Doses due today', value: m.ops.pendingAdmin.length, sub: 'Across active cycles', to: m.ops.pendingAdmin[0] ? `/cycles?cycle=${m.ops.pendingAdmin[0].m.cycleId}` : '/cycles' },
    today: { label: 'Appointments today', value: m.ops.todaysAppointments.length, sub: `${m.ops.todaysAppointments.filter((a) => a.status === 'Arrived').length} arrived`, to: '/appointments?view=today' },
    procToday: { label: 'Procedures today', value: m.ops.todaysProcedures.length, sub: m.ops.todaysProcedures.map((p) => p.type).join(' · ') || 'None', to: '/procedures?view=today' },
    fert: { label: 'Fertilisation checks', value: m.lab.fertilisationPending, sub: 'Oocytes awaiting Day 1', to: '/embryology?view=oocytes&result=Pending' },
    auth: { label: 'Authorisations pending', value: m.ops.authPending.length, sub: 'Embryo dispositions', to: '/embryology?status=Arrested' },
    samples: { label: 'Samples to prepare', value: m.lab.samplesAwaitingPrep, sub: 'Andrology', to: '/andrology?status=Collected' },
    consents: { label: 'Consents pending', value: m.ops.pendingConsents.length, sub: 'Awaiting signature or verification', to: '/compliance?status=pending' },
    overdue: { label: 'Overdue / missed', value: m.ops.overdue.length + m.ops.missed.length, sub: 'Need a call back', to: '/appointments?view=overdue' },
    collected: { label: 'Collected', value: fmtINRShort(m.finance.collected), sub: 'In selected period', to: '/billing?view=payments' },
    refunds: { label: 'Refunds', value: m.finance.refunds, sub: 'Recorded as negative receipts', to: '/billing?view=payments' },
    eggs: { label: <>Eggs retrieved</>, value: m.lab.eggsRetrieved, sub: `From ${m.lab.opuCount} OPUs in period`, to: '/embryology?view=oocytes' },
  } satisfies Record<string, Stat>;
  const by: Record<RoleId, (keyof typeof s)[]> = {
    admin: ['active', 'proc', 'culture', 'couples', 'dues'],
    manager: ['active', 'proc', 'eggs', 'culture', 'dues'],
    specialist: ['review', 'active', 'proc', 'culture'],
    nurse: ['doses', 'today', 'procToday', 'active'],
    embryologist: ['fert', 'culture', 'auth', 'procToday'],
    andrologist: ['samples', 'procToday', 'culture'],
    receptionist: ['today', 'overdue', 'couples', 'procToday'],
    billing: ['dues', 'collected', 'refunds', 'couples'],
    ot: ['procToday', 'proc', 'today'],
    accounts: ['dues', 'collected', 'refunds', 'couples'],
    counsellor: ['consents', 'today', 'couples', 'active'],
  };
  return by[role].map((k) => s[k]);
}

function ChartCard({ title, desc, table, children }: { title: string; desc: string; table: { head: string[]; rows: (string | number)[][] }; children: ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className="card chart-card">
      <div className="card__head">
        <div>
          <h2>{title}</h2>
          <p className="subtle" style={{ fontSize: 12 }}>{desc}</p>
        </div>
        <div className="segmented" role="group" aria-label={`${title} view`}>
          <button type="button" aria-pressed={!asTable} onClick={() => setAsTable(false)} title="Chart"><ChartColumn size={14} aria-label="Chart" /></button>
          <button type="button" aria-pressed={asTable} onClick={() => setAsTable(true)} title="Table"><Table2 size={14} aria-label="Table" /></button>
        </div>
      </div>
      <div className="card__body">
        {asTable ? (
          <table className="table mini-table">
            <thead><tr>{table.head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} data-label={table.head[j]} className={j ? 'num' : undefined}>{c}</td>)}</tr>)}</tbody>
          </table>
        ) : (
          <div style={{ height: 220 }}>{children}</div>
        )}
      </div>
    </section>
  );
}

function Charts({ d, m, which }: { d: DashboardData; m: Metrics; which: string[] }) {
  const tip = { contentStyle: { borderRadius: 10, border: '1px solid #e6e3dc', fontSize: 12, boxShadow: '0 6px 16px rgba(22,24,29,.08)' }, cursor: { fill: 'rgba(121,63,85,0.05)' } };
  const reg = monthlyRegistrations(d);
  const byStatus = (['Planned', 'Active', 'On Hold', 'Completed', 'Cancelled'] as const).map((s) => ({ status: s, cycles: d.cycles.filter((c) => c.status === s).length }));
  const typeMix = (['IVF', 'ICSI', 'IUI', 'FET'] as const).map((t, i) => ({ type: t, cycles: d.cycles.filter((c) => c.type === t).length, fill: SERIES[i] }));
  const opu = opuTrend(d);
  const emb = (['In Culture', 'Transferred', 'Frozen', 'Discarded'] as const).map((s) => ({ status: s, embryos: d.embryos.filter((e) => e.status === s).length }));
  const charts: Record<string, ReactNode> = {
    status: (
      <ChartCard key="status" title="Cycles by status" desc="All cycles in scope" table={{ head: ['Status', 'Cycles'], rows: byStatus.map((r) => [r.status, r.cycles]) }}>
        <ResponsiveContainer><BarChart data={byStatus} layout="vertical" margin={{ top: 4, right: 28, left: 8, bottom: 0 }}><CartesianGrid horizontal={false} stroke="#efede8" /><XAxis type="number" allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} /><YAxis type="category" dataKey="status" tick={AXIS} axisLine={false} tickLine={false} width={74} /><Tooltip {...tip} /><Bar isAnimationActive={false} dataKey="cycles" name="Cycles" fill={SERIES[0]} radius={[0, 4, 4, 0]} maxBarSize={18}><LabelList dataKey="cycles" position="right" style={{ fontSize: 11, fill: '#16181d' }} /></Bar></BarChart></ResponsiveContainer>
      </ChartCard>
    ),
    opu: (
      <ChartCard key="opu" title="OPU trend" desc="Oocytes retrieved vs mature (MII) per month" table={{ head: ['Month', 'OPUs', 'Oocytes', 'MII'], rows: opu.map((r) => [r.month, r.opu, r.oocytes, r.mii]) }}>
        <ResponsiveContainer><LineChart data={opu} margin={{ top: 10, right: 12, left: -24, bottom: 0 }}><CartesianGrid vertical={false} stroke="#efede8" /><XAxis dataKey="month" tick={AXIS} axisLine={false} tickLine={false} /><YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} /><Tooltip {...tip} cursor={{ stroke: '#d3cfc6' }} /><Legend iconType="plainline" wrapperStyle={{ fontSize: 11 }} /><Line type="monotone" dataKey="oocytes" name="Oocytes retrieved" stroke={SERIES[0]} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: '#fff' }} isAnimationActive={false} /><Line type="monotone" dataKey="mii" name="Mature (MII)" stroke={SERIES[1]} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: '#fff' }} isAnimationActive={false} /></LineChart></ResponsiveContainer>
      </ChartCard>
    ),
    type: (
      <ChartCard key="type" title="Treatment types" desc="Cycles by type" table={{ head: ['Type', 'Cycles'], rows: typeMix.map((r) => [r.type, r.cycles]) }}>
        <ResponsiveContainer><BarChart data={typeMix} margin={{ top: 18, right: 4, left: -24, bottom: 0 }}><CartesianGrid vertical={false} stroke="#efede8" /><XAxis dataKey="type" tick={AXIS} axisLine={false} tickLine={false} /><YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} /><Tooltip {...tip} /><Bar isAnimationActive={false} dataKey="cycles" name="Cycles" radius={[4, 4, 0, 0]} maxBarSize={36}>{typeMix.map((t) => <Cell key={t.type} fill={t.fill} />)}<LabelList dataKey="cycles" position="top" style={{ fontSize: 11, fill: '#16181d' }} /></Bar></BarChart></ResponsiveContainer>
      </ChartCard>
    ),
    reg: (
      <ChartCard key="reg" title="Couple registrations" desc="Per month · last 6 months" table={{ head: ['Month', 'Couples'], rows: reg.map((r) => [r.month, r.couples]) }}>
        <ResponsiveContainer><BarChart data={reg} margin={{ top: 18, right: 4, left: -24, bottom: 0 }}><CartesianGrid vertical={false} stroke="#efede8" /><XAxis dataKey="month" tick={AXIS} axisLine={false} tickLine={false} /><YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} /><Tooltip {...tip} /><Bar isAnimationActive={false} dataKey="couples" name="Couples" fill={SERIES[2]} radius={[4, 4, 0, 0]} maxBarSize={28}><LabelList dataKey="couples" position="top" style={{ fontSize: 11, fill: '#16181d' }} /></Bar></BarChart></ResponsiveContainer>
      </ChartCard>
    ),
    emb: (
      <ChartCard key="emb" title="Embryos by status" desc="Current laboratory inventory" table={{ head: ['Status', 'Embryos'], rows: emb.map((r) => [r.status, r.embryos]) }}>
        <ResponsiveContainer><BarChart data={emb} margin={{ top: 18, right: 4, left: -24, bottom: 0 }}><CartesianGrid vertical={false} stroke="#efede8" /><XAxis dataKey="status" tick={AXIS} axisLine={false} tickLine={false} /><YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} /><Tooltip {...tip} /><Bar isAnimationActive={false} dataKey="embryos" name="Embryos" fill={SERIES[2]} radius={[4, 4, 0, 0]} maxBarSize={36}><LabelList dataKey="embryos" position="top" style={{ fontSize: 11, fill: '#16181d' }} /></Bar></BarChart></ResponsiveContainer>
      </ChartCard>
    ),
    outcome: (
      <section key="outcome" className="card">
        <div className="card__head"><div><h2>Recorded outcomes</h2><p className="subtle" style={{ fontSize: 12 }}>Counts only · nothing is inferred</p></div></div>
        <div className="card__body outcome">
          <div className="outcome__row"><span className="outcome__n">{m.outcome.betaPositive} of {m.outcome.withBeta}</span><span><strong><Term k="BetaHCG">Beta-hCG</Term> positive</strong><span className="subtle">Denominator: cycles with a recorded positive or negative beta-hCG</span></span></div>
          <div className="outcome__bar" role="img" aria-label={`${m.outcome.betaPositive} of ${m.outcome.withBeta}`}><span style={{ width: m.outcome.withBeta ? `${(m.outcome.betaPositive / m.outcome.withBeta) * 100}%` : 0 }} /></div>
          <div className="outcome__row"><span className="outcome__n">{m.outcome.clinicalConfirmed}</span><span><strong>Clinical pregnancy confirmed</strong><span className="subtle">Of {m.outcome.betaPositive} positive beta-hCG results</span></span></div>
          <div className="outcome__row"><span className="outcome__n">{m.outcome.awaitingBeta}</span><span><strong>Awaiting beta-hCG</strong><span className="subtle">Transfer done, result not yet recorded</span></span></div>
          <p className="subtle" style={{ fontSize: 11.5 }}>Small fictional sample — not a success rate.</p>
        </div>
      </section>
    ),
  };
  return <div className="grid grid--2" data-tour="dash-charts">{which.map((w) => charts[w])}</div>;
}

const ROLE_CHARTS: Record<RoleId, string[]> = {
  admin: ['status', 'opu'],
  manager: ['status', 'outcome'],
  specialist: ['status', 'outcome'],
  nurse: ['status', 'type'],
  embryologist: ['opu', 'emb'],
  andrologist: ['emb', 'opu'],
  receptionist: ['reg', 'type'],
  billing: ['type', 'reg'],
  ot: ['opu', 'type'],
  accounts: ['type', 'reg'],
  counsellor: ['reg', 'type'],
};
const ALL_CHARTS = ['status', 'opu', 'type', 'reg', 'emb', 'outcome'];

export function DashboardPage() {
  const { role, user, prefs, can } = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  /** Optimistic state for one-tap actions, so the list reacts instantly and Undo restores it. */
  const [done, setDone] = useState<Record<string, string>>({});
  const mark = (k: string, v?: string) => setDone((d) => { const n = { ...d }; if (v === undefined) delete n[k]; else n[k] = v; return n; });
  const g = useGuide();
  const [days, setDays] = useState(90);
  const [doctorId, setDoctorId] = useState('');
  const [type, setType] = useState<DashboardFilters['type']>('');
  const [allCharts, setAllCharts] = useState(false);
  const filters: DashboardFilters = { days, doctorId, branchId: prefs.branchId, type };
  const data = useLive(() => loadDashboard(filters), [days, doctorId, prefs.branchId, type]);
  const m = useMemo(() => (data ? computeMetrics(data) : null), [data]);
  const coupleName = useMemo(() => {
    if (!data) return (id: string) => id;
    const map = new Map(data.couples.map((c) => [c.id, c]));
    return (id: string) => {
      const c = map.get(id);
      if (!c) return id;
      const f = data.patients.get(c.femaleId);
      const mm = data.patients.get(c.maleId);
      return `${f?.firstName} & ${mm?.firstName} ${f?.lastName}`;
    };
  }, [data]);
  const hour = Number(new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }).format(new Date()));
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const name = user?.name.replace(/^(Mrs\.|Mr\.|Ms\.)\s*/, '').split(' ').slice(0, 2).join(' ');
  const items = data && m ? attention(data, m, coupleName).filter((i) => i.roles.includes(role) && !(i.quick && done[i.quick.id])) : [];
  const timeline = m
    ? [
        ...m.ops.todaysProcedures.map((p) => ({ id: p.id, coupleId: p.coupleId, time: p.time, title: `${p.type}`, who: coupleName(p.coupleId), status: p.status, to: `/procedures?q=${p.cycleId}`, proc: true })),
        ...m.ops.todaysAppointments.filter((a) => !['OPU', 'Embryo Transfer', 'IUI'].includes(a.type)).map((a) => ({ id: a.id, coupleId: a.coupleId, time: a.time, title: a.type, who: coupleName(a.coupleId), status: done[a.id] ?? a.status, to: `/appointments?q=${a.id}`, proc: false })),
      ].sort((a, b) => a.time.localeCompare(b.time))
    : [];
  const parts = (label: string) => { const [f, rest = ''] = label.split(' & '); return { f, m: rest.split(' ')[0] }; };

  const quickVerify = (i: Item) => {
    if (!i.quick) return;
    const id = i.quick.id;
    haptic('success');
    mark(id, 'Verified');
    toast.undoable('Consent verified', `${id} · any linked procedure is unblocked`, () => verifyConsent(id), () => mark(id));
  };
  const quickArrive = (apptId: string, who: string) => {
    haptic('success');
    mark(apptId, 'Arrived');
    toast.undoable(`${who.split(' & ')[0]} checked in`, 'At the desk — mark them waiting when ready', () => setAppointmentStatus(apptId, 'Arrived'), () => mark(apptId));
  };
  const nowHHMM = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date());

  return (
    <>
      <PageHeader
        title={`${greet}, ${name}`}
        description={`${ROLE_BY_ID[role].name} · ${data ? fmtDate(data.today) : ''}. Every number comes from live records — tap one to open its list.`}
        crumbs={[{ label: 'Today' }]}
        learn="dashboard"
      />

      {!g.flow && role !== 'billing' && (
        <button type="button" className="tour-banner" onClick={() => navigate('/academy?section=experience')} data-tour="tour-banner">
          <span className="tour-banner__bars" aria-hidden>{[30, 55, 85, 100, 75, 50].map((h, i) => <i key={i} style={{ height: `${h}%`, background: `var(--sp-${i + 2})` }} />)}</span>
          <span><strong>New to IVF or to Sofscript?</strong> Let the application walk you through a complete IVF journey.</span>
          <span className="tour-banner__cta"><Play aria-hidden /> Start the tour</span>
        </button>
      )}

      <QuickCouples />
      {!data || !m ? (
        <div className="grid grid--2" style={{ marginTop: 16 }}>
          <Skeleton h={260} /><Skeleton h={260} />
        </div>
      ) : (
        <>
          <div className="grid grid--main-side dash-top">
            <section className="card dash-attention" data-tour="dash-attention">
              <div className="card__head">
                <h2>Needs attention <span className="badge">{items.length}</span></h2>
                <Link to="/tasks" className="btn btn--ghost btn--sm">All my tasks <ArrowRight aria-hidden /></Link>
              </div>
              {items.length === 0 ? (
                <div className="empty empty--celebrate">
                  <span className="empty__art" aria-hidden><Check strokeWidth={2.4} /></span>
                  <h3>All clear</h3>
                  <p>Nothing needs your attention right now.</p>
                </div>
              ) : (
                <ul className="attn">
                  {items.slice(0, 8).map((i, k) => (
                    <li key={`${i.title}-${i.detail}-${k}`} className={`attn__item is-${i.sev}`}>
                      <Link to={i.to} className="attn__row">
                        <span className="attn__ico">
                          <AppIcon module={moduleOf(i.to)} size="sm" />
                          <span className="attn__sev" aria-label={i.sev === 'high' ? 'High priority' : i.sev === 'med' ? 'Medium priority' : 'Low priority'} />
                        </span>
                        <span className="attn__main"><strong>{i.title}</strong><span>{i.detail}</span></span>
                        {!(i.quick && can('consent.verify')) && <ArrowRight aria-hidden className="attn__go" />}
                      </Link>
                      {i.quick && can('consent.verify') && (
                        <button type="button" className="attn__quick" onClick={() => quickVerify(i)}>
                          <Check aria-hidden /> Verify
                        </button>
                      )}
                    </li>
                  ))}
                  {items.length > 8 && <li className="subtle" style={{ padding: '8px 16px', fontSize: 12 }}>+ {items.length - 8} more</li>}
                </ul>
              )}
            </section>

            <section className="card dash-today" data-tour="dash-today">
              <div className="card__head">
                <h2>Today</h2>
                <Link to="/appointments?view=today" className="btn btn--ghost btn--sm">Full list <ArrowRight aria-hidden /></Link>
              </div>
              <ol className="today">
                {timeline.slice(0, 9).map((t, k) => {
                  const past = t.time < nowHHMM;
                  const nowMarker = k > 0 && timeline[k - 1].time < nowHHMM && t.time >= nowHHMM;
                  const canArrive = !t.proc && t.status === 'Scheduled' && can('appointment.arrive');
                  const p = parts(t.who);
                  return (
                    <li key={t.id} className={`${past ? 'is-past' : ''} ${nowMarker ? 'is-now' : ''}`}>
                      <Link to={t.to} className="today__row">
                        <span className="today__time mono">{fmtTime(t.time)}</span>
                        <span className={`today__dot ${t.proc ? 'is-proc' : ''}`} aria-hidden />
                        <CoupleAvatar female={p.f} male={p.m} id={t.coupleId} size={30} />
                        <span className="today__main"><strong>{t.title}</strong><span>{t.who}</span></span>
                        {!canArrive && <StatusBadge status={t.status === 'Arrived' ? 'Checked in' : t.status === 'Scheduled' ? 'Booked' : t.status} size="sm" />}
                      </Link>
                      {canArrive && (
                        <button type="button" className="today__quick" onClick={() => quickArrive(t.id, t.who)} aria-label={`Check in ${t.who}`}>
                          <UserCheck aria-hidden /> Check in
                        </button>
                      )}
                    </li>
                  );
                })}
                {timeline.length === 0 && <li className="empty">Nothing scheduled today.</li>}
              </ol>
            </section>
          </div>

          <div className="stats" data-tour="dash-stats">
            {keyStats(m, role).map((s, k) => (
              <button key={k} type="button" className="stat" onClick={(e) => { if (!(e.target as HTMLElement).closest('.term')) navigate(s.to); }}>
                <span className="stat__top"><AppIcon module={moduleOf(s.to)} size="xs" /><span className="stat__label">{s.label}</span></span>
                <span className="stat__value">{s.value}</span>
                <span className="stat__sub">{s.sub}</span>
              </button>
            ))}
          </div>

          <details className="dash-more">
            <summary>
              <ChevronDown aria-hidden /> Filters & more numbers
            </summary>
            <div className="dash-filters" role="group" aria-label="Dashboard filters">
              <div className="segmented" role="group" aria-label="Date range">
                {[[30, '30 days'], [90, '90 days'], [180, '6 months'], [0, 'All time']].map(([v, l]) => (
                  <button key={v} type="button" aria-pressed={days === v} onClick={() => setDays(v as number)}>{l}</button>
                ))}
              </div>
              <select className="select select--sm" style={{ width: 'auto' }} value={doctorId} onChange={(e) => setDoctorId(e.target.value)} aria-label="Doctor">
                <option value="">All doctors</option>
                {SPECIALIST_IDS.map((id) => <option key={id} value={id}>{USERS.find((u) => u.id === id)!.name}</option>)}
              </select>
              <select className="select select--sm" style={{ width: 'auto' }} value={type} onChange={(e) => setType(e.target.value as DashboardFilters['type'])} aria-label="Treatment type">
                <option value="">All treatment types</option>
                {['IVF', 'ICSI', 'IUI', 'FET'].map((t) => <option key={t}>{t}</option>)}
              </select>
              <span className="badge badge--outline">Branch: {prefs.branchId === 'ALL' ? 'All' : BRANCHES.find((b) => b.id === prefs.branchId)?.city}</span>
            </div>
            <dl className="numbers">
              {(
                [
                  ['Registered couples', m.patient.totalCouples, '/patients'],
                  ['New registrations (period)', m.patient.newRegistrations, '/patients?view=new'],
                  ['Couples in treatment', m.patient.activeTreatmentCouples, '/patients?status=In Treatment'],
                  ['Follow-up couples', m.patient.followUp, '/patients?status=Follow-up'],
                  ['Active cycles', m.treatment.active, '/cycles?status=Active'],
                  ['Stimulation ongoing', m.treatment.stimulation, '/cycles?stage=stimulation'],
                  ['Monitoring due', m.treatment.monitoringDue, '/cycles?stage=monitoring'],
                  ['OPU scheduled', m.treatment.opuScheduled, '/procedures?type=OPU&status=Scheduled'],
                  ['Transfers scheduled', m.treatment.etScheduled, '/procedures?type=transfer&status=Scheduled'],
                  ['Cycles completed', m.treatment.completedAll, '/cycles?status=Completed'],
                  ['Cycles cancelled', m.treatment.cancelled, '/cycles?status=Cancelled'],
                  ['Eggs retrieved (period)', m.lab.eggsRetrieved, '/embryology?view=oocytes'],
                  ['Fertilisation pending', m.lab.fertilisationPending, '/embryology?view=oocytes&result=Pending'],
                  ['Embryos in culture', m.lab.underObservation, '/embryology?status=In Culture'],
                  ['Embryos frozen', m.lab.frozen, '/embryology?status=Frozen'],
                  ['Embryos transferred', m.lab.transferred, '/embryology?status=Transferred'],
                ] as [string, number, string][]
              ).map(([k, v, to]) => (
                <div key={k}><dt><Link to={to}>{k}</Link></dt><dd>{v}</dd></div>
              ))}
            </dl>
          </details>

          <div className="section-title">
            <h2>Trends</h2>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setAllCharts((x) => !x)}>{allCharts ? 'Show fewer' : 'Show all charts'}</button>
          </div>
          <Charts d={data} m={m} which={allCharts ? ALL_CHARTS : ROLE_CHARTS[role]} />

          <Link to="/academy" className="academy-foot">
            <GraduationCap aria-hidden /> Unsure what a term means? Tap any underlined word, or open the IVF Academy.
          </Link>
        </>
      )}
    </>
  );
}

/** Pinned and recently opened couples — one tap back into their workspace. */
function QuickCouples() {
  const prefs = loadPrefs();
  const navigate = useNavigate();
  const names = useLive(async () => {
    const ids = Array.from(new Set([...(prefs.pinnedCouples ?? []), ...prefs.recent.filter((r) => r.type === 'couple').map((r) => r.id)])).slice(0, 8);
    const cs = (await db.couples.bulkGet(ids)).filter(Boolean) as Couple[];
    const ps = await db.patients.bulkGet(cs.flatMap((c) => [c.femaleId, c.maleId]));
    return cs.map((c) => ({ c, f: ps.find((p) => p?.id === c.femaleId)?.firstName ?? '', m: ps.find((p) => p?.id === c.maleId)?.firstName ?? '', last: ps.find((p) => p?.id === c.femaleId)?.lastName ?? '', pinned: prefs.pinnedCouples?.includes(c.id) }));
  }, []);
  if (!names?.length) return null;
  return (
    <div className="quick-couples" aria-label="Pinned and recent couples">
      <span className="quick-couples__label">Pinned &amp; recent</span>
      {names.map(({ c, f, m, last, pinned }) => (
        <button key={c.id} type="button" className="chip" onClick={() => navigate(`/patients/${c.id}`)}>
          <CoupleAvatar id={c.id} female={f} male={m} size={20} /> {f} &amp; {m} {last}{pinned ? ' ★' : ''}
        </button>
      ))}
    </div>
  );
}
