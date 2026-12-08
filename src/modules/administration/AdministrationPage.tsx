import { ConfigPanel } from './ConfigPanel';
import { useMemo, useState } from 'react';
import { Check, Minus, Plus, Save } from 'lucide-react';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { DataTable } from '../../components/data/DataTable';
import { ModulePage } from '../../components/data/Register';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { IdChip } from '../../components/ui/IdChip';
import { ROLES, ROLE_BY_ID, MASTER_LABELS } from '../../data/reference';
import { ACTION_LABELS, ROLE_ACCESS, type Action } from '../../config/permissions';
import { NAV_ITEMS } from '../../config/navigation';
import { fmtDateTime } from '../../utils/format';
import { createRecord, updateRecord } from '../../services/repository';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import type { MasterItem, MasterKey } from '../../types/entities';

function MastersEditor() {
  const { can } = useSession();
  const toast = useToast();
  const editable = can('admin.masters');
  const masters = useLive(() => db.masters.toArray(), []);
  const [key, setKey] = useState<MasterKey>('protocols');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [newLabel, setNewLabel] = useState('');
  const [newCode, setNewCode] = useState('');
  const items = useMemo(() => (masters ?? []).filter((m) => m.master === key).sort((a, b) => a.order - b.order), [masters, key]);

  const save = async (m: MasterItem) => {
    const label = draft[m.id]?.trim();
    if (!label) return toast.error('Label is required');
    await updateRecord<MasterItem>('masters', m.id, { label }, 'Master', `${MASTER_LABELS[m.master]}: "${m.label}" renamed to "${label}"`);
    setDraft((d) => { const n = { ...d }; delete n[m.id]; return n; });
    toast.success('Master value updated', `${MASTER_LABELS[m.master]} · ${m.code}`);
  };
  const toggle = async (m: MasterItem) => {
    await updateRecord<MasterItem>('masters', m.id, { active: !m.active }, 'Master', `${m.code} ${m.active ? 'deactivated' : 'activated'}`);
    toast.info(m.active ? 'Value deactivated' : 'Value activated', 'Existing records keep their value; only new entries are affected.');
  };
  const add = async () => {
    const code = newCode.trim().toUpperCase();
    const label = newLabel.trim();
    if (code.length < 2 || label.length < 3) return toast.error('Enter a code (2+ chars) and label (3+ chars)');
    if (items.some((i) => i.code === code)) return toast.error('Duplicate code', `${code} already exists in ${MASTER_LABELS[key]}`);
    await createRecord<MasterItem>('masters', { id: `MST-${key}-${code}`, master: key, code, label, active: true, order: Date.now() }, 'Master', `Added ${code} to ${MASTER_LABELS[key]}`);
    setNewCode(''); setNewLabel('');
    toast.success('Master value added', `${label} is now available in ${MASTER_LABELS[key]}`);
  };

  return (
    <div className="masters">
      <nav className="masters__nav" aria-label="Masters">
        {(Object.keys(MASTER_LABELS) as MasterKey[]).map((k) => (
          <button key={k} type="button" aria-current={k === key} onClick={() => setKey(k)}>
            {MASTER_LABELS[k]} <span className="subtle">{(masters ?? []).filter((m) => m.master === k).length}</span>
          </button>
        ))}
      </nav>
      <section className="card">
        <div className="card__head"><h2>{MASTER_LABELS[key]}</h2>{!editable && <Badge>View only for your role</Badge>}</div>
        <div className="card__body--flush">
          <table className="table">
            <thead><tr><th>Code</th><th>Label</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
            <tbody>
              {items.map((m) => (
                <tr key={m.id}>
                  <td data-label="Code"><span className="mono">{m.code}</span></td>
                  <td data-label="Label">
                    {editable ? <input className="input input--sm" value={draft[m.id] ?? m.label} onChange={(e) => setDraft((d) => ({ ...d, [m.id]: e.target.value }))} aria-label={`Label for ${m.code}`} /> : m.label}
                  </td>
                  <td data-label="Status"><StatusBadge status={m.active ? 'Active' : 'Inactive'} /></td>
                  <td data-label="" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {editable && (<>
                      <button type="button" className="btn btn--sm" disabled={draft[m.id] === undefined || draft[m.id] === m.label} onClick={() => save(m)}><Save aria-hidden /> Save</button>{' '}
                      <button type="button" className="btn btn--sm btn--ghost" onClick={() => toggle(m)}>{m.active ? 'Deactivate' : 'Activate'}</button>
                    </>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {editable && (
          <div className="card__foot" style={{ justifyContent: 'flex-start', flexWrap: 'wrap' }}>
            <input className="input input--sm" style={{ width: 110 }} placeholder="Code" value={newCode} onChange={(e) => setNewCode(e.target.value)} aria-label="New code" />
            <input className="input input--sm" style={{ flex: '1 1 220px', width: 'auto' }} placeholder="Label" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} aria-label="New label" />
            <button type="button" className="btn btn--sm btn--primary" onClick={add}><Plus aria-hidden /> Add value</button>
          </div>
        )}
      </section>
    </div>
  );
}

export function AdministrationPage() {
  const users = useLive(() => db.users.toArray(), []);
  const audit = useLive(() => db.audit.orderBy('at').reverse().limit(500).toArray(), []);
  const actions = Object.keys(ACTION_LABELS) as Action[];
  return (
    <ModulePage
      module="administration"
      description="Users, demo roles and permissions, configurable masters and the audit trail. Role enforcement here is a browser simulation — not production-grade security."
      tabs={[
        { key: 'config', label: 'Configuration', content: <ConfigPanel /> },
        { key: 'masters', label: 'Masters', content: <MastersEditor /> },
        { key: 'roles', label: 'Roles & permissions', content: (
          <div className="stack">
            <div className="callout callout--warning"><span>Demonstration permission matrix. In production, permissions must be enforced by the server.</span></div>
            <div className="dt__scroll" style={{ maxHeight: 560 }} data-tour="table-perm">
              <table className="table perm-table">
                <thead><tr><th>Module / action</th>{ROLES.map((r) => <th key={r.id} style={{ textAlign: 'center' }}>{r.short}</th>)}</tr></thead>
                <tbody>
                  {NAV_ITEMS.map((n) => (
                    <tr key={n.key}><td data-label="Module"><strong>{n.label}</strong></td>{ROLES.map((r) => { const a = ROLE_ACCESS[r.id].modules[n.key]; return <td key={r.id} data-label={r.short} style={{ textAlign: 'center' }}>{a ? <Badge tone={a === 'full' ? 'teal' : 'neutral'}>{a}</Badge> : <Minus size={14} className="subtle" style={{ display: 'inline' }} aria-label="No access" />}</td>; })}</tr>
                  ))}
                  {actions.map((a) => (
                    <tr key={a}><td data-label="Action" className="muted">{ACTION_LABELS[a]}</td>{ROLES.map((r) => <td key={r.id} data-label={r.short} style={{ textAlign: 'center' }}>{ROLE_ACCESS[r.id].actions.includes(a) ? <Check size={15} style={{ display: 'inline', color: 'var(--c-accent)' }} aria-label="Allowed" /> : <Minus size={14} className="subtle" style={{ display: 'inline' }} aria-label="Not allowed" />}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) },
        { key: 'users', label: 'Users', count: users?.length, content: (
          <DataTable rows={users} rowKey={(u) => u.id}
            columns={[
              { key: 'id', header: 'User ID', label: 'User ID', render: (u) => <IdChip id={u.id} />, sortValue: (u) => u.id },
              { key: 'name', header: 'Name', label: 'Name', render: (u) => (<div><div className="cell-title">{u.name}</div><div className="cell-sub">{u.title}</div></div>), sortValue: (u) => u.name },
              { key: 'username', header: 'Username', label: 'Username', render: (u) => <span className="mono">{u.username}</span>, sortValue: (u) => u.username },
              { key: 'role', header: 'Role', label: 'Role', render: (u) => <Badge tone="navy">{ROLE_BY_ID[u.roleId].name}</Badge>, sortValue: (u) => u.roleId },
              { key: 'dept', header: 'Department', label: 'Department', render: (u) => u.department, sortValue: (u) => u.department },
              { key: 'branch', header: 'Branch', label: 'Branch', render: (u) => <span className="mono">{u.branchId}</span>, sortValue: (u) => u.branchId },
              { key: 'status', header: 'Status', label: 'Status', render: (u) => <StatusBadge status={u.active ? 'Active' : 'Inactive'} />, sortValue: (u) => String(u.active) },
            ]}
            searchText={(u) => `${u.name} ${u.username} ${u.roleId} ${u.department}`}
            filters={[{ key: 'role', label: 'Role', options: ROLES.map((r) => ({ value: r.id, label: r.name })), test: (u, v) => u.roleId === v }]}
            exportName="users" />
        ) },
        { key: 'audit', label: 'Audit log', count: audit?.length, content: (
          <DataTable rows={audit} rowKey={(a) => a.id} pageSize={20}
            columns={[
              { key: 'at', header: 'When', label: 'When', render: (a) => fmtDateTime(a.at), sortValue: (a) => a.at },
              { key: 'user', header: 'User', label: 'User', render: (a) => (<div><div className="cell-title">{users?.find((u) => u.id === a.userId)?.name ?? a.userId}</div><div className="cell-sub">{ROLE_BY_ID[a.roleId]?.name}</div></div>), csv: (a) => a.userId },
              { key: 'entity', header: 'Entity', label: 'Entity', render: (a) => (<div><div>{a.entity}</div><div className="cell-sub mono">{a.entityId}</div></div>), sortValue: (a) => a.entity },
              { key: 'action', header: 'Action', label: 'Action', render: (a) => <Badge tone="outline">{a.action}</Badge>, sortValue: (a) => a.action },
              { key: 'summary', header: 'Summary', label: 'Summary', render: (a) => <span className="muted">{a.summary}</span>, csv: (a) => a.summary },
            ]}
            searchText={(a) => `${a.entity} ${a.entityId} ${a.action} ${a.summary} ${a.userId}`}
            filters={[{ key: 'entity', label: 'Entity', options: Array.from(new Set((audit ?? []).map((a) => a.entity))).map((e) => ({ value: e, label: e })), test: (a, v) => a.entity === v }]}
            exportName="audit-log" />
        ) },
      ]}
    />
  );
}
