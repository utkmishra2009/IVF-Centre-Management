/* Follicle growth chart and drug-dose timeline — plain SVG / grid, readable at a glance. */
import { useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { recordAdministration } from '../../services/workflows';
import { addDays, diffDays, fmtDate, todayIST } from '../../utils/format';
import type { MedicationOrder, MonitoringVisit } from '../../types/entities';

const LEFT = '#793f55';
const RIGHT = '#24827f';

/** Each follicle as a dot per scan (left / right ovary); the line follows the leading follicle. */
export function FollicleChart({ visits }: { visits: MonitoringVisit[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const v = useMemo(() => visits.slice().sort((a, b) => a.cycleDay - b.cycleDay), [visits]);
  if (!v.length) return <p className="subtle chart-empty">No scans yet — the chart fills in as scans are recorded.</p>;
  const W = 560, H = 220, L = 34, R = 12, T = 12, B = 28;
  const days = v.map((x) => x.cycleDay);
  const d0 = Math.min(...days) - 1, d1 = Math.max(...days) + 1;
  const maxMm = Math.max(24, ...v.flatMap((x) => [...x.leftFollicles, ...x.rightFollicles])) + 2;
  const X = (d: number) => L + ((d - d0) / Math.max(1, d1 - d0)) * (W - L - R);
  const Y = (mm: number) => T + (1 - mm / maxMm) * (H - T - B);
  const lead = v.map((x) => ({ d: x.cycleDay, mm: Math.max(0, ...x.leftFollicles, ...x.rightFollicles) }));
  const ticks = [0, 5, 10, 15, 20, 25, 30].filter((t) => t <= maxMm);
  const hv = hover != null ? v[hover] : null;
  return (
    <figure className="fchart" data-tour="follicle-chart">
      <figcaption className="fchart__legend">
        <span><i style={{ background: LEFT }} /> Left ovary</span>
        <span><i style={{ background: RIGHT }} /> Right ovary</span>
        <span><i className="is-line" /> Leading follicle</span>
        <span className="fchart__unit">Sizes in mm</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Follicle sizes over ${v.length} scans; leading follicle ${lead[lead.length - 1].mm} mm on cycle day ${lead[lead.length - 1].d}`}>
        {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} className="fchart__grid" /><text x={L - 6} y={Y(t) + 3} className="fchart__tick" textAnchor="end">{t}</text></g>)}
        {v.map((x) => <text key={x.id} x={X(x.cycleDay)} y={H - 10} className="fchart__tick" textAnchor="middle">D{x.cycleDay}</text>)}
        <polyline points={lead.map((p) => `${X(p.d)},${Y(p.mm)}`).join(' ')} className="fchart__lead" />
        {v.map((x, i) => (
          <g key={x.id} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0}>
            <rect x={X(x.cycleDay) - 14} y={T} width={28} height={H - T - B} className="fchart__hit" />
            {x.leftFollicles.map((mm, k) => <circle key={`l${k}`} cx={X(x.cycleDay) - 4} cy={Y(mm)} r={4} fill={LEFT} stroke="var(--c-surface)" strokeWidth={2} />)}
            {x.rightFollicles.map((mm, k) => <circle key={`r${k}`} cx={X(x.cycleDay) + 4} cy={Y(mm)} r={4} fill={RIGHT} stroke="var(--c-surface)" strokeWidth={2} />)}
          </g>
        ))}
      </svg>
      <div className="fchart__tip" aria-live="polite">
        {hv ? <>Day {hv.cycleDay} · {fmtDate(hv.date)} — left {hv.leftFollicles.join(', ') || 'none'} mm · right {hv.rightFollicles.join(', ') || 'none'} mm · endometrium {hv.endometriumMm} mm{hv.estradiol ? ` · E2 ${hv.estradiol} pg/mL` : ''}</> : 'Point at a scan to see its measurements.'}
      </div>
    </figure>
  );
}

/** Small endometrium trend line (its own chart — never a second axis). */
export function EndometriumSpark({ visits }: { visits: MonitoringVisit[] }) {
  const v = visits.slice().sort((a, b) => a.cycleDay - b.cycleDay);
  if (v.length < 1) return null;
  const W = 220, H = 56, P = 6;
  const max = Math.max(14, ...v.map((x) => x.endometriumMm));
  const X = (i: number) => P + (v.length === 1 ? (W - 2 * P) / 2 : (i / (v.length - 1)) * (W - 2 * P));
  const Y = (mm: number) => H - P - (mm / max) * (H - 2 * P);
  return (
    <div className="spark">
      <span className="spark__label">Endometrium</span>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Endometrium ${v.map((x) => `${x.endometriumMm} mm`).join(', ')}`}>
        <polyline points={v.map((x, i) => `${X(i)},${Y(x.endometriumMm)}`).join(' ')} className="spark__line" />
        {v.map((x, i) => <circle key={x.id} cx={X(i)} cy={Y(x.endometriumMm)} r={3} className="spark__dot" />)}
      </svg>
      <strong>{v[v.length - 1].endometriumMm} mm</strong>
    </div>
  );
}

/** Drug-dose timeline: one row per prescription, one cell per day; today’s pending doses can be recorded in place. */
export function MedTimeline({ meds }: { meds: MedicationOrder[] }) {
  const { can } = useSession();
  const toast = useToast();
  const today = todayIST();
  if (!meds.length) return <p className="subtle chart-empty">No medication prescribed yet.</p>;
  const start = meds.reduce((a, m) => (m.startDate < a ? m.startDate : a), meds[0].startDate);
  const endAll = meds.reduce((a, m) => (m.endDate > a ? m.endDate : a), meds[0].endDate);
  const from = diffDays(today, start) > 13 ? addDays(today, -10) : start;
  const to = endAll < today ? today : diffDays(endAll, from) > 20 ? addDays(from, 20) : endAll;
  const days = Array.from({ length: diffDays(to, from) + 1 }, (_, i) => addDays(from, i));
  const give = async (m: MedicationOrder, adminId: string, status: 'Given' | 'Missed') => {
    try { await recordAdministration(m.id, adminId, status); toast.success(status === 'Given' ? 'Dose recorded as given' : 'Dose recorded as missed', `${m.drug} ${m.dose}`); } catch (e) { toast.error('Not recorded', e instanceof Error ? e.message : String(e)); }
  };
  return (
    <div className="medtl" data-tour="med-timeline">
      <div className="medtl__grid" style={{ gridTemplateColumns: `minmax(150px, 1.4fr) repeat(${days.length}, minmax(30px, 1fr))` }}>
        <div className="medtl__corner">Medicine · dose</div>
        {days.map((d) => <div key={d} className={`medtl__day ${d === today ? 'is-today' : ''}`}><span>{new Date(`${d}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'narrow' })}</span><b>{Number(d.slice(8))}</b></div>)}
        {meds.map((m) => (
          <div key={m.id} className="medtl__row" style={{ display: 'contents' }}>
            <div className="medtl__name"><strong>{m.drug}</strong><span>{m.dose} · {m.route} · {m.frequency}</span>{m.emrRef && <span title="Prescribed in the EMR">{m.emrRef}</span>}</div>
            {days.map((d) => {
              const doses = m.administrations.filter((a) => a.date === d);
              return (
                <div key={d} className={`medtl__cell ${d === today ? 'is-today' : ''} ${d >= m.startDate && d <= m.endDate ? 'is-on' : ''}`}>
                  {doses.map((a) => {
                    const actionable = a.status === 'Pending' && d <= today && can('medication.administer');
                    const cls = a.status === 'Given' || a.status === 'Self-administered' ? 'is-given' : a.status === 'Missed' ? 'is-missed' : d < today ? 'is-overdue' : 'is-pending';
                    const label = `${m.drug} ${a.time} — ${a.status}${a.note ? ` (${a.note})` : ''}`;
                    return actionable ? (
                      <span key={a.id} className="medtl__act">
                        <button type="button" className={`mdose ${cls}`} title={`${label} — record as given`} aria-label={`Record ${m.drug} ${a.time} as given`} onClick={() => give(m, a.id, 'Given')} data-tour="btn-administer"><Check aria-hidden /></button>
                        {d < today && <button type="button" className="mdose is-miss-btn" title="Record as missed" aria-label={`Record ${m.drug} ${a.time} as missed`} onClick={() => give(m, a.id, 'Missed')}><X aria-hidden /></button>}
                      </span>
                    ) : <span key={a.id} className={`mdose ${cls}`} title={label} aria-label={label}>{cls === 'is-given' ? <Check aria-hidden /> : cls === 'is-missed' ? <X aria-hidden /> : null}</span>;
                  })}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="medtl__key"><span className="mdose is-given"><Check aria-hidden /></span> given <span className="mdose is-pending" /> due <span className="mdose is-overdue" /> overdue — tap to record <span className="mdose is-missed"><X aria-hidden /></span> missed. Doses are entered by the prescribing clinician; nothing is calculated.</p>
    </div>
  );
}
