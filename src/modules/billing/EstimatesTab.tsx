import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { FilePlus2 } from 'lucide-react';
import { DataTable } from '../../components/data/DataTable';
import { StatusBadge } from '../../components/ui/Badge';
import { useLookups } from '../../hooks/useLookups';
import { useLive } from '../../hooks/useLive';
import { useSession } from '../../store/session';
import { db } from '../../data/db';
import { calcEstimate } from '../../services/billing/calc';
import { effectiveEstimateStatus } from '../../services/billing/estimates';
import { diffDays, fmtDate, todayIST } from '../../utils/format';
import { money } from './shared';

export function EstimatesTab({ onOpen }: { onOpen: (id: string) => void }) {
  const L = useLookups();
  const { can } = useSession();
  const data = useLive(async () => ({ es: await db.estimates.toArray(), services: await db.services.toArray() }), []);
  const rows = useMemo(() => {
    if (!data) return undefined;
    const cat = new Map(data.services.map((s) => [s.code, s.category as string]));
    return data.es.map((e) => ({ ...e, st: effectiveEstimateStatus(e), total: calcEstimate(e, (c) => cat.get(c) ?? 'Additional').total }));
  }, [data]);
  const today = todayIST();
  const a = useMemo(() => {
    const r = (rows ?? []).filter((e) => e.st !== 'Revised');
    const issued = r.filter((e) => e.st !== 'Draft' && e.st !== 'Cancelled');
    const accepted = issued.filter((e) => e.st === 'Accepted' || e.st === 'Converted to Invoice');
    const converted = issued.filter((e) => e.st === 'Converted to Invoice');
    return {
      issued: issued.length,
      acceptance: issued.length ? Math.round((accepted.length / issued.length) * 100) : 0,
      conversion: accepted.length ? Math.round((converted.length / accepted.length) * 100) : 0,
      avg: issued.length ? issued.reduce((s, e) => s + e.total, 0) / issued.length : 0,
      pipeline: r.filter((e) => e.st === 'Accepted').reduce((s, e) => s + e.total, 0),
      shared: r.filter((e) => e.st === 'Shared' || (e.sharedVia?.length ?? 0) > 0).length,
      rejected: r.filter((e) => e.st === 'Rejected').length,
      expired: r.filter((e) => e.st === 'Expired').length,
      converted: converted.length,
      estimatedValue: issued.reduce((s, e) => s + e.total, 0),
      expiring: r.filter((e) => ['Generated', 'Shared', 'Pending Discussion'].includes(e.st) && e.validTill && diffDays(e.validTill, today) <= 7).length,
    };
  }, [rows, today]);
  return (
    <div className="stack">
      <div className="bill-kpis" data-tour="estimate-analytics">
        <div className="bill-kpi"><span>Estimates issued</span><span className="bill-kpi__v">{a.issued}</span><span className="bill-kpi__s">{a.shared} shared · {a.rejected} rejected · {a.expired} expired · {a.converted} converted</span></div>
        <div className="bill-kpi bill-kpi--ok"><span>Acceptance rate</span><span className="bill-kpi__v">{a.acceptance}%</span><span className="bill-kpi__s">{a.conversion}% of accepted converted</span></div>
        <div className="bill-kpi"><span>Average estimate</span><span className="bill-kpi__v">{money(Math.round(a.avg))}</span><span className="bill-kpi__s">estimated value {money(Math.round(a.estimatedValue))} — not revenue · accepted, not invoiced {money(a.pipeline)}</span></div>
        <div className={`bill-kpi ${a.expiring ? 'bill-kpi--warn' : ''}`}><span>Expiring ≤ 7 days</span><span className="bill-kpi__v">{a.expiring}</span><span className="bill-kpi__s">follow up or revise</span></div>
      </div>
      <DataTable rows={L.ready ? rows : undefined} rowKey={(e) => e.id} onRowClick={(e) => onOpen(e.id)} exportName="estimates" emptyTitle="No estimates"
        searchText={(e) => `${e.id} ${e.coupleId} ${e.cycleId ?? ''} ${L.coupleName(e.coupleId)} ${e.treatmentType}`}
        toolbar={<Link to="/billing/estimates/new" className={`btn btn--sm btn--primary ${can('billing.invoice') ? '' : 'is-disabled'}`} onClick={(x) => !can('billing.invoice') && x.preventDefault()} title={can('billing.invoice') ? undefined : 'Billing role required'} data-tour="btn-new-estimate"><FilePlus2 aria-hidden /> New estimate</Link>}
        filters={[
          { key: 'st', label: 'Status', options: ['Draft', 'Generated', 'Shared', 'Pending Discussion', 'Accepted', 'Rejected', 'Expired', 'Revised', 'Converted to Invoice', 'Cancelled'].map((s) => ({ value: s, label: s })), test: (e, v) => e.st === v },
          { key: 't', label: 'Treatment', options: Array.from(new Set((rows ?? []).map((e) => e.treatmentType))).map((t) => ({ value: t, label: t })), test: (e, v) => e.treatmentType === v },
          { key: 'doc', label: 'Doctor', options: Array.from(new Set((rows ?? []).map((e) => e.doctorId))).map((d) => ({ value: d, label: L.userName(d) })), test: (e, v) => e.doctorId === v },
          { key: 'by', label: 'Created by', options: Array.from(new Set((rows ?? []).map((e) => e.createdById))).map((d) => ({ value: d, label: L.userName(d) })), test: (e, v) => e.createdById === v },
          { key: 'm', label: 'Method', options: [{ value: 'Package', label: 'Package' }, { value: 'Itemised', label: 'Itemised' }], test: (e, v) => e.method === v },
        ]}
        columns={[
          { key: 'id', header: 'Estimate', render: (e) => <div><div className="mono cell-title">{e.id}</div><div className="cell-sub">v{e.version}{e.rootId !== e.id ? ` of ${e.rootId}` : ''}</div></div>, sortValue: (e) => e.id },
          { key: 'c', header: 'Couple', render: (e) => <div><div className="cell-title">{L.coupleName(e.coupleId)}</div><div className="cell-sub mono">{e.coupleId} · {L.patients.get(L.couples.get(e.coupleId)?.femaleId ?? '')?.uhid}{e.cycleId ? ` · ${e.cycleId}` : ''}</div></div>, sortValue: (e) => L.coupleName(e.coupleId) },
          { key: 't', header: 'Treatment', render: (e) => <div><div>{e.treatmentType}</div><div className="cell-sub">{e.method}</div></div>, sortValue: (e) => e.treatmentType },
          { key: 'd', header: 'Date', render: (e) => fmtDate(e.generatedAt ?? e.createdAt), sortValue: (e) => e.generatedAt ?? e.createdAt, hideOnMobile: true },
          { key: 'v', header: 'Valid till', render: (e) => (e.validTill ? fmtDate(e.validTill) : '—'), sortValue: (e) => e.validTill ?? '', hideOnMobile: true },
          { key: 'by', header: 'Created by', render: (e) => <span style={{ fontSize: 12 }}>{L.userName(e.createdById)}</span>, sortValue: (e) => L.userName(e.createdById), hideOnMobile: true },
          { key: 'a', header: 'Expected', render: (e) => <span className="money">{money(e.total)}</span>, sortValue: (e) => e.total, align: 'right' },
          { key: 's', header: 'Status', render: (e) => <StatusBadge status={e.st} size="sm" />, sortValue: (e) => e.st },
        ]} />
    </div>
  );
}
