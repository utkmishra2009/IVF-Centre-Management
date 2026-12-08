import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Circle, CircleDashed, Pause, X } from 'lucide-react';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { DataTable, type Column } from '../../components/data/DataTable';
import { ModulePage, SummaryStrip } from '../../components/data/Register';
import { Badge, StatusBadge, TypeTag } from '../../components/ui/Badge';
import { IdChip } from '../../components/ui/IdChip';
import { Drawer } from '../../components/ui/Overlay';
import { KV } from '../../components/ui/Misc';
import { Term } from '../../components/ui/Term';
import { STAGE_TEMPLATES, stageLabel } from '../../config/workflow';
import { fmtDate, todayIST } from '../../utils/format';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { recordAdministration } from '../../services/workflows';
import { pushRecent } from '../../services/repository';
import type { CycleStage, TreatmentCycle } from '../../types/entities';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { AppIcon } from '../../config/moduleIcons';
import type { ModuleKey } from '../../config/permissions';
import { SpectrumRing } from '../../components/ui/Graphics';

const STAGE_ICON = { Completed: Check, 'In Progress': Circle, Pending: CircleDashed, 'Not Started': CircleDashed, 'On Hold': Pause, Cancelled: X };

/** Visual stage rail — progress through the cycle pathway at a glance. */
export function StageRail({ stages, compact }: { stages: CycleStage[]; compact?: boolean }) {
  return (
    <ol className={`stage-rail ${compact ? 'stage-rail--compact' : ''}`} aria-label="Cycle stages">
      {stages.map((s, i) => {
        const Icon = STAGE_ICON[s.status];
        return (
          <li key={s.key} className={`stage-rail__step is-${s.status.replace(/\s+/g, '-').toLowerCase()}`} title={`${i + 1}. ${s.label} — ${s.status}`}>
            <span className="stage-rail__dot">
              <Icon aria-hidden />
            </span>
            {!compact && <span className="stage-rail__label">{s.label}</span>}
          </li>
        );
      })}
    </ol>
  );
}

function DueToday({ meds }: { meds: import('../../types/entities').MedicationOrder[] }) {
  const { can } = useSession();
  const toast = useToast();
  const today = todayIST();
  const rows = meds.flatMap((m) => m.administrations.filter((a) => a.date === today || a.status === 'Missed').map((a) => ({ m, a })));
  if (!rows.length) return null;
  return (
    <ul className="dose-list">
      {rows.map(({ m, a }) => (
        <li key={a.id} className={`dose is-${a.status.toLowerCase().replace(/\s+/g, '-')}`}>
          <span className="dose__when mono">{fmtDate(a.date).slice(0, 6)} · {a.time}</span>
          <span className="dose__what">
            <strong>{m.drug}</strong> {m.dose} · {m.route}
            {a.note && <span className="subtle"> — {a.note}</span>}
          </span>
          {a.status === 'Pending' && can('medication.administer') ? (
            <button
              type="button"
              className="btn btn--sm btn--primary"
              data-tour="btn-administer"
              onClick={async () => {
                try {
                  await recordAdministration(m.id, a.id, 'Given');
                  toast.success('Dose recorded as given', `${m.drug} ${m.dose}`);
                } catch (e) {
                  toast.error('Not recorded', e instanceof Error ? e.message : String(e));
                }
              }}
            >
              Record given
            </button>
          ) : (
            <StatusBadge status={a.status} />
          )}
        </li>
      ))}
    </ul>
  );
}

/* Where does this cycle go next, and where in the app is that done? */
const NEXT_LINK: Partial<Record<string, { label: string; to: (c: TreatmentCycle) => string; module: ModuleKey }>> = {
  initiated: { label: 'Open consents', to: (c) => `/compliance?q=${c.id}`, module: 'compliance' },
  protocol: { label: 'Open consents', to: (c) => `/compliance?q=${c.id}`, module: 'compliance' },
  monitoring: { label: 'Open scans', to: (c) => `/monitoring?cycle=${c.id}`, module: 'monitoring' },
  trigger: { label: 'Open scans', to: (c) => `/monitoring?cycle=${c.id}`, module: 'monitoring' },
  opu: { label: 'Open procedure', to: (c) => `/procedures?cycle=${c.id}`, module: 'procedures' },
  fertilisation: { label: 'Open oocytes', to: (c) => `/embryology?view=oocytes&cycle=${c.id}`, module: 'embryology' },
  development: { label: 'Open embryos', to: (c) => `/embryology?cycle=${c.id}`, module: 'embryology' },
  selection: { label: 'Open embryos', to: (c) => `/embryology?cycle=${c.id}`, module: 'embryology' },
  transfer: { label: 'Open procedure', to: (c) => `/procedures?cycle=${c.id}`, module: 'procedures' },
  thaw: { label: 'Open embryos', to: (c) => `/embryology?cycle=${c.id}`, module: 'embryology' },
};

