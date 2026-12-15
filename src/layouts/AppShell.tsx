import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  Building2,
  Check,
  ChevronDown,
  CircleHelp,
  Info,
  LayoutGrid,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  UserRound,
  Zap,
} from 'lucide-react';
import { AppIcon, MODULE_ICON } from '../config/moduleIcons';
import type { Action } from '../config/permissions';
import { NAV_BY_KEY, NAV_GROUPS, NAV_ITEMS } from '../config/navigation';
import { useSession } from '../store/session';
import { useUi } from '../store/ui';
import { useToast } from '../store/toast';
import { BrandLogo, BrandMark } from '../components/brand/BrandLogo';
import { LearnPanel } from '../components/learn/LearnPanel';
import { GlobalSearch } from './GlobalSearch';
import { GuideOverlay } from '../modules/academy/engine/GuideOverlay';
import { ROLES, ROLE_BY_ID, BRANCHES } from '../data/reference';
import { useLive } from '../hooks/useLive';
import { buildTasks, alertsFrom } from '../services/tasks';
import type { RoleId } from '../types/entities';
import type { ModuleKey } from '../config/permissions';
import { afterPaint, offsetIn } from '../utils/glide';

function useOutside<T extends HTMLElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && close();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', k);
    };
  }, [open, close]);
  return ref;
}

function Popover({ trigger, children, label }: { trigger: (open: boolean, toggle: () => void) => ReactNode; children: (close: () => void) => ReactNode; label: string }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const ref = useOutside<HTMLDivElement>(open, close);
  return (
    <div className="popover-anchor" ref={ref}>
      {trigger(open, () => setOpen((o) => !o))}
      {open && (
        <div className="popover" role="menu" aria-label={label}>
          {children(close)}
        </div>
      )}
    </div>
  );
}

/* ---------------- Sidebar (desktop) / navigation sheet (mobile) ---------------- */
/**
 * Pointer feedback for the sidebar: a hover pill that follows the pointer between
 * items, and — when the sidebar is collapsed to icons — a name tip beside the item
 * under the pointer or keyboard focus. The selected-item tab itself is the shared
 * glide indicator (utils/glide.ts).
 */
function useSidebarHints(collapsed: boolean) {
  const navRef = useRef<HTMLElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const hideTip = () => tipRef.current?.removeAttribute('data-show');
  const showTip = (from: Element | null) => {
    const tip = tipRef.current;
    const el = from?.closest<HTMLElement>('[data-tip]');
    if (!tip || !el || !collapsed || !window.matchMedia('(min-width: 1024px)').matches) return hideTip();
    const r = el.getBoundingClientRect();
    const edge = el.closest('.sidebar')?.getBoundingClientRect().right ?? r.right;
    // Appearing from hidden lands in place; moving between items glides.
    if (!tip.hasAttribute('data-show')) {
      tip.setAttribute('data-snap', '');
      afterPaint(() => tip.removeAttribute('data-snap'));
    }
    tip.textContent = el.dataset.tip ?? '';
    tip.style.setProperty('--tx', `${edge + 10}px`);
    tip.style.setProperty('--ty', `${r.top + r.height / 2}px`);
    tip.setAttribute('data-show', '');
  };
  const clearHover = () => navRef.current?.removeAttribute('data-hover');
  useEffect(() => { if (!collapsed) hideTip(); }, [collapsed]);
  return {
    navRef,
    tip: createPortal(<div className="nav-tip" ref={tipRef} aria-hidden />, document.body),
    handlers: {
      onPointerOver: (e: React.PointerEvent) => {
        if (e.pointerType !== 'mouse') return;
        const t = e.target as Element;
        const nav = navRef.current;
        const link = t.closest<HTMLElement>('.nav-link');
        if (nav && link && nav.contains(link)) {
          const o = offsetIn(nav, link);
          if (!nav.hasAttribute('data-hover')) {
            nav.setAttribute('data-hover-snap', '');
            afterPaint(() => nav.removeAttribute('data-hover-snap'));
          }
          nav.style.setProperty('--hy', `${o.y}px`);
          nav.style.setProperty('--hh', `${o.h}px`);
          nav.setAttribute('data-hover', '');
        } else clearHover();
        showTip(t);
      },
      onPointerLeave: () => { clearHover(); hideTip(); },
      onFocus: (e: React.FocusEvent) => { if ((e.target as Element).matches(':focus-visible')) showTip(e.target as Element); },
      onBlur: hideTip,
      onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Escape') hideTip(); },
      onClick: hideTip,
    },
  };
}

