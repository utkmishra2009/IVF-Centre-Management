/* ==========================================================================
   Role-based access (DEMONSTRATION ONLY — enforced in the browser, therefore
   NOT a security control. Production deployments must enforce permissions
   on the server.)
   ========================================================================== */
import type { RoleId } from '../types/entities';

export type ModuleKey =
  | 'dashboard'
  | 'patients'
  | 'appointments'
  | 'clinical'
  | 'cycles'
  | 'monitoring'
  | 'procedures'
  | 'embryology'
  | 'andrology'
  | 'cryostorage'
  | 'compliance'
  | 'billing'
  | 'reports'
  | 'academy'
  | 'demo'
  | 'administration'
  | 'settings'
  | 'tasks';

export type Access = 'full' | 'view';

export type Action =
  | 'patient.register'
  | 'patient.edit'
  | 'appointment.manage'
  | 'appointment.arrive'
  | 'clinical.write'
  | 'clinical.finalise'
  | 'cycle.create'
  | 'cycle.advance'
  | 'cycle.authoriseException'
  | 'medication.prescribe'
  | 'medication.administer'
  | 'monitoring.record'
  | 'monitoring.review'
  | 'procedure.document'
  | 'lab.oocyte'
  | 'lab.fertilisation'
  | 'lab.embryo'
  | 'lab.disposition.authorise'
  | 'andrology.record'
  | 'cryo.store'
  | 'cryo.move'
  | 'cryo.dispose.authorise'
  | 'consent.record'
  | 'consent.verify'
  | 'compliance.manage'
  | 'billing.invoice'
  | 'billing.payment'
  | 'billing.packages'
  | 'billing.approve'
  | 'reports.clinical'
  | 'reports.financial'
  | 'admin.users'
  | 'admin.masters'
  | 'demo.reset'
  | 'document.print'
  | 'data.export';

export const ACTION_LABELS: Record<Action, string> = {
  'patient.register': 'Register couples & patients',
  'patient.edit': 'Edit demographics',
  'appointment.manage': 'Create / reschedule / cancel appointments',
  'appointment.arrive': 'Mark arrival & completion',
  'clinical.write': 'Write clinical assessments',
  'clinical.finalise': 'Finalise clinical notes',
  'cycle.create': 'Create treatment cycles',
  'cycle.advance': 'Complete cycle stages',
  'cycle.authoriseException': 'Authorise workflow exceptions',
  'medication.prescribe': 'Prescribe medication',
  'medication.administer': 'Record medication administration',
  'monitoring.record': 'Record monitoring scans',
  'monitoring.review': 'Review scans & document decisions',
  'procedure.document': 'Document procedures',
  'lab.oocyte': 'Record oocytes',
  'lab.fertilisation': 'Record fertilisation',
  'lab.embryo': 'Record embryo development & grading',
  'lab.disposition.authorise': 'Authorise embryo dispositions',
  'andrology.record': 'Record semen analysis & preparation',
  'cryo.store': 'Store biological material',
  'cryo.move': 'Move / thaw stored material',
  'cryo.dispose.authorise': 'Authorise disposal of stored material',
  'consent.record': 'Record consents',
  'consent.verify': 'Verify consents',
  'compliance.manage': 'Manage regulatory tasks',
  'billing.invoice': 'Create invoices',
  'billing.payment': 'Record payments',
  'billing.packages': 'Configure packages & charges',
  'billing.approve': 'Approve discounts, waivers, refunds & package extensions',
  'reports.clinical': 'View clinical reports',
  'reports.financial': 'View financial reports',
  'admin.users': 'Manage users & roles',
  'admin.masters': 'Configure masters',
  'demo.reset': 'Reset demo data',
  'document.print': 'Print documents & worklists',
  'data.export': 'Export registers (CSV)',
};

interface RoleAccess {
  home: ModuleKey;
  modules: Partial<Record<ModuleKey, Access>>;
  actions: Action[];
}

const COMMON: Partial<Record<ModuleKey, Access>> = { dashboard: 'full', tasks: 'full', academy: 'full', demo: 'full', settings: 'full' };
const ALL_ACTIONS = Object.keys(ACTION_LABELS) as Action[];

