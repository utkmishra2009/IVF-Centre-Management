/* ==========================================================================
   Service catalogue & package master — FICTIONAL DEMO PRICES (INR).
   Tax codes are illustrative; tax applicability and rates must be confirmed
   by the centre’s finance / legal advisers before production use.
   ========================================================================== */
import type { IvfPackage, ServiceItem } from '../types/entities';

const S = (code: string, name: string, category: ServiceItem['category'], price: number, o: Partial<ServiceItem> = {}): ServiceItem => ({
  code, name, category, price, description: o.description ?? name, unit: o.unit ?? 'per service', taxCode: o.taxCode ?? 'EXEMPT', department: o.department ?? 'Reproductive Medicine',
  packageEligible: o.packageEligible ?? true, allowDuplicate: o.allowDuplicate ?? false, active: o.active ?? true, chargingRule: o.chargingRule ?? 'Charged when the service is performed',
});

export const SERVICES: ServiceItem[] = [
  // Consultation
  S('SRV-CON-001', 'Initial Fertility Consultation', 'Consultation', 1500, { chargingRule: 'Per visit' }),
  S('SRV-CON-002', 'Follow-up Consultation', 'Consultation', 800, { chargingRule: 'Per visit', allowDuplicate: true }),
  S('SRV-CON-003', 'Specialist Consultation (Senior Consultant)', 'Consultation', 2500, { chargingRule: 'Per visit' }),
  S('SRV-CON-004', 'Couple Consultation', 'Consultation', 2000, { chargingRule: 'One charge per couple visit' }),
  S('SRV-CON-005', 'Counselling Session', 'Consultation', 1200, { department: 'Counselling' }),
  S('SRV-CON-006', 'Andrology Consultation', 'Consultation', 1500, { department: 'Andrology' }),
  S('SRV-CON-007', 'Nursing Assessment', 'Consultation', 500, { department: 'Nursing' }),
  // Investigations
  S('SRV-INV-001', 'Semen Analysis', 'Investigation', 1200, { department: 'Andrology' }),
  S('SRV-INV-002', 'Hormonal Investigations (FSH, LH, E2, TSH, PRL)', 'Investigation', 4200, { department: 'Laboratory' }),
  S('SRV-INV-003', 'AMH', 'Investigation', 2500, { department: 'Laboratory' }),
  S('SRV-INV-004', 'Infection Screening (HIV, HBsAg, HCV, VDRL)', 'Investigation', 2800, { department: 'Laboratory' }),
  S('SRV-INV-005', 'Serum Beta-hCG', 'Investigation', 900, { department: 'Laboratory', allowDuplicate: true }),
  // Ultrasound
  S('SRV-USG-001', 'Baseline Ultrasound (AFC)', 'Ultrasound', 1800, { department: 'Ultrasound' }),
  S('SRV-USG-002', 'Ultrasound Monitoring (Follicular Scan)', 'Ultrasound', 1200, { department: 'Ultrasound', allowDuplicate: true, unit: 'per scan' }),
  // Procedures
  S('SRV-PRC-001', 'OPU Procedure', 'Procedure', 25000, { department: 'Procedure Theatre' }),
  S('SRV-PRC-002', 'Embryo Transfer', 'Procedure', 12000, { department: 'Procedure Theatre' }),
  S('SRV-PRC-003', 'Frozen Embryo Transfer', 'Procedure', 15000, { department: 'Procedure Theatre' }),
  S('SRV-PRC-004', 'Anaesthesia (IV sedation)', 'Procedure', 6000, { department: 'Anaesthesia', packageEligible: false }),
  S('SRV-PRC-005', 'Intrauterine Insemination (IUI)', 'Procedure', 8000, { department: 'Procedure Room' }),
  S('SRV-PRC-006', 'Surgical Sperm Retrieval (TESA)', 'Procedure', 22000, { department: 'Procedure Theatre', packageEligible: false }),
  // Laboratory / Embryology
  S('SRV-LAB-001', 'IVF Laboratory Services (conventional insemination)', 'Embryology', 35000, { department: 'Embryology Laboratory', chargingRule: 'Per cycle' }),
  S('SRV-LAB-002', 'ICSI Procedure', 'Embryology', 20000, { department: 'Embryology Laboratory', chargingRule: 'Per cycle' }),
  S('SRV-LAB-003', 'Extended Embryo Culture (to Day 5)', 'Embryology', 10000, { department: 'Embryology Laboratory' }),
  S('SRV-LAB-004', 'Assisted Hatching', 'Embryology', 8000, { department: 'Embryology Laboratory', packageEligible: false }),
  S('SRV-LAB-005', 'Sperm Preparation (andrology)', 'Laboratory', 3000, { department: 'Andrology' }),
  // Cryostorage
  S('SRV-CRY-001', 'Embryo Freezing (vitrification)', 'Cryostorage', 25000, { department: 'Embryology Laboratory', taxCode: 'GST18' }),
  S('SRV-CRY-002', 'Embryo Thawing', 'Cryostorage', 10000, { department: 'Embryology Laboratory' }),
  S('SRV-CRY-003', 'Initial Storage (first year)', 'Cryostorage', 15000, { department: 'Embryology Laboratory', taxCode: 'GST18', chargingRule: 'Per year' }),
  S('SRV-CRY-004', 'Annual Storage Renewal', 'Cryostorage', 15000, { department: 'Embryology Laboratory', taxCode: 'GST18', chargingRule: 'Per year', allowDuplicate: true }),
  S('SRV-CRY-005', 'Oocyte Freezing', 'Cryostorage', 30000, { department: 'Embryology Laboratory', taxCode: 'GST18' }),
  // Medication / consumables / other
  S('SRV-MED-001', 'Stimulation Medication (estimate)', 'Medication', 62000, { department: 'Pharmacy', taxCode: 'GST12', packageEligible: false, chargingRule: 'As dispensed' }),
  S('SRV-MED-002', 'Luteal Support Medication', 'Medication', 6500, { department: 'Pharmacy', taxCode: 'GST12', packageEligible: false }),
  S('SRV-CNS-001', 'Procedure Consumables Kit', 'Consumables', 3500, { department: 'Procedure Theatre', taxCode: 'GST12', packageEligible: false }),
  S('SRV-ADD-001', 'Medical Report Copy', 'Additional', 300, { department: 'Front Office', allowDuplicate: true, packageEligible: false }),
  S('SRV-ADD-002', 'Genetic Testing Coordination (external lab)', 'Additional', 5000, { packageEligible: false, active: false }),
];

