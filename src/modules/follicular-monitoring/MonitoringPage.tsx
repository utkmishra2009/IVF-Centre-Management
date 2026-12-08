import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CircleCheck, ShieldAlert } from 'lucide-react';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { DataTable } from '../../components/data/DataTable';
import { ModulePage, SummaryStrip } from '../../components/data/Register';
import { StatusBadge } from '../../components/ui/Badge';
import { IdChip } from '../../components/ui/IdChip';
import { Drawer } from '../../components/ui/Overlay';
import { KV } from '../../components/ui/Misc';
import { Term } from '../../components/ui/Term';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { reviewScan } from '../../services/workflows';
import { fmtDate } from '../../utils/format';
import type { MonitoringVisit } from '../../types/entities';

const sizes = (a: number[]) => (a.length ? a.map((x) => x.toFixed(0)).join(', ') : '—');

/** Visual aid only: follicles drawn to scale (mm) for each ovary. Not a recommendation. */
function Ovaries({ v }: { v: MonitoringVisit }) {
  const side = (label: string, list: number[]) => (
    <div className="ovary">
      <div className="ovary__head">
        <strong>{label} ovary</strong>
        <span className="subtle">{list.length} follicles</span>
      </div>
      <div className="ovary__dish">
        {list.length === 0 && <span className="subtle">Not measured (endometrial scan)</span>}
        {list.map((mm, i) => (
          <span key={i} className={`follicle ${mm >= 17 ? 'is-lead' : ''}`} style={{ width: 8 + mm * 2.2, height: 8 + mm * 2.2 }} title={`${mm} mm`}>
            <span>{mm.toFixed(0)}</span>
          </span>
        ))}
      </div>
    </div>
  );
  return (
    <div className="ovaries" data-tour="scan-ovaries">
      {side('Left', v.leftFollicles)}
      {side('Right', v.rightFollicles)}
      <div className="ovaries__lining">
        <span>
          <Term k="Endometrium">Endometrium</Term>
        </span>
        <strong>{v.endometriumMm} mm</strong>
        <span className="subtle">E2 {v.estradiol ?? '—'} pg/mL · LH {v.lh ?? '—'} · P4 {v.progesterone ?? '—'}</span>
      </div>
    </div>
  );
}