function NextStep({ cycle }: { cycle: TreatmentCycle }) {
  const done = cycle.stages.filter((s) => s.status === 'Completed').length;
  const next = cycle.stages.find((s) => s.status !== 'Completed');
  const link = next ? NEXT_LINK[next.key] : undefined;
  if (cycle.status === 'Cancelled' || cycle.status === 'Completed' || !next) {
    return (
      <div className="next-step is-done">
        <SpectrumRing value={done} max={cycle.stages.length} size={52} label={`${done} of ${cycle.stages.length} stages completed`} />
        <div className="next-step__main">
          <span className="next-step__eyebrow">{cycle.status === 'Cancelled' ? 'Cycle closed' : 'Pathway complete'}</span>
          <strong>{cycle.status === 'Cancelled' ? 'No further steps — reason recorded below' : 'Every documented stage is complete'}</strong>
        </div>
      </div>
    );
  }
  return (
    <div className="next-step" data-tour="next-step">
      <SpectrumRing value={done} max={cycle.stages.length} size={52} label={`${done} of ${cycle.stages.length} stages completed`} />
      <div className="next-step__main">
        <span className="next-step__eyebrow">Next step · {next.department}</span>
        <strong>{next.label}</strong>
        {next.pending.length > 0 && <span className="next-step__sub">Waiting on: {next.pending.join(', ')}</span>}
      </div>
      {link && (
        <Link to={link.to(cycle)} className="btn btn--sm next-step__go">
          <AppIcon module={link.module} size="xs" /> {link.label} <ArrowRight aria-hidden />
        </Link>
      )}
    </div>
  );
}

