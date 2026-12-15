/* ==========================================================================
   Repository — the single data-access layer for the whole application.
   UI components never touch Dexie directly; they call these functions,
   which persist to IndexedDB and write an audit event for every change.
   ========================================================================== */
import { db, ALL_TABLES, type TableName } from '../data/db';
import { generateDataset, SEED_VERSION, type Dataset } from '../data/seed';
export type { Dataset };
import type { AuditEvent, RoleId } from '../types/entities';
import { nowISO, todayIST } from '../utils/format';

interface Actor {
  userId: string;
  roleId: RoleId;
}

let actor: Actor = { userId: 'USR-001', roleId: 'admin' };

/** Called by the session store whenever the signed-in demo user changes. */
export function setActor(next: Actor) {
  actor = next;
}
export function getActor(): Actor {
  return actor;
}

/* ---------- Seeding ---------- */
export async function isSeeded(): Promise<boolean> {
  const rec = await db.meta.get('seedDate');
  return !!rec;
}

export async function loadDataset(data: Dataset): Promise<void> {
  await db.transaction('rw', ALL_TABLES.map((t) => db.table(t)), async () => {
    for (const t of ALL_TABLES) await db.table(t).clear();
    for (const t of ALL_TABLES) {
      const rows = (data as unknown as Record<string, unknown[]>)[t];
      if (rows?.length) await db.table(t).bulkAdd(rows);
    }
  });
}

/** Seeds the database on first launch. Safe to call on every start-up. */
export async function initDatabase(): Promise<{ seeded: boolean; seedDate: string }> {
  if (await isSeeded()) {
    const rec = await db.meta.get('seedDate');
    const ver = (await db.meta.get('seedVersion'))?.value;
    if (ver === SEED_VERSION) return { seeded: false, seedDate: rec!.value };
    // Data model upgraded (e.g. HMIS index, documents): regenerate the fictional dataset.
  }
  const today = todayIST();
  const data = generateDataset(today, DEFAULT_SEED);
  data.meta.push({ key: 'seed', value: String(DEFAULT_SEED) });
  await loadDataset(data);
  return { seeded: true, seedDate: today };
}

/** Regenerates the dataset exactly as it was seeded (same date, same seed). */
async function regenerate(): Promise<Dataset> {
  const date = (await db.meta.get('seedDate'))?.value ?? todayIST();
  const seed = Number((await db.meta.get('seed'))?.value ?? DEFAULT_SEED);
  return generateDataset(date, seed);
}

const COUPLE_TABLES = ['patients', 'appointments', 'assessments', 'investigations', 'cycles', 'medications', 'monitoring', 'procedures', 'semenSamples', 'oocytes', 'embryos', 'cryoItems', 'consents', 'invoices', 'payments', 'allocations', 'refunds', 'packageAssignments', 'estimates', 'witnessEvents'] as const;

/**
 * Restores every record that belongs to one couple to its seeded state,
 * leaving all other couples (and user-created couples) untouched.
 */
export async function resetCouple(coupleId: string): Promise<void> {
  const data = await regenerate();
  const seedCouple = data.couples.find((c) => c.id === coupleId);
  if (!seedCouple) throw new Error(`${coupleId} is not part of the seeded dataset.`);
  const tables = [...COUPLE_TABLES.map((t) => db.table(t)), db.couples, db.cryoMovements, db.packageUtilisation];
  await db.transaction('rw', tables, async () => {
    const pkaIds = (await db.packageAssignments.where('coupleId').equals(coupleId).primaryKeys()) as string[];
    await db.packageUtilisation.where('assignmentId').anyOf(pkaIds).delete();
    const seedPka = new Set(data.packageAssignments.filter((a) => a.coupleId === coupleId).map((a) => a.id));
    const seedUtil = data.packageUtilisation.filter((u) => seedPka.has(u.assignmentId));
    if (seedUtil.length) await db.packageUtilisation.bulkPut(seedUtil);
    const itemIds = (await db.cryoItems.where('coupleId').equals(coupleId).primaryKeys()) as string[];
    await db.cryoMovements.where('itemId').anyOf(itemIds).delete();
    for (const t of COUPLE_TABLES) await db.table(t).where('coupleId').equals(coupleId).delete();
    await db.couples.delete(coupleId);
    await db.couples.put(seedCouple);
    for (const t of COUPLE_TABLES) {
      const rows = (data[t] as { coupleId: string | null }[]).filter((r) => r.coupleId === coupleId);
      if (rows.length) await db.table(t).bulkPut(rows);
    }
    const seedItems = new Set(data.cryoItems.filter((i) => i.coupleId === coupleId).map((i) => i.id));
    const movesToRestore = data.cryoMovements.filter((m) => seedItems.has(m.itemId));
    if (movesToRestore.length) await db.cryoMovements.bulkPut(movesToRestore);
  });
  await writeAudit('System', coupleId, 'Scenario reset', `All records of ${coupleId} restored to the seeded scenario`);
}

export async function restoreTable(table: 'users' | 'masters' | 'packages' | 'consentTypes' | 'branches' | 'cryoTanks'): Promise<void> {
  const data = await regenerate();
  await db.transaction('rw', db.table(table), async () => {
    await db.table(table).clear();
    await db.table(table).bulkAdd((data as unknown as Record<string, unknown[]>)[table]);
  });
  await writeAudit('System', table, 'Restored', `${table} restored to default values`);
}

