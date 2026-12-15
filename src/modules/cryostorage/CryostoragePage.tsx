import { PrintLink } from '../../components/ui/PrintLink';
import { useSearchParams } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { AlarmsPanel, Ln2Panel, RenewalsPanel, TankMap } from './TankViews';
import { useConfig } from '../../services/config';
import { maintenanceStatus } from '../../services/lab';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { DataTable } from '../../components/data/DataTable';
import { ModulePage } from '../../components/data/Register';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { IdChip } from '../../components/ui/IdChip';
import { Term } from '../../components/ui/Term';
import { addDays, fmtDate, fmtDateTime, todayIST } from '../../utils/format';
import type { CryostorageLocation } from '../../types/entities';

const loc = (l?: CryostorageLocation) => (l ? `${l.tankId} / C${l.canister} / G${l.goblet} / P${l.position}` : '—');

export function CryostoragePage() {
  const [params] = useSearchParams();
  const cfg = useConfig();
  const alarms = useLive(() => db.tankAlarms.toArray(), []);
  const maint = useLive(() => db.tankMaintenance.toArray(), []);
  const L = useLookups();
  const items = useLive(() => db.cryoItems.toArray(), []);
  const moves = useLive(() => db.cryoMovements.orderBy('at').reverse().toArray(), []);
  const tanks = useLive(() => db.cryoTanks.toArray(), []);
  const soon = addDays(todayIST(), cfg.lab.renewalReminderDays);
  const renewals = items?.filter((i) => i.status === 'Stored' && i.storageValidTill <= soon).length ?? 0;
  return (
    <ModulePage
      module="cryostorage"
      actions={<PrintLink kind="cryo" id="all" className="btn">Inventory report</PrintLink>}
      description={<>Inventory of <Term k="Cryopreservation">cryopreserved</Term> embryos, oocytes and sperm by exact location: Centre → Laboratory → Tank → Canister → Goblet → Position. Stored material cannot be deleted — only moved or disposed with authorisation.</>}
      tabs={[
        { key: 'map', label: 'Tank map', content: tanks && items && alarms && maint ? <TankMap key={params.get('tank') ?? ''} tanks={tanks} items={items} alarms={alarms} maint={maint} initialTank={params.get('tank')} /> : null },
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
        { key: 'ln2', label: 'LN2 log', content: tanks ? <Ln2Panel tanks={tanks} /> : null },
        { key: 'alarms', label: 'Alarms & maintenance', count: (alarms?.filter((a) => a.status !== 'Resolved').length || 0) + (maint?.filter((m) => maintenanceStatus(m) === 'Overdue').length || 0) || undefined, content: tanks ? <AlarmsPanel tanks={tanks} /> : null },
        { key: 'renewals', label: 'Renewals', count: renewals || undefined, content: <RenewalsPanel /> },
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
