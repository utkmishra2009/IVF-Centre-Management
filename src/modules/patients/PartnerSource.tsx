/* Partner picker: search the (simulated) HMIS master patient index, or
   register a new patient. Shows linkage, data-quality flags and integration
   errors with clear recovery actions. */
import { useState } from 'react';
import { CircleAlert, Link2, RefreshCw, Search, ShieldCheck, TriangleAlert, UserPlus, X } from 'lucide-react';
import { hmis, isIncomplete, linkProblems, type HmisMatch } from '../../services/integrations/hmis';
import { IntegrationError } from '../../services/integrations/simulation';
import { PersonAvatar } from '../../components/ui/Graphics';
import { fmtDate, todayIST } from '../../utils/format';
import type { BloodGroup } from '../../types/entities';

export interface PartnerPick {
  mode: 'hmis' | 'new';
  selected?: HmisMatch;
  completion?: { dob?: string; phone?: string; bloodGroup?: BloodGroup };
}

const SUGGEST: Record<'F' | 'M', string[]> = { F: ['Menon', 'Sharma', 'Sneha Iyer', 'Reema', 'UHID-26-00001'], M: ['Arjun Menon', 'Vikas Joshi', 'Sunil Pawar', 'Rahul'] };

export function PartnerSource({ slot, value, onChange, other }: { slot: 'F' | 'M'; value: PartnerPick; onChange: (p: PartnerPick) => void; other?: string }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<HmisMatch[] | null>(null);
  const [err, setErr] = useState<IntegrationError | Error | null>(null);
  const who = slot === 'F' ? 'female' : 'male';

  const search = async (term = q) => {
    setQ(term);
    setBusy(true);
    setErr(null);
    setResults(null);
    try {
      setResults(await hmis.search(term, { sex: undefined }));
    } catch (e) {
      setErr(e as Error);
    } finally {
      setBusy(false);
    }
  };

  const sel = value.selected;
  const missing = sel && isIncomplete(sel);
  const comp = value.completion ?? {};

  return (
    <div className="psrc" data-tour={`hmis-${who}`}>
      <div className="segmented psrc__mode" role="radiogroup" aria-label={`How to add the ${who} partner`}>
        <button type="button" role="radio" aria-checked={value.mode === 'hmis'} aria-pressed={value.mode === 'hmis'} onClick={() => onChange({ mode: 'hmis', selected: value.selected })}>
          <Link2 aria-hidden /> Existing HMIS patient
        </button>
        <button type="button" role="radio" aria-checked={value.mode === 'new'} aria-pressed={value.mode === 'new'} onClick={() => onChange({ mode: 'new' })}>
          <UserPlus aria-hidden /> New patient
        </button>
      </div>

      {value.mode === 'new' && (
        <p className="psrc__note">
          <UserPlus aria-hidden /> A new UHID will be issued by HMIS (simulated) when the couple is created. The system checks HMIS first, so an existing person cannot be registered twice.
        </p>
      )}

      {value.mode === 'hmis' && sel && (
        <div className="hmis-card">
          <div className="hmis-card__head">
            <PersonAvatar id={sel.uhid} name={sel.firstName} size={40} />
            <div>
              <strong>{sel.firstName} {sel.lastName}</strong>
              <span className="mono">{sel.uhid}</span>
            </div>
            <span className="tag tag--success"><ShieldCheck aria-hidden /> Registered in HMIS</span>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onChange({ mode: 'hmis' })} aria-label="Change selected patient"><X aria-hidden /> Change</button>
          </div>
          <dl className="hmis-card__grid">
            <div><dt>Sex · age</dt><dd>{sel.sex === 'F' ? 'Female' : 'Male'} · {sel.age ?? '—'} y</dd></div>
            <div><dt>Date of birth</dt><dd>{sel.dob ? fmtDate(sel.dob) : <em className="text-warn">Missing</em>}</dd></div>
            <div><dt>Mobile</dt><dd>{sel.mobile || <em className="text-warn">Missing</em>}</dd></div>
            <div><dt>Blood group</dt><dd>{sel.bloodGroup ?? '—'}</dd></div>
            <div><dt>City</dt><dd>{sel.city}</dd></div>
            <div><dt>HMIS registration</dt><dd>{fmtDate(sel.registeredOn)} · {sel.registeredAt}</dd></div>
          </dl>
          {missing && (
            <div className="hmis-card__fix">
              <p><TriangleAlert aria-hidden /> HMIS demographics are incomplete. Complete them — they will be written back to HMIS (simulated) when the couple is created.</p>
              <div className="form-grid">
                {!sel.dob && (
                  <label className="field"><span className="field__label">Date of birth <span className="field__req">*</span></span>
                    <input type="date" className="input" max={todayIST()} value={comp.dob ?? ''} onChange={(e) => onChange({ ...value, completion: { ...comp, dob: e.target.value } })} /></label>
                )}
                {!sel.mobile && (
                  <label className="field"><span className="field__label">Mobile <span className="field__req">*</span></span>
                    <input className="input" inputMode="tel" value={comp.phone ?? ''} onChange={(e) => onChange({ ...value, completion: { ...comp, phone: e.target.value } })} /></label>
                )}
                {!sel.bloodGroup && (
                  <label className="field"><span className="field__label">Blood group</span>
                    <select className="select" value={comp.bloodGroup ?? ''} onChange={(e) => onChange({ ...value, completion: { ...comp, bloodGroup: (e.target.value || undefined) as BloodGroup } })}>
                      <option value="">Select</option>
                      {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => <option key={b}>{b}</option>)}
                    </select></label>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {value.mode === 'hmis' && !sel && (
        <>
          <form className="psrc__search" onSubmit={(e) => (e.preventDefault(), void search())} role="search">
            <Search aria-hidden />
            <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="UHID, name or mobile (min 3 characters)" aria-label={`Search HMIS for the ${who} partner`} />
            <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>{busy ? 'Searching…' : 'Search HMIS'}</button>
          </form>
          {!results && !busy && !err && (
            <div className="psrc__try">
              <span>Try:</span>
              {SUGGEST[slot].map((t) => <button key={t} type="button" className="chip" onClick={() => void search(t)}>{t}</button>)}
            </div>
          )}
          {busy && <div className="psrc__loading" role="status"><span className="spinner" aria-hidden /> Searching hospital HMIS <span className="sim-tag">SIMULATED</span></div>}
          {err && (
            <div className="callout callout--danger psrc__err" role="alert">
              <CircleAlert aria-hidden />
              <div>
                <strong>{err.message}</strong>
                {err instanceof IntegrationError && <p>{err.recovery}</p>}
                <div className="psrc__err-actions">
                  {(!(err instanceof IntegrationError) || err.code !== 'VALIDATION') && <button type="button" className="btn btn--sm" onClick={() => void search()}><RefreshCw aria-hidden /> Retry</button>}
                  <button type="button" className="btn btn--sm btn--ghost" onClick={() => onChange({ mode: 'new' })}><UserPlus aria-hidden /> Register as new patient</button>
                </div>
              </div>
            </div>
          )}
          {results && results.length === 0 && (
            <div className="psrc__empty">
              <strong>No HMIS patient matches “{q}”.</strong>
              <span>Check the spelling, try the mobile number or UHID — or register a new patient.</span>
              <button type="button" className="btn btn--sm" onClick={() => onChange({ mode: 'new' })}><UserPlus aria-hidden /> Register new {who} patient</button>
            </div>
          )}
          {results && results.length > 0 && (
            <div className="psrc__results">
              <div className="psrc__count">
                {results.length === 1 ? '1 match' : `${results.length} matches — confirm identity with date of birth and mobile before selecting`}
              </div>
              <ul>
                {results.map((r) => {
                  const probs = linkProblems(r, slot);
                  const same = other === r.uhid;
                  const blocked = probs.length > 0 || same;
                  return (
                    <li key={r.uhid} className={blocked ? 'is-blocked' : ''}>
                      <PersonAvatar id={r.uhid} name={r.firstName} size={34} />
                      <div className="psrc__who">
                        <strong>{r.firstName} {r.lastName}</strong>
                        <span><span className="mono">{r.uhid}</span> · {r.sex === 'F' ? 'F' : 'M'} · {r.age ?? '—'} y · {r.mobile || 'no mobile'} · {r.city}</span>
                        <span className="psrc__flags">
                          {r.flag && <span className="tag tag--warning tag--sm"><TriangleAlert aria-hidden />{r.flag}</span>}
                          {r.ivfCoupleId && <span className="tag tag--danger tag--sm"><Link2 aria-hidden />Linked to {r.ivfCoupleId}</span>}
                          {same && <span className="tag tag--danger tag--sm">Already selected as the other partner</span>}
                          {!blocked && r.sex === slot && <span className="tag tag--info tag--sm">Not yet in IVF</span>}
                        </span>
                        {blocked && <span className="psrc__why">{same ? 'The same person cannot be both partners.' : probs[0]}</span>}
                      </div>
                      <button type="button" className="btn btn--sm" disabled={blocked} onClick={() => onChange({ mode: 'hmis', selected: r, completion: {} })}>
                        Select
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
