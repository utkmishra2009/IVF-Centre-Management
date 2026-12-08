import type {
  Branch,
  ConsentType,
  CryoTank,
  IvfPackage,
  MasterItem,
  MasterKey,
  Role,
  RoleId,
  User,
} from '../types/entities';

/** Demo password shared by every simulated account. Not a security control. */
export const DEMO_PASSWORD = 'Demo@123';

export const ROLES: Role[] = [
  { id: 'admin', name: 'IVF Administrator', short: 'Administrator', description: 'Users, roles, masters and centre configuration.' },
  { id: 'specialist', name: 'Fertility Specialist', short: 'Specialist', description: 'Assessment, treatment plans, monitoring review and clinical authorisation.' },
  { id: 'nurse', name: 'IVF Nurse', short: 'Nurse', description: 'Medication administration, nursing observations and patient coordination.' },
  { id: 'embryologist', name: 'Embryologist', short: 'Embryologist', description: 'Oocytes, fertilisation, embryo development, grading and dispositions.' },
  { id: 'andrologist', name: 'Andrologist', short: 'Andrologist', description: 'Semen samples, analysis and sperm preparation.' },
  { id: 'receptionist', name: 'Receptionist', short: 'Front Desk', description: 'Couple registration, appointments and arrivals.' },
  { id: 'billing', name: 'Billing Executive', short: 'Billing', description: 'Packages, invoices, payments and dues.' },
  { id: 'manager', name: 'Clinic Management', short: 'Management', description: 'Operational, clinical and financial overview.' },
];

export const ROLE_BY_ID: Record<RoleId, Role> = Object.fromEntries(ROLES.map((r) => [r.id, r])) as Record<RoleId, Role>;

export const BRANCHES: Branch[] = [
  {
    id: 'BR-MUM',
    name: 'Sofscript Fertility & IVF Centre – Andheri',
    city: 'Mumbai',
    address: 'Demo Address, Andheri (W), Mumbai 400053',
    artRegistrationNo: 'DEMO-ART-MH-0000-L2',
    artCertificateValidTill: '', // set relative to seed date
    labName: 'Embryology Lab – Andheri',
  },
  {
    id: 'BR-PUN',
    name: 'Sofscript Fertility & IVF Centre – Baner',
    city: 'Pune',
    address: 'Demo Address, Baner, Pune 411045',
    artRegistrationNo: 'DEMO-ART-MH-0001-L1',
    artCertificateValidTill: '',
    labName: 'Embryology Lab – Baner',
  },
];

const u = (
  id: string,
  username: string,
  name: string,
  roleId: RoleId,
  title: string,
  department: string,
  branchId = 'BR-MUM',
): User => ({
  id,
  username,
  name,
  roleId,
  title,
  department,
  branchId,
  initials: name
    .replace(/^(Dr\.|Sr\.|Ms\.|Mr\.|Mrs\.)\s*/, '')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join(''),
  active: true,
  email: `${username}@demo.sofscript.invalid`,
});