function Sidebar() {
  const { role, user, prefs, setPrefs, access } = useSession();
  const { mobileNavOpen, setMobileNavOpen } = useUi();
  const items = NAV_ITEMS.filter((n) => access(n.key));
  const collapsed = prefs.sidebarCollapsed;
  const { navRef, tip, handlers } = useSidebarHints(collapsed);
  const toggleLabel = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
  const userLabel = `${user?.name} · ${ROLE_BY_ID[role].name}`;
  return (
    <>
      {mobileNavOpen && <div className="nav-scrim" onClick={() => setMobileNavOpen(false)} aria-hidden />}
      {tip}
      <aside className={`sidebar ${mobileNavOpen ? 'is-open' : ''}`} aria-label="Main navigation" {...handlers}>
        <div className="sidebar__head">
          <BrandLogo height={26} />
          <span className="sidebar__mark">
            <BrandMark size={30} />
          </span>
          <button
            type="button"
            className="sidebar-toggle hide-tablet"
            onClick={() => setPrefs({ sidebarCollapsed: !collapsed })}
            aria-label={toggleLabel}
            title={collapsed ? undefined : toggleLabel}
            data-tip={toggleLabel}
          >
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
        </div>
        <nav className="sidebar__nav" ref={navRef}>
          <span className="nav-hover" aria-hidden />
          {NAV_GROUPS.map((g) => {
            const groupItems = items.filter((i) => i.group === g);
            if (!groupItems.length) return null;
            return (
              <div className="nav-group" key={g}>
                <div className="nav-group__label">{g}</div>
                {groupItems.map((item) => {
                  return (
                    <NavLink
                      key={item.key}
                      to={item.path}
                      className={`nav-link ${item.key === 'academy' || item.key === 'demo' ? 'nav-link--feature' : ''}`}
                      title={collapsed ? undefined : item.label}
                      aria-label={collapsed ? item.label : undefined}
                      data-tip={item.label}
                      onClick={() => setMobileNavOpen(false)}
                      data-tour={`nav-${item.key}`}
                    >
                      <AppIcon module={item.key} size="xs" />
                      <span className="nav-link__label">{item.short}</span>
                      {access(item.key) === 'view' && <span className="nav-link__lock">view</span>}
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
        </nav>
        <div className="sidebar__foot">
          <div className="sidebar__user" title={collapsed ? undefined : userLabel} data-tip={userLabel}>
            <span className="avatar">{user?.initials}</span>
            <span>
              <strong>{user?.name}</strong>
              <span>{ROLE_BY_ID[role].name}</span>
            </span>
          </div>
        </div>
      </aside>
    </>
  );
}

/* ---------------- Top bar ---------------- */
function RoleMenu() {
  const { role, user, switchRole, logout, prefs, setPrefs } = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  if (!user) return null;
  return (
    <Popover
      label="Account and demo role"
      trigger={(open, toggle) => (
        <button type="button" className="role-chip-btn" onClick={toggle} aria-haspopup="menu" aria-expanded={open} data-tour="role-switcher" aria-label={`${user.name}, ${ROLE_BY_ID[role].name}. Switch demo role`}>
          <span className="avatar">{user.initials}</span>
          <span className="role-chip-btn__text">
            <strong>{user.name}</strong>
            <span>{ROLE_BY_ID[role].short}</span>
          </span>
          <ChevronDown aria-hidden />
        </button>
      )}
    >
      {(close) => (
        <>
          <div className="popover__title">View the system as…</div>
          {ROLES.map((r) => (
            <button
              key={r.id}
              type="button"
              role="menuitemradio"
              aria-checked={r.id === role}
              className="menu-item"
              onClick={() => {
                close();
                if (r.id === role) return;
                switchRole(r.id as RoleId);
                toast.info(`Now viewing as ${r.name}`, 'Menus, worklists and permitted actions have changed.');
                navigate('/dashboard');
              }}
            >
              {r.id === role ? <Check aria-hidden /> : <UserRound aria-hidden />}
              <span>
                {r.name}
                <span className="menu-item__sub">{r.description}</span>
              </span>
            </button>
          ))}
          <div className="menu-sep" />
          <div className="popover__title">Centre</div>
          {[{ id: 'ALL', name: 'All branches' }, ...BRANCHES].map((b) => (
            <button key={b.id} type="button" role="menuitemradio" aria-checked={prefs.branchId === b.id} className="menu-item" onClick={() => setPrefs({ branchId: b.id })}>
              <Building2 aria-hidden /> {b.name}
            </button>
          ))}
          <div className="menu-sep" />
          <button type="button" className="menu-item" onClick={() => (close(), navigate('/settings'))}>
            <Settings aria-hidden /> Settings & about
          </button>
          <button
            type="button"
            className="menu-item"
            onClick={() => {
              close();
              logout();
              navigate('/login');
            }}
          >
            <LogOut aria-hidden /> Sign out
          </button>
          <p className="subtle" style={{ display: 'flex', gap: 6, padding: '8px 10px', fontSize: 11.5 }}>
            <Info size={13} style={{ flex: 'none', marginTop: 2 }} /> Role switching is a demonstration feature, not production security.
          </p>
        </>
      )}
    </Popover>
  );
}

const CAT_ORDER = ['Critical', 'Action required', 'Reminder', 'Informational'] as const;
const CAT_CLASS: Record<string, string> = { Critical: 'crit', 'Action required': 'act', Reminder: 'rem', Informational: 'info' };

function Notifications() {
  const { role } = useSession();
  const navigate = useNavigate();
  const tasks = useLive(() => buildTasks(), []);
  const [seen, setSeen] = useState<string[]>(() => JSON.parse(sessionStorage.getItem('sofscript-alerts-seen') ?? '[]'));
  const [cat, setCat] = useState<string>('all');
  const alerts = tasks ? alertsFrom(tasks, role) : [];
  const unseen = alerts.filter((a) => !seen.includes(a.id));
  const crit = unseen.filter((a) => a.category === 'Critical').length;
  const markSeen = (ids: string[]) => {
    const next = Array.from(new Set([...seen, ...ids]));
    setSeen(next);
    sessionStorage.setItem('sofscript-alerts-seen', JSON.stringify(next));
  };
  const shown = alerts.filter((a) => cat === 'all' || a.category === cat);
  return (
    <Popover
      label="Alerts"
      trigger={(open, toggle) => (
        <button type="button" className="icon-btn" onClick={toggle} aria-label={`Alerts, ${unseen.length} new${crit ? `, ${crit} critical` : ''}`} aria-expanded={open} data-tour="alerts">
          <Bell />
          {unseen.length > 0 && <span className={`icon-btn__dot ${crit ? '' : 'is-calm'}`}>{unseen.length > 99 ? '99+' : unseen.length}</span>}
        </button>
      )}
    >
      {(close) => (
        <div className="alerts">
          <div className="popover__title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            Alerts for your role
            {unseen.length > 0 && <button type="button" className="btn btn--ghost btn--sm" onClick={() => markSeen(alerts.map((a) => a.id))}>Mark all seen</button>}
          </div>
          <div className="alerts__cats" role="tablist">
            {['all', ...CAT_ORDER].map((c) => {
              const n = c === 'all' ? alerts.length : alerts.filter((a) => a.category === c).length;
              return <button key={c} type="button" role="tab" aria-selected={cat === c} className={`alerts__cat ${c !== 'all' ? `is-${CAT_CLASS[c]}` : ''}`} onClick={() => setCat(c)}>{c === 'all' ? 'All' : c} <b>{n}</b></button>;
            })}
          </div>
          {shown.length === 0 && <div className="empty" style={{ padding: 24 }}>Nothing here right now.</div>}
          <div className="alerts__list">
            {shown.slice(0, 40).map((a) => (
              <button key={a.id} type="button" className={`notif ${seen.includes(a.id) ? 'is-read' : ''}`} onClick={() => { markSeen([a.id]); close(); navigate(a.to); }}>
                <span className={`notif__cat is-${CAT_CLASS[a.category]}`} aria-label={a.category} />
                <span>
                  <div className="notif__title">{a.title}</div>
                  <div className="notif__body">{a.detail}</div>
                  <div className="notif__time">{a.category}{a.simulated ? ' · simulated integration' : ''}</div>
                </span>
              </button>
            ))}
          </div>
          <button type="button" className="alerts__foot" onClick={() => (close(), navigate('/tasks'))}>Open My Pending Tasks <ArrowRight aria-hidden /></button>
          <p className="subtle" style={{ padding: '6px 12px 10px', fontSize: 11 }}>Alerts are generated from demo records and are not clinical recommendations.</p>
        </div>
      )}
    </Popover>
  );
}

/* ---------------- Quick actions: the 2–3 things this role does most, one tap away ---------------- */
interface Quick {
  label: string;
  sub: string;
  to: string;
  module: ModuleKey;
  action?: Action;
}
const QUICK: Record<RoleId, Quick[]> = {
  admin: [
    { label: 'Register a couple', sub: 'Both partners in one form', to: '/patients?register=1', module: 'patients', action: 'patient.register' },
    { label: 'Verify signed consents', sub: 'Unblocks procedures', to: '/compliance?status=Signed', module: 'compliance', action: 'consent.verify' },
    { label: 'Record a payment', sub: 'Open invoices with dues', to: '/billing?view=dues', module: 'billing', action: 'billing.payment' },
  ],
  specialist: [
    { label: 'Review scans', sub: 'Document your decision', to: '/monitoring?review=Pending Review', module: 'monitoring', action: 'monitoring.review' },
    { label: 'Verify signed consents', sub: 'Unblocks procedures', to: '/compliance?status=Signed', module: 'compliance', action: 'consent.verify' },
    { label: 'Active cycles', sub: 'Where each couple stands', to: '/cycles?status=Active', module: 'cycles' },
  ],
  nurse: [
    { label: 'Record today’s doses', sub: 'Given or missed, with a note', to: '/cycles?status=Active', module: 'cycles', action: 'medication.administer' },
    { label: 'Check in arrivals', sub: 'Today’s appointments', to: '/appointments?view=today', module: 'appointments', action: 'appointment.arrive' },
    { label: 'Verify signed consents', sub: 'Before any procedure', to: '/compliance?status=Signed', module: 'compliance', action: 'consent.verify' },
  ],
  embryologist: [
    { label: 'Fertilisation check', sub: 'Oocytes awaiting Day 1', to: '/embryology?view=oocytes&result=Pending', module: 'embryology', action: 'lab.fertilisation' },
    { label: 'Embryos in culture', sub: 'Record today’s observation', to: '/embryology?status=In Culture', module: 'embryology' },
    { label: 'Cryostorage', sub: 'Tanks, canes, audit flags', to: '/cryostorage', module: 'cryostorage' },
  ],
  andrologist: [
    { label: 'Samples to prepare', sub: 'Collected, not yet processed', to: '/andrology?status=Collected', module: 'andrology' },
    { label: 'Find a couple', sub: 'Search by name, ID or phone', to: '/patients', module: 'patients' },
  ],
  receptionist: [
    { label: 'Register a couple', sub: 'Both partners in one form', to: '/patients?register=1', module: 'patients', action: 'patient.register' },
    { label: 'Check in arrivals', sub: 'Today’s appointments', to: '/appointments?view=today', module: 'appointments', action: 'appointment.arrive' },
    { label: 'Call back missed visits', sub: 'Overdue and no-shows', to: '/appointments?view=overdue', module: 'appointments' },
  ],
  billing: [
    { label: 'Record a payment', sub: 'Open invoices with dues', to: '/billing?view=dues', module: 'billing', action: 'billing.payment' },
    { label: 'Today’s receipts', sub: 'Payments and refunds', to: '/billing?view=payments', module: 'billing' },
  ],
  manager: [
    { label: 'Reports', sub: 'Clinical, lab and financial', to: '/reports', module: 'reports' },
    { label: 'Active cycles', sub: 'Pipeline by stage', to: '/cycles?status=Active', module: 'cycles' },
  ],
  ot: [
    { label: 'Today’s theatre list', sub: 'Readiness checks per procedure', to: '/procedures?view=today', module: 'procedures' },
    { label: 'Print OPU worksheets', sub: 'For today’s pick-ups', to: '/procedures?type=OPU', module: 'procedures' },
  ],
  accounts: [
    { label: 'Approvals & refunds', sub: 'Discounts, waivers, refunds', to: '/billing?view=refunds', module: 'billing', action: 'billing.approve' },
    { label: 'Outstanding dues', sub: 'Open invoices', to: '/billing?view=dues', module: 'billing' },
    { label: 'Financial reports', sub: 'Collections and dues', to: '/reports', module: 'reports' },
  ],
  counsellor: [
    { label: 'Consents to explain', sub: 'Pending signature', to: '/compliance?status=pending', module: 'compliance' },
    { label: 'Cost estimates', sub: 'Walk couples through costs', to: '/billing?view=estimates', module: 'billing' },
  ],
};

function QuickActions() {
  const { role, can, access } = useSession();
  const navigate = useNavigate();
  const items = QUICK[role].filter((q) => access(q.module) && (!q.action || can(q.action)));
  return (
    <Popover
      label="Quick actions"
      trigger={(open, toggle) => (
        <button type="button" className={`quick-btn ${open ? 'is-open' : ''}`} onClick={toggle} aria-haspopup="menu" aria-expanded={open} data-tour="quick-actions">
          <Plus aria-hidden />
          <span className="hide-mobile">New</span>
        </button>
      )}
    >
      {(close) => (
        <div className="quick-menu">
          <div className="popover__title"><Zap size={13} aria-hidden /> Quick actions for your role</div>
          {items.map((q) => (
            <button key={q.label} type="button" className="quick-item" role="menuitem" onClick={() => (close(), navigate(q.to))}>
              <AppIcon module={q.module} size="sm" />
              <span>
                <strong>{q.label}</strong>
                <span>{q.sub}</span>
              </span>
            </button>
          ))}
          <div className="menu-sep" />
          <button type="button" className="quick-item quick-item--tour" role="menuitem" onClick={() => (close(), navigate('/academy?section=experience'))}>
            <AppIcon module="academy" size="sm" />
            <span>
              <strong>Take a guided tour</strong>
              <span>The app walks you through it</span>
            </span>
          </button>
        </div>
      )}
    </Popover>
  );
}

function Topbar() {
  const { setSearchOpen, openLearn } = useUi();
  const location = useLocation();
  const moduleKey = (location.pathname.split('/')[1] || 'dashboard') as ModuleKey;
  const nav = NAV_BY_KEY[moduleKey];
  return (
    <header className="topbar no-print">
      <div className="topbar__mobile-brand">
        {nav ? <AppIcon module={nav.key} size="sm" /> : <BrandMark size={28} />}
        <strong>{nav?.short ?? 'Sofscript'}</strong>
      </div>
      <button type="button" className="topbar__search" onClick={() => setSearchOpen(true)} aria-label="Search patients, couples, cycles" data-tour="global-search">
        <Search aria-hidden />
        <span>Search a couple, patient or ID</span>
        <kbd className="kbd">Ctrl K</kbd>
      </button>
      <span className="topbar__spacer" />
      <div className="topbar__group">
        <QuickActions />
        <span className="demo-pill hide-mobile" title="Demonstration environment — every record is fictional">
          DEMO
        </span>
        <button type="button" className="icon-btn" onClick={() => openLearn(moduleKey)} aria-label="Learn about this module" title="Learn about this module">
          <CircleHelp />
        </button>
        <Notifications />
        <RoleMenu />
      </div>
    </header>
  );
}

/* ---------------- Bottom tab bar (mobile / tablet) ---------------- */
const TAB_PRIORITY: Record<RoleId, ModuleKey[]> = {
  admin: ['patients', 'cycles'],
  specialist: ['patients', 'cycles'],
  nurse: ['appointments', 'cycles'],
  embryologist: ['embryology', 'cryostorage'],
  andrologist: ['andrology', 'patients'],
  receptionist: ['patients', 'appointments'],
  billing: ['billing', 'patients'],
  manager: ['reports', 'cycles'],
  ot: ['procedures', 'patients'],
  accounts: ['billing', 'reports'],
  counsellor: ['patients', 'compliance'],
};

const TAB_LABEL: Partial<Record<ModuleKey, string>> = { dashboard: 'Today', patients: 'Couples', appointments: 'Visits', cycles: 'Cycles', academy: 'Academy', embryology: 'Embryos', cryostorage: 'Cryo', andrology: 'Andrology', billing: 'Billing', reports: 'Reports' };

function TabBar() {
  const { role, access } = useSession();
  const { setMobileNavOpen, mobileNavOpen } = useUi();
  const keys: ModuleKey[] = ['dashboard', ...TAB_PRIORITY[role].filter((k) => access(k)), 'academy'];
  return (
    <nav className="tabbar no-print" aria-label="Quick navigation">
      {keys.map((k) => {
        const n = NAV_BY_KEY[k];
        const Icon = MODULE_ICON[k].icon;
        return (
          <NavLink key={k} to={n.path} onClick={() => setMobileNavOpen(false)} style={{ ['--tile' as string]: MODULE_ICON[k].tile === 'spectrum' ? 'var(--c-accent)' : MODULE_ICON[k].tile } as React.CSSProperties}>
            <span className="tabbar__ico" data-glide-part><Icon aria-hidden strokeWidth={1.9} /></span>
            <span>{TAB_LABEL[k] ?? n.short}</span>
          </NavLink>
        );
      })}
      <button type="button" onClick={() => setMobileNavOpen(!mobileNavOpen)} aria-expanded={mobileNavOpen} data-tour="nav-more">
        <span className="tabbar__ico"><LayoutGrid aria-hidden /></span>
        <span>Menu</span>
      </button>
    </nav>
  );
}

/* ---------------- Shell ---------------- */
export function AppShell() {
  const { prefs } = useSession();
  const { setSearchOpen, searchOpen } = useUi();
  const loc = useLocation();
  // Navigating anywhere (incl. a guided demo moving on) closes the search palette.
  useEffect(() => { setSearchOpen(false); }, [loc.pathname, loc.search, setSearchOpen]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const typing = /input|textarea|select/i.test((e.target as HTMLElement)?.tagName ?? '');
      if ((e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [setSearchOpen]);

  return (
    <div className={`shell ${prefs.sidebarCollapsed ? 'is-collapsed' : ''} ${prefs.demoMode ? 'is-demo' : ''}`}>
      <div className="spectrum-ribbon" aria-hidden />
      <Sidebar />
      <div className="shell__main">
        <Topbar />
        <main className="shell__content" id="main">
          {/* Re-keyed per module so moving between modules eases in; in-module changes don't. */}
          <div className="route-in" key={loc.pathname.split('/')[1]}>
            <Outlet />
          </div>
        </main>
      </div>
      <TabBar />
      {searchOpen && <GlobalSearch />}
      <LearnPanel />
      <GuideOverlay />
    </div>
  );
}
