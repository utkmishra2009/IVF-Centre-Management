/* Focused dialogs for each cycle step — every one calls the real validated service. */
import { useMemo, useState } from 'react';
import { ActionDialog, Choice, WitnessSelect, defaultWitness } from '../../components/ui/ActionDialog';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { db } from '../../data/db';
import { USERS, SPECIALIST_IDS } from '../../data/reference';
import { getActor } from '../../services/repository';
import { getConfig } from '../../services/config';
import { recordMonitoringVisit, recordOutcome, setCycleStatus, closeCycle } from '../../services/operations';
import { reviewScan } from '../../services/workflows';
import { freezeAll, thawForCycle, performIui, performTransfer, prepareIuiSample, prescribe, recordPregnancyMilestone, recordTrigger } from '../../services/lab';
import { diffDays, fmtDate, todayIST } from '../../utils/format';
import type { MonitoringVisit, TreatmentCycle } from '../../types/entities';

type P = { cycle: TreatmentCycle; onClose: () => void };
const nums = (s: string) => s.split(/[\s,;]+/).filter(Boolean).map(Number);
const nowLocal = () => { const d = new Date(Date.now() + 5.5 * 36e5); return d.toISOString().slice(0, 16); };

export function cycleDay(c: TreatmentCycle) {
  return diffDays(todayIST(), c.lmpDate ?? c.startDate) + 1;
}

const DRUGS: { drug: string; category: string; route: string; dose: string }[] = [
  { drug: 'Recombinant FSH', category: 'Gonadotropin', route: 'SC injection', dose: '' },
  { drug: 'hMG', category: 'Gonadotropin', route: 'SC injection', dose: '' },
  { drug: 'GnRH antagonist', category: 'Pituitary suppression', route: 'SC injection', dose: '' },
  { drug: 'Letrozole', category: 'Ovulation induction', route: 'Oral', dose: '' },
  { drug: 'Estradiol valerate', category: 'Endometrial preparation', route: 'Oral', dose: '' },
  { drug: 'Micronised progesterone', category: 'Luteal support', route: 'Vaginal', dose: '' },
];
export function PrescribeDialog({ cycle, onClose }: P) {
  const [pick, setPick] = useState(0);
  const [drug, setDrug] = useState(DRUGS[0].drug);
  const [dose, setDose] = useState('');
  const [freq, setFreq] = useState<'Once daily' | 'Twice daily' | 'Single dose'>('Once daily');
  const [start, setStart] = useState(todayIST());
  const [days, setDays] = useState('8');
  const d = DRUGS[pick];
  return (
    <ActionDialog title="Prescribe medication" intro="The dose is written by the prescribing clinician exactly as decided — the system never calculates or suggests a dose." submitLabel="Prescribe" onClose={onClose}
      blocked={!dose.trim() ? 'Write the dose.' : null}
      onSubmit={async () => { const id = await prescribe(cycle.id, { drug, category: d.category, dose, route: d.route, frequency: freq, startDate: start, days: Number(days) }); return ['Prescribed', `${id} · doses added to the timeline`]; }}>
      <div className="choice choice--wrap">{DRUGS.map((x, i) => <button key={x.drug} type="button" className={pick === i ? 'is-on' : ''} onClick={() => { setPick(i); setDrug(x.drug); }}>{x.drug}</button>)}</div>
      <div className="form-grid">
        <label className="field"><span className="field__label">Medicine</span><input className="input" value={drug} onChange={(e) => setDrug(e.target.value)} /></label>
        <label className="field"><span className="field__label">Dose <span className="field__req">*</span></span><input className="input" value={dose} onChange={(e) => setDose(e.target.value)} placeholder="e.g. 225 IU" autoFocus /></label>
        <label className="field"><span className="field__label">Starts</span><input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label className="field"><span className="field__label">For (days)</span><input className="input" type="number" min={1} max={30} value={days} onChange={(e) => setDays(e.target.value)} disabled={freq === 'Single dose'} /></label>
      </div>
      <Choice label="How often" value={freq} options={['Once daily', 'Twice daily', 'Single dose'] as const} onChange={setFreq} />
      <p className="subtle" style={{ fontSize: 12, margin: 0 }}>Route: {d.route} · Category: {d.category}</p>
    </ActionDialog>
  );
}