export const ROLE_ACCESS: Record<RoleId, RoleAccess> = {
  admin: {
    home: 'dashboard',
    modules: {
      ...COMMON,
      patients: 'full',
      appointments: 'full',
      clinical: 'full',
      cycles: 'full',
      monitoring: 'full',
      procedures: 'full',
      embryology: 'full',
      andrology: 'full',
      cryostorage: 'full',
      compliance: 'full',
      billing: 'full',
      reports: 'full',
      administration: 'full',
    },
    actions: ALL_ACTIONS,
  },
  specialist: {
    home: 'dashboard',
    modules: {
      ...COMMON,
      patients: 'full',
      appointments: 'full',
      clinical: 'full',
      cycles: 'full',
      monitoring: 'full',
      procedures: 'full',
      embryology: 'view',
      andrology: 'view',
      cryostorage: 'view',
      compliance: 'full',
      reports: 'view',
    },
    actions: [
      'patient.edit',
      'appointment.manage',
      'appointment.arrive',
      'clinical.write',
      'clinical.finalise',
      'cycle.create',
      'cycle.advance',
      'cycle.authoriseException',
      'medication.prescribe',
      'monitoring.record',
      'monitoring.review',
      'procedure.document',
      'lab.disposition.authorise',
      'cryo.dispose.authorise',
      'consent.record',
      'consent.verify',
      'reports.clinical',
      'demo.reset',
      'document.print',
      'data.export',
    ],
  },
  nurse: {
    home: 'dashboard',
    modules: {
      ...COMMON,
      patients: 'view',
      appointments: 'full',
      cycles: 'view',
      monitoring: 'full',
      procedures: 'view',
      compliance: 'view',
    },
    actions: ['appointment.arrive', 'medication.administer', 'monitoring.record', 'consent.record', 'demo.reset', 'document.print'],
  },
  embryologist: {
    home: 'embryology',
    modules: {
      ...COMMON,
      patients: 'view',
      cycles: 'view',
      procedures: 'view',
      embryology: 'full',
      andrology: 'view',
      cryostorage: 'full',
      compliance: 'view',
      reports: 'view',
    },
    actions: ['lab.oocyte', 'lab.fertilisation', 'lab.embryo', 'lab.disposition.authorise', 'cryo.store', 'cryo.move', 'reports.clinical', 'demo.reset', 'document.print', 'data.export'],
  },
  andrologist: {
    home: 'andrology',
    modules: { ...COMMON, patients: 'view', cycles: 'view', andrology: 'full', cryostorage: 'view' },
    actions: ['andrology.record', 'cryo.store', 'demo.reset', 'document.print'],
  },
  receptionist: {
    home: 'appointments',
    modules: { ...COMMON, patients: 'full', appointments: 'full', compliance: 'view', billing: 'view' },
    actions: ['patient.register', 'patient.edit', 'appointment.manage', 'appointment.arrive', 'consent.record', 'billing.payment', 'demo.reset', 'document.print'],
  },
  billing: {
    home: 'billing',
    modules: { ...COMMON, patients: 'view', billing: 'full', reports: 'view' },
    actions: ['billing.invoice', 'billing.payment', 'billing.packages', 'reports.financial', 'demo.reset', 'document.print', 'data.export'],
  },
  manager: {
    home: 'dashboard',
    modules: {
      ...COMMON,
      patients: 'view',
      appointments: 'view',
      clinical: 'view',
      cycles: 'view',
      monitoring: 'view',
      procedures: 'view',
      embryology: 'view',
      andrology: 'view',
      cryostorage: 'view',
      compliance: 'view',
      billing: 'full',
      reports: 'full',
    },
    actions: ['reports.clinical', 'reports.financial', 'compliance.manage', 'billing.approve', 'demo.reset', 'document.print', 'data.export'],
  },
  ot: {
    home: 'procedures',
    modules: { ...COMMON, patients: 'view', appointments: 'view', cycles: 'view', procedures: 'full', compliance: 'view' },
    actions: ['appointment.arrive', 'demo.reset', 'document.print'],
  },
  accounts: {
    home: 'billing',
    modules: { ...COMMON, patients: 'view', billing: 'full', reports: 'full' },
    actions: ['billing.invoice', 'billing.payment', 'billing.packages', 'billing.approve', 'reports.financial', 'demo.reset', 'document.print', 'data.export'],
  },
  counsellor: {
    home: 'patients',
    modules: { ...COMMON, patients: 'view', appointments: 'view', cycles: 'view', compliance: 'full', billing: 'view' },
    actions: ['consent.record', 'demo.reset', 'document.print'],
  },
};

export function moduleAccess(role: RoleId, module: ModuleKey): Access | null {
  return ROLE_ACCESS[role].modules[module] ?? null;
}

export function can(role: RoleId, action: Action): boolean {
  return ROLE_ACCESS[role].actions.includes(action);
}
