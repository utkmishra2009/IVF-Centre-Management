/* Andrology worklist actions: receive a sample, record the analysis, record the preparation. */
import { useState } from 'react';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { useSession } from '../../store/session';
import { ActionDialog, Choice, WitnessSelect, defaultWitness } from '../../components/ui/ActionDialog';
import { CouplePicker } from '../../components/data/CouplePicker';
import { Drawer } from '../../components/ui/Overlay';
import { KV } from '../../components/ui/Misc';
import { StatusBadge } from '../../components/ui/Badge';
import { PrintLink } from '../../components/ui/PrintLink';
import { recordSemenAnalysis, registerSemenSample } from '../../services/operations';
import { prepareSample } from '../../services/lab';
import { fmtDateTime } from '../../utils/format';
import type { SemenSample } from '../../types/entities';

const PURPOSES = ['Diagnostic analysis', 'Treatment (IVF/ICSI)', 'IUI', 'Cryopreservation'] as const;

export function ReceiveSampleDialog({ onClose }: { onClose: () => void }) {
  const [coupleId, setCoupleId] = useState<string | null>(null);
  const [purpose, setPurpose] = useState<SemenSample['purpose']>('Diagnostic analysis');
  const [abst, setAbst] = useState('3');
  const [cycleId, setCycleId] = useState('');
  const [w, setW] = useState(defaultWitness('embryologist'));
  const d = useLive(async () => (coupleId ? { couple: await db.couples.get(coupleId), cycles: (await db.cycles.where('coupleId').equals(coupleId).toArray()).filter((c) => c.status === 'Active') } : null), [coupleId]);
  return (
    <ActionDialog wide title="Receive a semen sample" tour="receive-sample" intro="Find the couple, then confirm the label with a witness. The sample is always linked to the male partner." submitLabel="Register sample" onClose={onClose}
      blocked={!d?.couple ? 'Choose the couple.' : !w ? 'Choose the witness.' : null}
      onSubmit={async () => { const id = await registerSemenSample({ coupleId: d!.couple!.id, patientId: d!.couple!.maleId, cycleId: cycleId || null, purpose, abstinenceDays: Number(abst), witnessId: w }); return ['Sample registered', `${id} — record the analysis next`]; }}>
      <CouplePicker value={coupleId} onChange={setCoupleId} allowRegister={false} />
      <Choice label="Purpose" value={purpose} options={PURPOSES} onChange={setPurpose} />
      <div className="form-grid form-grid--3">
        <label className="field"><span className="field__label">Abstinence (days)</span><input className="input" type="number" min={0} max={30} value={abst} onChange={(e) => setAbst(e.target.value)} /></label>
        <label className="field"><span className="field__label">Treatment cycle</span><select className="select" value={cycleId} onChange={(e) => setCycleId(e.target.value)}><option value="">Not linked</option>{d?.cycles.map((c) => <option key={c.id} value={c.id}>{c.id} · {c.type}</option>)}</select></label>
        <WitnessSelect value={w} onChange={setW} prefer="embryologist" />
      </div>
    </ActionDialog>
  );
}