export function ScanDialog({ cycle, onClose }: P) {
  const [day, setDay] = useState(String(cycleDay(cycle)));
  const [left, setLeft] = useState('');
  const [right, setRight] = useState('');
  const [endo, setEndo] = useState('');
  const [e2, setE2] = useState('');
  const fet = cycle.type === 'FET';
  return (
    <ActionDialog title="Record today’s scan" tour="scan-dialog" intro={fet ? 'For a frozen transfer only the lining is measured.' : 'Type follicle sizes in mm, separated by commas or spaces. Leave an ovary empty if no follicle is seen.'} submitLabel="Save scan" onClose={onClose}
      blocked={!endo ? 'Enter the endometrial thickness.' : null}
      onSubmit={async () => { const id = await recordMonitoringVisit({ cycleId: cycle.id, cycleDay: Number(day), left: nums(left), right: nums(right), endometriumMm: Number(endo), estradiol: e2 ? Number(e2) : undefined }); return ['Scan saved', `${id} — waiting for the specialist’s review`]; }}>
      <div className="form-grid">
        <label className="field"><span className="field__label">Cycle day</span><input className="input" type="number" value={day} onChange={(e) => setDay(e.target.value)} /></label>
        <label className="field"><span className="field__label">Endometrium (mm) <span className="field__req">*</span></span><input className="input" type="number" step="0.1" value={endo} onChange={(e) => setEndo(e.target.value)} autoFocus={fet} /></label>
        {!fet && <label className="field"><span className="field__label">Left ovary follicles (mm)</span><input className="input" value={left} onChange={(e) => setLeft(e.target.value)} placeholder="18, 16, 14" autoFocus inputMode="decimal" /></label>}
        {!fet && <label className="field"><span className="field__label">Right ovary follicles (mm)</span><input className="input" value={right} onChange={(e) => setRight(e.target.value)} placeholder="17, 15" inputMode="decimal" /></label>}
        <label className="field"><span className="field__label">Estradiol (pg/mL, optional)</span><input className="input" type="number" value={e2} onChange={(e) => setE2(e.target.value)} /></label>
      </div>
      {!fet && (left || right) && <p className="subtle" style={{ margin: 0, fontSize: 12.5 }}>{nums(left).length + nums(right).length} follicle(s) · largest {Math.max(0, ...nums(left), ...nums(right))} mm</p>}
    </ActionDialog>
  );
}

const DECISIONS = ['Continue the same doses; next scan in 2 days', 'Continue; adjust the dose as prescribed', 'Trigger tonight as prescribed', 'Lining adequate — proceed to transfer planning'];
export function ReviewScanDialog({ visit, onClose }: { visit: MonitoringVisit; onClose: () => void }) {
  const [text, setText] = useState('');
  return (
    <ActionDialog title={`Review scan · day ${visit.cycleDay}`} tour="review-dialog" intro="The specialist writes the decision. Tap a phrase to start from it, then edit — nothing is decided by the system." submitLabel="Save review" onClose={onClose}
      blocked={text.trim().length < 5 ? 'Write the decision (at least 5 characters).' : null}
      onSubmit={async () => { await reviewScan(visit.id, text); return ['Scan reviewed', 'Decision documented']; }}>
      <p style={{ margin: 0, fontSize: 13 }}>Left: {visit.leftFollicles.join(', ') || 'none'} mm · Right: {visit.rightFollicles.join(', ') || 'none'} mm · Endometrium {visit.endometriumMm} mm{visit.estradiol ? ` · E2 ${visit.estradiol}` : ''}</p>
      <div className="choice choice--wrap">{DECISIONS.map((d) => <button key={d} type="button" onClick={() => setText(d)}>{d}</button>)}</div>
      <label className="field"><span className="field__label">Decision <span className="field__req">*</span></span><textarea className="textarea" value={text} onChange={(e) => setText(e.target.value)} /></label>
    </ActionDialog>
  );
}

