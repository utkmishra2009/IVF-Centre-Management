/* ==========================================================================
   Fluid motion helpers (Apple "Designing Fluid Interfaces", for the web).
   - spring(): critically/under-damped spring described by damping ratio +
     response, integrated on rAF, started from the CURRENT value and velocity
     so it can be interrupted and re-targeted at any instant.
   - project(): momentum projection (Apple's exponential-decay form).
   - rubberband(): progressive resistance past a boundary.
   - haptic(): tiny vibration on meaningful commits only (where supported).
   ========================================================================== */

export const prefersReducedMotion = () =>
  typeof window === 'undefined' ||
  /jsdom/i.test(navigator.userAgent) ||
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export interface SpringOpts {
  /** 1 = critically damped (no overshoot). <1 bounces. */
  damping?: number;
  /** Seconds to (roughly) reach the target. Not a duration. */
  response?: number;
  /** Initial velocity in units / second (hand-off from a gesture). */
  velocity?: number;
  onUpdate: (v: number) => void;
  onRest?: () => void;
}

export function spring(from: number, to: number, o: SpringOpts): () => void {
  const damping = o.damping ?? 1;
  const response = o.response ?? 0.35;
  if (prefersReducedMotion()) {
    o.onUpdate(to);
    o.onRest?.();
    return () => {};
  }
  const stiffness = Math.pow((2 * Math.PI) / response, 2);
  const c = 4 * Math.PI * damping / response; // mass = 1
  let x = from;
  let v = o.velocity ?? 0;
  let last = performance.now();
  let raf = 0;
  let stopped = false;
  const step = (now: number) => {
    if (stopped) return;
    let dt = Math.min(0.064, (now - last) / 1000);
    last = now;
    // sub-step for stability
    while (dt > 0) {
      const h = Math.min(dt, 1 / 240);
      const a = -stiffness * (x - to) - c * v;
      v += a * h;
      x += v * h;
      dt -= h;
    }
    if (Math.abs(x - to) < 0.3 && Math.abs(v) < 4) {
      o.onUpdate(to);
      o.onRest?.();
      return;
    }
    o.onUpdate(x);
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
  };
}

export function project(velocity: number, decelerationRate = 0.998) {
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

export function rubberband(overshoot: number, dimension: number, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

export function haptic(kind: 'light' | 'success' | 'warning' = 'light') {
  try {
    navigator.vibrate?.(kind === 'success' ? [8, 40, 12] : kind === 'warning' ? [20, 50, 20] : 8);
  } catch {
    /* unsupported */
  }
}

/** Velocity tracker over the last ~100 ms of pointer samples. */
export class VelocityTracker {
  private s: { t: number; y: number }[] = [];
  add(y: number) {
    const t = performance.now();
    this.s.push({ t, y });
    while (this.s.length > 2 && t - this.s[0].t > 100) this.s.shift();
  }
  velocity() {
    if (this.s.length < 2) return 0;
    const a = this.s[0];
    const b = this.s[this.s.length - 1];
    const dt = (b.t - a.t) / 1000;
    return dt > 0 ? (b.y - a.y) / dt : 0;
  }
  reset() {
    this.s = [];
  }
}
