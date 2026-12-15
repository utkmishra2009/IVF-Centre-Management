import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Circle, CircleDashed, Pause, X } from 'lucide-react';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { DataTable, type Column } from '../../components/data/DataTable';
import { ModulePage, SummaryStrip } from '../../components/data/Register';
import { StatusBadge, TypeTag } from '../../components/ui/Badge';
import { IdChip } from '../../components/ui/IdChip';
import { STAGE_TEMPLATES, stageLabel } from '../../config/workflow';
import { fmtDate } from '../../utils/format';
import { pushRecent } from '../../services/repository';
import type { CycleStage, TreatmentCycle } from '../../types/entities';
import { CycleCockpit } from './CycleCockpit';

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

export function CyclesPage() {
  const [params, setParams] = useSearchParams();
  const L = useLookups();
  const cycles = useLive(() => db.cycles.toArray(), []);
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

  if (params.get('cycle')) return <CycleCockpit cycleId={params.get('cycle')!} />;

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
    </ModulePage>
  );
}
