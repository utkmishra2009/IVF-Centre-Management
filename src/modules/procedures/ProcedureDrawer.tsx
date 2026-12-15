/* Procedure documentation with a live readiness checklist.
   Hard stops (e.g. consent not verified, notes missing) block completion;
   warnings are shown and recorded. Contextual help explains the procedure. */
import { PrintLink } from '../../components/ui/PrintLink';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleHelp } from 'lucide-react';
import { Drawer } from '../../components/ui/Overlay';
import { StatusBadge, TypeTag } from '../../components/ui/Badge';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { useUi } from '../../store/ui';
import { completeProcedure, procedureReadiness } from '../../services/operations';
import { HardStop, type Finding } from '../../services/config';
import { FindingList } from '../patients/WorkspaceActions';
import { fmtDate, fmtTime } from '../../utils/format';
import type { Procedure } from '../../types/entities';

const HELP: Record<string, { what: string; why: string; dept: string; records: string; consent: string; next: string }> = {
  OPU: { what: 'Oocyte retrieval (ovum pick-up): eggs are collected from the ovaries with a fine needle under ultrasound guidance.', why: 'To obtain eggs for fertilisation in the laboratory.', dept: 'Procedure Theatre with Anaesthesia and the Embryology Laboratory', records: 'Anaesthesia, follicles aspirated, oocytes retrieved, findings, complications', consent: 'OPU consent (hard stop) and anaesthesia consent (warning)', next: 'Embryology registers the oocytes and performs IVF/ICSI the same day.' },
  'Embryo Transfer': { what: 'The selected embryo is placed in the uterus with a soft catheter.', why: 'To allow implantation.', dept: 'Procedure Theatre with Embryology', records: 'Embryos transferred, ease of transfer, findings', consent: 'Embryo transfer consent with the agreed number of embryos', next: 'Pregnancy test (beta-hCG) about two weeks later.' },
  'Frozen Embryo Transfer': { what: 'A thawed embryo is transferred in a prepared cycle.', why: 'To use embryos frozen in an earlier cycle.', dept: 'Procedure Theatre with Embryology', records: 'Thaw survival, embryos transferred, findings', consent: 'FET / thaw consent and embryo transfer consent', next: 'Pregnancy test about two weeks later.' },
  IUI: { what: 'Prepared sperm placed in the uterus.', why: 'To bring sperm closer to the egg around ovulation.', dept: 'Procedure Room with Andrology', records: 'Sample ID, post-preparation count, findings', consent: 'IUI consent', next: 'Pregnancy test about two weeks later.' },
};

