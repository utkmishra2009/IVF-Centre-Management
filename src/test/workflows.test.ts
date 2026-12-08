import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../data/db';
import { initDatabase, resetCouple, setActor } from '../services/repository';
import { findDuplicates, recordFertilisation, recordPayment, registerCouple, reviewScan, verifyConsent, authoriseDisposition } from '../services/workflows';
import { runValidation } from '../services/validation';

const partner = (first: string, phone: string) => ({ firstName: first, lastName: 'Testcase', dob: '1990-01-01', phone, bloodGroup: 'O+' as const });

describe('transactions', () => {
  beforeAll(async () => {
    await initDatabase();
  });

  it('registers a couple with new IDs and blocks duplicates', async () => {
    setActor({ userId: 'USR-011', roleId: 'receptionist' });
    const before = await db.couples.count();
    const id = await registerCouple({ female: partner('Asha', '+91 90000 11111'), male: partner('Ravi', '+91 90000 22222'), address: '1 Demo Road', city: 'Mumbai', consultantId: 'USR-002', branchId: 'BR-MUM', infertilityYears: 2, infertilityType: 'Primary', referralSource: 'Test' });
    expect(await db.couples.count()).toBe(before + 1);
    const c = (await db.couples.get(id))!;
    expect((await db.patients.get(c.femaleId))?.coupleId).toBe(id);
    expect(id).toMatch(/^CPL-\d{2}-0026$/);
    expect((await findDuplicates(partner('X', '+91 90000 11111'))).length).toBe(1);
    await expect(registerCouple({ female: partner('Asha', '+91 90000 11111'), male: partner('Other', '+91 90000 33333'), address: '1 Demo Road', city: 'Mumbai', consultantId: 'USR-002', branchId: 'BR-MUM', infertilityYears: 2, infertilityType: 'Primary', referralSource: 'Test' })).rejects.toThrow(/matches existing patient/);
  });

  it('enforces role permissions', async () => {
    setActor({ userId: 'USR-012', roleId: 'billing' });
    const v = (await db.monitoring.where('reviewStatus').equals('Pending Review').toArray())[0];
    await expect(reviewScan(v.id, 'Continue as planned per clinician')).rejects.toThrow(/not permitted/);
  });

  it('records a scan review only with a documented decision', async () => {
    setActor({ userId: 'USR-002', roleId: 'specialist' });
    const v = (await db.monitoring.where('reviewStatus').equals('Pending Review').toArray())[0];
    await expect(reviewScan(v.id, 'ok')).rejects.toThrow(/at least 10/);
    await reviewScan(v.id, 'Reviewed — continue protocol as prescribed');
    expect((await db.monitoring.get(v.id))?.reviewStatus).toBe('Reviewed');
  });

  it('creates embryos only for 2PN oocytes and keeps lineage valid', async () => {
    setActor({ userId: 'USR-007', roleId: 'embryologist' });
    const pending = await db.oocytes.filter((o) => o.fertilisationResult === 'Pending').toArray();
    const cycleId = pending[0].cycleId;
    const mine = pending.filter((o) => o.cycleId === cycleId);
    await expect(recordFertilisation(cycleId, {})).rejects.toThrow(/every oocyte/);
    const res = Object.fromEntries(mine.map((o, i) => [o.id, i % 3 === 0 ? '0PN' : '2PN'])) as Record<string, '2PN' | '0PN'>;
    const ids = await recordFertilisation(cycleId, res);
    expect(ids.length).toBe(mine.filter((_, i) => i % 3 !== 0).length);
    for (const id of ids) expect((await db.embryos.get(id))?.cycleId).toBe(cycleId);
    const v = await runValidation();
    expect(v.filter((r) => r.status === 'error').map((r) => r.id)).toEqual([]);
  });

  it('requires a second person to authorise a disposition', async () => {
    const e = (await db.embryos.toArray()).find((x) => x.pendingDisposition)!;
    setActor({ userId: e.pendingDisposition!.requestedById, roleId: 'embryologist' });
    await expect(authoriseDisposition(e.id)).rejects.toThrow(/second person/);
    setActor({ userId: 'USR-007', roleId: 'embryologist' });
    await authoriseDisposition(e.id);
    expect((await db.embryos.get(e.id))?.status).toBe('Discarded');
  });

  it('verifying a consent unblocks its procedure', async () => {
    setActor({ userId: 'USR-002', roleId: 'specialist' });
    const c = (await db.consents.where('status').equals('Signed').toArray()).find((x) => x.procedureId)!;
    expect((await db.procedures.get(c.procedureId!))?.consentVerified).toBe(false);
    await verifyConsent(c.id);
    expect((await db.procedures.get(c.procedureId!))?.consentVerified).toBe(true);
    const pending = (await db.consents.where('status').equals('Pending').toArray())[0];
    await expect(verifyConsent(pending.id)).rejects.toThrow(/must be signed/);
  });

  it('refuses payments above the balance and records valid ones', async () => {
    setActor({ userId: 'USR-012', roleId: 'billing' });
    const inv = (await db.invoices.where('status').equals('Partially Paid').toArray())[0];
    await expect(recordPayment(inv.id, 99_99_999, 'UPI', 'REF123')).rejects.toThrow(/exceeds/);
    const id = await recordPayment(inv.id, 1000, 'UPI', 'REF123');
    expect((await db.payments.get(id))?.amount).toBe(1000);
  });

  it('scenario reset restores one couple without touching others', async () => {
    const c = (await db.couples.toArray())[6]; // couple 7 (A7) — embryos were created above
    const otherCount = await db.couples.count();
    expect((await db.embryos.where('coupleId').equals(c.id).count()) > 0).toBe(true);
    await resetCouple(c.id);
    expect(await db.embryos.where('coupleId').equals(c.id).count()).toBe(0);
    expect((await db.oocytes.where('coupleId').equals(c.id).toArray()).some((o) => o.fertilisationResult === 'Pending')).toBe(true);
    expect(await db.couples.count()).toBe(otherCount);
    const v = await runValidation();
    expect(v.filter((r) => r.status === 'error').map((r) => `${r.id}: ${r.issues[0]?.description}`)).toEqual([]);
  });

  it('validation detects an injected inconsistency (and does not fix it)', async () => {
    const e = (await db.embryos.toArray())[0];
    await db.embryos.update(e.id, { oocyteId: 'OOC-MISSING' });
    const v = await runValidation();
    const v01 = v.find((r) => r.id === 'V01')!;
    expect(v01.status).toBe('error');
    expect(v01.issues[0].record).toBe(e.id);
    expect((await db.embryos.get(e.id))?.oocyteId).toBe('OOC-MISSING');
  });
});
