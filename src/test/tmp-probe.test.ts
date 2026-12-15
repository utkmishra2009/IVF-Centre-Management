import { it } from 'vitest';
import { writeFileSync } from 'fs';
import { generateDataset } from '../data/seed';
it('probe', () => {
  const d = generateDataset('2026-12-14');
  const out: string[] = [];
  for (const y of d.cycles.filter((c) => c.status === 'Active' || c.status === 'On Hold')) {
    const opu = d.procedures.filter((p) => p.cycleId === y.id).map((p) => `${p.type}:${p.status}:${p.date}${p.oocytesRetrieved != null ? ':' + p.oocytesRetrieved : ''}`).join(',');
    const oo = d.oocytes.filter((o) => o.cycleId === y.id);
    const em = d.embryos.filter((e) => e.cycleId === y.id);
    const mon = d.monitoring.filter((m) => m.cycleId === y.id);
    out.push(`${y.id} ${y.coupleId} ${y.type} ${y.status} cur=${y.currentStage} done=${y.stages.filter((s) => s.status === 'Completed').map((s) => s.key).join('>')} | ${opu} | oo=${oo.length}(${oo.filter((o) => o.fertilisationResult === 'Pending').length}p) em=${em.length}[${em.map((e) => e.status[0] + e.observations.length).join(' ')}] mon=${mon.length}(${mon.filter((m) => m.reviewStatus === 'Pending Review').length}p) meds=${d.medications.filter((m) => m.cycleId === y.id).length}`);
  }
  out.push('tanks ' + JSON.stringify(d.cryoTanks.map((t) => [t.id, t.status])));
  out.push('items ' + d.cryoItems.length + ' due60 ' + d.cryoItems.filter((i) => i.status === 'Stored' && i.storageValidTill <= '2027-02-12').length);
  out.push('samples ' + d.semenSamples.map((s) => s.status + ':' + s.purpose).slice(0, 8).join(','));
  writeFileSync('/tmp/probe.txt', out.join('\n'));
});
