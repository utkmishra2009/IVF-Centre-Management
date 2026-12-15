/* ==========================================================================
   Product configuration masters. Defaults live here; edits are stored in the
   demo database (meta 'config') and are read by the journey tracker, consent
   engine, workflow validations, alerts and task queue — so changing a master
   genuinely changes behaviour.
   EVERY clinical rule below is illustrative and marked for IVF-specialist /
   legal validation before production use.
   ========================================================================== */
import { db } from '../data/db';
import { useLive } from '../hooks/useLive';
import { writeAudit } from './repository';
import type { CycleType } from '../types/entities';

export type RuleLevel = 'hard' | 'warn' | 'info' | 'off';

export interface JourneyStageDef {
  key: string;
  label: string;
  department: string;
  /** Cycle types this stage applies to; empty = couple-level stage. */
  cycleTypes: CycleType[];
  enabled: boolean;
  /** Plain-language purpose shown in the stage panel. */
  purpose: string;
}

export interface ConsentRule {
  stage: string;
  templateId: string;
  level: RuleLevel;
  /** Only when the cycle uses this type / feature. */
  when?: { cycleTypes?: CycleType[]; anaesthesia?: boolean };
}

export interface ValidationRule {
  id: string;
  label: string;
  description: string;
  level: RuleLevel;
  module: string;
  param?: number;
  paramLabel?: string;
}

export interface AlertRule {
  id: string;
  label: string;
  category: 'Critical' | 'Action required' | 'Reminder' | 'Informational';
  enabled: boolean;
}

export interface ProductConfig {
  version: number;
  stages: JourneyStageDef[];
  consentMapping: ConsentRule[];
  rules: ValidationRule[];
  alerts: AlertRule[];
  /** Doctors unavailable on given weekdays (0 = Sunday) — appointment validation. */
  doctorOffDays: Record<string, number[]>;
  clinicHours: { open: string; close: string; slotMin: number };
  /** Investigations expected before cycle initiation, with validity in days. */
  requiredInvestigations: { test: string; validityDays: number; partner: 'F' | 'M' }[];
  /** Template master overrides (enable / disable per centre). */
  templateEnabled?: Record<string, boolean>;
  appointmentTypes: AppointmentTypeDef[];
  schedules: DoctorSchedule[];
  holidays: { date: string; name: string }[];
  blocks: { id: string; doctorId: string; date: string; start: string; end: string; reason: string }[];
  /** Minutes a doctor is running late today (queue estimate only). */
  delays: Record<string, number>;
  appointmentRules: { maxReschedules: number; cancelFullRefundHours: number; cancelPartialRefundPct: number; confirmWithinDays: number };
  taxes: { code: string; label: string; rate: number }[];
  /** Maximum discount % a role may give without approval. */
  discountLimits: Record<string, number>;
  billingRules: { refundApprovalAbove: number; invoiceDueDays: number; allowMultiplePackagesPerCycle: boolean; extensionGraceDays: number; blockClinicalOnMilestone: boolean };
  estimateRules: { validityDays: number; requireApprovalToConvertExpired: boolean };
  /** Clinical-laboratory masters. Every grade is chosen by the embryologist; the system never grades. */
  lab: LabConfig;
}

export interface GradeField { key: string; label: string; help: string; options: string[]; normal: string }
export interface EmbryoGradingSystem {
  id: string;
  name: string;
  /** Days this system is used for (cleavage = Day 2–3, blastocyst = Day 5–6). */
  days: number[];
  parts: { key: string; label: string; options: { value: string; help: string }[] }[];
  /** How the parts are written as one grade, e.g. '{exp}{icm}{te}' → 4AB. */
  format: string;
  active: boolean;
}
export interface LabConfig {
  oocyteFields: GradeField[];
  oocyteOverall: { value: string; help: string }[];
  embryoSystems: EmbryoGradingSystem[];
  /** Development stages offered for each culture day (the first is the usual one). */
  stagesByDay: Record<number, string[]>;
  witnessRequired: boolean;
  ln2DefaultThresholdPct: number;
  renewalReminderDays: number;
  renewalServiceCode: string;
  freezeServiceCode: string;
  /** Hours after trigger that OPU / IUI is usually scheduled (shown as a suggestion). */
  triggerToOpuHours: number;
  triggerToIuiHours: number;
  betaHcgAfterDays: number;
}