function CycleDrawer({ cycle, onClose }: { cycle: TreatmentCycle; onClose: () => void }) {
  const L = useLookups();
  const rel = useLive(async () => {
    const [proc, emb, mon, meds] = await Promise.all([
      db.procedures.where('cycleId').equals(cycle.id).toArray(),
      db.embryos.where('cycleId').equals(cycle.id).toArray(),
      db.monitoring.where('cycleId').equals(cycle.id).toArray(),
      db.medications.where('cycleId').equals(cycle.id).toArray(),
    ]);
    return { proc, emb, mon, meds };
  }, [cycle.id]);
  return (
    <Drawer wide title={`${cycle.type} cycle · ${L.coupleName(cycle.coupleId)}`} subtitle={<span className="mono">{cycle.id} · {cycle.coupleId}</span>} onClose={onClose}>
      <div className="stack">
        {cycle.scenario && (
          <div className="callout callout--teal">
            <span>
              <strong>Demo scenario:</strong> {cycle.scenario}. Not every cycle follows the same sequence or reaches transfer.
            </span>
          </div>
        )}
        {cycle.cancelReason && (
          <div className={`callout ${cycle.status === 'Cancelled' ? 'callout--danger' : 'callout--warning'}`}>
            <span>
              <strong>{cycle.status === 'Cancelled' ? 'Cancellation reason' : 'Hold reason'}:</strong> {cycle.cancelReason}
            </span>
          </div>
        )}
        <NextStep cycle={cycle} />
        <SummaryStrip
          items={[
            { label: 'Status', value: <StatusBadge status={cycle.status} /> },
            { label: 'Current stage', value: stageLabel(cycle.type, cycle.currentStage) },
            { label: 'Monitoring visits', value: rel?.mon.length ?? '…' },
            { label: 'Embryos', value: rel?.emb.length ?? '…' },
          ]}
        />
        <section className="card" data-tour="cycle-timeline">
          <div className="card__head">
            <h2>Treatment-cycle timeline</h2>
            <span className="subtle" style={{ fontSize: 12 }}>
              {cycle.stages.filter((s) => s.status === 'Completed').length} of {cycle.stages.length} stages completed
            </span>
          </div>
          <div className="card__body">
            <ol className="timeline">
              {cycle.stages.map((s, i) => (
                <li key={s.key} className={`timeline__item is-${s.status.replace(/\s+/g, '-').toLowerCase()}`}>
                  <span className="timeline__marker">{i + 1}</span>
                  <div className="timeline__body">
                    <div className="timeline__title">
                      <strong>{s.label}</strong>
                      <StatusBadge status={s.status} />
                    </div>
                    <div className="timeline__meta">
                      {s.department} · {s.responsibleUserId ? L.userName(s.responsibleUserId) : 'Unassigned'} · {fmtDate(s.date)}
                    </div>
                    {s.pending.length > 0 && <div className="timeline__pending">Pending: {s.pending.join(' · ')}</div>}
                    <div className="timeline__docs">
                      {s.documentation.map((d) => (
                        <Badge key={d} tone="neutral">
                          {d}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>
        <section className="card" data-tour="cycle-outcome">
          <div className="card__head">
            <h2>Outcome</h2>
            <span className="subtle" style={{ fontSize: 12 }}>Each milestone recorded separately</span>
          </div>
          <div className="card__body">
            <ol className="milestones">
              {(
                [
                  ['Beta-hCG', cycle.outcome?.betaHcgResult ? `${cycle.outcome.betaHcgResult}${cycle.outcome.betaHcgValue !== undefined ? ` · ${cycle.outcome.betaHcgValue} mIU/mL` : ''}` : 'Not recorded'],
                  ['Clinical pregnancy', cycle.outcome?.clinicalPregnancy ?? 'Not recorded'],
                  ['Ongoing pregnancy', cycle.outcome?.ongoingPregnancy ?? 'Not recorded'],
                  ['Live birth', cycle.outcome?.liveBirth ?? 'Not recorded'],
                ] as [string, string][]
              ).map(([k, v]) => (
                <li key={k} className={`milestone ${/Positive|Confirmed|Recorded/.test(v) && !/Not/.test(v) ? 'is-yes' : /Pending/.test(v) ? 'is-pending' : ''}`}>
                  <span className="milestone__dot" aria-hidden />
                  <span className="milestone__label">{k}</span>
                  <strong>{v}</strong>
                </li>
              ))}
            </ol>
            {cycle.outcome?.outcomeNote && <p className="subtle" style={{ fontSize: 12.5, marginTop: 8 }}>{cycle.outcome.outcomeNote}</p>}
            <p className="subtle" style={{ fontSize: 11.5, marginTop: 6 }}>A positive beta-hCG is not a clinical pregnancy, and neither guarantees a live birth. Nothing here is inferred.</p>
          </div>
        </section>
        <section className="card">
          <div className="card__head">
            <h2>Cycle details</h2>
          </div>
          <div className="card__body">
            <KV
              items={[
                [<Term k="CycleID" key="k" />, <IdChip id={cycle.id} key="v" />],
                ['Couple', <IdChip id={cycle.coupleId} to={`/patients?couple=${cycle.coupleId}`} key="c" />],
                ['Female / male patient', `${L.patientName(cycle.femaleId)} (${cycle.femaleId}) · ${L.patientName(cycle.maleId)} (${cycle.maleId})`],
                ['Treating consultant', L.userName(cycle.consultantId)],
                [<Term k="Protocol" key="p" />, cycle.protocol],
                ['Embryo source', cycle.embryoSource],
                ['Start date', fmtDate(cycle.startDate)],
                ['Linked from cycle', cycle.linkedFromCycleId ? <IdChip id={cycle.linkedFromCycleId} to={`/cycles?cycle=${cycle.linkedFromCycleId}`} key="l" /> : '—'],
                ['Beta-hCG', cycle.outcome?.betaHcgResult ? `${cycle.outcome.betaHcgResult}${cycle.outcome.betaHcgValue !== undefined ? ` (${cycle.outcome.betaHcgValue} mIU/mL, ${fmtDate(cycle.outcome.betaHcgDate)})` : ''}` : 'Not recorded'],
                ['Clinical notes', cycle.notes || '—'],
              ]}
            />
          </div>
        </section>
        {rel && rel.meds.length > 0 && (
          <section className="card" data-tour="cycle-meds">
            <div className="card__head">
              <h2>Medication</h2>
              <span className="subtle" style={{ fontSize: 12 }}>Doses entered by the prescribing clinician</span>
            </div>
            <DueToday meds={rel.meds} />
            <div className="card__body--flush">
              <table className="table">
                <tbody>
                  {rel.meds.map((m) => (
                    <tr key={m.id}>
                      <td data-label="Drug">
                        <div className="cell-title">{m.drug}</div>
                        <div className="cell-sub">{m.category}</div>
                      </td>
                      <td data-label="Dose (clinician-entered)">
                        {m.dose} · {m.route}
                      </td>
                      <td data-label="Period">
                        {fmtDate(m.startDate)} → {fmtDate(m.endDate)}
                      </td>
                      <td data-label="Status">
                        <StatusBadge status={m.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </Drawer>
  );
}

export function CyclesPage() {
  const [params, setParams] = useSearchParams();
  const L = useLookups();
  const cycles = useLive(() => db.cycles.toArray(), []);
  const open = cycles?.find((c) => c.id === params.get('cycle'));
  const stageKeys = useMemo(() => Array.from(new Set(Object.values(STAGE_TEMPLATES).flat().map((s) => s.key))), []);

  const columns: Column<TreatmentCycle>[] = [
    { key: 'id', header: 'Cycle ID', label: 'Cycle ID', render: (c) => <IdChip id={c.id} />, sortValue: (c) => c.id },
    {
      key: 'couple',
      header: 'Couple',
      label: 'Couple',
      render: (c) => (
        <div>
          <div className="cell-title">{L.coupleName(c.coupleId)}</div>
          <div className="cell-sub mono">{c.coupleId}</div>
        </div>
      ),
      sortValue: (c) => L.coupleName(c.coupleId),
    },
    { key: 'type', header: 'Type', label: 'Type', render: (c) => <TypeTag type={c.type} />, sortValue: (c) => c.type },
    { key: 'progress', header: 'Progress', label: 'Progress', render: (c) => <StageRail stages={c.stages} compact />, hideOnMobile: true },
    { key: 'stage', header: 'Current stage', label: 'Current stage', render: (c) => stageLabel(c.type, c.currentStage), sortValue: (c) => c.currentStage },
    { key: 'consultant', header: 'Consultant', label: 'Consultant', render: (c) => L.userName(c.consultantId), sortValue: (c) => L.userName(c.consultantId), hideOnMobile: true },
    { key: 'start', header: 'Start', label: 'Start date', render: (c) => fmtDate(c.startDate), sortValue: (c) => c.startDate },
    { key: 'status', header: 'Status', label: 'Status', render: (c) => <StatusBadge status={c.status} />, sortValue: (c) => c.status },
  ];

  const setOpen = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('cycle', id);
    else next.delete('cycle');
    setParams(next, { replace: true });
  };

  return (
    <ModulePage
      module="cycles"
      description="Every treatment attempt, linked to its couple, with its stage-by-stage pathway. IVF, ICSI, IUI and FET follow different pathways."
      upcoming="Cycle creation, stage completion with prerequisite checks, authorised exceptions, medication schedules and nurse administration"
      summary={
        cycles && (
          <SummaryStrip
            items={[
              { label: 'Active', value: cycles.filter((c) => c.status === 'Active').length, tone: 'var(--c-accent-700)' },
              { label: 'Planned', value: cycles.filter((c) => c.status === 'Planned').length },
              { label: 'On hold', value: cycles.filter((c) => c.status === 'On Hold').length },
              { label: 'Completed', value: cycles.filter((c) => c.status === 'Completed').length },
              { label: 'Cancelled', value: cycles.filter((c) => c.status === 'Cancelled').length },
            ]}
          />
        )
      }
      tabs={[
        {
          key: 'all',
          label: 'Cycles',
          content: (
            <DataTable
              rows={L.ready ? cycles : undefined}
              columns={columns}
              rowKey={(c) => c.id}
              searchText={(c) => `${c.id} ${c.coupleId} ${L.coupleName(c.coupleId)} ${c.protocol} ${c.scenario ?? ''}`}
              searchPlaceholder="Search Cycle ID, couple, protocol, scenario"
              initialSearch={params.get('q') ?? ''}
              initialFilters={{ status: params.get('status') ?? '', stage: params.get('stage') ?? '', type: params.get('type') ?? '' }}
              filters={[
                { key: 'status', label: 'Status', options: ['Planned', 'Active', 'On Hold', 'Completed', 'Cancelled'].map((s) => ({ value: s, label: s })), test: (c, v) => c.status === v },
                { key: 'type', label: 'Type', options: ['IVF', 'ICSI', 'IUI', 'FET'].map((s) => ({ value: s, label: s })), test: (c, v) => c.type === v },
                {
                  key: 'stage',
                  label: 'Stage',
                  options: stageKeys.map((k) => ({ value: k, label: stageLabel(k === 'iui' ? 'IUI' : k === 'thaw' || k === 'endometrial_prep' ? 'FET' : 'IVF', k) })),
                  // "monitoring" drill-down from the dashboard includes trigger & endometrial preparation
                  test: (c, v) => c.status === 'Active' && (v === 'monitoring' ? ['monitoring', 'trigger', 'endometrial_prep'].includes(c.currentStage) : c.currentStage === v),
                },
              ]}
              onRowClick={(c) => {
                pushRecent({ type: 'cycle', id: c.id, label: `${c.id} – ${c.type} · ${L.coupleName(c.coupleId)}` });
                setOpen(c.id);
              }}
              exportName="treatment-cycles"
            />
          ),
        },
      ]}
    >
      {open && <CycleDrawer cycle={open} onClose={() => setOpen(null)} />}
    </ModulePage>
  );
}
