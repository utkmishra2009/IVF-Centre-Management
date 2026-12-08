/* Consent template library — browse templates by category and preview the
   A4 document populated with a sample couple. Plus the stage-mapping view. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Printer, Settings } from 'lucide-react';
import { useLive } from '../../hooks/useLive';
import { db } from '../../data/db';
import { CONSENT_TEMPLATES, type ConsentTemplate } from '../../data/consentTemplates';
import { templateOn, useConfig } from '../../services/config';
import { ConsentDocument } from './ConsentDocument';
import type { Consent } from '../../types/entities';

const CATS: ConsentTemplate['category'][] = ['Treatment', 'Procedure', 'Laboratory', 'Cryostorage', 'Third-party reproduction', 'Administrative'];

export function TemplateLibrary() {
  useConfig();
  const [sel, setSel] = useState('CT-GEN');
  const sample = useLive(async () => {
    const couple = (await db.couples.toArray())[0];
    const [female, male] = await Promise.all([db.patients.get(couple.femaleId), db.patients.get(couple.maleId)]);
    return { couple, female: female!, male: male! };
  }, []);
  const t = CONSENT_TEMPLATES.find((x) => x.id === sel)!;
  const demo: Consent = { id: 'CNS-SAMPLE', consentTypeId: t.id, coupleId: sample?.couple.id ?? '', cycleId: null, procedureId: null, status: 'Draft', signedOn: null, signatories: [], witnessName: '', documentName: null, verifiedById: null, verifiedOn: null, expiresOn: null, version: 1, templateVersion: t.version };
  return (
    <div className="tpl-lib">
      <aside className="tpl-lib__nav" aria-label="Templates">
        {CATS.map((c) => (
          <div key={c}>
            <h3 className="mini-title">{c}</h3>
            <ul>
              {CONSENT_TEMPLATES.filter((x) => x.category === c).map((x) => (
                <li key={x.id}>
                  <button type="button" className={x.id === sel ? 'is-on' : ''} onClick={() => setSel(x.id)}>
                    <span>{x.title}</span>
                    <span className="tpl-lib__meta">{x.docNo} · v{x.version}{!templateOn(x) ? ' · disabled' : ''}{x.regulated ? ' · regulated' : ''}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <Link to="/administration?tab=config" className="btn btn--sm btn--ghost"><Settings aria-hidden /> Enable / disable templates</Link>
      </aside>
      <div className="tpl-lib__doc">
        <div className="cpanel__actions">
          <span><strong>{t.title}</strong> · applies to {t.appliesTo}{t.validityMonths ? ` · review every ${t.validityMonths} months` : ''} · signed by {t.signatories === 'both' ? 'both partners' : t.signatories === 'female' ? 'female partner' : 'male partner'}</span>
          <span style={{ flex: 1 }} />
          <button type="button" className="btn btn--sm btn--ghost" onClick={() => { document.body.classList.add('printing-consent'); window.print(); setTimeout(() => document.body.classList.remove('printing-consent'), 500); }}><Printer aria-hidden /> Print preview</button>
        </div>
        <p className="subtle" style={{ fontSize: 12 }}>Preview populated with a fictional sample couple. In use, documents are generated from the couple’s workspace and filled from their records.</p>
        {sample && <div className="a4-wrap"><ConsentDocument t={t} c={demo} couple={sample.couple} female={sample.female} male={sample.male} fields={{}} /></div>}
      </div>
    </div>
  );
}

export function StageMappingView() {
  const cfg = useConfig();
  return (
    <section className="card">
      <div className="card__head"><div><h2>Consent-to-stage mapping</h2><p className="subtle" style={{ fontSize: 12 }}>Illustrative and configurable — requires domain and legal validation before production.</p></div><Link to="/administration?tab=config" className="btn btn--sm"><Settings aria-hidden /> Configure</Link></div>
      <table className="table mini-table">
        <thead><tr><th>IVF stage</th><th>Consent templates</th></tr></thead>
        <tbody>{cfg.stages.filter((s) => cfg.consentMapping.some((m) => m.stage === s.key)).map((s) => (
          <tr key={s.key}><td data-label="Stage"><strong>{s.label}</strong></td><td data-label="Templates">{cfg.consentMapping.filter((m) => m.stage === s.key).map((m) => { const t = CONSENT_TEMPLATES.find((x) => x.id === m.templateId); return <span key={m.templateId} className={`map-pill lvl-${m.level}`}>{t?.title}{m.when?.cycleTypes ? ` (${m.when.cycleTypes.join('/')})` : ''} · {m.level === 'hard' ? 'hard stop' : m.level}</span>; })}</td></tr>
        ))}</tbody>
      </table>
    </section>
  );
}
