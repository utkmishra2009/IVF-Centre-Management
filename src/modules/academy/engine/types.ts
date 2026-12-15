import type { RoleId } from '../../../types/entities';

export type GuideMode = 'auto' | 'interactive';

export interface GuideStep {
  title: string;
  body: string;
  /** Route to open before the step (tokens already resolved). */
  route?: string;
  /** data-tour key of the element to spotlight. */
  target?: string;
  /** click = user must click the target; event = wait for a transaction event; read = Next. */
  action?: 'click' | 'read' | 'event';
  event?: string;
  hint?: string;
  /** Where the coach card sits when the target is large (so it never covers the controls the user must press). */
  cardAt?: 'top' | 'left';
  /** Switch to this role before the step (hand-over between departments inside one walkthrough). */
  asRole?: RoleId;
  /** Journey metadata */
  stageNo?: number;
  meta?: { why?: string; department?: string; role?: string; patient?: string; screen?: string; entry?: string; output?: string; next?: string };
  branches?: { label: string; flowId: string }[];
}

export interface GuideFlow {
  id: string;
  kind: 'journey' | 'tutorial' | 'scenario' | 'role';
  title: string;
  summary: string;
  minutes: number;
  objective?: string;
  prerequisites?: string;
  /** Switch to this demo role first, so the tour respects that role's permissions. */
  asRole?: RoleId;
  /** Restore this couple's seeded records first, so the tour is repeatable. */
  resetCouple?: number;
  steps: GuideStep[];
}
