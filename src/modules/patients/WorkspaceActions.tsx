/* Action dialogs used from the couple workspace. Each one calls a validated
   service and shows hard stops / warnings / info distinctly. */
import { useEffect, useState } from 'react';
import { Ban, Info, TriangleAlert } from 'lucide-react';
import { Dialog } from '../../components/ui/Overlay';
import { useToast } from '../../store/toast';
import { HardStop, type Finding } from '../../services/config';
import { checkCycleInitiation, completeStage, createCycle, addDocument } from '../../services/operations';
import { prepareConsent } from '../../services/consents';
import { CONSENT_TEMPLATES } from '../../data/consentTemplates';
import { addDays, todayIST } from '../../utils/format';
import type { Couple, CycleType, DocumentRecord, StageKey, TreatmentCycle } from '../../types/entities';

export function FindingList({ findings }: { findings: Finding[] }) {
  if (!findings.length) return null;
  const icon = { hard: Ban, warn: TriangleAlert, info: Info };
  const label = { hard: 'Hard stop', warn: 'Warning', info: 'Information' };
  return (
    <ul className="findings">
      {findings.map((f, i) => {
        const I = icon[f.level];
        return (
          <li key={i} className={`finding finding--${f.level}`}>
            <I aria-hidden />
            <div>
              <strong>{label[f.level]} · {f.message}</strong>
              {f.fix && <span>What to do: {f.fix}</span>}
              <span className="finding__rule">Rule {f.ruleId} · configurable · demo rule pending specialist validation</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function StartCycleDialog({ couple, onClose, onDone }: { couple: Couple; onClose: () => void; onDone: (id: string) => void }) {
  const toast = useToast();
  const [type, setType] = useState<CycleType>('ICSI');
  const [protocol, setProtocol] = useState('Antagonist protocol (documented by specialist)');
  const [startDate, setStartDate] = useState(todayIST());
  const [findings, setFindings] = useState<Finding[] | null>(null);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setFindings(null);
    setAck(false);
    void checkCycleInitiation(couple.id, type).then(setFindings);
  }, [couple.id, type]);
  const blocking = findings?.some((f) => f.level === 'hard');
  const warns = findings?.some((f) => f.level === 'warn');
  return (
    <Dialog title="Start a treatment cycle" onClose={onClose} footer={<>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn btn--primary" disabled={busy || !findings || blocking || (warns && !ack)} data-tour="btn-start-cycle" onClick={async () => {
        setBusy(true);
        try {
          const r = await createCycle({ coupleId: couple.id, type, protocol, startDate });
          toast.success(`${r.id} started`, r.findings.length ? `${r.findings.length} warning(s) acknowledged and recorded on the cycle.` : 'All pre-checks passed.');
          onDone(r.id);
        } catch (e) {
          if (e instanceof HardStop) setFindings(e.findings);
          else toast.error('Cycle not started', errText(e));
        } finally {
          setBusy(false);
        }
      }}>{busy ? 'Starting…' : 'Start cycle'}</button>
    </>}>
      <div className="stack">
        <div className="form-grid">
          <label className="field"><span className="field__label">Treatment type *</span>
            <select className="select" value={type} onChange={(e) => setType(e.target.value as CycleType)}>{(['IVF', 'ICSI', 'IUI', 'FET'] as CycleType[]).map((t) => <option key={t}>{t}</option>)}</select></label>
          <label className="field"><span className="field__label">Start date *</span><input type="date" className="input" value={startDate} min={addDays(todayIST(), -7)} onChange={(e) => setStartDate(e.target.value)} /></label>
          <label className="field" style={{ gridColumn: '1 / -1' }}><span className="field__label">Protocol (as documented by the specialist) *</span><input className="input" value={protocol} onChange={(e) => setProtocol(e.target.value)} /><span className="field__hint">The system records the protocol; it never selects or doses one.</span></label>
        </div>
        <h3 className="mini-title">Pre-initiation checks</h3>
        {!findings ? <p className="subtle">Checking…</p> : findings.length === 0 ? <p className="ok-line">✓ All configured checks passed.</p> : <FindingList findings={findings} />}
        {!blocking && warns && <label className="check"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> I have reviewed the warnings; they will be recorded on the cycle.</label>}
      </div>
    </Dialog>
  );
}

export function CompleteStageDialog({ cycle, stage, onClose }: { cycle: TreatmentCycle; stage: StageKey; onClose: () => void }) {
  const toast = useToast();
  const s = cycle.stages.find((x) => x.key === stage)!;
  const [note, setNote] = useState('');
  const [findings, setFindings] = useState<Finding[]>([]);
  return (
    <Dialog title={`Complete “${s.label}”`} onClose={onClose} footer={<>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn btn--primary" onClick={async () => {
        try {
          const f = await completeStage(cycle.id, stage, note);
          toast.success(`${s.label} completed`, f.length ? `${f.length} warning(s) recorded.` : undefined);
          onClose();
        } catch (e) {
          if (e instanceof HardStop) setFindings(e.findings);
          else toast.error('Not completed', errText(e));
        }
      }}>Mark complete</button>
    </>}>
      <p className="subtle">A stage is complete only when its documentation exists. Opening a record never completes a stage.</p>
      <ul className="doclist">{s.documentation.map((d) => <li key={d}>{d}</li>)}</ul>
      <label className="field"><span className="field__label">Note (optional)</span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <FindingList findings={findings} />
    </Dialog>
  );
}

