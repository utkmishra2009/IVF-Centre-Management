import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  Ban,
  CalendarClock,
  Check,
  CheckCheck,
  CircleDashed,
  CircleDot,
  CircleX,
  Clock3,
  FileSignature,
  Flame,
  Hourglass,
  Pause,
  PenLine,
  Play,
  Snowflake,
  Sparkles,
  TriangleAlert,
  UserCheck,
  UserX,
} from 'lucide-react';

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'teal' | 'violet' | 'navy' | 'outline';

const STATUS_TONE: Record<string, Tone> = {
  // cycles & stages
  Active: 'teal',
  'In Progress': 'teal',
  Planned: 'info',
  Pending: 'warning',
  'Not Started': 'neutral',
  Completed: 'success',
  'On Hold': 'warning',
  Cancelled: 'danger',
  // couples
  New: 'info',
  'Under Assessment': 'info',
  'In Treatment': 'teal',
  'Follow-up': 'violet',
  Inactive: 'neutral',
  // appointments
  Scheduled: 'info',
  Arrived: 'teal',
  'In Consultation': 'violet',
  'No Show': 'danger',
  // clinical / review
  Draft: 'warning',
  Final: 'success',
  'Pending Review': 'warning',
  Reviewed: 'success',
  Ordered: 'info',
  Resulted: 'teal',
  // lab
  'In Culture': 'violet',
  Transferred: 'teal',
  Frozen: 'info',
  Thawed: 'violet',
  Biopsied: 'violet',
  Discarded: 'neutral',
  Arrested: 'neutral',
  Collected: 'info',
  Analysed: 'teal',
  Prepared: 'teal',
  Used: 'success',
  Cryopreserved: 'info',
  Stored: 'info',
  'Transferred Out': 'neutral',
  Disposed: 'neutral',
  // consent
  Signed: 'warning',
  Verified: 'success',
  Expired: 'danger',
  Withdrawn: 'danger',
  Alert: 'danger',
  // billing
  Issued: 'info',
  'Partially Paid': 'warning',
  Paid: 'success',
  Overdue: 'danger',
  Generated: 'info',
  'Pending Payment': 'info',
  'Refund Pending': 'warning',
  'Partially Refunded': 'warning',
  Refunded: 'neutral',
  Adjusted: 'neutral',
  'Pending Approval': 'warning',
  Approved: 'teal',
  Rejected: 'danger',
  Processed: 'success',
  Utilised: 'teal',
  Reversed: 'neutral',
  Closed: 'neutral',
  Shared: 'violet',
  Accepted: 'success',
  'Pending Discussion': 'warning',
  Revised: 'neutral',
  'Converted to Invoice': 'success',
  // appointments (extended)
  Booked: 'info',
  'Checked in': 'teal',
  Waiting: 'teal',
  Rescheduled: 'neutral',
  'Payment pending': 'warning',
  'Package covered': 'teal',
  Waived: 'neutral',
  'Not applicable': 'neutral',
  // meds
  Upcoming: 'info',
  Discontinued: 'neutral',
  Given: 'success',
  Missed: 'danger',
  'Self-administered': 'teal',
  // compliance
  Open: 'warning',
  Done: 'success',
  // results
  Positive: 'success',
  Negative: 'neutral',
  Confirmed: 'success',
  'Not confirmed': 'neutral',
};

export function toneFor(status: string): Tone {
  return STATUS_TONE[status] ?? 'neutral';
}

export function Badge({ tone = 'neutral', children, dot }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={`badge ${tone === 'neutral' ? '' : `badge--${tone}`}`}>
      {dot && <span className="badge__dot" aria-hidden />}
      {children}
    </span>
  );
}

/* A glyph per status so state never rests on colour alone (colour-blind safe,
   scannable at a glance). Falls back to a tone-based glyph. */
const STATUS_GLYPH: Record<string, LucideIcon> = {
  Active: Play,
  'In Progress': Play,
  Planned: CalendarClock,
  Scheduled: CalendarClock,
  Upcoming: CalendarClock,
  Pending: Hourglass,
  'Pending Review': Hourglass,
  'Not Started': CircleDashed,
  Completed: CheckCheck,
  Done: CheckCheck,
  Final: CheckCheck,
  Reviewed: Check,
  Verified: CheckCheck,
  Paid: CheckCheck,
  Given: Check,
  Used: Check,
  Confirmed: Check,
  Positive: Check,
  'On Hold': Pause,
  Cancelled: Ban,
  Discontinued: Ban,
  Withdrawn: Ban,
  'No Show': UserX,
  Missed: CircleX,
  Expired: CircleX,
  Alert: TriangleAlert,
  Arrived: UserCheck,
  'In Consultation': CircleDot,
  New: Sparkles,
  Draft: PenLine,
  Signed: FileSignature,
  Frozen: Snowflake,
  Cryopreserved: Snowflake,
  Stored: Snowflake,
  Thawed: Flame,
  'In Culture': CircleDot,
  'Partially Paid': Clock3,
  Issued: Clock3,
  Generated: Clock3,
  Overdue: TriangleAlert,
  'Pending Approval': Hourglass,
  'Refund Pending': Hourglass,
  Approved: Check,
  Processed: CheckCheck,
  Rejected: CircleX,
  Booked: CalendarClock,
  'Checked in': UserCheck,
  Waiting: Hourglass,
  Rescheduled: CalendarClock,
  'Package covered': Check,
  'Payment pending': Clock3,
  Shared: CircleDot,
  Accepted: CheckCheck,
  'Converted to Invoice': CheckCheck,
  Revised: PenLine,
  Open: Clock3,
};
const TONE_GLYPH: Partial<Record<Tone, LucideIcon>> = { success: Check, warning: Clock3, danger: TriangleAlert, info: CircleDot, teal: Play, violet: CircleDot };

export function StatusBadge({ status, size }: { status: string; size?: 'sm' }) {
  const tone = toneFor(status);
  const Glyph = STATUS_GLYPH[status] ?? TONE_GLYPH[tone] ?? CircleDot;
  return (
    <span className={`tag tag--${tone} ${size === 'sm' ? 'tag--sm' : ''}`} data-status={status}>
      <Glyph aria-hidden strokeWidth={2.4} />
      {status}
    </span>
  );
}

/** Neutral category tag (treatment type, consent type, procedure type…) */
const TYPE_TINT: Record<string, string> = { IVF: '#3a5ba8', ICSI: '#6a3f78', IUI: '#24827f', FET: '#2f8bc2', OPU: '#de4a2f', 'Embryo Transfer': '#8c466a', 'Frozen Embryo Transfer': '#2f8bc2' };
export function TypeTag({ type }: { type: string }) {
  const tint = TYPE_TINT[type] ?? '#5f6470';
  return (
    <span className="type-tag" style={{ ['--tint' as string]: tint } as React.CSSProperties}>
      {type}
    </span>
  );
}

export function DemoTag({ label = 'Demo data' }: { label?: string }) {
  return <span className="demo-tag">{label}</span>;
}
