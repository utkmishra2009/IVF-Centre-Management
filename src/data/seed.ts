import { enrichBilling } from './billingSeed';
import { enrichLab } from './labSeed';
import type { Estimate, PackageAssignment, PackageUtilisation, PaymentAllocation, Refund, ServiceItem } from '../types/entities';
import { buildDocuments, buildHmis } from './hmisSeed';
import type { DocumentRecord, HmisPatient } from '../types/entities';
/* ==========================================================================
   Demo dataset generator — FICTIONAL DATA ONLY.
   Everything is generated relative to "today" (IST) so the demo always has
   today's appointments, procedures due and lab work in progress. Each record
   is created from the couple → cycle → procedure → oocyte → embryo → cryo
   chain, so IDs stay consistent across every module.
   ========================================================================== */
import type {
  Appointment,
  AppNotification,
  AuditEvent,
  BloodGroup,
  Branch,
  ClinicalAssessment,
  ComplianceTask,
  Consent,
  Couple,
  CryoItem,
  CryoTank,
  CryostorageLocation,
  CryostorageMovement,
  CycleStage,
  CycleStatus,
  CycleType,
  Embryo,
  EmbryoDayObservation,
  Investigation,
  Invoice,
  InvoiceLine,
  MedicationOrder,
  MonitoringVisit,
  Oocyte,
  OocyteMaturity,
  Patient,
  Payment,
  Procedure,
  SemenSample,
  StageKey,
  TreatmentCycle,
} from '../types/entities';
import { addDays, diffDays, istDateTime } from '../utils/format';
import { STAGE_TEMPLATES } from '../config/workflow';
import {
  ANDROLOGIST_ID,
  BILLING_ID,
  BRANCHES,
  CHARGES,
  CONSENT_TYPES,
  EMBRYOLOGIST_IDS,
  MASTERS,
  NURSE_IDS,
  PACKAGES,
  RECEPTION_ID,
  SPECIALIST_IDS,
  TANKS,
  USERS,
} from './reference';

export const SEED_VERSION = '4';

export interface Dataset {
  users: typeof USERS;
  branches: Branch[];
  patients: Patient[];
  couples: Couple[];
  appointments: Appointment[];
  assessments: ClinicalAssessment[];
  investigations: Investigation[];
  cycles: TreatmentCycle[];
  medications: MedicationOrder[];
  monitoring: MonitoringVisit[];
  procedures: Procedure[];
  semenSamples: SemenSample[];
  oocytes: Oocyte[];
  embryos: Embryo[];
  cryoTanks: CryoTank[];
  cryoItems: CryoItem[];
  cryoMovements: CryostorageMovement[];
  consentTypes: typeof CONSENT_TYPES;
  consents: Consent[];
  complianceTasks: ComplianceTask[];
  packages: typeof PACKAGES;
  invoices: Invoice[];
  payments: Payment[];
  masters: typeof MASTERS;
  audit: AuditEvent[];
  notifications: AppNotification[];
  meta: { key: string; value: string }[];
  hmis: HmisPatient[];
  documents: DocumentRecord[];
  services: ServiceItem[];
  allocations: PaymentAllocation[];
  refunds: Refund[];
  packageAssignments: PackageAssignment[];
  packageUtilisation: PackageUtilisation[];
  estimates: Estimate[];
  witnessEvents: import('../types/entities').WitnessEvent[];
  ln2Log: import('../types/entities').Ln2Reading[];
  tankAlarms: import('../types/entities').TankAlarm[];
  tankMaintenance: import('../types/entities').TankMaintenance[];
}

/* ---------- deterministic PRNG ---------- */
function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n: number, w: number) => String(n).padStart(w, '0');

/* ---------- couple roster (fictional) ---------- */
interface CoupleDef {
  f: string;
  m: string;
  last: string;
  fAge: number;
  mAge: number;
  years: number;
  type: 'Primary' | 'Secondary';
  dx: string;
  consultant: number; // index into SPECIALIST_IDS
  regAgo: number; // days since registration
  city: string;
  fBlood: BloodGroup;
  mBlood: BloodGroup;
  fJob: string;
  mJob: string;
  obstetric: string;
  referral: string;
}

const COUPLES: CoupleDef[] = [
  { f: 'Aditi', m: 'Karan', last: 'Malhotra', fAge: 32, mAge: 35, years: 4, type: 'Primary', dx: 'Male factor – reduced count and motility', consultant: 0, regAgo: 48, city: 'Mumbai', fBlood: 'B+', mBlood: 'O+', fJob: 'Architect', mJob: 'Software engineer', obstetric: 'G0 P0 L0 A0', referral: 'Gynaecologist referral' },
  { f: 'Nandini', m: 'Siddharth', last: 'Rao', fAge: 30, mAge: 33, years: 3, type: 'Primary', dx: 'Tubal factor – bilateral tubal block on HSG', consultant: 0, regAgo: 170, city: 'Thane', fBlood: 'A+', mBlood: 'A+', fJob: 'Teacher', mJob: 'Bank officer', obstetric: 'G0 P0 L0 A0', referral: 'Website enquiry' },
  { f: 'Ishita', m: 'Varun', last: 'Mehta', fAge: 34, mAge: 36, years: 5, type: 'Primary', dx: 'PCOS-related anovulation; failed ovulation induction', consultant: 1, regAgo: 60, city: 'Mumbai', fBlood: 'O+', mBlood: 'B+', fJob: 'Chartered accountant', mJob: 'Business owner', obstetric: 'G0 P0 L0 A0', referral: 'Existing patient referral' },
  { f: 'Kavya', m: 'Aniket', last: 'Patwardhan', fAge: 36, mAge: 38, years: 6, type: 'Secondary', dx: 'Diminished ovarian reserve; male factor (mild)', consultant: 0, regAgo: 55, city: 'Navi Mumbai', fBlood: 'AB+', mBlood: 'O-', fJob: 'HR manager', mJob: 'Civil engineer', obstetric: 'G1 P0 L0 A1', referral: 'Gynaecologist referral' },
  { f: 'Shruti', m: 'Manish', last: 'Gupta', fAge: 31, mAge: 34, years: 3, type: 'Primary', dx: 'Unexplained infertility after 3 IUI attempts', consultant: 1, regAgo: 64, city: 'Mumbai', fBlood: 'B+', mBlood: 'B+', fJob: 'Pharmacist', mJob: 'Sales manager', obstetric: 'G0 P0 L0 A0', referral: 'Health camp' },
  { f: 'Neha', m: 'Abhishek', last: 'Pillai', fAge: 33, mAge: 37, years: 4, type: 'Primary', dx: 'Endometriosis (stage II, surgically treated)', consultant: 0, regAgo: 75, city: 'Mumbai', fBlood: 'O+', mBlood: 'A-', fJob: 'Journalist', mJob: 'Consultant', obstetric: 'G0 P0 L0 A0', referral: 'Gynaecologist referral' },
  { f: 'Ritu', m: 'Saurabh', last: 'Bansal', fAge: 29, mAge: 32, years: 2, type: 'Primary', dx: 'Severe male factor – oligoasthenoteratozoospermia', consultant: 2, regAgo: 40, city: 'Pune', fBlood: 'A+', mBlood: 'B+', fJob: 'Designer', mJob: 'Data analyst', obstetric: 'G0 P0 L0 A0', referral: 'Urologist referral' },
  { f: 'Divya', m: 'Prakash', last: 'Hegde', fAge: 28, mAge: 31, years: 2, type: 'Primary', dx: 'Ovulatory dysfunction; normal tubes', consultant: 1, regAgo: 30, city: 'Mumbai', fBlood: 'O+', mBlood: 'O+', fJob: 'Nurse', mJob: 'Hotel manager', obstetric: 'G0 P0 L0 A0', referral: 'Website enquiry' },
  { f: 'Megha', m: 'Tarun', last: 'Chatterjee', fAge: 35, mAge: 39, years: 7, type: 'Primary', dx: 'PCOS; previous OHSS risk – freeze-all strategy', consultant: 0, regAgo: 140, city: 'Mumbai', fBlood: 'B-', mBlood: 'B+', fJob: 'Professor', mJob: 'Lawyer', obstetric: 'G0 P0 L0 A0', referral: 'Existing patient referral' },
  { f: 'Anjali', m: 'Rohan', last: 'Desai', fAge: 37, mAge: 40, years: 8, type: 'Secondary', dx: 'Tubal factor (post-ectopic); age-related', consultant: 2, regAgo: 50, city: 'Pune', fBlood: 'A+', mBlood: 'A+', fJob: 'Homemaker', mJob: 'Government officer', obstetric: 'G1 P0 L0 A0 E1', referral: 'Gynaecologist referral' },
  { f: 'Swati', m: 'Gaurav', last: 'Naik', fAge: 32, mAge: 33, years: 3, type: 'Primary', dx: 'Unexplained infertility', consultant: 1, regAgo: 45, city: 'Mumbai', fBlood: 'O+', mBlood: 'AB+', fJob: 'Marketing lead', mJob: 'Pilot', obstetric: 'G0 P0 L0 A0', referral: 'Corporate tie-up (demo)' },
  { f: 'Farah', m: 'Imran', last: 'Qureshi', fAge: 30, mAge: 34, years: 4, type: 'Primary', dx: 'Tubal factor – hydrosalpinx (treated)', consultant: 0, regAgo: 110, city: 'Mumbai', fBlood: 'B+', mBlood: 'O+', fJob: 'Dentist', mJob: 'Importer', obstetric: 'G0 P0 L0 A0', referral: 'Gynaecologist referral' },
  { f: 'Simran', m: 'Harpreet', last: 'Gill', fAge: 33, mAge: 36, years: 5, type: 'Primary', dx: 'Male factor; unexplained female factor', consultant: 2, regAgo: 160, city: 'Pune', fBlood: 'A-', mBlood: 'A+', fJob: 'Banker', mJob: 'Entrepreneur', obstetric: 'G0 P0 L0 A0', referral: 'Website enquiry' },
  { f: 'Lakshmi', m: 'Venkat', last: 'Subramanian', fAge: 31, mAge: 35, years: 3, type: 'Primary', dx: 'Mild male factor; ovulatory', consultant: 1, regAgo: 95, city: 'Mumbai', fBlood: 'O+', mBlood: 'O+', fJob: 'Researcher', mJob: 'Professor', obstetric: 'G0 P0 L0 A0', referral: 'Existing patient referral' },
  { f: 'Tanvi', m: 'Omkar', last: 'Sawant', fAge: 34, mAge: 36, years: 5, type: 'Primary', dx: 'Hypothyroidism under optimisation; unexplained', consultant: 0, regAgo: 85, city: 'Mumbai', fBlood: 'AB-', mBlood: 'B+', fJob: 'Lawyer', mJob: 'Architect', obstetric: 'G0 P0 L0 A0', referral: 'Gynaecologist referral' },
  { f: 'Priyanka', m: 'Nitin', last: 'Wagh', fAge: 32, mAge: 35, years: 4, type: 'Primary', dx: 'Male factor – severe; previous failed fertilisation', consultant: 0, regAgo: 125, city: 'Navi Mumbai', fBlood: 'B+', mBlood: 'O+', fJob: 'Accountant', mJob: 'Mechanical engineer', obstetric: 'G0 P0 L0 A0', referral: 'Urologist referral' },
  { f: 'Mitali', m: 'Debashish', last: 'Sen', fAge: 39, mAge: 42, years: 9, type: 'Primary', dx: 'Diminished ovarian reserve (low AMH)', consultant: 2, regAgo: 70, city: 'Pune', fBlood: 'O+', mBlood: 'A+', fJob: 'Editor', mJob: 'Professor', obstetric: 'G0 P0 L0 A0', referral: 'Website enquiry' },
  { f: 'Rashmi', m: 'Yogesh', last: 'Patil', fAge: 38, mAge: 41, years: 7, type: 'Secondary', dx: 'Diminished ovarian reserve; recurrent poor response', consultant: 1, regAgo: 58, city: 'Mumbai', fBlood: 'A+', mBlood: 'B-', fJob: 'School principal', mJob: 'Shop owner', obstetric: 'G1 P1 L1 A0', referral: 'Existing patient referral' },
  { f: 'Sanjana', m: 'Akash', last: 'Kamath', fAge: 29, mAge: 31, years: 2, type: 'Primary', dx: 'Not yet assessed', consultant: 1, regAgo: 1, city: 'Mumbai', fBlood: 'O+', mBlood: 'O+', fJob: 'Product manager', mJob: 'Doctor', obstetric: 'G0 P0 L0 A0', referral: 'Website enquiry' },
  { f: 'Bhavana', m: 'Suresh', last: 'Reddy', fAge: 33, mAge: 37, years: 3, type: 'Primary', dx: 'Assessment in progress', consultant: 0, regAgo: 9, city: 'Mumbai', fBlood: 'B+', mBlood: 'A+', fJob: 'Physiotherapist', mJob: 'Banker', obstetric: 'G0 P0 L0 A0', referral: 'Gynaecologist referral' },
  { f: 'Pallavi', m: 'Ashish', last: 'Bhosale', fAge: 37, mAge: 40, years: 6, type: 'Primary', dx: 'Diminished ovarian reserve; previous poor embryo development', consultant: 3, regAgo: 110, city: 'Mumbai', fBlood: 'O+', mBlood: 'B+', fJob: 'Bank manager', mJob: 'Civil contractor', obstetric: 'G0 P0 L0 A0', referral: 'Existing patient referral' },
  { f: 'Ruchi', m: 'Manoj', last: 'Agarwal', fAge: 33, mAge: 36, years: 5, type: 'Primary', dx: 'Tubal factor; OHSS risk – freeze-all strategy', consultant: 4, regAgo: 200, city: 'Mumbai', fBlood: 'A+', mBlood: 'O+', fJob: 'Interior designer', mJob: 'Exporter', obstetric: 'G0 P0 L0 A0', referral: 'Gynaecologist referral' },
  { f: 'Zoya', m: 'Faisal', last: 'Siddiqui', fAge: 31, mAge: 34, years: 4, type: 'Primary', dx: 'Male factor (moderate)', consultant: 3, regAgo: 380, city: 'Mumbai', fBlood: 'B+', mBlood: 'AB+', fJob: 'Pharmacist', mJob: 'Software architect', obstetric: 'G0 P0 L0 A0', referral: 'Website enquiry' },
  { f: 'Gauri', m: 'Sanket', last: 'Deshpande', fAge: 30, mAge: 32, years: 2, type: 'Primary', dx: 'Assessment pending – review visit missed', consultant: 4, regAgo: 25, city: 'Thane', fBlood: 'O-', mBlood: 'O+', fJob: 'Teacher', mJob: 'Police officer', obstetric: 'G0 P0 L0 A0', referral: 'Health camp' },
  { f: 'Kritika', m: 'Rahul', last: 'Saxena', fAge: 35, mAge: 37, years: 4, type: 'Primary', dx: 'Unexplained infertility', consultant: 3, regAgo: 50, city: 'Mumbai', fBlood: 'A-', mBlood: 'B+', fJob: 'Consultant', mJob: 'Airline pilot', obstetric: 'G0 P0 L0 A0', referral: 'Corporate tie-up (demo)' },
];