export function TriggerDialog({ cycle, onClose }: P) {
  const [drug, setDrug] = useState('hCG (recombinant)');
  const [dose, setDose] = useState('');
  const [at, setAt] = useState(nowLocal());
  const [by, setBy] = useState(SPECIALIST_IDS.includes(getActor().userId) ? getActor().userId : cycle.consultantId);
  const h = cycle.type === 'IUI' ? getConfig().lab.triggerToIuiHours : getConfig().lab.triggerToOpuHours;
  return (
    <ActionDialog title="Record the trigger" tour="trigger-dialog" intro={`Record the trigger exactly as decided and given. The ${cycle.type === 'IUI' ? 'IUI' : 'egg pick-up (OPU)'} is booked about ${h} hours later — you can change it in Procedures.`} submitLabel="Record trigger" onClose={onClose}
      blocked={!dose.trim() ? 'Write the dose given.' : null}
      onSubmit={async () => { const r = await recordTrigger(cycle.id, { drug, dose, at: `${at}:00+05:30`, decidedById: by }); return ['Trigger recorded', r.procedureId ? `${cycle.type === 'IUI' ? 'IUI' : 'OPU'} booked for ${r.suggested} (${r.procedureId})` : `Suggested ${cycle.type === 'IUI' ? 'IUI' : 'OPU'} time: ${r.suggested} — already scheduled`]; }}>
      <Choice label="Drug" value={drug} options={['hCG (recombinant)', 'hCG (urinary)', 'GnRH agonist trigger', 'Dual trigger'] as const} onChange={setDrug} />
      <div className="form-grid">
        <label className="field"><span className="field__label">Dose given <span className="field__req">*</span></span><input className="input" value={dose} onChange={(e) => setDose(e.target.value)} placeholder="as prescribed" autoFocus /></label>
        <label className="field"><span className="field__label">Given at</span><input className="input" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></label>
        <label className="field"><span className="field__label">Decided by</span><select className="select" value={by} onChange={(e) => setBy(e.target.value)}>{SPECIALIST_IDS.map((d) => <option key={d} value={d}>{USERS.find((u) => u.id === d)?.name}</option>)}</select></label>
      </div>
    </ActionDialog>
  );
}

export function TransferDialog({ cycle, onClose }: P) {
  const embryos = useLive(async () => (cycle.type === 'FET' ? (await db.embryos.where('coupleId').equals(cycle.coupleId).toArray()).filter((e) => e.status === 'Thawed') : (await db.embryos.where('cycleId').equals(cycle.id).toArray()).filter((e) => e.status === 'In Culture')), [cycle.id]);
  const planned = useMemo(() => (embryos ?? []).filter((e) => e.plan === 'Transfer').map((e) => e.id), [embryos]);
  const [sel, setSel] = useState<string[] | null>(null);
  const chosen = sel ?? planned;
  const [cath, setCath] = useState('Soft catheter');
  const [ease, setEase] = useState<'Easy' | 'Moderate' | 'Difficult'>('Easy');
  const [w, setW] = useState(defaultWitness());
  const [note, setNote] = useState('Uneventful transfer under ultrasound guidance.');
  const last = (id: string) => { const e = embryos?.find((x) => x.id === id); const o = e?.observations[e.observations.length - 1]; return o ? `Day ${o.day} · ${o.stage}${o.grade ? ` · ${o.grade}` : ''}` : ''; };
  return (
    <ActionDialog title={cycle.type === 'FET' ? 'Frozen embryo transfer' : 'Embryo transfer'} tour="transfer-dialog" intro="Choose the embryo(s) loaded in the catheter. The embryologist witnesses the identity check; the procedure is documented and the embryos are marked transferred in one step." submitLabel="Record transfer" onClose={onClose}
      blocked={!chosen.length ? 'Choose the embryo(s).' : !w ? 'Choose the witness.' : null}
      onSubmit={async () => { const id = await performTransfer(cycle.id, { embryoIds: chosen, catheter: cath, ease, witnessId: w, notes: note }); return ['Transfer recorded', `${id} · ${chosen.length} embryo(s) · witnessed`]; }}>
      {embryos && !embryos.length && <p className="callout callout--warning">{cycle.type === 'FET' ? 'No thawed embryo yet — thaw first.' : 'No embryo is in culture for this cycle.'}</p>}
      <ul className="pick-list">
        {(embryos ?? []).map((e) => (
          <li key={e.id}><label className="check"><input type="checkbox" checked={chosen.includes(e.id)} onChange={(x) => setSel(x.target.checked ? [...chosen, e.id] : chosen.filter((y) => y !== e.id))} /> <span className="mono">{e.id}</span> <span className="subtle">{last(e.id)}</span> {e.plan === 'Transfer' && <span className="badge badge--teal">Planned</span>}</label></li>
        ))}
      </ul>
      <div className="form-grid">
        <label className="field"><span className="field__label">Catheter</span><select className="select" value={cath} onChange={(e) => setCath(e.target.value)}>{['Soft catheter', 'Firm catheter', 'Catheter with stylet'].map((x) => <option key={x}>{x}</option>)}</select></label>
        <WitnessSelect value={w} onChange={setW} />
      </div>
      <Choice label="Ease" value={ease} options={['Easy', 'Moderate', 'Difficult'] as const} onChange={setEase} />
      <label className="field"><span className="field__label">Note</span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></label>
    </ActionDialog>
  );
}

