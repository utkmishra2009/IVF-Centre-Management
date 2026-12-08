import type { ReactNode } from 'react';
import { Check } from 'lucide-react';

/** Numbered step rail for multi-step tasks. Earlier steps stay clickable (non-linear back-navigation). */
export function StepRail({ steps, current, onStep, done }: { steps: string[]; current: number; onStep?: (i: number) => void; done?: (i: number) => boolean }) {
  return (
    <ol className="steprail" aria-label="Progress">
      {steps.map((s, i) => {
        const isDone = done ? done(i) && i !== current : i < current;
        const reachable = i <= current || isDone;
        return (
          <li key={s} className={`steprail__item ${i === current ? 'is-now' : ''} ${isDone ? 'is-done' : ''}`}>
            <button type="button" disabled={!reachable || !onStep} onClick={() => onStep?.(i)} aria-current={i === current ? 'step' : undefined}>
              <span className="steprail__n" aria-hidden>{isDone ? <Check strokeWidth={3} /> : i + 1}</span>
              <span className="steprail__l">{s}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Wizard footer: Back / Next with an explanation when Next is unavailable. */
export function WizardFoot({ onBack, onNext, nextLabel = 'Continue', blocked, busy, extra }: { onBack?: () => void; onNext?: () => void; nextLabel?: ReactNode; blocked?: string | null; busy?: boolean; extra?: ReactNode }) {
  return (
    <div className="wizard-foot">
      {onBack ? <button type="button" className="btn" onClick={onBack}>Back</button> : <span />}
      <div className="wizard-foot__right">
        {blocked && <span className="wizard-foot__why" role="status">{blocked}</span>}
        {extra}
        {onNext && (
          <button type="button" className="btn btn--primary" disabled={!!blocked || busy} onClick={onNext} data-tour="wizard-next">
            {busy ? 'Working…' : nextLabel}
          </button>
        )}
      </div>
    </div>
  );
}

/** Large selectable option card used inside wizards. */
export function OptionCard({ on, onClick, title, meta, children, disabled, why, tour }: { on: boolean; onClick: () => void; title: ReactNode; meta?: ReactNode; children?: ReactNode; disabled?: boolean; why?: string; tour?: string }) {
  return (
    <button type="button" className={`optcard ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={onClick} disabled={disabled} title={disabled ? why : undefined} data-tour={tour}>
      <span className="optcard__title">{title}</span>
      {meta && <span className="optcard__meta">{meta}</span>}
      {children}
      {disabled && why && <span className="optcard__why">{why}</span>}
    </button>
  );
}