export interface AppointmentTypeDef {
  id: string;
  name: string;
  department: string;
  durationMin: number;
  /** Service charged for this visit (null = no fee). */
  serviceCode: string | null;
  legacyType: import('../types/entities').AppointmentType;
  attendees: 'Female' | 'Male' | 'Couple';
  context: 'Individual' | 'Couple' | 'Follow-up' | 'Procedure-related' | 'Investigation-related';
  active: boolean;
}
export interface DoctorSchedule {
  doctorId: string;
  department: string;
  workDays: number[]; // 0 = Sunday
  start: string;
  end: string;
  breaks: { start: string; end: string; label: string }[];
  slotMin: number;
  capacity: number;
  bufferMin: number;
  /** Fee override for the doctor’s consultation (senior consultant). */
  consultFeeCode?: string;
}

const IVF_TYPES: CycleType[] = ['IVF', 'ICSI'];

export const DEFAULT_CONFIG: ProductConfig = {
  version: 1,
  stages: [
    { key: 'registration', label: 'Registration', department: 'Front Office', cycleTypes: [], enabled: true, purpose: 'Both partners identified (HMIS UHID) and linked under one Couple ID.' },
    { key: 'consultation', label: 'Initial consultation', department: 'Reproductive Medicine', cycleTypes: [], enabled: true, purpose: 'History taken from both partners; first plan of investigation.' },
    { key: 'assessment', label: 'Fertility assessment', department: 'Reproductive Medicine', cycleTypes: [], enabled: true, purpose: 'Female and male assessments and investigations recorded and reviewed.' },
    { key: 'planning', label: 'Treatment planning', department: 'Reproductive Medicine', cycleTypes: [], enabled: true, purpose: 'Specialist documents the working diagnosis and the treatment option agreed with the couple.' },
    { key: 'consents', label: 'Consent completion', department: 'Reproductive Medicine', cycleTypes: [], enabled: true, purpose: 'Treatment consents explained, signed, witnessed and verified before treatment starts.' },
    { key: 'initiated', label: 'Cycle initiation', department: 'Reproductive Medicine', cycleTypes: ['IVF', 'ICSI', 'IUI', 'FET'], enabled: true, purpose: 'A treatment cycle is opened with its protocol.' },
    { key: 'stimulation', label: 'Ovarian stimulation', department: 'Nursing', cycleTypes: ['IVF', 'ICSI', 'IUI'], enabled: true, purpose: 'Medication prescribed by the specialist is administered and recorded.' },
    { key: 'monitoring', label: 'Follicular monitoring', department: 'Ultrasound', cycleTypes: ['IVF', 'ICSI', 'IUI'], enabled: true, purpose: 'Scans track follicle growth; each scan is reviewed by a specialist.' },
    { key: 'trigger', label: 'Ovulation trigger', department: 'Reproductive Medicine', cycleTypes: ['IVF', 'ICSI', 'IUI'], enabled: true, purpose: 'Clinician decides and documents the trigger; time is recorded.' },
    { key: 'opu', label: 'Oocyte retrieval (OPU)', department: 'Procedure Theatre', cycleTypes: IVF_TYPES, enabled: true, purpose: 'Eggs are collected under anaesthesia; consent must be verified first.' },
    { key: 'fertilisation', label: 'Fertilisation (IVF/ICSI)', department: 'Embryology Laboratory', cycleTypes: IVF_TYPES, enabled: true, purpose: 'Eggs are inseminated or injected; Day-1 check records 2PN results.' },
    { key: 'development', label: 'Embryo development', department: 'Embryology Laboratory', cycleTypes: IVF_TYPES, enabled: true, purpose: 'Day-wise observations and grading by the embryologist.' },
    { key: 'iui', label: 'Insemination (IUI)', department: 'Procedure Room', cycleTypes: ['IUI'], enabled: true, purpose: 'Prepared sperm placed in the uterus.' },
    { key: 'thaw', label: 'Embryo thawing', department: 'Embryology Laboratory', cycleTypes: ['FET'], enabled: true, purpose: 'Frozen embryo is warmed and assessed before transfer.' },
    { key: 'transfer', label: 'Embryo transfer', department: 'Procedure Theatre', cycleTypes: ['IVF', 'ICSI', 'FET'], enabled: true, purpose: 'Selected embryo transferred; number agreed and consented.' },
    { key: 'cryo', label: 'Cryopreservation', department: 'Embryology Laboratory', cycleTypes: IVF_TYPES, enabled: true, purpose: 'Surplus embryos vitrified with witness and stored at a traceable location.' },
    { key: 'pregnancy', label: 'Pregnancy test', department: 'Reproductive Medicine', cycleTypes: ['IVF', 'ICSI', 'IUI', 'FET'], enabled: true, purpose: 'Beta-hCG result recorded. A result is recorded, never predicted.' },
    { key: 'closure', label: 'Follow-up & cycle closure', department: 'Reproductive Medicine', cycleTypes: ['IVF', 'ICSI', 'IUI', 'FET'], enabled: true, purpose: 'Outcome documented and the cycle closed with a summary.' },
  ],
  consentMapping: [
    { stage: 'registration', templateId: 'CT-GEN', level: 'hard' },
    { stage: 'registration', templateId: 'CT-PRIV', level: 'warn' },
    { stage: 'planning', templateId: 'CT-FIN', level: 'warn' },
    { stage: 'initiated', templateId: 'CT-IVF', level: 'hard', when: { cycleTypes: ['IVF'] } },
    { stage: 'initiated', templateId: 'CT-ICSI', level: 'hard', when: { cycleTypes: ['ICSI'] } },
    { stage: 'initiated', templateId: 'CT-FET', level: 'hard', when: { cycleTypes: ['FET'] } },
    { stage: 'opu', templateId: 'CT-OPU', level: 'hard', when: { cycleTypes: IVF_TYPES } },
    { stage: 'opu', templateId: 'CT-ANAES', level: 'warn', when: { cycleTypes: IVF_TYPES, anaesthesia: true } },
    { stage: 'iui', templateId: 'CT-IUI', level: 'hard', when: { cycleTypes: ['IUI'] } },
    { stage: 'thaw', templateId: 'CT-THAW', level: 'hard', when: { cycleTypes: ['FET'] } },
    { stage: 'transfer', templateId: 'CT-ET', level: 'hard' },
    { stage: 'cryo', templateId: 'CT-CRYO', level: 'hard', when: { cycleTypes: IVF_TYPES } },
  ],
  rules: [
    { id: 'R-DUP-CYCLE', label: 'One active cycle per couple', description: 'Block a new cycle while another cycle for the couple is Active or Planned.', level: 'hard', module: 'Treatment cycles' },
    { id: 'R-CONSENT-PROC', label: 'Verified consent before procedure', description: 'A procedure cannot be completed without its mapped consent verified.', level: 'hard', module: 'Procedures' },
    { id: 'R-CONSENT-CYCLE', label: 'General consent before cycle initiation', description: 'The couple’s general ART consent should be verified before a cycle starts.', level: 'warn', module: 'Treatment cycles' },
    { id: 'R-INV-EXPIRY', label: 'Investigations current at cycle start', description: 'Warn when required investigations are missing or older than their validity.', level: 'warn', module: 'Treatment cycles' },
    { id: 'R-ASSESS-FINAL', label: 'Assessments finalised before cycle', description: 'Both partner assessments should be Final before cycle initiation.', level: 'warn', module: 'Clinical' },
    { id: 'R-PROC-DOC', label: 'Procedure documentation complete', description: 'Findings and procedure notes are mandatory to complete a procedure.', level: 'hard', module: 'Procedures', param: 15, paramLabel: 'Minimum note length (characters)' },
    { id: 'R-WITNESS', label: 'Witness for lab material actions', description: 'Freezing, thawing and sample registration need a second-person witness.', level: 'hard', module: 'Laboratory' },
    { id: 'R-CRYO-CONSENT', label: 'Cryo consent before freezing', description: 'Embryos/gametes may be frozen only with a valid cryopreservation consent.', level: 'hard', module: 'Cryostorage' },
    { id: 'R-STORAGE-RENEWAL', label: 'Storage renewal window', description: 'Flag storage that expires within the configured number of days.', level: 'warn', module: 'Cryostorage', param: 60, paramLabel: 'Days before expiry' },
    { id: 'R-MON-REVIEW', label: 'Monitoring reviewed before trigger', description: 'The trigger stage cannot be completed while a scan awaits review.', level: 'hard', module: 'Monitoring' },
    { id: 'R-PAY-EXCESS', label: 'No payment above balance', description: 'Reject payments greater than the outstanding balance.', level: 'hard', module: 'Billing' },
    { id: 'R-DUP-INVOICE', label: 'One open invoice per package and cycle', description: 'Prevent a second open invoice for the same package and cycle.', level: 'hard', module: 'Billing' },
  ],
  alerts: [
    { id: 'A-CONSENT-PROC', label: 'Consent pending before a planned procedure', category: 'Critical', enabled: true },
    { id: 'A-TANK', label: 'Cryotank equipment alert', category: 'Critical', enabled: true },
    { id: 'A-INTEGRATION', label: 'Integration failure (simulated systems)', category: 'Critical', enabled: true },
    { id: 'A-AUTH', label: 'Authorisation pending', category: 'Action required', enabled: true },
    { id: 'A-REVIEW', label: 'Scan awaiting specialist review', category: 'Action required', enabled: true },
    { id: 'A-LAB-DOC', label: 'Missing laboratory documentation', category: 'Action required', enabled: true },
    { id: 'A-RENEWAL', label: 'Storage renewal approaching', category: 'Reminder', enabled: true },
    { id: 'A-MONITOR', label: 'Monitoring visit due', category: 'Reminder', enabled: true },
    { id: 'A-FOLLOWUP', label: 'Patient follow-up overdue', category: 'Reminder', enabled: true },
    { id: 'A-INVESTIGATION', label: 'Investigation report pending', category: 'Informational', enabled: true },
  ],
  doctorOffDays: { 'USR-015': [0, 3] },
  appointmentTypes: [
    { id: 'AT-INIT', name: 'Initial Fertility Consultation', department: 'Reproductive Medicine', durationMin: 30, serviceCode: 'SRV-CON-001', legacyType: 'Initial Consultation', attendees: 'Couple', context: 'Couple', active: true },
    { id: 'AT-FU', name: 'Follow-up Consultation', department: 'Reproductive Medicine', durationMin: 15, serviceCode: 'SRV-CON-002', legacyType: 'Follow-up', attendees: 'Female', context: 'Follow-up', active: true },
    { id: 'AT-MALE', name: 'Male Fertility Consultation', department: 'Reproductive Medicine', durationMin: 30, serviceCode: 'SRV-CON-001', legacyType: 'Initial Consultation', attendees: 'Male', context: 'Individual', active: true },
    { id: 'AT-FEMALE', name: 'Female Fertility Consultation', department: 'Reproductive Medicine', durationMin: 30, serviceCode: 'SRV-CON-001', legacyType: 'Initial Consultation', attendees: 'Female', context: 'Individual', active: true },
    { id: 'AT-COUPLE', name: 'Couple Consultation', department: 'Reproductive Medicine', durationMin: 30, serviceCode: 'SRV-CON-004', legacyType: 'Fertility Assessment', attendees: 'Couple', context: 'Couple', active: true },
    { id: 'AT-PLAN', name: 'IVF Treatment Planning', department: 'Reproductive Medicine', durationMin: 30, serviceCode: 'SRV-CON-002', legacyType: 'Follow-up', attendees: 'Couple', context: 'Couple', active: true },
    { id: 'AT-FOLL', name: 'Follicular Monitoring', department: 'Ultrasound', durationMin: 15, serviceCode: 'SRV-USG-002', legacyType: 'Follicular Monitoring', attendees: 'Female', context: 'Procedure-related', active: true },
    { id: 'AT-USG', name: 'Ultrasound Appointment', department: 'Ultrasound', durationMin: 15, serviceCode: 'SRV-USG-001', legacyType: 'Ultrasound', attendees: 'Female', context: 'Investigation-related', active: true },
    { id: 'AT-OPUPREP', name: 'OPU Preparation', department: 'Nursing', durationMin: 15, serviceCode: null, legacyType: 'Other Procedure', attendees: 'Female', context: 'Procedure-related', active: true },
    { id: 'AT-ETCONS', name: 'Embryo Transfer Consultation', department: 'Reproductive Medicine', durationMin: 15, serviceCode: 'SRV-CON-002', legacyType: 'Follow-up', attendees: 'Couple', context: 'Procedure-related', active: true },
    { id: 'AT-FETCONS', name: 'Frozen Embryo Transfer Consultation', department: 'Reproductive Medicine', durationMin: 15, serviceCode: 'SRV-CON-002', legacyType: 'Follow-up', attendees: 'Couple', context: 'Procedure-related', active: true },
    { id: 'AT-SEMEN', name: 'Semen Analysis', department: 'Andrology', durationMin: 15, serviceCode: 'SRV-INV-001', legacyType: 'Blood Investigation', attendees: 'Male', context: 'Investigation-related', active: true },
    { id: 'AT-ANDRO', name: 'Andrology Consultation', department: 'Andrology', durationMin: 30, serviceCode: 'SRV-CON-006', legacyType: 'Initial Consultation', attendees: 'Male', context: 'Individual', active: true },
    { id: 'AT-COUNSEL', name: 'Counselling', department: 'Counselling', durationMin: 30, serviceCode: 'SRV-CON-005', legacyType: 'Follow-up', attendees: 'Couple', context: 'Couple', active: true },
    { id: 'AT-NURSE', name: 'Nursing Assessment', department: 'Nursing', durationMin: 15, serviceCode: 'SRV-CON-007', legacyType: 'Other Procedure', attendees: 'Female', context: 'Individual', active: true },
    { id: 'AT-POST', name: 'Post-procedure Follow-up', department: 'Reproductive Medicine', durationMin: 15, serviceCode: 'SRV-CON-002', legacyType: 'Follow-up', attendees: 'Female', context: 'Follow-up', active: true },
    { id: 'AT-PREG', name: 'Pregnancy Follow-up', department: 'Reproductive Medicine', durationMin: 15, serviceCode: 'SRV-CON-002', legacyType: 'Follow-up', attendees: 'Female', context: 'Follow-up', active: true },
    { id: 'AT-REVIEW', name: 'General Review', department: 'Reproductive Medicine', durationMin: 15, serviceCode: 'SRV-CON-002', legacyType: 'Follow-up', attendees: 'Female', context: 'Follow-up', active: true },
  ],
  schedules: [
    { doctorId: 'USR-002', department: 'Reproductive Medicine', workDays: [1, 2, 3, 4, 5, 6], start: '09:00', end: '17:00', breaks: [{ start: '13:00', end: '14:00', label: 'Lunch' }], slotMin: 15, capacity: 1, bufferMin: 0, consultFeeCode: 'SRV-CON-003' },
    { doctorId: 'USR-003', department: 'Reproductive Medicine', workDays: [1, 2, 3, 4, 5, 6], start: '08:00', end: '16:00', breaks: [{ start: '12:30', end: '13:30', label: 'Lunch' }], slotMin: 15, capacity: 1, bufferMin: 0 },
    { doctorId: 'USR-004', department: 'Reproductive Medicine', workDays: [1, 2, 3, 4, 5], start: '10:00', end: '18:00', breaks: [{ start: '14:00', end: '14:30', label: 'Break' }], slotMin: 15, capacity: 2, bufferMin: 0 },
    { doctorId: 'USR-014', department: 'Reproductive Medicine', workDays: [1, 2, 3, 4, 5, 6], start: '09:00', end: '18:00', breaks: [{ start: '13:00', end: '13:45', label: 'Lunch' }], slotMin: 15, capacity: 1, bufferMin: 5 },
    { doctorId: 'USR-015', department: 'Reproductive Medicine', workDays: [1, 2, 4, 5, 6], start: '09:00', end: '15:00', breaks: [], slotMin: 30, capacity: 1, bufferMin: 0 },
  ],
  holidays: [],
  blocks: [],
  delays: {},
  appointmentRules: { maxReschedules: 2, cancelFullRefundHours: 24, cancelPartialRefundPct: 50, confirmWithinDays: 2 },
  taxes: [
    { code: 'EXEMPT', label: 'Exempt (healthcare service – demo assumption)', rate: 0 },
    { code: 'GST12', label: 'GST 12% (illustrative)', rate: 12 },
    { code: 'GST18', label: 'GST 18% (illustrative)', rate: 18 },
  ],
  discountLimits: { billing: 10, receptionist: 0, manager: 25, admin: 100 },
  billingRules: { refundApprovalAbove: 0, invoiceDueDays: 15, allowMultiplePackagesPerCycle: false, extensionGraceDays: 30, blockClinicalOnMilestone: false },
  estimateRules: { validityDays: 30, requireApprovalToConvertExpired: true },
  lab: {
    oocyteFields: [
      { key: 'coc', label: 'Cumulus (COC)', help: 'How the cumulus cells around the egg look at pick-up.', options: ['Expanded', 'Compact', 'Sparse', 'Absent'], normal: 'Expanded' },
      { key: 'zona', label: 'Zona pellucida', help: 'The shell around the egg.', options: ['Normal', 'Thick', 'Dark', 'Irregular'], normal: 'Normal' },
      { key: 'ooplasm', label: 'Ooplasm', help: 'The inside of the egg.', options: ['Clear', 'Granular', 'Vacuoles', 'SER cluster', 'Dark'], normal: 'Clear' },
      { key: 'pvs', label: 'Perivitelline space', help: 'The gap between shell and egg.', options: ['Normal', 'Large', 'Granular'], normal: 'Normal' },
      { key: 'pb', label: 'Polar body', help: 'Small body seen in a mature egg.', options: ['Intact', 'Fragmented', 'Large', 'Not seen'], normal: 'Intact' },
      { key: 'shape', label: 'Shape', help: 'Overall shape of the egg.', options: ['Round', 'Oval', 'Irregular'], normal: 'Round' },
    ],
    oocyteOverall: [
      { value: 'Good', help: 'No or minor abnormal features' },
      { value: 'Fair', help: 'One or two abnormal features' },
      { value: 'Poor', help: 'Several or severe abnormal features' },
    ],
    embryoSystems: [
      { id: 'ISTANBUL', name: 'Istanbul consensus (cleavage)', days: [2, 3], format: 'Grade {g}', active: true, parts: [{ key: 'g', label: 'Grade', options: [{ value: '1', help: 'Good — <10% fragments, even cells' }, { value: '2', help: 'Fair — 10–25% fragments' }, { value: '3', help: 'Poor — >25% fragments or very uneven cells' }] }] },
      { id: 'GARDNER', name: 'Gardner (blastocyst)', days: [5, 6], format: '{exp}{icm}{te}', active: true, parts: [
        { key: 'exp', label: 'Expansion', options: [{ value: '1', help: 'Early blastocyst' }, { value: '2', help: 'Blastocyst' }, { value: '3', help: 'Full' }, { value: '4', help: 'Expanded' }, { value: '5', help: 'Hatching' }, { value: '6', help: 'Hatched' }] },
        { key: 'icm', label: 'Inner cell mass', options: [{ value: 'A', help: 'Many cells, tightly packed' }, { value: 'B', help: 'Several cells, loosely grouped' }, { value: 'C', help: 'Very few cells' }] },
        { key: 'te', label: 'Trophectoderm', options: [{ value: 'A', help: 'Many cells, cohesive layer' }, { value: 'B', help: 'Few cells, loose layer' }, { value: 'C', help: 'Very few large cells' }] },
      ] },
      { id: 'ASEBIR', name: 'ASEBIR (all days)', days: [2, 3, 5, 6], format: 'Category {cat}', active: true, parts: [{ key: 'cat', label: 'Category', options: [{ value: 'A', help: 'Top quality' }, { value: 'B', help: 'Good quality' }, { value: 'C', help: 'Fair quality' }, { value: 'D', help: 'Poor quality' }] }] },
      { id: 'CENTRE', name: 'Centre scale (simple)', days: [2, 3, 4, 5, 6], format: '{q}', active: true, parts: [{ key: 'q', label: 'Quality', options: [{ value: 'Good', help: 'Centre definition' }, { value: 'Fair', help: 'Centre definition' }, { value: 'Poor', help: 'Centre definition' }] }] },
    ],
    stagesByDay: {
      1: ['2PN', 'Syngamy'],
      2: ['4-cell', '2-cell', '3-cell', '5-cell', 'Arrested'],
      3: ['8-cell', '6-cell', '7-cell', '9+ cell', 'Arrested'],
      4: ['Morula', 'Compacting', 'Arrested'],
      5: ['Blastocyst', 'Early blastocyst', 'Expanded blastocyst', 'Hatching blastocyst', 'Morula', 'Arrested'],
      6: ['Expanded blastocyst', 'Blastocyst', 'Hatching blastocyst', 'Hatched blastocyst', 'Arrested'],
    },
    witnessRequired: true,
    ln2DefaultThresholdPct: 35,
    renewalReminderDays: 60,
    renewalServiceCode: 'SRV-CRY-004',
    freezeServiceCode: 'SRV-CRY-001',
    triggerToOpuHours: 36,
    triggerToIuiHours: 36,
    betaHcgAfterDays: 14,
  },
  clinicHours: { open: '08:00', close: '18:00', slotMin: 15 },
  requiredInvestigations: [
    { test: 'AMH', validityDays: 365, partner: 'F' },
    { test: 'TSH', validityDays: 180, partner: 'F' },
    { test: 'HIV', validityDays: 180, partner: 'F' },
    { test: 'HIV', validityDays: 180, partner: 'M' },
  ],
};