/* ---------- embryo development paths (embryologist-entered demo values) ---------- */
type EmbryoPath = 'top' | 'good' | 'late' | 'arrest3' | 'arrest5';

function observation(path: EmbryoPath, day: number): Omit<EmbryoDayObservation, 'date' | 'embryologistId'> | null {
  const table: Record<EmbryoPath, Record<number, [string, number | undefined, number | undefined, string | undefined, string]>> = {
    top: {
      1: ['Zygote (pronuclear)', undefined, undefined, undefined, '2PN, 2 polar bodies'],
      2: ['4-cell', 4, 5, 'Grade 1', 'Even blastomeres'],
      3: ['8-cell', 8, 5, 'Grade 1', 'Even, <10% fragmentation'],
      5: ['Expanded blastocyst', undefined, undefined, '4AA', 'Good ICM, cohesive TE'],
      6: ['Hatching blastocyst', undefined, undefined, '5AA', 'Hatching'],
    },
    good: {
      1: ['Zygote (pronuclear)', undefined, undefined, undefined, '2PN observed'],
      2: ['4-cell', 4, 10, 'Grade 2', 'Slightly uneven'],
      3: ['7-cell', 7, 10, 'Grade 2', '10–15% fragmentation'],
      5: ['Blastocyst', undefined, undefined, '3BB', 'Moderate ICM'],
      6: ['Expanded blastocyst', undefined, undefined, '4BB', 'Expanded'],
    },
    late: {
      1: ['Zygote (pronuclear)', undefined, undefined, undefined, '2PN observed'],
      2: ['2-cell', 2, 10, 'Grade 2', 'Slow cleavage'],
      3: ['6-cell', 6, 15, 'Grade 2', 'Moderate fragmentation'],
      5: ['Early blastocyst', undefined, undefined, '2BC', 'Cavitation started'],
      6: ['Blastocyst', undefined, undefined, '3BB', 'Reached blastocyst on Day 6'],
    },
    arrest3: {
      1: ['Zygote (pronuclear)', undefined, undefined, undefined, '2PN observed'],
      2: ['2-cell', 2, 25, 'Grade 3', 'Uneven, fragmented'],
      3: ['4-cell', 4, 35, 'Grade 3', 'Heavy fragmentation'],
      5: ['Arrested', undefined, undefined, undefined, 'No further cleavage since Day 3'],
      6: ['Arrested', undefined, undefined, undefined, 'Arrested'],
    },
    arrest5: {
      1: ['Zygote (pronuclear)', undefined, undefined, undefined, '2PN observed'],
      2: ['4-cell', 4, 10, 'Grade 2', 'Even'],
      3: ['6-cell', 6, 20, 'Grade 2', 'Moderate fragmentation'],
      5: ['Arrested', undefined, undefined, undefined, 'Compacted, no cavitation'],
      6: ['Arrested', undefined, undefined, undefined, 'Arrested'],
    },
  };
  const row = table[path][day];
  if (!row) return null;
  return { day, stage: row[0], cellCount: row[1], fragmentationPct: row[2], grade: row[3], observations: row[4] };
}

const OBS_DAYS = [1, 2, 3, 5, 6];

/* ==========================================================================
   Generator
   ========================================================================== */