export function ThawDialog({ cycle, onClose }: P) {
  const items = useLive(async () => (await db.cryoItems.where('coupleId').equals(cycle.coupleId).toArray()).filter((i) => i.status === 'Stored' && i.materialType === 'Embryo'), [cycle.coupleId]);
  const [item, setItem] = useState('');
  const [scan, setScan] = useState('');
  const [w, setW] = useState(defaultWitness());
  const it = items?.find((x) => x.id === item);
  return (
    <ActionDialog title="Thaw embryos" tour="thaw-dialog" intro="Take the device out, scan (or type) its label to confirm it is the right one, and have a colleague witness." submitLabel="Record thaw" onClose={onClose}
      blocked={!item ? 'Choose the stored device.' : !scan ? 'Scan the device label.' : !w ? 'Choose the witness.' : null}
      onSubmit={async () => { await thawForCycle(cycle.id, item, { witnessId: w, scannedBarcode: scan }); return ['Thaw recorded', `${item} — embryos now available for transfer`]; }}>
      <ul className="pick-list">{(items ?? []).map((i) => <li key={i.id}><label className="check"><input type="radio" name="thaw" checked={item === i.id} onChange={() => setItem(i.id)} /> <span className="mono">{i.id}</span> <span className="subtle">{i.materialIds.length} embryo(s) · {i.location.tankId} C{i.location.canister}/G{i.location.goblet}/P{i.location.position} · frozen {fmtDate(i.frozenOn)}</span></label></li>)}</ul>
      {items && !items.length && <p className="callout callout--warning">This couple has no stored embryos.</p>}
      <div className="form-grid">
        <label className="field"><span className="field__label">Scanned label</span><input className="input mono" value={scan} onChange={(e) => setScan(e.target.value.toUpperCase())} placeholder={it ? `e.g. ${it.id}` : 'CRY-…'} data-tour="scan-label" /></label>
        <WitnessSelect value={w} onChange={setW} />
      </div>
      {it && scan && scan !== it.id && <p className="field__error">The scanned label does not match {it.id} — stop and check the device.</p>}
    </ActionDialog>
  );
}

