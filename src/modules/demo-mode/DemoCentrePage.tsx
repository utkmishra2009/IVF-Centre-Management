import { calcInvoice } from '../../services/billing/calc';
import { DemoOverview, IntegrationsPanel, TestLab } from './DemoLab';
import { TESTS } from '../../services/testing/library';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronDown, CircleCheck, CircleX, History, MousePointerClick, Play, RefreshCw, RotateCcw, ShieldCheck, SquareArrowOutUpRight } from 'lucide-react';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { ModulePage, SummaryStrip } from '../../components/data/Register';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { ConfirmDialog, Drawer } from '../../components/ui/Overlay';
import { IdChip } from '../../components/ui/IdChip';
import { SCENARIOS, coupleIdFor, resolveTokens, type Scenario } from '../../data/scenarios';
import { loadDemoContext, useGuide } from '../academy/engine/guide';
import { resetCouple, resetDemoData, restoreTable, savePrefs } from '../../services/repository';
import { runValidation, type CheckResult } from '../../services/validation';
import { useToast } from '../../store/toast';
import { useSession } from '../../store/session';
import { fmtDate, fmtINR } from '../../utils/format';
import { stageLabel } from '../../config/workflow';
import type { DemoContext } from '../../data/scenarios';

function useCtx() {
  const [ctx, setCtx] = useState<DemoContext | null>(null);
  const seed = useLive(() => db.meta.get('seedDate'), []);
  useEffect(() => {
    void loadDemoContext().then(setCtx);
  }, [seed?.value]);
  return ctx;
}

/* ---------- Complete history of one couple ---------- */
function HistoryDrawer({ coupleId, onClose }: { coupleId: string; onClose: () => void }) {
  const L = useLookups();
  const data = useLive(async () => {
    const by = <T,>(t: string) => db.table<T>(t).where('coupleId').equals(coupleId).toArray();
    const [appts, assess, inv, cycles, mon, procs, samples, oocytes, embryos, cryo, consents, invoices, pays] = await Promise.all([
      by<import('../../types/entities').Appointment>('appointments'),
      by<import('../../types/entities').ClinicalAssessment>('assessments'),
      by<import('../../types/entities').Investigation>('investigations'),
      by<import('../../types/entities').TreatmentCycle>('cycles'),
      by<import('../../types/entities').MonitoringVisit>('monitoring'),
      by<import('../../types/entities').Procedure>('procedures'),
      by<import('../../types/entities').SemenSample>('semenSamples'),
      by<import('../../types/entities').Oocyte>('oocytes'),
      by<import('../../types/entities').Embryo>('embryos'),
      by<import('../../types/entities').CryoItem>('cryoItems'),
      by<import('../../types/entities').Consent>('consents'),
      by<import('../../types/entities').Invoice>('invoices'),
      by<import('../../types/entities').Payment>('payments'),
    ]);
    const ev: { date: string; kind: string; text: string; id?: string }[] = [];
    const c = L.couples.get(coupleId);
    if (c) ev.push({ date: c.registeredOn, kind: 'Registration', text: `Couple registered (${c.femaleId}, ${c.maleId})`, id: c.id });
    appts.forEach((a) => ev.push({ date: a.date, kind: 'Appointment', text: `${a.type} · ${a.status}`, id: a.id }));
    assess.forEach((a) => ev.push({ date: a.date, kind: 'Assessment', text: `${a.kind === 'female' ? 'Female' : 'Male'} assessment · ${a.state}`, id: a.id }));
    if (inv.length) ev.push({ date: inv[0].date, kind: 'Investigations', text: `${inv.length} results (${Array.from(new Set(inv.map((i) => i.test))).join(', ')})` });
    cycles.forEach((y) => ev.push({ date: y.startDate, kind: 'Cycle', text: `${y.type} cycle · ${y.status} · now at “${stageLabel(y.type, y.currentStage)}”${y.scenario ? ` · ${y.scenario}` : ''}`, id: y.id }));
    mon.forEach((m) => ev.push({ date: m.date, kind: 'Monitoring', text: `Scan CD ${m.cycleDay} · ${m.reviewStatus}`, id: m.id }));
    procs.forEach((p) => ev.push({ date: p.date, kind: 'Procedure', text: `${p.type} · ${p.status}${p.oocytesRetrieved !== undefined ? ` · ${p.oocytesRetrieved} oocytes` : ''}${p.embryoIds?.length ? ` · ${p.embryoIds.join(', ')}` : ''}`, id: p.id }));
    samples.forEach((s) => ev.push({ date: s.collectedAt.slice(0, 10), kind: 'Andrology', text: `${s.purpose} · ${s.status}`, id: s.id }));
    const byCycle = new Map<string, number>();
    oocytes.forEach((o) => byCycle.set(o.cycleId, (byCycle.get(o.cycleId) ?? 0) + 1));
    byCycle.forEach((n, cid) => ev.push({ date: oocytes.find((o) => o.cycleId === cid)!.retrievalDate, kind: 'Oocytes', text: `${n} oocytes recorded for ${cid}` }));
    embryos.forEach((e) => ev.push({ date: e.createdOn, kind: 'Embryo', text: `${e.id} · ${e.status}${e.dispositions.length ? ` · ${e.dispositions.map((d) => d.type).join(' → ')}` : ''}`, id: e.id }));
    cryo.forEach((i) => ev.push({ date: i.frozenOn, kind: 'Cryostorage', text: `${i.materialType} · ${i.location.tankId}/C${i.location.canister}/G${i.location.goblet}/P${i.location.position} · ${i.status}`, id: i.id }));
    consents.forEach((k) => ev.push({ date: k.signedOn ?? c?.registeredOn ?? '', kind: 'Consent', text: `${k.consentTypeId} · ${k.status}`, id: k.id }));
    invoices.forEach((i) => ev.push({ date: i.date, kind: 'Invoice', text: `${fmtINR(calcInvoice(i).grand)} · ${i.status}`, id: i.id }));
    pays.forEach((p) => ev.push({ date: p.date, kind: p.refund ? 'Refund' : 'Payment', text: `${fmtINR(p.amount)} · ${p.mode}`, id: p.id }));
    return ev.sort((a, b) => b.date.localeCompare(a.date));
  }, [coupleId, L.ready]);
  return (
    <Drawer wide title={`Complete history · ${L.coupleName(coupleId)}`} subtitle={<span className="mono">{coupleId}</span>} onClose={onClose}>
      <ol className="history">
        {(data ?? []).map((e, i) => (
          <li key={i}>
            <span className="history__date mono">{fmtDate(e.date)}</span>
            <span className="history__kind">{e.kind}</span>
            <span className="history__text">{e.text}</span>
            {e.id && <span className="mono subtle history__id">{e.id}</span>}
          </li>
        ))}
      </ol>
    </Drawer>
  );
}