export function SampleDrawer({ s, onClose }: { s: SemenSample; onClose: () => void }) {
  const L = useLookups();
  const { can } = useSession();
  const [dlg, setDlg] = useState<null | 'analysis' | 'prep'>(null);
  return (
    <Drawer title={<span className="mono">{s.id}</span>} subtitle={<>{L.patientName(s.patientId)} · {s.purpose}</>} onClose={onClose}
      footer={<div className="drawer-actions">
        <PrintLink kind="semen" id={s.id}>Report</PrintLink>
        {s.status === 'Collected' && <button type="button" className="btn btn--primary" disabled={!can('andrology.record')} onClick={() => setDlg('analysis')} data-tour="btn-analysis">Record analysis</button>}
        {s.status === 'Analysed' && s.purpose !== 'Diagnostic analysis' && <button type="button" className="btn btn--primary" disabled={!can('andrology.record')} onClick={() => setDlg('prep')} data-tour="btn-prep">Record preparation</button>}
      </div>}>
      <div className="stack">
        <StatusBadge status={s.status} />
        <KV items={[['Couple', s.coupleId], ['Cycle', s.cycleId ?? '—'], ['Collected', fmtDateTime(s.collectedAt)], ['Method', s.collectionMethod], ['Abstinence', `${s.abstinenceDays} days`], ['Volume', s.volumeMl != null ? `${s.volumeMl} mL` : '—'], ['Concentration', s.concentrationMillionPerMl != null ? `${s.concentrationMillionPerMl} M/mL` : '—'], ['Progressive motility', s.progressiveMotilityPct != null ? `${s.progressiveMotilityPct}%` : '—'], ['Normal forms', s.normalFormsPct != null ? `${s.normalFormsPct}%` : '—'], ['Preparation', s.preparationMethod ? `${s.preparationMethod} · ${s.postPrepConcentration} M/mL · ${s.postPrepMotilityPct}%` : '—']]} />
      </div>
      {dlg === 'analysis' && <AnalysisDialog s={s} onClose={() => setDlg(null)} />}
      {dlg === 'prep' && <PrepDialog s={s} onClose={() => setDlg(null)} />}
    </Drawer>
  );
}

function AnalysisDialog({ s, onClose }: { s: SemenSample; onClose: () => void }) {
  const [v, setV] = useState({ vol: '', conc: '', mot: '', morph: '' });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  const empty = Object.values(v).some((x) => x === '');
  return (
    <ActionDialog title={`Analysis · ${s.id}`} intro="Enter the measured values. Interpretation is by the clinician." submitLabel="Save analysis" onClose={onClose} blocked={empty ? 'Enter all four values.' : null}
      onSubmit={async () => { await recordSemenAnalysis(s.id, { volumeMl: Number(v.vol), concentrationMillionPerMl: Number(v.conc), progressiveMotilityPct: Number(v.mot), normalFormsPct: Number(v.morph) }); return ['Analysis saved', s.id]; }}>
      <div className="form-grid">
        <label className="field"><span className="field__label">Volume (mL)</span><input className="input" type="number" step="0.1" value={v.vol} onChange={set('vol')} autoFocus /></label>
        <label className="field"><span className="field__label">Concentration (M/mL)</span><input className="input" type="number" value={v.conc} onChange={set('conc')} /></label>
        <label className="field"><span className="field__label">Progressive motility %</span><input className="input" type="number" value={v.mot} onChange={set('mot')} /></label>
        <label className="field"><span className="field__label">Normal forms %</span><input className="input" type="number" value={v.morph} onChange={set('morph')} /></label>
      </div>
    </ActionDialog>
  );
}
function PrepDialog({ s, onClose }: { s: SemenSample; onClose: () => void }) {
  const [m, setM] = useState<'Density gradient' | 'Swim-up' | 'Simple wash'>('Density gradient');
  const [c, setC] = useState('');
  const [mot, setMot] = useState('');
  return (
    <ActionDialog title={`Preparation · ${s.id}`} submitLabel="Save preparation" onClose={onClose} blocked={!c || !mot ? 'Enter the post-preparation values.' : null}
      onSubmit={async () => { await prepareSample(s.id, { method: m, postPrepConcentration: Number(c), postPrepMotilityPct: Number(mot) }); return ['Sample prepared', `${s.id} — ready for the laboratory`]; }}>
      <Choice label="Method" value={m} options={['Density gradient', 'Swim-up', 'Simple wash'] as const} onChange={setM} />
      <div className="form-grid">
        <label className="field"><span className="field__label">After prep (M/mL)</span><input className="input" type="number" value={c} onChange={(e) => setC(e.target.value)} /></label>
        <label className="field"><span className="field__label">After prep motility %</span><input className="input" type="number" value={mot} onChange={(e) => setMot(e.target.value)} /></label>
      </div>
    </ActionDialog>
  );
}
