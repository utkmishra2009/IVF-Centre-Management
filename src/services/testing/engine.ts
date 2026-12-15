/* ==========================================================================
   Scenario test engine.
   Each test case runs REAL workflow/service code against the live demo
   database inside a sandbox: the database is snapshotted, the test executes
   as the scenario’s role, the actual resulting state is checked against the
   expected result, and the snapshot is restored — so running a test never
   changes unrelated demo data. Results are stored outside the database.
   ========================================================================== */
import { db, ALL_TABLES } from '../../data/db';
import { getActor, setActor } from '../repository';
import { loadConfig } from '../config';
import { setFastIntegrations, setSimMode, getSimMode, SIM_SYSTEMS, type SimMode, type SimSystem } from '../integrations/simulation';
import { USERS } from '../../data/reference';
import type { RoleId } from '../../types/entities';

export type TestType = 'Positive' | 'Negative' | 'Boundary' | 'Exception' | 'Integration' | 'Role-based';
export type TestModule = 'Registration' | 'Appointments' | 'Clinical' | 'Treatment cycle' | 'Laboratory' | 'Cryostorage' | 'Consent' | 'Billing' | 'Integration' | 'Access'
  | 'Appointment Booking' | 'Doctor Scheduling' | 'Check-in & Queue' | 'Reschedule & Cancel' | 'Walk-in' | 'Consultation Billing' | 'Invoice Management' | 'Partial & Advance Payments'
  | 'Refunds' | 'Discounts & Waivers' | 'Package Assignment' | 'Package Utilisation' | 'Package Expiry' | 'Package Cancellation' | 'Integrated Workflows' | 'Billing Estimation'
  | 'EMR Integration' | 'Print Output'
  | 'Oocyte Grading' | 'Embryology Workbench' | 'Witnessing' | 'IUI' | 'Cycle Monitoring' | 'Cycle Outcome' | 'Cryo Tanks' | 'Storage Renewal';
/** Modules added by the appointment / billing / package / estimate release (grouped as one suite in the Test Lab). */
export const COMMERCE_MODULES: TestModule[] = ['Appointment Booking', 'Doctor Scheduling', 'Check-in & Queue', 'Reschedule & Cancel', 'Walk-in', 'Consultation Billing', 'Invoice Management', 'Partial & Advance Payments', 'Refunds', 'Discounts & Waivers', 'Package Assignment', 'Package Utilisation', 'Package Expiry', 'Package Cancellation', 'Integrated Workflows', 'Billing Estimation'];

/** Modules added by the Clinical & Lab release. */
export const LAB_MODULES: TestModule[] = ['Oocyte Grading', 'Embryology Workbench', 'Witnessing', 'IUI', 'Cycle Monitoring', 'Cycle Outcome', 'Cryo Tanks', 'Storage Renewal'];

export interface Outcome {
  pass: boolean;
  actual: string;
  explain: string;
}
export interface TestCase {
  id: string;
  title: string;
  module: TestModule;
  department: string;
  type: TestType;
  role: RoleId;
  preconditions: string[];
  testData: string;
  steps: string[];
  expected: string;
  /** What the user should do when the scenario is blocked (recovery action). */
  recovery?: string;
  run: () => Promise<Outcome>;
}
export interface TestRun {
  id: string;
  at: string;
  pass: boolean;
  actual: string;
  explain: string;
  ms: number;
  role: RoleId;
}

const KEY = 'sofscript-test-runs';
export function readRuns(): Record<string, TestRun[]> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
}
function saveRun(r: TestRun) {
  const all = readRuns();
  all[r.id] = [r, ...(all[r.id] ?? [])].slice(0, 10);
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent('ivf:test-run'));
}
export function clearRuns(ids?: string[]) {
  const all = readRuns();
  for (const id of ids ?? Object.keys(all)) delete all[id];
  localStorage.setItem(KEY, JSON.stringify(all));
  window.dispatchEvent(new CustomEvent('ivf:test-run'));
}
export function latest(id: string): TestRun | undefined {
  return readRuns()[id]?.[0];
}

