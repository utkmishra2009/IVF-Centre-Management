/* A4 consent document — rendered from a template and the live records.
   Looks like a hospital document; carries a DEMO watermark on every page. */
import type { Consent, Couple, Patient } from '../../types/entities';
import type { ConsentTemplate } from '../../data/consentTemplates';
import { BRANCHES, USERS } from '../../data/reference';
import { fmtDate } from '../../utils/format';
import logo from '../../assets/brand/sofscript-logo.png';

export function ConsentDocument({ t, c, couple, female, male, fields }: { t: ConsentTemplate; c: Consent; couple: Couple; female: Patient; male: Patient; fields: Record<string, string> }) {
  const branch = BRANCHES.find((b) => b.id === couple.branchId) ?? BRANCHES[0];
  const signers = t.signatories === 'both' ? [female, male] : t.signatories === 'female' ? [female] : [male];
  const consultant = USERS.find((u) => u.id === couple.consultantId);
  const signed = c.status === 'Signed' || c.status === 'Verified';
  const val = (k: string) => fields[k] || '';
  return (
    <article className="a4" aria-label={`${t.title} document`}>
      <div className="a4__watermark" aria-hidden>DEMO · NOT FOR CLINICAL OR LEGAL USE</div>
      <header className="a4__head">
        <img src={logo} alt="Sofscript" className="a4__logo" />
        <div className="a4__centre">
          <strong>{branch.name}</strong>
          <span>{branch.address}</span>
          <span>ART Clinic Reg. No. {branch.artRegistrationNo} (fictional)</span>
        </div>
        <div className="a4__docmeta">
          <span>Doc No. <b>{t.docNo}</b></span>
          <span>Template v{c.templateVersion ?? t.version} · effective {fmtDate(t.effectiveDate)}</span>
          <span>Consent ID <b className="mono">{c.id}</b> · v{c.version ?? 1}</span>
        </div>
      </header>
      <div className="a4__banner">DEMO / DRAFT – NOT FOR CLINICAL OR LEGAL USE · Fictional sample template</div>
      <h1 className="a4__title">{t.title}</h1>

      <table className="a4__ids">
        <tbody>
          <tr><th>Couple ID</th><td className="mono">{couple.id}</td><th>Treating consultant</th><td>{val('consultant') || consultant?.name}</td></tr>
          <tr><th>Female partner</th><td>{female.firstName} {female.lastName} · <span className="mono">{female.uhid}</span> · DOB {fmtDate(female.dob)}</td><th>Male partner</th><td>{male.firstName} {male.lastName} · <span className="mono">{male.uhid}</span> · DOB {fmtDate(male.dob)}</td></tr>
          {c.cycleId && <tr><th>Treatment cycle</th><td className="mono">{c.cycleId}</td><th>Stage</th><td>{c.stage ?? '—'}</td></tr>}
        </tbody>
      </table>

      <section><h2>1. Purpose of this consent</h2><p>{t.purpose}</p></section>
      <section><h2>2. Explanation of the treatment / procedure</h2>{t.procedure.map((p, i) => <p key={i}>{p}</p>)}</section>
      <section>
        <h2>3. Risks and possible complications</h2>
        <p>The following risks have been explained to {t.signatories === 'both' ? 'us' : 'me'} in a language {t.signatories === 'both' ? 'we' : 'I'} understand. This is not an exhaustive list.</p>
        <ol>{t.risks.map((r, i) => <li key={i}>{r}</li>)}</ol>
      </section>
      {t.alternatives && <section><h2>4. Alternatives</h2><p>{t.alternatives}</p></section>}
      {t.specific?.map((s, i) => <section key={i}><h2>{s.heading}</h2>{s.paragraphs.map((p, j) => <p key={j}>{p}</p>)}</section>)}

      <section>
        <h2>Treatment-specific details</h2>
        <table className="a4__fields">
          <tbody>
            {t.fields.map((f) => (
              <tr key={f.key}><th>{f.label}{f.required ? ' *' : ''}</th><td>{val(f.key) || <span className="a4__blank">&nbsp;</span>}</td></tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Declaration</h2>
        <p>{t.signatories === 'both' ? 'We' : 'I'} confirm that {t.signatories === 'both' ? 'we have' : 'I have'} read this document, or it has been read to {t.signatories === 'both' ? 'us' : 'me'}, and that the nature, purpose, risks and alternatives of the treatment described have been explained by the treating team. {t.signatories === 'both' ? 'We were' : 'I was'} given the opportunity to ask questions, and all questions were answered to {t.signatories === 'both' ? 'our' : 'my'} satisfaction.</p>
        <p>{t.signatories === 'both' ? 'We give' : 'I give'} this consent voluntarily, without any pressure or inducement. {t.signatories === 'both' ? 'We understand that we' : 'I understand that I'} may withdraw this consent in writing at any time before the procedure, except where an action has already been carried out. {t.signatories === 'both' ? 'We understand' : 'I understand'} that no guarantee of pregnancy or live birth has been given.</p>
      </section>

      <section className="a4__signs">
        {signers.map((p, i) => (
          <div key={p.id} className="a4__sign">
            <div className="a4__line">{signed && c.signatories[i] ? <span className="a4__sig">{c.signatories[i]}</span> : null}</div>
            <span>Signature of {p.sex === 'F' ? 'female partner' : 'male partner'}</span>
            <span>{p.firstName} {p.lastName} · {p.uhid}</span>
          </div>
        ))}
        <div className="a4__sign">
          <div className="a4__line">{signed && c.consultantSigned ? <span className="a4__sig">{val('consultant') || consultant?.name}</span> : null}</div>
          <span>Signature of consultant</span><span>{val('consultant') || consultant?.name}</span>
        </div>
        <div className="a4__sign">
          <div className="a4__line">{signed && c.witnessName ? <span className="a4__sig">{c.witnessName}</span> : null}</div>
          <span>Signature of witness</span><span>{c.witnessName || 'Name: ____________________'}</span>
        </div>
      </section>
      <p className="a4__datetime">Date: {c.signedOn ? fmtDate(c.signedOn) : '________________'} &nbsp;&nbsp; Time: {c.signedAtTime ?? '________'} &nbsp;&nbsp; Interpreter: {val('interpreter') || 'Not required'}</p>
      <footer className="a4__foot">
        <span>{t.docNo} · v{c.templateVersion ?? t.version}</span>
        <span>Fictional demonstration template. Requires review by IVF specialists and legal advisers against applicable Indian law before any use.</span>
        <span>Page 1 of 1</span>
      </footer>
    </article>
  );
}