export function IuiPrepDialog({ cycle, onClose }: P) {
  const [f, setF] = useState({ abst: '3', vol: '2.5', conc: '40', mot: '45', morph: '5', method: 'Density gradient', pconc: '20', pmot: '85' });
  const [w, setW] = useState(defaultWitness('embryologist'));
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <ActionDialog title="Prepare the sperm sample for IUI" tour="iui-prep-dialog" intro="Receive the sample (label witnessed), record the analysis and the preparation — one step. Values are as measured in the andrology lab." submitLabel="Save prepared sample" onClose={onClose}
      blocked={!w ? 'Choose the witness for the label check.' : null}
      onSubmit={async () => { const id = await prepareIuiSample(cycle.id, { abstinenceDays: Number(f.abst), witnessId: w, volumeMl: Number(f.vol), concentration: Number(f.conc), motilityPct: Number(f.mot), normalFormsPct: Number(f.morph), method: f.method, postPrepConcentration: Number(f.pconc), postPrepMotilityPct: Number(f.pmot) }); return ['Sample prepared', `${id} — ready for insemination`]; }}>
      <h4 className="mini-title">Received</h4>
      <div className="form-grid form-grid--3">
        <label className="field"><span className="field__label">Abstinence (days)</span><input className="input" type="number" value={f.abst} onChange={set('abst')} /></label>
        <WitnessSelect value={w} onChange={setW} />
      </div>
      <h4 className="mini-title">Analysis</h4>
      <div className="form-grid form-grid--4">
        <label className="field"><span className="field__label">Volume (mL)</span><input className="input" type="number" step="0.1" value={f.vol} onChange={set('vol')} /></label>
        <label className="field"><span className="field__label">Concentration (M/mL)</span><input className="input" type="number" value={f.conc} onChange={set('conc')} /></label>
        <label className="field"><span className="field__label">Progressive motility %</span><input className="input" type="number" value={f.mot} onChange={set('mot')} /></label>
        <label className="field"><span className="field__label">Normal forms %</span><input className="input" type="number" value={f.morph} onChange={set('morph')} /></label>
      </div>
      <h4 className="mini-title">Preparation</h4>
      <div className="form-grid form-grid--3">
        <label className="field"><span className="field__label">Method</span><select className="select" value={f.method} onChange={set('method')}>{['Density gradient', 'Swim-up', 'Simple wash'].map((x) => <option key={x}>{x}</option>)}</select></label>
        <label className="field"><span className="field__label">After prep (M/mL)</span><input className="input" type="number" value={f.pconc} onChange={set('pconc')} /></label>
        <label className="field"><span className="field__label">After prep motility %</span><input className="input" type="number" value={f.pmot} onChange={set('pmot')} /></label>
      </div>
    </ActionDialog>
  );
}

export function IuiDialog({ cycle, onClose }: P) {
  const sample = useLive(async () => (await db.semenSamples.where('cycleId').equals(cycle.id).toArray()).find((s) => s.status === 'Prepared'), [cycle.id]);
  const [vol, setVol] = useState('0.5');
  const [cath, setCath] = useState('Soft IUI catheter');
  const [ease, setEase] = useState<'Easy' | 'Moderate' | 'Difficult'>('Easy');
  const [w, setW] = useState(defaultWitness('nurse'));
  const [note, setNote] = useState('Patient comfortable; rested 10 minutes after insemination.');
  const L = useLookups();
  return (
    <ActionDialog title="Perform insemination (IUI)" tour="iui-dialog" intro="Read the name and sample ID aloud with a witness before inseminating." submitLabel="Record IUI" onClose={onClose}
      blocked={!sample ? 'No prepared sample for this cycle yet.' : !w ? 'Choose the witness.' : null}
      onSubmit={async () => { const id = await performIui(cycle.id, { sampleId: sample!.id, volumeMl: Number(vol), catheter: cath, ease, witnessId: w, notes: note }); return ['IUI recorded', `${id} · pregnancy test due in ${getConfig().lab.betaHcgAfterDays} days`]; }}>
      {sample ? <div className="picked"><div className="picked__t"><strong className="mono">{sample.id}</strong><span>{L.patientName(sample.patientId)} · {sample.preparationMethod} · {sample.postPrepConcentration} M/mL · {sample.postPrepMotilityPct}% motile</span></div></div> : <p className="callout callout--warning">Ask andrology to prepare the sample first.</p>}
      <div className="form-grid">
        <label className="field"><span className="field__label">Volume (mL)</span><input className="input" type="number" step="0.1" value={vol} onChange={(e) => setVol(e.target.value)} /></label>
        <label className="field"><span className="field__label">Catheter</span><select className="select" value={cath} onChange={(e) => setCath(e.target.value)}>{['Soft IUI catheter', 'Firm IUI catheter'].map((x) => <option key={x}>{x}</option>)}</select></label>
        <WitnessSelect value={w} onChange={setW} prefer="nurse" />
      </div>
      <Choice label="Ease" value={ease} options={['Easy', 'Moderate', 'Difficult'] as const} onChange={setEase} />
      <label className="field"><span className="field__label">Note</span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></label>
    </ActionDialog>
  );
}

