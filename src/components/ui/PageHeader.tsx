import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, GraduationCap } from 'lucide-react';
import { useUi } from '../../store/ui';
import type { ModuleKey } from '../../config/permissions';
import { DemoTag, Badge } from './Badge';
import { AppIcon } from '../../config/moduleIcons';

export function PageHeader({
  title,
  description,
  crumbs = [],
  actions,
  learn,
  viewOnly,
}: {
  title: ReactNode;
  description?: ReactNode;
  crumbs?: { label: string; to?: string }[];
  actions?: ReactNode;
  learn?: ModuleKey;
  viewOnly?: boolean;
}) {
  const { openLearn } = useUi();
  return (
    <header className="page-head">
      <div className="page-head__titles">
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link to="/dashboard">Home</Link>
          {crumbs.map((c, i) => (
            <span key={i} style={{ display: 'contents' }}>
              <ChevronRight aria-hidden />
              {c.to ? <Link to={c.to}>{c.label}</Link> : <span aria-current="page">{c.label}</span>}
            </span>
          ))}
        </nav>
        <div className="page-head__title-row">
          {learn && <AppIcon module={learn} size="lg" />}
          <h1>{title}</h1>
          <DemoTag label="Demo data" />
          {viewOnly && <Badge tone="neutral">View only for your role</Badge>}
        </div>
        {description && (
          <p className="page-head__desc" data-tour="page-desc">
            {description}
          </p>
        )}
      </div>
      <div className="page-head__actions">
        {learn && (
          <button type="button" className="learn-btn" onClick={() => openLearn(learn)} data-tour="learn-screen">
            <GraduationCap aria-hidden /> <span className="learn-btn__long">Learn about this module</span><span className="learn-btn__short">Learn</span>
          </button>
        )}
        {actions}
      </div>
    </header>
  );
}