export function generateDataset(today: string, seed = 20261208): Dataset {
  const rnd = mulberry32(seed);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)];
  const between = (a: number, b: number) => Math.round(a + rnd() * (b - a));
  const yy = today.slice(2, 4);
  const d = (offset: number) => addDays(today, offset);
  const ts = (offset: number, hhmm = '10:00') => istDateTime(d(offset), hhmm);

  const counters: Record<string, number> = {};
  const next = (key: string) => (counters[key] = (counters[key] ?? 0) + 1);

  const out: Dataset = {
    users: USERS,
    branches: BRANCHES.map((b, i) => ({ ...b, artCertificateValidTill: d(i === 0 ? 74 : 410) })),
    patients: [],
    couples: [],
    appointments: [],
    assessments: [],
    investigations: [],
    cycles: [],
    medications: [],
    monitoring: [],
    procedures: [],
    semenSamples: [],
    oocytes: [],
    embryos: [],
    cryoTanks: TANKS.map((t, i) => ({ ...t, lastLN2FillDate: d(-2 - i) })),
    cryoItems: [],
    cryoMovements: [],
    consentTypes: CONSENT_TYPES,
    consents: [],
    complianceTasks: [],
    packages: PACKAGES,
    invoices: [],
    payments: [],
    masters: MASTERS,
    audit: [],
    notifications: [],
    meta: [],
    hmis: [],
    documents: [],
    services: [],
    allocations: [],
    refunds: [],
    packageAssignments: [],
    packageUtilisation: [],
    estimates: [],
    witnessEvents: [],
    ln2Log: [],
    tankAlarms: [],
    tankMaintenance: [],
  };

  const audit = (at: string, userId: string, entity: string, entityId: string, action: string, summary: string) => {
    const user = USERS.find((x) => x.id === userId)!;
    out.audit.push({ id: `AUD-${pad(next('AUD'), 6)}`, at, userId, roleId: user.roleId, entity, entityId, action, summary });
  };

  /* ---------- Couples & patients ---------- */
  const coupleIds: string[] = [];
  COUPLES.forEach((c, i) => {
    const n = i + 1;
    const coupleId = `CPL-${yy}-${pad(n, 4)}`;
    const reg = d(-c.regAgo);
    const fId = `PAT-${pad(100 + n * 2 - 1, 6)}`;
    const mId = `PAT-${pad(100 + n * 2, 6)}`;
    const phoneBase = 90000 + n * 137;
    const created = istDateTime(reg, '10:30');
    const branchId = c.city === 'Pune' ? 'BR-PUN' : 'BR-MUM';
    const streetNo = 10 + n * 3;
    out.patients.push(
      {
        id: fId,
        uhid: `UHID-${yy}-${pad(n * 2 - 1, 5)}`,
        coupleId,
        sex: 'F',
        firstName: c.f,
        lastName: c.last,
        dob: addDays(today, -Math.round(c.fAge * 365.25) - between(10, 300)),
        phone: `+91 98${pad(phoneBase, 5).slice(0, 3)} ${pad(phoneBase * 7, 5).slice(0, 5)}`,
        email: `${c.f.toLowerCase()}.${c.last.toLowerCase()}@example.invalid`,
        address: `${streetNo}, Demo Residency, ${c.city}`,
        city: c.city,
        bloodGroup: c.fBlood,
        occupation: c.fJob,
        medicalHistory: c.dx.includes('Hypothyroid') ? 'Hypothyroidism – on treatment' : c.dx.includes('PCOS') ? 'PCOS' : 'No significant medical history',
        surgicalHistory: c.dx.includes('Endometriosis') ? 'Laparoscopy 2 years ago' : c.dx.includes('hydrosalpinx') ? 'Laparoscopic salpingectomy' : 'Nil',
        allergyHistory: n % 7 === 0 ? 'Sulfa drugs' : 'No known drug allergies',
        menstrualHistory: c.dx.includes('PCOS') ? 'Irregular, 35–60 day cycles' : 'Regular, 28–30 day cycles',
        obstetricHistory: c.obstetric,
        previousFertilityTreatment: c.dx.includes('IUI') ? '3 IUI cycles (outside centre)' : c.dx.includes('failed') ? '1 ICSI cycle at this centre' : 'Ovulation induction ×2',
        createdAt: created,
        updatedAt: created,
      },
      {
        id: mId,
        uhid: `UHID-${yy}-${pad(n * 2, 5)}`,
        coupleId,
        sex: 'M',
        firstName: c.m,
        lastName: c.last,
        dob: addDays(today, -Math.round(c.mAge * 365.25) - between(10, 300)),
        phone: `+91 97${pad(phoneBase, 5).slice(1, 4)} ${pad(phoneBase * 3, 5).slice(0, 5)}`,
        email: `${c.m.toLowerCase()}.${c.last.toLowerCase()}@example.invalid`,
        address: `${streetNo}, Demo Residency, ${c.city}`,
        city: c.city,
        bloodGroup: c.mBlood,
        occupation: c.mJob,
        medicalHistory: n % 5 === 0 ? 'Type 2 diabetes – controlled' : 'No significant medical history',
        surgicalHistory: c.dx.includes('Severe male') ? 'Varicocele repair' : 'Nil',
        allergyHistory: 'No known drug allergies',
        reproductiveHistory: c.dx.toLowerCase().includes('male factor') ? 'No children; reduced semen parameters on prior testing' : 'No children',
        previousSemenAnalysis: c.dx.toLowerCase().includes('severe male')
          ? 'Concentration 3 M/mL, progressive motility 12% (outside lab)'
          : c.dx.toLowerCase().includes('male factor')
            ? 'Concentration 11 M/mL, progressive motility 24% (outside lab)'
            : 'Within reference limits (outside lab)',
        createdAt: created,
        updatedAt: created,
      },
    );
    out.couples.push({
      id: coupleId,
      femaleId: fId,
      maleId: mId,
      marriageDate: addDays(reg, -365 * (c.years + 1) - between(0, 200)),
      relationshipNote: 'Married couple – documentation verified at registration (demo)',
      registeredOn: reg,
      consultantId: SPECIALIST_IDS[c.consultant],
      branchId,
      status: 'Under Assessment',
      infertilityYears: c.years,
      infertilityType: c.type,
      workingDiagnosis: c.dx,
      previousIvfCycles: c.dx.includes('failed') ? 1 : 0,
      currentPlan: '',
      referralSource: c.referral,
      createdAt: created,
      updatedAt: created,
    });
    coupleIds.push(coupleId);
    audit(created, RECEPTION_ID, 'Couple', coupleId, 'Registered', `Couple ${coupleId} registered with ${fId} and ${mId}`);

    /* Registration consultation appointment (past) */
    if (c.regAgo > 1) {
      out.appointments.push({
        id: `APT-${yy}-${pad(next('APT'), 5)}`,
        coupleId,
        patientId: fId,
        cycleId: null,
        type: 'Initial Consultation',
        date: reg,
        time: '11:00',
        durationMin: 30,
        doctorId: SPECIALIST_IDS[c.consultant],
        resource: 'Consultation Room A',
        status: 'Completed',
        remarks: 'First visit – history taken, investigations advised',
        createdAt: created,
      });
    }

    /* Baseline investigations (illustrative values) */
    if (c.regAgo > 2) {
      const lowReserve = c.dx.includes('ovarian reserve');
      const pcos = c.dx.includes('PCOS');
      const tests: [string, string, string, string][] = [
        ['AMH', (lowReserve ? 0.4 + rnd() * 0.5 : pcos ? 6 + rnd() * 3 : 1.6 + rnd() * 2).toFixed(2), 'ng/mL', '1.0 – 3.5 (illustrative)'],
        ['FSH', (lowReserve ? 11 + rnd() * 4 : 4 + rnd() * 4).toFixed(1), 'IU/L', '3 – 10 (illustrative)'],
        ['LH', (pcos ? 10 + rnd() * 4 : 3 + rnd() * 4).toFixed(1), 'IU/L', '2 – 10 (illustrative)'],
        ['E2', String(between(28, 62)), 'pg/mL', '25 – 75 baseline (illustrative)'],
        ['TSH', (c.dx.includes('Hypothyroid') ? 5.8 : 1 + rnd() * 1.4).toFixed(2), 'mIU/L', '0.4 – 2.5 (illustrative)'],
        ['PRL', String(between(9, 21)), 'ng/mL', '< 25 (illustrative)'],
        ['AFC', String(lowReserve ? between(3, 5) : pcos ? between(22, 30) : between(9, 16)), 'follicles', 'Centre-defined'],
      ];
      tests.forEach(([test, value, unit, range]) =>
        out.investigations.push({
          id: `LAB-${yy}-${pad(next('LAB'), 5)}`,
          coupleId,
          patientId: fId,
          cycleId: null,
          test,
          value,
          unit,
          referenceRange: range,
          date: addDays(reg, test === 'AFC' ? 0 : 2),
          status: 'Reviewed',
          source: test === 'AFC' ? 'In-house (mock LIS)' : n % 3 === 0 ? 'External report' : 'In-house (mock LIS)',
        }),
      );

      /* Diagnostic semen analysis */
      const severe = c.dx.toLowerCase().includes('severe male');
      const male = c.dx.toLowerCase().includes('male factor');
      out.semenSamples.push({
        id: `SMP-${yy}-${pad(next('SMP'), 4)}`,
        coupleId,
        patientId: mId,
        cycleId: null,
        purpose: 'Diagnostic analysis',
        collectedAt: istDateTime(addDays(reg, 2), '09:15'),
        collectionMethod: 'Masturbation (on-site)',
        abstinenceDays: between(2, 5),
        condition: 'Complete sample, liquefied in 30 min',
        volumeMl: +(1.8 + rnd() * 2).toFixed(1),
        concentrationMillionPerMl: severe ? between(2, 5) : male ? between(8, 14) : between(25, 70),
        progressiveMotilityPct: severe ? between(8, 15) : male ? between(20, 29) : between(35, 55),
        normalFormsPct: severe ? 2 : male ? 3 : between(4, 9),
        technicianId: ANDROLOGIST_ID,
        completedAt: istDateTime(addDays(reg, 2), '11:00'),
        status: 'Analysed',
        remarks: 'Analysed per centre SOP (demo). Interpretation by clinician.',
      });

      /* Clinical assessments: female & male */
      const draft = n === 20;
      out.assessments.push(
        {
          id: `ASM-${yy}-${pad(next('ASM'), 4)}`,
          coupleId,
          patientId: fId,
          kind: 'female',
          date: addDays(reg, 3),
          authorId: SPECIALIST_IDS[c.consultant],
          state: draft ? 'Draft' : 'Final',
          findings: {
            infertilityDuration: `${c.years} years (${c.type.toLowerCase()})`,
            menstrualHistory: c.dx.includes('PCOS') ? 'Oligomenorrhoea' : 'Regular cycles',
            obstetricHistory: c.obstetric,
            examination: 'BMI within documented range; general examination unremarkable (demo)',
            ultrasound: c.dx.includes('PCOS') ? 'Polycystic ovarian morphology' : 'Uterus normal; ovaries normal size',
          },
          diagnosis: draft ? '' : c.dx,
          plan: draft ? '' : 'Plan discussed with couple; documented by treating specialist.',
          finalisedAt: draft ? undefined : istDateTime(addDays(reg, 3), '17:00'),
        },
        {
          id: `ASM-${yy}-${pad(next('ASM'), 4)}`,
          coupleId,
          patientId: mId,
          kind: 'male',
          date: addDays(reg, 3),
          authorId: SPECIALIST_IDS[c.consultant],
          state: draft ? 'Draft' : 'Final',
          findings: {
            reproductiveHistory: 'No previous paternity',
            examination: 'Secondary sexual characters normal (demo)',
            semenSummary: severe ? 'Severe OATS' : male ? 'Oligoasthenozoospermia' : 'Within reference limits',
          },
          diagnosis: draft ? '' : male ? 'Male factor' : 'No male factor identified',
          plan: draft ? '' : male ? 'ICSI advised by specialist' : 'No andrology intervention',
          finalisedAt: draft ? undefined : istDateTime(addDays(reg, 3), '17:10'),
        },
      );
    }

    /* General ART consent */
    const consentPending = n === 19 || n === 20;
    out.consents.push({
      id: `CNS-${yy}-${pad(next('CNS'), 4)}`,
      consentTypeId: 'CT-GEN',
      coupleId,
      cycleId: null,
      procedureId: null,
      status: consentPending ? 'Pending' : 'Verified',
      signedOn: consentPending ? null : reg,
      signatories: consentPending ? [] : [`${c.f} ${c.last}`, `${c.m} ${c.last}`],
      witnessName: consentPending ? '' : 'Ms. Pooja Shetty',
      documentName: consentPending ? null : `${coupleId}_general_consent_DEMO.pdf`,
      verifiedById: consentPending ? null : SPECIALIST_IDS[c.consultant],
      verifiedOn: consentPending ? null : reg,
      expiresOn: consentPending ? null : addDays(reg, 365),
    });
  });

  const coupleById = (id: string) => out.couples.find((c) => c.id === id)!;

  /* ---------- Cycle builder ---------- */
  interface CycleSpec {
    couple: number; // 1-based
    type: CycleType;
    status: CycleStatus;
    start: number; // offset from today
    current: StageKey;
    protocol: string;
    scenario?: string;
    notes?: string;
    cancelReason?: string;
    /** OPU settings for IVF/ICSI */
    oocytes?: OocyteMaturity[];
    fertResults?: ('2PN' | '1PN' | '3PN' | '0PN' | 'Degenerated')[]; // for inseminated MII
    paths?: EmbryoPath[];
    transferCount?: number; // fresh transfer
    freezeAll?: boolean;
    outcome?: TreatmentCycle['outcome'];
    holdReason?: string;
    linkFrom?: string; // FET source cycle key
    vitrifyOocytes?: number;
    thawFail?: boolean; // first thawed embryo does not survive
  }

  const MII = (n: number): OocyteMaturity[] => Array(n).fill('MII');

  const specs: Record<string, CycleSpec> = {
    /* --- historical / completed --- */
    X3: { couple: 2, type: 'IVF', status: 'Cancelled', start: -150, current: 'stimulation', protocol: 'GnRH antagonist protocol', scenario: 'Cycle cancellation', cancelReason: 'Cancelled at couple’s request for personal reasons before stimulation completed. Documented by consultant.' },
    D1: { couple: 9, type: 'ICSI', status: 'Completed', start: -120, current: 'transfer', protocol: 'GnRH antagonist protocol', scenario: 'Embryo freezing without fresh transfer', freezeAll: true, oocytes: [...MII(12), 'MI', 'GV', 'Degenerated'], fertResults: ['2PN', '2PN', '2PN', '2PN', '2PN', '2PN', '2PN', '2PN', '2PN', '0PN'], paths: ['top', 'good', 'good', 'late', 'arrest3', 'arrest5', 'arrest3', 'arrest5', 'arrest5'], vitrifyOocytes: 2, notes: 'Freeze-all strategy documented by treating specialist due to OHSS risk. No fresh transfer performed.' },
    D2: { couple: 12, type: 'IVF', status: 'Completed', start: -95, current: 'followup', protocol: 'GnRH antagonist protocol', oocytes: [...MII(9), 'MI', 'GV'], fertResults: ['2PN', '2PN', '2PN', '2PN', '2PN', '2PN', '0PN', '3PN', '1PN'], paths: ['top', 'good', 'good', 'late', 'arrest3', 'arrest5'], transferCount: 1, outcome: { betaHcgDate: d(-95 + 14 + 5 + 14), betaHcgValue: 312, betaHcgResult: 'Positive', clinicalPregnancy: 'Confirmed', ongoingPregnancy: 'Pending', liveBirth: 'Not applicable', outcomeNote: 'Clinical pregnancy confirmed on ultrasound; ongoing-pregnancy review pending. No outcome is assumed.' } },
    D3: { couple: 13, type: 'ICSI', status: 'Completed', start: -80, current: 'followup', protocol: 'Long GnRH agonist protocol', oocytes: [...MII(6), 'MI'], fertResults: ['2PN', '2PN', '2PN', '2PN', '0PN', 'Degenerated'], paths: ['top', 'good', 'arrest3', 'arrest5'], transferCount: 1, outcome: { betaHcgDate: d(-80 + 14 + 5 + 14), betaHcgValue: 2, betaHcgResult: 'Negative', clinicalPregnancy: 'Not confirmed', ongoingPregnancy: 'Not applicable', liveBirth: 'Not applicable' } },
    D4: { couple: 14, type: 'IUI', status: 'Completed', start: -62, current: 'followup', protocol: 'Ovulation induction (IUI)', outcome: { betaHcgDate: d(-62 + 11 + 14), betaHcgValue: 1, betaHcgResult: 'Negative', clinicalPregnancy: 'Not confirmed', ongoingPregnancy: 'Not applicable', liveBirth: 'Not applicable' } },
    D5: { couple: 13, type: 'FET', status: 'Completed', start: -35, current: 'followup', protocol: 'Hormone-replacement endometrial preparation (FET)', scenario: 'Frozen embryo transfer in a subsequent cycle', linkFrom: 'D3', outcome: { betaHcgDate: d(-35 + 16 + 14), betaHcgValue: 186, betaHcgResult: 'Positive', clinicalPregnancy: 'Pending', ongoingPregnancy: 'Not applicable', liveBirth: 'Not applicable', outcomeNote: 'Positive beta-hCG only. Clinical pregnancy is confirmed separately by ultrasound.' } },
    D6: { couple: 16, type: 'ICSI', status: 'Completed', start: -100, current: 'fertilisation', protocol: 'GnRH antagonist protocol', scenario: 'Failed fertilisation', oocytes: [...MII(5), 'MI'], fertResults: ['0PN', '0PN', '1PN', 'Degenerated', '0PN'], paths: [], notes: 'No normally fertilised oocytes. Cycle closed after counselling; documented by treating specialist.' },
    X1: { couple: 17, type: 'IVF', status: 'Cancelled', start: -40, current: 'monitoring', protocol: 'GnRH antagonist protocol', scenario: 'Cycle cancellation', cancelReason: 'Poor ovarian response on Day 8 scan – cancellation decision documented by consultant after counselling.' },
    X2: { couple: 18, type: 'ICSI', status: 'Cancelled', start: -30, current: 'fertilisation', protocol: 'Mild stimulation protocol', scenario: 'No mature oocytes', oocytes: ['GV', 'GV', 'MI'], fertResults: [], paths: [], cancelReason: 'OPU retrieved 3 oocytes, none mature (GV ×2, MI ×1). No insemination possible. Documented by embryologist and consultant.' },
    /* --- active --- */
    A1: { couple: 1, type: 'ICSI', status: 'Active', start: -3, current: 'stimulation', protocol: 'GnRH antagonist protocol' },
    A2: { couple: 2, type: 'IVF', status: 'Active', start: -7, current: 'monitoring', protocol: 'GnRH antagonist protocol' },
    A3: { couple: 3, type: 'ICSI', status: 'Active', start: -10, current: 'monitoring', protocol: 'GnRH antagonist protocol' },
    A4: { couple: 4, type: 'ICSI', status: 'Active', start: -12, current: 'trigger', protocol: 'Long GnRH agonist protocol' },
    A5: { couple: 5, type: 'IVF', status: 'Active', start: -17, current: 'development', protocol: 'GnRH antagonist protocol', oocytes: [...MII(8), 'MI', 'GV'], fertResults: ['2PN', '2PN', '2PN', '2PN', '2PN', '2PN', '1PN', '0PN'], paths: ['top', 'good', 'good', 'late', 'arrest3', 'arrest5'] },
    A6: { couple: 6, type: 'ICSI', status: 'Active', start: -19, current: 'selection', protocol: 'GnRH antagonist protocol', oocytes: [...MII(10), 'MI', 'Degenerated'], fertResults: ['2PN', '2PN', '2PN', '2PN', '2PN', '2PN', '2PN', '2PN', '0PN', '3PN'], paths: ['top', 'top', 'good', 'good', 'late', 'arrest3', 'arrest5', 'arrest5'] },
    A7: { couple: 7, type: 'ICSI', status: 'Active', start: -15, current: 'fertilisation', protocol: 'GnRH antagonist protocol', oocytes: [...MII(7), 'MI', 'GV'], fertResults: [], paths: [] },
    A8: { couple: 8, type: 'IUI', status: 'Active', start: -9, current: 'monitoring', protocol: 'Ovulation induction (IUI)' },
    A9: { couple: 9, type: 'FET', status: 'Active', start: -10, current: 'endometrial_prep', protocol: 'Hormone-replacement endometrial preparation (FET)', scenario: 'Frozen embryo transfer in a subsequent cycle', linkFrom: 'D1' },
    A10: { couple: 10, type: 'ICSI', status: 'Active', start: -29, current: 'followup', protocol: 'GnRH antagonist protocol', oocytes: [...MII(7), 'GV'], fertResults: ['2PN', '2PN', '2PN', '2PN', '2PN', '0PN', '1PN'], paths: ['top', 'good', 'good', 'arrest3', 'arrest5'], transferCount: 1, outcome: { betaHcgResult: 'Pending', clinicalPregnancy: 'Pending' } },
    A11: { couple: 11, type: 'IVF', status: 'Active', start: -14, current: 'opu', protocol: 'GnRH antagonist protocol' },
    /* --- on hold / planned --- */
    H1: { couple: 15, type: 'ICSI', status: 'On Hold', start: -12, current: 'protocol', protocol: 'GnRH antagonist protocol', holdReason: 'On hold – awaiting thyroid optimisation before stimulation (clinician decision).' },
    N1: { couple: 21, type: 'ICSI', status: 'Completed', start: -60, current: 'selection', protocol: 'GnRH antagonist protocol', scenario: 'No suitable embryo', oocytes: [...MII(6), 'MI', 'GV'], fertResults: ['2PN', '2PN', '2PN', '2PN', '2PN', '0PN'], paths: ['arrest3', 'arrest5', 'arrest3', 'arrest5', 'arrest3'], notes: 'No embryo was considered suitable for transfer or freezing (embryologist assessment, authorised). Consultant review and counselling documented. No artificial transfer was created.' },
    T1: { couple: 22, type: 'ICSI', status: 'Completed', start: -150, current: 'transfer', protocol: 'GnRH antagonist protocol', scenario: 'Embryo cryopreservation (freeze-all)', freezeAll: true, oocytes: [...MII(8), 'MI'], fertResults: ['2PN', '2PN', '2PN', '2PN', '2PN', '0PN', '1PN', '2PN'], paths: ['top', 'good', 'late', 'arrest3', 'arrest5', 'good'], notes: 'Freeze-all documented by treating specialist due to OHSS risk.' },
    P2: { couple: 23, type: 'IVF', status: 'Completed', start: -330, current: 'followup', protocol: 'GnRH antagonist protocol', scenario: 'Pregnancy follow-up (milestones recorded separately)', oocytes: [...MII(8), 'MI', 'GV'], fertResults: ['2PN', '2PN', '2PN', '2PN', '2PN', '0PN', '1PN', '3PN'], paths: ['top', 'good', 'good', 'arrest3', 'arrest5'], transferCount: 1, outcome: { betaHcgDate: d(-330 + 14 + 5 + 14), betaHcgValue: 268, betaHcgResult: 'Positive', clinicalPregnancy: 'Confirmed', ongoingPregnancy: 'Confirmed', liveBirth: 'Recorded', outcomeNote: 'Each milestone was recorded from its own documentation (fictional).' } },
    I2: { couple: 8, type: 'IUI', status: 'Completed', start: -75, current: 'followup', protocol: 'Ovulation induction (IUI)', outcome: { betaHcgDate: d(-75 + 11 + 14), betaHcgValue: 1, betaHcgResult: 'Negative', clinicalPregnancy: 'Not confirmed', ongoingPregnancy: 'Not applicable', liveBirth: 'Not applicable' } },
    C2: { couple: 25, type: 'ICSI', status: 'Cancelled', start: -16, current: 'trigger', protocol: 'GnRH antagonist protocol', scenario: 'Cancelled procedure & package refund', cancelReason: 'Premature LH rise on Day 13 scan; OPU cancelled after consultant review and counselling. Partial package refund processed per centre policy (demo).' },
    T2: { couple: 22, type: 'FET', status: 'Active', start: -18, current: 'followup', protocol: 'Hormone-replacement endometrial preparation (FET)', scenario: 'Embryo thawing exception', linkFrom: 'T1', thawFail: true, outcome: { betaHcgResult: 'Pending', clinicalPregnancy: 'Pending', ongoingPregnancy: 'Not applicable', liveBirth: 'Not applicable' } },
    U1: { couple: 3, type: 'IUI', status: 'Completed', start: -150, current: 'followup', protocol: 'Ovulation induction (IUI)', notes: 'Earlier IUI attempt before moving to ICSI.', outcome: { betaHcgResult: 'Negative', clinicalPregnancy: 'Not confirmed', ongoingPregnancy: 'Not applicable', liveBirth: 'Not applicable' } },
    U2: { couple: 5, type: 'IUI', status: 'Completed', start: -170, current: 'followup', protocol: 'Ovulation induction (IUI)', notes: 'Earlier IUI attempt.', outcome: { betaHcgResult: 'Negative', clinicalPregnancy: 'Not confirmed', ongoingPregnancy: 'Not applicable', liveBirth: 'Not applicable' } },
    U3: { couple: 11, type: 'IUI', status: 'Completed', start: -120, current: 'followup', protocol: 'Ovulation induction (IUI)', notes: 'Earlier IUI attempt.', outcome: { betaHcgResult: 'Negative', clinicalPregnancy: 'Not confirmed', ongoingPregnancy: 'Not applicable', liveBirth: 'Not applicable' } },
    U4: { couple: 18, type: 'IUI', status: 'Completed', start: -100, current: 'followup', protocol: 'Ovulation induction (IUI)', notes: 'Earlier IUI attempt.', outcome: { betaHcgResult: 'Negative', clinicalPregnancy: 'Not confirmed', ongoingPregnancy: 'Not applicable', liveBirth: 'Not applicable' } },
    P1: { couple: 16, type: 'ICSI', status: 'Planned', start: 5, current: 'initiated', protocol: 'GnRH antagonist protocol', notes: 'Second attempt planned after failed fertilisation; consider sperm selection techniques per specialist (demo).' },
  };

  const order = ['X3', 'D1', 'D6', 'D2', 'D3', 'D4', 'X1', 'D5', 'X2', 'H1', 'A10', 'A6', 'A5', 'A7', 'A11', 'A4', 'A3', 'A9', 'A2', 'A8', 'A1', 'P1', 'N1', 'T1', 'P2', 'I2', 'C2', 'T2', 'U1', 'U2', 'U3', 'U4'];
  const cycleIdByKey: Record<string, string> = {};
  const embryosByKey: Record<string, Embryo[]> = {};
  const tankPositions: Record<string, CryostorageLocation[]> = {};
  let tankCursorA = 0;
  let tankCursorB = 0;
  const nextLocation = (material: 'Embryo' | 'Oocyte' | 'Sperm'): CryostorageLocation => {
    const tank = material === 'Embryo' ? TANKS[0] : TANKS[1];
    const idx = material === 'Embryo' ? tankCursorA++ : tankCursorB++;
    const perCan = tank.gobletsPerCanister * tank.positionsPerGoblet;
    // spread across canisters so the tank map looks realistic
    const slot = (idx * 3) % (tank.canisters * perCan);
    const canister = Math.floor(slot / perCan) + 1;
    const goblet = Math.floor((slot % perCan) / tank.positionsPerGoblet) + 1;
    const position = (slot % tank.positionsPerGoblet) + 1;
    const loc = { tankId: tank.id, canister, goblet, position };
    (tankPositions[tank.id] ??= []).push(loc);
    return loc;
  };

  const addCryo = (
    material: 'Embryo' | 'Oocyte' | 'Sperm',
    ids: string[],
    couple: Couple,
    patientId: string,
    cycleId: string | null,
    date: string,
    byUserId: string,
  ): CryoItem => {
    const item: CryoItem = {
      id: `CRY-${yy}-${pad(next('CRY'), 4)}`,
      materialType: material,
      materialIds: ids,
      coupleId: couple.id,
      patientId,
      cycleId,
      device: material === 'Sperm' ? 'Vial' : material === 'Oocyte' ? 'Cryotop' : 'Cryotop',
      location: nextLocation(material),
      frozenOn: date,
      frozenById: byUserId,
      status: 'Stored',
      storageValidTill: addDays(date, 365),
    };
    out.cryoItems.push(item);
    out.cryoMovements.push({
      id: `MOV-${yy}-${pad(next('MOV'), 5)}`,
      itemId: item.id,
      action: 'Freeze',
      at: istDateTime(date, '13:30'),
      to: item.location,
      byUserId,
      witnessId: EMBRYOLOGIST_IDS[1],
      authorisedById: EMBRYOLOGIST_IDS[0],
      reason: `${material} vitrification – consent CT-CRYO verified`,
    });
    audit(istDateTime(date, '13:35'), byUserId, 'CryoItem', item.id, 'Stored', `${material} stored at ${item.location.tankId}/C${item.location.canister}/G${item.location.goblet}/P${item.location.position}`);
    return item;
  };

  order.forEach((key) => {
    const s = specs[key];
    const couple = coupleById(coupleIds[s.couple - 1]);
    const cdef = COUPLES[s.couple - 1];
    const consultant = couple.consultantId;
    const nurse = NURSE_IDS[s.couple % NURSE_IDS.length];
    const embryologist = EMBRYOLOGIST_IDS[s.couple % 3];
    const cycleNo = next('CYC');
    const cycleId = `CYC-${yy}-${pad(cycleNo, 4)}`;
    cycleIdByKey[key] = cycleId;
    const start = d(s.start);
    const isLab = s.type === 'IVF' || s.type === 'ICSI';

    // key dates
    const stimStart = addDays(start, 1);
    const triggerDate = s.type === 'IUI' ? addDays(start, 10) : addDays(start, 12);
    const opuDate = addDays(start, 14);
    const iuiDate = addDays(start, 11);
    const transferDate = s.type === 'FET' ? addDays(start, 16) : addDays(opuDate, 5);
    const betaDate = addDays(s.type === 'IUI' ? iuiDate : transferDate, 14);
    const stageDate: Partial<Record<StageKey, string>> = {
      initiated: start,
      protocol: start,
      stimulation: stimStart,
      monitoring: addDays(start, 6),
      trigger: triggerDate,
      opu: opuDate,
      fertilisation: opuDate,
      development: addDays(opuDate, 1),
      selection: addDays(opuDate, 5),
      transfer: transferDate,
      followup: betaDate,
      endometrial_prep: addDays(start, 1),
      thaw: transferDate,
      iui: iuiDate,
    };

    /* ---- stages ---- */
    const tpl = STAGE_TEMPLATES[s.type];
    const curIdx = tpl.findIndex((t) => t.key === s.current);
    const responsible = (dept: string) =>
      dept === 'Nursing' ? nurse : dept === 'Embryology Laboratory' ? embryologist : consultant;
    const pendingFor: Partial<Record<StageKey, string[]>> = {
      initiated: ['Verify treatment consent'],
      protocol: ['Assign protocol and medication plan'],
      stimulation: ['Record daily injections', 'Baseline scan review'],
      monitoring: ['Next follicular scan', 'Consultant review of latest scan'],
      trigger: ['Clinician to document trigger decision', 'Schedule OPU'],
      opu: ['Complete OPU procedure note', 'Hand over oocytes to embryology'],
      fertilisation: ['Fertilisation check (Day 1)'],
      development: ['Record day-wise embryo observations'],
      selection: ['Embryo grading review', 'Clinician–embryologist transfer/freeze decision'],
      transfer: ['Verify ET consent', 'Record transfer'],
      followup: ['Serum beta-hCG', 'Record outcome'],
      endometrial_prep: ['Oestrogen administration', 'Endometrial scan'],
      thaw: ['Thaw embryo and assess survival'],
      iui: ['Sperm preparation', 'Record IUI'],
    };
    const completedCycle = s.status === 'Completed';
    const stages: CycleStage[] = tpl.map((t, i) => {
      let status: CycleStage['status'];
      if (completedCycle) {
        status = i <= curIdx ? 'Completed' : 'Cancelled';
      } else if (i < curIdx) status = 'Completed';
      else if (i === curIdx) status = s.status === 'Cancelled' ? 'Cancelled' : s.status === 'On Hold' ? 'On Hold' : s.status === 'Planned' ? 'Pending' : 'In Progress';
      else status = s.status === 'Cancelled' ? 'Cancelled' : i === curIdx + 1 && s.status === 'Active' ? 'Pending' : 'Not Started';
      const date = status === 'Completed' || status === 'In Progress' ? (stageDate[t.key] ?? null) : null;
      let pending: string[] = [];
      if (status === 'In Progress' || status === 'Pending' || status === 'On Hold') pending = pendingFor[t.key] ?? [];
      if (status === 'Cancelled') pending = completedCycle ? ['Not applicable – pathway ended earlier'] : ['Not applicable – cycle cancelled'];
      // A completed transfer stage in a freeze-all cycle documents vitrification, not transfer
      const documentation = s.freezeAll && t.key === 'transfer' ? ['All usable embryos vitrified – no fresh transfer (clinician decision)'] : t.documentation;
      return {
        key: t.key,
        label: t.label,
        department: t.department,
        status,
        date,
        responsibleUserId: status === 'Not Started' ? null : responsible(t.department),
        pending,
        documentation,
      };
    });
    if (s.freezeAll) {
      const f = stages.find((x) => x.key === 'followup');
      if (f) {
        f.status = 'Cancelled';
        f.pending = ['Not applicable – no fresh transfer; FET planned separately'];
        f.date = null;
      }
    }

    const cycle: TreatmentCycle = {
      id: cycleId,
      coupleId: couple.id,
      femaleId: couple.femaleId,
      maleId: couple.maleId,
      consultantId: consultant,
      branchId: couple.branchId,
      type: s.type,
      embryoSource: s.type === 'FET' ? 'Frozen' : isLab ? 'Fresh' : 'Not applicable',
      protocol: s.protocol,
      startDate: start,
      lmpDate: addDays(start, -1),
      status: s.status,
      currentStage: s.current,
      stages,
      cancelReason: s.cancelReason ?? s.holdReason,
      outcome: s.outcome,
      notes: s.notes ?? '',
      scenario: s.scenario,
      linkedFromCycleId: s.linkFrom ? cycleIdByKey[s.linkFrom] : undefined,
      createdAt: istDateTime(start, '10:00'),
      updatedAt: istDateTime(s.start > 0 ? today : d(Math.min(0, s.start + 1)), '10:00'),
    };
    out.cycles.push(cycle);
    audit(cycle.createdAt, consultant, 'TreatmentCycle', cycleId, 'Created', `${s.type} cycle ${cycleId} initiated for ${couple.id}`);

    const reached = (k: StageKey) => {
      const i = tpl.findIndex((t) => t.key === k);
      return i >= 0 && i <= curIdx;
    };

    /* ---- cycle consent ---- */
    if (isLab) {
      out.consents.push({
        id: `CNS-${yy}-${pad(next('CNS'), 4)}`,
        consentTypeId: 'CT-IVF',
        coupleId: couple.id,
        cycleId,
        procedureId: null,
        status: s.status === 'Planned' ? 'Pending' : 'Verified',
        signedOn: s.status === 'Planned' ? null : start,
        signatories: s.status === 'Planned' ? [] : [`${cdef.f} ${cdef.last}`, `${cdef.m} ${cdef.last}`],
        witnessName: s.status === 'Planned' ? '' : 'Sr. Priya Fernandes',
        documentName: s.status === 'Planned' ? null : `${cycleId}_treatment_consent_DEMO.pdf`,
        verifiedById: s.status === 'Planned' ? null : consultant,
        verifiedOn: s.status === 'Planned' ? null : start,
        expiresOn: null,
      });
    }

    /* ---- medications ---- */
    if (reached('stimulation') || reached('endometrial_prep')) {
      const meds: Omit<MedicationOrder, 'id' | 'administrations' | 'status'>[] = [];
      const stimEnd = s.status === 'Cancelled' ? d(Math.min(s.start + 8, 0)) : addDays(triggerDate, -1);
      const base = { cycleId, coupleId: couple.id, patientId: couple.femaleId, prescriberId: consultant, remarks: 'Dose entered by prescribing clinician (illustrative demo value).' };
      if (s.type === 'FET') {
        meds.push({ ...base, drug: 'Estradiol valerate tablets', category: 'Oestrogen (endometrial preparation)', dose: '2 mg', route: 'Oral', frequency: 'Three times daily', startDate: addDays(start, 1), endDate: addDays(start, 30) });
        meds.push({ ...base, drug: 'Micronised progesterone', category: 'Luteal phase support', dose: '400 mg', route: 'Vaginal', frequency: 'Twice daily', startDate: addDays(start, 11), endDate: addDays(start, 40) });
      } else if (s.type === 'IUI') {
        meds.push({ ...base, drug: 'Letrozole', category: 'Oral ovulation induction', dose: '5 mg', route: 'Oral', frequency: 'Once daily', startDate: addDays(start, 2), endDate: addDays(start, 6) });
        meds.push({ ...base, drug: 'Recombinant hCG trigger', category: 'Trigger', dose: '250 mcg', route: 'Subcutaneous', frequency: 'Single dose (time set by clinician)', startDate: triggerDate, endDate: triggerDate });
      } else {
        meds.push({ ...base, drug: 'Recombinant FSH', category: 'Gonadotropin', dose: cdef.dx.includes('reserve') ? '300 IU' : cdef.dx.includes('PCOS') ? '150 IU' : '225 IU', route: 'Subcutaneous', frequency: 'Once daily (evening)', startDate: stimStart, endDate: stimEnd });
        if (s.protocol.includes('antagonist')) meds.push({ ...base, drug: 'GnRH antagonist', category: 'GnRH antagonist', dose: '0.25 mg', route: 'Subcutaneous', frequency: 'Once daily (morning)', startDate: addDays(start, 6), endDate: stimEnd });
        if (s.protocol.includes('Long')) meds.push({ ...base, drug: 'GnRH agonist (downregulation)', category: 'GnRH agonist', dose: '0.1 mg', route: 'Subcutaneous', frequency: 'Once daily', startDate: addDays(start, -20), endDate: stimEnd });
        if (reached('trigger')) meds.push({ ...base, drug: cdef.dx.includes('OHSS') ? 'GnRH agonist trigger' : 'Recombinant hCG trigger', category: 'Trigger', dose: cdef.dx.includes('OHSS') ? '0.2 mg' : '250 mcg', route: 'Subcutaneous', frequency: 'Single dose (time set by clinician)', startDate: triggerDate, endDate: triggerDate });
        if (reached('transfer') && !s.freezeAll) meds.push({ ...base, drug: 'Micronised progesterone', category: 'Luteal phase support', dose: '400 mg', route: 'Vaginal', frequency: 'Twice daily', startDate: opuDate, endDate: addDays(opuDate, 30) });
      }
      meds.forEach((mm, i) => {
        const id = `MED-${yy}-${pad(next('MED'), 5)}`;
        let status: MedicationOrder['status'];
        if (s.status === 'Cancelled') status = 'Discontinued';
        else if (mm.startDate > today) status = 'Upcoming';
        else if (mm.endDate < today) status = 'Completed';
        else status = s.status === 'Completed' ? 'Completed' : 'Active';
        if (s.status === 'Completed' && mm.endDate >= today) status = 'Active';
        // build administration record up to today
        const admins: MedicationOrder['administrations'] = [];
        const last = mm.endDate < today ? mm.endDate : today;
        const days = Math.max(0, diffDays(last, mm.startDate)) + 1;
        if (mm.startDate <= today && status !== 'Upcoming') {
          for (let k = 0; k < Math.min(days, 40); k++) {
            const date = addDays(mm.startDate, k);
            const isToday = date === today;
            const missed = key === 'A2' && i === 0 && date === d(-2);
            admins.push({
              id: `${id}-A${pad(k + 1, 2)}`,
              date,
              time: mm.frequency.includes('morning') ? '08:00' : mm.frequency.includes('evening') ? '19:00' : '09:00',
              status: isToday ? 'Pending' : missed ? 'Missed' : mm.route === 'Subcutaneous' && k % 3 !== 0 ? 'Given' : 'Self-administered',
              byUserId: isToday || missed ? null : nurse,
              note: missed ? 'Patient reported dose missed – informed consultant' : undefined,
            });
          }
          if (status === 'Discontinued') admins.splice(8);
        }
        out.medications.push({ ...mm, id, status, administrations: admins });
      });
    }

    /* ---- follicular / endometrial monitoring ---- */
    if (reached('monitoring')) {
      const visitDays = s.type === 'FET' ? [8, 12] : s.type === 'IUI' ? [6, 8, 10] : [6, 8, 10, 12];
      const poor = key === 'X1';
      const pcos = cdef.dx.includes('PCOS');
      const leftN = poor ? 2 : pcos ? 8 : between(4, 6);
      const rightN = poor ? 1 : pcos ? 7 : between(3, 6);
      const seedsL = Array.from({ length: leftN }, () => 6 + rnd() * 4);
      const seedsR = Array.from({ length: rightN }, () => 6 + rnd() * 4);
      visitDays.forEach((vd, vi) => {
        const date = addDays(start, vd);
        if (date > today) return;
        if (key === 'X1' && vd > 8) return;
        const growth = (base: number) => +(base + (vd - 6) * (poor ? 0.7 : 1.55 + rnd() * 0.4)).toFixed(1);
        const isLatest = visitDays.filter((x) => addDays(start, x) <= today).length - 1 === vi;
        const pendingReview = isLatest && (key === 'A3' || key === 'A2') && date === today;
        out.monitoring.push({
          id: `MON-${yy}-${pad(next('MON'), 5)}`,
          cycleId,
          coupleId: couple.id,
          patientId: couple.femaleId,
          date,
          cycleDay: vd + 1,
          leftFollicles: s.type === 'FET' ? [] : seedsL.map(growth).sort((a, b) => b - a),
          rightFollicles: s.type === 'FET' ? [] : seedsR.map(growth).sort((a, b) => b - a),
          endometriumMm: +(6 + vd * 0.32 + rnd() * 0.8).toFixed(1),
          estradiol: s.type === 'FET' ? undefined : Math.round((poor ? 60 : 120) * Math.pow(1.6, vi + 1) * (leftN + rightN) / 8),
          lh: +(2 + rnd() * 3).toFixed(1),
          progesterone: +(0.4 + rnd() * 0.5).toFixed(2),
          remarks: s.type === 'FET' ? 'Trilaminar endometrium noted' : poor && vd === 8 ? 'Few follicles responding' : 'Multifollicular response',
          recordedById: consultant,
          reviewStatus: pendingReview ? 'Pending Review' : 'Reviewed',
          reviewedById: pendingReview ? undefined : consultant,
          clinicianDecision: pendingReview
            ? undefined
            : poor && vd === 8
              ? 'Cycle cancellation discussed and documented by consultant.'
              : 'Reviewed by consultant – plan documented in cycle notes.',
        });
        out.appointments.push({
          id: `APT-${yy}-${pad(next('APT'), 5)}`,
          coupleId: couple.id,
          patientId: couple.femaleId,
          cycleId,
          type: 'Follicular Monitoring',
          date,
          time: pick(['08:30', '09:00', '09:30', '10:00']),
          durationMin: 20,
          doctorId: consultant,
          resource: pick(['Ultrasound Room 1', 'Ultrasound Room 2']),
          status: date === today ? (pendingReview ? 'Arrived' : 'Completed') : 'Completed',
          remarks: s.type === 'FET' ? 'Endometrial scan' : `Stimulation day ${vd}`,
          createdAt: istDateTime(addDays(date, -2), '12:00'),
        });
      });
    }
    // Upcoming monitoring appointments for active stim cycles
    if (s.status === 'Active' && (key === 'A1' || key === 'A2' || key === 'A3' || key === 'A8' || key === 'A9')) {
      const offsets = key === 'A1' ? [0, 3] : key === 'A9' ? [2] : [2];
      offsets.forEach((off) => {
        const date = d(off);
        if (out.appointments.some((a) => a.cycleId === cycleId && a.date === date)) return;
        out.appointments.push({
          id: `APT-${yy}-${pad(next('APT'), 5)}`,
          coupleId: couple.id,
          patientId: couple.femaleId,
          cycleId,
          type: key === 'A1' && off === 0 ? 'Ultrasound' : 'Follicular Monitoring',
          date,
          time: key === 'A1' ? '11:30' : '09:15',
          durationMin: 20,
          doctorId: consultant,
          resource: 'Ultrasound Room 1',
          status: 'Scheduled',
          remarks: key === 'A1' && off === 0 ? 'Stimulation baseline review' : 'Monitoring scan',
          createdAt: ts(-1),
        });
      });
    }

    /* ---- OPU, sperm, oocytes, fertilisation, embryos ---- */
    const embryos: Embryo[] = [];
    if (isLab && reached('opu')) {
      const opuDone = opuDate <= today && (key !== 'A11');
      const opuConsent: Consent = {
        id: `CNS-${yy}-${pad(next('CNS'), 4)}`,
        consentTypeId: 'CT-OPU',
        coupleId: couple.id,
        cycleId,
        procedureId: null,
        status: 'Verified',
        signedOn: addDays(opuDate, -2),
        signatories: [`${cdef.f} ${cdef.last}`],
        witnessName: 'Sr. Kavita Rao',
        documentName: `${cycleId}_OPU_consent_DEMO.pdf`,
        verifiedById: consultant,
        verifiedOn: addDays(opuDate, -1),
        expiresOn: null,
      };
      out.consents.push(opuConsent);
      const oocyteMaturities = s.oocytes ?? [];
      const procId = `PRC-${yy}-${pad(next('PRC'), 4)}`;
      opuConsent.procedureId = procId;
      out.procedures.push({
        id: procId,
        type: 'OPU',
        cycleId,
        coupleId: couple.id,
        patientId: couple.femaleId,
        date: opuDate,
        time: '09:30',
        doctorId: consultant,
        status: opuDone ? 'Completed' : 'Scheduled',
        anaesthesia: 'Intravenous sedation (anaesthetist: demo)',
        folliclesAspirated: opuDone ? oocyteMaturities.length + between(1, 4) : undefined,
        oocytesRetrieved: opuDone ? oocyteMaturities.length : undefined,
        findings: opuDone ? 'Both ovaries accessible; aspiration uneventful' : '',
        complications: opuDone ? 'None' : '',
        notes: opuDone ? 'Patient stable; discharged after observation' : 'Trigger administered 36 h prior per clinician record',
        consentIds: [opuConsent.id],
        consentVerified: true,
      });
      out.appointments.push({
        id: `APT-${yy}-${pad(next('APT'), 5)}`,
        coupleId: couple.id,
        patientId: couple.femaleId,
        cycleId,
        type: 'OPU',
        date: opuDate,
        time: '09:30',
        durationMin: 45,
        doctorId: consultant,
        resource: 'Procedure Theatre 1',
        status: opuDone ? 'Completed' : 'Arrived',
        remarks: 'Fasting confirmed',
        createdAt: istDateTime(addDays(opuDate, -2), '12:00'),
      });

      // semen sample on OPU day
      const sampleId = `SMP-${yy}-${pad(next('SMP'), 4)}`;
      const male = cdef.dx.toLowerCase().includes('male factor');
      out.semenSamples.push({
        id: sampleId,
        coupleId: couple.id,
        patientId: couple.maleId,
        cycleId,
        purpose: 'Treatment (IVF/ICSI)',
        collectedAt: istDateTime(opuDate, '08:45'),
        collectionMethod: 'Masturbation (on-site)',
        abstinenceDays: 3,
        condition: 'Complete sample',
        volumeMl: +(2 + rnd() * 1.5).toFixed(1),
        concentrationMillionPerMl: male ? between(4, 12) : between(30, 60),
        progressiveMotilityPct: male ? between(15, 25) : between(38, 52),
        normalFormsPct: male ? 2 : 5,
        preparationMethod: key === 'A11' ? undefined : 'Density gradient centrifugation',
        postPrepConcentration: key === 'A11' ? undefined : male ? between(2, 5) : between(15, 25),
        postPrepMotilityPct: key === 'A11' ? undefined : male ? between(55, 70) : between(80, 92),
        technicianId: ANDROLOGIST_ID,
        completedAt: key === 'A11' ? undefined : istDateTime(opuDate, '10:15'),
        status: key === 'A11' ? 'Collected' : 'Used',
        remarks: key === 'A11' ? 'Awaiting preparation' : 'Prepared sample handed to embryology',
      });

      if (opuDone) {
        const method: 'Conventional IVF' | 'ICSI' = s.type === 'ICSI' ? 'ICSI' : 'Conventional IVF';
        let fertIdx = 0;
        let vitrified = 0;
        const oocyteRecords: Oocyte[] = oocyteMaturities.map((mat, i) => {
          const oid = `OOC-${yy}-${pad(cycleNo, 4)}-${pad(i + 1, 2)}`;
          const rec: Oocyte = {
            id: oid,
            cycleId,
            coupleId: couple.id,
            patientId: couple.femaleId,
            retrievalDate: opuDate,
            maturity: mat,
            embryologistId: embryologist,
            remarks: mat === 'Degenerated' ? 'Degenerated at denudation' : mat === 'MII' ? 'Polar body extruded' : 'Immature',
            disposition: mat === 'MII' ? undefined : 'Not used',
          };
          if (mat === 'MII') {
            if (s.vitrifyOocytes && vitrified < s.vitrifyOocytes && i >= oocyteMaturities.length - 5) {
              vitrified++;
              rec.disposition = 'Vitrified';
              rec.remarks = 'Surplus MII vitrified per couple consent';
              return rec;
            }
            const result = s.fertResults?.[fertIdx];
            fertIdx++;
            rec.fertilisationMethod = method;
            rec.fertilisationDate = opuDate;
            rec.disposition = 'Inseminated';
            rec.fertilisationResult = result ?? 'Pending';
          }
          return rec;
        });
        out.oocytes.push(...oocyteRecords);

        // vitrified surplus oocytes (single cryo device)
        const vitIds = oocyteRecords.filter((o) => o.disposition === 'Vitrified').map((o) => o.id);
        if (vitIds.length) addCryo('Oocyte', vitIds, couple, couple.femaleId, cycleId, opuDate, embryologist);

        // embryos from 2PN
        const twoPN = oocyteRecords.filter((o) => o.fertilisationResult === '2PN');
        const daysSinceOpu = diffDays(today, opuDate);
        const endDay = reached('transfer') || completedCycle ? 6 : Math.min(daysSinceOpu, 6);
        twoPN.forEach((o, ei) => {
          const path = s.paths?.[ei] ?? 'arrest3';
          const eid = `EMB-${yy}-${pad(cycleNo, 4)}-${pad(ei + 1, 2)}`;
          const obs: EmbryoDayObservation[] = [];
          for (const day of OBS_DAYS) {
            if (day > endDay) break;
            // blastocysts used on Day 5 do not get a Day 6 observation
            if (day === 6 && (path === 'top' || path === 'good') && (reached('transfer') || completedCycle)) break;
            const ob = observation(path, day);
            if (ob)
              obs.push({ ...ob, date: addDays(opuDate, day), embryologistId: EMBRYOLOGIST_IDS[(ei + day) % 3], imageName: day >= 5 && ob.stage.includes('blast') ? `${eid}_D${day}.jpg (demo)` : undefined });
          }
          const arrested = obs.some((x) => x.stage === 'Arrested');
          embryos.push({
            id: eid,
            cycleId,
            coupleId: couple.id,
            patientId: couple.femaleId,
            oocyteId: o.id,
            fertilisationMethod: method,
            createdOn: addDays(opuDate, 1),
            gradingSystem: 'Gardner (blastocyst) + Istanbul consensus (cleavage)',
            observations: obs,
            status: arrested ? 'Arrested' : 'In Culture',
            dispositions: [],
          });
        });

        /* dispositions once the transfer/freezing stage has been reached */
        if (reached('transfer') || completedCycle) {
          const usable = embryos.filter((e) => e.status === 'In Culture');
          const transferN = s.freezeAll ? 0 : (s.transferCount ?? 0);
          let etProcId: string | undefined;
          if (transferN > 0) {
            etProcId = `PRC-${yy}-${pad(next('PRC'), 4)}`;
            const etConsentId = `CNS-${yy}-${pad(next('CNS'), 4)}`;
            out.consents.push({
              id: etConsentId,
              consentTypeId: 'CT-ET',
              coupleId: couple.id,
              cycleId,
              procedureId: etProcId,
              status: 'Verified',
              signedOn: transferDate,
              signatories: [`${cdef.f} ${cdef.last}`, `${cdef.m} ${cdef.last}`],
              witnessName: 'Sr. Priya Fernandes',
              documentName: `${cycleId}_ET_consent_DEMO.pdf`,
              verifiedById: consultant,
              verifiedOn: transferDate,
              expiresOn: null,
            });
            const transferred = usable.slice(0, transferN);
            out.procedures.push({
              id: etProcId,
              type: 'Embryo Transfer',
              cycleId,
              coupleId: couple.id,
              patientId: couple.femaleId,
              date: transferDate,
              time: '12:00',
              doctorId: consultant,
              status: 'Completed',
              embryoIds: transferred.map((e) => e.id),
              findings: 'Ultrasound-guided transfer; soft catheter',
              complications: 'None',
              notes: 'Post-transfer instructions explained to patient',
              consentIds: [etConsentId],
              consentVerified: true,
            });
            transferred.forEach((e) => {
              e.status = 'Transferred';
              e.dispositions.push({ id: `${e.id}-D1`, type: 'Transferred', at: istDateTime(transferDate, '12:10'), byUserId: embryologist, authorisedById: consultant, reason: 'Selected for fresh transfer – clinician and embryologist decision', reference: etProcId });
            });
            out.appointments.push({
              id: `APT-${yy}-${pad(next('APT'), 5)}`,
              coupleId: couple.id,
              patientId: couple.femaleId,
              cycleId,
              type: 'Embryo Transfer',
              date: transferDate,
              time: '12:00',
              durationMin: 30,
              doctorId: consultant,
              resource: 'Procedure Room (ET/IUI)',
              status: 'Completed',
              remarks: '',
              createdAt: istDateTime(opuDate, '15:00'),
            });
          }
          const toFreeze = usable.filter((e) => e.status === 'In Culture');
          if (toFreeze.length) {
            out.consents.push({
              id: `CNS-${yy}-${pad(next('CNS'), 4)}`,
              consentTypeId: 'CT-CRYO',
              coupleId: couple.id,
              cycleId,
              procedureId: null,
              status: 'Verified',
              signedOn: opuDate,
              signatories: [`${cdef.f} ${cdef.last}`, `${cdef.m} ${cdef.last}`],
              witnessName: 'Sr. Kavita Rao',
              documentName: `${cycleId}_cryo_consent_DEMO.pdf`,
              verifiedById: consultant,
              verifiedOn: opuDate,
              expiresOn: addDays(opuDate, 365),
            });
          }
          toFreeze.forEach((e) => {
            const freezeDate = addDays(opuDate, e.observations.some((o) => o.day === 6) ? 6 : 5);
            const item = addCryo('Embryo', [e.id], couple, couple.femaleId, cycleId, freezeDate, embryologist);
            e.status = 'Frozen';
            e.dispositions.push({ id: `${e.id}-D${e.dispositions.length + 1}`, type: 'Frozen', at: istDateTime(freezeDate, '13:30'), byUserId: embryologist, authorisedById: EMBRYOLOGIST_IDS[0], reason: 'Vitrified – suitable for cryopreservation per embryologist assessment', reference: item.id });
          });
          embryos
            .filter((e) => e.status === 'Arrested')
            .forEach((e) => {
              e.status = 'Discarded';
              e.dispositions.push({ id: `${e.id}-D1`, type: 'Discarded', at: istDateTime(addDays(opuDate, 6), '16:00'), byUserId: embryologist, authorisedById: consultant, reason: 'Developmental arrest documented; discard per couple’s disposition consent (CT-DISP)' });
            });
        }
      }

    }
    /* ---- cancelled OPU (procedure cancellation exception) ---- */
    if (key === 'C2') {
      const procId = `PRC-${yy}-${pad(next('PRC'), 4)}`;
      out.procedures.push({ id: procId, type: 'OPU', cycleId, coupleId: couple.id, patientId: couple.femaleId, date: d(-1), time: '09:00', doctorId: consultant, status: 'Cancelled', anaesthesia: 'Not administered', findings: '', complications: '', notes: 'Cancelled after consultant review of Day 13 scan and hormone results.', consentIds: [], consentVerified: false });
      out.appointments.push({ id: `APT-${yy}-${pad(next('APT'), 5)}`, coupleId: couple.id, patientId: couple.femaleId, cycleId, type: 'OPU', date: d(-1), time: '09:00', durationMin: 45, doctorId: consultant, resource: 'Procedure Theatre 1', status: 'Cancelled', remarks: 'Procedure cancelled – see cycle notes', createdAt: ts(-4) });
      out.appointments.push({ id: `APT-${yy}-${pad(next('APT'), 5)}`, coupleId: couple.id, patientId: couple.femaleId, cycleId, type: 'Follow-up', date: d(6), time: '15:30', durationMin: 30, doctorId: consultant, resource: 'Consultation Room B', status: 'Scheduled', remarks: 'Post-cancellation counselling and next-cycle planning', createdAt: ts(-1) });
    }

    /* ---- scheduled procedures for cycles approaching OPU / transfer ---- */
    if (key === 'A4' || key === 'A6') {
      const isOpu = key === 'A4';
      const procId = `PRC-${yy}-${pad(next('PRC'), 4)}`;
      const cid = `CNS-${yy}-${pad(next('CNS'), 4)}`;
      const date = isOpu ? opuDate : transferDate;
      out.consents.push({
        id: cid,
        consentTypeId: isOpu ? 'CT-OPU' : 'CT-ET',
        coupleId: couple.id,
        cycleId,
        procedureId: procId,
        status: isOpu ? 'Signed' : 'Verified',
        signedOn: d(-1),
        signatories: isOpu ? [`${cdef.f} ${cdef.last}`] : [`${cdef.f} ${cdef.last}`, `${cdef.m} ${cdef.last}`],
        witnessName: 'Sr. Priya Fernandes',
        documentName: `${cycleId}_${isOpu ? 'OPU' : 'ET'}_consent_DEMO.pdf`,
        verifiedById: isOpu ? null : consultant,
        verifiedOn: isOpu ? null : d(-1),
        expiresOn: null,
      });
      out.procedures.push({
        id: procId,
        type: isOpu ? 'OPU' : 'Embryo Transfer',
        cycleId,
        coupleId: couple.id,
        patientId: couple.femaleId,
        date,
        time: isOpu ? '09:00' : '12:00',
        doctorId: consultant,
        status: 'Scheduled',
        anaesthesia: isOpu ? 'Intravenous sedation planned' : undefined,
        embryoIds: isOpu ? undefined : [],
        findings: '',
        complications: '',
        notes: isOpu ? 'Awaiting trigger documentation and consent verification' : 'Embryo selection to be confirmed by consultant and embryologist',
        consentIds: [cid],
        consentVerified: !isOpu,
      });
      out.appointments.push({
        id: `APT-${yy}-${pad(next('APT'), 5)}`,
        coupleId: couple.id,
        patientId: couple.femaleId,
        cycleId,
        type: isOpu ? 'OPU' : 'Embryo Transfer',
        date,
        time: isOpu ? '09:00' : '12:00',
        durationMin: isOpu ? 45 : 30,
        doctorId: consultant,
        resource: isOpu ? 'Procedure Theatre 1' : 'Procedure Room (ET/IUI)',
        status: 'Scheduled',
        remarks: isOpu ? 'Fasting from midnight' : 'Full bladder advised',
        createdAt: ts(-1),
      });
    }
    if (key === 'A6') {
      embryos
        .filter((e) => e.status === 'Arrested')
        .forEach((e) => {
          e.pendingDisposition = { type: 'Discarded', requestedById: EMBRYOLOGIST_IDS[2], at: istDateTime(today, '08:40'), reason: 'Developmental arrest on Day 5 – discard requested per disposition consent; awaiting senior embryologist authorisation' };
        });
    }
    embryosByKey[key] = embryos;
    out.embryos.push(...embryos);

    /* ---- IUI procedure ---- */
    if (s.type === 'IUI' && (reached('iui') || key === 'A8')) {
      const done = iuiDate <= today && key !== 'A8';
      const procId = `PRC-${yy}-${pad(next('PRC'), 4)}`;
      const cid = `CNS-${yy}-${pad(next('CNS'), 4)}`;
      out.consents.push({ id: cid, consentTypeId: 'CT-IUI', coupleId: couple.id, cycleId, procedureId: procId, status: done ? 'Verified' : 'Signed', signedOn: done ? iuiDate : d(-1), signatories: [`${cdef.f} ${cdef.last}`, `${cdef.m} ${cdef.last}`], witnessName: 'Sr. Priya Fernandes', documentName: `${cycleId}_IUI_consent_DEMO.pdf`, verifiedById: done ? consultant : null, verifiedOn: done ? iuiDate : null, expiresOn: null });
      out.procedures.push({ id: procId, type: 'IUI', cycleId, coupleId: couple.id, patientId: couple.femaleId, date: iuiDate, time: '11:00', doctorId: consultant, status: done ? 'Completed' : 'Scheduled', findings: done ? 'Uneventful insemination' : '', complications: done ? 'None' : '', notes: '', consentIds: [cid], consentVerified: done });
      out.appointments.push({ id: `APT-${yy}-${pad(next('APT'), 5)}`, coupleId: couple.id, patientId: couple.femaleId, cycleId, type: 'IUI', date: iuiDate, time: '11:00', durationMin: 30, doctorId: consultant, resource: 'Procedure Room (ET/IUI)', status: done ? 'Completed' : 'Scheduled', remarks: '', createdAt: ts(-2) });
      if (done) {
        out.semenSamples.push({ id: `SMP-${yy}-${pad(next('SMP'), 4)}`, coupleId: couple.id, patientId: couple.maleId, cycleId, purpose: 'IUI', collectedAt: istDateTime(iuiDate, '09:00'), collectionMethod: 'Masturbation (on-site)', abstinenceDays: 3, condition: 'Complete sample', volumeMl: 2.6, concentrationMillionPerMl: 38, progressiveMotilityPct: 41, normalFormsPct: 5, preparationMethod: 'Density gradient centrifugation', postPrepConcentration: 18, postPrepMotilityPct: 88, technicianId: ANDROLOGIST_ID, completedAt: istDateTime(iuiDate, '10:30'), status: 'Used', remarks: 'Prepared for IUI' });
      }
    }

    /* ---- FET: thaw & transfer of an embryo frozen in an earlier cycle ---- */
    if (s.type === 'FET' && s.linkFrom) {
      const sourceEmbryos = (embryosByKey[s.linkFrom] ?? []).filter((e) => e.status === 'Frozen');
      const failed = s.thawFail ? sourceEmbryos[0] : undefined;
      const chosen = s.thawFail ? sourceEmbryos[1] : sourceEmbryos[0];
      const procId = `PRC-${yy}-${pad(next('PRC'), 4)}`;
      const done = transferDate <= today;
      if (failed && done) {
        const item = out.cryoItems.find((x) => x.materialIds.includes(failed.id))!;
        item.status = 'Disposed';
        out.cryoMovements.push({ id: `MOV-${yy}-${pad(next('MOV'), 5)}`, itemId: item.id, action: 'Thaw', at: istDateTime(transferDate, '08:15'), from: item.location, byUserId: embryologist, witnessId: EMBRYOLOGIST_IDS[1], authorisedById: consultant, reason: `Thawed for FET in ${cycleId}` });
        out.cryoMovements.push({ id: `MOV-${yy}-${pad(next('MOV'), 5)}`, itemId: item.id, action: 'Dispose', at: istDateTime(transferDate, '09:00'), byUserId: embryologist, witnessId: EMBRYOLOGIST_IDS[2], authorisedById: EMBRYOLOGIST_IDS[0], reason: 'Embryo did not survive warming – not suitable for transfer (authorised)' });
        failed.observations.push({ day: failed.observations.at(-1)?.day ?? 5, date: transferDate, stage: 'Post-thaw assessment', observations: 'Degenerated after warming; no re-expansion. Not suitable for transfer.', embryologistId: embryologist });
        failed.status = 'Discarded';
        failed.dispositions.push({ id: `${failed.id}-D${failed.dispositions.length + 1}`, type: 'Thawed', at: istDateTime(transferDate, '08:15'), byUserId: embryologist, authorisedById: consultant, reason: `Thawed for ${cycleId}`, reference: item.id });
        failed.dispositions.push({ id: `${failed.id}-D${failed.dispositions.length + 1}`, type: 'Discarded', at: istDateTime(transferDate, '09:00'), byUserId: embryologist, authorisedById: EMBRYOLOGIST_IDS[0], reason: 'Did not survive warming – authorised by senior embryologist; consultant informed' });
      }
      const cid = `CNS-${yy}-${pad(next('CNS'), 4)}`;
      out.consents.push({ id: cid, consentTypeId: 'CT-ET', coupleId: couple.id, cycleId, procedureId: procId, status: done ? 'Verified' : 'Pending', signedOn: done ? transferDate : null, signatories: done ? [`${cdef.f} ${cdef.last}`, `${cdef.m} ${cdef.last}`] : [], witnessName: done ? 'Sr. Priya Fernandes' : '', documentName: done ? `${cycleId}_FET_consent_DEMO.pdf` : null, verifiedById: done ? consultant : null, verifiedOn: done ? transferDate : null, expiresOn: null });
      out.procedures.push({ id: procId, type: 'Frozen Embryo Transfer', cycleId, coupleId: couple.id, patientId: couple.femaleId, date: transferDate, time: '12:30', doctorId: consultant, status: done ? 'Completed' : 'Scheduled', embryoIds: chosen ? [chosen.id] : [], findings: done ? 'Thawed blastocyst re-expanded; transfer uneventful' : '', complications: done ? 'None' : '', notes: done ? '' : 'Embryo to be thawed on transfer morning after consent verification', consentIds: [cid], consentVerified: done });
      out.appointments.push({ id: `APT-${yy}-${pad(next('APT'), 5)}`, coupleId: couple.id, patientId: couple.femaleId, cycleId, type: 'Embryo Transfer', date: transferDate, time: '12:30', durationMin: 30, doctorId: consultant, resource: 'Procedure Room (ET/IUI)', status: done ? 'Completed' : 'Scheduled', remarks: 'Frozen embryo transfer', createdAt: ts(-3) });
      if (chosen && done) {
        const item = out.cryoItems.find((x) => x.materialIds.includes(chosen.id))!;
        item.status = 'Thawed';
        out.cryoMovements.push({ id: `MOV-${yy}-${pad(next('MOV'), 5)}`, itemId: item.id, action: 'Thaw', at: istDateTime(transferDate, '08:30'), from: item.location, byUserId: embryologist, witnessId: EMBRYOLOGIST_IDS[1], authorisedById: consultant, reason: `Thawed for FET in ${cycleId}` });
        chosen.observations.push({ day: chosen.observations.at(-1)?.day ?? 5, date: transferDate, stage: 'Post-thaw assessment', observations: 'Re-expanded within 2 hours of warming; suitable for transfer.', embryologistId: embryologist });
        chosen.status = 'Transferred';
        chosen.dispositions.push({ id: `${chosen.id}-D${chosen.dispositions.length + 1}`, type: 'Thawed', at: istDateTime(transferDate, '08:30'), byUserId: embryologist, authorisedById: consultant, reason: `Thawed for ${cycleId}; survived with re-expansion`, reference: item.id });
        chosen.dispositions.push({ id: `${chosen.id}-D${chosen.dispositions.length + 1}`, type: 'Transferred', at: istDateTime(transferDate, '12:40'), byUserId: embryologist, authorisedById: consultant, reason: 'Frozen embryo transfer', reference: procId });
      }
    }

    if (s.outcome && s.outcome.betaHcgResult === 'Negative' && !s.outcome.betaHcgDate) {
      s.outcome.betaHcgDate = betaDate;
      s.outcome.betaHcgValue = 1;
      cycle.outcome = s.outcome;
    }
    /* ---- beta-hCG investigation for recorded outcomes ---- */
    if (s.outcome?.betaHcgResult && s.outcome.betaHcgResult !== 'Pending' && s.outcome.betaHcgDate) {
      out.investigations.push({ id: `LAB-${yy}-${pad(next('LAB'), 5)}`, coupleId: couple.id, patientId: couple.femaleId, cycleId, test: 'BHCG', value: String(s.outcome.betaHcgValue), unit: 'mIU/mL', referenceRange: 'Interpreted by clinician', date: s.outcome.betaHcgDate, status: 'Reviewed', source: 'In-house (mock LIS)' });
    }
    if (key === 'A10') {
      out.appointments.push({ id: `APT-${yy}-${pad(next('APT'), 5)}`, coupleId: couple.id, patientId: couple.femaleId, cycleId, type: 'Blood Investigation', date: betaDate, time: '08:00', durationMin: 15, doctorId: consultant, resource: 'Phlebotomy', status: 'Scheduled', remarks: 'Serum beta-hCG', createdAt: ts(-5) });
    }

    /* ---- billing ---- */
    if (s.status !== 'Planned') {
      const pkg = PACKAGES.find((p) => p.cycleType === s.type)!;
      const lines: InvoiceLine[] = [{ description: pkg.name, category: 'Package', qty: 1, rate: pkg.price }];
      if (isLab && reached('stimulation')) lines.push({ description: 'Stimulation medication (pharmacy issue)', category: 'Medication', qty: 1, rate: CHARGES.medicationStimulation });
      const frozenHere = out.cryoItems.filter((x) => x.cycleId === cycleId && x.materialType === 'Embryo').length;
      if (frozenHere) lines.push({ description: 'Embryo vitrification', category: 'Cryostorage', qty: 1, rate: CHARGES.embryoFreezing }, { description: 'Storage – first year', category: 'Cryostorage', qty: 1, rate: CHARGES.annualStorage });
      if (out.cryoItems.some((x) => x.cycleId === cycleId && x.materialType === 'Oocyte')) lines.push({ description: 'Oocyte vitrification', category: 'Cryostorage', qty: 1, rate: CHARGES.oocyteFreezing });
      if (s.outcome?.betaHcgResult && s.outcome.betaHcgResult !== 'Pending') lines.push({ description: 'Serum beta-hCG', category: 'Investigation', qty: 1, rate: CHARGES.betaHcg });
      const invId = `INV-${yy}-${pad(next('INV'), 4)}`;
      const total = lines.reduce((a, l) => a + l.qty * l.rate, 0);
      const discount = key === 'D2' ? 5000 : 0;
      const net = total - discount;
      const paidFrac = s.status === 'Completed' ? 1 : s.status === 'Cancelled' ? 0.4 : key === 'A1' || key === 'A2' ? 0.5 : key === 'A9' ? 0.3 : 0.75;
      const paid = Math.round((net * paidFrac) / 1000) * 1000;
      const invDate = start;
      out.invoices.push({
        id: invId,
        coupleId: couple.id,
        cycleId,
        packageId: pkg.id,
        date: invDate,
        lines,
        discount,
        status: s.status === 'Cancelled' && paid < net ? 'Partially Paid' : paid >= net ? 'Paid' : paid > 0 ? 'Partially Paid' : 'Issued',
        createdById: BILLING_ID,
      });
      if (paid > 0) {
        const parts = paid >= net && net > 60000 ? [Math.round(paid * 0.6), paid - Math.round(paid * 0.6)] : [paid];
        if (key === 'C2') parts.splice(0, parts.length, Math.round(net * 0.75 / 1000) * 1000);
        parts.forEach((amt, pi) =>
          out.payments.push({
            id: `RCP-${yy}-${pad(next('RCP'), 4)}`,
            invoiceId: invId,
            coupleId: couple.id,
            date: addDays(invDate, pi * 7),
            amount: amt,
            mode: pick(['UPI', 'Card', 'NEFT', 'UPI']),
            reference: `DEMO-TXN-${pad(between(10000, 99999), 5)}`,
            receivedById: BILLING_ID,
          }),
        );
        if (key === 'C2') {
          out.payments.push({ id: `RCP-${yy}-${pad(next('RCP'), 4)}`, invoiceId: invId, coupleId: couple.id, date: d(0), amount: -Math.round(pkg.price * 0.4), mode: 'NEFT', reference: `DEMO-REFUND-${pad(between(1000, 9999), 4)}`, receivedById: BILLING_ID, refund: true, note: 'Partial package refund – OPU, laboratory and transfer not performed (demo policy)' });
          out.invoices[out.invoices.length - 1].status = 'Partially Paid';
        }
      }
    }

    /* ---- couple status & plan ---- */
    couple.currentPlan = `${s.type} – ${s.protocol}`;
    couple.status =
      s.status === 'Active' || s.status === 'On Hold' || s.status === 'Planned'
        ? 'In Treatment'
        : s.status === 'Completed'
          ? 'Follow-up'
          : 'Follow-up';
    if (s.outcome?.clinicalPregnancy === 'Confirmed') couple.status = 'Completed';
  });

  // Couples without cycles
  out.couples.forEach((c, i) => {
    if (!out.cycles.some((x) => x.coupleId === c.id)) {
      c.status = i === 18 ? 'New' : 'Under Assessment';
      c.currentPlan = i === 18 ? 'Initial consultation scheduled' : 'Completing fertility assessment';
    }
  });
  // couples whose latest cycle is active stay "In Treatment"
  out.couples.forEach((c) => {
    if (out.cycles.some((x) => x.coupleId === c.id && (x.status === 'Active' || x.status === 'Planned' || x.status === 'On Hold'))) c.status = 'In Treatment';
  });

  /* ---- additional sperm cryopreservation (backup / surgical) ---- */
  [1, 4, 11, 16, 18, 7, 13, 23].forEach((cn, i) => {
    const couple = out.couples[cn - 1];
    const sid = `SMP-${yy}-${pad(next('SMP'), 4)}`;
    const date = d(-20 - i * 9);
    out.semenSamples.push({ id: sid, coupleId: couple.id, patientId: couple.maleId, cycleId: null, purpose: 'Cryopreservation', collectedAt: istDateTime(date, '09:00'), collectionMethod: cn === 16 ? 'Surgical retrieval (TESA/PESA)' : 'Masturbation (on-site)', abstinenceDays: 3, condition: 'Complete sample', volumeMl: cn === 16 ? undefined : 2.4, concentrationMillionPerMl: cn === 16 ? undefined : 18, progressiveMotilityPct: cn === 16 ? undefined : 30, technicianId: ANDROLOGIST_ID, completedAt: istDateTime(date, '10:30'), status: 'Cryopreserved', remarks: cn === 16 ? 'Testicular sperm frozen as backup' : 'Backup sample frozen before treatment' });
    out.consents.push({ id: `CNS-${yy}-${pad(next('CNS'), 4)}`, consentTypeId: 'CT-CRYO', coupleId: couple.id, cycleId: null, procedureId: null, status: 'Verified', signedOn: date, signatories: [`${out.patients.find((p) => p.id === couple.maleId)!.firstName} ${out.patients.find((p) => p.id === couple.maleId)!.lastName}`], witnessName: 'Dr. Rohit Bhave', documentName: `${sid}_cryo_consent_DEMO.pdf`, verifiedById: couple.consultantId, verifiedOn: date, expiresOn: addDays(date, 365) });
    addCryo('Sperm', [sid], couple, couple.maleId, null, date, ANDROLOGIST_ID);
  });

  /* ---- an embryo moved between canisters (movement audit) ---- */
  const movable = out.cryoItems.find((x) => x.materialType === 'Embryo' && x.status === 'Stored');
  if (movable) {
    const from = { ...movable.location };
    const used = new Set(out.cryoItems.filter((x) => x.status === 'Stored').map((x) => `${x.location.tankId}/${x.location.canister}/${x.location.goblet}/${x.location.position}`));
    const canister = (movable.location.canister % 6) + 1;
    let to = { ...movable.location, canister, goblet: 4, position: 5 };
    outer: for (let g = 4; g >= 1; g--)
      for (let p = 5; p >= 1; p--) {
        const cand = { ...movable.location, canister, goblet: g, position: p };
        if (!used.has(`${cand.tankId}/${cand.canister}/${cand.goblet}/${cand.position}`)) {
          to = cand;
          break outer;
        }
      }
    movable.location = to;
    out.cryoMovements.push({ id: `MOV-${yy}-${pad(next('MOV'), 5)}`, itemId: movable.id, action: 'Move', at: ts(-12, '15:00'), from, to, byUserId: EMBRYOLOGIST_IDS[0], witnessId: EMBRYOLOGIST_IDS[2], authorisedById: EMBRYOLOGIST_IDS[0], reason: 'Canister consolidation during tank audit' });
  }

  /* ---- today's walk-in & consultation appointments ---- */
  const todayExtra: [number, Appointment['type'], string, string, Appointment['status'], string][] = [
    [19, 'Initial Consultation', '10:30', 'Consultation Room B', 'Arrived', 'New couple – referred via website'],
    [20, 'Fertility Assessment', '11:15', 'Consultation Room A', 'Scheduled', 'Review investigation reports'],
    [12, 'Follow-up', '12:30', 'Consultation Room A', 'Scheduled', 'Pregnancy follow-up scan'],
    [15, 'Follow-up', '15:00', 'Consultation Room B', 'Scheduled', 'Thyroid review before stimulation'],
    [17, 'Follow-up', '16:00', 'Consultation Room A', 'Scheduled', 'Post-cancellation counselling'],
    [16, 'Blood Investigation', '08:15', 'Phlebotomy', 'Completed', 'Pre-cycle baseline hormones'],
  ];
  todayExtra.forEach(([cn, type, time, resource, status, remarks]) => {
    const c = out.couples[cn - 1];
    out.appointments.push({ id: `APT-${yy}-${pad(next('APT'), 5)}`, coupleId: c.id, patientId: c.femaleId, cycleId: out.cycles.filter((x) => x.coupleId === c.id).at(-1)?.id ?? null, type, date: today, time, durationMin: 30, doctorId: c.consultantId, resource, status, remarks, createdAt: ts(-3) });
  });
  // upcoming consults this week
  [[3, 'Follow-up', 3], [6, 'Follow-up', 4], [14, 'Follow-up', 5], [18, 'Follow-up', 6], [20, 'Initial Consultation', 1]].forEach(([cn, type, off]) => {
    const c = out.couples[(cn as number) - 1];
    out.appointments.push({ id: `APT-${yy}-${pad(next('APT'), 5)}`, coupleId: c.id, patientId: c.femaleId, cycleId: null, type: type as Appointment['type'], date: d(off as number), time: '14:00', durationMin: 30, doctorId: c.consultantId, resource: 'Consultation Room A', status: 'Scheduled', remarks: '', createdAt: ts(-1) });
  });
  // registration invoice for newest couple
  const newC = out.couples[18];
  out.invoices.push({ id: `INV-${yy}-${pad(next('INV'), 4)}`, coupleId: newC.id, cycleId: null, packageId: null, date: today, lines: [{ description: 'Initial consultation (couple)', category: 'Consultation', qty: 1, rate: CHARGES.consultation }], discount: 0, status: 'Issued', createdById: BILLING_ID });

  /* ---- registration work-up invoices (consultation + investigations) ---- */
  COUPLES.forEach((c, i) => {
    if (c.regAgo <= 2) return;
    const couple = out.couples[i];
    const invId = `INV-${yy}-${pad(next('INV'), 4)}`;
    const date = addDays(couple.registeredOn, 2);
    const lines: InvoiceLine[] = [
      { description: 'Initial consultation (couple)', category: 'Consultation', qty: 1, rate: CHARGES.consultation },
      { description: 'Female hormone panel (FSH, LH, E2, TSH, PRL)', category: 'Investigation', qty: 1, rate: CHARGES.hormonePanel },
      { description: 'AMH', category: 'Investigation', qty: 1, rate: CHARGES.amh },
      { description: 'Semen analysis', category: 'Laboratory', qty: 1, rate: CHARGES.semenAnalysis },
      { description: 'Baseline ultrasound (AFC)', category: 'Procedure', qty: 1, rate: CHARGES.scan },
    ];
    const net = lines.reduce((a, l) => a + l.qty * l.rate, 0);
    const unpaid = i === 23 || i === 19;
    out.invoices.push({ id: invId, coupleId: couple.id, cycleId: null, packageId: null, date, lines, discount: 0, status: unpaid ? 'Issued' : 'Paid', createdById: BILLING_ID });
    if (!unpaid) out.payments.push({ id: `RCP-${yy}-${pad(next('RCP'), 4)}`, invoiceId: invId, coupleId: couple.id, date, amount: net, mode: pick(['UPI', 'Card', 'Cash']), reference: `DEMO-TXN-${pad(between(10000, 99999), 5)}`, receivedById: BILLING_ID });
  });

  /* ---- operational exceptions ---- */
  // Missed appointment (No Show) and an overdue follow-up still marked Scheduled
  {
    const c24 = out.couples[23];
    out.appointments.push({ id: `APT-${yy}-${pad(next('APT'), 5)}`, coupleId: c24.id, patientId: c24.femaleId, cycleId: null, type: 'Fertility Assessment', date: d(-1), time: '11:30', durationMin: 30, doctorId: c24.consultantId, resource: 'Consultation Room A', status: 'No Show', remarks: 'Patient did not attend; front desk to call and reschedule', createdAt: ts(-8) });
    const c17 = out.couples[16];
    out.appointments.push({ id: `APT-${yy}-${pad(next('APT'), 5)}`, coupleId: c17.id, patientId: c17.femaleId, cycleId: null, type: 'Follow-up', date: d(-4), time: '14:00', durationMin: 30, doctorId: c17.consultantId, resource: 'Consultation Room B', status: 'Scheduled', remarks: 'Overdue – follow-up after cycle cancellation not yet completed', createdAt: ts(-12) });
  }
  // Cryostorage inventory discrepancy found during a physical audit
  {
    const item = out.cryoItems.find((x) => x.materialType === 'Sperm' && x.status === 'Stored');
    if (item) {
      item.auditFlag = 'Physical audit: vial label partly illegible. Re-label with witness verification pending.';
      out.cryoMovements.push({ id: `MOV-${yy}-${pad(next('MOV'), 5)}`, itemId: item.id, action: 'Audit Check', at: ts(-2, '16:30'), from: item.location, byUserId: EMBRYOLOGIST_IDS[1], witnessId: EMBRYOLOGIST_IDS[2], reason: 'Quarterly inventory audit – discrepancy recorded (label legibility); item location confirmed' });
    }
  }
  // Equipment monitoring alert
  out.cryoTanks[1].status = 'Alert';
  out.cryoTanks[1].alertNote = 'LN2 level below the centre threshold at the last check – top-up scheduled today (demo alert).';

  /* ---- compliance tasks ---- */
  out.complianceTasks.push(
    { id: 'CMP-001', title: 'ART clinic registration renewal (Andheri) – prepare dossier', category: 'Registration', dueDate: d(30), status: 'In Progress', ownerId: 'USR-001', note: 'Certificate validity ends in ~74 days (demo).' },
    { id: 'CMP-002', title: 'Quarterly cycle data submission to national registry (mock – not connected)', category: 'Reporting', dueDate: d(18), status: 'Open', ownerId: 'USR-013', note: 'Integration simulated; no government system is connected.' },
    { id: 'CMP-003', title: 'Cryotank inventory reconciliation – Tank A', category: 'Audit', dueDate: d(7), status: 'Open', ownerId: 'USR-007', note: 'Physical vs. system count check with witness.' },
    { id: 'CMP-004', title: 'Consent template legal review (all DEMO templates)', category: 'Audit', dueDate: d(45), status: 'Open', ownerId: 'USR-001', note: 'All templates marked DEMO – REQUIRES LEGAL VALIDATION.' },
    { id: 'CMP-005', title: 'Annual staff training – witnessing & labelling SOP', category: 'Training', dueDate: d(-3), status: 'Done', ownerId: 'USR-007', note: 'Completed by laboratory team.' },
    { id: 'CMP-006', title: 'Incubator & LN2 level calibration log', category: 'Equipment', dueDate: d(2), status: 'Open', ownerId: 'USR-008', note: 'Weekly log.' },
    { id: 'CMP-007', title: 'Resolve cryostorage audit discrepancy (illegible vial label)', category: 'Audit', dueDate: d(1), status: 'In Progress', ownerId: 'USR-007', note: 'Re-label with witness; update inventory record.' },
    { id: 'CMP-008', title: 'Tank B LN2 top-up and level verification', category: 'Equipment', dueDate: d(0), status: 'Open', ownerId: 'USR-009', note: 'Raised by equipment monitoring alert.' },
  );

  /* ---- notifications ---- */
  const cyc = (k: string) => cycleIdByKey[k];
  const note = (title: string, body: string, link: string, roles: AppNotification['roles'], severity: AppNotification['severity'], hhmm: string) =>
    out.notifications.push({ id: `NTF-${pad(next('NTF'), 4)}`, at: ts(0, hhmm), title, body, link, roles, read: false, severity });
  note('Monitoring review pending', `Scan for ${cyc('A3')} recorded today awaits consultant review.`, `/monitoring?cycle=${cyc('A3')}`, ['specialist', 'admin', 'manager'], 'warning', '09:40');
  note('OPU today', `${cyc('A11')} – OPU at 09:30 in Procedure Theatre 1. Sperm sample collected, awaiting preparation.`, `/procedures?cycle=${cyc('A11')}`, ['specialist', 'embryologist', 'andrologist', 'nurse', 'admin'], 'info', '07:30');
  note('Fertilisation check due', `${cyc('A7')} – Day 1 fertilisation assessment due for ICSI oocytes.`, `/embryology?cycle=${cyc('A7')}`, ['embryologist', 'admin'], 'warning', '08:00');
  note('Embryo transfer today', `${cyc('A6')} – transfer planned at 12:00. ET consent verified.`, `/procedures?cycle=${cyc('A6')}`, ['specialist', 'embryologist', 'nurse', 'admin'], 'info', '08:05');
  note('Consent pending', `FET consent for ${cyc('A9')} not yet signed (transfer in 6 days).`, `/compliance?couple=${coupleIds[8]}`, ['specialist', 'nurse', 'receptionist', 'admin'], 'danger', '08:20');
  note('Missed medication reported', `${cyc('A2')} – one gonadotropin dose missed two days ago.`, `/cycles?cycle=${cyc('A2')}`, ['nurse', 'specialist'], 'warning', '08:45');
  note('Outstanding dues', 'Several active cycles have outstanding balances.', '/billing', ['billing', 'manager', 'admin'], 'info', '09:00');
  note('Equipment alert – Tank B', 'LN2 level below threshold at last check. Top-up scheduled today.', '/cryostorage', ['embryologist', 'admin', 'manager'], 'danger', '07:10');
  note('Embryo disposition awaiting authorisation', `${cyc('A6')} – discard of arrested embryos requested; senior embryologist authorisation pending.`, `/embryology?cycle=${cyc('A6')}`, ['embryologist', 'admin'], 'warning', '08:42');
  note('Missed appointment', `${out.couples[23].id} did not attend yesterday’s assessment. Please reschedule.`, `/appointments?q=${out.couples[23].id}`, ['receptionist', 'specialist', 'admin'], 'warning', '09:10');
  note('Inventory discrepancy', 'Cryostorage audit found an illegible vial label. Re-label with witness verification.', '/cryostorage', ['embryologist', 'admin'], 'warning', '07:20');
  note('ART certificate renewal', 'Andheri centre registration certificate due for renewal within 90 days (demo).', '/compliance', ['admin', 'manager'], 'warning', '09:05');

  audit(ts(0, '06:00'), 'USR-001', 'System', 'DATASET', 'Seeded', 'Fictional demonstration dataset loaded');

  // Counters for IDs that were assigned positionally, so new records continue the sequence
  counters.CPL = out.couples.length;
  counters.PAT = 100 + out.patients.length;
  counters.UHID = out.patients.length;
  out.patients.forEach((p) => (p.hmisSource = 'Existing HMIS'));
  Object.assign(counters, enrichLab(out, today).counters);
  Object.assign(counters, enrichBilling(out, today).counters);
  out.hmis = buildHmis(out.patients, today);
  out.documents = buildDocuments(out).map((x, i) => ({ ...x, id: `DOC-${yy}-${pad(i + 1, 4)}` }));
  counters.DOC = out.documents.length;
  out.meta.push(
    { key: 'seedDate', value: today },
    { key: 'seedVersion', value: SEED_VERSION },
    { key: 'counters', value: JSON.stringify(counters) },
    { key: 'cycleKeys', value: JSON.stringify(cycleIdByKey) },
  );
  return out;
}
