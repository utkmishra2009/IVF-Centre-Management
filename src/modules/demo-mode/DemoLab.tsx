/* Demo Centre: overview (normal vs guided client demonstration), the
   scenario Test Lab, and the integration simulator. */
import { emrSummary } from '../../services/integrations/emr';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, Baby, Bell, Building2, CalendarPlus, Egg, Grid3x3, LineChart, Microscope, Snowflake, Syringe, TestTubes, CheckCheck, CircleX, Download, FlaskConical, Footprints, IndianRupee, MonitorPlay, PackagePlus, Pause, Play, Printer, ReceiptText, RotateCcw, Search, Sparkles, Undo2, Users, X } from 'lucide-react';
import { TESTS } from '../../services/testing/library';
import { clearRuns, COMMERCE_MODULES, LAB_MODULES, isRunning, readRuns, runMany, runTest, type TestCase, type TestRun, type TestType } from '../../services/testing/engine';
import { SIM_SYSTEMS, getSimMode, readIntegrationLog, setSimMode, IntegrationError, type SimMode, type SimSystem } from '../../services/integrations/simulation';
import { hmis } from '../../services/integrations/hmis';
import { lisFetchResults, paymentGatewayCharge, risFetchReport, sendMessage, artRegistrySubmit } from '../../services/integrations/systems';
import { Drawer } from '../../components/ui/Overlay';
import { useToast } from '../../store/toast';
import { useSession } from '../../store/session';
import { useGuide } from '../academy/engine/guide';
import { listFlows } from '../academy/engine/flows';
import { downloadText } from '../../utils/csv';
import { db } from '../../data/db';
import { ROLE_BY_ID } from '../../data/reference';
import { fmtDateTime } from '../../utils/format';

/* ---------------- shared ---------------- */
function useRuns() {
  const [runs, setRuns] = useState(readRuns);
  useEffect(() => {
    const h = () => setRuns(readRuns());
    window.addEventListener('ivf:test-run', h);
    return () => window.removeEventListener('ivf:test-run', h);
  }, []);
  return runs;
}
const TYPE_TONE: Record<TestType, string> = { Positive: 'success', Negative: 'danger', Boundary: 'warning', Exception: 'violet', Integration: 'info', 'Role-based': 'teal' };
const TypePill = ({ t }: { t: TestType }) => <span className={`tag tag--${TYPE_TONE[t]} tag--sm`}>{t}</span>;
const Result = ({ r }: { r?: TestRun }) =>
  !r ? <span className="tag tag--sm">Not run</span> : r.pass ? <span className="tag tag--success tag--sm"><CheckCheck aria-hidden />Pass</span> : <span className="tag tag--danger tag--sm"><CircleX aria-hidden />Fail</span>;