export function OutcomeDialog({ cycle, onClose }: P) {
  const o = cycle.outcome ?? {};
  const hasBeta = o.betaHcgResult === 'Positive' || o.betaHcgResult === 'Negative';
  const step = !hasBeta ? 'beta' : o.betaHcgResult === 'Negative' || o.pregnancyLoss ? 'done' : o.clinicalPregnancy !== 'Confirmed' ? 'clinical' : o.ongoingPregnancy !== 'Confirmed' && o.ongoingPregnancy !== 'Not confirmed' ? 'ongoing' : o.liveBirth !== 'Recorded' && o.ongoingPregnancy === 'Confirmed' ? 'birth' : 'done';
  const [res, setRes] = useState<'Positive' | 'Negative' | ''>('');
  const [val, setVal] = useState('');
  const [date, setDate] = useState(todayIST());
  const [sacs, setSacs] = useState('1');
  const [hb, setHb] = useState('1');
  const [ongoing, setOngoing] = useState<'Confirmed' | 'Not confirmed' | ''>('');
  const [babies, setBabies] = useState('1');
  const [loss, setLoss] = useState<'' | 'Biochemical' | 'Miscarriage' | 'Ectopic' | 'Other'>('');
  const title = { beta: 'Record the pregnancy test (beta-hCG)', clinical: 'Record the pregnancy scan', ongoing: 'Record ongoing pregnancy', birth: 'Record the birth', done: 'Outcome complete' }[step];
  return (
    <ActionDialog title={title} tour="outcome-dialog" intro="Each milestone is recorded separately when it happens. A positive test is not a clinical pregnancy, and nothing is predicted." submitLabel="Save" onClose={onClose}
      blocked={step === 'done' ? 'Nothing further to record.' : step === 'beta' && !res ? 'Choose positive or negative.' : step === 'ongoing' && !ongoing && !loss ? 'Choose the result.' : null}
      onSubmit={async () => {
        if (loss) { await recordPregnancyMilestone(cycle.id, { kind: 'loss', date, loss }); return ['Pregnancy loss recorded', loss]; }
        if (step === 'beta') { await recordOutcome(cycle.id, res as 'Positive' | 'Negative', val ? Number(val) : null, date); return ['Pregnancy test recorded', `${res}${val ? ` · ${val} mIU/mL` : ''}`]; }
        if (step === 'clinical') { await recordPregnancyMilestone(cycle.id, { kind: 'clinical', date, sacs: Number(sacs), heartbeats: Number(hb) }); return ['Scan recorded', `${sacs} sac(s), ${hb} heartbeat(s)`]; }
        if (step === 'ongoing') { await recordPregnancyMilestone(cycle.id, { kind: 'ongoing', date, confirmed: ongoing === 'Confirmed' }); return ['Recorded', `Ongoing pregnancy ${ongoing.toLowerCase()}`]; }
        await recordPregnancyMilestone(cycle.id, { kind: 'livebirth', date, babies: Number(babies) }); return ['Birth recorded', `${babies} baby(ies)`];
      }}>
      <label className="field" style={{ maxWidth: 220 }}><span className="field__label">Date</span><input className="input" type="date" value={date} max={todayIST()} onChange={(e) => setDate(e.target.value)} /></label>
      {step === 'beta' && <><Choice label="Result" value={res} options={['Positive', 'Negative'] as const} onChange={setRes} /><label className="field" style={{ maxWidth: 220 }}><span className="field__label">Value (mIU/mL, optional)</span><input className="input" type="number" value={val} onChange={(e) => setVal(e.target.value)} /></label></>}
      {step === 'clinical' && <div className="form-grid"><label className="field"><span className="field__label">Gestational sacs</span><input className="input" type="number" min={1} value={sacs} onChange={(e) => setSacs(e.target.value)} /></label><label className="field"><span className="field__label">Fetal heartbeats</span><input className="input" type="number" min={0} value={hb} onChange={(e) => setHb(e.target.value)} /></label></div>}
      {step === 'ongoing' && <Choice label="Ongoing pregnancy" value={ongoing} options={['Confirmed', 'Not confirmed'] as const} onChange={setOngoing} />}
      {step === 'birth' && <label className="field" style={{ maxWidth: 220 }}><span className="field__label">Babies born</span><input className="input" type="number" min={1} max={4} value={babies} onChange={(e) => setBabies(e.target.value)} /></label>}
      {step !== 'beta' && step !== 'done' && (
        <details className="fold"><summary>Record a pregnancy loss instead</summary><div className="fold__body"><Choice label="Loss" value={loss} options={['Biochemical', 'Miscarriage', 'Ectopic', 'Other'] as const} onChange={setLoss} /></div></details>
      )}
    </ActionDialog>
  );
}

