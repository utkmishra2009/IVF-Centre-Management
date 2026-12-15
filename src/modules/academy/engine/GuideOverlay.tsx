/* ==========================================================================
   Guide engine UI — spotlight + coach card.
   Interactive mode: the user performs each action; clicks outside the
   spotlight are treated as a wrong action (explained politely), with Hint
   and Show me. Auto mode: the engine navigates, highlights, performs clicks
   and advances on a timer (speed adjustable). Never advances an interactive
   step on its own unless the user chooses Skip or Show me.
   ========================================================================== */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CircleCheck,
  CornerUpLeft,
  Eye,
  GitBranch,
  Lightbulb,
  ListOrdered,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useGuide } from './guide';
import { useUi } from '../../../store/ui';
import { flowTitle } from './flows';
import { useSession } from '../../../store/session';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const PAD = 6;
const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function isVisible(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return false;
  if (window.innerWidth < 1024 && el.closest('.sidebar') && !el.closest('.sidebar.is-open')) return false;
  return true;
}

export function GuideOverlay() {
  const g = useGuide();
  const session = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const { setMobileNavOpen, closeLearn } = useUi();
  const step = g.flow?.steps[g.index];
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [missing, setMissing] = useState(false);
  const [done, setDone] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const [hint, setHint] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [refind, setRefind] = useState(0);
  const [mini, setMini] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const running = !!g.flow && !g.finished && !g.paused;
  const stepKey = `${g.flow?.id}:${g.index}`;
  // Steps that work inside a large form start minimised, so the card never covers the form’s own buttons.
  useEffect(() => { setMini(!!step?.cardAt && g.mode === 'interactive'); }, [stepKey]); // eslint-disable-line react-hooks/exhaustive-deps

  /* reset per step */
  useEffect(() => {
    setDone(false);
    setFeedback(null);
    setMistakes(0);
    setHint(false);
    setEl(null);
    setRect(null);
    setMissing(false);
    setListOpen(false);
    if (step && step.target !== 'learn-panel') closeLearn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey]);

  /* hand over to another role for this step */
  useEffect(() => {
    if (!step?.asRole || g.paused || g.finished || step.asRole === session.role) return;
    session.switchRole(step.asRole);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey, g.paused]);

  /* navigate to the step's screen */
  useEffect(() => {
    if (!step?.route || g.paused || g.finished) return;
    const cur = decodeURIComponent(location.pathname + location.search);
    if (cur !== decodeURIComponent(step.route)) navigate(step.route);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey, g.paused]);

  /* locate the target (graceful fallback if it never appears) */
  useEffect(() => {
    if (!step?.target || !g.flow || g.finished || g.paused) return;
    let cancelled = false;
    const t0 = Date.now();
    let timer = 0;
    const find = () => {
      if (cancelled) return;
      const found = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour~="${CSS.escape(step.target!)}"]`)).find(isVisible);
      if (found) {
        setEl(found);
        setMissing(false);
        found.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' });
        return;
      }
      if (step.target!.startsWith('nav-') && window.innerWidth < 1024 && document.querySelector(`[data-tour~="${CSS.escape(step.target!)}"]`)) setMobileNavOpen(true);
      if (Date.now() - t0 > 4500) {
        setMissing(true);
        return;
      }
      timer = window.setTimeout(find, 150);
    };
    timer = window.setTimeout(find, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey, location.pathname, location.search, g.paused, refind]);

  /* track the target's position */
  useEffect(() => {
    if (!el) return;
    let raf = 0;
    const tick = () => {
      if (!el.isConnected) {
        setEl(null);
        setRect(null);
        setRefind((n) => n + 1);
        return;
      }
      const r = el.getBoundingClientRect();
      setRect((p) => (p && Math.abs(p.x - r.left) < 0.5 && Math.abs(p.y - r.top) < 0.5 && Math.abs(p.w - r.width) < 0.5 && Math.abs(p.h - r.height) < 0.5 ? p : { x: r.left, y: r.top, w: r.width, h: r.height }));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [el]);

  const complete = useCallback(() => {
    setDone(true);
    setFeedback(null);
    window.setTimeout(() => g.next(), g.mode === 'auto' ? 300 : 650);
  }, [g]);

  /* validate the user's action */
  useEffect(() => {
    if (!running || !step || done) return;
    if (step.action === 'click' && el) {
      const h = (e: MouseEvent) => {
        if (el.contains(e.target as Node)) complete();
      };
      document.addEventListener('click', h, true);
      return () => document.removeEventListener('click', h, true);
    }
    if (step.action === 'event' && step.event) {
      const h = (e: Event) => {
        if ((e as CustomEvent<{ type: string }>).detail?.type === step.event) complete();
      };
      window.addEventListener('ivf:action', h);
      return () => window.removeEventListener('ivf:action', h);
    }
  }, [running, step, el, done, complete]);

  /* auto mode: perform and advance */
  useEffect(() => {
    if (!running || g.mode !== 'auto' || !step) return;
    if (step.action === 'event') {
      g.setPaused(true);
      return;
    }
    if (step.target && !el && !missing) return; // wait for the target first
    const words = `${step.title} ${step.body}`.split(/\s+/).length;
    const dwell = Math.min(10000, 2400 + words * 190) / g.speed;
    const timers: number[] = [];
    if (step.action === 'click' && el) timers.push(window.setTimeout(() => el.click(), Math.min(1700, dwell * 0.5)));
    timers.push(window.setTimeout(() => g.next(), dwell));
    return () => timers.forEach(clearTimeout);
  }, [running, g.mode, g.speed, stepKey, !!el, missing]); // eslint-disable-line react-hooks/exhaustive-deps

  /* keyboard: ← → Esc */
  useEffect(() => {
    if (!g.flow) return;
    const h = (e: KeyboardEvent) => {
      if (/input|textarea|select/i.test((e.target as HTMLElement)?.tagName ?? '')) return;
      if (e.key === 'Escape') g.setPaused(true);
      if (e.key === 'ArrowRight' && (g.mode === 'auto' || step?.action === 'read' || missing)) g.next();
      if (e.key === 'ArrowLeft') g.prev();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [g, step, missing]);

  if (!g.flow || !step) return null;

  const total = g.flow.steps.length;
  const pct = g.finished ? 100 : Math.round((g.index / total) * 100);
  const isJourney = g.flow.kind === 'journey';

  /* ---------- paused pill ---------- */
  if (g.paused && !g.finished)
    return createPortal(
      <div className="guide-pill" role="status">
        <span className="guide-pill__bar" style={{ width: `${pct}%` }} aria-hidden />
        <span>
          <strong>Paused</strong> · {g.flow.title} · step {g.index + 1}/{total}
        </span>
        <button type="button" className="btn btn--sm btn--primary" onClick={() => g.setPaused(false)}>
          <Play aria-hidden /> Resume
        </button>
        <button type="button" className="btn btn--sm btn--ghost" onClick={g.exit} aria-label="Exit demonstration">
          <X aria-hidden />
        </button>
      </div>,
      document.body,
    );

  const wrong = () => {
    if (g.mode === 'auto') {
      g.setPaused(true);
      return;
    }
    const n = mistakes + 1;
    setMistakes(n);
    setHint(true);
    setFeedback(n === 1 ? 'That’s outside the highlighted area — no harm done.' : 'Still not quite. Use “Show me” if you’d like help.');
  };

  const showMe = () => {
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
    if (step.action === 'click' || (step.action === 'event' && el.tagName === 'BUTTON')) {
      setFeedback('Here it is — doing it for you.');
      window.setTimeout(() => el.click(), 500);
    } else {
      setHint(true);
      setFeedback('The highlighted area is where this happens.');
      el.classList.add('guide-flash');
      window.setTimeout(() => el.classList.remove('guide-flash'), 1400);
    }
  };

  const canNext = g.mode === 'auto' || step.action === 'read' || !step.action || done || missing;
  const block = running && g.mode === 'interactive' && step.action !== 'read' && !!rect && !missing;
  const r = rect ? { x: rect.x - PAD, y: rect.y - PAD, w: rect.w + PAD * 2, h: rect.h + PAD * 2 } : null;
  const cardLeft = step.cardAt === 'left' || (!step.cardAt && r && window.innerWidth >= 1024 && r.x + r.w > window.innerWidth - 440 && r.y + r.h > window.innerHeight - 380);
  const cardTop = step.cardAt === 'top' && window.innerWidth >= 1024;

  return createPortal(
    <>
      {/* dimmer with a hole; blocks only in interactive click/event steps */}
      {running && r && (
        <div className={`guide-dim ${block ? 'is-blocking' : ''}`} aria-hidden>
          <div style={{ left: 0, top: 0, width: '100%', height: Math.max(0, r.y) }} onClick={wrong} />
          <div style={{ left: 0, top: r.y + r.h, width: '100%', bottom: 0 }} onClick={wrong} />
          <div style={{ left: 0, top: r.y, width: Math.max(0, r.x), height: r.h }} onClick={wrong} />
          <div style={{ left: r.x + r.w, top: r.y, right: 0, height: r.h }} onClick={wrong} />
          <div className={`guide-ring ${done ? 'is-done' : ''}`} style={{ left: r.x, top: r.y, width: r.w, height: r.h }} />
        </div>
      )}

      <div ref={cardRef} className={`guide-card ${cardLeft ? 'is-left' : ''} ${cardTop ? 'is-top' : ''} ${mini ? 'is-mini' : ''}`} role="dialog" aria-label={`${g.flow.title} — guided ${g.mode === 'auto' ? 'demonstration' : 'walkthrough'}`}>
        <div className="guide-card__progress" aria-hidden>
          <span style={{ width: `${pct}%` }} />
        </div>
        <div className="guide-card__head">
          <span className="guide-card__kind">
            {g.flow.kind === 'tutorial' ? 'Tutorial' : g.flow.kind === 'role' ? 'Role tour' : g.flow.kind === 'journey' ? 'IVF journey' : 'Scenario'} · {g.mode === 'auto' ? 'Self-running' : 'Interactive'}
          </span>
          <span>
            <button type="button" className="icon-btn guide-card__close" onClick={() => setMini((m) => !m)} aria-label={mini ? 'Expand guide' : 'Minimise guide'} aria-expanded={!mini}>
              {mini ? <Maximize2 /> : <Minimize2 />}
            </button>
            <button type="button" className="icon-btn guide-card__close" onClick={g.exit} aria-label="Exit demonstration">
              <X />
            </button>
          </span>
        </div>

        {g.finished ? (
          <div className="guide-card__body">
            <div className="guide-done">
              <CircleCheck aria-hidden />
              <div>
                <h3>{g.flow.title} — complete</h3>
                <p className="muted">Saved to your Academy progress. All records shown are fictional demo data.</p>
              </div>
            </div>
            <div className="guide-card__actions">
              {g.returnTo && (
                <button type="button" className="btn btn--primary" onClick={g.resumeParent}>
                  <CornerUpLeft aria-hidden /> Back to {flowTitle(g.returnTo.flowId)}
                </button>
              )}
              <button type="button" className="btn" onClick={g.restart}>
                <RotateCcw aria-hidden /> Repeat
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  g.exit();
                  navigate('/academy');
                }}
              >
                IVF Academy
              </button>
            </div>
          </div>
        ) : (
          <div className="guide-card__body">
            <div className="guide-card__step">
              {isJourney && step.stageNo ? <span className="guide-card__stage">Stage {String(step.stageNo).padStart(2, '0')}</span> : <span className="guide-card__stage">Step {g.index + 1} of {total}</span>}
              <h3>{step.title}</h3>
            </div>
            <p className="guide-card__text">{step.body}</p>

            {step.meta && (
              <dl className="guide-meta">
                {step.meta.why && (<><dt>Why</dt><dd>{step.meta.why}</dd></>)}
                {step.meta.department && (<><dt>Department</dt><dd>{step.meta.department}</dd></>)}
                {step.meta.role && (<><dt>Who</dt><dd>{step.meta.role}</dd></>)}
                {step.meta.entry && (<><dt>Entered</dt><dd>{step.meta.entry}</dd></>)}
                {step.meta.output && (<><dt>Result</dt><dd>{step.meta.output}</dd></>)}
                {step.meta.next && (<><dt>Next</dt><dd>{step.meta.next}</dd></>)}
              </dl>
            )}

            {g.mode === 'interactive' && step.action && step.action !== 'read' && !done && !missing && (
              <p className="guide-task">
                <ArrowRight aria-hidden /> {step.action === 'click' ? 'Click the highlighted element to continue.' : 'Complete the highlighted task — it continues automatically.'}
              </p>
            )}
            {done && (
              <p className="guide-ok">
                <CircleCheck aria-hidden /> Done
              </p>
            )}
            {feedback && <p className="guide-warn" role="status"><TriangleAlert aria-hidden /> {feedback}</p>}
            {hint && step.hint && <p className="guide-hint"><Lightbulb aria-hidden /> {step.hint}</p>}
            {missing && (
              <p className="guide-warn" role="status">
                <TriangleAlert aria-hidden /> This part of the screen isn’t visible right now (it can depend on the role or on changed data). You can continue — nothing is broken.
              </p>
            )}

            {step.branches && (
              <div className="guide-branches">
                {step.branches.map((b) => (
                  <button key={b.flowId} type="button" className="guide-branch" onClick={() => g.branch(b.flowId)}>
                    <GitBranch aria-hidden /> {b.label}
                  </button>
                ))}
              </div>
            )}

            <div className="guide-card__actions">
              <button type="button" className="btn btn--icon" onClick={g.prev} disabled={g.index === 0} aria-label="Previous step">
                <ArrowLeft />
              </button>
              {g.mode === 'auto' ? (
                <button type="button" className="btn btn--icon" onClick={() => g.setPaused(true)} aria-label="Pause">
                  <Pause />
                </button>
              ) : (
                step.action !== 'read' && !done && (
                  <>
                    {step.hint && !hint && (
                      <button type="button" className="btn btn--sm btn--ghost" onClick={() => setHint(true)}>
                        <Lightbulb aria-hidden /> Hint
                      </button>
                    )}
                    {el && (
                      <button type="button" className="btn btn--sm btn--ghost" onClick={showMe}>
                        <Eye aria-hidden /> Show me
                      </button>
                    )}
                  </>
                )
              )}
              <span style={{ flex: 1 }} />
              {!canNext && (
                <button type="button" className="btn btn--sm btn--ghost" onClick={g.next} title="Skip this step">
                  <SkipForward aria-hidden /> Skip
                </button>
              )}
              <button type="button" className="btn btn--primary" onClick={g.next} disabled={!canNext}>
                {g.index === total - 1 ? 'Finish' : 'Next'} <ArrowRight aria-hidden />
              </button>
            </div>

            <div className="guide-card__foot">
              <div className="popover-anchor">
                <button type="button" className="link-btn" onClick={() => setListOpen((o) => !o)} aria-expanded={listOpen}>
                  <ListOrdered size={13} /> All {isJourney ? 'stages' : 'steps'}
                </button>
                {listOpen && (
                  <ol className="guide-list">
                    {g.flow.steps.map((s, i) => (
                      <li key={i}>
                        <button type="button" aria-current={i === g.index} onClick={() => (setListOpen(false), g.go(i))}>
                          <span className="mono">{String(s.stageNo ?? i + 1).padStart(2, '0')}</span> {s.title}
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
              <button type="button" className="link-btn" onClick={g.restart}>
                <RotateCcw size={13} /> Restart
              </button>
              {g.flow.kind !== 'tutorial' && (
                <button type="button" className="link-btn" onClick={() => g.setMode(g.mode === 'auto' ? 'interactive' : 'auto')}>
                  {g.mode === 'auto' ? 'Switch to interactive' : 'Switch to self-running'}
                </button>
              )}
              {g.mode === 'auto' && (
                <label className="guide-speed">
                  Speed
                  <select value={g.speed} onChange={(e) => g.setSpeed(Number(e.target.value))} aria-label="Presentation speed">
                    <option value={0.6}>Slow</option>
                    <option value={1}>Normal</option>
                    <option value={1.6}>Fast</option>
                  </select>
                </label>
              )}
              {g.returnTo && (
                <button type="button" className="link-btn" onClick={g.resumeParent}>
                  <CornerUpLeft size={13} /> Back to journey
                </button>
              )}
            </div>
          </div>
        )}
        <p className="guide-card__legal">Fictional demo data · educational, not medical advice</p>
      </div>
    </>,
    document.body,
  );
}
