import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../data/db';
import { initDatabase } from '../services/repository';
import { computeMetrics, loadDashboard } from '../modules/dashboard/metrics';
import { addDays, todayIST } from '../utils/format';

const ALL = { days: 0, doctorId: '', branchId: 'ALL', type: '' as const };

describe('dashboard metrics come from live records', () => {
  beforeAll(async () => {
    await initDatabase();
  });

  it('counts match the underlying tables', async () => {
    const m = computeMetrics(await loadDashboard(ALL));
    expect(m.patient.totalCouples).toBe(await db.couples.count());
    expect(m.treatment.active).toBe(await db.cycles.where('status').equals('Active').count());
    expect(m.lab.frozen).toBe(await db.embryos.where('status').equals('Frozen').count());
  });

  it('updates after a transaction', async () => {
    const before = computeMetrics(await loadDashboard(ALL)).treatment.opuScheduled;
    const proc = (await db.procedures.where('type').equals('OPU').toArray())[0];
    await db.procedures.put({ ...proc, id: 'PRC-TEST-1', status: 'Scheduled', date: addDays(todayIST(), 3) });
    const after = computeMetrics(await loadDashboard(ALL)).treatment.opuScheduled;
    expect(after).toBe(before + 1);
    await db.procedures.delete('PRC-TEST-1');
  });

  it('respects doctor and type filters', async () => {
    const all = computeMetrics(await loadDashboard(ALL)).treatment.active;
    const icsi = computeMetrics(await loadDashboard({ ...ALL, type: 'ICSI' })).treatment.active;
    expect(icsi).toBeLessThan(all);
    expect(icsi).toBe((await db.cycles.toArray()).filter((c) => c.type === 'ICSI' && c.status === 'Active').length);
  });

  it('outcome denominators only include recorded results', async () => {
    const m = computeMetrics(await loadDashboard(ALL));
    expect(m.outcome.betaPositive).toBeLessThanOrEqual(m.outcome.withBeta);
    const recorded = (await db.cycles.toArray()).filter((c) => c.outcome?.betaHcgResult === 'Positive' || c.outcome?.betaHcgResult === 'Negative').length;
    expect(m.outcome.withBeta).toBe(recorded);
  });
});