export function ProcedureDrawer({ p, onClose }: { p: Procedure; onClose: () => void }) {
  const { can } = useSession();
  const toast = useToast();
  const { openLearn } = useUi();
  const [doc, setDoc] = useState({ findings: p.findings ?? '', notes: p.notes ?? '', anaesthesia: p.anaesthesia ?? '', complications: '', oocytesRetrieved: p.oocytesRetrieved ?? ('' as number | '') });
  const [findings, setFindings] = useState<Finding[] | null>(null);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => void procedureReadiness(p.id, doc).then(setFindings), 200);
    return () => clearTimeout(t);
  }, [p.id, doc]);
  const blocked = findings?.some((f) => f.level === 'hard');
  const h = HELP[p.type];
  const editable = p.status === 'Scheduled' && can('procedure.document');
  return (
    <Drawer wide title={<>{p.type} · <span className="mono">{p.id}</span></>} subtitle={<>{fmtDate(p.date)} {fmtTime(p.time)} · <Link to={`/patients/${p.coupleId}`}>{p.coupleId}</Link> · {p.cycleId}</>} onClose={onClose}
      footer={editable ? <>{p.type === 'OPU' && <PrintLink kind="opu" id={p.id}>OPU worksheet</PrintLink>}<span className="subtle" style={{ fontSize: 12 }}>{blocked ? 'Resolve the hard stops to complete.' : 'Ready to complete.'}</span><span style={{ flex: 1 }} /><button type="button" className="btn btn--primary" disabled={!!blocked} data-tour="btn-complete-procedure" onClick={async () => {
        try {
          const w = await completeProcedure(p.id, { ...doc, oocytesRetrieved: doc.oocytesRetrieved === '' ? undefined : Number(doc.oocytesRetrieved) });
          toast.success(`${p.type} completed`, w.length ? `${w.length} warning(s) recorded` : 'Documentation complete');
          onClose();
        } catch (e) {
          if (e instanceof HardStop) setFindings(e.findings);
          else toast.error('Not completed', e instanceof Error ? e.message : String(e));
        }
      }}>Complete procedure</button></> : p.type === 'OPU' ? <PrintLink kind="opu" id={p.id}>OPU worksheet</PrintLink> : undefined}>
      <div className="stack">
        <div className="proc-top"><TypeTag type={p.type} /><StatusBadge status={p.status} /><span style={{ flex: 1 }} /><button type="button" className="btn btn--sm btn--ghost" onClick={() => setHelp((x) => !x)} aria-expanded={help}><CircleHelp aria-hidden /> What is {p.type === 'OPU' ? 'OPU' : 'this'}?</button></div>
        {help && h && (
          <dl className="ctx-help">
            {[['What is it?', h.what], ['Why is it performed?', h.why], ['Who is responsible?', h.dept], ['What is recorded?', h.records], ['Which consent?', h.consent], ['What happens next?', h.next]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
            <button type="button" className="linklike" onClick={() => openLearn('procedures')}>Open the full guide</button>
          </dl>
        )}
        <section className="card">
          <div className="card__head"><h2>Pre-procedure readiness</h2><span className="subtle" style={{ fontSize: 12 }}>Checked live against configured rules</span></div>
          <div className="card__body">{findings === null ? <p className="subtle">Checking…</p> : findings.length ? <FindingList findings={findings} /> : <p className="ok-line">✓ All requirements met.</p>}</div>
        </section>
        <fieldset className="form-section" disabled={!editable}>
          <legend>Procedure documentation</legend>
          <div className="form-grid">
            {p.type === 'OPU' && <label className="field"><span className="field__label">Anaesthesia *</span><select className="select" value={doc.anaesthesia} onChange={(e) => setDoc({ ...doc, anaesthesia: e.target.value })}><option value="">Select</option>{['IV sedation', 'General anaesthesia', 'Local anaesthesia'].map((a) => <option key={a}>{a}</option>)}</select></label>}
            {p.type === 'OPU' && <label className="field"><span className="field__label">Oocytes retrieved * (from the laboratory)</span><input type="number" min={0} className="input" value={doc.oocytesRetrieved} onChange={(e) => setDoc({ ...doc, oocytesRetrieved: e.target.value === '' ? '' : Number(e.target.value) })} /></label>}
            <label className="field" style={{ gridColumn: '1 / -1' }}><span className="field__label">Findings *</span><textarea className="textarea" value={doc.findings} onChange={(e) => setDoc({ ...doc, findings: e.target.value })} placeholder="What was found / done" /></label>
            <label className="field" style={{ gridColumn: '1 / -1' }}><span className="field__label">Procedure note *</span><textarea className="textarea" value={doc.notes} onChange={(e) => setDoc({ ...doc, notes: e.target.value })} placeholder="Course of the procedure, ease, recovery" /></label>
            <label className="field" style={{ gridColumn: '1 / -1' }}><span className="field__label">Complications</span><input className="input" value={doc.complications} onChange={(e) => setDoc({ ...doc, complications: e.target.value })} placeholder="None" /></label>
          </div>
        </fieldset>
        {!editable && p.status === 'Scheduled' && <p className="subtle">View only for your role — specialists document procedures.</p>}
      </div>
    </Drawer>
  );
}