/* ---------------- Overview: normal vs guided client demonstration ---------------- */
const MODE_KEY = 'sofscript-presenter-mode';
const DEPTS: { role: Parameters<ReturnType<typeof useSession>['switchRole']>[0]; dept: string; icon: typeof Users }[] = [
  { role: 'receptionist', dept: 'Reception', icon: Users },
  { role: 'specialist', dept: 'Fertility Specialist', icon: Activity },
  { role: 'nurse', dept: 'Nursing', icon: Users },
  { role: 'andrologist', dept: 'Andrology', icon: FlaskConical },
  { role: 'embryologist', dept: 'Embryology & Cryostorage', icon: FlaskConical },
  { role: 'billing', dept: 'Billing', icon: Building2 },
  { role: 'ot', dept: 'Operation Theatre', icon: Syringe },
  { role: 'accounts', dept: 'Accounts', icon: IndianRupee },
  { role: 'counsellor', dept: 'Counselling', icon: Users },
  { role: 'manager', dept: 'Clinic Manager', icon: Building2 },
  { role: 'admin', dept: 'Administration', icon: Building2 },
];
const PRESENTER_NOTES = [
  { title: 'Registration with HMIS', purpose: 'Avoids duplicate medical records — partners already in the hospital system are linked, not re-registered.', show: ['Search “Menon” and link both partners', 'Try “Sharma” to show multiple matches', 'Show the duplicate block (TC-REG-006)'], tests: ['TC-REG-001', 'TC-REG-006', 'TC-REG-009'] },
  { title: 'Couple 360° and the journey', purpose: 'One screen tells the team where a couple stands and what is next.', show: ['Open Ishita & Varun', 'Click a journey stage', 'Show required documents and consents'], tests: ['TC-CLN-003', 'TC-CYC-021'] },
  { title: 'Consents that behave like documents', purpose: 'Consents appear at the right stage, are populated from records, and are never signed automatically.', show: ['Consents tab → Generate', 'Submit → Record signatures → Verify', 'Print the A4 document'], tests: ['TC-CNS-001', 'TC-CNS-004', 'TC-CNS-012'] },
  { title: 'Booking that knows the rules', purpose: 'Six short steps; working hours, breaks, capacity, buffers, holidays and duplicates are checked live — a couple visit is one appointment.', show: ['Appointments → Book appointment', 'Pick a couple, “Couple” and Initial consultation', 'Show the slot grid (full / break / past)', 'Review shows package cover or the fee'], tests: ['APB-001', 'APB-002', 'DSC-001', 'DSC-003'] },
  { title: 'Arrival, queue and walk-ins', purpose: 'The front desk verifies identity, the patient joins the doctor’s queue, and completion never waits for payment.', show: ['Day view → Check in (identity)', 'Doctor-wise waiting list, running-late note', 'Walk-in → joins the doctor’s waiting list'], tests: ['CHQ-001', 'CHQ-002', 'WLK-001', 'CHQ-007'] },
  { title: 'Packages without double charging', purpose: 'Included services are recorded as utilisation; excluded ones need explicit confirmation; the same visit is never billed twice.', show: ['Billing → Assign package (compare)', 'Book a follow-up in the package cycle → “Package covered”', 'Try “Collect fee” → blocked', 'Charge anaesthesia → confirmation'], tests: ['CBL-003', 'CBL-004', 'PKU-003', 'INT-104'] },
  { title: 'Money that adds up', purpose: 'One calculation engine for every total; partial payments, advances, discounts with approval limits and refunds are separate records.', show: ['Invoice → partial payment → balance', 'Discount above your limit → approval', 'Cancel a paid visit → refund → approve → process'], tests: ['PAY-001', 'DSW-003', 'RFD-001', 'INT-107'] },
  { title: 'Treatment cost estimates', purpose: 'A transparent A4 estimate with ranges, versions and controlled conversion — accepting it never bills anyone.', show: ['Billing → Estimate (6 steps, live summary)', 'Download the real PDF', 'Acknowledge → Convert selected items', 'Revise → see changes highlighted'], tests: ['EST-001', 'EST-009', 'EST-011', 'EST-007'] },
  { title: 'One screen per cycle', purpose: 'The cycle cockpit says, in plain words, the single next step and who does it — charts, doses, lab and outcome are one tab away.', show: ['Open Ishita & Varun’s cycle → “Review scan”', 'Medication tab → tap today’s dose square', 'Couple 4 → “Record trigger” → OPU booked'], tests: ['TC-MON-003', 'TC-MON-004', 'TC-MED-001'] },
  { title: 'Eggs and embryos, witnessed', purpose: 'Egg grading and daily embryo grading use the centre’s masters; every critical step names a second person.', show: ['Swati & Gaurav → Grade eggs (tap to change maturity)', 'Workbench → Record Day N for all', 'Plan → Freeze at the suggested position'], tests: ['TC-OOC-001', 'TC-WB-003', 'TC-WIT-001', 'TC-WB-010'] },
  { title: 'Tanks that ask for attention', purpose: 'LN2 gauges, alarms and maintenance surface as tasks; a refill clears the alarm; renewals bill in one step.', show: ['Cryostorage → Tank B alarm → Log refill', 'Tank map → search a couple', 'Renewals → Renew & bill'], tests: ['TC-TNK-001', 'TC-TNK-004', 'TC-REN-001'] },
  { title: 'Safety validations', purpose: 'Hard stops prevent unsafe actions; warnings are recorded; configuration decides which is which.', show: ['Complete an OPU without consent', 'Change a rule to Warning in Configuration'], tests: ['TC-CYC-004', 'TC-CYC-003', 'TC-CRY-013'] },
];

