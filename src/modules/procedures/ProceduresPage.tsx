import { useMemo, useState } from 'react';
import { ProcedureDrawer } from './ProcedureDrawer';
import { useSearchParams } from 'react-router-dom';
import { ShieldCheck, ShieldAlert } from 'lucide-react';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { DataTable } from '../../components/data/DataTable';
import { ModulePage, SummaryStrip } from '../../components/data/Register';
import { Badge, StatusBadge, TypeTag } from '../../components/ui/Badge';
import { IdChip } from '../../components/ui/IdChip';
import { fmtDate, fmtTime, todayIST } from '../../utils/format';

export function ProceduresPage() {
  const [params] = useSearchParams();
  const L = useLookups();
  const today = todayIST();
  const all = useLive(() => db.procedures.toArray(), []);
  const rows = useMemo(() => (params.get('view') === 'today' ? (all ?? []).filter((p) => p.date === today) : all), [all, params, today]);
  const typeParam = params.get('type') ?? '';
  const [open, setOpen] = useState<string | null>(null);
  const openP = all?.find((p) => p.id === open);
  return (
    <ModulePage
      module="procedures"
      description="OPU, IUI, embryo transfer and frozen embryo transfer. A procedure cannot be completed until its consent is verified."
      summary={all && <SummaryStrip items={[
        { label: 'Today', value: all.filter((p) => p.date === today).length },
        { label: 'Scheduled (upcoming)', value: all.filter((p) => p.status === 'Scheduled' && p.date >= today).length, tone: 'var(--c-info)' },
        { label: 'Consent not verified', value: all.filter((p) => p.status === 'Scheduled' && !p.consentVerified).length, tone: 'var(--c-danger-700)' },
        { label: 'Completed', value: all.filter((p) => p.status === 'Completed').length },
      ]} />}
      tabs={[{ key: 'p', label: 'Procedures', content: (
        <DataTable rows={L.ready ? rows : undefined} rowKey={(p) => p.id} onRowClick={(p) => setOpen(p.id)}
          columns={[
            { key: 'when', header: 'Date & time', label: 'Date & time', render: (p) => <span className="mono">{fmtDate(p.date)} · {fmtTime(p.time)}</span>, sortValue: (p) => p.date + p.time },
            { key: 'type', header: 'Procedure', label: 'Procedure', render: (p) => <TypeTag type={p.type} />, sortValue: (p) => p.type },
            { key: 'patient', header: 'Patient', label: 'Patient', render: (p) => (<div><div className="cell-title">{L.patientName(p.patientId)}</div><div className="cell-sub mono">{p.coupleId}</div></div>), sortValue: (p) => L.patientName(p.patientId) },
            { key: 'cycle', header: 'Cycle', label: 'Cycle', render: (p) => <IdChip id={p.cycleId} to={`/cycles?cycle=${p.cycleId}`} />, sortValue: (p) => p.cycleId },
            { key: 'doctor', header: 'Doctor', label: 'Doctor', render: (p) => L.userName(p.doctorId), sortValue: (p) => L.userName(p.doctorId), hideOnMobile: true },
            { key: 'result', header: 'Result', label: 'Result', render: (p) => p.type === 'OPU' ? (p.oocytesRetrieved !== undefined ? `${p.oocytesRetrieved} oocytes` : '—') : p.embryoIds?.length ? p.embryoIds.join(', ') : '—', csv: (p) => (p.oocytesRetrieved ?? p.embryoIds?.join(' ')) ?? '' },
            { key: 'consent', header: 'Consent', label: 'Consent', render: (p) => p.consentVerified ? <Badge tone="success"><ShieldCheck size={12} /> Verified</Badge> : <Badge tone="danger"><ShieldAlert size={12} /> Not verified</Badge>, sortValue: (p) => (p.consentVerified ? 1 : 0) },
            { key: 'status', header: 'Status', label: 'Status', render: (p) => <StatusBadge status={p.status} />, sortValue: (p) => p.status },
          ]}
          searchText={(p) => `${p.id} ${p.cycleId} ${p.coupleId} ${L.patientName(p.patientId)} ${p.type}`}
          initialSearch={params.get('q') ?? params.get('cycle') ?? ''}
          initialFilters={{ type: typeParam, status: params.get('status') ?? '' }}
          filters={[
            { key: 'type', label: 'Type', options: [{ value: 'OPU', label: 'OPU' }, { value: 'IUI', label: 'IUI' }, { value: 'transfer', label: 'ET + FET' }, { value: 'Embryo Transfer', label: 'Embryo Transfer' }, { value: 'Frozen Embryo Transfer', label: 'Frozen Embryo Transfer' }], test: (p, v) => (v === 'transfer' ? p.type === 'Embryo Transfer' || p.type === 'Frozen Embryo Transfer' : p.type === v) },
            { key: 'status', label: 'Status', options: ['Scheduled', 'Completed', 'Cancelled'].map((s) => ({ value: s, label: s })), test: (p, v) => p.status === v && (v !== 'Scheduled' || p.date >= today) },
          ]}
          exportName="procedures" />
      ) }]}
    >
      {openP && <ProcedureDrawer p={openP} onClose={() => setOpen(null)} />}
    </ModulePage>
  );
}
