import { useMemo, useState } from 'react';
import { Drawer } from '../../components/ui/Overlay';
import { KV } from '../../components/ui/Misc';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { signConsent, verifyConsent } from '../../services/workflows';
import type { Consent } from '../../types/entities';
import { useSearchParams } from 'react-router-dom';
import { CalendarClock, FileWarning, ShieldCheck } from 'lucide-react';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { DataTable } from '../../components/data/DataTable';
import { ModulePage } from '../../components/data/Register';
import { Badge, StatusBadge, TypeTag } from '../../components/ui/Badge';
import { IdChip } from '../../components/ui/IdChip';
import { Term } from '../../components/ui/Term';
import { diffDays, fmtDate, todayIST } from '../../utils/format';

function ConsentDrawer({ c, typeName, onClose }: { c: Consent; typeName: string; onClose: () => void }) {
  const L = useLookups();
  const { can } = useSession();
  const toast = useToast();
  const couple = L.couples.get(c.coupleId);
  const [witness, setWitness] = useState('');
  const run = async (fn: () => Promise<void>, ok: string) => {
    try {
      await fn();
      toast.success(ok, c.id);
    } catch (e) {
      toast.error('Not saved', e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <Drawer title={typeName} subtitle={<span className="mono">{c.id} · {c.coupleId}{c.cycleId ? ` · ${c.cycleId}` : ''}</span>} onClose={onClose}>
      <div className="stack">
        <span className="demo-tag" style={{ justifySelf: 'start' }}>Demo template – requires legal validation</span>
        <KV items={[['Status', <StatusBadge status={c.status} key="s" />], ['Couple', L.coupleName(c.coupleId)], ['Linked procedure', c.procedureId ?? '—'], ['Signatories', c.signatories.join(', ') || '—'], ['Witness', c.witnessName || '—'], ['Signed', fmtDate(c.signedOn)], ['Verified by', c.verifiedById ? `${L.userName(c.verifiedById)} · ${fmtDate(c.verifiedOn)}` : '—'], ['Review / expiry', fmtDate(c.expiresOn)], ['Document', c.documentName ?? '—']]} />
        {c.status === 'Pending' && can('consent.record') && couple && (
          <form className="card" onSubmit={(e) => { e.preventDefault(); void run(() => signConsent(c.id, [L.patientName(couple.femaleId), L.patientName(couple.maleId)], witness), 'Consent signed'); }}>
            <div className="card__body stack">
              <p className="muted">Record that both partners have signed the (demo) form in the presence of a witness.</p>
              <label className="field"><span className="field__label">Witness name <span className="field__req">*</span></span><input className="input" value={witness} onChange={(e) => setWitness(e.target.value)} /></label>
              <button type="submit" className="btn btn--primary" style={{ justifySelf: 'start' }} disabled={witness.trim().length < 3}>Record signatures</button>
            </div>
          </form>
        )}
        {c.status === 'Signed' && (can('consent.verify') ? (
          <button type="button" className="btn btn--primary" data-tour="btn-verify-consent" style={{ justifySelf: 'start' }} onClick={() => run(() => verifyConsent(c.id), 'Consent verified')}>
            <ShieldCheck aria-hidden /> Verify consent
          </button>
        ) : <div className="callout callout--warning">Signed — awaiting verification by a clinician.</div>)}
      </div>
    </Drawer>
  );
}

export function CompliancePage() {
  const [params, setParams] = useSearchParams();
  const L = useLookups();
  const consents = useLive(() => db.consents.toArray(), []);
  const types = useLive(() => db.consentTypes.toArray(), []);
  const tasks = useLive(() => db.complianceTasks.toArray(), []);
  const branches = useLive(() => db.branches.toArray(), []);
  const typeName = useMemo(() => new Map((types ?? []).map((t) => [t.id, t.name])), [types]);
  const today = todayIST();
  const statusParam = params.get('status') ?? '';
  const openC = consents?.find((c) => c.id === params.get('consent'));
  const setOpen = (id: string | null) => { const n = new URLSearchParams(params); if (id) n.set('consent', id); else n.delete('consent'); setParams(n, { replace: true }); };
  return (
    <ModulePage
      module="compliance"
      description={<>Consent records linked to couples, cycles and procedures, plus the centre’s regulatory dashboard. Designed with the <Term k="ART">ART Act</Term> and ART Rules as references — templates are <strong>DEMO – REQUIRES LEGAL VALIDATION</strong>.</>}
      upcoming="Template editor, document upload and renewal reminders"
      summary={
        <div className="grid grid--2" style={{ marginBottom: 16 }}>
          {(branches ?? []).map((b) => {
            const days = diffDays(b.artCertificateValidTill, today);
            return (
              <section key={b.id} className="card reg-card">
                <div className="card__body" style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                  <span className="reg-card__icon" data-warn={days < 90}><CalendarClock aria-hidden /></span>
                  <div style={{ display: 'grid', gap: 2, minWidth: 0 }}>
                    <strong>{b.name}</strong>
                    <span className="mono subtle" style={{ fontSize: 12 }}>ART registration {b.artRegistrationNo}</span>
                    <span style={{ fontSize: 13 }}>Certificate valid till <strong>{fmtDate(b.artCertificateValidTill)}</strong> · {days} days</span>
                    {days < 90 && <Badge tone="warning">Renewal reminder — under 90 days</Badge>}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      }
      tabs={[
        { key: 'consents', label: 'Consents', count: consents?.length, content: (
          <DataTable rows={L.ready && types ? consents : undefined} rowKey={(c) => c.id} onRowClick={(c) => setOpen(c.id)}
            columns={[
              { key: 'id', header: 'Consent ID', label: 'Consent ID', render: (c) => <IdChip id={c.id} />, sortValue: (c) => c.id },
              { key: 'type', header: 'Consent type', label: 'Consent type', render: (c) => (<div><div className="cell-title">{typeName.get(c.consentTypeId)}</div><div className="cell-sub"><span className="demo-tag" style={{ height: 16, fontSize: 9 }}>Demo – requires legal validation</span></div></div>), sortValue: (c) => typeName.get(c.consentTypeId) ?? '' },
              { key: 'couple', header: 'Couple', label: 'Couple', render: (c) => (<div><div className="cell-title">{L.coupleName(c.coupleId)}</div><div className="cell-sub mono">{c.coupleId}</div></div>), sortValue: (c) => L.coupleName(c.coupleId) },
              { key: 'link', header: 'Linked to', label: 'Linked to', render: (c) => <span className="mono subtle">{c.procedureId ?? c.cycleId ?? 'Couple'}</span>, csv: (c) => c.procedureId ?? c.cycleId ?? 'Couple' },
              { key: 'signed', header: 'Signed', label: 'Signed', render: (c) => fmtDate(c.signedOn), sortValue: (c) => c.signedOn ?? '' },
              { key: 'verified', header: 'Verified by', label: 'Verified by', render: (c) => (c.verifiedById ? L.userName(c.verifiedById) : '—'), csv: (c) => L.userName(c.verifiedById), hideOnMobile: true },
              { key: 'expiry', header: 'Review / expiry', label: 'Review / expiry', render: (c) => fmtDate(c.expiresOn), sortValue: (c) => c.expiresOn ?? '', hideOnMobile: true },
              { key: 'status', header: 'Status', label: 'Status', render: (c) => <StatusBadge status={c.status} />, sortValue: (c) => c.status },
            ]}
            searchText={(c) => `${c.id} ${c.coupleId} ${c.cycleId ?? ''} ${c.procedureId ?? ''} ${L.coupleName(c.coupleId)} ${typeName.get(c.consentTypeId)}`}
            initialSearch={params.get('q') ?? params.get('couple') ?? ''}
            initialFilters={{ status: statusParam }}
            filters={[
              { key: 'status', label: 'Status', options: [{ value: 'pending', label: 'Pending or unverified' }, ...['Pending', 'Signed', 'Verified', 'Expired', 'Withdrawn'].map((s) => ({ value: s, label: s }))], test: (c, v) => (v === 'pending' ? c.status === 'Pending' || c.status === 'Signed' : c.status === v) },
              { key: 'type', label: 'Type', options: (types ?? []).map((t) => ({ value: t.id, label: t.name })), test: (c, v) => c.consentTypeId === v },
            ]}
            exportName="consents" />
        ) },
        { key: 'tasks', label: 'Regulatory tasks', count: tasks?.length, content: (
          <DataTable rows={L.ready ? tasks : undefined} rowKey={(t) => t.id}
            columns={[
              { key: 'title', header: 'Task', label: 'Task', render: (t) => (<div><div className="cell-title">{t.title}</div><div className="cell-sub">{t.note}</div></div>), sortValue: (t) => t.title },
              { key: 'cat', header: 'Category', label: 'Category', render: (t) => <Badge tone="outline">{t.category}</Badge>, sortValue: (t) => t.category },
              { key: 'owner', header: 'Owner', label: 'Owner', render: (t) => L.userName(t.ownerId), csv: (t) => L.userName(t.ownerId) },
              { key: 'due', header: 'Due', label: 'Due', render: (t) => <span style={{ color: t.status !== 'Done' && t.dueDate < today ? 'var(--c-danger-700)' : undefined }}>{fmtDate(t.dueDate)}</span>, sortValue: (t) => t.dueDate },
              { key: 'status', header: 'Status', label: 'Status', render: (t) => <StatusBadge status={t.status} />, sortValue: (t) => t.status },
            ]}
            exportName="compliance-tasks" />
        ) },
        { key: 'templates', label: 'Consent templates', count: types?.length, content: (
          <div className="grid grid--2">
            {(types ?? []).map((t) => (
              <section key={t.id} className="card">
                <div className="card__head"><h2>{t.name}</h2><span className="demo-tag">Demo – requires legal validation</span></div>
                <div className="card__body" style={{ display: 'grid', gap: 8 }}>
                  <p className="muted">{t.description}</p>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <Badge tone="outline">Applies to: {t.appliesTo}</Badge>
                    {t.validityMonths && <Badge tone="outline">Review every {t.validityMonths} months</Badge>}
                    {t.procedureTypes.map((p) => <TypeTag key={p} type={p} />)}
                  </div>
                  <p className="subtle" style={{ fontSize: 12, display: 'flex', gap: 6 }}><FileWarning size={14} /> Not a statutory form. Must be validated by legal counsel before use.</p>
                </div>
              </section>
            ))}
          </div>
        ) },
      ]}
    >
      {openC && <ConsentDrawer c={openC} typeName={typeName.get(openC.consentTypeId) ?? openC.consentTypeId} onClose={() => setOpen(null)} />}
    </ModulePage>
  );
}