/** All staff are fictional. The first user of each role is that role's demo login. */
export const USERS: User[] = [
  u('USR-001', 'admin.rhea', 'Rhea Kapoor', 'admin', 'IVF Administrator', 'Administration'),
  u('USR-002', 'dr.ananya', 'Dr. Ananya Deshmukh', 'specialist', 'Senior Fertility Specialist', 'Reproductive Medicine'),
  u('USR-003', 'dr.vikram', 'Dr. Vikram Iyer', 'specialist', 'Fertility Specialist', 'Reproductive Medicine'),
  u('USR-004', 'dr.meera', 'Dr. Meera Nair', 'specialist', 'Fertility Specialist', 'Reproductive Medicine', 'BR-PUN'),
  u('USR-005', 'nurse.priya', 'Sr. Priya Fernandes', 'nurse', 'IVF Nurse Coordinator', 'Nursing'),
  u('USR-006', 'nurse.kavita', 'Sr. Kavita Rao', 'nurse', 'IVF Nurse', 'Nursing'),
  u('USR-007', 'embryo.arjun', 'Dr. Arjun Menon', 'embryologist', 'Senior Clinical Embryologist', 'Embryology Laboratory'),
  u('USR-008', 'embryo.sneha', 'Ms. Sneha Kulkarni', 'embryologist', 'Clinical Embryologist', 'Embryology Laboratory'),
  u('USR-009', 'embryo.farhan', 'Mr. Farhan Shaikh', 'embryologist', 'Junior Embryologist', 'Embryology Laboratory'),
  u('USR-010', 'andro.rohit', 'Dr. Rohit Bhave', 'andrologist', 'Andrologist', 'Andrology Laboratory'),
  u('USR-011', 'reception.pooja', 'Ms. Pooja Shetty', 'receptionist', 'Front Desk Executive', 'Front Office'),
  u('USR-012', 'billing.nikhil', 'Mr. Nikhil Joshi', 'billing', 'Billing Executive', 'Accounts'),
  u('USR-013', 'manager.lata', 'Mrs. Lata Venkatesh', 'manager', 'Centre Director', 'Management'),
  u('USR-014', 'dr.kiran', 'Dr. Kiran Bhatt', 'specialist', 'Consultant – Reproductive Medicine', 'Reproductive Medicine'),
  u('USR-015', 'dr.farida', 'Dr. Farida Merchant', 'specialist', 'Consultant – Reproductive Medicine', 'Reproductive Medicine'),
  u('USR-016', 'nurse.sunita', 'Sr. Sunita Pawar', 'nurse', 'IVF Nurse', 'Nursing'),
  u('USR-017', 'nurse.asha', 'Sr. Asha Thomas', 'nurse', 'IVF Nurse', 'Nursing'),
  u('USR-018', 'nurse.rekha', 'Sr. Rekha Gaikwad', 'nurse', 'IVF Nurse', 'Nursing', 'BR-PUN'),
  u('USR-019', 'andro.neeraj', 'Dr. Neeraj Kale', 'andrologist', 'Andrologist', 'Andrology Laboratory'),
  u('USR-020', 'reception.ayesha', 'Ms. Ayesha Khan', 'receptionist', 'Front Desk Executive', 'Front Office'),
  u('USR-021', 'billing.deepa', 'Ms. Deepa Nadkarni', 'billing', 'Billing Executive', 'Accounts'),
];

export const SPECIALIST_IDS = ['USR-002', 'USR-003', 'USR-004', 'USR-014', 'USR-015'];
export const NURSE_IDS = ['USR-005', 'USR-006', 'USR-016', 'USR-017', 'USR-018'];
export const EMBRYOLOGIST_IDS = ['USR-007', 'USR-008', 'USR-009'];
export const ANDROLOGIST_ID = 'USR-010';
export const ANDROLOGIST_IDS = ['USR-010', 'USR-019'];
export const RECEPTION_ID = 'USR-011';
export const BILLING_ID = 'USR-012';

export function demoUserForRole(roleId: RoleId): User {
  return USERS.find((x) => x.roleId === roleId)!;
}

let order = 0;
const m = (master: MasterKey, code: string, label: string, meta?: Record<string, string>): MasterItem => ({
  id: `MST-${master}-${code}`.replace(/\s+/g, '_'),
  master,
  code,
  label,
  meta,
  active: true,
  order: order++,
});

export const MASTER_LABELS: Record<MasterKey, string> = {
  treatmentTypes: 'Treatment types',
  protocols: 'IVF protocols',
  procedureTypes: 'Procedure types',
  medicationCategories: 'Medication categories',
  investigationTypes: 'Investigation types',
  gradingSystems: 'Embryo grading systems',
  developmentStages: 'Embryo development stages',
  sampleTypes: 'Sample types',
  departments: 'Departments',
  workflowStatuses: 'Workflow statuses',
  resources: 'Rooms & resources',
  medications: 'Medication master',
  oocyteMaturity: 'Oocyte maturity classes',
  fertilisationMethods: 'Fertilisation methods',
  cryoMaterials: 'Cryostorage material types',
  paymentModes: 'Payment modes',
};

