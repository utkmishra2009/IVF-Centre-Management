import { useMemo, useState } from 'react';
import { EmbryoGlyph } from '../../components/ui/Graphics';
import { useSearchParams } from 'react-router-dom';
import { FlaskConical, ShieldCheck, Sparkles } from 'lucide-react';
import { Drawer } from '../../components/ui/Overlay';
import { KV } from '../../components/ui/Misc';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { authoriseDisposition, recordFertilisation } from '../../services/workflows';
import type { FertilisationResult, Oocyte } from '../../types/entities';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { DataTable } from '../../components/data/DataTable';
import { ModulePage, SummaryStrip } from '../../components/data/Register';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { IdChip } from '../../components/ui/IdChip';
import { Term } from '../../components/ui/Term';
import { fmtDate } from '../../utils/format';
import type { Embryo } from '../../types/entities';

const latest = (e: Embryo) => e.observations[e.observations.length - 1];
const RESULTS: FertilisationResult[] = ['2PN', '1PN', '3PN', '0PN', 'Degenerated'];

export function FertilisationDrawer({ cycleId, oocytes, onClose }: { cycleId: string; oocytes: Oocyte[]; onClose: () => void }) {
  const toast = useToast();
  const [res, setRes] = useState<Record<string, FertilisationResult>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Drawer
      recordLabel={false}
      title="Record fertilisation check"
      subtitle={<>{cycleId} · Day 1 · {oocytes.length} oocytes · <Term k="2PN">2PN</Term> = normal fertilisation</>}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={() => setRes(Object.fromEntries(oocytes.map((o, i) => [o.id, (i % 5 === 3 ? '0PN' : i % 7 === 6 ? '1PN' : '2PN') as FertilisationResult])))}>
            <Sparkles aria-hidden /> Fill sample results
          </button>
          <span style={{ flex: 1 }} />
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                const ids = await recordFertilisation(cycleId, res);
                toast.success('Fertilisation recorded', ids.length ? `${ids.length} embryos created: ${ids.join(', ')}` : 'No normally fertilised oocytes — no embryos created.');
                onClose();
              } catch (e) {
                setError(e instanceof Error ? e.message : String(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            Save results
          </button>
        </>
      }
    >
      <div className="stack" data-tour="form-fert">
        <p className="muted">Record what you observe for every oocyte. Only 2PN oocytes become embryos — the system never creates embryos that were not observed.</p>
        {error && <div className="callout callout--danger" role="alert">{error}</div>}
        <div><button type="button" className="btn btn--sm" onClick={() => setRes(Object.fromEntries(oocytes.map((o) => [o.id, '2PN' as FertilisationResult])))} data-tour="btn-all-2pn">Mark all 2PN, then change the exceptions</button></div>
        <ul className="fert-list">
          {oocytes.map((o) => (
            <li key={o.id}>
              <span className="mono">{o.id}</span>
              <span className="badge">{o.maturity} · {o.fertilisationMethod}</span>
              <div className="segmented" role="radiogroup" aria-label={`Result for ${o.id}`}>
                {RESULTS.map((r) => (
                  <button key={r} type="button" role="radio" aria-checked={res[o.id] === r} aria-pressed={res[o.id] === r} onClick={() => setRes((x) => ({ ...x, [o.id]: r }))}>
                    {r === 'Degenerated' ? 'Deg.' : r}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Drawer>
  );
}

function EmbryoDrawer({ e, onClose }: { e: Embryo; onClose: () => void }) {
  const L = useLookups();
  const { can, user } = useSession();
  const toast = useToast();
  return (
    <Drawer wide title={<span className="mono">{e.id}</span>} subtitle={`${L.coupleName(e.coupleId)} · ${e.cycleId} · source oocyte ${e.oocyteId}`} onClose={onClose}>
      <div className="stack">
        <KV items={[['Status', <StatusBadge status={e.status} key="s" />], ['Method', e.fertilisationMethod], ['Grading system', e.gradingSystem], ['Created', fmtDate(e.createdOn)]]} />
        {e.pendingDisposition && (
          <div className="callout callout--warning">
            <ShieldCheck aria-hidden />
            <span>
              <strong>Awaiting authorisation:</strong> {e.pendingDisposition.type} requested by {L.userName(e.pendingDisposition.requestedById)} — {e.pendingDisposition.reason}
              {can('lab.disposition.authorise') && user?.id !== e.pendingDisposition.requestedById && (
                <>
                  {' '}
                  <button type="button" className="btn btn--sm btn--primary" onClick={async () => {
                    try { await authoriseDisposition(e.id); toast.success('Disposition authorised', e.id); } catch (er) { toast.error('Not authorised', er instanceof Error ? er.message : String(er)); }
                  }}>Authorise</button>
                </>
              )}
            </span>
          </div>
        )}
        <section className="card" data-tour="embryo-days">
          <div className="card__head"><h2>Day-wise development</h2><span className="subtle" style={{ fontSize: 12 }}>Recorded by embryologists</span></div>
          <ol className="day-strip">
            {e.observations.map((o, i) => (
              <li key={i}>
                <EmbryoGlyph day={o.day} stage={o.stage} size={44} />
                <span className="day-strip__day">{o.stage === 'Post-thaw assessment' ? 'Thaw' : `Day ${o.day}`}</span>
                <strong>{o.stage}</strong>
                {o.cellCount !== undefined && <span>{o.cellCount} cells</span>}
                {o.fragmentationPct !== undefined && <span>{o.fragmentationPct}% frag.</span>}
                {o.grade && <span className="badge badge--violet">{o.grade}</span>}
                <span className="subtle">{o.observations}</span>
                <span className="subtle">{L.userName(o.embryologistId)} · {fmtDate(o.date)}</span>
              </li>
            ))}
          </ol>
        </section>
        {e.dispositions.length > 0 && (
          <section className="card">
            <div className="card__head"><h2>Disposition history</h2></div>
            <div className="card__body stack" style={{ gap: 10 }}>
              {e.dispositions.map((d) => (
                <div key={d.id} className="disp">
                  <StatusBadge status={d.type} />
                  <span>{d.reason}</span>
                  <span className="subtle">By {L.userName(d.byUserId)} · authorised {L.userName(d.authorisedById)} · {fmtDate(d.at)}{d.reference ? ` · ${d.reference}` : ''}</span>
                </div>
              ))}
            </div>
          </section>
        )}
        <p className="subtle" style={{ fontSize: 12 }}>Grades describe what was observed; they do not predict or guarantee pregnancy.</p>
      </div>
    </Drawer>
  );
}

export function EmbryologyPage() {
  const [params, setParams] = useSearchParams();
  const L = useLookups();
  const embryos = useLive(() => db.embryos.toArray(), []);
  const oocytes = useLive(() => db.oocytes.toArray(), []);
  const tab = params.get('view') === 'oocytes' ? 'oocytes' : 'embryos';
  const q = params.get('q') ?? params.get('cycle') ?? '';
  const { can } = useSession();
  const cycleParam = params.get('cycle');
  const pendingHere = useMemo(() => (oocytes ?? []).filter((o) => o.fertilisationResult === 'Pending' && (!cycleParam || o.cycleId === cycleParam)), [oocytes, cycleParam]);
  const pendingCycle = cycleParam ?? pendingHere[0]?.cycleId;
  const [fertOpen, setFertOpen] = useState(false);
  const openEmbryo = embryos?.find((e) => e.id === params.get('embryo'));
  const setParam = (k: string, v: string | null) => {
    const n = new URLSearchParams(params);
    if (v) n.set(k, v);
    else n.delete(k);
    setParams(n, { replace: true });
  };
  return (
    <ModulePage
      module="embryology"
      description={<>Laboratory record of every <Term k="Oocyte">oocyte</Term> and embryo — maturity, <Term k="2PN">fertilisation</Term>, day-wise development, <Term k="Grading">grading</Term> and <Term k="Disposition">disposition</Term>. Grades are entered by embryologists; the system never grades. Day-to-day work happens in each cycle’s <strong>workbench</strong> (open a row’s cycle).</>}
      actions={
        can('lab.fertilisation') && pendingHere.length > 0 && pendingCycle ? (
          <button type="button" className="btn btn--primary" data-tour="btn-record-fert" onClick={() => setFertOpen(true)}>
            <FlaskConical aria-hidden /> Record fertilisation check ({pendingHere.filter((o) => o.cycleId === pendingCycle).length})
          </button>
        ) : pendingHere.length > 0 ? (
          <span className="badge badge--warning" data-tour="btn-record-fert">{pendingHere.length} awaiting fertilisation check</span>
        ) : undefined
      }
      summary={embryos && oocytes && <SummaryStrip items={[
        { label: 'Oocytes recorded', value: oocytes.length },
        { label: 'Fertilisation pending', value: oocytes.filter((o) => o.fertilisationResult === 'Pending').length, tone: 'var(--c-warning-700)' },
        { label: 'Embryos in culture', value: embryos.filter((e) => e.status === 'In Culture').length, tone: 'var(--c-violet)' },
        { label: 'Frozen', value: embryos.filter((e) => e.status === 'Frozen').length },
        { label: 'Transferred', value: embryos.filter((e) => e.status === 'Transferred').length },
      ]} />}
      activeTab={tab}
      onTab={(k) => { const n = new URLSearchParams(params); if (k === 'oocytes') n.set('view', 'oocytes'); else n.delete('view'); setParams(n, { replace: true }); }}
      tabs={[
        { key: 'embryos', label: 'Embryos', count: embryos?.length, content: (
          <DataTable rows={L.ready ? embryos : undefined} rowKey={(e) => e.id} onRowClick={(e) => setParam('embryo', e.id)}
            columns={[
              { key: 'id', header: 'Embryo ID', label: 'Embryo ID', render: (e) => <span className="cell-with-av"><EmbryoGlyph day={latest(e)?.day ?? 0} stage={latest(e)?.stage} size={30} /><IdChip id={e.id} /></span>, sortValue: (e) => e.id, csv: (e) => e.id },
              { key: 'couple', header: 'Couple', label: 'Couple', render: (e) => (<div><div className="cell-title">{L.coupleName(e.coupleId)}</div><div className="cell-sub mono">{e.cycleId}</div></div>), sortValue: (e) => L.coupleName(e.coupleId) },
              { key: 'oocyte', header: 'Source oocyte', label: 'Source oocyte', render: (e) => <span className="mono subtle">{e.oocyteId}</span>, csv: (e) => e.oocyteId, hideOnMobile: true },
              { key: 'method', header: 'Method', label: 'Method', render: (e) => (e.fertilisationMethod === 'ICSI' ? <Term k="ICSI">ICSI</Term> : 'IVF'), sortValue: (e) => e.fertilisationMethod },
              { key: 'day', header: 'Latest day', label: 'Latest day', render: (e) => (latest(e) ? `Day ${latest(e).day}` : '—'), sortValue: (e) => latest(e)?.day ?? 0, align: 'right' },
              { key: 'stage', header: 'Stage', label: 'Stage', render: (e) => latest(e)?.stage ?? '—', csv: (e) => latest(e)?.stage ?? '' },
              { key: 'grade', header: 'Grade (embryologist)', label: 'Grade', render: (e) => { const g = [...e.observations].reverse().find((o) => o.grade)?.grade; return g ? <Badge tone="violet">{g}</Badge> : <span className="subtle">—</span>; }, csv: (e) => [...e.observations].reverse().find((o) => o.grade)?.grade ?? '' },
              { key: 'status', header: 'Status', label: 'Status', render: (e) => (<span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}><StatusBadge status={e.status} />{e.pendingDisposition && <span className="badge badge--warning">Authorisation pending</span>}</span>), sortValue: (e) => e.status },
            ]}
            searchText={(e) => `${e.id} ${e.cycleId} ${e.coupleId} ${e.oocyteId} ${L.coupleName(e.coupleId)}`}
            initialSearch={tab === 'embryos' ? q : ''}
            initialFilters={{ status: params.get('status') ?? '' }}
            filters={[{ key: 'status', label: 'Status', options: ['In Culture', 'Transferred', 'Frozen', 'Thawed', 'Discarded', 'Arrested'].map((s) => ({ value: s, label: s })), test: (e, v) => e.status === v }]}
            exportName="embryos" />
        ) },
        { key: 'oocytes', label: 'Oocytes', count: oocytes?.length, content: (
          <DataTable rows={L.ready ? oocytes : undefined} rowKey={(o) => o.id}
            columns={[
              { key: 'id', header: 'Oocyte ID', label: 'Oocyte ID', render: (o) => <IdChip id={o.id} />, sortValue: (o) => o.id },
              { key: 'couple', header: 'Couple', label: 'Couple', render: (o) => (<div><div className="cell-title">{L.coupleName(o.coupleId)}</div><div className="cell-sub mono">{o.cycleId}</div></div>), sortValue: (o) => L.coupleName(o.coupleId) },
              { key: 'date', header: 'Retrieved', label: 'Retrieved', render: (o) => fmtDate(o.retrievalDate), sortValue: (o) => o.retrievalDate },
              { key: 'mat', header: 'Maturity', label: 'Maturity', render: (o) => <Term k={o.maturity === 'Degenerated' ? 'Oocyte' : o.maturity}>{o.maturity}</Term>, sortValue: (o) => o.maturity },
              { key: 'method', header: 'Method', label: 'Method', render: (o) => o.fertilisationMethod ?? '—', csv: (o) => o.fertilisationMethod ?? '' },
              { key: 'result', header: 'Fertilisation', label: 'Fertilisation', render: (o) => (o.fertilisationResult ? <StatusBadge status={o.fertilisationResult === 'Pending' ? 'Pending' : o.fertilisationResult} /> : '—'), csv: (o) => o.fertilisationResult ?? '' },
              { key: 'disp', header: 'Disposition', label: 'Disposition', render: (o) => <span className="muted">{o.disposition ?? '—'}</span>, csv: (o) => o.disposition ?? '', hideOnMobile: true },
            ]}
            searchText={(o) => `${o.id} ${o.cycleId} ${o.coupleId} ${L.coupleName(o.coupleId)}`}
            initialSearch={tab === 'oocytes' ? q : ''}
            initialFilters={{ result: params.get('result') ?? '' }}
            filters={[
              { key: 'maturity', label: 'Maturity', options: ['GV', 'MI', 'MII', 'Degenerated'].map((s) => ({ value: s, label: s })), test: (o, v) => o.maturity === v },
              { key: 'result', label: 'Fertilisation', options: ['Pending', '2PN', '1PN', '3PN', '0PN', 'Degenerated'].map((s) => ({ value: s, label: s })), test: (o, v) => o.fertilisationResult === v },
            ]}
            exportName="oocytes" />
        ) },
      ]}
    >
      {fertOpen && pendingCycle && <FertilisationDrawer cycleId={pendingCycle} oocytes={pendingHere.filter((o) => o.cycleId === pendingCycle)} onClose={() => setFertOpen(false)} />}
      {openEmbryo && <EmbryoDrawer e={openEmbryo} onClose={() => setParam('embryo', null)} />}
    </ModulePage>
  );
}
