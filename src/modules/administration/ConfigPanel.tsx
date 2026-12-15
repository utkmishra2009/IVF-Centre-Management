/* Configuration masters — every setting here changes live behaviour
   (journey tracker, consent availability, validation severity, alerts,
   appointment slots). All clinical rules are DEMO rules for specialist review. */
import { useEffect, useState } from 'react';
import { Plus, RotateCcw, Save, Trash2, TriangleAlert } from 'lucide-react';
import { DEFAULT_CONFIG, resetConfig, saveConfig, useConfig, type ProductConfig, type RuleLevel } from '../../services/config';
import { CONSENT_TEMPLATES } from '../../data/consentTemplates';
import { SPECIALIST_IDS, USERS } from '../../data/reference';
import { useToast } from '../../store/toast';
import { useSession } from '../../store/session';
import { ConfirmDialog } from '../../components/ui/Overlay';

const LEVELS: RuleLevel[] = ['hard', 'warn', 'info', 'off'];
const LEVEL_LABEL: Record<RuleLevel, string> = { hard: 'Hard stop', warn: 'Warning', info: 'Information', off: 'Off' };
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch ${on ? 'is-on' : ''}`} onClick={() => onChange(!on)}><span /></button>;
}

export function ConfigPanel() {
  const live = useConfig();
  const { can } = useSession();
  const toast = useToast();
  const [cfg, setCfg] = useState<ProductConfig>(live);
  const [sec, setSec] = useState<'stages' | 'mapping' | 'templates' | 'rules' | 'alerts' | 'scheduling' | 'lab'>('mapping');
  const [reset, setReset] = useState(false);
  useEffect(() => setCfg(live), [live]);
  const dirty = JSON.stringify(cfg) !== JSON.stringify(live);
  const editable = can('admin.masters');
  const save = async () => {
    await saveConfig(cfg, `Configuration saved (${sec})`);
    toast.success('Configuration saved', 'Journey, consents, validations and alerts now use the new settings.');
  };
  const [newMap, setNewMap] = useState({ stage: 'opu', templateId: 'CT-ANAES', level: 'warn' as RuleLevel });

  return (
    <div className="stack config">
      <div className="callout callout--warning"><TriangleAlert aria-hidden /><span>Clinical rules, consent mapping and templates are <strong>illustrative demo configuration</strong>. Every rule must be validated by IVF specialists and, for consents, legal advisers before production use.</span></div>
      <div className="config__bar">
        <div className="segmented" role="tablist" aria-label="Configuration area">
          {([['mapping', 'Consent mapping'], ['templates', 'Consent templates'], ['stages', 'Journey stages'], ['rules', 'Workflow validations'], ['alerts', 'Alert rules'], ['scheduling', 'Scheduling & investigations'], ['lab', 'Lab masters']] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-pressed={sec === k} aria-selected={sec === k} onClick={() => setSec(k)}>{l}</button>)}
        </div>
        <span style={{ flex: 1 }} />
        {editable && <button type="button" className="btn btn--sm" onClick={() => setReset(true)}><RotateCcw aria-hidden /> Defaults</button>}
        {editable && <button type="button" className="btn btn--sm btn--primary" disabled={!dirty} onClick={() => void save()} data-tour="btn-save-config"><Save aria-hidden /> {dirty ? 'Save changes' : 'Saved'}</button>}
      </div>
      {!editable && <p className="subtle">View only — the Administrator role manages configuration.</p>}

      {sec === 'mapping' && (
        <section className="card">
          <div className="card__head"><div><h2>Consent-to-stage mapping</h2><p className="subtle" style={{ fontSize: 12 }}>When a couple reaches a stage, these templates appear under Pending Consents. Hard stop = procedure blocked until verified.</p></div></div>
          <table className="table mini-table">
            <thead><tr><th>Stage</th><th>Template</th><th>Applies to</th><th>If missing</th><th /></tr></thead>
            <tbody>{cfg.consentMapping.map((m, i) => (
              <tr key={`${m.stage}-${m.templateId}-${i}`}>
                <td data-label="Stage">{cfg.stages.find((s) => s.key === m.stage)?.label ?? m.stage}</td>
                <td data-label="Template">{CONSENT_TEMPLATES.find((t) => t.id === m.templateId)?.title}</td>
                <td data-label="Applies to">{m.when?.cycleTypes?.join(', ') ?? 'All'}{m.when?.anaesthesia ? ' · with anaesthesia' : ''}</td>
                <td data-label="If missing"><select className="select select--sm" disabled={!editable} value={m.level} onChange={(e) => setCfg({ ...cfg, consentMapping: cfg.consentMapping.map((x, j) => (j === i ? { ...x, level: e.target.value as RuleLevel } : x)) })}>{LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}</select></td>
                <td>{editable && <button type="button" className="btn btn--ghost btn--icon btn--sm" aria-label="Remove mapping" onClick={() => setCfg({ ...cfg, consentMapping: cfg.consentMapping.filter((_, j) => j !== i) })}><Trash2 /></button>}</td>
              </tr>
            ))}</tbody>
          </table>
          {editable && (
            <div className="config__add">
              <select className="select select--sm" value={newMap.stage} onChange={(e) => setNewMap({ ...newMap, stage: e.target.value })} aria-label="Stage">{cfg.stages.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
              <select className="select select--sm" value={newMap.templateId} onChange={(e) => setNewMap({ ...newMap, templateId: e.target.value })} aria-label="Template">{CONSENT_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select>
              <select className="select select--sm" value={newMap.level} onChange={(e) => setNewMap({ ...newMap, level: e.target.value as RuleLevel })} aria-label="Level">{LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}</select>
              <button type="button" className="btn btn--sm" onClick={() => setCfg({ ...cfg, consentMapping: [...cfg.consentMapping, { ...newMap }] })}><Plus aria-hidden /> Add mapping</button>
            </div>
          )}
        </section>
      )}

      {sec === 'templates' && (
        <section className="card">
          <div className="card__head"><div><h2>Consent template master</h2><p className="subtle" style={{ fontSize: 12 }}>Disable templates your centre does not use. Regulated templates need legal review before enabling.</p></div></div>
          <ul className="cfg-list">{CONSENT_TEMPLATES.map((t) => {
            const on = cfg.templateEnabled?.[t.id] ?? t.enabled;
            return (
              <li key={t.id}>
                <div><strong>{t.title}</strong><span>{t.docNo} · v{t.version} · {t.category} · {t.appliesTo}{t.regulated ? ' · regulated – legal review required' : ''}</span></div>
                <Switch on={on} label={`${t.title} enabled`} onChange={(v) => editable && setCfg({ ...cfg, templateEnabled: { ...(cfg.templateEnabled ?? {}), [t.id]: v } })} />
              </li>
            );
          })}</ul>
        </section>
      )}

      {sec === 'stages' && (
        <section className="card">
          <div className="card__head"><div><h2>IVF journey stages</h2><p className="subtle" style={{ fontSize: 12 }}>Shown on every couple’s journey tracker. Disabled stages disappear; stages only show for the cycle types they apply to.</p></div></div>
          <ul className="cfg-list">{cfg.stages.map((s, i) => (
            <li key={s.key}>
              <span className="mono cfg-n">{i + 1}</span>
              <div style={{ flex: 1 }}>
                <input className="input input--sm" value={s.label} disabled={!editable} aria-label={`Label for ${s.key}`} onChange={(e) => setCfg({ ...cfg, stages: cfg.stages.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
                <span>{s.department} · {s.cycleTypes.length ? s.cycleTypes.join(', ') : 'Couple-level'}</span>
              </div>
              <Switch on={s.enabled} label={`${s.label} enabled`} onChange={(v) => editable && setCfg({ ...cfg, stages: cfg.stages.map((x, j) => (j === i ? { ...x, enabled: v } : x)) })} />
            </li>
          ))}</ul>
        </section>
      )}

      {sec === 'rules' && (
        <section className="card">
          <div className="card__head"><div><h2>Workflow validation rules</h2><p className="subtle" style={{ fontSize: 12 }}>Choose how each rule behaves. The Test Lab scenario TC-CYC-003 proves a change here changes the workflow.</p></div></div>
          <ul className="cfg-list">{cfg.rules.map((r, i) => (
            <li key={r.id}>
              <div style={{ flex: 1 }}><strong>{r.label}</strong><span><span className="mono">{r.id}</span> · {r.module} · {r.description}</span></div>
              {r.param !== undefined && <label className="cfg-param">{r.paramLabel}<input type="number" className="input input--sm" value={r.param} disabled={!editable} onChange={(e) => setCfg({ ...cfg, rules: cfg.rules.map((x, j) => (j === i ? { ...x, param: Number(e.target.value) } : x)) })} /></label>}
              <select className="select select--sm" style={{ width: 140 }} value={r.level} disabled={!editable} onChange={(e) => setCfg({ ...cfg, rules: cfg.rules.map((x, j) => (j === i ? { ...x, level: e.target.value as RuleLevel } : x)) })} aria-label={`${r.label} level`}>{LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}</select>
            </li>
          ))}</ul>
        </section>
      )}

      {sec === 'alerts' && (
        <section className="card">
          <div className="card__head"><div><h2>Alert rules</h2><p className="subtle" style={{ fontSize: 12 }}>Alerts are generated from records; switch off what your centre does not need.</p></div></div>
          <ul className="cfg-list">{cfg.alerts.map((a, i) => (
            <li key={a.id}>
              <div style={{ flex: 1 }}><strong>{a.label}</strong><span className="mono">{a.id}</span></div>
              <select className="select select--sm" style={{ width: 160 }} value={a.category} disabled={!editable} onChange={(e) => setCfg({ ...cfg, alerts: cfg.alerts.map((x, j) => (j === i ? { ...x, category: e.target.value as typeof a.category } : x)) })} aria-label="Category">{['Critical', 'Action required', 'Reminder', 'Informational'].map((c) => <option key={c}>{c}</option>)}</select>
              <Switch on={a.enabled} label={`${a.label} enabled`} onChange={(v) => editable && setCfg({ ...cfg, alerts: cfg.alerts.map((x, j) => (j === i ? { ...x, enabled: v } : x)) })} />
            </li>
          ))}</ul>
        </section>
      )}

      {sec === 'scheduling' && (
        <div className="grid grid--2">
          <section className="card">
            <div className="card__head"><h2>Clinic hours & doctor availability</h2></div>
            <div className="card__body stack">
              <div className="form-grid">
                <label className="field"><span className="field__label">Opens</span><input type="time" className="input" value={cfg.clinicHours.open} disabled={!editable} onChange={(e) => setCfg({ ...cfg, clinicHours: { ...cfg.clinicHours, open: e.target.value } })} /></label>
                <label className="field"><span className="field__label">Closes</span><input type="time" className="input" value={cfg.clinicHours.close} disabled={!editable} onChange={(e) => setCfg({ ...cfg, clinicHours: { ...cfg.clinicHours, close: e.target.value } })} /></label>
                <label className="field"><span className="field__label">Slot (minutes)</span><select className="select" value={cfg.clinicHours.slotMin} disabled={!editable} onChange={(e) => setCfg({ ...cfg, clinicHours: { ...cfg.clinicHours, slotMin: Number(e.target.value) } })}>{[10, 15, 20, 30].map((m) => <option key={m}>{m}</option>)}</select></label>
              </div>
              {SPECIALIST_IDS.map((id) => (
                <div key={id} className="cfg-days"><span>{USERS.find((u) => u.id === id)?.name}</span>
                  <div className="cfg-days__row">{DAYS.map((d, i) => { const off = (cfg.doctorOffDays[id] ?? []).includes(i); return <button key={d} type="button" className={`chip ${off ? '' : 'is-on'}`} disabled={!editable} aria-pressed={!off} title={off ? 'Not consulting' : 'Consulting'} onClick={() => setCfg({ ...cfg, doctorOffDays: { ...cfg.doctorOffDays, [id]: off ? (cfg.doctorOffDays[id] ?? []).filter((x) => x !== i) : [...(cfg.doctorOffDays[id] ?? []), i] } })}>{d}</button>; })}</div>
                </div>
              ))}
            </div>
          </section>
          <section className="card">
            <div className="card__head"><h2>Investigations required before a cycle</h2></div>
            <ul className="cfg-list">{cfg.requiredInvestigations.map((r, i) => (
              <li key={`${r.test}-${r.partner}`}><div style={{ flex: 1 }}><strong>{r.test}</strong><span>{r.partner === 'F' ? 'Female' : 'Male'} partner</span></div><label className="cfg-param">Valid (days)<input type="number" className="input input--sm" value={r.validityDays} disabled={!editable} onChange={(e) => setCfg({ ...cfg, requiredInvestigations: cfg.requiredInvestigations.map((x, j) => (j === i ? { ...x, validityDays: Number(e.target.value) } : x)) })} /></label></li>
            ))}</ul>
          </section>
        </div>
      )}
      {sec === 'lab' && (
        <div className="stack" data-tour="lab-masters">
          <div className="grid grid--2">
            <section className="card">
              <div className="card__head"><div><h2>Egg (oocyte) grading master</h2><p className="subtle" style={{ fontSize: 12 }}>Options offered on the OPU grading screen. The first-listed “normal” value is pre-selected, so staff change only what differs. One option per line.</p></div></div>
              <ul className="cfg-list">{cfg.lab.oocyteFields.map((f, i) => (
                <li key={f.key} style={{ alignItems: 'flex-start' }}>
                  <div style={{ flex: 1 }}><strong>{f.label}</strong><span>{f.help}</span></div>
                  <label className="cfg-param">Options<textarea className="textarea" rows={3} style={{ minHeight: 0, width: 170, fontSize: 12 }} disabled={!editable} value={f.options.join('\n')} onChange={(e) => { const options = e.target.value.split('\n').map((x) => x.trim()).filter(Boolean); setCfg({ ...cfg, lab: { ...cfg.lab, oocyteFields: cfg.lab.oocyteFields.map((x, j) => (j === i ? { ...x, options, normal: options.includes(x.normal) ? x.normal : options[0] ?? '' } : x)) } }); }} /></label>
                  <label className="cfg-param">Normal<select className="select select--sm" disabled={!editable} value={f.normal} onChange={(e) => setCfg({ ...cfg, lab: { ...cfg.lab, oocyteFields: cfg.lab.oocyteFields.map((x, j) => (j === i ? { ...x, normal: e.target.value } : x)) } })}>{f.options.map((o) => <option key={o}>{o}</option>)}</select></label>
                </li>
              ))}</ul>
            </section>
            <section className="card">
              <div className="card__head"><div><h2>Embryo grading systems</h2><p className="subtle" style={{ fontSize: 12 }}>Systems offered on the workbench for each culture day. Switch off those your laboratory does not use.</p></div></div>
              <ul className="cfg-list">{cfg.lab.embryoSystems.map((g, i) => (
                <li key={g.id}>
                  <div style={{ flex: 1 }}><strong>{g.name}</strong><span>Days {g.days.join(', ')} · {g.parts.map((p) => `${p.label}: ${p.options.map((o) => o.value).join('/')}`).join(' · ')} · written as “{g.format}”</span></div>
                  <Switch on={g.active} label={`${g.name} active`} onChange={(v) => editable && setCfg({ ...cfg, lab: { ...cfg.lab, embryoSystems: cfg.lab.embryoSystems.map((x, j) => (j === i ? { ...x, active: v } : x)) } })} />
                </li>
              ))}</ul>
            </section>
          </div>
          <section className="card">
            <div className="card__head"><h2>Laboratory &amp; storage rules</h2></div>
            <ul className="cfg-list">
              <li><div style={{ flex: 1 }}><strong>Witness required for critical lab steps</strong><span>OPU dish labelling, sperm–egg match, transfer, freezing, thaw, IUI sample check (R-WITNESS).</span></div><Switch on={cfg.lab.witnessRequired} label="Witness required" onChange={(v) => editable && setCfg({ ...cfg, lab: { ...cfg.lab, witnessRequired: v } })} /></li>
              <li><div style={{ flex: 1 }}><strong>LN2 refill threshold (default)</strong><span>Below this level a Low LN2 alarm is raised automatically.</span></div><label className="cfg-param">%<input type="number" className="input input--sm" min={5} max={90} value={cfg.lab.ln2DefaultThresholdPct} disabled={!editable} onChange={(e) => setCfg({ ...cfg, lab: { ...cfg.lab, ln2DefaultThresholdPct: Number(e.target.value) } })} /></label></li>
              <li><div style={{ flex: 1 }}><strong>Storage renewal reminder</strong><span>Items expiring within this window appear under Renewals and in My tasks.</span></div><label className="cfg-param">Days<input type="number" className="input input--sm" min={7} max={365} value={cfg.lab.renewalReminderDays} disabled={!editable} onChange={(e) => setCfg({ ...cfg, lab: { ...cfg.lab, renewalReminderDays: Number(e.target.value) } })} /></label></li>
              <li><div style={{ flex: 1 }}><strong>Trigger → egg pick-up</strong><span>Used to book the OPU automatically when the trigger is recorded.</span></div><label className="cfg-param">Hours<input type="number" className="input input--sm" min={24} max={48} value={cfg.lab.triggerToOpuHours} disabled={!editable} onChange={(e) => setCfg({ ...cfg, lab: { ...cfg.lab, triggerToOpuHours: Number(e.target.value) } })} /></label></li>
              <li><div style={{ flex: 1 }}><strong>Trigger → IUI</strong><span>Used to book the IUI automatically.</span></div><label className="cfg-param">Hours<input type="number" className="input input--sm" min={12} max={48} value={cfg.lab.triggerToIuiHours} disabled={!editable} onChange={(e) => setCfg({ ...cfg, lab: { ...cfg.lab, triggerToIuiHours: Number(e.target.value) } })} /></label></li>
              <li><div style={{ flex: 1 }}><strong>Pregnancy test after transfer / IUI</strong><span>Shown as the due date on the cycle’s outcome tab.</span></div><label className="cfg-param">Days<input type="number" className="input input--sm" min={9} max={21} value={cfg.lab.betaHcgAfterDays} disabled={!editable} onChange={(e) => setCfg({ ...cfg, lab: { ...cfg.lab, betaHcgAfterDays: Number(e.target.value) } })} /></label></li>
            </ul>
          </section>
        </div>
      )}

      {reset && <ConfirmDialog title="Restore default configuration?" message="Every master on this page returns to the shipped demo defaults. Records are not changed." confirmLabel="Restore defaults" onClose={() => setReset(false)} onConfirm={async () => { await resetConfig(); setCfg(DEFAULT_CONFIG); setReset(false); toast.success('Defaults restored'); }} />}
    </div>
  );
}
