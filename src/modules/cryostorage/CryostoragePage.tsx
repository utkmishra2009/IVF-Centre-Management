import { useSearchParams } from 'react-router-dom';
import { Lock, TriangleAlert } from 'lucide-react';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { DataTable } from '../../components/data/DataTable';
import { ModulePage } from '../../components/data/Register';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { IdChip } from '../../components/ui/IdChip';
import { Term } from '../../components/ui/Term';
import { fmtDate, fmtDateTime } from '../../utils/format';
import type { CryostorageLocation } from '../../types/entities';

const loc = (l?: CryostorageLocation) => (l ? `${l.tankId} / C${l.canister} / G${l.goblet} / P${l.position}` : '—');

export function CryostoragePage() {
  const [params] = useSearchParams();
  const L = useLookups();
  const items = useLive(() => db.cryoItems.toArray(), []);
  const moves = useLive(() => db.cryoMovements.orderBy('at').reverse().toArray(), []);
  const tanks = useLive(() => db.cryoTanks.toArray(), []);
  return (
    <ModulePage
      module="cryostorage"
      description={<>Inventory of <Term k="Cryopreservation">cryopreserved</Term> embryos, oocytes and sperm by exact location: Centre → Laboratory → Tank → Canister → Goblet → Position. Stored material cannot be deleted — only moved or disposed with authorisation.</>}
      upcoming="Visual tank map, tank configuration and freeze / move / thaw entry forms"
      summary={items && tanks && (
        <div className="tanks" data-tour="summary">
          {tanks.map((t) => {
            const cap = t.canisters * t.gobletsPerCanister * t.positionsPerGoblet;
            const used = items.filter((i) => i.location.tankId === t.id && i.status === 'Stored').length;
            return (
              <div key={t.id} className={`tank ${t.status === 'Alert' ? 'is-alert' : ''}`}>
                <div className="tank__head"><strong>{t.name}</strong><StatusBadge status={t.status === 'Alert' ? 'Alert' : 'Active'} /></div>
                <div className="tank__meter" aria-label={`${used} of ${cap} positions used`}><span style={{ width: `${(used / cap) * 100}%` }} /></div>
                <span className="subtle" style={{ fontSize: 12 }}>{used} of {cap} positions · LN2 filled {fmtDate(t.lastLN2FillDate)}</span>
                {t.alertNote && <span className="tank__alert"><TriangleAlert size={14} aria-hidden /> {t.alertNote}</span>}
              </div>
            );
          })}
        </div>
      )}
      tabs={[
        { key: 'inv', label: 'Inventory', count: items?.length, content: (
          <DataTable rows={L.ready ? items : undefined} rowKey={(i) => i.id}
            columns={[
              { key: 'id', header: 'Cryo ID', label: 'Cryo ID', render: (i) => <IdChip id={i.id} />, sortValue: (i) => i.id },
              { key: 'type', header: 'Material', label: 'Material', render: (i) => <Badge tone={i.materialType === 'Embryo' ? 'violet' : i.materialType === 'Oocyte' ? 'teal' : 'info'}>{i.materialType}</Badge>, sortValue: (i) => i.materialType },
              { key: 'ids', header: 'Material IDs', label: 'Material IDs', render: (i) => <span className="mono" style={{ fontSize: 11.5 }}>{i.materialIds.join(', ')}</span>, csv: (i) => i.materialIds.join(' ') },
              { key: 'couple', header: 'Couple', label: 'Couple', render: (i) => (<div><div className="cell-title">{L.coupleName(i.coupleId)}</div><div className="cell-sub mono">{i.coupleId}</div></div>), sortValue: (i) => L.coupleName(i.coupleId) },
              { key: 'loc', header: 'Location', label: 'Location', render: (i) => <span className="mono">{loc(i.location)}</span>, sortValue: (i) => loc(i.location) },
              { key: 'device', header: 'Device', label: 'Device', render: (i) => <Term k="Cryotop">{i.device}</Term>, csv: (i) => i.device, hideOnMobile: true },
              { key: 'frozen', header: 'Frozen', label: 'Frozen on', render: (i) => fmtDate(i.frozenOn), sortValue: (i) => i.frozenOn },
              { key: 'valid', header: 'Storage valid till', label: 'Storage valid till', render: (i) => fmtDate(i.storageValidTill), sortValue: (i) => i.storageValidTill, hideOnMobile: true },
              { key: 'status', header: 'Status', label: 'Status', render: (i) => (<span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}><StatusBadge status={i.status} />{i.auditFlag && <span className="badge badge--warning" title={i.auditFlag}>Audit finding</span>}</span>), sortValue: (i) => i.status },
            ]}
            searchText={(i) => `${i.id} ${i.materialIds.join(' ')} ${i.coupleId} ${i.cycleId ?? ''} ${L.coupleName(i.coupleId)} ${loc(i.location)}`}
            initialSearch={params.get('q') ?? ''}
            initialFilters={{ flag: params.get('flag') ? 'yes' : '' }}
            filters={[
              { key: 'flag', label: 'Audit flag', options: [{ value: 'yes', label: 'Has open audit finding' }], test: (i) => !!i.auditFlag },
              { key: 'type', label: 'Material', options: ['Embryo', 'Oocyte', 'Sperm'].map((s) => ({ value: s, label: s })), test: (i, v) => i.materialType === v },
              { key: 'status', label: 'Status', options: ['Stored', 'Thawed', 'Transferred Out', 'Disposed'].map((s) => ({ value: s, label: s })), test: (i, v) => i.status === v },
              { key: 'tank', label: 'Tank', options: (tanks ?? []).map((t) => ({ value: t.id, label: t.name })), test: (i, v) => i.location.tankId === v },
            ]}
            toolbar={<span className="badge badge--outline"><Lock size={12} /> Delete disabled — audited dispositions only</span>}
            exportName="cryostorage-inventory" />
        ) },
        { key: 'moves', label: 'Movement history', count: moves?.length, content: (
          <DataTable rows={L.ready ? moves : undefined} rowKey={(m) => m.id}
            columns={[
              { key: 'at', header: 'When', label: 'When', render: (m) => fmtDateTime(m.at), sortValue: (m) => m.at },
              { key: 'item', header: 'Cryo ID', label: 'Cryo ID', render: (m) => <IdChip id={m.itemId} />, sortValue: (m) => m.itemId },
              { key: 'action', header: 'Action', label: 'Action', render: (m) => <Badge tone={m.action === 'Thaw' ? 'violet' : m.action === 'Freeze' ? 'info' : 'neutral'}>{m.action}</Badge>, sortValue: (m) => m.action },
              { key: 'from', header: 'From', label: 'From', render: (m) => <span className="mono">{loc(m.from)}</span>, csv: (m) => loc(m.from) },
              { key: 'to', header: 'To', label: 'To', render: (m) => <span className="mono">{loc(m.to)}</span>, csv: (m) => loc(m.to) },
              { key: 'by', header: 'By / witness', label: 'By / witness', render: (m) => `${L.userName(m.byUserId)}${m.witnessId ? ` · W: ${L.userName(m.witnessId)}` : ''}`, csv: (m) => L.userName(m.byUserId) },
              { key: 'reason', header: 'Reason', label: 'Reason', render: (m) => <span className="muted">{m.reason}</span>, csv: (m) => m.reason, hideOnMobile: true },
            ]}
            searchText={(m) => `${m.itemId} ${m.action} ${m.reason}`}
            exportName="cryostorage-movements" />
        ) },
      ]}
    />
  );
}