/* ---------- One scenario row ---------- */
function ScenarioRow({ s, ctx, onHistory }: { s: Scenario; ctx: DemoContext; onHistory: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<null | 'reset' | 'load'>(null);
  const L = useLookups();
  const g = useGuide();
  const toast = useToast();
  const navigate = useNavigate();
  const coupleId = coupleIdFor(ctx, s.couple);
  const cycleId = s.cycleKey ? ctx.cycleKeys[s.cycleKey] : undefined;
  const cycle = cycleId ? L.cycles.get(cycleId) : undefined;
  const stages = cycle ? cycle.stages.map((x) => ({ label: x.label, done: x.status === 'Completed' })) : (s.stages ?? []);
  const done = stages.filter((x) => x.done);
  const pending = stages.filter((x) => !x.done);
  const status = cycle?.status ?? L.couples.get(coupleId)?.status ?? '—';
  const openRoute = resolveTokens(s.open, ctx);
  return (
    <li className={`scn ${open ? 'is-open' : ''}`}>
      <button type="button" className="scn__head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="scn__id mono">{s.id}</span>
        <span className="scn__title">
          <strong>{s.title}</strong>
          <span>{s.summary}</span>
        </span>
        <span className="scn__meta">
          <span className="mono">{coupleId}</span>
          <StatusBadge status={status} />
        </span>
        <ChevronDown className="scn__chev" aria-hidden />
      </button>
      {open && (
        <div className="scn__body">
          <dl className="scn__facts">
            <div><dt>Couple</dt><dd>{L.coupleName(coupleId)} <IdChip id={coupleId} to={`/patients?couple=${coupleId}`} /></dd></div>
            <div><dt>Treatment</dt><dd>{s.treatment}</dd></div>
            <div><dt>Cycle</dt><dd>{cycleId ? <IdChip id={cycleId} to={`/cycles?cycle=${cycleId}`} /> : '—'}</dd></div>
            <div><dt>Department</dt><dd>{s.department}</dd></div>
          </dl>
          {stages.length > 0 && (
            <div className="scn__stages">
              <div><h4>Completed stages ({done.length})</h4><p>{done.map((x) => x.label).join(' · ') || '—'}</p></div>
              <div><h4>Pending stages ({pending.length})</h4><p>{pending.map((x) => x.label).join(' · ') || '—'}</p></div>
            </div>
          )}
          {s.explain && (
            <dl className="scn__explain">
              {(
                [
                  ['What is this scenario?', s.explain.what],
                  ['Why does this workflow exist?', s.explain.why],
                  ['What happens clinically?', s.explain.clinical],
                  ['Department', s.explain.department],
                  ['Responsible role', s.explain.role],
                  ['What is entered?', s.explain.entered],
                  ['After saving', s.explain.afterSave],
                  ['Expected outcome', s.explain.outcome],
                  ['If the activity fails', s.explain.ifFails],
                  ['What comes next', s.explain.next],
                ] as [string, string][]
              ).map(([k, v]) => (
                <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
              ))}
            </dl>
          )}
          <div className="scn__actions">
            <button type="button" className="btn btn--primary" onClick={() => navigate(openRoute)}><SquareArrowOutUpRight aria-hidden /> Open scenario</button>
            <button type="button" className="btn" onClick={() => g.start(`scenario-${s.id}`, 'interactive')}><MousePointerClick aria-hidden /> Start guided demo</button>
            <button type="button" className="btn btn--ghost" onClick={() => g.start(`scenario-${s.id}`, 'auto')}><Play aria-hidden /> Self-running</button>
            <button type="button" className="btn btn--ghost" onClick={() => onHistory(coupleId)}><History aria-hidden /> View complete history</button>
            <span style={{ flex: 1 }} />
            <button type="button" className="btn btn--ghost" onClick={() => setConfirm('load')}><RefreshCw aria-hidden /> Load scenario</button>
            <button type="button" className="btn btn--danger" onClick={() => setConfirm('reset')}><RotateCcw aria-hidden /> Reset scenario</button>
          </div>
        </div>
      )}
      {confirm && (
        <ConfirmDialog
          title={confirm === 'reset' ? `Reset scenario ${s.id}?` : `Load scenario ${s.id}?`}
          danger={confirm === 'reset'}
          confirmLabel={confirm === 'reset' ? 'Reset scenario' : 'Load & open'}
          message={<>Every record of <strong>{coupleId}</strong> ({L.coupleName(coupleId)}) returns to its seeded state. Other couples and your other work are not affected.{confirm === 'load' ? ' Then the scenario opens.' : ''}</>}
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            try {
              await resetCouple(coupleId);
              toast.success(`${s.id} restored`, `${coupleId} is back to its seeded state.`);
              if (confirm === 'load') navigate(openRoute);
            } catch (e) {
              toast.error('Not restored', e instanceof Error ? e.message : String(e));
            }
            setConfirm(null);
          }}
        />
      )}
    </li>
  );
}