const REASONS = { 'On Hold': ['Patient request — personal reasons', 'Awaiting investigation result', 'Medical reason'], Cancelled: ['Poor response to stimulation', 'Risk of OHSS', 'Premature ovulation', 'Patient request', 'Medical reason'], Active: ['Ready to continue'] };
export function CycleStatusDialog({ cycle, to, onClose }: P & { to: 'On Hold' | 'Cancelled' | 'Active' }) {
  const [reason, setReason] = useState('');
  return (
    <ActionDialog title={to === 'Active' ? 'Resume the cycle' : to === 'On Hold' ? 'Put the cycle on hold' : 'Cancel the cycle'} danger={to === 'Cancelled'} intro={to === 'Cancelled' ? 'Cancelling stops every open step. The record and everything done so far is kept.' : undefined} submitLabel={to === 'Active' ? 'Resume' : to === 'On Hold' ? 'Put on hold' : 'Cancel cycle'} onClose={onClose}
      blocked={reason.trim().length < 5 ? 'Choose or write the reason.' : null}
      onSubmit={async () => { await setCycleStatus(cycle.id, to, reason); return [to === 'Active' ? 'Cycle resumed' : `Cycle ${to.toLowerCase()}`, reason]; }}>
      <div className="choice choice--wrap">{REASONS[to].map((r) => <button key={r} type="button" className={reason === r ? 'is-on' : ''} onClick={() => setReason(r)}>{r}</button>)}</div>
      <label className="field"><span className="field__label">Reason</span><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
    </ActionDialog>
  );
}

export function FreezeAllDialog({ cycle, onClose }: P) {
  const [reason, setReason] = useState('');
  return (
    <ActionDialog title="Convert to freeze-all" intro="No fresh transfer: any scheduled transfer is cancelled and the embryos planned for transfer are re-planned for freezing. Freeze them from the embryo workbench." submitLabel="Convert to freeze-all" onClose={onClose}
      blocked={reason.trim().length < 5 ? 'Choose or write the clinical reason.' : null}
      onSubmit={async () => { await freezeAll(cycle.id, reason); return ['Cycle is now freeze-all', reason]; }}>
      <div className="choice choice--wrap">{['Risk of OHSS', 'Raised progesterone on trigger day', 'Endometrium not suitable', 'Genetic testing planned', 'Patient request'].map((r) => <button key={r} type="button" className={reason === r ? 'is-on' : ''} onClick={() => setReason(r)}>{r}</button>)}</div>
      <label className="field"><span className="field__label">Reason</span><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
    </ActionDialog>
  );
}

export function CloseCycleDialog({ cycle, onClose }: P) {
  const [s, setS] = useState('');
  return (
    <ActionDialog title="Close the cycle" intro="Closing needs the pregnancy test result and no embryo left in culture." submitLabel="Close cycle" onClose={onClose}
      blocked={s.trim().length < 10 ? 'Write a short closing summary (10+ characters).' : null}
      onSubmit={async () => { await closeCycle(cycle.id, s); return ['Cycle closed', cycle.id]; }}>
      <label className="field"><span className="field__label">Summary</span><textarea className="textarea" value={s} onChange={(e) => setS(e.target.value)} placeholder="e.g. Single blastocyst transferred; beta-hCG positive; follow-up with obstetrics." /></label>
    </ActionDialog>
  );
}
