import { Link } from 'react-router-dom';

/** Barcode-ready identifier label. Monospace, unambiguous, scannable-looking. */
export function IdChip({ id, to, title }: { id: string; to?: string; title?: string }) {
  if (to)
    return (
      <Link to={to} className="id-chip" title={title ?? `Open ${id}`} onClick={(e) => e.stopPropagation()}>
        {id}
      </Link>
    );
  return (
    <span className="id-chip" title={title}>
      {id}
    </span>
  );
}
