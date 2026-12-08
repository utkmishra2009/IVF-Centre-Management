/* ==========================================================================
   Sofscript IVF icon set — domain glyphs Lucide doesn't have, drawn on the
   same 24pt grid, 1.75 stroke, round caps/joins, so they sit beside Lucide
   icons without looking foreign.
   ========================================================================== */
import type { CSSProperties, ReactNode } from 'react';

export interface IconProps {
  size?: number | string;
  className?: string;
  style?: CSSProperties;
  strokeWidth?: number;
  'aria-hidden'?: boolean;
  'aria-label'?: string;
}

function Svg({ size = 24, className, style, strokeWidth = 1.75, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden={rest['aria-label'] ? undefined : true}
      role={rest['aria-label'] ? 'img' : undefined}
      aria-label={rest['aria-label']}
    >
      {children}
    </svg>
  );
}

/** Two partners, one journey */
export const IconCouple = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3.5 19.5c0-3.1 2.4-5.4 5.5-5.4s5.5 2.3 5.5 5.4" />
    <circle cx="16.3" cy="9.3" r="2.6" />
    <path d="M15.6 14.2a5 5 0 0 1 .7-.05c2.4 0 4.2 1.9 4.2 4.6" />
  </Svg>
);

/** Today — calendar page with a “now” dot */
export const IconToday = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
    <circle cx="12" cy="15.2" r="1.9" fill="currentColor" stroke="none" />
  </Svg>
);

/** A treatment cycle — a loop with stages */
export const IconCycle = (p: IconProps) => (
  <Svg {...p}>
    <path d="M19.8 12a7.8 7.8 0 1 1-2.3-5.5" />
    <path d="M20 3.8V7.6h-3.8" />
    <circle cx="8.3" cy="12" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="15.7" cy="12" r="1.1" fill="currentColor" stroke="none" />
  </Svg>
);

/** Ovary with follicles (follicular monitoring) */
export const IconOvary = (p: IconProps) => (
  <Svg {...p}>
    <ellipse cx="12" cy="12" rx="8.6" ry="6.6" />
    <circle cx="9" cy="11" r="2.3" />
    <circle cx="14" cy="14" r="1.6" />
    <circle cx="15" cy="9.4" r="1.2" />
  </Svg>
);

/** Oocyte with corona and polar body */
export const IconOocyte = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="6.6" />
    <circle cx="12" cy="12" r="9.6" strokeDasharray="1.4 2.4" />
    <circle cx="15.6" cy="8.2" r="1.25" />
  </Svg>
);

/** 4-cell embryo (embryology laboratory) */
export const IconEmbryo = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.8" />
    <circle cx="9.8" cy="9.8" r="2.4" />
    <circle cx="14.2" cy="9.8" r="2.4" />
    <circle cx="9.8" cy="14.2" r="2.4" />
    <circle cx="14.2" cy="14.2" r="2.4" />
  </Svg>
);

/** Blastocyst — cavity with inner cell mass */
export const IconBlastocyst = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.8" />
    <circle cx="12" cy="12" r="6.6" strokeDasharray="2 1.6" />
    <ellipse cx="9.6" cy="9.8" rx="2.6" ry="1.8" fill="currentColor" stroke="none" opacity="0.45" />
  </Svg>
);

/** Sperm (andrology) */
export const IconSperm = (p: IconProps) => (
  <Svg {...p}>
    <ellipse cx="7.3" cy="7.3" rx="3.4" ry="2.5" transform="rotate(45 7.3 7.3)" />
    <path d="M9.7 9.7c1.8 1.8.4 3.4 2.2 5.2s3.4.4 5.2 2.2 1.1 2.6 2.4 3.9" />
  </Svg>
);

/** Liquid-nitrogen storage tank (cryostorage) */
export const IconCryoTank = (p: IconProps) => (
  <Svg {...p}>
    <path d="M10 6V3.4h4V6" />
    <rect x="6" y="6" width="12" height="15" rx="3.4" />
    <path d="M12 10.4v6.4M9.2 12l5.6 3.2M9.2 15.2l5.6-3.2" />
  </Svg>
);

/** Consent — signed document with a check */
export const IconConsent = (p: IconProps) => (
  <Svg {...p}>
    <path d="M14 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8z" />
    <path d="M14 3.5V8h4.5" />
    <path d="m9 11.6 1.7 1.7 3.3-3.3" />
    <path d="M8.6 17c.9-1.3 1.7-1.3 2.3 0s1.5 1.3 2.4 0" />
  </Svg>
);

/** Receipt with rupee (billing) */
export const IconRupee = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 3.5h12v17l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3-2 1.3z" />
    <path d="M9.4 7.6h5.2M9.4 10.2h5.2M12 7.6c1.7 0 2.4 1.1 2.4 2.4S13.3 12.6 11.4 12.6H9.4l3.9 3.6" />
  </Svg>
);

/** Ultrasound probe + wave (scan) */
export const IconScan = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7 3.5h4l1 5H6z" />
    <path d="M9 8.5v4" />
    <path d="M5 16a6 6 0 0 1 8 0M3 19a9 9 0 0 1 12 0" />
    <path d="M17 7l3-1.5M17 10.5h3.4M17 14l3 1.5" />
  </Svg>
);
