import { describe, expect, it } from 'vitest';
import { generateDataset } from '../data/seed';

const today = '2026-12-08';
const data = generateDataset(today);

describe('demo dataset', () => {
  it('meets the minimum volumes in the specification', () => {
    expect(data.couples.length).toBeGreaterThanOrEqual(25);
    expect(data.patients.length).toBeGreaterThanOrEqual(50);
    expect(data.cycles.length).toBeGreaterThanOrEqual(25);
    const n = (k: keyof typeof data) => (data[k] as unknown[]).length;
    expect(n('appointments')).toBeGreaterThanOrEqual(60);
    expect(n('assessments')).toBeGreaterThanOrEqual(40);
    expect(n('investigations')).toBeGreaterThanOrEqual(150);
    expect(n('monitoring')).toBeGreaterThanOrEqual(60);
    expect(n('medications')).toBeGreaterThanOrEqual(50);
    expect(data.medications.reduce((a, m) => a + m.administrations.length, 0)).toBeGreaterThanOrEqual(75);
    expect(n('procedures')).toBeGreaterThanOrEqual(30);
    expect(n('semenSamples')).toBeGreaterThanOrEqual(20);
    expect(n('oocytes')).toBeGreaterThanOrEqual(60);
    expect(data.embryos.reduce((a, e) => a + e.observations.length, 0)).toBeGreaterThanOrEqual(150);
    expect(n('consents')).toBeGreaterThanOrEqual(50);
    expect(n('invoices')).toBeGreaterThanOrEqual(40);
    const roleCount = (r: string) => data.users.filter((u) => u.roleId === r).length;
    expect(roleCount('specialist')).toBeGreaterThanOrEqual(5);
    expect(roleCount('nurse')).toBeGreaterThanOrEqual(5);
    expect(roleCount('embryologist')).toBeGreaterThanOrEqual(3);
    expect(roleCount('andrologist')).toBeGreaterThanOrEqual(2);
    expect(data.cycles.filter((c) => c.status === 'Active').length).toBeGreaterThanOrEqual(10);
    expect(data.cycles.filter((c) => c.status === 'Completed').length).toBeGreaterThanOrEqual(5);
    expect(data.cycles.filter((c) => c.status === 'Cancelled').length).toBeGreaterThanOrEqual(3);
    expect(data.procedures.filter((p) => p.status === 'Scheduled' && p.date >= today).length).toBeGreaterThanOrEqual(5);
    expect(data.embryos.length).toBeGreaterThanOrEqual(50);
    expect(data.cryoItems.length).toBeGreaterThanOrEqual(25);
  });

  it('keeps every identifier unique', () => {
    const tables = ['patients', 'couples', 'cycles', 'appointments', 'oocytes', 'embryos', 'cryoItems', 'consents', 'invoices', 'payments', 'procedures', 'semenSamples', 'medications', 'monitoring'] as const;
    for (const t of tables) {
      const ids = (data[t] as { id: string }[]).map((r) => r.id);
      expect(new Set(ids).size, t).toBe(ids.length);
    }
  });

  it('links every record to a real couple / cycle', () => {
    const coupleIds = new Set(data.couples.map((c) => c.id));
    const cycleIds = new Set(data.cycles.map((c) => c.id));
    const patientIds = new Set(data.patients.map((p) => p.id));
    for (const c of data.couples) {
      expect(patientIds.has(c.femaleId)).toBe(true);
      expect(patientIds.has(c.maleId)).toBe(true);
    }
    for (const t of ['cycles', 'appointments', 'procedures', 'embryos', 'oocytes', 'cryoItems', 'invoices', 'consents'] as const)
      for (const r of data[t] as { coupleId: string }[]) expect(coupleIds.has(r.coupleId), `${t}`).toBe(true);
    for (const t of ['procedures', 'embryos', 'oocytes', 'medications', 'monitoring'] as const)
      for (const r of data[t] as { cycleId: string }[]) expect(cycleIds.has(r.cycleId), `${t}`).toBe(true);
  });

  it('keeps embryo → oocyte → cycle → couple chain consistent', () => {
    const oocytes = new Map(data.oocytes.map((o) => [o.id, o]));
    for (const e of data.embryos) {
      const o = oocytes.get(e.oocyteId)!;
      expect(o, e.id).toBeTruthy();
      expect(o.cycleId).toBe(e.cycleId);
      expect(o.fertilisationResult).toBe('2PN');
    }
  });

  it('cryostorage embryos belong to real embryos of the same couple, positions unique', () => {
    const embryos = new Map(data.embryos.map((e) => [e.id, e]));
    const pos = new Set<string>();
    for (const item of data.cryoItems) {
      if (item.materialType === 'Embryo') for (const id of item.materialIds) expect(embryos.get(id)?.coupleId).toBe(item.coupleId);
      if (item.status !== 'Stored') continue;
      const key = `${item.location.tankId}/${item.location.canister}/${item.location.goblet}/${item.location.position}`;
      expect(pos.has(key), key).toBe(false);
      pos.add(key);
    }
  });

  it('never marks a cycle successful without a recorded result', () => {
    for (const c of data.cycles) {
      if (c.outcome?.clinicalPregnancy === 'Confirmed') expect(c.outcome.betaHcgResult).toBe('Positive');
      if (c.outcome?.ongoingPregnancy === 'Confirmed') expect(c.outcome.clinicalPregnancy).toBe('Confirmed');
      if (c.outcome?.liveBirth === 'Recorded') expect(c.outcome.ongoingPregnancy).toBe('Confirmed');
    }
  });
});