let cache: ProductConfig = DEFAULT_CONFIG;

export async function loadConfig(): Promise<ProductConfig> {
  const rec = await db.meta.get('config');
  cache = rec ? { ...DEFAULT_CONFIG, ...(JSON.parse(rec.value) as Partial<ProductConfig>) } : DEFAULT_CONFIG;
  if (!cache.lab) cache = { ...cache, lab: DEFAULT_CONFIG.lab };
  return cache;
}
export function getConfig(): ProductConfig {
  return cache;
}
export async function saveConfig(next: ProductConfig, what: string) {
  await db.meta.put({ key: 'config', value: JSON.stringify(next) });
  cache = next;
  await writeAudit('Configuration', 'CONFIG', 'Updated', what);
}
export async function resetConfig() {
  await db.meta.delete('config');
  cache = DEFAULT_CONFIG;
  await writeAudit('Configuration', 'CONFIG', 'Reset', 'Configuration masters restored to defaults');
}
export function useConfig(): ProductConfig {
  return useLive(() => loadConfig(), []) ?? cache;
}
export function rule(id: string): ValidationRule {
  return cache.rules.find((r) => r.id === id) ?? DEFAULT_CONFIG.rules.find((r) => r.id === id)!;
}

/** A finding from a workflow validation: hard stop, warning or information. */
export interface Finding {
  level: 'hard' | 'warn' | 'info';
  ruleId: string;
  message: string;
  fix: string;
}
export class HardStop extends Error {
  constructor(public findings: Finding[]) {
    super(findings.filter((f) => f.level === 'hard').map((f) => f.message).join(' '));
    this.name = 'HardStop';
  }
}
/** Applies a rule's configured level to a raised condition. */
export function raise(ruleId: string, message: string, fix: string): Finding | null {
  const r = rule(ruleId);
  if (r.level === 'off') return null;
  return { level: r.level, ruleId, message, fix };
}

/** Is a consent template enabled for this centre (configuration overrides the template default)? */
export function templateOn(t: { id: string; enabled: boolean }): boolean {
  return cache.templateEnabled?.[t.id] ?? t.enabled;
}