/* ---- sandbox ---- */
type Snapshot = Record<string, unknown[]>;
async function snapshot(): Promise<Snapshot> {
  const snap: Snapshot = {};
  await db.transaction('r', ALL_TABLES.map((t) => db.table(t)), async () => {
    for (const t of ALL_TABLES) snap[t] = await db.table(t).toArray();
  });
  return snap;
}
async function restore(snap: Snapshot) {
  await db.transaction('rw', ALL_TABLES.map((t) => db.table(t)), async () => {
    for (const t of ALL_TABLES) {
      await db.table(t).clear();
      if (snap[t]?.length) await db.table(t).bulkAdd(snap[t]);
    }
  });
  await loadConfig();
}

let running = false;
export const isRunning = () => running;

export async function runTest(tc: TestCase, opts: { keepChanges?: boolean } = {}): Promise<TestRun> {
  if (running) throw new Error('Another test is running.');
  running = true;
  const prevActor = getActor();
  const prevSim = Object.fromEntries(SIM_SYSTEMS.map((s) => [s.key, getSimMode(s.key)])) as Record<SimSystem, SimMode>;
  const snap = await snapshot();
  const user = USERS.find((u) => u.roleId === tc.role && u.active) ?? USERS[0];
  const t0 = performance.now();
  let out: Outcome;
  try {
    setFastIntegrations(true);
    for (const s of SIM_SYSTEMS) setSimMode(s.key, 'normal');
    setActor({ userId: user.id, roleId: user.roleId });
    out = await tc.run();
  } catch (e) {
    out = { pass: false, actual: `Unexpected error: ${e instanceof Error ? e.message : String(e)}`, explain: 'The test harness itself failed — the scenario could not be evaluated.' };
  } finally {
    setActor(prevActor);
    for (const s of SIM_SYSTEMS) setSimMode(s.key, prevSim[s.key]);
    setFastIntegrations(false);
    if (!opts.keepChanges) await restore(snap);
    running = false;
  }
  const run: TestRun = { id: tc.id, at: new Date().toISOString(), pass: out.pass, actual: out.actual, explain: out.explain, ms: Math.round(performance.now() - t0), role: tc.role };
  saveRun(run);
  return run;
}

export async function runMany(list: TestCase[], onProgress?: (done: number, r: TestRun) => void): Promise<TestRun[]> {
  const out: TestRun[] = [];
  for (const tc of list) {
    const r = await runTest(tc);
    out.push(r);
    onProgress?.(out.length, r);
  }
  return out;
}

/* ---- assertion helpers used by the library ---- */
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Negative test: the action must be rejected with a matching reason, and state must not change. */
export async function expectBlocked(action: () => Promise<unknown>, reason: RegExp, unchanged?: () => Promise<boolean>): Promise<Outcome> {
  try {
    await action();
    return { pass: false, actual: 'The action SUCCEEDED — it should have been blocked.', explain: 'Validation did not prevent an invalid action.' };
  } catch (e) {
    const m = msg(e);
    const stateOk = unchanged ? await unchanged() : true;
    const ok = reason.test(m) && stateOk;
    return { pass: ok, actual: `Blocked: “${m}”${stateOk ? '' : ' — but data WAS changed'}`, explain: ok ? 'The system prevented the action, gave a clear reason, and left the data unchanged.' : reason.test(m) ? 'Blocked, but partial data was written.' : `Blocked for an unexpected reason (expected ${reason}).` };
  }
}

/** Positive test: the action must succeed and the resulting state must satisfy `check` (returns a failure description or null). */
export async function expectOk<T>(action: () => Promise<T>, check: (r: T) => Promise<string | null> | string | null, describe: (r: T) => string): Promise<Outcome> {
  let r: T;
  try {
    r = await action();
  } catch (e) {
    return { pass: false, actual: `Rejected: “${msg(e)}”`, explain: 'The valid workflow was blocked — check preconditions and configuration.' };
  }
  const problem = await check(r);
  return { pass: !problem, actual: describe(r), explain: problem ? `State check failed: ${problem}` : 'The workflow succeeded and the stored records match the expected state.' };
}

export const skipPre = (why: string): Outcome => ({ pass: false, actual: `Precondition not met: ${why}`, explain: 'The demo dataset does not contain a record in the required state. Reset the demo data and run again.' });