/**
 * Clears every table and regenerates the fictional dataset relative to today.
 * `fresh` uses a different random seed so values vary while relationships
 * remain consistent.
 */
export const DEFAULT_SEED = 20261208;

export async function resetDemoData(fresh = false): Promise<string> {
  const today = todayIST();
  const seed = fresh ? Math.floor(Math.random() * 1e9) : DEFAULT_SEED;
  const data = generateDataset(today, seed);
  data.meta.push({ key: 'seed', value: String(seed) });
  await loadDataset(data);
  await writeAudit('System', 'DATASET', fresh ? 'Fresh dataset loaded' : 'Reset', fresh ? 'New sample dataset generated' : 'Demo data reset to original sample');
  return today;
}

/* ---------- IDs ---------- */
/**
 * Generates the next sequential ID for a prefix (e.g. CPL → CPL-26-0021).
 * Counters live in the meta table so IDs never repeat, even after deletes.
 */
export async function nextId(prefix: string, width = 4, opts: { year?: boolean } = { year: true }): Promise<string> {
  return db.transaction('rw', db.meta, async () => {
    const rec = await db.meta.get('counters');
    const counters: Record<string, number> = rec ? JSON.parse(rec.value) : {};
    counters[prefix] = (counters[prefix] ?? 0) + 1;
    await db.meta.put({ key: 'counters', value: JSON.stringify(counters) });
    const yy = todayIST().slice(2, 4);
    return opts.year === false
      ? `${prefix}-${String(counters[prefix]).padStart(width, '0')}`
      : `${prefix}-${yy}-${String(counters[prefix]).padStart(width, '0')}`;
  });
}

/* ---------- Audit ---------- */
export async function writeAudit(entity: string, entityId: string, action: string, summary: string, extra?: Pick<AuditEvent, 'prevStatus' | 'newStatus' | 'reason'>): Promise<AuditEvent> {
  const rec = await db.meta.get('counters');
  const counters: Record<string, number> = rec ? JSON.parse(rec.value) : {};
  counters.AUD = (counters.AUD ?? 0) + 1;
  await db.meta.put({ key: 'counters', value: JSON.stringify(counters) });
  const ev: AuditEvent = {
    id: `AUD-${String(counters.AUD).padStart(6, '0')}`,
    at: nowISO(),
    userId: actor.userId,
    roleId: actor.roleId,
    entity,
    entityId,
    action,
    summary,
    ...extra,
  };
  await db.audit.add(ev);
  return ev;
}

/* ---------- Generic CRUD (audited) ---------- */
type Row = { id: string };

export async function createRecord<T extends Row>(table: TableName, row: T, entity: string, summary: string): Promise<T> {
  const t = db.table<T, string>(table);
  if (await t.get(row.id)) throw new Error(`Duplicate identifier ${row.id} — record not saved.`);
  await t.add(row);
  await writeAudit(entity, row.id, 'Created', summary);
  return row;
}

export async function updateRecord<T extends Row>(table: TableName, id: string, changes: Partial<T>, entity: string, summary: string): Promise<void> {
  const t = db.table<T, string>(table);
  const existing = await t.get(id);
  if (!existing) throw new Error(`${entity} ${id} not found.`);
  await t.put({ ...existing, ...changes, id });
  await writeAudit(entity, id, 'Updated', summary);
}

/** Only for records that are safe to delete (never biological material). */
const UNDELETABLE: TableName[] = ['embryos', 'oocytes', 'cryoItems', 'cryoMovements', 'audit', 'semenSamples'];

export async function deleteRecord(table: TableName, id: string, entity: string, reason: string): Promise<void> {
  if (UNDELETABLE.includes(table)) {
    throw new Error(`${entity} records cannot be deleted. Use an authorised disposition so the audit trail is preserved.`);
  }
  await db.table(table).delete(id);
  await writeAudit(entity, id, 'Deleted', reason);
}

export async function readAll<T>(table: TableName): Promise<T[]> {
  return db.table<T, string>(table).toArray();
}

/* ---------- Preferences (localStorage — small values only) ---------- */
const PREF_KEY = 'sofscript-ivf-prefs';
export interface Prefs {
  sidebarCollapsed: boolean;
  demoMode: boolean;
  rememberedUsername: string;
  recent: { type: 'couple' | 'cycle'; id: string; label: string }[];
  branchId: string;
  pinnedCouples: string[];
  taskFilter?: string;
}
const DEFAULT_PREFS: Prefs = { sidebarCollapsed: false, demoMode: true, rememberedUsername: '', recent: [], branchId: 'ALL', pinnedCouples: [] };

export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(p: Partial<Prefs>): Prefs {
  const next = { ...loadPrefs(), ...p };
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable (private mode / sandbox) — preferences stay in memory */
  }
  return next;
}

export function pushRecent(item: Prefs['recent'][number]) {
  const p = loadPrefs();
  const recent = [item, ...p.recent.filter((r) => !(r.type === item.type && r.id === item.id))].slice(0, 8);
  savePrefs({ recent });
}
