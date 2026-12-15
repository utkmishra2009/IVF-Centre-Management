import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useSession } from '../../store/session';
import { ReceiveSampleDialog, SampleDrawer } from './SampleActions';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { DataTable } from '../../components/data/DataTable';
import { ModulePage } from '../../components/data/Register';
import { StatusBadge } from '../../components/ui/Badge';
import { IdChip } from '../../components/ui/IdChip';
import { Term } from '../../components/ui/Term';
import { fmtDateTime } from '../../utils/format';

export function AndrologyPage() {
  const [params] = useSearchParams();
  const L = useLookups();
  const samples = useLive(() => db.semenSamples.toArray(), []);
  const { can } = useSession();
  const [dlg, setDlg] = useState<null | 'receive'>(null);
  const [open, setOpen] = useState<string | null>(params.get('sample'));
  const sel = samples?.find((s) => s.id === open);
  return (
    <>
    <ModulePage
      module="andrology"
      description={<>Semen samples, analysis and <Term k="SpermPrep">sperm preparation</Term> for diagnostics, IUI, IVF and ICSI. Values are illustrative; interpretation is by the clinician.</>}
      actions={<button type="button" className="btn btn--primary" disabled={!can('andrology.record')} title={can('andrology.record') ? undefined : 'Andrologists receive samples'} onClick={() => setDlg('receive')} data-tour="btn-receive-sample"><Plus aria-hidden /> Receive sample</button>}
      tabs={[{ key: 's', label: 'Samples', content: (
        <DataTable rows={L.ready ? samples : undefined} rowKey={(s) => s.id} onRowClick={(s) => setOpen(s.id)}
          columns={[
            { key: 'id', header: 'Sample ID', label: 'Sample ID', render: (s) => <IdChip id={s.id} />, sortValue: (s) => s.id },
            { key: 'patient', header: 'Patient', label: 'Patient', render: (s) => (<div><div className="cell-title">{L.patientName(s.patientId)}</div><div className="cell-sub mono">{s.coupleId}{s.cycleId ? ` · ${s.cycleId}` : ''}</div></div>), sortValue: (s) => L.patientName(s.patientId) },
            { key: 'purpose', header: 'Purpose', label: 'Purpose', render: (s) => s.purpose, sortValue: (s) => s.purpose },
            { key: 'collected', header: 'Collected', label: 'Collected', render: (s) => fmtDateTime(s.collectedAt), sortValue: (s) => s.collectedAt },
            { key: 'conc', header: 'Conc. (M/mL)', label: 'Concentration (M/mL)', render: (s) => s.concentrationMillionPerMl ?? '—', sortValue: (s) => s.concentrationMillionPerMl ?? -1, align: 'right' },
            { key: 'mot', header: 'Prog. motility', label: 'Progressive motility %', render: (s) => (s.progressiveMotilityPct !== undefined ? `${s.progressiveMotilityPct}%` : '—'), sortValue: (s) => s.progressiveMotilityPct ?? -1, align: 'right' },
            { key: 'prep', header: 'Preparation', label: 'Preparation', render: (s) => <span className="muted">{s.preparationMethod ?? '—'}</span>, csv: (s) => s.preparationMethod ?? '', hideOnMobile: true },
            { key: 'status', header: 'Status', label: 'Status', render: (s) => <StatusBadge status={s.status} />, sortValue: (s) => s.status },
          ]}
          searchText={(s) => `${s.id} ${s.coupleId} ${s.cycleId ?? ''} ${L.patientName(s.patientId)}`}
          initialSearch={params.get('q') ?? ''}
          initialFilters={{ status: params.get('status') ?? '' }}
          filters={[
            { key: 'status', label: 'Status', options: ['Collected', 'Analysed', 'Prepared', 'Used', 'Cryopreserved'].map((s) => ({ value: s, label: s })), test: (s, v) => s.status === v },
            { key: 'purpose', label: 'Purpose', options: ['Diagnostic analysis', 'Treatment (IVF/ICSI)', 'IUI', 'Cryopreservation'].map((s) => ({ value: s, label: s })), test: (s, v) => s.purpose === v },
          ]}
          exportName="semen-samples" />
      ) }]}
    />
    {dlg === 'receive' && <ReceiveSampleDialog onClose={() => setDlg(null)} />}
    {sel && <SampleDrawer s={sel} onClose={() => setOpen(null)} />}
    </>
  );
}
