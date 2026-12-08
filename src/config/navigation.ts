import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  Presentation,
  CalendarDays,
  ChartColumn,
  FlaskConical,
  GraduationCap,
  LayoutDashboard,
  ListChecks,
  Microscope,
  Receipt,
  Route,
  Settings,
  ShieldCheck,
  Snowflake,
  Stethoscope,
  Syringe,
  UserCog,
  Users,
} from 'lucide-react';
import type { ModuleKey } from './permissions';

export interface NavItem {
  key: ModuleKey;
  label: string;
  /** Compact sidebar / tab label. */
  short: string;
  path: string;
  icon: LucideIcon;
  group: string;
  /** Development batch that delivers full transactions for this module. */
  batch: number;
}

export const NAV_GROUPS = ['Overview', 'Patients', 'Treatment', 'Laboratory', 'Operations', 'Learn & demo', 'System'];

export const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', short: 'Today', path: '/dashboard', icon: LayoutDashboard, group: 'Overview', batch: 1 },
  { key: 'tasks', label: 'My Pending Tasks', short: 'My tasks', path: '/tasks', icon: ListChecks, group: 'Overview', batch: 1 },
  { key: 'patients', label: 'Patient & Couple Management', short: 'Couples & patients', path: '/patients', icon: Users, group: 'Patients', batch: 2 },
  { key: 'appointments', label: 'Appointments', short: 'Appointments', path: '/appointments', icon: CalendarDays, group: 'Patients', batch: 2 },
  { key: 'clinical', label: 'Clinical Assessment', short: 'Clinical assessment', path: '/clinical', icon: Stethoscope, group: 'Patients', batch: 2 },
  { key: 'cycles', label: 'IVF Treatment Cycles', short: 'Treatment cycles', path: '/cycles', icon: Route, group: 'Treatment', batch: 3 },
  { key: 'monitoring', label: 'Follicular Monitoring', short: 'Monitoring', path: '/monitoring', icon: Activity, group: 'Treatment', batch: 3 },
  { key: 'procedures', label: 'Procedures', short: 'Procedures', path: '/procedures', icon: Syringe, group: 'Treatment', batch: 3 },
  { key: 'embryology', label: 'Embryology Laboratory', short: 'Embryology', path: '/embryology', icon: Microscope, group: 'Laboratory', batch: 4 },
  { key: 'andrology', label: 'Andrology Laboratory', short: 'Andrology', path: '/andrology', icon: FlaskConical, group: 'Laboratory', batch: 4 },
  { key: 'cryostorage', label: 'Cryostorage', short: 'Cryostorage', path: '/cryostorage', icon: Snowflake, group: 'Laboratory', batch: 5 },
  { key: 'compliance', label: 'Consent & Compliance', short: 'Consent & compliance', path: '/compliance', icon: ShieldCheck, group: 'Operations', batch: 5 },
  { key: 'billing', label: 'Billing & Packages', short: 'Billing', path: '/billing', icon: Receipt, group: 'Operations', batch: 6 },
  { key: 'reports', label: 'Reports & Analytics', short: 'Reports', path: '/reports', icon: ChartColumn, group: 'Operations', batch: 6 },
  { key: 'academy', label: 'IVF Academy', short: 'IVF Academy', path: '/academy', icon: GraduationCap, group: 'Learn & demo', batch: 7 },
  { key: 'demo', label: 'Demo Centre', short: 'Demo Centre', path: '/demo', icon: Presentation, group: 'Learn & demo', batch: 7 },
  { key: 'administration', label: 'Administration', short: 'Administration', path: '/administration', icon: UserCog, group: 'System', batch: 1 },
  { key: 'settings', label: 'Settings', short: 'Settings', path: '/settings', icon: Settings, group: 'System', batch: 1 },
];

export const NAV_BY_KEY = Object.fromEntries(NAV_ITEMS.map((n) => [n.key, n])) as Record<ModuleKey, NavItem>;