function Health() {
  const [results, setResults] = useState<CheckResult[] | null>(null);
  const [at, setAt] = useState<string>('');
  const counts = useLive(async () => {
    const t = ['couples', 'patients', 'cycles', 'appointments', 'assessments', 'investigations', 'monitoring', 'medications', 'procedures', 'semenSamples', 'oocytes', 'embryos', 'cryoItems', 'consents', 'invoices'] as const;
    return Promise.all(t.map(async (k) => [k, await db.table(k).count()] as const));
  }, []);
  const run = async () => {
    setResults(await runValidation());
    setAt(new Date().toLocaleTimeString('en-IN'));
  };
  useEffect(() => {
    void run();
  }, []);
  const errors = results?.reduce((a, r) => a + r.issues.length, 0) ?? 0;
  return (
    <div className="stack" data-tour="health">
      <div className={`health-banner ${results ? (errors ? 'is-bad' : 'is-good') : ''}`}>
        {results ? errors ? <CircleX aria-hidden /> : <ShieldCheck aria-hidden /> : <RefreshCw aria-hidden />}
        <div>
          <strong>{!results ? 'Checking…' : errors ? `${errors} issue${errors === 1 ? '' : 's'} found` : 'All records are consistent'}</strong>
          <span>{results ? `${results.length} checks · ${results.reduce((a, r) => a + r.checked, 0)} records checked · ${at}` : ''} · The checker only reports; it never changes or invents clinical records.</span>
        </div>
        <button type="button" className="btn" onClick={run}><RefreshCw aria-hidden /> Run again</button>
      </div>
      <ul className="checks">
        {(results ?? []).map((r) => (
          <li key={r.id} className={`check-row is-${r.status}`}>
            {r.status === 'pass' ? <CircleCheck aria-label="Pass" /> : <CircleX aria-label="Issues" />}
            <span className="mono subtle">{r.id}</span>
            <span className="check-row__title">{r.title}</span>
            <span className="subtle">{r.checked} checked</span>
            {r.issues.length > 0 && (
              <ul className="issues">
                {r.issues.map((i, k) => (
                  <li key={k}><span className="mono">{i.record}</span> — {i.description}. <em>Suggested: {i.suggestion}</em></li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {counts && (
        <SummaryStrip items={counts.map(([k, n]) => ({ label: k.replace(/([A-Z])/g, ' $1').toLowerCase(), value: n }))} />
      )}
    </div>
  );
}

function Restore() {
  const toast = useToast();
  const { setPrefs } = useSession();
  const [confirm, setConfirm] = useState<null | { title: string; message: string; run: () => Promise<void> }>(null);
  const items: { title: string; text: string; danger?: boolean; run: () => Promise<void> }[] = [
    { title: 'Reset complete demo environment', text: 'Replaces every record with the default seed (dated relative to today). User-created records are removed.', danger: true, run: async () => void (await resetDemoData(false)) },
    { title: 'Load a fresh sample dataset', text: 'Same scenarios and relationships, new randomised values.', danger: true, run: async () => void (await resetDemoData(true)) },
    { title: 'Restore default users', text: 'Re-creates the 21 fictional staff accounts.', run: () => restoreTable('users') },
    { title: 'Restore default masters', text: 'Protocols, grading systems, medications, rooms and all other masters.', run: () => restoreTable('masters') },
    { title: 'Restore packages & consent templates', text: 'Billing packages and the DEMO consent templates.', run: async () => { await restoreTable('packages'); await restoreTable('consentTypes'); } },
    { title: 'Restore initial dashboard state', text: 'Clears dashboard branch, sidebar and recent-record preferences in this browser.', run: async () => { savePrefs({ branchId: 'ALL', sidebarCollapsed: false, recent: [] }); setPrefs({ branchId: 'ALL', sidebarCollapsed: false, recent: [] }); } },
  ];
  return (
    <>
      <ul className="restore-list">
        {items.map((i) => (
          <li key={i.title}>
            <div><strong>{i.title}</strong><span>{i.text}</span></div>
            <button type="button" className={`btn ${i.danger ? 'btn--danger' : ''}`} onClick={() => setConfirm({ title: `${i.title}?`, message: `${i.text} This cannot be undone.`, run: i.run })}>
              {i.danger ? <RotateCcw aria-hidden /> : <RefreshCw aria-hidden />} {i.danger ? 'Reset' : 'Restore'}
            </button>
          </li>
        ))}
      </ul>
      {confirm && (
        <ConfirmDialog title={confirm.title} danger message={confirm.message} confirmLabel="Confirm" onClose={() => setConfirm(null)} onConfirm={async () => { await confirm.run(); toast.success('Done', confirm.title.replace('?', '')); setConfirm(null); }} />
      )}
    </>
  );
}

export function DemoCentrePage() {
  const ctx = useCtx();
  const [params, setParams] = useSearchParams();
  const [history, setHistory] = useState<string | null>(null);
  const [filter, setFilter] = useState<'primary' | 'exception'>('primary');
  const list = useMemo(() => SCENARIOS.filter((s) => s.kind === filter), [filter]);
  return (
    <ModulePage
      module="demo"
      description={`Four ways to show the product: a guided product tour, the complete IVF journey, department demonstrations, and ${TESTS.length} executable test scenarios (clinical, laboratory, appointments, billing, HMIS/EMR integration, print and role restrictions) run against live application logic.`}
      activeTab={['health', 'restore', 'scenarios', 'tests', 'integrations'].includes(params.get('tab') ?? '') ? params.get('tab')! : 'overview'}
      onTab={(k) => setParams(k === 'overview' ? {} : { tab: k }, { replace: true })}
      tabs={[
        { key: 'overview', label: 'Demo dashboard', content: <DemoOverview onTab={(k) => { const [tab, ...rest] = k.split('&'); setParams(new URLSearchParams([['tab', tab], ...rest.map((r) => r.split('=') as [string, string])]), { replace: true }); }} /> },
        { key: 'tests', label: 'Test Lab', count: TESTS.length, content: <TestLab key={`${params.get('type')}-${params.get('case')}-${params.get('suite')}`} initialType={params.get('type') ?? undefined} initialCase={params.get('case') ?? undefined} initialSuite={params.get('suite') ?? undefined} /> },
        {
          key: 'scenarios',
          label: 'Scenarios',
          count: SCENARIOS.length,
          content: (
            <div className="stack">
              <div className="segmented" role="group" aria-label="Scenario type" style={{ justifySelf: 'start' }}>
                <button type="button" aria-pressed={filter === 'primary'} onClick={() => setFilter('primary')}>Clinical scenarios (15)</button>
                <button type="button" aria-pressed={filter === 'exception'} onClick={() => setFilter('exception')}>Operational exceptions (15)</button>
              </div>
              {ctx ? (
                <ol className="scn-list">
                  {list.map((s) => <ScenarioRow key={s.id} s={s} ctx={ctx} onHistory={setHistory} />)}
                </ol>
              ) : (
                <Badge>Loading…</Badge>
              )}
            </div>
          ),
        },
        { key: 'integrations', label: 'Integrations', content: <IntegrationsPanel /> },
        { key: 'health', label: 'Data health', content: <Health /> },
        { key: 'restore', label: 'Reset & restore', content: <Restore /> },
      ]}
    >
      {history && <HistoryDrawer coupleId={history} onClose={() => setHistory(null)} />}
    </ModulePage>
  );
}
