import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { haptic, prefersReducedMotion, project, rubberband, spring, VelocityTracker } from '../../utils/motion';

const isSheet = () => typeof window !== 'undefined' && window.matchMedia?.('(max-width: 767px)').matches;

/**
 * Interactive drawer / bottom-sheet physics.
 * - Desktop: panel slides in from the right and leaves the same way.
 * - Mobile: bottom sheet you can grab by its handle/header and fling down.
 *   Tracks 1:1 from the grab point, projects momentum at release, rubber-bands
 *   when pulled up, and settles with a damping-0.8 spring (sheet values).
 *   Every motion starts from the live position, so it can be grabbed mid-flight.
 */
function useSheetPhysics(onClose: () => void) {
  const panel = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const pos = useRef(0);
  const stop = useRef<() => void>(() => {});
  const closing = useRef(false);

  const axis = () => (isSheet() ? 'Y' : 'X');
  const extent = () => {
    const el = panel.current;
    if (!el) return 400;
    return axis() === 'Y' ? el.offsetHeight : el.offsetWidth;
  };
  const paint = useCallback((v: number) => {
    pos.current = v;
    const el = panel.current;
    if (!el) return;
    el.style.transform = axis() === 'Y' ? `translate3d(0, ${v}px, 0)` : `translate3d(${v}px, 0, 0)`;
    const p = Math.max(0, Math.min(1, 1 - v / Math.max(1, extent())));
    if (scrim.current) scrim.current.style.opacity = String(p);
  }, []);

  // Enter: spring from off-screen to 0 (critically damped — nothing was thrown).
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const el = panel.current;
    if (!el) return;
    el.style.animation = 'none';
    paint(extent());
    stop.current = spring(extent(), 0, { damping: 1, response: 0.38, onUpdate: paint });
    return () => stop.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dismiss = useCallback(
    (velocity = 0) => {
      if (closing.current) return;
      closing.current = true;
      stop.current();
      if (prefersReducedMotion()) return onClose();
      stop.current = spring(pos.current, extent() + 24, { damping: 1, response: 0.3, velocity, onUpdate: paint, onRest: onClose });
    },
    [onClose, paint],
  );

  // Drag (mobile sheet only), from the head/handle.
  const drag = useRef<{ start: number; from: number; vt: VelocityTracker; id: number; moved: boolean } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if (!isSheet() || closing.current) return;
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
    stop.current(); // grab mid-flight: continue from the live value
    drag.current = { start: e.clientY, from: pos.current, vt: new VelocityTracker(), id: e.pointerId, moved: false };
    drag.current.vt.add(e.clientY);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    d.vt.add(e.clientY);
    const raw = d.from + (e.clientY - d.start);
    if (!d.moved && Math.abs(e.clientY - d.start) < 6) return; // hysteresis
    d.moved = true;
    paint(raw < 0 ? rubberband(raw, extent()) : raw);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.moved) return;
    const v = d.vt.velocity();
    const projected = pos.current + project(v, 0.99);
    if (projected > extent() * 0.5 || v > 900) {
      haptic('light');
      dismiss(v);
    } else {
      stop.current = spring(pos.current, 0, { damping: 0.8, response: 0.3, velocity: v, onUpdate: paint });
    }
  };
  return { panel, scrim, dismiss, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp } };
}

function useEscape(onClose: () => void) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
}

function useFocusOnOpen<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => prev?.focus?.();
  }, []);
  return ref;
}

export function Drawer({
  title,
  subtitle,
  onClose,
  children,
  footer,
  wide,
  recordLabel = true,
}: {
  recordLabel?: boolean;
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const phys = useSheetPhysics(onClose);
  useEscape(() => phys.dismiss());
  const ref = useFocusOnOpen<HTMLDivElement>();
  const id = useId();
  const setRefs = (el: HTMLDivElement | null) => {
    (ref as React.MutableRefObject<HTMLDivElement | null>).current = el;
    phys.panel.current = el;
  };
  return createPortal(
    <>
      <div className="scrim" onClick={() => phys.dismiss()} aria-hidden ref={phys.scrim} />
      <div className={`drawer ${wide ? 'drawer--wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} ref={setRefs} data-tour="drawer">
        <div className="drawer__grab" {...phys.handlers} aria-hidden>
          <span />
        </div>
        <div className="drawer__head" {...phys.handlers}>
          <div style={{ minWidth: 0 }}>
            {recordLabel && <span className="fictional">Demo data – fictional record</span>}
            <h2 id={id}>{title}</h2>
            {subtitle && <div className="muted" style={{ fontSize: 'var(--fs-12)', marginTop: 4 }}>{subtitle}</div>}
          </div>
          <button type="button" className="btn btn--ghost btn--icon btn--sm drawer__close" onClick={() => phys.dismiss()} aria-label="Close">
            <X />
          </button>
        </div>
        <div className="drawer__body">{children}</div>
        {footer && <div className="drawer__foot">{footer}</div>}
      </div>
    </>,
    document.body,
  );
}

export function Dialog({
  title,
  children,
  onClose,
  footer,
  tour,
}: {
  title: ReactNode;
  children: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  /** data-tour key for guided demos (spotlights the whole dialog). */
  tour?: string;
}) {
  useEscape(onClose);
  const ref = useFocusOnOpen<HTMLDivElement>();
  const id = useId();
  return createPortal(
    <div className="dialog-wrap">
      <div className="scrim" onClick={onClose} aria-hidden />
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} ref={ref} style={{ zIndex: 1 }} data-tour={tour}>
        <div className="dialog__head">
          <h2 id={id}>{title}</h2>
        </div>
        <div className="dialog__body">{children}</div>
        {footer && <div className="dialog__foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** Confirmation for irreversible demo transactions; optionally requires a reason. */
export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  danger,
  requireReason,
  onConfirm,
  onClose,
}: {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  requireReason?: boolean;
  onConfirm: (reason: string) => void | Promise<void>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const invalid = requireReason && reason.trim().length < 5;
  return (
    <Dialog
      title={title}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn--danger' : 'btn--primary'}`}
            disabled={invalid || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm(reason.trim());
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </>
      }
    >
      <div style={{ display: 'grid', gap: 12 }}>
        <div>{message}</div>
        {requireReason && (
          <label className="field">
            <span className="field__label">
              Reason <span className="field__req">*</span>
            </span>
            <textarea className="textarea" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Document the reason (minimum 5 characters)" />
          </label>
        )}
      </div>
    </Dialog>
  );
}
