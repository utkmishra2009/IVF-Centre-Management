/* Identify the patient: existing IVF couple, HMIS patient (simulated), or a new registration. */
import { useMemo, useState } from 'react';
import { Search, UserPlus, Database, X } from 'lucide-react';
import { useLookups } from '../../hooks/useLookups';
import { hmis, type HmisMatch } from '../../services/integrations/hmis';
import { RegisterCoupleDrawer } from '../../modules/patients/RegisterCouple';
import { CoupleAvatar } from '../ui/Graphics';
import { StatusBadge } from '../ui/Badge';
import { useSession } from '../../store/session';

export function CouplePicker({ value, onChange, allowRegister = true }: { value: string | null; onChange: (coupleId: string | null) => void; allowRegister?: boolean }) {
  const L = useLookups();
  const { can } = useSession();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<HmisMatch[] | null>(null);
  const [hmisErr, setHmisErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [register, setRegister] = useState(false);
  const local = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2) return [];
    const digits = t.replace(/\D/g, '');
    return [...L.couples.values()]
      .filter((c) => {
        const f = L.patients.get(c.femaleId);
        const m = L.patients.get(c.maleId);
        const hay = `${c.id} ${f?.firstName} ${f?.lastName} ${m?.firstName} ${m?.lastName} ${f?.uhid} ${m?.uhid} ${f?.id} ${m?.id}`.toLowerCase();
        return hay.includes(t) || (digits.length >= 4 && [f?.phone, m?.phone].some((p) => p?.replace(/\D/g, '').endsWith(digits)));
      })
      .slice(0, 8);
  }, [q, L]);
  const selected = value ? L.couples.get(value) : undefined;
  if (selected) {
    const f = L.patients.get(selected.femaleId);
    const m = L.patients.get(selected.maleId);
    return (
      <div className="picked" data-tour="picked-couple">
        <CoupleAvatar female={f?.firstName} male={m?.firstName} id={selected.id} />
        <div className="picked__t">
          <strong>{L.coupleName(selected.id)}</strong>
          <span className="mono">{selected.id} · {f?.uhid} / {m?.uhid}</span>
          <span>{f?.phone} · consultant {L.userName(selected.consultantId)}</span>
        </div>
        <StatusBadge status={selected.status} size="sm" />
        <button type="button" className="btn btn--sm btn--ghost" onClick={() => onChange(null)}><X aria-hidden /> Change</button>
      </div>
    );
  }
  const searchHmis = async () => {
    setBusy(true);
    setHmisErr(null);
    try {
      setHits(await hmis.search(q));
    } catch (e) {
      setHits(null);
      setHmisErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="cpick">
      <div className="psrc__search">
        <Search aria-hidden />
        <input className="input" value={q} autoFocus onChange={(e) => { setQ(e.target.value); setHits(null); }} placeholder="Name, UHID, mobile (last 4+ digits), Couple ID or Patient ID" aria-label="Find patient or couple" data-tour="couple-search" />
      </div>
      {q.trim().length >= 2 && (
        <ul className="cpick__list" aria-label="IVF couples">
          {local.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onChange(c.id)} data-tour="couple-hit">
                <CoupleAvatar female={L.patients.get(c.femaleId)?.firstName} male={L.patients.get(c.maleId)?.firstName} id={c.id} size={28} />
                <span><strong>{L.coupleName(c.id)}</strong><span className="mono subtle">{c.id} · {L.patients.get(c.femaleId)?.uhid}</span></span>
                <StatusBadge status={c.status} size="sm" />
              </button>
            </li>
          ))}
          {!local.length && <li className="cpick__none">No IVF couple matches “{q}”.</li>}
        </ul>
      )}
      <div className="cpick__more">
        <button type="button" className="btn btn--sm" disabled={q.trim().length < 3 || busy} title={q.trim().length < 3 ? 'Type at least 3 characters to search the hospital (HMIS) index' : undefined} onClick={searchHmis}>
          <Database aria-hidden /> {busy ? 'Searching HMIS…' : 'Search hospital HMIS'}
        </button>
        {allowRegister && (
          <button type="button" className="btn btn--sm" disabled={!can('patient.register')} title={!can('patient.register') ? 'Your role cannot register patients' : undefined} onClick={() => setRegister(true)}>
            <UserPlus aria-hidden /> New patient / register couple
          </button>
        )}
        <span className="sim-tag">HMIS SIMULATED</span>
      </div>
      {hmisErr && <p className="field__error">{hmisErr}</p>}
      {hits && (
        <ul className="cpick__list" aria-label="HMIS results">
          {hits.map((h) => (
            <li key={h.uhid}>
              {h.ivfCoupleId ? (
                <button type="button" onClick={() => onChange(h.ivfCoupleId)}>
                  <span><strong>{h.firstName} {h.lastName}</strong><span className="mono subtle">{h.uhid} · linked to {h.ivfCoupleId}</span></span>
                  <span className="badge badge--teal">IVF couple</span>
                </button>
              ) : (
                <div className="cpick__hmis">
                  <span><strong>{h.firstName} {h.lastName}</strong><span className="mono subtle">{h.uhid} · {h.sex === 'F' ? 'Female' : 'Male'} · {h.mobile || 'no mobile'}</span></span>
                  <button type="button" className="btn btn--sm" disabled={!allowRegister || !can('patient.register')} onClick={() => setRegister(true)}>Register as IVF couple</button>
                </div>
              )}
            </li>
          ))}
          {!hits.length && <li className="cpick__none">No HMIS patient matches. Register a new patient.</li>}
        </ul>
      )}
      {register && <RegisterCoupleDrawer onClose={() => setRegister(false)} onDone={(id) => { setRegister(false); onChange(id); }} />}
    </div>
  );
}
