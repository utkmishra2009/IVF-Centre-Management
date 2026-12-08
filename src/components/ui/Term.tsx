import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { GLOSSARY_BY_KEY } from '../../modules/academy/glossary';

/**
 * Glossary tooltip for specialised IVF terms. Opens on hover and on keyboard
 * focus, so beginners can learn a term in place without leaving the screen.
 */
export function Term({ k, children }: { k: string; children?: ReactNode }) {
  const g = GLOSSARY_BY_KEY[k];
  const ref = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; above: boolean } | null>(null);
  if (!g) return <>{children ?? k}</>;
  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const above = r.bottom + 160 > window.innerHeight;
    setPos({ x: Math.min(Math.max(8, r.left), window.innerWidth - 308), y: above ? r.top - 8 : r.bottom + 8, above });
  };
  return (
    <>
      <button
        type="button"
        ref={ref}
        className="term"
        onMouseEnter={show}
        onMouseLeave={() => setPos(null)}
        onFocus={show}
        onBlur={() => setPos(null)}
        onClick={(e) => {
          e.stopPropagation();
          if (pos) setPos(null);
          else show();
        }}
        aria-describedby={pos ? `term-${k}` : undefined}
      >
        {children ?? g.term}
      </button>
      {pos &&
        createPortal(
          <div
            id={`term-${k}`}
            role="tooltip"
            className="term-pop"
            style={{ left: pos.x, top: pos.y, transform: pos.above ? 'translateY(-100%)' : undefined }}
          >
            <strong>{g.term}</strong>
            {g.full && <em>{g.full}</em>}
            {g.definition}
            {g.relevance && <span className="term-pop__row"><b>Why it matters</b>{g.relevance}</span>}
            {g.where && <span className="term-pop__row"><b>In the app</b>{g.where}{g.workflow ? ` · ${g.workflow}` : ''}</span>}
          </div>,
          document.body,
        )}
    </>
  );
}
