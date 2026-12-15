/* One focused task in a dialog: shows why it is blocked, runs the real service, shows hard stops in plain words. */
import { useState, type ReactNode } from 'react';
import { CircleAlert } from 'lucide-react';
import { Dialog } from './Overlay';
import { useToast } from '../../store/toast';
import { HardStop, type Finding } from '../../services/config';
import { FindingList } from '../../modules/patients/WorkspaceActions';
import { USERS } from '../../data/reference';
import { getActor } from '../../services/repository';
import { LAB_WITNESS_ROLES } from '../../services/lab';

export function ActionDialog({ title, intro, children, submitLabel, onSubmit, onClose, blocked, danger, tour, wide }: {
  title: ReactNode; intro?: ReactNode; children?: ReactNode; submitLabel: string;
  /** Returns the success message (title, detail). */
  onSubmit: () => Promise<[string, string?] | void>;
  onClose: () => void; blocked?: string | null; danger?: boolean; tour?: string; wide?: boolean;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [findings, setFindings] = useState<Finding[]>([]);
  return (
    <Dialog title={title} onClose={onClose} tour={tour} footer={<>
      {blocked && <span className="dialog-why">{blocked}</span>}
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className={`btn ${danger ? 'btn--danger' : 'btn--primary'}`} disabled={!!blocked || busy} data-tour="dialog-submit" onClick={async () => {
        setBusy(true); setErr(null); setFindings([]);
        try {
          const r = await onSubmit();
          if (r) toast.success(r[0], r[1]);
          onClose();
        } catch (e) {
          if (e instanceof HardStop) setFindings(e.findings);
          else setErr(e instanceof Error ? e.message : String(e));
        } finally { setBusy(false); }
      }}>{busy ? 'Saving…' : submitLabel}</button>
    </>}>
      <div className={`stack ${wide ? 'dialog-wide' : ''}`}>
        {intro && <p className="subtle" style={{ margin: 0 }}>{intro}</p>}
        {children}
        {err && <div className="finding finding--hard" role="alert"><CircleAlert aria-hidden /><div><strong>{err}</strong></div></div>}
        <FindingList findings={findings} />
      </div>
    </Dialog>
  );
}

/** Pick the second person who watches a critical step. */
export function WitnessSelect({ value, onChange, prefer = 'embryologist' }: { value: string; onChange: (id: string) => void; prefer?: string }) {
  const me = getActor().userId;
  const list = USERS.filter((u) => u.active && LAB_WITNESS_ROLES.includes(u.roleId) && u.id !== me).sort((a, b) => Number(b.roleId === prefer) - Number(a.roleId === prefer));
  return (
    <label className="field">
      <span className="field__label">Witness <span className="field__req">*</span> <span className="field__hint-inline">a second person checks names, IDs and labels</span></span>
      <select className="select" value={value} onChange={(e) => onChange(e.target.value)} data-tour="witness">
        <option value="">Choose the witness…</option>
        {list.map((u) => <option key={u.id} value={u.id}>{u.name} · {u.title}</option>)}
      </select>
    </label>
  );
}
export function defaultWitness(prefer = 'embryologist') {
  const me = getActor().userId;
  return USERS.find((u) => u.active && u.roleId === prefer && u.id !== me)?.id ?? '';
}

/** Big tap targets for picking one of a few options. */
export function Choice<T extends string>({ value, options, onChange, label, help, labels }: { value: T | ''; options: readonly T[] | { value: T; help?: string }[]; onChange: (v: T) => void; label?: string; help?: (v: T) => string | undefined; labels?: Record<string, string> }) {
  const opts = (options as (T | { value: T; help?: string })[]).map((o) => (typeof o === 'string' ? { value: o as T, help: help?.(o as T) } : o));
  return (
    <div className="field">
      {label && <span className="field__label">{label}</span>}
      <div className="choice" role="radiogroup" aria-label={label}>
        {opts.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? 'is-on' : ''} title={o.help} onClick={() => onChange(o.value)}>{labels?.[o.value] ?? o.value}</button>
        ))}
      </div>
    </div>
  );
}
