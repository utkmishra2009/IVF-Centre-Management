import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../ui/PageHeader';
import { useSession } from '../../store/session';
import type { ModuleKey } from '../../config/permissions';
import { NAV_BY_KEY } from '../../config/navigation';

export interface RegisterTab {
  key: string;
  label: string;
  count?: number;
  content: ReactNode;
}

/**
 * Module page frame: header, learn button, optional summary strip and tabs.
 */
export function ModulePage({
  module,
  title,
  description,
  actions,
  summary,
  tabs,
  activeTab,
  onTab,
  children,
}: {
  module: ModuleKey;
  title?: string;
  description: ReactNode;
  actions?: ReactNode;
  summary?: ReactNode;
  tabs?: RegisterTab[];
  activeTab?: string;
  onTab?: (key: string) => void;
  children?: ReactNode;
}) {
  const { access } = useSession();
  const nav = NAV_BY_KEY[module];
  const [params] = useSearchParams();
  const urlTab = params.get('tab');
  const [localTab, setLocalTab] = useState(tabs?.some((t) => t.key === urlTab) ? urlTab! : tabs?.[0]?.key);
  useEffect(() => {
    if (urlTab && tabs?.some((t) => t.key === urlTab)) setLocalTab(urlTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlTab]);
  const current = activeTab ?? localTab;
  const setTab = onTab ?? setLocalTab;
  const tab = tabs?.find((t) => t.key === current) ?? tabs?.[0];
  return (
    <>
      <PageHeader
        title={title ?? nav.label}
        description={description}
        crumbs={[{ label: nav.group }, { label: title ?? nav.label }]}
        learn={module}
        viewOnly={access(module) === 'view'}
        actions={actions}
      />
      {summary}
      {tabs && tabs.length > 1 && (
        <div className="tabs" role="tablist" style={{ marginBottom: 16 }}>
          {tabs.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={t.key === tab?.key} onClick={() => setTab(t.key)} data-tour={`tab-${t.key}`}>
              {t.label}
              {t.count !== undefined && <span className="badge" style={{ marginLeft: 6, height: 18 }}>{t.count}</span>}
            </button>
          ))}
        </div>
      )}
      {tab && <div role="tabpanel" key={tab.key}>{tab.content}</div>}
      {children}
    </>
  );
}

export function SummaryStrip({ items }: { items: { label: string; value: ReactNode; tone?: string }[] }) {
  return (
    <div className="summary-strip" data-tour="summary">
      {items.map((i) => (
        <div key={i.label} className="summary-strip__item">
          <span className="summary-strip__value" style={i.tone ? { color: i.tone } : undefined}>
            {i.value}
          </span>
          <span className="summary-strip__label">{i.label}</span>
        </div>
      ))}
    </div>
  );
}
