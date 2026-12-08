/* ==========================================================================
   External integration adapter — MOCK IMPLEMENTATIONS ONLY.
   The interface describes how a future HMIS/EMR, LIS, payment gateway,
   messaging provider or national registry could be connected through APIs.
   Nothing here talks to a real external system.
   ========================================================================== */

export interface IntegrationResult {
  ok: boolean;
  simulated: true;
  message: string;
  reference?: string;
}

export interface IvfIntegrationApi {
  /** Pull a patient master record from a hospital HMIS by UHID. */
  lookupHmisPatient(uhid: string): Promise<IntegrationResult>;
  /** Fetch investigation results from a laboratory information system. */
  fetchLabResults(patientId: string): Promise<IntegrationResult>;
  /** Send an appointment reminder (SMS / WhatsApp). */
  sendReminder(phone: string, text: string): Promise<IntegrationResult>;
  /** Collect a payment via a payment gateway. */
  collectPayment(invoiceId: string, amount: number): Promise<IntegrationResult>;
  /** Submit cycle data to a national ART registry. */
  submitRegistryReport(period: string): Promise<IntegrationResult>;
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ref = (p: string) => `${p}-MOCK-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

export const mockIntegrationApi: IvfIntegrationApi = {
  async lookupHmisPatient(uhid) {
    await delay(300);
    return { ok: true, simulated: true, message: `MOCK HMIS: no external lookup performed for ${uhid}.`, reference: ref('HMIS') };
  },
  async fetchLabResults(patientId) {
    await delay(300);
    return { ok: true, simulated: true, message: `MOCK LIS: results for ${patientId} come from the local demo dataset.`, reference: ref('LIS') };
  },
  async sendReminder(phone) {
    await delay(300);
    return { ok: true, simulated: true, message: `MOCK messaging: reminder NOT sent to ${phone}. No messaging provider is connected.`, reference: ref('MSG') };
  },
  async collectPayment(invoiceId, amount) {
    await delay(300);
    return { ok: true, simulated: true, message: `MOCK gateway: ₹${amount} for ${invoiceId} recorded locally. No payment was processed.`, reference: ref('PAY') };
  },
  async submitRegistryReport(period) {
    await delay(300);
    return { ok: true, simulated: true, message: `MOCK registry: ${period} report NOT submitted. No government system is connected.`, reference: ref('REG') };
  },
};

export const integrations: IvfIntegrationApi = mockIntegrationApi;
