import Dexie, { type Table } from 'dexie';
import type {
  Appointment,
  AppNotification,
  AuditEvent,
  Branch,
  ClinicalAssessment,
  ComplianceTask,
  Consent,
  ConsentType,
  Couple,
  DocumentRecord,
  Estimate,
  PackageAssignment,
  PackageUtilisation,
  PaymentAllocation,
  Refund,
  ServiceItem,
  HmisPatient,
  CryoItem,
  CryoTank,
  CryostorageMovement,
  Embryo,
  Investigation,
  Invoice,
  IvfPackage,
  MasterItem,
  MedicationOrder,
  MetaRecord,
  MonitoringVisit,
  Oocyte,
  Patient,
  Payment,
  Procedure,
  SemenSample,
  TreatmentCycle,
  User,
} from '../types/entities';

/**
 * IndexedDB database (Dexie). Every table is keyed by the entity's stable
 * string ID. Secondary indexes cover the joins the UI performs most often
 * (coupleId, cycleId, patientId, date, status).
 */
export class IvfDatabase extends Dexie {
  users!: Table<User, string>;
  branches!: Table<Branch, string>;
  patients!: Table<Patient, string>;
  couples!: Table<Couple, string>;
  appointments!: Table<Appointment, string>;
  assessments!: Table<ClinicalAssessment, string>;
  investigations!: Table<Investigation, string>;
  cycles!: Table<TreatmentCycle, string>;
  medications!: Table<MedicationOrder, string>;
  monitoring!: Table<MonitoringVisit, string>;
  procedures!: Table<Procedure, string>;
  semenSamples!: Table<SemenSample, string>;
  oocytes!: Table<Oocyte, string>;
  embryos!: Table<Embryo, string>;
  cryoTanks!: Table<CryoTank, string>;
  cryoItems!: Table<CryoItem, string>;
  cryoMovements!: Table<CryostorageMovement, string>;
  consentTypes!: Table<ConsentType, string>;
  consents!: Table<Consent, string>;
  complianceTasks!: Table<ComplianceTask, string>;
  packages!: Table<IvfPackage, string>;
  invoices!: Table<Invoice, string>;
  payments!: Table<Payment, string>;
  masters!: Table<MasterItem, string>;
  audit!: Table<AuditEvent, string>;
  notifications!: Table<AppNotification, string>;
  meta!: Table<MetaRecord, string>;
  hmis!: Table<HmisPatient, string>;
  documents!: Table<DocumentRecord, string>;
  services!: Table<ServiceItem, string>;
  allocations!: Table<PaymentAllocation, string>;
  refunds!: Table<Refund, string>;
  packageAssignments!: Table<PackageAssignment, string>;
  packageUtilisation!: Table<PackageUtilisation, string>;
  estimates!: Table<Estimate, string>;
  witnessEvents!: Table<import('../types/entities').WitnessEvent, string>;
  ln2Log!: Table<import('../types/entities').Ln2Reading, string>;
  tankAlarms!: Table<import('../types/entities').TankAlarm, string>;
  tankMaintenance!: Table<import('../types/entities').TankMaintenance, string>;

  constructor(name = 'sofscript-ivf-demo') {
    super(name);
    this.version(1).stores({
      users: 'id, username, roleId',
      branches: 'id',
      patients: 'id, coupleId, uhid, sex, lastName',
      couples: 'id, femaleId, maleId, status, consultantId, branchId, registeredOn',
      appointments: 'id, coupleId, patientId, cycleId, date, doctorId, status, type',
      assessments: 'id, coupleId, patientId, kind, state, date',
      investigations: 'id, coupleId, patientId, cycleId, test, date',
      cycles: 'id, coupleId, status, type, consultantId, startDate, currentStage',
      medications: 'id, cycleId, coupleId, patientId, status',
      monitoring: 'id, cycleId, coupleId, date, reviewStatus',
      procedures: 'id, cycleId, coupleId, type, date, status',
      semenSamples: 'id, coupleId, cycleId, status',
      oocytes: 'id, cycleId, coupleId, maturity',
      embryos: 'id, cycleId, coupleId, oocyteId, status',
      cryoTanks: 'id, branchId',
      cryoItems: 'id, coupleId, cycleId, materialType, status, location.tankId',
      cryoMovements: 'id, itemId, at, action',
      consentTypes: 'id',
      consents: 'id, coupleId, cycleId, procedureId, consentTypeId, status',
      complianceTasks: 'id, status, dueDate',
      packages: 'id, cycleType',
      invoices: 'id, coupleId, cycleId, status, date',
      payments: 'id, invoiceId, coupleId, date',
      masters: 'id, master',
      audit: 'id, at, entity, entityId, userId',
      notifications: 'id, at, read',
      meta: 'key',
    });
    // v2 — simulated HMIS master patient index and the couple document repository
    this.version(2).stores({
      hmis: 'uhid, mobile, lastName, sex',
      documents: 'id, coupleId, cycleId, category',
    });
    // v3 — appointment/billing/package/estimate business modules
    this.version(3).stores({
      services: 'code, category, active',
      allocations: 'id, paymentId, invoiceId, coupleId',
      refunds: 'id, paymentId, invoiceId, coupleId, status',
      packageAssignments: 'id, packageId, coupleId, cycleId, status',
      packageUtilisation: 'id, assignmentId, serviceCode, sourceId, cycleId',
      estimates: 'id, rootId, coupleId, cycleId, status',
    });
    // v4 — clinical & laboratory release: witnessing, tank LN2 log, alarms, maintenance
    this.version(4).stores({
      witnessEvents: 'id, cycleId, coupleId, step, at',
      ln2Log: 'id, tankId, at',
      tankAlarms: 'id, tankId, status, raisedAt',
      tankMaintenance: 'id, tankId, status, due',
    });
  }
}

export const db = new IvfDatabase();

export const ALL_TABLES = [
  'users',
  'branches',
  'patients',
  'couples',
  'appointments',
  'assessments',
  'investigations',
  'cycles',
  'medications',
  'monitoring',
  'procedures',
  'semenSamples',
  'oocytes',
  'embryos',
  'cryoTanks',
  'cryoItems',
  'cryoMovements',
  'consentTypes',
  'consents',
  'complianceTasks',
  'packages',
  'invoices',
  'payments',
  'masters',
  'audit',
  'notifications',
  'meta',
  'hmis',
  'documents',
  'services',
  'allocations',
  'refunds',
  'packageAssignments',
  'packageUtilisation',
  'estimates',
  'witnessEvents',
  'ln2Log',
  'tankAlarms',
  'tankMaintenance',
] as const;

export type TableName = (typeof ALL_TABLES)[number];