export const SERVICE_BY_CODE = Object.fromEntries(SERVICES.map((s) => [s.code, s])) as Record<string, ServiceItem>;

const MS = (pcts: [string, string, number, string][]) => pcts.map(([key, label, pct, trigger]) => ({ key, label, pct, trigger }));
const STD_MS = MS([['booking', 'Booking / registration advance', 20, 'At package assignment'], ['initiation', 'Treatment initiation', 30, 'Cycle start'], ['pre-opu', 'Before OPU', 30, 'Before oocyte retrieval'], ['final', 'Final settlement', 20, 'Before embryo transfer']]);
const RULES = [{ untilStage: 'Before stimulation', refundPct: 80 }, { untilStage: 'Before OPU', refundPct: 50 }, { untilStage: 'After OPU', refundPct: 0 }];

const P = (p: IvfPackage): IvfPackage => ({ ...p, inclusions: (p.items ?? []).map((i) => `${SERVICE_BY_CODE[i.serviceCode]?.name ?? i.serviceCode} × ${i.qty}`), exclusions: (p.excluded ?? []).map((c) => SERVICE_BY_CODE[c]?.name ?? c) });

export const PACKAGE_MASTER: IvfPackage[] = [
  P({ id: 'PKG-IVF', code: 'PKG-IVF', name: 'Basic IVF Package', category: 'IVF', cycleType: 'IVF', basePrice: 155000, price: 145000, validityDays: 180, cyclesIncluded: 1, active: true, description: 'One conventional IVF cycle from consultation to one fresh embryo transfer.', items: [{ serviceCode: 'SRV-CON-001', qty: 1 }, { serviceCode: 'SRV-CON-002', qty: 3 }, { serviceCode: 'SRV-USG-002', qty: 5 }, { serviceCode: 'SRV-PRC-001', qty: 1 }, { serviceCode: 'SRV-LAB-001', qty: 1 }, { serviceCode: 'SRV-LAB-003', qty: 1 }, { serviceCode: 'SRV-PRC-002', qty: 1 }], excluded: ['SRV-PRC-004', 'SRV-MED-001', 'SRV-MED-002', 'SRV-CRY-001', 'SRV-CRY-003', 'SRV-INV-004'], milestones: STD_MS, refundPolicy: 'Unutilised value refundable per stage rules after authorised approval; medication and anaesthesia never refundable once dispensed.', cancellationRules: RULES, inclusions: [], exclusions: [] }),
  P({ id: 'PKG-ICSI', code: 'PKG-ICSI', name: 'IVF with ICSI Package', category: 'ICSI', cycleType: 'ICSI', basePrice: 185000, price: 175000, validityDays: 180, cyclesIncluded: 1, active: true, description: 'One ICSI cycle including laboratory, OPU and one fresh transfer.', items: [{ serviceCode: 'SRV-CON-001', qty: 1 }, { serviceCode: 'SRV-CON-002', qty: 3 }, { serviceCode: 'SRV-USG-002', qty: 5 }, { serviceCode: 'SRV-PRC-001', qty: 1 }, { serviceCode: 'SRV-LAB-002', qty: 1 }, { serviceCode: 'SRV-LAB-005', qty: 1 }, { serviceCode: 'SRV-LAB-003', qty: 1 }, { serviceCode: 'SRV-PRC-002', qty: 1 }], excluded: ['SRV-PRC-004', 'SRV-MED-001', 'SRV-MED-002', 'SRV-CRY-001', 'SRV-CRY-003', 'SRV-LAB-004'], milestones: STD_MS, refundPolicy: 'As Basic IVF Package.', cancellationRules: RULES, inclusions: [], exclusions: [] }),
  P({ id: 'PKG-IVFF', code: 'PKG-IVFF', name: 'IVF with Embryo Freezing Package', category: 'IVF + Freezing', cycleType: 'ICSI', basePrice: 225000, price: 210000, validityDays: 365, cyclesIncluded: 1, active: true, description: 'ICSI cycle plus vitrification and first-year storage of surplus embryos.', items: [{ serviceCode: 'SRV-CON-001', qty: 1 }, { serviceCode: 'SRV-CON-002', qty: 4 }, { serviceCode: 'SRV-USG-002', qty: 6 }, { serviceCode: 'SRV-PRC-001', qty: 1 }, { serviceCode: 'SRV-LAB-002', qty: 1 }, { serviceCode: 'SRV-LAB-003', qty: 1 }, { serviceCode: 'SRV-PRC-002', qty: 1 }, { serviceCode: 'SRV-CRY-001', qty: 1 }, { serviceCode: 'SRV-CRY-003', qty: 1 }], excluded: ['SRV-PRC-004', 'SRV-MED-001', 'SRV-MED-002', 'SRV-CRY-004'], milestones: STD_MS, refundPolicy: 'Freezing and storage portions non-refundable once performed.', cancellationRules: RULES, inclusions: [], exclusions: [] }),
  P({ id: 'PKG-FET', code: 'PKG-FET', name: 'Frozen Embryo Transfer Package', category: 'FET', cycleType: 'FET', basePrice: 70000, price: 65000, validityDays: 120, cyclesIncluded: 1, active: true, description: 'Endometrial preparation monitoring, thaw and one frozen transfer.', items: [{ serviceCode: 'SRV-CON-002', qty: 2 }, { serviceCode: 'SRV-USG-002', qty: 3 }, { serviceCode: 'SRV-CRY-002', qty: 1 }, { serviceCode: 'SRV-PRC-003', qty: 1 }], excluded: ['SRV-MED-002', 'SRV-LAB-004'], milestones: MS([['booking', 'Booking advance', 40, 'At assignment'], ['final', 'Before thaw', 60, 'Before embryo thawing']]), refundPolicy: 'Thaw and transfer portion non-refundable after thawing.', cancellationRules: [{ untilStage: 'Before thaw', refundPct: 70 }, { untilStage: 'After thaw', refundPct: 0 }], inclusions: [], exclusions: [] }),
  P({ id: 'PKG-IUI', code: 'PKG-IUI', name: 'IUI Package', category: 'IUI', cycleType: 'IUI', basePrice: 28000, price: 25000, validityDays: 60, cyclesIncluded: 1, active: true, description: 'One stimulated IUI cycle.', items: [{ serviceCode: 'SRV-CON-002', qty: 2 }, { serviceCode: 'SRV-USG-002', qty: 4 }, { serviceCode: 'SRV-LAB-005', qty: 1 }, { serviceCode: 'SRV-PRC-005', qty: 1 }], excluded: ['SRV-MED-001'], milestones: MS([['booking', 'Booking', 50, 'At assignment'], ['final', 'Before IUI', 50, 'Before insemination']]), refundPolicy: 'Refund of unutilised value before insemination per policy.', cancellationRules: [{ untilStage: 'Before IUI', refundPct: 60 }, { untilStage: 'After IUI', refundPct: 0 }], inclusions: [], exclusions: [] }),
  P({ id: 'PKG-ASSESS', code: 'PKG-ASSESS', name: 'Fertility Assessment Package', category: 'Assessment', cycleType: 'IVF', basePrice: 13900, price: 11500, validityDays: 60, cyclesIncluded: 0, active: true, description: 'Couple work-up: consultations, core investigations and baseline scan.', items: [{ serviceCode: 'SRV-CON-004', qty: 1 }, { serviceCode: 'SRV-CON-002', qty: 1 }, { serviceCode: 'SRV-INV-002', qty: 1 }, { serviceCode: 'SRV-INV-003', qty: 1 }, { serviceCode: 'SRV-INV-001', qty: 1 }, { serviceCode: 'SRV-USG-001', qty: 1 }], excluded: ['SRV-INV-004'], milestones: MS([['full', 'Full payment', 100, 'At assignment']]), refundPolicy: 'Unutilised investigations refundable within validity.', cancellationRules: [{ untilStage: 'Any', refundPct: 100 }], inclusions: [], exclusions: [] }),
  P({ id: 'PKG-CUSTOM', code: 'PKG-CUSTOM', name: 'Custom IVF Package (legacy, withdrawn)', category: 'Custom', cycleType: 'IVF', basePrice: 160000, price: 150000, validityDays: 180, cyclesIncluded: 1, active: false, description: 'Withdrawn custom package kept for history.', items: [{ serviceCode: 'SRV-CON-002', qty: 2 }, { serviceCode: 'SRV-PRC-001', qty: 1 }], excluded: [], milestones: MS([['full', 'Full payment', 100, 'At assignment']]), refundPolicy: '—', cancellationRules: RULES, inclusions: [], exclusions: [] }),
];