export const MASTERS: MasterItem[] = [
  m('treatmentTypes', 'IVF', 'In Vitro Fertilisation (conventional insemination)'),
  m('treatmentTypes', 'ICSI', 'Intracytoplasmic Sperm Injection'),
  m('treatmentTypes', 'IUI', 'Intrauterine Insemination'),
  m('treatmentTypes', 'FET', 'Frozen Embryo Transfer'),

  m('protocols', 'ANT', 'GnRH antagonist protocol'),
  m('protocols', 'LONG', 'Long GnRH agonist protocol'),
  m('protocols', 'SHORT', 'Short / flare agonist protocol'),
  m('protocols', 'MILD', 'Mild stimulation protocol'),
  m('protocols', 'OI', 'Ovulation induction (IUI)'),
  m('protocols', 'HRT', 'Hormone-replacement endometrial preparation (FET)'),
  m('protocols', 'NAT', 'Natural / modified natural cycle'),

  m('procedureTypes', 'OPU', 'Ovum Pickup'),
  m('procedureTypes', 'ET', 'Embryo Transfer'),
  m('procedureTypes', 'FET', 'Frozen Embryo Transfer'),
  m('procedureTypes', 'IUI', 'Intrauterine Insemination'),

  m('medicationCategories', 'GND', 'Gonadotropin'),
  m('medicationCategories', 'ANTAG', 'GnRH antagonist'),
  m('medicationCategories', 'AGON', 'GnRH agonist'),
  m('medicationCategories', 'TRG', 'Trigger'),
  m('medicationCategories', 'LUT', 'Luteal phase support'),
  m('medicationCategories', 'EST', 'Oestrogen (endometrial preparation)'),
  m('medicationCategories', 'ORAL', 'Oral ovulation induction'),

  m('investigationTypes', 'AMH', 'Anti-Müllerian Hormone', { unit: 'ng/mL', range: '1.0 – 3.5 (illustrative)' }),
  m('investigationTypes', 'FSH', 'Follicle Stimulating Hormone (Day 2/3)', { unit: 'IU/L', range: '3 – 10 (illustrative)' }),
  m('investigationTypes', 'LH', 'Luteinising Hormone', { unit: 'IU/L', range: '2 – 10 (illustrative)' }),
  m('investigationTypes', 'E2', 'Estradiol', { unit: 'pg/mL', range: '25 – 75 baseline (illustrative)' }),
  m('investigationTypes', 'P4', 'Progesterone', { unit: 'ng/mL', range: '< 1.5 follicular (illustrative)' }),
  m('investigationTypes', 'TSH', 'Thyroid Stimulating Hormone', { unit: 'mIU/L', range: '0.4 – 2.5 (illustrative)' }),
  m('investigationTypes', 'PRL', 'Prolactin', { unit: 'ng/mL', range: '< 25 (illustrative)' }),
  m('investigationTypes', 'AFC', 'Antral Follicle Count (ultrasound)', { unit: 'follicles', range: 'Centre-defined' }),
  m('investigationTypes', 'BHCG', 'Serum Beta-hCG', { unit: 'mIU/mL', range: 'Interpreted by clinician' }),

  m('gradingSystems', 'GARDNER', 'Gardner blastocyst grading (expansion + ICM + TE)'),
  m('gradingSystems', 'ISTANBUL', 'Istanbul consensus cleavage grading (Grade 1–3)'),
  m('gradingSystems', 'CENTRE', 'Centre-defined grading (configurable)'),

  m('developmentStages', 'PN', 'Zygote (pronuclear)'),
  m('developmentStages', '2C', '2-cell'),
  m('developmentStages', '4C', '4-cell'),
  m('developmentStages', '8C', '8-cell'),
  m('developmentStages', 'MOR', 'Morula'),
  m('developmentStages', 'EB', 'Early blastocyst'),
  m('developmentStages', 'BL', 'Blastocyst'),
  m('developmentStages', 'XB', 'Expanded blastocyst'),
  m('developmentStages', 'HB', 'Hatching blastocyst'),
  m('developmentStages', 'ARR', 'Arrested'),

  m('sampleTypes', 'SEMEN', 'Semen (fresh)'),
  m('sampleTypes', 'SEMEN-FRZ', 'Semen (cryopreserved)'),
  m('sampleTypes', 'TESA', 'Testicular aspirate'),
  m('sampleTypes', 'FF', 'Follicular fluid'),

  m('departments', 'REC', 'Front Office'),
  m('departments', 'CLIN', 'Reproductive Medicine'),
  m('departments', 'NUR', 'Nursing'),
  m('departments', 'USG', 'Ultrasound'),
  m('departments', 'OT', 'Procedure Theatre'),
  m('departments', 'EMB', 'Embryology Laboratory'),
  m('departments', 'AND', 'Andrology Laboratory'),
  m('departments', 'ACC', 'Accounts'),

  m('workflowStatuses', 'NS', 'Not Started'),
  m('workflowStatuses', 'PEN', 'Pending'),
  m('workflowStatuses', 'INP', 'In Progress'),
  m('workflowStatuses', 'COM', 'Completed'),
  m('workflowStatuses', 'HOLD', 'On Hold'),
  m('workflowStatuses', 'CAN', 'Cancelled'),

  m('resources', 'CR-A', 'Consultation Room A'),
  m('resources', 'CR-B', 'Consultation Room B'),
  m('resources', 'USG-1', 'Ultrasound Room 1'),
  m('resources', 'USG-2', 'Ultrasound Room 2'),
  m('resources', 'OT-1', 'Procedure Theatre 1'),
  m('resources', 'PR-1', 'Procedure Room (ET/IUI)'),
  m('resources', 'PHL', 'Phlebotomy'),

  m('medications', 'RFSH', 'Recombinant FSH', { category: 'Gonadotropin', route: 'Subcutaneous' }),
  m('medications', 'HMG', 'Human menopausal gonadotropin (hMG)', { category: 'Gonadotropin', route: 'Subcutaneous' }),
  m('medications', 'ANTAG', 'GnRH antagonist', { category: 'GnRH antagonist', route: 'Subcutaneous' }),
  m('medications', 'AGON', 'GnRH agonist', { category: 'GnRH agonist', route: 'Subcutaneous' }),
  m('medications', 'HCG', 'Recombinant hCG trigger', { category: 'Trigger', route: 'Subcutaneous' }),
  m('medications', 'AGTRG', 'GnRH agonist trigger', { category: 'Trigger', route: 'Subcutaneous' }),
  m('medications', 'LET', 'Letrozole', { category: 'Oral ovulation induction', route: 'Oral' }),
  m('medications', 'E2V', 'Estradiol valerate', { category: 'Oestrogen (endometrial preparation)', route: 'Oral' }),
  m('medications', 'MP', 'Micronised progesterone', { category: 'Luteal phase support', route: 'Vaginal' }),

  m('oocyteMaturity', 'GV', 'Germinal vesicle (immature)'),
  m('oocyteMaturity', 'MI', 'Metaphase I (immature)'),
  m('oocyteMaturity', 'MII', 'Metaphase II (mature)'),
  m('oocyteMaturity', 'DEG', 'Degenerated'),

  m('fertilisationMethods', 'IVF', 'Conventional insemination (IVF)'),
  m('fertilisationMethods', 'ICSI', 'Intracytoplasmic sperm injection (ICSI)'),

  m('cryoMaterials', 'EMB', 'Embryo'),
  m('cryoMaterials', 'OOC', 'Oocyte'),
  m('cryoMaterials', 'SPM', 'Sperm'),

  m('paymentModes', 'UPI', 'UPI'),
  m('paymentModes', 'CARD', 'Card'),
  m('paymentModes', 'CASH', 'Cash'),
  m('paymentModes', 'NEFT', 'NEFT / bank transfer'),
  m('paymentModes', 'CHQ', 'Cheque'),
];