export function PrepareConsentDialog({ couple, cycles, onClose, onDone }: { couple: Couple; cycles: TreatmentCycle[]; onClose: () => void; onDone: (id: string) => void }) {
  const toast = useToast();
  const [templateId, setTemplateId] = useState('CT-GEN');
  const [cycleId, setCycleId] = useState(cycles[0]?.id ?? '');
  const t = CONSENT_TEMPLATES.find((x) => x.id === templateId)!;
  return (
    <Dialog title="Prepare a consent document" onClose={onClose} footer={<>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn btn--primary" onClick={async () => {
        try {
          const id = await prepareConsent({ coupleId: couple.id, templateId, cycleId: t.appliesTo === 'Couple' ? null : cycleId || null });
          toast.success('Consent document generated', `${id} · patient and treatment details populated`);
          onDone(id);
        } catch (e) {
          toast.error('Not generated', errText(e));
        }
      }}>Generate document</button>
    </>}>
      <div className="form-grid">
        <label className="field" style={{ gridColumn: '1 / -1' }}><span className="field__label">Template *</span>
          <select className="select" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
            {CONSENT_TEMPLATES.map((x) => <option key={x.id} value={x.id} disabled={!x.enabled}>{x.title}{!x.enabled ? ' (disabled)' : ''}</option>)}
          </select>
          <span className="field__hint">{t.summary} · applies to: {t.appliesTo}{t.regulated ? ' · regulated – legal review required' : ''}</span></label>
        {t.appliesTo !== 'Couple' && (
          <label className="field"><span className="field__label">Treatment cycle *</span>
            <select className="select" value={cycleId} onChange={(e) => setCycleId(e.target.value)}><option value="">Select</option>{cycles.map((c) => <option key={c.id} value={c.id}>{c.id} · {c.type} · {c.status}</option>)}</select></label>
        )}
      </div>
    </Dialog>
  );
}

export function UploadDocumentDialog({ coupleId, onClose }: { coupleId: string; onClose: () => void }) {
  const toast = useToast();
  const [cat, setCat] = useState<DocumentRecord['category']>('External document');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  return (
    <Dialog title="Upload a document (simulated)" onClose={onClose} footer={<>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn btn--primary" onClick={async () => {
        try {
          const id = await addDocument({ coupleId, category: cat, title, fileName: file?.name ?? '', sizeKb: file ? Math.ceil(file.size / 1024) : 0 });
          toast.success('Document added', `${id} · stored as a demo record only — the file itself is not uploaded anywhere.`);
          onClose();
        } catch (e) {
          toast.error('Not added', errText(e));
        }
      }}>Add document</button>
    </>}>
      <div className="form-grid">
        <label className="field"><span className="field__label">Category *</span><select className="select" value={cat} onChange={(e) => setCat(e.target.value as DocumentRecord['category'])}>{['Previous medical report', 'Investigation report', 'Prescription', 'Consent form', 'Procedure document', 'Laboratory document', 'Treatment summary', 'External document'].map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="field"><span className="field__label">Title *</span><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="field" style={{ gridColumn: '1 / -1' }}><span className="field__label">File (PDF/JPG/PNG, max 10 MB) *</span><input type="file" className="input" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /><span className="field__hint">Simulated: only the file name and size are recorded. Nothing leaves your browser.</span></label>
      </div>
    </Dialog>
  );
}
