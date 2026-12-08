import { beforeAll, describe, expect, it } from 'vitest';
import { db, IvfDatabase } from '../data/db';
import { createRecord, deleteRecord, initDatabase, nextId, resetDemoData, updateRecord } from '../services/repository';
import type { Couple } from '../types/entities';

describe('persistence layer', () => {
  beforeAll(async () => {
    await initDatabase();
  });

  it('seeds once and survives a new connection (page refresh)', async () => {
    const before = await db.couples.count();
    expect(before).toBeGreaterThanOrEqual(15);
    const second = await initDatabase();
    expect(second.seeded).toBe(false);
    const reopened = new IvfDatabase();
    await reopened.open();
    expect(await reopened.couples.count()).toBe(before);
    reopened.close();
  });

  it('generates sequential, never-repeating identifiers', async () => {
    const a = await nextId('CPL');
    const b = await nextId('CPL');
    expect(a).not.toBe(b);
    expect(await db.couples.get(a)).toBeUndefined();
  });

  it('updates records and writes an audit event', async () => {
    const c = (await db.couples.toArray())[0];
    const auditBefore = await db.audit.count();
    await updateRecord<Couple>('couples', c.id, { currentPlan: 'Updated in test' }, 'Couple', 'test update');
    expect((await db.couples.get(c.id))!.currentPlan).toBe('Updated in test');
    expect(await db.audit.count()).toBe(auditBefore + 1);
  });

  it('rejects duplicate identifiers', async () => {
    const c = (await db.couples.toArray())[0];
    await expect(createRecord('couples', c, 'Couple', 'dup')).rejects.toThrow(/Duplicate/);
  });

  it('blocks ordinary deletion of biological material', async () => {
    const e = (await db.embryos.toArray())[0];
    await expect(deleteRecord('embryos', e.id, 'Embryo', 'test')).rejects.toThrow(/cannot be deleted/);
    const item = (await db.cryoItems.toArray())[0];
    await expect(deleteRecord('cryoItems', item.id, 'CryoItem', 'test')).rejects.toThrow();
    expect(await db.embryos.get(e.id)).toBeTruthy();
  });

  it('reset restores the original dataset', async () => {
    const c = (await db.couples.toArray())[0];
    await db.couples.delete(c.id);
    await resetDemoData();
    expect((await db.couples.get(c.id))?.currentPlan).not.toBe('Updated in test');
    expect(await db.couples.get(c.id)).toBeTruthy();
  });
});
