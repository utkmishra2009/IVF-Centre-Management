/* A4 “TREATMENT COST ESTIMATE” — on-screen print layout (the PDF mirrors it). */
import logo from '../../assets/brand/sofscript-logo.png';
import { BRANCHES, USERS } from '../../data/reference';
import { fmtDate } from '../../utils/format';
import type { EstimateCalc } from '../../services/billing/calc';
import type { Couple, Estimate, Patient } from '../../types/entities';
import { money } from './shared';

export const CAT_TINT: Record<string, string> = { Package: '#1c376b', Consultation: '#793f55', Investigation: '#2f5fa7', Ultrasound: '#24827f', Procedure: '#de402e', Embryology: '#5f3c5d', Laboratory: '#8a5a0b', Cryostorage: '#2f8bc2', Medication: '#d9962b', Consumables: '#737986', Additional: '#9aa0ab' };

export function EstimateSheet({ e, c, couple, female, male, name, status, preparedBy }: { e: Estimate; c: EstimateCalc; couple: Couple; female: Patient; male: Patient; name: (code: string) => string; status: string; preparedBy: string }) {
  const b = BRANCHES.find((x) => x.id === couple.branchId) ?? BRANCHES[0];
  const cons = USERS.find((u) => u.id === (e.doctorId || couple.consultantId))?.name;
  return (
    <article className="a4" aria-label="Treatment cost estimate">
      <div className="a4__watermark" aria-hidden>{status === 'Draft' ? 'DRAFT · ' : ''}DEMO · NOT A FINANCIAL DOCUMENT</div>
      <header className="a4__head">
        <img src={logo} alt="Sofscript" className="a4__logo" />
        <div className="a4__centre"><strong>{b.name}</strong><span>{b.address}</span><span>Phone +91 22 0000 0000 (demo) · ivf.demo@sofscript.invalid</span></div>
        <div className="a4__docmeta">
          <span>Estimate No. <b className="mono">{e.id}</b></span>
          <span>Version <b>v{e.version}</b> · {status}</span>
          <span>Date {fmtDate(e.generatedAt ?? e.createdAt)}</span>
          <span>Valid until <b>{e.validTill ? fmtDate(e.validTill) : 'on generation'}</b></span>
        </div>
      </header>
      <div className="a4__banner">DEMONSTRATION DOCUMENT – FICTIONAL DATA – NOT A REAL FINANCIAL DOCUMENT</div>
      <h1 className="a4__title">TREATMENT COST ESTIMATE</h1>
      <table className="a4__ids">
        <tbody>
          <tr><th>Couple ID</th><td className="mono">{couple.id}</td><th>Treating consultant</th><td>{cons}</td></tr>
          <tr><th>Female partner</th><td>{female.firstName} {female.lastName} · <span className="mono">{female.uhid}</span></td><th>Male partner</th><td>{male.firstName} {male.lastName} · <span className="mono">{male.uhid}</span></td></tr>
          <tr><th>Mobile</th><td>{female.phone}</td><th>Proposed treatment</th><td>{e.treatmentType}</td></tr>
          <tr><th>Estimation method</th><td>{e.method === 'Package' ? 'Package-based' : 'Itemised'}</td><th>Treatment cycle</th><td className="mono">{e.cycleId ?? 'Not yet initiated'}</td></tr>
        </tbody>
      </table>
      {e.method === 'Package' && e.packageId && (
        <>
          <h2>Package details</h2>
          <table className="a4-table"><thead><tr><th>Package</th><th className="num">Package price</th></tr></thead><tbody><tr><td>{name(`PKG:${e.packageId}`)} — services marked “In package” below are covered by this price.</td><td className="num">{money(e.packagePrice ?? 0)}</td></tr></tbody></table>
        </>
      )}
      <h2>Cost breakdown</h2>
      <table className="a4-table">
        <thead><tr><th>Code</th><th>Description</th><th className="num">Qty</th><th className="num">Unit price</th><th className="num">Discount</th><th className="num">Tax</th><th className="num">Total</th></tr></thead>
        <tbody>
          {e.items.map((i, k) => (
            <tr key={k} className={c.lines[k].counted ? '' : 'is-opt'}>
              <td className="mono">{i.serviceCode}</td>
              <td>{name(i.serviceCode)}{i.kind !== 'Included' && ` [${i.kind}${i.kind === 'Optional' ? (i.include ? ' – included' : ' – not included') : ''}${i.condition ? `: ${i.condition}` : ''}]`}{i.packageCovered ? ' [In package]' : ''}{(i.qtyMin !== undefined || i.qtyMax !== undefined) && (i.qtyMin !== i.qty || i.qtyMax !== i.qty) ? ` (range ${i.qtyMin ?? i.qty}–${i.qtyMax ?? i.qty})` : ''}</td>
              <td className="num">{i.qty}</td>
              <td className="num">{money(i.unitPrice)}</td>
              <td className="num">{c.lines[k].discount ? money(c.lines[k].discount) : '—'}</td>
              <td className="num">{c.lines[k].tax ? money(c.lines[k].tax) : '—'}</td>
              <td className="num">{i.packageCovered ? 'In package' : c.lines[k].counted ? money(c.lines[k].total) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table className="a4-sum">
        <tbody>
          <tr><td>Gross amount</td><td>{money(c.gross + c.packagePrice)}</td></tr>
          <tr><td>Discount</td><td>{money(c.itemDiscount + c.overallDiscount)}</td></tr>
          <tr><td>Taxable amount</td><td>{money(c.taxable)}</td></tr>
          <tr><td>Tax</td><td>{money(c.tax)}</td></tr>
          {e.method === 'Package' && <tr><td>Additional charges (outside package)</td><td>{money(c.additional)}</td></tr>}
          <tr className="is-grand"><td>Total estimated amount</td><td>{money(c.total)}</td></tr>
        </tbody>
      </table>
      <table className="a4-table" style={{ marginTop: 8 }}>
        <thead><tr><th>Cost scenario (estimate — not a guaranteed cost)</th><th className="num">Minimum</th><th className="num">Expected</th><th className="num">Maximum</th></tr></thead>
        <tbody><tr><td>Based on configured prices and quantity ranges</td><td className="num">{money(c.scenarios.min)}</td><td className="num">{money(c.scenarios.expected)}</td><td className="num">{money(c.scenarios.max)}</td></tr></tbody>
      </table>
      <h2>Terms and conditions</h2>
      <ol style={{ fontSize: '8.5pt' }}>
        <li>This estimate is indicative and is not a final invoice or a demand for payment.</li>
        <li>Actual treatment requirements may vary; additional services may attract additional charges.</li>
        <li>Medication and investigation costs vary according to actual utilisation.</li>
        <li>This estimate is valid until {e.validTill ? fmtDate(e.validTill) : 'the date shown once generated'} (validity is configurable by the centre).</li>
        <li>Refunds and cancellations are governed by the centre’s published policy.</li>
        <li>Taxes and other charges are subject to applicable rules (demonstration tax configuration).</li>
      </ol>
      {e.notes && <p style={{ fontSize: '8.5pt' }}><strong>Notes:</strong> {e.notes}</p>}
      <div className="a4-sign">
        <div>Prepared by: {preparedBy}<br /><br />Authorised signatory: ____________________</div>
        <div>Patient / couple acknowledgement{e.acknowledgement ? `: ${e.acknowledgement.decision} by ${e.acknowledgement.by} on ${fmtDate(e.acknowledgement.date)}` : ''}<br /><br />Signature: ____________________ Date: ________</div>
      </div>
      <footer className="a4-foot"><span>{e.id} v{e.version} · Sofscript IVF Centre Management (demo)</span><span>Page 1</span></footer>
    </article>
  );
}