export const CONSENT_TYPES: ConsentType[] = [
  { id: 'CT-GEN', name: 'General ART registration consent', appliesTo: 'Couple', procedureTypes: [], validityMonths: 12, description: 'Couple consents to evaluation and treatment at the ART clinic.', demoTemplate: true },
  { id: 'CT-IVF', name: 'IVF / ICSI treatment consent', appliesTo: 'Cycle', procedureTypes: ['IVF', 'ICSI'], validityMonths: null, description: 'Consent for the specific treatment cycle and laboratory procedures.', demoTemplate: true },
  { id: 'CT-OPU', name: 'Ovum pickup & anaesthesia consent', appliesTo: 'Procedure', procedureTypes: ['OPU'], validityMonths: null, description: 'Consent for transvaginal oocyte retrieval under anaesthesia.', demoTemplate: true },
  { id: 'CT-ET', name: 'Embryo transfer consent', appliesTo: 'Procedure', procedureTypes: ['Embryo Transfer', 'Frozen Embryo Transfer'], validityMonths: null, description: 'Consent for transfer, including number of embryos to be transferred.', demoTemplate: true },
  { id: 'CT-CRYO', name: 'Cryopreservation & storage consent', appliesTo: 'Cycle', procedureTypes: [], validityMonths: 12, description: 'Consent for freezing and storage of gametes/embryos, with review period.', demoTemplate: true },
  { id: 'CT-IUI', name: 'IUI consent', appliesTo: 'Procedure', procedureTypes: ['IUI'], validityMonths: null, description: 'Consent for intrauterine insemination with partner sperm.', demoTemplate: true },
  { id: 'CT-DISP', name: 'Embryo / gamete disposition consent', appliesTo: 'Couple', procedureTypes: [], validityMonths: null, description: 'Couple’s instructions on use, donation for research or discard of surplus material.', demoTemplate: true },
];

