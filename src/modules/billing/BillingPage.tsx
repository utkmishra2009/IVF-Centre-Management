import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { FilePlus2, PackagePlus, ReceiptText, Wallet } from 'lucide-react';
import { DataTable } from '../../components/data/DataTable';
import { ModulePage } from '../../components/data/Register';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { IdChip } from '../../components/ui/IdChip';
import { useLookups } from '../../hooks/useLookups';
import { useLive } from '../../hooks/useLive';
import { useSession } from '../../store/session';
import { db } from '../../data/db';
import { effectiveStatus, utilisationOf } from '../../services/billing/packages';
import { addDays, fmtDate, fmtINRShort, todayIST } from '../../utils/format';
import { InvoiceDrawer } from './InvoiceDrawer';
import { AssignmentDrawer, AssignPackageDrawer, PackagesTab } from './Packages';
import { AdvanceDialog, AdvancesTab, NewInvoiceDrawer, RefundsTab, ServicesTab } from './Panels';
import { EstimatesTab } from './EstimatesTab';
import { money, useMoney } from './shared';
import type { Invoice } from '../../types/entities';

const TABS = ['invoices', 'payments', 'advances', 'refunds', 'packages', 'estimates', 'services'] as const;
type Tab = (typeof TABS)[number];
const PERIOD_LIST: [string, string][] = [['today', 'Today'], ['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['all', 'All time']];
const PERIODS: Record<string, string> = Object.fromEntries(PERIOD_LIST);
const label = (s: Invoice['status']) => (s === 'Issued' ? 'Pending Payment' : s);

export function BillingPage() {
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const L = useLookups();
  const { can } = useSession();
  const m = useMoney();
  const [dlg, setDlg] = useState<null | 'invoice' | 'assign' | 'advance'>(null);
  const [period, setPeriod] = useState('all');
  const today = todayIST();
  const view = params.get('view');
  const tab: Tab = TABS.includes(view as Tab) ? (view as Tab) : 'invoices';
  const set = (k: Record<string, string | null>) => { const n = new URLSearchParams(params); for (const [a, b] of Object.entries(k)) if (!b) n.delete(a); else n.set(a, b); setParams(n, { replace: true }); };
  const util = useLive(async () => {
    const as = (await db.packageAssignments.toArray()).filter((a) => effectiveStatus(a) === 'Active');
    const pcts = await Promise.all(as.map(async (a) => (await utilisationOf(a)).pct));
    return { n: as.length, avg: pcts.length ? Math.round(pcts.reduce((x, y) => x + y, 0) / pcts.length) : 0, expiring: as.filter((a) => a.validTill <= addDays(today, 14)).length };
  }, [m]);
  const from = period === 'all' ? '0000' : period === 'today' ? today : addDays(today, -Number(period));
  const k = useMemo(() => {
    if (!m) return null;
    const inv = m.invoices.filter((i) => i.status !== 'Cancelled' && i.status !== 'Draft');
    const inP = inv.filter((i) => i.date >= from);
    const sum = (xs: Invoice[], f: (c: ReturnType<NonNullable<typeof m>['of']>) => number) => xs.reduce((a, i) => a + f(m.of(i)), 0);
    const collected = m.payments.filter((p) => p.date >= from && p.amount > 0).reduce((a, p) => a + p.amount, 0) - m.refunds.filter((r) => r.status === 'Processed' && (r.processedAt ?? '').slice(0, 10) >= from).reduce((a, r) => a + r.amount, 0) + m.payments.filter((p) => p.date >= from && p.amount < 0).reduce((a, p) => a + p.amount, 0);
    const todayCollected = m.payments.filter((p) => p.date === today && p.amount > 0).reduce((a, p) => a + p.amount, 0);
    const rp = m.refunds.filter((r) => r.status === 'Pending Approval' || r.status === 'Approved');
    return {
      todayCollected, collected,
      billed: sum(inP, (c) => c.grand),
      outstanding: sum(inv, (c) => c.outstanding),
      pending: inv.filter((i) => i.status === 'Issued' || i.status === 'Overdue').length,
      overdue: inv.filter((i) => i.status === 'Overdue').length,
      partial: inv.filter((i) => i.status === 'Partially Paid').length,
      paid: inP.filter((i) => i.status === 'Paid').length,
      refunds: rp.length, refundAmt: rp.reduce((a, r) => a + r.amount, 0),
      discounts: m.invoices.filter((i) => i.pendingDiscount).length,
    };
  }, [m, from, today]);
  const rows = useMemo(() => (m ? m.invoices.filter((i) => i.date >= from) : undefined), [m, from]);
  const statusFilter = params.get('status') ?? (view === 'dues' ? 'dues' : '');
  const kpi = (key: string, title: string, value: string | number, sub: string, cls = '', onClick?: () => void) => (
    <button type="button" className={`bill-kpi ${cls}`} onClick={onClick} data-tour={`kpi-${key}`}>
      <span>{title}</span><span className="bill-kpi__v">{value}</span><span className="bill-kpi__s">{sub}</span>
    </button>
  );
  const goInvoices = (status: string) => set({ view: null, status });
  return (
    <ModulePage
      module="billing"
      description="Appointments, packages, estimates and invoices meet here: every rupee billed, received, allocated or refunded — each as its own record, with one calculation engine."
      actions={<>
        <button type="button" className="btn" disabled={!can('billing.payment')} title={!can('billing.payment') ? 'Your role cannot record payments' : 'Money received before an invoice'} onClick={() => setDlg('advance')}><Wallet aria-hidden /> Advance</button>
        <Link to="/billing/estimates/new" className={`btn ${can('billing.invoice') ? '' : 'is-disabled'}`} onClick={(e) => !can('billing.invoice') && e.preventDefault()} title={can('billing.invoice') ? undefined : 'Billing role required'}><FilePlus2 aria-hidden /> Estimate</Link>
        <button type="button" className="btn" disabled={!can('billing.invoice')} title={!can('billing.invoice') ? 'Billing role required' : undefined} onClick={() => setDlg('assign')}><PackagePlus aria-hidden /> Assign package</button>
        <button type="button" className="btn btn--primary" disabled={!can('billing.invoice')} title={!can('billing.invoice') ? 'Billing role required' : undefined} onClick={() => setDlg('invoice')} data-tour="btn-new-invoice"><ReceiptText aria-hidden /> New invoice</button>
      </>}
      summary={k && (
        <>
          <div className="bill-filter">
            <div className="segmented" role="group" aria-label="Period">{PERIOD_LIST.map(([p, l]) => <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)}>{l}</button>)}</div>
          </div>
          <div className="bill-kpis" data-tour="summary">
            {kpi('today', 'Today’s collections', fmtINRShort(k.todayCollected), `${PERIODS[period].toLowerCase()}: ${fmtINRShort(k.collected)} net of refunds`, 'bill-kpi--ok', () => set({ view: 'payments' }))}
            {kpi('billed', 'Billed', fmtINRShort(k.billed), PERIODS[period], '', () => goInvoices(''))}
            {kpi('outstanding', 'Outstanding', fmtINRShort(k.outstanding), `${k.pending} pending · ${k.partial} partial · ${k.overdue} overdue`, 'bill-kpi--warn', () => goInvoices('dues'))}
            {kpi('paid', 'Paid invoices', k.paid, PERIODS[period], '', () => goInvoices('Paid'))}
            {kpi('pending', 'Pending payment', k.pending, `${k.overdue} overdue`, k.overdue ? 'bill-kpi--danger' : '', () => goInvoices('Issued'))}
            {kpi('partial', 'Partially paid', k.partial, 'balance still due', '', () => goInvoices('Partially Paid'))}
            {kpi('refunds', 'Refunds to action', k.refunds, money(k.refundAmt) + (k.discounts ? ` · ${k.discounts} discount approval${k.discounts > 1 ? 's' : ''}` : ''), k.refunds ? 'bill-kpi--warn' : '', () => set({ view: 'refunds' }))}
            {kpi('util', 'Package utilisation', `${util?.avg ?? '…'}%`, `${util?.n ?? 0} active · ${util?.expiring ?? 0} expiring ≤ 14 d`, '', () => set({ view: 'packages' }))}
          </div>
        </>
      )}
      activeTab={tab}
      onTab={(key) => set({ view: key === 'invoices' ? null : key, status: null, q: null })}
      tabs={[
        { key: 'invoices', label: 'Invoices', count: m?.invoices.length, content: (
          <DataTable key={`inv-${statusFilter}-${period}`} rows={L.ready && m ? rows : undefined} rowKey={(i) => i.id} onRowClick={(i) => set({ invoice: i.id })} initialSearch={params.get('q') ?? ''}
            columns={[
              { key: 'id', header: 'Invoice', render: (i) => <IdChip id={i.id} />, sortValue: (i) => i.id },
              { key: 'couple', header: 'Couple', render: (i) => (<div><div className="cell-title">{L.coupleName(i.coupleId)}</div><div className="cell-sub mono">{i.coupleId}{i.cycleId ? ` · ${i.cycleId}` : ''}</div></div>), sortValue: (i) => L.coupleName(i.coupleId) },
              { key: 'src', header: 'Source', render: (i) => <Badge tone="outline">{i.source ?? 'Manual'}</Badge>, sortValue: (i) => i.source ?? '', hideOnMobile: true },
              { key: 'date', header: 'Date', render: (i) => fmtDate(i.date), sortValue: (i) => i.date },
              { key: 'net', header: 'Total', render: (i) => <span className="money">{money(m!.of(i).grand)}</span>, sortValue: (i) => m!.of(i).grand, align: 'right' },
              { key: 'paid', header: 'Received', render: (i) => <span className="money">{money(m!.of(i).netReceived)}</span>, sortValue: (i) => m!.of(i).netReceived, align: 'right', hideOnMobile: true },
              { key: 'due', header: 'Outstanding', render: (i) => <span className="money" style={{ color: m!.of(i).outstanding ? 'var(--c-warning-700)' : undefined, fontWeight: 600 }}>{money(m!.of(i).outstanding)}</span>, sortValue: (i) => m!.of(i).outstanding, align: 'right' },
              { key: 'status', header: 'Status', render: (i) => <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}><StatusBadge status={label(i.status)} size="sm" />{i.pendingDiscount && <Badge tone="warning">Discount approval</Badge>}</span>, sortValue: (i) => i.status, csv: (i) => label(i.status) },
            ]}
            searchText={(i) => `${i.id} ${i.coupleId} ${i.cycleId ?? ''} ${L.coupleName(i.coupleId)} ${i.sourceId ?? ''}`}
            initialFilters={{ status: statusFilter }}
            filters={[
              { key: 'status', label: 'Status', options: [{ value: 'dues', label: 'Has outstanding' }, { value: 'open', label: 'Pending or partially paid' }, ...['Draft', 'Issued', 'Partially Paid', 'Overdue', 'Paid', 'Refund Pending', 'Partially Refunded', 'Refunded', 'Cancelled'].map((s) => ({ value: s, label: label(s as Invoice['status']) }))], test: (i, v) => (v === 'dues' ? m!.of(i).outstanding > 0 && i.status !== 'Cancelled' : v === 'open' ? ['Issued', 'Partially Paid', 'Overdue'].includes(i.status) : i.status === v) },
              { key: 'src', label: 'Source', options: ['Appointment', 'Package', 'Estimate', 'Procedure', 'Manual'].map((s) => ({ value: s, label: s })), test: (i, v) => (i.source ?? 'Manual') === v },
            ]}
            exportName="invoices" />
        ) },
        { key: 'payments', label: 'Payments', count: m?.payments.length, content: (
          <DataTable rows={L.ready && m ? m.payments : undefined} rowKey={(p) => p.id} onRowClick={(p) => p.invoiceId && set({ invoice: p.invoiceId })}
            columns={[
              { key: 'id', header: 'Receipt', render: (p) => <IdChip id={p.id} />, sortValue: (p) => p.id },
              { key: 'inv', header: 'Invoice', render: (p) => <span className="mono">{p.invoiceId || (p.advance ? 'Advance' : '—')}</span>, sortValue: (p) => p.invoiceId },
              { key: 'couple', header: 'Couple', render: (p) => L.coupleName(p.coupleId), sortValue: (p) => L.coupleName(p.coupleId) },
              { key: 'date', header: 'Date', render: (p) => fmtDate(p.date), sortValue: (p) => p.date },
              { key: 'mode', header: 'Mode', render: (p) => <Badge tone="outline">{p.mode}{p.simulatedGateway ? ' · sim' : ''}</Badge>, sortValue: (p) => p.mode },
              { key: 'ref', header: 'Reference', render: (p) => <span className="mono subtle">{p.reference}</span>, csv: (p) => p.reference, hideOnMobile: true },
              { key: 'amt', header: 'Amount', render: (p) => <span className={`money ${p.amount < 0 ? 'money--neg' : ''}`}>{money(p.amount)}</span>, sortValue: (p) => p.amount, align: 'right' },
            ]}
            filters={[{ key: 'mode', label: 'Mode', options: ['UPI', 'Card', 'Cash', 'NEFT', 'Bank Transfer', 'Cheque', 'Payment Gateway'].map((x) => ({ value: x, label: x })), test: (p, v) => p.mode === v }, { key: 'kind', label: 'Kind', options: [{ value: 'adv', label: 'Advances' }, { value: 'neg', label: 'Legacy refunds' }], test: (p, v) => (v === 'adv' ? !!p.advance : p.amount < 0) }]}
            searchText={(p) => `${p.id} ${p.invoiceId} ${p.coupleId} ${L.coupleName(p.coupleId)} ${p.reference}`}
            initialSearch={params.get('q') ?? ''}
            exportName="payments" />
        ) },
        { key: 'advances', label: 'Advances', content: <AdvancesTab /> },
        { key: 'refunds', label: 'Refunds', count: k?.refunds || undefined, content: <RefundsTab onInvoice={(id) => set({ invoice: id })} /> },
        { key: 'packages', label: 'IVF packages', content: <PackagesTab onOpen={(id) => set({ assignment: id })} onAssign={() => setDlg('assign')} /> },
        { key: 'estimates', label: 'Estimates', content: <EstimatesTab onOpen={(id) => nav(`/billing/estimates/${id}`)} /> },
        { key: 'services', label: 'Service catalogue', content: <ServicesTab /> },
      ]}
    >
      {params.get('invoice') && <InvoiceDrawer id={params.get('invoice')!} onClose={() => set({ invoice: null })} />}
      {params.get('assignment') && <AssignmentDrawer id={params.get('assignment')!} onClose={() => set({ assignment: null })} />}
      {dlg === 'invoice' && <NewInvoiceDrawer onClose={() => setDlg(null)} onDone={(id) => { setDlg(null); set({ invoice: id }); }} />}
      {dlg === 'assign' && <AssignPackageDrawer onClose={() => setDlg(null)} onDone={(a) => { setDlg(null); set({ view: 'packages', assignment: a }); }} />}
      {dlg === 'advance' && <AdvanceDialog onClose={() => setDlg(null)} />}
    </ModulePage>
  );
}
