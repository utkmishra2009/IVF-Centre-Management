import type { CycleStage, CycleType, StageKey } from '../types/entities';

export interface StageTemplate {
  key: StageKey;
  label: string;
  department: string;
  documentation: string[];
  /** Stages that must be Completed (or have an authorised exception) first. */
  requires: StageKey[];
}

const S = (key: StageKey, label: string, department: string, documentation: string[], requires: StageKey[]): StageTemplate => ({
  key,
  label,
  department,
  documentation,
  requires,
});

/**
 * Cycle pathways differ by treatment type. Not every cycle reaches every stage,
 * and no stage implies a successful outcome — completion only reflects what
 * was actually documented.
 */
export const STAGE_TEMPLATES: Record<CycleType, StageTemplate[]> = {
  IVF: [
    S('initiated', 'Cycle initiated', 'Reproductive Medicine', ['Cycle registration', 'Treatment consent'], []),
    S('protocol', 'Treatment protocol assigned', 'Reproductive Medicine', ['Protocol & medication plan'], ['initiated']),
    S('stimulation', 'Ovarian stimulation started', 'Nursing', ['Medication administration record'], ['protocol']),
    S('monitoring', 'Follicular monitoring', 'Ultrasound', ['Monitoring visits', 'Consultant review'], ['stimulation']),
    S('trigger', 'Trigger injection', 'Reproductive Medicine', ['Clinician trigger decision', 'Administration time'], ['monitoring']),
    S('opu', 'Ovum pickup (OPU)', 'Procedure Theatre', ['OPU consent', 'OPU procedure note'], ['trigger']),
    S('fertilisation', 'Fertilisation', 'Embryology Laboratory', ['Sperm preparation', 'Insemination / ICSI record', 'Fertilisation check'], ['opu']),
    S('development', 'Embryo development', 'Embryology Laboratory', ['Day-wise observations'], ['fertilisation']),
    S('selection', 'Embryo selection', 'Embryology Laboratory', ['Grading', 'Clinician–embryologist decision'], ['development']),
    S('transfer', 'Embryo transfer / freezing', 'Procedure Theatre', ['ET consent', 'Transfer note or vitrification record'], ['selection']),
    S('followup', 'Pregnancy follow-up', 'Reproductive Medicine', ['Beta-hCG result', 'Follow-up note'], ['transfer']),
  ],
  ICSI: [],
  IUI: [
    S('initiated', 'Cycle initiated', 'Reproductive Medicine', ['Cycle registration'], []),
    S('protocol', 'Treatment protocol assigned', 'Reproductive Medicine', ['Ovulation induction plan'], ['initiated']),
    S('stimulation', 'Ovulation induction', 'Nursing', ['Medication administration record'], ['protocol']),
    S('monitoring', 'Follicular monitoring', 'Ultrasound', ['Monitoring visits', 'Consultant review'], ['stimulation']),
    S('trigger', 'Trigger injection', 'Reproductive Medicine', ['Clinician trigger decision'], ['monitoring']),
    S('iui', 'Intrauterine insemination', 'Procedure Room', ['IUI consent', 'Sperm preparation', 'IUI note'], ['trigger']),
    S('followup', 'Pregnancy follow-up', 'Reproductive Medicine', ['Beta-hCG result'], ['iui']),
  ],
  FET: [
    S('initiated', 'Cycle initiated', 'Reproductive Medicine', ['Cycle registration', 'Frozen embryo selection'], []),
    S('endometrial_prep', 'Endometrial preparation', 'Nursing', ['Oestrogen schedule'], ['initiated']),
    S('monitoring', 'Endometrial monitoring', 'Ultrasound', ['Endometrial scans', 'Consultant review'], ['endometrial_prep']),
    S('thaw', 'Embryo thaw', 'Embryology Laboratory', ['Thaw record', 'Survival assessment'], ['monitoring']),
    S('transfer', 'Frozen embryo transfer', 'Procedure Room', ['ET consent', 'Transfer note'], ['thaw']),
    S('followup', 'Pregnancy follow-up', 'Reproductive Medicine', ['Beta-hCG result'], ['transfer']),
  ],
};
STAGE_TEMPLATES.ICSI = STAGE_TEMPLATES.IVF.map((s) =>
  s.key === 'fertilisation' ? { ...s, documentation: ['Sperm preparation', 'ICSI record', 'Fertilisation check'] } : s,
);

export function blankStages(type: CycleType): CycleStage[] {
  return STAGE_TEMPLATES[type].map((t) => ({
    key: t.key,
    label: t.label,
    department: t.department,
    status: 'Not Started',
    date: null,
    responsibleUserId: null,
    pending: [],
    documentation: t.documentation,
  }));
}

export function stageLabel(type: CycleType, key: StageKey): string {
  return STAGE_TEMPLATES[type].find((s) => s.key === key)?.label ?? key;
}
