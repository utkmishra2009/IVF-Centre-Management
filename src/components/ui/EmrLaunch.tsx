/* Opens the (simulated) Sofscript EMR with patient / cycle / encounter context and a way back. */
import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { emrLaunchPath, type EmrScreen } from '../../services/integrations/emr';

export function EmrLaunch({ screen, patientId, cycleId, encounterId, children, className = 'btn btn--sm', tour, disabled, title }: { screen: EmrScreen; patientId: string; cycleId?: string; encounterId?: string; children: ReactNode; className?: string; tour?: string; disabled?: boolean; title?: string }) {
  const nav = useNavigate();
  const loc = useLocation();
  return (
    <button type="button" className={className} disabled={disabled} title={title} data-tour={tour}
      onClick={() => nav(emrLaunchPath({ screen, patientId, cycleId, encounterId, returnTo: loc.pathname + loc.search }))}>
      {children} <ExternalLink aria-hidden />
    </button>
  );
}