const COMMERCE_TOURS = [
  { id: 'tutorial-book', icon: CalendarPlus },
  { id: 'tutorial-walkin', icon: Footprints },
  { id: 'tutorial-assign-package', icon: PackagePlus },
  { id: 'tutorial-estimate', icon: ReceiptText },
  { id: 'tutorial-refund', icon: Undo2 },
  { id: 'tutorial-payment', icon: IndianRupee },
];

const CLINICAL_LAB_TOURS = [
  { id: 'tutorial-opu-grading', icon: Egg },
  { id: 'tutorial-embryo-day', icon: Microscope },
  { id: 'tutorial-embryo-plan', icon: Snowflake },
  { id: 'tutorial-trigger', icon: LineChart },
  { id: 'tutorial-cycle-review', icon: Activity },
  { id: 'tutorial-iui', icon: TestTubes },
  { id: 'tutorial-ln2', icon: Bell },
  { id: 'tutorial-tank-map', icon: Grid3x3 },
  { id: 'tutorial-renewal', icon: ReceiptText },
  { id: 'tutorial-outcome', icon: Baby },
];

export function DemoOverview({ onTab }: { onTab: (t: string) => void }) {
  const g = useGuide();
  const { switchRole } = useSession();
  const navigate = useNavigate();
  const runs = useRuns();
  const [mode, setModeRaw] = useState<'normal' | 'presenter'>(() => (localStorage.getItem(MODE_KEY) as 'normal' | 'presenter') || 'normal');
  const setMode = (m: 'normal' | 'presenter') => {
    setModeRaw(m);
    localStorage.setItem(MODE_KEY, m);
    if (m === 'normal' && g.flow) g.exit();
  };
  const flows = listFlows();
  const executed = TESTS.filter((t) => runs[t.id]?.length);
  const passed = executed.filter((t) => runs[t.id][0].pass).length;
  return (
    <div className="stack">
      <div className="mode-switch" role="radiogroup" aria-label="Demonstration mode">
        <button type="button" role="radio" aria-checked={mode === 'normal'} className={mode === 'normal' ? 'is-on' : ''} onClick={() => setMode('normal')}>
          <Building2 aria-hidden /><span><strong>Mode A · Normal application</strong><span>Role-based screens, real transactions, no tutorial overlays.</span></span>
        </button>
        <button type="button" role="radio" aria-checked={mode === 'presenter'} className={mode === 'presenter' ? 'is-on' : ''} onClick={() => setMode('presenter')} data-tour="presenter-mode">
          <MonitorPlay aria-hidden /><span><strong>Mode B · Guided client demonstration</strong><span>Pick a workflow; the app guides the presenter stage by stage. Pause, resume, restart any time.</span></span>
        </button>
      </div>

      <div className="demo-grid">
        <section className="card demo-tile demo-tile--hero" data-tour="demo-product-tour">
          <span className="next-step__eyebrow">1 · Guided product tour</span>
          <h2>The product in ten minutes</h2>
          <p>Dashboard, Couple 360°, the EMR hand-off, one screen per cycle, the lab, tanks, billing and permissions — with the HMIS and EMR as systems of record.</p>
          <div className="row-actions" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className="btn btn--primary" onClick={() => void g.start('tutorial-product-tour', 'auto')} data-tour="demo-run-tour"><Play aria-hidden /> Play the tour</button>
            <button type="button" className="btn" onClick={() => void g.start('tutorial-product-tour', 'interactive')}>Step through</button>
            <button type="button" className="btn btn--ghost" onClick={() => void g.start('tutorial-emr', 'interactive')} data-tour="demo-tutorial-emr">EMR hand-off</button>
          </div>
        </section>
        <section className="card demo-tile">
          <span className="next-step__eyebrow">2 · Complete IVF journey</span>
          <h2>{flows.journey.title}</h2>
          <p>{flows.journey.summary}</p>
          <div className="row-actions" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className="btn btn--primary" onClick={() => void g.start('journey', 'auto')} data-tour="demo-run-journey"><Play aria-hidden /> Self-running</button>
            <button type="button" className="btn" onClick={() => void g.start('journey', 'interactive')}>Presenter clicks through</button>
          </div>
          {g.flow && <p className="subtle" style={{ marginTop: 8 }}><Pause size={13} /> A guide is running: use the coach card to pause, resume or restart.</p>}
        </section>
      </div>

      <section className="card" data-tour="demo-departments">
        <div className="card__head"><div><h2>3 · Department demonstrations</h2><p className="subtle" style={{ fontSize: 12 }}>Each walkthrough switches to the right role and restores its couple first, so it can be repeated.</p></div></div>
        <div className="card__body stack">
          <h3 className="mini-title">A day in each role</h3>
          <div className="dept-grid">
            {DEPTS.map((d) => {
              const tour = flows.roles.find((r) => r.asRole === d.role);
              return (
                <button key={d.dept} type="button" className="dept" onClick={() => { switchRole(d.role); if (tour) void g.start(tour.id, mode === 'presenter' ? 'auto' : 'interactive'); else navigate('/dashboard'); }}>
                  <d.icon aria-hidden />
                  <strong>{d.dept}</strong>
                  <span>{tour?.summary ?? `Open the ${ROLE_BY_ID[d.role].name} workspace`}</span>
                </button>
              );
            })}
          </div>
          <h3 className="mini-title" data-tour="demo-commerce">Front office, packages &amp; billing</h3>
          <div className="dept-grid">
            {COMMERCE_TOURS.map((d) => {
              const f = flows.tutorials.find((t) => t.id === d.id);
              return f ? (
                <button key={d.id} type="button" className="dept" onClick={() => void g.start(d.id, mode === 'presenter' ? 'auto' : 'interactive')} data-tour={`demo-${d.id}`}>
                  <d.icon aria-hidden />
                  <strong>{f.title}</strong>
                  <span>{f.summary}</span>
                </button>
              ) : null;
            })}
          </div>
          <h3 className="mini-title" data-tour="demo-clinical-lab">Clinical &amp; laboratory</h3>
          <div className="dept-grid">
            {CLINICAL_LAB_TOURS.map((d) => {
              const f = flows.tutorials.find((t) => t.id === d.id);
              return f ? (
                <button key={d.id} type="button" className="dept" onClick={() => void g.start(d.id, mode === 'presenter' ? 'auto' : 'interactive')} data-tour={`demo-${d.id}`}>
                  <d.icon aria-hidden />
                  <strong>{f.title}</strong>
                  <span>{f.summary}</span>
                </button>
              ) : null;
            })}
          </div>
        </div>
      </section>

      <section className="card" data-tour="demo-testing">
        <div className="card__head"><div><h2>4 · Scenario testing</h2><p className="subtle" style={{ fontSize: 12 }}>{executed.length} of {TESTS.length} scenarios run · {passed} passing. Each scenario executes the real application logic in a sandbox, compares the actual state with the expected result and restores the data.</p></div>
          <button type="button" className="btn btn--primary btn--sm" onClick={() => onTab('tests')}><FlaskConical aria-hidden /> Open Test Lab</button></div>
        <div className="lib-grid">
          {(['Positive', 'Negative', 'Boundary', 'Exception', 'Integration', 'Role-based'] as TestType[]).map((t) => {
            const list = TESTS.filter((x) => x.type === t);
            const ok = list.filter((x) => runs[x.id]?.[0]?.pass).length;
            return (
              <button key={t} type="button" className="lib" onClick={() => onTab(`tests&type=${t}`)}>
                <TypePill t={t} />
                <strong>{list.length}</strong>
                <span>{ok} passing</span>
              </button>
            );
          })}
          <button type="button" className="lib" onClick={() => onTab('scenarios')}><span className="tag tag--navy tag--sm">Clinical</span><strong>30</strong><span>guided scenarios</span></button>
        </div>
      </section>

      {mode === 'presenter' && (
        <section className="card presenter" data-tour="presenter-notes">
          <div className="card__head"><div><h2><Sparkles size={16} /> Presenter notes</h2><p className="subtle" style={{ fontSize: 12 }}>Business purpose, what to highlight, and the validation to demonstrate — with the test that proves it.</p></div></div>
          <div className="presenter__grid">
            {PRESENTER_NOTES.map((n) => (
              <div key={n.title} className="presenter__note">
                <strong>{n.title}</strong>
                <p>{n.purpose}</p>
                <ol>{n.show.map((s) => <li key={s}>{s}</li>)}</ol>
                <div className="rows-inline">{n.tests.map((t) => <button key={t} type="button" className="chip" onClick={() => onTab(`tests&case=${t}`)}>{t} <Result r={runs[t]?.[0]} /></button>)}</div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/* ---------------- Test Lab ---------------- */
export function TestLab({ initialType, initialCase, initialSuite }: { initialType?: string; initialCase?: string; initialSuite?: string }) {
  const toast = useToast();
  const runs = useRuns();
  const [mod, setMod] = useState('');
  const [suite, setSuite] = useState<'all' | 'clinical' | 'lab' | 'commerce'>(initialSuite === 'commerce' || initialSuite === 'clinical' || initialSuite === 'lab' ? initialSuite : 'all');
  const [type, setType] = useState(initialType ?? '');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(initialCase ?? null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const inSuite = (t: TestCase) => suite === 'all' || (suite === 'commerce' ? COMMERCE_MODULES.includes(t.module) : suite === 'lab' ? LAB_MODULES.includes(t.module) : !COMMERCE_MODULES.includes(t.module) && !LAB_MODULES.includes(t.module));
  const modules = Array.from(new Set(TESTS.filter(inSuite).map((t) => t.module)));
  const view = TESTS.filter((t) => inSuite(t) && (!mod || t.module === mod) && (!type || t.type === type) && (!q || `${t.id} ${t.title} ${t.department}`.toLowerCase().includes(q.toLowerCase())));
  const last = (id: string) => runs[id]?.[0];
  const executed = TESTS.filter((t) => last(t.id));
  const passed = executed.filter((t) => last(t.id)!.pass);
  const rate = (f: (t: TestCase) => boolean) => {
    const ex = executed.filter(f);
    return ex.length ? `${Math.round((ex.filter((t) => last(t.id)!.pass).length / ex.length) * 100)}%` : '—';
  };
  const runList = async (list: TestCase[]) => {
    if (isRunning()) return;
    setProgress({ done: 0, total: list.length });
    const res = await runMany(list, (done) => setProgress({ done, total: list.length }));
    setProgress(null);
    const f = res.filter((r) => !r.pass).length;
    if (f) toast.warning(`${res.length - f} passed · ${f} failed`, 'Open a failed case to see expected vs actual.');
    else toast.success(`All ${res.length} scenarios passed`, 'Demo data restored after every run.');
  };
  const exportCsv = () => {
    const rows = [['ID', 'Title', 'Module', 'Type', 'Role', 'Preconditions', 'Test data', 'Steps', 'Expected', 'Actual', 'Result', 'Recovery action', 'Executed at'], ...TESTS.map((t) => { const r = last(t.id); return [t.id, t.title, t.module, t.type, t.role, t.preconditions.join('; '), t.testData, t.steps.join(' → '), t.expected, r?.actual ?? '', r ? (r.pass ? 'PASS' : 'FAIL') : 'NOT RUN', t.recovery ?? '', r?.at ?? '']; })];
    downloadText(`sofscript-test-summary-${new Date().toISOString().slice(0, 10)}.csv`, rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n'));
  };
  const tc = open ? TESTS.find((t) => t.id === open) : undefined;

  return (
    <div className="stack test-lab">
      <div className="cov" data-tour="coverage">
        {[
          ['Total scenarios', TESTS.length, ''],
          ['Executed', executed.length, ''],
          ['Passed', passed.length, 'ok'],
          ['Failed', executed.length - passed.length, executed.length - passed.length ? 'bad' : ''],
          ['Not executed', TESTS.length - executed.length, ''],
          ['Positive pass rate', rate((t) => t.type === 'Positive'), ''],
          ['Negative pass rate', rate((t) => t.type === 'Negative' || t.type === 'Boundary'), ''],
        ].map(([l, v, tone]) => <div key={l as string} className={`cov__item ${tone ? `is-${tone}` : ''}`}><strong>{v}</strong><span>{l}</span></div>)}
      </div>
      <section className="card">
        <div className="card__head"><h2>Module coverage</h2>
          <div className="segmented" role="group" aria-label="Suite" data-tour="test-suite">
            {([['all', 'All'], ['clinical', 'Core clinical'], ['lab', 'Clinical & lab release'], ['commerce', 'Front office & billing']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={suite === k} onClick={() => { setSuite(k); setMod(''); }}>{l}</button>)}
          </div>
        </div>
        <div className="modcov">
          {modules.map((m) => {
            const all = TESTS.filter((t) => t.module === m);
            const ok = all.filter((t) => last(t.id)?.pass).length;
            const bad = all.filter((t) => last(t.id) && !last(t.id)!.pass).length;
            return (
              <button key={m} type="button" className={`modcov__row ${mod === m ? 'is-on' : ''}`} onClick={() => setMod(mod === m ? '' : m)}>
                <span>{m}</span>
                <span className="modcov__bar" role="img" aria-label={`${ok} passed, ${bad} failed, ${all.length - ok - bad} not run of ${all.length}`}>
                  <i className="ok" style={{ width: `${(ok / all.length) * 100}%` }} /><i className="bad" style={{ width: `${(bad / all.length) * 100}%` }} />
                </span>
                <span className="mono">{ok}/{all.length}</span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="task-bar">
        <label className="search-input"><Search aria-hidden /><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search scenario ID or title" aria-label="Search scenarios" /></label>
        <select className="select select--sm" style={{ width: 'auto' }} value={type} onChange={(e) => setType(e.target.value)} aria-label="Scenario type"><option value="">All types</option>{['Positive', 'Negative', 'Boundary', 'Exception', 'Integration', 'Role-based'].map((t) => <option key={t}>{t}</option>)}</select>
        <select className="select select--sm" style={{ width: 'auto' }} value={mod} onChange={(e) => setMod(e.target.value)} aria-label="Module"><option value="">All modules</option>{modules.map((m) => <option key={m}>{m}</option>)}</select>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn btn--primary btn--sm" disabled={!!progress} onClick={() => void runList(view)} data-tour="btn-run-all"><Play aria-hidden /> Run {view.length === TESTS.length ? 'all' : `${view.length} in view`}</button>
        <button type="button" className="btn btn--sm" onClick={() => clearRuns(view.map((t) => t.id))}><RotateCcw aria-hidden /> Reset results</button>
        <button type="button" className="btn btn--sm btn--ghost" onClick={exportCsv}><Download aria-hidden /> CSV</button>
        <button type="button" className="btn btn--sm btn--ghost" onClick={() => window.print()}><Printer aria-hidden /> Print</button>
      </div>
      {progress && <div className="run-progress" role="status"><span style={{ width: `${(progress.done / progress.total) * 100}%` }} /><em>Running {progress.done}/{progress.total} — each scenario runs in a sandbox and restores the data…</em></div>}

      <ul className="test-list">
        {view.map((t) => (
          <li key={t.id}>
            <button type="button" className="test-row" onClick={() => setOpen(t.id)}>
              <span className="mono test-row__id">{t.id}</span>
              <span className="test-row__t"><strong>{t.title}</strong><span>{t.module} · {t.department} · as {ROLE_BY_ID[t.role].name}</span></span>
              <TypePill t={t.type} />
              <Result r={last(t.id)} />
            </button>
            <button type="button" className="btn btn--sm" disabled={!!progress} onClick={async () => { const r = await runTest(t); r.pass ? toast.success(`${t.id} passed`) : toast.error(`${t.id} failed`, r.actual); }} aria-label={`Run ${t.id}`}><Play aria-hidden /></button>
          </li>
        ))}
      </ul>

      {tc && (
        <Drawer wide recordLabel={false} title={<><span className="mono">{tc.id}</span> · {tc.title}</>} subtitle={<>{tc.module} · {tc.department} · <TypePill t={tc.type} /></>} onClose={() => setOpen(null)}
          footer={<><button type="button" className="btn" onClick={() => clearRuns([tc.id])}><RotateCcw aria-hidden /> Reset scenario</button><span style={{ flex: 1 }} /><button type="button" className="btn btn--primary" disabled={!!progress} onClick={() => void runTest(tc)} data-tour="btn-run-case"><Play aria-hidden /> Run scenario</button></>}>
          <div className="stack">
            <div className="tc-grid">
              <div><h3 className="mini-title">Role</h3><p>{ROLE_BY_ID[tc.role].name}</p></div>
              <div><h3 className="mini-title">Test data</h3><p>{tc.testData}</p></div>
            </div>
            <div><h3 className="mini-title">Preconditions</h3><ul className="doclist">{tc.preconditions.map((p) => <li key={p}>{p}</li>)}</ul></div>
            <div><h3 className="mini-title">Steps</h3><ol className="tc-steps">{tc.steps.map((s) => <li key={s}>{s}</li>)}</ol></div>
            {tc.recovery && tc.recovery !== '—' && <div><h3 className="mini-title">Recovery action</h3><p>{tc.recovery}</p></div>}
            <div className="tc-compare">
              <div><h3 className="mini-title">Expected result</h3><p>{tc.expected}</p></div>
              <div className={last(tc.id) ? (last(tc.id)!.pass ? 'is-pass' : 'is-fail') : ''}>
                <h3 className="mini-title">Actual result <Result r={last(tc.id)} /></h3>
                <p>{last(tc.id)?.actual ?? 'Not executed yet — press “Run scenario”.'}</p>
                {last(tc.id) && <p className="subtle">{last(tc.id)!.explain}</p>}
              </div>
            </div>
            <div><h3 className="mini-title">Execution history</h3>{runs[tc.id]?.length ? <ul className="hist">{runs[tc.id].map((r) => <li key={r.at}><Result r={r} /> {fmtDateTime(r.at)} · {r.ms} ms</li>)}</ul> : <p className="subtle">No runs yet.</p>}</div>
            <p className="subtle" style={{ fontSize: 12 }}>The scenario runs the real application logic in a sandbox: the database is snapshotted, the steps execute as {ROLE_BY_ID[tc.role].name}, the actual state is compared with the expected result, and the data is restored. Unrelated demo data is never affected.</p>
          </div>
        </Drawer>
      )}
    </div>
  );
}

/* ---------------- Integration simulator ---------------- */
const TRIES: Record<SimSystem, { label: string; run: () => Promise<string> }> = {
  hmis: { label: 'Search HMIS for “Menon”', run: async () => `${(await hmis.search('Menon')).length} match(es) returned` },
  emr: { label: 'Fetch EMR clinical summary (first couple)', run: async () => { const c = (await db.couples.toArray())[0]; const r = await emrSummary(c.id); return `${r.partners.length} partner(s) · ${r.prescriptions.length} prescription(s) · ${r.documents.length} document(s)`; } },
  lis: { label: 'Fetch LIS results (first couple)', run: async () => { const c = (await db.couples.toArray())[0]; return `${(await lisFetchResults(c.femaleId)).length} result(s)`; } },
  ris: { label: 'Fetch HSG report', run: async () => { const c = (await db.couples.toArray())[0]; const r = await risFetchReport(c.femaleId, 'HSG'); return `${r.accession}: ${r.impression}`; } },
  payment: { label: 'Charge ₹5,000 (card 4242)', run: async () => `Approved ${(await paymentGatewayCharge({ invoiceId: 'DEMO', amount: 5000, method: 'Card', cardLast4: '4242' })).txnId}` },
  messaging: { label: 'Send SMS reminder', run: async () => `Sent ${(await sendMessage({ channel: 'SMS', to: '+91 98200 00000', template: 'Appointment reminder' })).messageId}` },
  artRegistry: { label: 'Submit a completed cycle', run: async () => { const c = (await db.cycles.toArray()).find((x) => x.status === 'Completed' && x.outcome?.betaHcgResult); if (!c) return 'No completed cycle'; return `Acknowledged ${(await artRegistrySubmit(c.id)).ack}`; } },
};

export function IntegrationsPanel() {
  const [, force] = useState(0);
  const [out, setOut] = useState<Record<string, { ok: boolean; text: string } | undefined>>({});
  const log = useMemo(() => readIntegrationLog(), [out]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="stack">
      <div className="callout callout--warning"><span><strong>Every external system here is SIMULATED.</strong> No data leaves the browser. Use the switches to demonstrate success, timeout and failure responses; the adapters are designed to be replaced by real HMIS / LIS / RIS / gateway APIs without UI changes.</span></div>
      <div className="int-grid">
        {SIM_SYSTEMS.map((s) => {
          const mode = getSimMode(s.key);
          const r = out[s.key];
          return (
            <section key={s.key} className="card int-card" data-tour={`int-${s.key}`}>
              <div className="int-card__head"><strong>{s.name}</strong><span className="sim-tag">SIMULATED</span></div>
              <p className="subtle">{s.purpose}</p>
              <div className="psrc__mode" role="radiogroup" aria-label={`${s.name} behaviour`}>
                {(['normal', 'timeout', 'failure'] as SimMode[]).map((m) => <button key={m} type="button" role="radio" aria-checked={mode === m} aria-pressed={mode === m} onClick={() => (setSimMode(s.key, m), force((x) => x + 1))}>{m === 'normal' ? 'Normal' : m === 'timeout' ? 'Timeout' : 'Failure'}</button>)}
              </div>
              <button type="button" className="btn btn--sm" onClick={async () => { setOut((o) => ({ ...o, [s.key]: { ok: true, text: 'Calling…' } })); try { setOut((o) => ({ ...o, [s.key]: { ok: true, text: '' } })); const t = await TRIES[s.key].run(); setOut((o) => ({ ...o, [s.key]: { ok: true, text: t } })); } catch (e) { setOut((o) => ({ ...o, [s.key]: { ok: false, text: `${(e as Error).message}${e instanceof IntegrationError ? ` — ${e.recovery}` : ''}` } })); } }}>{TRIES[s.key].label}</button>
              {r && r.text && <p className={`int-out ${r.ok ? 'is-ok' : 'is-bad'}`}>{r.ok ? '✓ ' : '✕ '}{r.text}</p>}
            </section>
          );
        })}
      </div>
      <section className="card">
        <div className="card__head"><h2>Integration log</h2><span className="subtle" style={{ fontSize: 12 }}>Last 60 calls · stored in this browser</span></div>
        {log.length ? <table className="table mini-table"><thead><tr><th>Time</th><th>System</th><th>Call</th><th>Result</th></tr></thead><tbody>{log.slice(0, 20).map((l, i) => <tr key={i}><td>{fmtDateTime(l.at)}</td><td>{SIM_SYSTEMS.find((s) => s.key === l.system)?.name}</td><td>{l.what}</td><td><span className={`tag tag--sm tag--${l.result === 'Success' ? 'success' : l.result === 'Rejected' ? 'warning' : 'danger'}`}>{l.result}</span></td></tr>)}</tbody></table> : <p className="subtle" style={{ padding: 16 }}>No calls yet.</p>}
      </section>
    </div>
  );
}
export { X };