function VisitDrawer({ v, onClose }: { v: MonitoringVisit; onClose: () => void }) {
  const L = useLookups();
  const { can } = useSession();
  const toast = useToast();
  const [decision, setDecision] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = v.reviewStatus === 'Pending Review';
  return (
    <Drawer wide title={`Scan · cycle day ${v.cycleDay}`} subtitle={`${L.patientName(v.patientId)} · ${v.cycleId} · ${fmtDate(v.date)}`} onClose={onClose}>
      <div className="stack">
        <Ovaries v={v} />
        <KV
          items={[
            ['Left ovary (mm)', <span className="mono" key="l">{sizes(v.leftFollicles)}</span>],
            ['Right ovary (mm)', <span className="mono" key="r">{sizes(v.rightFollicles)}</span>],
            ['Remarks', v.remarks],
            ['Recorded by', L.userName(v.recordedById)],
            ['Review', <StatusBadge status={v.reviewStatus} key="s" />],
            ['Clinician decision', v.clinicianDecision ?? '—'],
          ]}
        />
        {pending &&
          (can('monitoring.review') ? (
            <form
              className="card review-form"
              data-tour="form-review"
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setError(null);
                try {
                  await reviewScan(v.id, decision);
                  toast.success('Scan reviewed', 'Decision documented with your name.');
                } catch (er) {
                  setError(er instanceof Error ? er.message : String(er));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <div className="card__body stack">
                <label className="field">
                  <span className="field__label">
                    Clinical decision <span className="field__req">*</span>
                  </span>
                  <textarea className="textarea" value={decision} onChange={(e) => setDecision(e.target.value)} placeholder="Document your decision in your own words" aria-invalid={!!error} />
                  <span className="field__hint">The system records the decision; it never suggests one, and never decides trigger timing.</span>
                </label>
                {error && <span className="field__error">{error}</span>}
                <button type="submit" className="btn btn--primary" disabled={busy} style={{ justifySelf: 'start' }}>
                  <CircleCheck aria-hidden /> Mark reviewed
                </button>
              </div>
            </form>
          ) : (
            <div className="callout callout--warning">
              <ShieldAlert aria-hidden /> Awaiting review by the fertility specialist. Your role can view but not review scans.
            </div>
          ))}
      </div>
    </Drawer>
  );
}

export function MonitoringPage() {
  const [params, setParams] = useSearchParams();
  const L = useLookups();
  const visits = useLive(() => db.monitoring.toArray(), []);
  const open = visits?.find((v) => v.id === params.get('visit'));
  const setOpen = (id: string | null) => {
    const n = new URLSearchParams(params);
    if (id) n.set('visit', id);
    else n.delete('visit');
    setParams(n, { replace: true });
  };
  return (
    <ModulePage
      module="monitoring"
      description={<>Repeat scans tracking <Term k="Follicle">follicle</Term> growth in each ovary and the <Term k="Endometrium">lining</Term>. The specialist reviews each scan and documents the decision — the system never decides <Term k="Trigger">trigger</Term> timing.</>}
      upcoming="Visit entry form and per-cycle trend charts"
      summary={visits && <SummaryStrip items={[{ label: 'Awaiting review', value: visits.filter((v) => v.reviewStatus === 'Pending Review').length, tone: 'var(--c-warning-700)' }, { label: 'Visits recorded', value: visits.length }]} />}
      tabs={[{ key: 'visits', label: 'Monitoring visits', content: (
        <DataTable rows={L.ready ? visits : undefined} rowKey={(v) => v.id} onRowClick={(v) => setOpen(v.id)}
          columns={[
            { key: 'date', header: 'Date', label: 'Date', render: (v) => fmtDate(v.date), sortValue: (v) => v.date },
            { key: 'patient', header: 'Patient', label: 'Patient', render: (v) => (<div><div className="cell-title">{L.patientName(v.patientId)}</div><div className="cell-sub mono">{v.cycleId}</div></div>), sortValue: (v) => L.patientName(v.patientId) },
            { key: 'day', header: 'Day', label: 'Cycle day', render: (v) => `CD ${v.cycleDay}`, sortValue: (v) => v.cycleDay },
            { key: 'left', header: 'Left (mm)', label: 'Left ovary (mm)', render: (v) => <span className="mono">{sizes(v.leftFollicles)}</span>, csv: (v) => sizes(v.leftFollicles), hideOnMobile: true },
            { key: 'right', header: 'Right (mm)', label: 'Right ovary (mm)', render: (v) => <span className="mono">{sizes(v.rightFollicles)}</span>, csv: (v) => sizes(v.rightFollicles), hideOnMobile: true },
            { key: 'endo', header: 'Lining', label: 'Endometrium (mm)', render: (v) => `${v.endometriumMm} mm`, sortValue: (v) => v.endometriumMm },
            { key: 'review', header: 'Review', label: 'Review', render: (v) => <StatusBadge status={v.reviewStatus} />, sortValue: (v) => v.reviewStatus },
            { key: 'cycle', header: '', label: 'Cycle', render: (v) => <IdChip id={v.cycleId} to={`/cycles?cycle=${v.cycleId}`} />, csv: (v) => v.cycleId, hideOnMobile: true },
          ]}
          searchText={(v) => `${v.id} ${v.cycleId} ${v.coupleId} ${L.patientName(v.patientId)}`}
          initialSearch={params.get('cycle') ?? params.get('q') ?? ''}
          initialFilters={{ review: params.get('review') ?? '' }}
          filters={[{ key: 'review', label: 'Review', options: [{ value: 'Pending Review', label: 'Pending Review' }, { value: 'Reviewed', label: 'Reviewed' }], test: (v, x) => v.reviewStatus === x }]}
          exportName="follicular-monitoring" />
      ) }]}
    >
      {open && <VisitDrawer v={open} onClose={() => setOpen(null)} />}
    </ModulePage>
  );
}
