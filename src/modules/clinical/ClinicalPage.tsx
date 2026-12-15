import { useSearchParams } from 'react-router-dom';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { DataTable } from '../../components/data/DataTable';
import { ModulePage } from '../../components/data/Register';
import { StatusBadge } from '../../components/ui/Badge';
import { IdChip } from '../../components/ui/IdChip';
import { Term } from '../../components/ui/Term';
import { fmtDate } from '../../utils/format';
import { GLOSSARY_BY_KEY } from '../academy/glossary';
import { EmrLaunch } from '../../components/ui/EmrLaunch';

export function ClinicalPage() {
  const [params] = useSearchParams();
  const L = useLookups();
  const assessments = useLive(() => db.assessments.toArray(), []);
  const investigations = useLive(() => db.investigations.toArray(), []);
  return (
    <ModulePage
      module="clinical"
      description="Read-only view of clinical records held in the Sofscript EMR (simulated): assessments, diagnoses and investigations. Notes, prescriptions and orders are written in the EMR — use “Open in EMR”. Values are illustrative demo values."
      tabs={[
        { key: 'assessments', label: 'Assessments', count: assessments?.length, content: (
          <DataTable rows={L.ready ? assessments : undefined} rowKey={(a) => a.id}
            columns={[
              { key: 'id', header: 'Assessment', label: 'Assessment', render: (a) => <IdChip id={a.id} />, sortValue: (a) => a.id },
              { key: 'patient', header: 'Patient', label: 'Patient', render: (a) => (<div><div className="cell-title">{L.patientName(a.patientId)}</div><div className="cell-sub mono">{a.patientId} · {a.coupleId}</div></div>), sortValue: (a) => L.patientName(a.patientId) },
              { key: 'kind', header: 'Partner', label: 'Partner', render: (a) => (a.kind === 'female' ? 'Female' : 'Male'), sortValue: (a) => a.kind },
              { key: 'dx', header: 'Diagnosis', label: 'Diagnosis', render: (a) => <span className="muted">{a.diagnosis || '— (draft)'}</span>, csv: (a) => a.diagnosis },
              { key: 'author', header: 'Clinician', label: 'Clinician', render: (a) => L.userName(a.authorId), sortValue: (a) => L.userName(a.authorId), hideOnMobile: true },
              { key: 'date', header: 'Date', label: 'Date', render: (a) => fmtDate(a.date), sortValue: (a) => a.date },
              { key: 'state', header: 'State', label: 'State', render: (a) => <StatusBadge status={a.state} />, sortValue: (a) => a.state },
              { key: 'emr', header: '', label: 'EMR', render: (a) => <EmrLaunch screen="consultation" patientId={a.patientId} className="btn btn--sm btn--ghost">Open in EMR</EmrLaunch>, csv: () => '' },
            ]}
            searchText={(a) => `${a.id} ${a.coupleId} ${a.patientId} ${L.patientName(a.patientId)} ${a.diagnosis}`}
            initialSearch={params.get('q') ?? ''}
            filters={[{ key: 'state', label: 'State', options: [{ value: 'Draft', label: 'Draft' }, { value: 'Final', label: 'Final' }], test: (a, v) => a.state === v }]}
            exportName="clinical-assessments" />
        ) },
        { key: 'investigations', label: 'Investigations', count: investigations?.length, content: (
          <DataTable rows={L.ready ? investigations : undefined} rowKey={(i) => i.id}
            columns={[
              { key: 'test', header: 'Test', label: 'Test', render: (i) => (GLOSSARY_BY_KEY[i.test === 'BHCG' ? 'BetaHCG' : i.test === 'PRL' ? 'PRL' : i.test] ? <Term k={i.test === 'BHCG' ? 'BetaHCG' : i.test}>{i.test}</Term> : i.test), sortValue: (i) => i.test },
              { key: 'patient', header: 'Patient', label: 'Patient', render: (i) => (<div><div className="cell-title">{L.patientName(i.patientId)}</div><div className="cell-sub mono">{i.coupleId}</div></div>), sortValue: (i) => L.patientName(i.patientId) },
              { key: 'value', header: 'Value', label: 'Value', render: (i) => <span className="num">{i.value} <span className="subtle">{i.unit}</span></span>, csv: (i) => `${i.value} ${i.unit}`, align: 'right' },
              { key: 'range', header: 'Reference (illustrative)', label: 'Reference', render: (i) => <span className="subtle">{i.referenceRange}</span>, csv: (i) => i.referenceRange, hideOnMobile: true },
              { key: 'date', header: 'Date', label: 'Date', render: (i) => fmtDate(i.date), sortValue: (i) => i.date },
              { key: 'source', header: 'Source', label: 'Source', render: (i) => <span className="subtle">{i.source}</span>, csv: (i) => i.source, hideOnMobile: true },
              { key: 'status', header: 'Status', label: 'Status', render: (i) => <StatusBadge status={i.status} />, sortValue: (i) => i.status },
              { key: 'emr', header: '', label: 'EMR', render: (i) => <EmrLaunch screen="record" patientId={i.patientId} className="btn btn--sm btn--ghost">Open in EMR</EmrLaunch>, csv: () => '' },
            ]}
            searchText={(i) => `${i.test} ${i.coupleId} ${i.patientId} ${L.patientName(i.patientId)}`}
            filters={[{ key: 'test', label: 'Test', options: ['AMH', 'FSH', 'LH', 'E2', 'TSH', 'PRL', 'AFC', 'BHCG'].map((t) => ({ value: t, label: t })), test: (i, v) => i.test === v }]}
            exportName="investigations" />
        ) },
      ]}
    />
  );
}
