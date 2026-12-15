/* Opens the A4 print preview for a document. Hidden for roles without print rights. */
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { useSession } from '../../store/session';
import { canPrint, printPath, PRINT_KINDS } from '../../modules/print/templates';

export function PrintLink({ kind, id, children, className = 'btn btn--sm', tour }: { kind: keyof typeof PRINT_KINDS; id: string; children?: ReactNode; className?: string; tour?: string }) {
  const nav = useNavigate();
  const { role } = useSession();
  if (!canPrint(role, kind)) return null;
  return <button type="button" className={className} onClick={() => nav(printPath(kind, id))} data-tour={tour}><Printer aria-hidden /> {children ?? 'Print'}</button>;
}