export const PACKAGES: IvfPackage[] = [
  {
    id: 'PKG-IVF',
    name: 'IVF Standard Package',
    cycleType: 'IVF',
    price: 145000,
    inclusions: ['Consultations during cycle', 'Follicular monitoring scans', 'OPU with anaesthesia', 'Conventional insemination', 'Embryo culture up to Day 5', 'One fresh embryo transfer'],
    exclusions: ['Stimulation medication', 'Cryopreservation & storage', 'Genetic testing', 'Additional investigations'],
    active: true,
  },
  {
    id: 'PKG-ICSI',
    name: 'ICSI Standard Package',
    cycleType: 'ICSI',
    price: 175000,
    inclusions: ['Consultations during cycle', 'Follicular monitoring scans', 'OPU with anaesthesia', 'ICSI', 'Embryo culture up to Day 5', 'One fresh embryo transfer'],
    exclusions: ['Stimulation medication', 'Cryopreservation & storage', 'Surgical sperm retrieval', 'Genetic testing'],
    active: true,
  },
  {
    id: 'PKG-IUI',
    name: 'IUI Package',
    cycleType: 'IUI',
    price: 18000,
    inclusions: ['Consultation', 'Up to 3 monitoring scans', 'Sperm preparation', 'IUI procedure'],
    exclusions: ['Medication', 'Investigations'],
    active: true,
  },
  {
    id: 'PKG-FET',
    name: 'Frozen Embryo Transfer Package',
    cycleType: 'FET',
    price: 65000,
    inclusions: ['Endometrial preparation scans', 'Embryo thaw', 'Embryo transfer'],
    exclusions: ['Medication', 'Annual storage renewal'],
    active: true,
  },
];

/** Configurable charge master — billing lines pick rates from here. */
export const CHARGES = {
  consultation: 1500,
  followUp: 800,
  scan: 1800,
  hormonePanel: 4200,
  amh: 2500,
  semenAnalysis: 1200,
  embryoFreezing: 25000,
  annualStorage: 15000,
  spermFreezing: 8000,
  oocyteFreezing: 30000,
  medicationStimulation: 62000,
  medicationLuteal: 6500,
  betaHcg: 900,
};

export const TANKS: CryoTank[] = [
  { id: 'TNK-A', name: 'Tank A – Embryos', branchId: 'BR-MUM', laboratory: 'Embryology Lab – Andheri', model: 'LN2 storage dewar (demo)', canisters: 6, gobletsPerCanister: 4, positionsPerGoblet: 5, lastLN2FillDate: '', status: 'In service' },
  { id: 'TNK-B', name: 'Tank B – Gametes', branchId: 'BR-MUM', laboratory: 'Embryology Lab – Andheri', model: 'LN2 storage dewar (demo)', canisters: 4, gobletsPerCanister: 4, positionsPerGoblet: 5, lastLN2FillDate: '', status: 'In service' },
];
