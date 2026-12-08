import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../data/db';
import { initDatabase } from '../services/repository';
import { loadConfig } from '../services/config';
import { TESTS } from '../services/testing/library';
import { runTest } from '../services/testing/engine';

describe('scenario test library (executes real workflows in a sandbox)', () => {
  beforeAll(async () => {
    await initDatabase();
    await loadConfig();
  });

  it('every scenario passes and leaves the demo data untouched', async () => {
    const before = { couples: await db.couples.count(), consents: await db.consents.count(), audit: await db.audit.count() };
    const failures: string[] = [];
    for (const tc of TESTS) {
      const r = await runTest(tc);
      if (!r.pass) failures.push(`${tc.id} ${tc.title}\n    actual: ${r.actual}\n    why: ${r.explain}`);
    }
    if (failures.length) console.log(`FAILED ${failures.length}/${TESTS.length}\n` + failures.join('\n'));
    expect(failures).toEqual([]);
    expect({ couples: await db.couples.count(), consents: await db.consents.count(), audit: await db.audit.count() }).toEqual(before);
  }, 240000);

  it('scenario ids are unique and every case is fully specified', () => {
    expect(new Set(TESTS.map((t) => t.id)).size).toBe(TESTS.length);
    for (const t of TESTS) expect(t.preconditions.length && t.steps.length && t.expected && t.testData).toBeTruthy();
  });
});
