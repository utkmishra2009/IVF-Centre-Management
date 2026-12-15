/* ==========================================================================
   Central entity model — every module reads and writes these shapes through
   the repository layer (src/services/repository.ts). IDs are stable strings
   so the same couple / cycle / embryo appears identically everywhere.
   ========================================================================== */

export type ISODate = string; // YYYY-MM-DD
export type ISODateTime = string; // full ISO timestamp (UTC)

/* ---------- Roles & users ---------- */
export type RoleId =
  | 'admin'
  | 'specialist'
  | 'nurse'
  | 'embryologist'
  | 'andrologist'
  | 'receptionist'
  | 'billing'
  | 'manager'
  | 'ot'
  | 'accounts'
  | 'counsellor';

export interface Role {
  id: RoleId;
  name: string;
  short: string;
  description: string;
}

export interface User {
  id: string;
  username: string;
  name: string;
  roleId: RoleId;
  title: string;
  department: string;
  branchId: string;
  initials: string;
  active: boolean;
  email: string;
}

export interface Branch {
  id: string;
  name: string;
  city: string;
  address: string;
  artRegistrationNo: string;
  artCertificateValidTill: ISODate;
  labName: string;
}

/* ---------- Patients & couples ---------- */
export type Sex = 'F' | 'M';
export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';

