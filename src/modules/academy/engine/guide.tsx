import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { db } from '../../../data/db';
import { buildFlow } from './flows';
import type { GuideFlow, GuideMode } from './types';
import type { DemoContext } from '../../../data/scenarios';
import { coupleIdFor } from '../../../data/scenarios';
import { resetCouple } from '../../../services/repository';
import { useSession } from '../../../store/session';
import { useToast } from '../../../store/toast';
import { ROLE_BY_ID } from '../../../data/reference';
import { recordFlow } from '../progress';

interface Persisted {
  flowId: string;
  index: number;
  mode: GuideMode;
  speed: number;
  paused: boolean;
  returnTo?: { flowId: string; index: number; mode: GuideMode };
}

interface GuideState {
  flow: GuideFlow | null;
  index: number;
  mode: GuideMode;
  speed: number;
  paused: boolean;
  finished: boolean;
  returnTo?: Persisted['returnTo'];
  start: (flowId: string, mode?: GuideMode, opts?: { index?: number; keepReturn?: boolean }) => Promise<void>;
  go: (index: number) => void;
  next: () => void;
  prev: () => void;
  setPaused: (p: boolean) => void;
  setSpeed: (s: number) => void;
  setMode: (m: GuideMode) => void;
  restart: () => void;
  exit: () => void;
  branch: (flowId: string) => void;
  resumeParent: () => void;
}

const Ctx = createContext<GuideState | null>(null);
const KEY = 'sofscript-guide';

export async function loadDemoContext(): Promise<DemoContext> {
  const [date, keys] = await Promise.all([db.meta.get('seedDate'), db.meta.get('cycleKeys')]);
  return { yy: (date?.value ?? new Date().toISOString()).slice(2, 4), cycleKeys: keys ? JSON.parse(keys.value) : {} };
}

function persist(p: Persisted | null) {
  try {
    if (p) sessionStorage.setItem(KEY, JSON.stringify(p));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export function GuideProvider({ children }: { children: ReactNode }) {
  const { user, role, switchRole } = useSession();
  const toast = useToast();
  const [flow, setFlow] = useState<GuideFlow | null>(null);
  const [index, setIndex] = useState(0);
  const [mode, setModeState] = useState<GuideMode>('interactive');
  const [speed, setSpeedState] = useState(1);
  const [paused, setPausedState] = useState(false);
  const [finished, setFinished] = useState(false);
  const [returnTo, setReturnTo] = useState<Persisted['returnTo']>();

  const save = useCallback((patch: Partial<Persisted>) => {
    try {
      const cur = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Persisted | null;
      if (cur) persist({ ...cur, ...patch });
    } catch {
      /* ignore */
    }
  }, []);

  const start = useCallback<GuideState['start']>(
    async (flowId, m = 'interactive', opts = {}) => {
      const ctx = await loadDemoContext();
      const f = buildFlow(flowId, ctx);
      if (!f) {
        toast.error('Demonstration not found', flowId);
        return;
      }
      if (f.resetCouple && !opts.index) {
        try {
          await resetCouple(coupleIdFor(ctx, f.resetCouple));
        } catch (e) {
          toast.warning('Could not restore the scenario', e instanceof Error ? e.message : String(e));
        }
      }
      if (f.asRole && f.asRole !== role) {
        switchRole(f.asRole);
        toast.info(`Viewing as ${ROLE_BY_ID[f.asRole].name}`, 'This walkthrough uses that role’s menus and permissions.');
      }
      const rt = opts.keepReturn ? returnTo : undefined;
      setFlow(f);
      setIndex(opts.index ?? 0);
      setModeState(m);
      setPausedState(false);
      setFinished(false);
      setReturnTo(rt);
      persist({ flowId, index: opts.index ?? 0, mode: m, speed, paused: false, returnTo: rt });
    },
    [role, switchRole, toast, speed, returnTo],
  );

  // resume after a page refresh
  useEffect(() => {
    if (!user || flow) return;
    try {
      const p = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Persisted | null;
      if (p) {
        void loadDemoContext().then((ctx) => {
          const f = buildFlow(p.flowId, ctx);
          if (!f) return persist(null);
          setFlow(f);
          setIndex(Math.min(p.index, f.steps.length - 1));
          setModeState(p.mode);
          setSpeedState(p.speed);
          setPausedState(true);
          setReturnTo(p.returnTo);
        });
      }
    } catch {
      /* ignore */
    }
  }, [user, flow]);

  const go = useCallback(
    (i: number) => {
      if (!flow) return;
      if (i >= flow.steps.length) {
        setFinished(true);
        if (user) recordFlow(user.id, flow.id, mode);
        return;
      }
      const n = Math.max(0, i);
      setIndex(n);
      setFinished(false);
      save({ index: n });
    },
    [flow, user, mode, save],
  );

  const value = useMemo<GuideState>(
    () => ({
      flow,
      index,
      mode,
      speed,
      paused,
      finished,
      returnTo,
      start,
      go,
      next: () => go(index + 1),
      prev: () => go(index - 1),
      setPaused: (p) => {
        setPausedState(p);
        save({ paused: p });
      },
      setSpeed: (s) => {
        setSpeedState(s);
        save({ speed: s });
      },
      setMode: (m) => {
        setModeState(m);
        save({ mode: m });
      },
      restart: () => {
        setFinished(false);
        go(0);
        setPausedState(false);
      },
      exit: () => {
        setFlow(null);
        setFinished(false);
        setReturnTo(undefined);
        persist(null);
      },
      branch: (flowId) => {
        if (!flow) return;
        const rt = { flowId: flow.id, index, mode };
        setReturnTo(rt);
        void start(flowId, mode, { keepReturn: false }).then(() => {
          setReturnTo(rt);
          save({ returnTo: rt });
        });
      },
      resumeParent: () => {
        if (!returnTo) return;
        const r = returnTo;
        setReturnTo(undefined);
        void start(r.flowId, r.mode, { index: r.index });
      },
    }),
    [flow, index, mode, speed, paused, finished, returnTo, start, go, save],
  );

  // QA hook used by the automated browser walkthrough of every flow
  useEffect(() => {
    const w = window as unknown as { __guideStart?: GuideState['start']; __guideExit?: () => void };
    w.__guideStart = value.start;
    w.__guideExit = value.exit;
  }, [value.start, value.exit]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useGuide(): GuideState {
  const c = useContext(Ctx);
  if (!c) throw new Error('useGuide must be used inside GuideProvider');
  return c;
}
