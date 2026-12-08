/* One icon + tile colour per module. Used for the sidebar (iOS Settings-style
   tinted tiles), page headers, search results and quick actions, so the same
   module always looks the same everywhere. */
import type { ComponentType } from 'react';
import { CalendarCheck, ListChecks, ChartColumn, GraduationCap, Presentation, Settings, Stethoscope, Syringe, UserCog } from 'lucide-react';
import { IconConsent, IconCouple, IconCryoTank, IconCycle, IconEmbryo, IconOvary, IconRupee, IconSperm, IconToday, type IconProps } from '../components/icons/IvfIcons';
import type { ModuleKey } from './permissions';

export type AnyIcon = ComponentType<IconProps>;

export const MODULE_ICON: Record<ModuleKey, { icon: AnyIcon; tile: string }> = {
  dashboard: { icon: IconToday, tile: '#de4a2f' },
  tasks: { icon: ListChecks as AnyIcon, tile: '#c2412e' },
  patients: { icon: IconCouple, tile: '#b6424a' },
  appointments: { icon: CalendarCheck as AnyIcon, tile: '#d27d23' },
  clinical: { icon: Stethoscope as AnyIcon, tile: '#8c466a' },
  cycles: { icon: IconCycle, tile: '#6a3f78' },
  monitoring: { icon: IconOvary, tile: '#4f4a9e' },
  procedures: { icon: Syringe as AnyIcon, tile: '#3a5ba8' },
  embryology: { icon: IconEmbryo, tile: '#2c6c9c' },
  andrology: { icon: IconSperm, tile: '#24827f' },
  cryostorage: { icon: IconCryoTank, tile: '#2f8bc2' },
  compliance: { icon: IconConsent, tile: '#2a8556' },
  billing: { icon: IconRupee, tile: '#a8731a' },
  reports: { icon: ChartColumn as AnyIcon, tile: '#55606f' },
  academy: { icon: GraduationCap as AnyIcon, tile: 'spectrum' },
  demo: { icon: Presentation as AnyIcon, tile: '#1c376b' },
  administration: { icon: UserCog as AnyIcon, tile: '#4a5160' },
  settings: { icon: Settings as AnyIcon, tile: '#6b7280' },
};

/** iOS-style app icon tile: white glyph on a soft vertical gradient of the module colour. */
export function AppIcon({ module, size = 'sm' }: { module: ModuleKey; size?: 'xs' | 'sm' | 'md' | 'lg' }) {
  const m = MODULE_ICON[module];
  const Icon = m.icon;
  return (
    <span className={`app-icon app-icon--${size} ${m.tile === 'spectrum' ? 'app-icon--spectrum' : ''}`} style={m.tile === 'spectrum' ? undefined : ({ ['--tile' as string]: m.tile } as React.CSSProperties)} aria-hidden>
      <Icon strokeWidth={2} />
    </span>
  );
}