export interface Patient {
  id: string; // PAT-000101
  uhid: string; // UHID-26-00101
  coupleId: string | null;
  sex: Sex;
  firstName: string;
  lastName: string;
  dob: ISODate;
  phone: string;
  email: string;
  address: string;
  city: string;
  bloodGroup: BloodGroup;
  occupation: string;
  medicalHistory: string;
  surgicalHistory: string;
  allergyHistory: string;
  /* female-specific */
  menstrualHistory?: string;
  obstetricHistory?: string; // G P L A notation
  previousFertilityTreatment?: string;
  /* male-specific */
  reproductiveHistory?: string;
  previousSemenAnalysis?: string;
  /** How this IVF patient entered the system: linked from the hospital HMIS or registered new. */
  hmisSource?: 'Existing HMIS' | 'New registration';
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

/** A patient record held in the (simulated) hospital HMIS master patient index. */
export interface HmisPatient {
  uhid: string; // UHID-24-00412
  sex: Sex;
  firstName: string;
  lastName: string;
  dob: ISODate | null;
  mobile: string;
  email: string;
  address: string;
  city: string;
  bloodGroup: BloodGroup | null;
  registeredOn: ISODate;
  registeredAt: string; // HMIS registration point, e.g. "OPD Registration – Andheri"
  /** Fictional data-quality flag used by integration scenarios. */
  flag?: 'Incomplete demographics' | 'Possible duplicate in HMIS';
  source: 'HMIS master' | 'Registered from IVF app';
}

/** Document repository entry for a couple (simulated storage). */
export interface DocumentRecord {
  id: string; // DOC-26-0001
  coupleId: string;
  patientId: string | null;
  cycleId: string | null;
  category: 'Previous medical report' | 'Investigation report' | 'Prescription' | 'Consent form' | 'Procedure document' | 'Laboratory document' | 'Treatment summary' | 'External document';
  title: string;
  fileName: string;
  uploadedOn: ISODateTime;
  uploadedById: string;
  status: 'Available' | 'Pending review' | 'Superseded';
  sizeKb: number;
  note?: string;
}

export type CoupleStatus = 'New' | 'Under Assessment' | 'In Treatment' | 'Follow-up' | 'Completed' | 'Inactive';

export interface Couple {
  id: string; // CPL-26-0001
  femaleId: string;
  maleId: string;
  marriageDate: ISODate | null;
  relationshipNote: string;
  registeredOn: ISODate;
  consultantId: string;
  branchId: string;
  status: CoupleStatus;
  infertilityYears: number;
  infertilityType: 'Primary' | 'Secondary';
  workingDiagnosis: string;
  previousIvfCycles: number;
  currentPlan: string;
  referralSource: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

/* ---------- Appointments ---------- */
export type AppointmentType =
  | 'Initial Consultation'
  | 'Follow-up'
  | 'Fertility Assessment'
  | 'Ultrasound'
  | 'Follicular Monitoring'
  | 'Blood Investigation'
  | 'OPU'
  | 'Embryo Transfer'
  | 'IUI'
  | 'Other Procedure';

/** Scheduled = Booked · Arrived = Checked in (legacy values kept for compatibility). */
export type AppointmentStatus = 'Draft' | 'Scheduled' | 'Confirmed' | 'Arrived' | 'Waiting' | 'In Consultation' | 'Completed' | 'Rescheduled' | 'Cancelled' | 'No Show';

export interface AppointmentEvent {
  at: ISODateTime;
  byUserId: string;
  from: AppointmentStatus | null;
  to: AppointmentStatus;
  note?: string;
}

export interface Appointment {
  id: string; // APT-26-00001
  coupleId: string;
  patientId: string;
  cycleId: string | null;
  type: AppointmentType;
  date: ISODate;
  time: string; // HH:mm IST
  durationMin: number;
  doctorId: string;
  resource: string;
  status: AppointmentStatus;
  remarks: string;
  createdAt: ISODateTime;
  /** Configurable appointment type (appointment-type master). */
  typeId?: string;
  department?: string;
  /** Who attends: one partner or the couple together (one record, never duplicated). */
  attendees?: 'Female' | 'Male' | 'Couple';
  context?: 'Individual' | 'Couple' | 'Follow-up' | 'Procedure-related' | 'Investigation-related';
  walkIn?: boolean;
  fee?: number;
  serviceCode?: string;
  feeStatus?: 'Not applicable' | 'Payment pending' | 'Paid' | 'Partially paid' | 'Package covered' | 'Waived' | 'Refunded';
  invoiceId?: string;
  packageAssignmentId?: string;
  checkedInAt?: ISODateTime;
  consultStartAt?: ISODateTime;
  completedAt?: ISODateTime;
  identityVerified?: boolean;
  rescheduledFrom?: string;
  rescheduledTo?: string;
  rescheduleCount?: number;
  cancelReason?: string;
  cancelledBy?: string;
  cancelledByKind?: 'Patient' | 'Reception' | 'Authorised staff';
  cancelledAt?: ISODateTime;
  noShowReason?: string;
  notification?: 'Sent' | 'Failed' | 'Not sent';
  history?: AppointmentEvent[];
}

/* ---------- Clinical ---------- */
export type RecordState = 'Draft' | 'Final';

export interface ClinicalAssessment {
  id: string; // ASM-26-0001
  coupleId: string;
  patientId: string;
  kind: 'female' | 'male';
  date: ISODate;
  authorId: string;
  state: RecordState;
  findings: Record<string, string>;
  diagnosis: string;
  plan: string;
  finalisedAt?: ISODateTime;
}

export interface Investigation {
  id: string; // INV-LAB-000001
  coupleId: string;
  patientId: string;
  cycleId: string | null;
  test: string; // master code, e.g. AMH
  value: string;
  unit: string;
  referenceRange: string;
  date: ISODate;
  status: 'Ordered' | 'Resulted' | 'Reviewed';
  source: 'In-house (mock LIS)' | 'External report' | 'EMR order';
}

/* ---------- Treatment cycles ---------- */
export type CycleType = 'IVF' | 'ICSI' | 'IUI' | 'FET';
export type CycleStatus = 'Planned' | 'Active' | 'On Hold' | 'Completed' | 'Cancelled';
export type StageStatus = 'Not Started' | 'Pending' | 'In Progress' | 'Completed' | 'On Hold' | 'Cancelled';

export type StageKey =
  | 'initiated'
  | 'protocol'
  | 'stimulation'
  | 'monitoring'
  | 'trigger'
  | 'opu'
  | 'fertilisation'
  | 'development'
  | 'selection'
  | 'transfer'
  | 'endometrial_prep'
  | 'thaw'
  | 'iui'
  | 'followup';

export interface CycleStage {
  key: StageKey;
  label: string;
  department: string;
  status: StageStatus;
  date: ISODate | null;
  responsibleUserId: string | null;
  pending: string[];
  documentation: string[];
  exception?: { reason: string; authorisedBy: string; at: ISODateTime };
}

export interface TreatmentCycle {
  id: string; // CYC-26-0001
  coupleId: string;
  femaleId: string;
  maleId: string;
  consultantId: string;
  branchId: string;
  type: CycleType;
  embryoSource: 'Fresh' | 'Frozen' | 'Not applicable';
  protocol: string;
  startDate: ISODate;
  lmpDate: ISODate | null;
  status: CycleStatus;
  currentStage: StageKey;
  stages: CycleStage[];
  cancelReason?: string;
  /** Trigger given (drug and time as administered — the clinician decides, the system records). */
  trigger?: { drug: string; dose: string; at: ISODateTime; byUserId: string; decidedById: string };
  /** Fresh transfer cancelled and all usable embryos frozen. */
  freezeAll?: { reason: string; at: ISODateTime; byUserId: string };
  outcome?: {
    betaHcgDate?: ISODate;
    betaHcgValue?: number;
    betaHcgResult?: 'Positive' | 'Negative' | 'Pending';
    clinicalPregnancy?: 'Confirmed' | 'Not confirmed' | 'Pending';
    /** Each milestone is recorded separately — a positive beta-hCG never implies the next. */
    ongoingPregnancy?: 'Confirmed' | 'Not confirmed' | 'Pending' | 'Not applicable';
    liveBirth?: 'Recorded' | 'Not recorded' | 'Not applicable';
    outcomeNote?: string;
    clinicalPregnancyDate?: ISODate;
    gestationalSacs?: number;
    fetalHeartbeats?: number;
    ongoingDate?: ISODate;
    liveBirthDate?: ISODate;
    babies?: number;
    pregnancyLoss?: { date: ISODate; kind: 'Biochemical' | 'Miscarriage' | 'Ectopic' | 'Other'; note?: string };
  };
  notes: string;
  scenario?: string; // demo label for alternative pathways
  linkedFromCycleId?: string; // FET → originating cycle
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

/* ---------- Medication ---------- */
export type MedicationStatus = 'Upcoming' | 'Active' | 'Completed' | 'Discontinued';

export interface MedicationAdministration {
  id: string;
  date: ISODate;
  time: string;
  status: 'Given' | 'Pending' | 'Missed' | 'Self-administered';
  byUserId: string | null;
  note?: string;
}

export interface MedicationOrder {
  id: string; // MED-26-00001
  cycleId: string;
  coupleId: string;
  patientId: string;
  drug: string;
  category: string;
  dose: string; // entered by clinician — never computed
  route: string;
  frequency: string;
  startDate: ISODate;
  endDate: ISODate;
  prescriberId: string;
  status: MedicationStatus;
  remarks: string;
  /** Prescriptions are written in the EMR (system of record); this is its reference. */
  emrRef?: string;
  administrations: MedicationAdministration[];
}

/* ---------- Follicular monitoring ---------- */
export interface MonitoringVisit {
  id: string; // MON-26-00001
  cycleId: string;
  coupleId: string;
  patientId: string;
  date: ISODate;
  cycleDay: number;
  leftFollicles: number[]; // mm
  rightFollicles: number[]; // mm
  endometriumMm: number;
  estradiol?: number; // pg/mL
  lh?: number; // IU/L
  progesterone?: number; // ng/mL
  remarks: string;
  recordedById: string;
  reviewStatus: 'Pending Review' | 'Reviewed';
  reviewedById?: string;
  clinicianDecision?: string; // documented by clinician — never generated
}

/* ---------- Procedures ---------- */
export type ProcedureType = 'OPU' | 'IUI' | 'Embryo Transfer' | 'Frozen Embryo Transfer';

export interface Procedure {
  id: string; // PRC-26-0001
  type: ProcedureType;
  cycleId: string;
  coupleId: string;
  patientId: string;
  date: ISODate;
  time: string;
  doctorId: string;
  status: 'Scheduled' | 'Completed' | 'Cancelled';
  anaesthesia?: string;
  folliclesAspirated?: number;
  oocytesRetrieved?: number;
  embryoIds?: string[];
  findings: string;
  complications: string;
  notes: string;
  consentIds: string[];
  consentVerified: boolean;
  /** IUI specifics: which prepared sample was inseminated. */
  iui?: { sampleId: string; volumeMl: number; catheter: string; ease: 'Easy' | 'Moderate' | 'Difficult'; witnessId: string };
  /** Embryo transfer specifics. */
  transfer?: { embryoIds: string[]; catheter: string; ease: 'Easy' | 'Moderate' | 'Difficult'; witnessId: string };
}

/* ---------- Laboratory ---------- */
export interface SemenSample {
  id: string; // SMP-26-0001
  coupleId: string;
  patientId: string;
  cycleId: string | null;
  purpose: 'Diagnostic analysis' | 'Treatment (IVF/ICSI)' | 'IUI' | 'Cryopreservation';
  collectedAt: ISODateTime;
  collectionMethod: 'Masturbation (on-site)' | 'Masturbation (home, within 1 h)' | 'Surgical retrieval (TESA/PESA)' | 'Frozen-thawed';
  abstinenceDays: number;
  condition: string;
  volumeMl?: number;
  concentrationMillionPerMl?: number;
  progressiveMotilityPct?: number;
  normalFormsPct?: number;
  preparationMethod?: string;
  postPrepConcentration?: number;
  postPrepMotilityPct?: number;
  technicianId: string;
  completedAt?: ISODateTime;
  status: 'Collected' | 'Analysed' | 'Prepared' | 'Used' | 'Cryopreserved';
  remarks: string;
}

export type OocyteMaturity = 'GV' | 'MI' | 'MII' | 'Degenerated';
export type FertilisationResult = 'Pending' | '2PN' | '1PN' | '3PN' | '0PN' | 'Degenerated';

export interface Oocyte {
  id: string; // OOC-CYC-26-0001-01
  cycleId: string;
  coupleId: string;
  patientId: string;
  retrievalDate: ISODate;
  maturity: OocyteMaturity;
  fertilisationMethod?: 'Conventional IVF' | 'ICSI';
  fertilisationDate?: ISODate;
  fertilisationResult?: FertilisationResult;
  embryologistId: string;
  remarks: string;
  disposition?: 'Inseminated' | 'Vitrified' | 'Discarded' | 'Not used';
  /** Morphology features from the centre's oocyte-grading master — recorded by the embryologist, never computed. */
  grading?: OocyteGrading;
}

export interface OocyteGrading {
  features: Record<string, string>; // field key → option, e.g. { coc: 'Expanded', zona: 'Normal' }
  overall: string; // overall grade chosen by the embryologist from the master scale
  notes?: string;
  gradedById: string;
  gradedAt: ISODateTime;
}

/** Two-person check at a critical laboratory step (who did it, who witnessed it). */
export interface WitnessEvent {
  id: string; // WIT-26-00001
  cycleId: string | null;
  coupleId: string;
  step: 'OPU dish labelling' | 'Sperm–oocyte match' | 'Embryo transfer' | 'Embryo freezing' | 'Thaw' | 'IUI sample match' | 'Disposition';
  byUserId: string;
  witnessId: string;
  at: ISODateTime;
  reference: string;
  note?: string;
}

/* ---------- Tanks ---------- */
export interface Ln2Reading {
  id: string;
  tankId: string;
  at: ISODateTime;
  levelPct: number; // level after the action
  litresAdded: number; // 0 = level check only
  byUserId: string;
  note?: string;
}
export interface TankAlarm {
  id: string;
  tankId: string;
  raisedAt: ISODateTime;
  type: 'Low LN2' | 'Temperature rise' | 'Lid open' | 'Sensor fault' | 'Power';
  severity: 'Critical' | 'Warning';
  detail: string;
  status: 'Open' | 'Acknowledged' | 'Resolved';
  acknowledgedById?: string;
  acknowledgedAt?: ISODateTime;
  resolvedById?: string;
  resolvedAt?: ISODateTime;
  action?: string;
}
export interface TankMaintenance {
  id: string;
  tankId: string;
  kind: 'Vacuum / insulation check' | 'Sensor calibration' | 'Physical inventory audit' | 'Neck & lid inspection' | 'Cleaning';
  due: ISODate;
  status: 'Scheduled' | 'Done' | 'Overdue';
  doneOn?: ISODate;
  byUserId?: string;
  findings?: string;
}

export interface EmbryoDayObservation {
  day: number;
  date: ISODate;
  stage: string; // from development-stage master
  cellCount?: number;
  fragmentationPct?: number;
  grade?: string; // from selected grading master — entered by embryologist
  /** Which grading system the grade uses, and its components (e.g. expansion 4, ICM A, TE B). */
  gradingSystemId?: string;
  gradeParts?: Record<string, string>;
  observations: string;
  embryologistId: string;
  imageName?: string;
}

export type EmbryoStatus = 'In Culture' | 'Transferred' | 'Frozen' | 'Thawed' | 'Biopsied' | 'Discarded' | 'Arrested';

export interface EmbryoDisposition {
  id: string;
  type: 'Transferred' | 'Frozen' | 'Biopsied' | 'Discarded' | 'Thawed' | 'Other';
  at: ISODateTime;
  byUserId: string;
  authorisedById: string;
  reason: string;
  reference?: string; // procedure ID / cryo ID
}

export interface Embryo {
  id: string; // EMB-CYC-26-0001-01
  cycleId: string;
  coupleId: string;
  patientId: string;
  oocyteId: string;
  fertilisationMethod: 'Conventional IVF' | 'ICSI';
  createdOn: ISODate;
  gradingSystem: string;
  observations: EmbryoDayObservation[];
  status: EmbryoStatus;
  dispositions: EmbryoDisposition[];
  /** A disposition requested by an embryologist and awaiting authorisation. */
  pendingDisposition?: { type: EmbryoDisposition['type']; requestedById: string; at: ISODateTime; reason: string };
  /** Plan agreed by clinician and embryologist (selection) — recorded, never suggested by the system. */
  plan?: 'Transfer' | 'Freeze' | 'Discard' | 'Culture';
}

/* ---------- Cryostorage ---------- */
export interface CryoTank {
  id: string; // TNK-A
  name: string;
  branchId: string;
  laboratory: string;
  model: string;
  canisters: number;
  gobletsPerCanister: number;
  positionsPerGoblet: number;
  lastLN2FillDate: ISODate;
  status: 'In service' | 'Maintenance' | 'Alert';
  alertNote?: string;
  /** Current LN2 level (% of full) from the last reading. */
  ln2LevelPct?: number;
  capacityLitres?: number;
  /** Below this % the tank raises a Low LN2 alarm. */
  refillThresholdPct?: number;
}

export interface CryostorageLocation {
  tankId: string;
  canister: number;
  goblet: number;
  position: number;
}

export type CryoMaterial = 'Embryo' | 'Oocyte' | 'Sperm';

export interface CryoItem {
  id: string; // CRY-26-0001 (barcode label)
  materialType: CryoMaterial;
  materialIds: string[]; // embryo / oocyte / sample IDs on this device
  coupleId: string;
  patientId: string;
  cycleId: string | null;
  device: 'Cryotop' | 'Straw' | 'Vial';
  location: CryostorageLocation;
  frozenOn: ISODate;
  frozenById: string;
  status: 'Stored' | 'Thawed' | 'Transferred Out' | 'Disposed';
  storageValidTill: ISODate;
  /** Open finding from a physical inventory audit. */
  auditFlag?: string;
}

export interface CryostorageMovement {
  id: string;
  itemId: string;
  action: 'Freeze' | 'Move' | 'Thaw' | 'Transfer Out' | 'Dispose' | 'Audit Check';
  at: ISODateTime;
  from?: CryostorageLocation;
  to?: CryostorageLocation;
  byUserId: string;
  witnessId?: string;
  authorisedById?: string;
  reason: string;
}

/* ---------- Consent & compliance ---------- */
export interface ConsentType {
  id: string;
  name: string;
  appliesTo: 'Couple' | 'Cycle' | 'Procedure';
  procedureTypes: string[];
  validityMonths: number | null;
  description: string;
  demoTemplate: true; // every template is DEMO – REQUIRES LEGAL VALIDATION
}

export interface Consent {
  id: string; // CNS-26-0001
  consentTypeId: string;
  coupleId: string;
  cycleId: string | null;
  procedureId: string | null;
  /**
   * Pending = generated, not yet completed · Draft = being completed ·
   * Pending Signature = submitted for signing · Signed · Verified ·
   * Expired · Withdrawn · Superseded (replaced by a newer version).
   */
  status: 'Pending' | 'Draft' | 'Pending Signature' | 'Signed' | 'Verified' | 'Expired' | 'Withdrawn' | 'Superseded';
  signedOn: ISODate | null;
  signatories: string[];
  witnessName: string;
  documentName: string | null;
  verifiedById: string | null;
  verifiedOn: ISODate | null;
  expiresOn: ISODate | null;
  /** Document version of this consent instance (v1, v2 … when re-issued). */
  version?: number;
  /** Template version the document was generated from. */
  templateVersion?: string;
  /** Journey stage that triggered the consent (from the consent-mapping master). */
  stage?: string;
  /** Patient this consent is primarily for (both partners sign couple consents). */
  patientId?: string | null;
  /** Fields completed on the document (procedure details, interpreter, etc.). */
  fields?: Record<string, string>;
  consultantSigned?: boolean;
  signedAtTime?: string;
  supersededBy?: string;
  supersedes?: string;
  withdrawnReason?: string;
  createdAt?: ISODateTime;
}

export interface ComplianceTask {
  id: string;
  title: string;
  category: 'Registration' | 'Reporting' | 'Audit' | 'Training' | 'Equipment';
  dueDate: ISODate;
  status: 'Open' | 'In Progress' | 'Done';
  ownerId: string;
  note: string;
}

/* ---------- Billing ---------- */
export interface IvfPackage {
  id: string;
  name: string;
  cycleType: CycleType;
  /** Effective (discounted) price charged on assignment. */
  price: number;
  inclusions: string[];
  exclusions: string[];
  active: boolean;
  code?: string;
  category?: 'Assessment' | 'IUI' | 'IVF' | 'ICSI' | 'IVF + Freezing' | 'FET' | 'Custom';
  description?: string;
  basePrice?: number;
  validityDays?: number;
  items?: PackageItem[];
  excluded?: string[];
  cyclesIncluded?: number;
  milestones?: PackageMilestone[];
  refundPolicy?: string;
  /** Refund % of the unutilised value by cycle stage reached (configurable). */
  cancellationRules?: { untilStage: string; refundPct: number }[];
}

export interface InvoiceLine {
  description: string;
  category: 'Package' | 'Procedure' | 'Medication' | 'Laboratory' | 'Cryostorage' | 'Consultation' | 'Investigation';
  qty: number;
  rate: number;
  serviceCode?: string;
  /** Item-level discount (₹, not %). */
  discount?: number;
  taxCode?: string;
  taxRate?: number;
  /** Package utilisation that covers this line (amount 0 if fully covered). */
  packageAssignmentId?: string;
  note?: string;
}

export interface Invoice {
  id: string; // INV-26-0001
  coupleId: string;
  cycleId: string | null;
  packageId: string | null;
  date: ISODate;
  lines: InvoiceLine[];
  discount: number;
  /** Issued = Generated / Pending payment. */
  status: 'Draft' | 'Issued' | 'Partially Paid' | 'Paid' | 'Overdue' | 'Cancelled' | 'Refund Pending' | 'Partially Refunded' | 'Refunded' | 'Adjusted';
  createdById: string;
  patientId?: string | null;
  source?: 'Appointment' | 'Consultation' | 'Procedure' | 'Investigation' | 'Cycle' | 'Package' | 'Manual' | 'Estimate' | 'Cryostorage';
  sourceId?: string;
  estimateId?: string;
  packageAssignmentId?: string;
  dueDate?: ISODate;
  discountReason?: string;
  pendingDiscount?: { kind: 'Percent' | 'Fixed' | 'Waiver'; value: number; amount: number; reason: string; requestedById: string; at: ISODateTime };
  cancelReason?: string;
}

export interface Payment {
  id: string; // RCP-26-0001
  invoiceId: string;
  coupleId: string;
  date: ISODate;
  amount: number;
  mode: 'UPI' | 'Card' | 'Cash' | 'NEFT' | 'Cheque' | 'Bank Transfer' | 'Payment Gateway';
  reference: string;
  receivedById: string;
  /** Refunds are negative amounts with refund = true. */
  refund?: boolean;
  note?: string;
  /** Advance received before an invoice exists (invoiceId is ''). */
  advance?: boolean;
  time?: string;
  simulatedGateway?: boolean;
}

export interface PaymentAllocation {
  id: string; // ALC-26-0001
  paymentId: string;
  invoiceId: string;
  coupleId: string;
  amount: number;
  at: ISODateTime;
  byUserId: string;
}

export interface Refund {
  id: string; // RFD-26-0001
  paymentId: string;
  invoiceId: string | null;
  coupleId: string;
  amount: number;
  reason: string;
  source: 'Appointment' | 'Package' | 'Invoice' | 'Advance';
  sourceId?: string;
  status: 'Pending Approval' | 'Approved' | 'Rejected' | 'Processed';
  requestedById: string;
  requestedAt: ISODateTime;
  decidedById?: string;
  decidedAt?: ISODateTime;
  decisionNote?: string;
  processedAt?: ISODateTime;
  reference?: string;
}

export type ServiceCategory = 'Consultation' | 'Investigation' | 'Ultrasound' | 'Procedure' | 'Laboratory' | 'Embryology' | 'Cryostorage' | 'Medication' | 'Consumables' | 'Additional';
export interface ServiceItem {
  code: string; // SRV-CON-001
  name: string;
  category: ServiceCategory;
  description: string;
  price: number;
  unit: string;
  taxCode: string;
  department: string;
  packageEligible: boolean;
  allowDuplicate: boolean;
  active: boolean;
  /** Configurable charging rule, e.g. “per visit”, “per cycle”, “per year”. */
  chargingRule: string;
}

export interface PackageItem {
  serviceCode: string;
  qty: number;
}
export interface PackageMilestone {
  key: string;
  label: string;
  pct: number;
  trigger: string;
}
export interface PackageAssignment {
  id: string; // PKA-26-0001
  packageId: string;
  packageName: string;
  coupleId: string;
  cycleId: string | null;
  assignedOn: ISODate;
  validTill: ISODate;
  status: 'Active' | 'On Hold' | 'Expired' | 'Cancelled' | 'Closed';
  price: number;
  items: PackageItem[];
  excluded: string[];
  milestones: (PackageMilestone & { amount: number })[];
  invoiceId: string | null;
  assignedById: string;
  cancelReason?: string;
  history: { at: ISODateTime; byUserId: string; action: string; note?: string }[];
}
export interface PackageUtilisation {
  id: string; // PKU-26-00001
  assignmentId: string;
  serviceCode: string;
  qty: number;
  date: ISODate;
  sourceType: 'Appointment' | 'Procedure' | 'Monitoring' | 'Laboratory' | 'Manual';
  sourceId: string;
  cycleId: string | null;
  byUserId: string;
  status: 'Utilised' | 'Reversed';
}

export interface EstimateItem {
  serviceCode: string;
  qty: number;
  qtyMin?: number;
  qtyMax?: number;
  unitPrice: number;
  discount: number;
  taxRate: number;
  kind: 'Included' | 'Optional' | 'Conditional' | 'Excluded';
  include: boolean;
  condition?: string;
  /** Covered by the selected package (shown, never charged again). */
  packageCovered?: boolean;
}
export interface Estimate {
  id: string; // EST-26-0001
  rootId: string;
  version: number;
  coupleId: string;
  cycleId: string | null;
  doctorId: string;
  treatmentType: 'Fertility Assessment' | 'IUI' | 'IVF' | 'IVF with ICSI' | 'IVF with Embryo Freezing' | 'Frozen Embryo Transfer' | 'Additional IVF Cycle';
  method: 'Package' | 'Itemised';
  packageId: string | null;
  packagePrice: number | null;
  items: EstimateItem[];
  overallDiscount: number;
  status: 'Draft' | 'Generated' | 'Shared' | 'Pending Discussion' | 'Accepted' | 'Rejected' | 'Expired' | 'Revised' | 'Converted to Invoice' | 'Cancelled';
  createdAt: ISODateTime;
  createdById: string;
  generatedAt?: ISODateTime;
  validTill: ISODate | null;
  sharedVia?: string[];
  acknowledgement?: { by: string; date: ISODate; decision: string; remarks: string };
  revisionReason?: string;
  supersededBy?: string;
  convertedInvoiceId?: string;
  convertedById?: string;
  convertedAt?: ISODateTime;
  cancelReason?: string;
  notes?: string;
}

/* ---------- Masters, audit, notifications ---------- */
export type MasterKey =
  | 'treatmentTypes'
  | 'protocols'
  | 'procedureTypes'
  | 'medicationCategories'
  | 'investigationTypes'
  | 'gradingSystems'
  | 'developmentStages'
  | 'sampleTypes'
  | 'departments'
  | 'workflowStatuses'
  | 'resources'
  | 'medications'
  | 'oocyteMaturity'
  | 'fertilisationMethods'
  | 'cryoMaterials'
  | 'paymentModes';

export interface MasterItem {
  id: string;
  master: MasterKey;
  code: string;
  label: string;
  meta?: Record<string, string>;
  active: boolean;
  order: number;
}

export interface AuditEvent {
  id: string;
  at: ISODateTime;
  userId: string;
  roleId: RoleId;
  entity: string;
  entityId: string;
  action: string;
  summary: string;
  prevStatus?: string;
  newStatus?: string;
  reason?: string;
}

export interface AppNotification {
  id: string;
  at: ISODateTime;
  title: string;
  body: string;
  link: string;
  roles: RoleId[];
  read: boolean;
  severity: 'info' | 'warning' | 'danger' | 'success';
}

export interface MetaRecord {
  key: string;
  value: string;
}
