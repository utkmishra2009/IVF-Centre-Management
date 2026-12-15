/* ==========================================================================
   Integration simulation switchboard. Every external system in this
   prototype is SIMULATED — nothing leaves the browser. Each adapter reads its
   behaviour from here so Demo Centre and the scenario tests can demonstrate
   success, timeout and failure responses honestly.
   ========================================================================== */
export type SimSystem = 'hmis' | 'emr' | 'lis' | 'ris' | 'payment' | 'messaging' | 'artRegistry';
export type SimMode = 'normal' | 'timeout' | 'failure';

export const SIM_SYSTEMS: { key: SimSystem; name: string; purpose: string }[] = [
  { key: 'hmis', name: 'Hospital HMIS', purpose: 'Patient search, demographics, UHID validation and registration' },
  { key: 'emr', name: 'Sofscript EMR', purpose: 'Consultations, clinical assessments, prescriptions, investigation orders and clinical documents' },
  { key: 'lis', name: 'Laboratory (LIS)', purpose: 'Investigation results (AMH, hormones, viral markers)' },
  { key: 'ris', name: 'Radiology (RIS)', purpose: 'Imaging reports (HSG, pelvic ultrasound)' },
  { key: 'payment', name: 'Payment gateway', purpose: 'Card / UPI collection' },
  { key: 'messaging', name: 'SMS / WhatsApp', purpose: 'Appointment and reminder notifications' },
  { key: 'artRegistry', name: 'ART registry', purpose: 'Regulatory cycle reporting (illustrative workflow only)' },
];

const KEY = 'sofscript-integration-sim';
let mem: Partial<Record<SimSystem, SimMode>> = {};
const read = (): Partial<Record<SimSystem, SimMode>> => {
  try {
    return { ...JSON.parse(localStorage.getItem(KEY) ?? '{}'), ...mem };
  } catch {
    return mem;
  }
};

export function getSimMode(s: SimSystem): SimMode {
  return read()[s] ?? 'normal';
}
export function setSimMode(s: SimSystem, m: SimMode) {
  mem = { ...mem, [s]: m };
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), [s]: m }));
  } catch {
    /* storage unavailable */
  }
  window.dispatchEvent(new CustomEvent('ivf:sim-changed'));
}
/** Temporarily force a mode (used by the scenario runner); returns a restore fn. */
export function withSimMode(s: SimSystem, m: SimMode): () => void {
  const prev = getSimMode(s);
  setSimMode(s, m);
  return () => setSimMode(s, prev);
}

export class IntegrationError extends Error {
  constructor(
    public system: SimSystem,
    public code: 'TIMEOUT' | 'FAILURE' | 'NOT_FOUND' | 'VALIDATION' | 'CONFLICT' | 'DECLINED',
    message: string,
    public recovery: string,
  ) {
    super(message);
    this.name = 'IntegrationError';
  }
}

/** Instant in tests / scenario runs, a short realistic delay in the UI. */
let fast = false;
export function setFastIntegrations(v: boolean) {
  fast = v;
}
export const latency = (ms = 450) =>
  fast || /jsdom/i.test(typeof navigator !== 'undefined' ? navigator.userAgent : '') ? Promise.resolve() : new Promise((r) => setTimeout(r, ms + Math.random() * 250));

/** Applies the configured mode for a system before a call proceeds. */
export async function gate(s: SimSystem, what: string) {
  await latency();
  const mode = getSimMode(s);
  const name = SIM_SYSTEMS.find((x) => x.key === s)!.name;
  if (mode === 'timeout') {
    logIntegration(s, what, 'Timeout');
    throw new IntegrationError(s, 'TIMEOUT', `${name} did not respond within 10 seconds (simulated timeout).`, 'Retry in a moment. If it persists, continue with the documented downtime procedure and reconcile later.');
  }
  if (mode === 'failure') {
    logIntegration(s, what, 'Failed');
    throw new IntegrationError(s, 'FAILURE', `${name} returned an error (simulated HTTP 503 – service unavailable).`, 'Nothing was saved. Retry, or inform IT; do not re-enter data elsewhere to avoid duplicates.');
  }
}

/* ---- integration log (kept outside the demo database so resets don’t hide failures) ---- */
export interface IntegrationLog {
  at: string;
  system: SimSystem;
  what: string;
  result: 'Success' | 'Timeout' | 'Failed' | 'Rejected';
}
const LOG = 'sofscript-integration-log';
export function logIntegration(system: SimSystem, what: string, result: IntegrationLog['result']) {
  try {
    const list: IntegrationLog[] = JSON.parse(localStorage.getItem(LOG) ?? '[]');
    list.unshift({ at: new Date().toISOString(), system, what, result });
    localStorage.setItem(LOG, JSON.stringify(list.slice(0, 60)));
  } catch {
    /* ignore */
  }
}
export function readIntegrationLog(): IntegrationLog[] {
  try {
    return JSON.parse(localStorage.getItem(LOG) ?? '[]');
  } catch {
    return [];
  }
}
