/* Consent lifecycle panel: document preview + actions + version & audit history. */
import { useMemo, useState } from 'react';
import { CheckCheck, Download, FilePen, FileSignature, History, Printer, RotateCcw, Save, Send, ShieldOff } from 'lucide-react';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { TEMPLATE_BY_ID } from '../../data/consentTemplates';
import { effectiveStatus, ensureFields, markConsentSigned, missingRequired, reviseConsent, saveConsentDraft, submitForSignature, withdrawConsent } from '../../services/consents';
import { verifyConsent } from '../../services/workflows';
import { StatusBadge } from '../../components/ui/Badge';
import { ConsentDocument } from './ConsentDocument';
import { fmtDateTime } from '../../utils/format';
import { USERS } from '../../data/reference';

const STEPS = ['Draft', 'Pending Signature', 'Signed', 'Verified'] as const;

export function ConsentPanel({ consentId, onOpen }: { consentId: string; onOpen?: (id: string) => void }) {
  const { can } = useSession();
  const toast = useToast();
  const data = useLive(async () => {
    const c = await db.consents.get(consentId);
    if (!c) return null;
    const [couple, history, audit] = await Promise.all([
      db.couples.get(c.coupleId),
      db.consents.where('coupleId').equals(c.coupleId).toArray(),
      db.audit.where('entityId').equals(consentId).toArray(),
    ]);
    const [female, male] = await Promise.all([db.patients.get(couple!.femaleId), db.patients.get(couple!.maleId)]);
    return { c, couple: couple!, female: female!, male: male!, versions: history.filter((h) => h.consentTypeId === c.consentTypeId && (h.cycleId ?? null) === (c.cycleId ?? null)).sort((a, b) => (b.version ?? 1) - (a.version ?? 1)), audit: audit.sort((a, b) => b.at.localeCompare(a.at)) };
  }, [consentId]);
  const [edit, setEdit] = useState<Record<string, string> | null>(null);
  const [sign, setSign] = useState<{ f: string; m: string; witness: string; consultant: boolean } | null>(null);
  const [reason, setReason] = useState('');
  const [mode, setMode] = useState<null | 'withdraw' | 'revise'>(null);
  const [tab, setTab] = useState<'doc' | 'history'>('doc');
  const t = data ? TEMPLATE_BY_ID[data.c.consentTypeId] : undefined;
  const fields = useMemo(() => ({ ...(data?.c.fields ?? {}), ...(edit ?? {}) }), [data, edit]);
  if (!data || !t) return <div className="empty">Loading consent…</div>;
  const { c, couple, female, male } = data;
  const st = effectiveStatus(c);
  const editable = ['Pending', 'Draft', 'Pending Signature'].includes(c.status) && can('consent.record');
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
      setEdit(null);
      setSign(null);
      setMode(null);
      setReason('');
    } catch (e) {
      toast.error('Not completed', e instanceof Error ? e.message : String(e));
    }
  };
  const missing = missingRequired({ ...c, fields });
  const stepIdx = STEPS.indexOf(st as (typeof STEPS)[number]);

  return (
    <div className="cpanel">
      <div className="cpanel__top">
        <div>
          <span className="cpanel__eyebrow">{t.category} · {t.docNo}{t.regulated ? ' · Regulated – legal review required' : ''}</span>
          <h3>{t.title}</h3>
          <div className="cpanel__meta"><StatusBadge status={st} /> <span className="mono">{c.id}</span> · version {c.version ?? 1}{c.supersedes ? ` (replaces ${c.supersedes})` : ''}</div>
        </div>
        <ol className="cpanel__steps" aria-label="Consent progress">
          {STEPS.map((s, i) => (
            <li key={s} className={st === 'Withdrawn' || st === 'Superseded' || st === 'Expired' ? 'is-off' : i < stepIdx || st === 'Verified' ? 'is-done' : i === stepIdx || (s === 'Draft' && c.status === 'Pending') ? 'is-now' : ''}>{s === 'Pending Signature' ? 'Signature' : s}</li>
          ))}
        </ol>
      </div>

      {st === 'Superseded' && <div className="callout callout--warning">Outdated version — superseded by <button type="button" className="linklike mono" onClick={() => onOpen?.(c.supersededBy!)}>{c.supersededBy}</button>. It is kept for history and cannot be used.</div>}
      {st === 'Expired' && <div className="callout callout--danger">Expired on {c.expiresOn}. Create a new version to renew it.</div>}
      {st === 'Withdrawn' && <div className="callout callout--danger">Withdrawn: {c.withdrawnReason}</div>}

      <div className="cpanel__actions">
        {editable && c.status !== 'Pending Signature' && !edit && <button type="button" className="btn btn--sm" onClick={async () => setEdit({ ...(await ensureFields(c.id)) })} data-tour="btn-complete-consent"><FilePen aria-hidden /> Complete fields</button>}
        {edit && <button type="button" className="btn btn--sm" onClick={() => void run(() => saveConsentDraft(c.id, edit), 'Draft saved')}><Save aria-hidden /> Save draft</button>}
        {editable && ['Pending', 'Draft'].includes(c.status) && <button type="button" className="btn btn--sm btn--primary" disabled={missing.length > 0} title={missing.length ? `Complete: ${missing.join(', ')}` : ''} onClick={() => void run(() => submitForSignature(c.id, edit ?? undefined), 'Submitted for signature')} data-tour="btn-submit-consent"><Send aria-hidden /> Submit for signature</button>}
        {editable && ['Pending', 'Pending Signature'].includes(c.status) && !sign && <button type="button" className="btn btn--sm btn--primary" onClick={() => setSign({ f: `${female.firstName} ${female.lastName}`, m: `${male.firstName} ${male.lastName}`, witness: '', consultant: false })} data-tour="btn-sign-consent"><FileSignature aria-hidden /> Record signatures (demo)</button>}
        {st === 'Signed' && can('consent.verify') && <button type="button" className="btn btn--sm btn--primary" onClick={() => void run(() => verifyConsent(c.id), 'Consent verified')}><CheckCheck aria-hidden /> Verify</button>}
        {['Signed', 'Verified', 'Expired'].includes(st) && can('consent.record') && <button type="button" className="btn btn--sm" onClick={() => setMode('revise')}><RotateCcw aria-hidden /> New version</button>}
        {!['Withdrawn', 'Superseded'].includes(st) && can('consent.record') && <button type="button" className="btn btn--sm btn--ghost" onClick={() => setMode('withdraw')}><ShieldOff aria-hidden /> Withdraw</button>}
        <span style={{ flex: 1 }} />
        <button type="button" className="btn btn--sm btn--ghost" onClick={() => setTab(tab === 'doc' ? 'history' : 'doc')}><History aria-hidden /> {tab === 'doc' ? 'History' : 'Document'}</button>
        <button type="button" className="btn btn--sm btn--ghost" onClick={() => printDoc()}><Printer aria-hidden /> Print</button>
        <button type="button" className="btn btn--sm btn--ghost" onClick={() => (printDoc(), toast.info('Download PDF (simulated)', 'Choose “Save as PDF” in the print dialog. Server-side PDF generation arrives with the backend.'))}><Download aria-hidden /> PDF</button>
      </div>

      {edit && (
        <div className="card cpanel__form">
          <div className="form-grid">
            {t.fields.map((f) => (
              <label key={f.key} className="field">
                <span className="field__label">{f.label}{f.required && <span className="field__req"> *</span>}</span>
                {f.kind === 'select' ? (
                  <select className="select" value={edit[f.key] ?? ''} onChange={(e) => setEdit({ ...edit, [f.key]: e.target.value })}><option value="">Select</option>{f.options!.map((o) => <option key={o}>{o}</option>)}</select>
                ) : f.kind === 'textarea' ? (
                  <textarea className="textarea" value={edit[f.key] ?? ''} onChange={(e) => setEdit({ ...edit, [f.key]: e.target.value })} />
                ) : (
                  <input className="input" type={f.kind === 'date' ? 'date' : f.kind === 'number' ? 'number' : 'text'} value={edit[f.key] ?? ''} onChange={(e) => setEdit({ ...edit, [f.key]: e.target.value })} />
                )}
                {f.prefill && <span className="field__hint">Pre-filled from the record — check before submitting</span>}
              </label>
            ))}
          </div>
          {missing.length > 0 && <p className="field__error">Still required: {missing.join(', ')}</p>}
        </div>
      )}

      {sign && (
        <form className="card cpanel__form" onSubmit={(e) => (e.preventDefault(), void run(() => markConsentSigned(c.id, { signatories: t.signatories === 'both' ? [sign.f, sign.m] : t.signatories === 'female' ? [sign.f] : [sign.m], witness: sign.witness, consultantSigned: sign.consultant }), 'Signatures recorded'))}>
          <p className="subtle">Demo mode: record who signed the printed document. Nothing is signed automatically.</p>
          <div className="form-grid">
            {t.signatories !== 'male' && <label className="field"><span className="field__label">Female partner signed as *</span><input className="input" value={sign.f} onChange={(e) => setSign({ ...sign, f: e.target.value })} /></label>}
            {t.signatories !== 'female' && <label className="field"><span className="field__label">Male partner signed as *</span><input className="input" value={sign.m} onChange={(e) => setSign({ ...sign, m: e.target.value })} /></label>}
            <label className="field"><span className="field__label">Witness name *</span><input className="input" value={sign.witness} onChange={(e) => setSign({ ...sign, witness: e.target.value })} placeholder="e.g. Sr. Priya Fernandes" /></label>
            <label className="check"><input type="checkbox" checked={sign.consultant} onChange={(e) => setSign({ ...sign, consultant: e.target.checked })} /> Consultant has countersigned</label>
          </div>
          <div className="row-actions"><button type="button" className="btn btn--sm" onClick={() => setSign(null)}>Cancel</button><button type="submit" className="btn btn--sm btn--primary">Save signatures</button></div>
        </form>
      )}

      {mode && (
        <form className="card cpanel__form" onSubmit={(e) => (e.preventDefault(), void run(async () => { if (mode === 'withdraw') await withdrawConsent(c.id, reason); else onOpen?.(await reviseConsent(c.id, reason)); }, mode === 'withdraw' ? 'Consent withdrawn' : 'New version created'))}>
          <label className="field"><span className="field__label">{mode === 'withdraw' ? 'Reason for withdrawal *' : 'Why is a new version needed? *'}</span><textarea className="textarea" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          <div className="row-actions"><button type="button" className="btn btn--sm" onClick={() => setMode(null)}>Cancel</button><button type="submit" className={`btn btn--sm ${mode === 'withdraw' ? 'btn--danger' : 'btn--primary'}`}>{mode === 'withdraw' ? 'Withdraw consent' : 'Create new version'}</button></div>
        </form>
      )}

      {tab === 'doc' ? (
        <div className="a4-wrap"><ConsentDocument t={t} c={c} couple={couple} female={female} male={male} fields={fields} /></div>
      ) : (
        <div className="grid grid--2">
          <section className="card"><div className="card__head"><h2>Versions</h2></div>
            <ul className="hist">{data.versions.map((v) => (
              <li key={v.id}><button type="button" className="linklike" onClick={() => onOpen?.(v.id)}>v{v.version ?? 1} · <span className="mono">{v.id}</span></button> <StatusBadge status={effectiveStatus(v)} size="sm" /> <span className="subtle">{v.signedOn ? `signed ${v.signedOn}` : v.createdAt ? `created ${v.createdAt.slice(0, 10)}` : ''}</span></li>
            ))}</ul>
          </section>
          <section className="card"><div className="card__head"><h2>Audit history</h2></div>
            <ul className="hist">{data.audit.length ? data.audit.map((a) => (
              <li key={a.id}><strong>{a.action}</strong>{a.prevStatus || a.newStatus ? <span className="subtle"> {a.prevStatus ?? '—'} → {a.newStatus ?? '—'}</span> : null}<br /><span className="subtle">{fmtDateTime(a.at)} · {USERS.find((u) => u.id === a.userId)?.name}</span><br />{a.summary}{a.reason ? <em> — {a.reason}</em> : null}</li>
            )) : <li className="subtle">Seeded record — no changes since the demo data was loaded.</li>}</ul>
          </section>
        </div>
      )}
    </div>
  );
}

function printDoc() {
  document.body.classList.add('printing-consent');
  window.print();
  setTimeout(() => document.body.classList.remove('printing-consent'), 500);
}
