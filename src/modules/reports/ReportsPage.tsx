import { Link } from 'react-router-dom';
import { ArrowRight, FileSpreadsheet, Lock } from 'lucide-react';
import { ModulePage } from '../../components/data/Register';
import { PrintLink } from '../../components/ui/PrintLink';
import { useSession } from '../../store/session';
import type { ModuleKey } from '../../config/permissions';

const REPORTS: { title: string; desc: string; to: string; module: ModuleKey; financial?: boolean }[] = [
  { title: 'Couple registration report', desc: 'Couples by registration date, consultant and status.', to: '/patients', module: 'patients' },
  { title: 'Active treatment cycle report', desc: 'Cycles currently in progress with current stage.', to: '/cycles?status=Active', module: 'cycles' },
  { title: 'Cycle status report', desc: 'All cycles by status, type and scenario.', to: '/cycles', module: 'cycles' },
  { title: 'Follicular monitoring report', desc: 'Scans by cycle with per-ovary measurements and review status.', to: '/monitoring', module: 'monitoring' },
  { title: 'OPU report', desc: 'Ovum pickups with oocytes retrieved.', to: '/procedures?type=OPU', module: 'procedures' },
  { title: 'Embryology report', desc: 'Oocyte maturity and fertilisation results.', to: '/embryology?view=oocytes', module: 'embryology' },
  { title: 'Embryo inventory report', desc: 'Embryos by status and latest grade.', to: '/embryology', module: 'embryology' },
  { title: 'Cryostorage report', desc: 'Stored material by tank location and validity.', to: '/cryostorage', module: 'cryostorage' },
  { title: 'Procedure report', desc: 'All procedures with consent verification status.', to: '/procedures', module: 'procedures' },
  { title: 'Consent pending report', desc: 'Consents pending signature or verification.', to: '/compliance?status=pending', module: 'compliance' },
  { title: 'Billing report', desc: 'Invoices, receipts and outstanding dues.', to: '/billing', module: 'billing', financial: true },
];

export function ReportsPage() {
  const { access } = useSession();
  return (
    <ModulePage
      module="reports"
      description="Every report opens a live, filterable register (CSV export for roles with export rights). Figures always come from the same records as the operational screens."
    >
      <div className="grid grid--3" data-tour="table-reports">
        {REPORTS.map((r) => {
          const allowed = !!access(r.module);
          return (
            <section key={r.title} className={`card report-card ${allowed ? '' : 'is-locked'}`}>
              <div className="card__body" style={{ display: 'grid', gap: 8 }}>
                <FileSpreadsheet aria-hidden className="report-card__icon" />
                <h2>{r.title}</h2>
                <p className="muted" style={{ fontSize: 13 }}>{r.desc}</p>
                {allowed ? (
                  <Link to={r.to} className="btn btn--sm" style={{ justifySelf: 'start' }}>Open report <ArrowRight aria-hidden /></Link>
                ) : (
                  <span className="badge"><Lock size={12} /> Not available for your role</span>
                )}
              </div>
            </section>
          );
        })}
      </div>
      <section className="card" style={{ marginTop: 16 }} data-tour="print-reports">
        <div className="card__head"><div><h2>Printable reports (A4)</h2><p className="subtle" style={{ fontSize: 12 }}>Patient documents print from their own screens (couple, cycle, estimate, invoice, worksheet). Clinical notes and prescriptions print from the EMR.</p></div></div>
        <div className="card__body" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <PrintLink kind="schedule" id="today" className="btn">Today’s schedule &amp; theatre list</PrintLink>
          <PrintLink kind="cryo" id="all" className="btn">Cryostorage inventory</PrintLink>
        </div>
      </section>
    </ModulePage>
  );
}
