/* ==========================================================================
   Simulated external systems besides HMIS: LIS, RIS, payment gateway,
   SMS / WhatsApp and the ART registry. All responses are fabricated locally
   and labelled SIMULATED. Each adapter honours the simulation switchboard.
   ========================================================================== */
import { db } from '../../data/db';
import { todayIST } from '../../utils/format';
import { gate, IntegrationError, logIntegration } from './simulation';
import { writeAudit } from '../repository';

export interface LisResult { test: string; value: string; unit: string; date: string; reference: string }
export async function lisFetchResults(patientId: string): Promise<LisResult[]> {
  await gate('lis', `Results for ${patientId}`);
  const p = await db.patients.get(patientId);
  if (!p) throw new IntegrationError('lis', 'NOT_FOUND', `LIS has no patient ${patientId}.`, 'Check the UHID mapping between LIS and HMIS.');
  const rows = (await db.investigations.where('patientId').equals(patientId).toArray()).filter((i) => i.status !== 'Ordered');
  logIntegration('lis', `Results for ${p.uhid}`, 'Success');
  return rows.map((r) => ({ test: r.test, value: r.value, unit: r.unit, date: r.date, reference: `LIS-${r.id}` }));
}

export async function risFetchReport(patientId: string, study: 'HSG' | 'Pelvic ultrasound'): Promise<{ study: string; impression: string; reportedOn: string; accession: string }> {
  await gate('ris', `${study} report for ${patientId}`);
  const p = await db.patients.get(patientId);
  if (!p) throw new IntegrationError('ris', 'NOT_FOUND', 'RIS has no such patient.', 'Check the UHID.');
  if (p.sex !== 'F') throw new IntegrationError('ris', 'VALIDATION', `${study} is not applicable to this patient.`, 'Select the female partner.');
  logIntegration('ris', `${study} report ${p.uhid}`, 'Success');
  return { study, impression: study === 'HSG' ? 'Bilateral spill seen (fictional report).' : 'Uterus normal size; no focal lesion (fictional report).', reportedOn: todayIST(), accession: `RIS-${p.uhid.slice(-5)}-${study === 'HSG' ? 'H' : 'U'}` };
}

export async function paymentGatewayCharge(i: { invoiceId: string; amount: number; method: 'Card' | 'UPI'; cardLast4?: string }): Promise<{ txnId: string }> {
  if (!(i.amount > 0)) throw new IntegrationError('payment', 'VALIDATION', 'Amount must be greater than zero.', 'Enter a valid amount.');
  await gate('payment', `Charge ₹${i.amount} for ${i.invoiceId}`);
  if (i.method === 'Card' && i.cardLast4 === '0002') {
    logIntegration('payment', `Charge ${i.invoiceId}`, 'Rejected');
    throw new IntegrationError('payment', 'DECLINED', 'Card declined by issuer (simulated test card 0002).', 'Ask for another payment method; nothing was charged.');
  }
  logIntegration('payment', `Charge ${i.invoiceId}`, 'Success');
  return { txnId: `PG-SIM-${Date.now().toString(36).toUpperCase()}` };
}

export async function sendMessage(i: { channel: 'SMS' | 'WhatsApp'; to: string; template: string; coupleId?: string }): Promise<{ messageId: string }> {
  const digits = i.to.replace(/\D/g, '');
  if (digits.length < 10) {
    logIntegration('messaging', `${i.channel} to ${i.to}`, 'Rejected');
    throw new IntegrationError('messaging', 'VALIDATION', `Invalid mobile number “${i.to}”.`, 'Correct the number in the patient record (HMIS).');
  }
  await gate('messaging', `${i.channel} ${i.template}`);
  logIntegration('messaging', `${i.channel} ${i.template} to …${digits.slice(-4)}`, 'Success');
  if (i.coupleId) await writeAudit('Message', i.coupleId, `${i.channel} sent (simulated)`, `${i.template} to …${digits.slice(-4)}`);
  return { messageId: `MSG-SIM-${Date.now().toString(36).toUpperCase()}` };
}

export async function artRegistrySubmit(cycleId: string): Promise<{ ack: string }> {
  const c = await db.cycles.get(cycleId);
  if (!c) throw new IntegrationError('artRegistry', 'NOT_FOUND', 'Cycle not found.', 'Select a cycle.');
  const problems: string[] = [];
  if (c.status !== 'Completed' && c.status !== 'Cancelled') problems.push('cycle is not closed');
  if (c.status === 'Completed' && !c.outcome?.betaHcgResult) problems.push('pregnancy test result missing');
  if (problems.length) {
    logIntegration('artRegistry', `Submit ${cycleId}`, 'Rejected');
    throw new IntegrationError('artRegistry', 'VALIDATION', `Registry submission rejected: ${problems.join('; ')} (simulated validation).`, 'Complete the cycle record, then resubmit.');
  }
  await gate('artRegistry', `Submit ${cycleId}`);
  logIntegration('artRegistry', `Submit ${cycleId}`, 'Success');
  return { ack: `ARTREG-SIM-${cycleId.replace('CYC-', '')}` };
}
