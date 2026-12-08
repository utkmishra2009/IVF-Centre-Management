/* ==========================================================================
   Consent template library — FICTIONAL DEMONSTRATION TEMPLATES.
   Written to look and read like real hospital consent documents, but NOT
   legally approved. Every template is DEMO / DRAFT – NOT FOR CLINICAL OR
   LEGAL USE and must be reviewed against applicable Indian law (including the
   ART (Regulation) Act, 2021 and its rules) and by the centre’s specialists
   and legal advisers before any production use.
   ========================================================================== */
import type { ConsentType } from '../types/entities';

export type TemplateField = {
  key: string;
  label: string;
  required: boolean;
  kind: 'text' | 'number' | 'select' | 'textarea' | 'date';
  options?: string[];
  /** Pre-filled from the record when the document is generated. */
  prefill?: 'cycleType' | 'cycleId' | 'protocol' | 'procedureDate' | 'procedureType' | 'consultant' | 'embryosAvailable' | 'storageTill' | 'packageName' | 'packagePrice';
  hint?: string;
};

export interface ConsentTemplate {
  id: string;
  docNo: string;
  title: string;
  category: 'Treatment' | 'Procedure' | 'Laboratory' | 'Cryostorage' | 'Third-party reproduction' | 'Administrative';
  version: string;
  effectiveDate: string;
  appliesTo: ConsentType['appliesTo'];
  procedureTypes: string[];
  validityMonths: number | null;
  signatories: 'both' | 'female' | 'male';
  /** Requires specific legal review (donor, third-party, disposition). */
  regulated?: boolean;
  enabled: boolean;
  summary: string;
  purpose: string;
  procedure: string[];
  risks: string[];
  alternatives?: string;
  specific?: { heading: string; paragraphs: string[] }[];
  fields: TemplateField[];
}

const F = (key: string, label: string, kind: TemplateField['kind'] = 'text', required = true, extra: Partial<TemplateField> = {}): TemplateField => ({ key, label, kind, required, ...extra });
const consultantF = F('consultant', 'Treating consultant', 'text', true, { prefill: 'consultant' });
const interpreterF = F('interpreter', 'Interpreter (name & language), if used', 'text', false, { hint: 'Leave blank if no interpreter was required' });

const T = (t: Omit<ConsentTemplate, 'version' | 'effectiveDate' | 'enabled'> & Partial<Pick<ConsentTemplate, 'version' | 'effectiveDate' | 'enabled'>>): ConsentTemplate => ({
  version: '1.0',
  effectiveDate: '2026-04-01',
  enabled: true,
  ...t,
  fields: [...t.fields, interpreterF],
});

export const CONSENT_TEMPLATES: ConsentTemplate[] = [
  T({
    id: 'CT-GEN', docNo: 'SOF-ART-CF-001', title: 'General ART Registration & Treatment Consent', category: 'Treatment', version: '2.1', appliesTo: 'Couple', procedureTypes: [], validityMonths: 12, signatories: 'both',
    summary: 'Couple consents to evaluation and treatment at the ART clinic.',
    purpose: 'This document records our consent to be registered as a couple at the Centre and to undergo the evaluation, investigations and counselling required to plan assisted reproductive treatment. It does not by itself authorise any specific procedure; separate consent will be sought for each procedure.',
    procedure: [
      'We understand that evaluation will include a detailed medical history of both partners, a physical examination, blood investigations, ultrasound scans and, for the male partner, semen analysis. The results will be explained to us and used to recommend a treatment option.',
      'We understand that assisted reproductive treatment does not guarantee a pregnancy or a live birth. The chance of success depends on many factors, including the female partner’s age, ovarian reserve, sperm quality and the underlying cause of infertility.',
      'We agree to provide accurate and complete information about our health, previous treatments and medications, and to inform the Centre promptly of any change.',
    ],
    risks: ['Blood tests and scans carry minimal risk such as discomfort or bruising.', 'Investigations may reveal conditions that need further evaluation or treatment by other specialists.', 'Emotional stress is common during fertility evaluation; counselling is available on request.'],
    alternatives: 'We have been told that we may choose not to proceed with treatment, seek a second opinion, or consider other options such as adoption.',
    fields: [consultantF, F('identityVerified', 'Identity of both partners verified (ID seen)', 'select', true, { options: ['Yes', 'No'] }), F('counselling', 'Counselling provided by', 'text', true)],
  }),
  T({
    id: 'CT-IVF', docNo: 'SOF-ART-CF-010', title: 'Consent for In-Vitro Fertilisation (IVF)', category: 'Treatment', version: '1.3', appliesTo: 'Cycle', procedureTypes: ['IVF'], validityMonths: null, signatories: 'both',
    summary: 'Consent for the specific IVF treatment cycle and associated laboratory procedures.',
    purpose: 'This document records our consent to undergo one cycle of In-Vitro Fertilisation (IVF) as recommended by our treating consultant, including ovarian stimulation, monitoring, oocyte retrieval, insemination in the laboratory, embryo culture and embryo transfer.',
    procedure: [
      'The female partner will receive hormone injections to stimulate the ovaries. The dose and schedule are decided by the consultant and may be changed according to the response seen on ultrasound scans and blood tests.',
      'When the follicles are of adequate size, a trigger injection will be given at a time decided by the consultant. Oocyte retrieval is performed approximately 34–36 hours later under anaesthesia.',
      'In the laboratory, the retrieved eggs will be placed with the male partner’s prepared sperm (conventional insemination). Fertilisation will be checked the following day and embryos will be cultured for up to five or six days.',
      'The number of embryos to be transferred will be discussed and agreed with us before transfer, in accordance with applicable guidelines.',
    ],
    risks: ['Ovarian hyperstimulation syndrome (OHSS), which can range from mild bloating to, rarely, a serious condition needing hospital care.', 'Cycle cancellation because of poor or excessive response.', 'No eggs retrieved, no fertilisation, or no embryo suitable for transfer.', 'Multiple pregnancy if more than one embryo is transferred; ectopic pregnancy; miscarriage.'],
    alternatives: 'Alternatives discussed included intrauterine insemination (where appropriate), ICSI, further investigation, or no treatment.',
    fields: [consultantF, F('cycleId', 'Treatment cycle', 'text', true, { prefill: 'cycleId' }), F('protocol', 'Stimulation protocol', 'text', true, { prefill: 'protocol' }), F('maxEmbryos', 'Maximum embryos to be transferred', 'select', true, { options: ['1', '2'] })],
  }),
  T({
    id: 'CT-ICSI', docNo: 'SOF-ART-CF-011', title: 'Consent for Intracytoplasmic Sperm Injection (ICSI)', category: 'Treatment', version: '1.2', appliesTo: 'Cycle', procedureTypes: ['ICSI'], validityMonths: null, signatories: 'both',
    summary: 'Consent for ICSI, where a single sperm is injected into each mature egg.',
    purpose: 'This document records our consent to the use of Intracytoplasmic Sperm Injection (ICSI) during our treatment cycle. In ICSI, an embryologist injects a single sperm directly into each mature egg using a fine glass needle under a microscope.',
    procedure: [
      'ICSI has been recommended to us because of the reasons explained by our consultant, which may include reduced sperm count or motility, previous failed fertilisation or the use of surgically retrieved or frozen sperm.',
      'Only mature (MII) eggs can be injected. Immature eggs will not be injected, and the number of mature eggs cannot be known until after retrieval.',
      'All other steps of the treatment — stimulation, retrieval, culture and transfer — are as described in the IVF consent.',
    ],
    risks: ['Some eggs may be damaged by the injection process (approximately 5–10% in published series).', 'Fertilisation does not occur in every injected egg, and in some cycles no fertilisation occurs.', 'Some causes of male infertility may be genetic and could be passed on to male offspring; genetic counselling has been offered where relevant.'],
    alternatives: 'Conventional IVF insemination, donor sperm, or no treatment were discussed as alternatives.',
    fields: [consultantF, F('cycleId', 'Treatment cycle', 'text', true, { prefill: 'cycleId' }), F('indication', 'Indication for ICSI', 'text', true)],
  }),
  T({
    id: 'CT-OPU', docNo: 'SOF-ART-CF-020', title: 'Consent for Oocyte Retrieval (OPU)', category: 'Procedure', version: '1.4', appliesTo: 'Procedure', procedureTypes: ['OPU'], validityMonths: null, signatories: 'female',
    summary: 'Consent for transvaginal ultrasound-guided oocyte retrieval.',
    purpose: 'This document records my consent to undergo transvaginal ultrasound-guided oocyte retrieval (ovum pick-up, OPU) to collect eggs from my ovaries for use in my treatment.',
    procedure: [
      'The procedure is performed in the procedure theatre, usually under intravenous sedation or anaesthesia. A thin needle attached to the vaginal ultrasound probe is passed through the vaginal wall into each follicle, and the fluid is gently aspirated. The procedure usually takes 15–30 minutes.',
      'The fluid is examined in the laboratory to identify eggs. The number of follicles seen on scan does not always equal the number of eggs retrieved.',
      'I will be observed in the recovery area and discharged once I am comfortable. I must not drive or operate machinery for 24 hours after sedation.',
    ],
    risks: ['Vaginal bleeding, usually minor.', 'Pelvic infection (uncommon) and, rarely, injury to bowel, bladder or blood vessels requiring further treatment.', 'Pain or discomfort after the procedure.', 'No eggs may be obtained despite follicles being present.'],
    fields: [consultantF, F('procedureDate', 'Planned date of OPU', 'date', true, { prefill: 'procedureDate' }), F('anaesthesia', 'Planned anaesthesia', 'select', true, { options: ['IV sedation', 'General anaesthesia', 'Local anaesthesia'] }), F('fasting', 'Fasting instructions explained', 'select', true, { options: ['Yes', 'No'] })],
  }),
  T({
    id: 'CT-ET', docNo: 'SOF-ART-CF-021', title: 'Consent for Embryo Transfer', category: 'Procedure', version: '1.2', appliesTo: 'Procedure', procedureTypes: ['Embryo Transfer', 'Frozen Embryo Transfer'], validityMonths: null, signatories: 'both',
    summary: 'Consent for transfer, including the number of embryos agreed.',
    purpose: 'This document records our consent to the transfer of embryo(s) into the female partner’s uterus and records the number of embryos we have agreed to transfer after discussion with our consultant and embryologist.',
    procedure: [
      'Embryo transfer is usually performed without anaesthesia. A soft catheter containing the embryo(s) is passed through the cervix into the uterus under ultrasound guidance.',
      'Before transfer, the identity of the couple and the embryos will be confirmed by the embryologist and a witness.',
      'Embryo grading describes appearance only; it does not predict or guarantee pregnancy.',
    ],
    risks: ['Mild cramping or spotting.', 'Infection (rare).', 'Multiple pregnancy if more than one embryo is transferred, with higher risks to mother and babies.', 'Ectopic pregnancy and miscarriage remain possible.'],
    fields: [consultantF, F('procedureDate', 'Planned date of transfer', 'date', true, { prefill: 'procedureDate' }), F('embryosToTransfer', 'Number of embryos agreed for transfer', 'select', true, { options: ['1', '2'] }), F('embryosAvailable', 'Embryos available (as informed)', 'text', false, { prefill: 'embryosAvailable' })],
  }),
  T({
    id: 'CT-CRYO', docNo: 'SOF-ART-CF-030', title: 'Embryo & Gamete Cryopreservation Consent', category: 'Cryostorage', version: '2.0', appliesTo: 'Cycle', procedureTypes: [], validityMonths: 12, signatories: 'both',
    summary: 'Consent for freezing and storage of embryos/gametes, with review period.',
    purpose: 'This document records our consent to the freezing (vitrification) and storage of our embryos, eggs or sperm, and our instructions for their storage period, use and disposition.',
    procedure: [
      'Material will be vitrified on labelled devices, double-witnessed, and stored in liquid nitrogen at a recorded tank, canister, goblet and position. Every movement is recorded.',
      'The initial storage period is twelve (12) months. Storage must be renewed in writing before it ends. We will be contacted before expiry; if we cannot be contacted, the Centre will act according to applicable law and our written instructions below.',
      'Frozen material will only be used with the written consent of both partners at the time of use.',
    ],
    risks: ['Not all embryos or eggs survive freezing and thawing.', 'Despite safeguards, equipment failure or natural disaster could result in loss of stored material.'],
    specific: [{ heading: 'Instructions in case of separation, incapacity or death', paragraphs: ['We have discussed and recorded our wishes below. We understand these instructions may be revised by both of us at any time in writing, and that applicable law may restrict some choices.'] }],
    fields: [consultantF, F('material', 'Material to be stored', 'select', true, { options: ['Embryos', 'Oocytes', 'Sperm'] }), F('storageYears', 'Initial storage period', 'select', true, { options: ['1 year'] }), F('instruction', 'Instruction in case of death/incapacity', 'select', true, { options: ['Allow surviving partner to decide (where lawful)', 'Discard', 'Donate for approved research'] })],
  }),
  T({
    id: 'CT-FET', docNo: 'SOF-ART-CF-012', title: 'Frozen Embryo Transfer (FET) Cycle Consent', category: 'Treatment', version: '1.1', appliesTo: 'Cycle', procedureTypes: ['Frozen Embryo Transfer'], validityMonths: null, signatories: 'both',
    summary: 'Consent for a frozen embryo transfer cycle.',
    purpose: 'This document records our consent to a Frozen Embryo Transfer (FET) cycle using embryos created in a previous cycle and stored at the Centre.',
    procedure: ['The uterine lining will be prepared in a natural cycle or with hormone medication as advised by the consultant.', 'On the planned day, the agreed embryo(s) will be thawed. Embryos that do not survive thawing cannot be transferred.', 'Transfer is then performed as described in the embryo transfer consent.'],
    risks: ['Embryos may not survive thawing; the transfer may be cancelled.', 'Side-effects of preparatory medication.', 'Risks of pregnancy described in the embryo transfer consent.'],
    fields: [consultantF, F('cycleId', 'FET cycle', 'text', true, { prefill: 'cycleId' }), F('prep', 'Endometrial preparation', 'select', true, { options: ['Natural cycle', 'Hormone replacement'] })],
  }),
  T({
    id: 'CT-THAW', docNo: 'SOF-ART-CF-031', title: 'Consent for Thawing of Frozen Embryos', category: 'Cryostorage', version: '1.0', appliesTo: 'Cycle', procedureTypes: [], validityMonths: null, signatories: 'both',
    summary: 'Both partners authorise thawing of specified stored embryos.',
    purpose: 'This document records the consent of both partners to thaw the specified stored embryos for transfer.',
    procedure: ['The embryologist will identify the device by its barcode and location, with a second witness, before thawing.', 'Thawed embryos are assessed for survival. Only surviving embryos will be considered for transfer.'],
    risks: ['An embryo may not survive thawing.', 'Partial cell loss may occur in surviving embryos.'],
    fields: [consultantF, F('embryoCount', 'Number of embryos to thaw', 'select', true, { options: ['1', '2'] }), F('cryoRef', 'Cryostorage reference (barcode)', 'text', true)],
  }),
  T({
    id: 'CT-IUI', docNo: 'SOF-ART-CF-022', title: 'Consent for Intrauterine Insemination (IUI)', category: 'Procedure', version: '1.1', appliesTo: 'Procedure', procedureTypes: ['IUI'], validityMonths: null, signatories: 'both',
    summary: 'Consent for intrauterine insemination with partner sperm.',
    purpose: 'This document records our consent to intrauterine insemination (IUI) using the male partner’s prepared sperm.',
    procedure: ['A semen sample will be prepared in the laboratory. The prepared sample is placed into the uterus using a thin catheter at a time decided by the consultant.', 'Identity of the couple and the sample is checked by two staff members before insemination.'],
    risks: ['Mild cramping or spotting.', 'Infection (rare).', 'Multiple pregnancy if stimulation medication was used.'],
    fields: [consultantF, F('procedureDate', 'Planned date', 'date', true, { prefill: 'procedureDate' })],
  }),
  T({
    id: 'CT-SEMEN', docNo: 'SOF-ART-CF-040', title: 'Semen Collection & Processing Consent', category: 'Laboratory', version: '1.0', appliesTo: 'Couple', procedureTypes: [], validityMonths: 12, signatories: 'male',
    summary: 'Consent for semen collection, analysis and processing.',
    purpose: 'This document records my consent to provide semen samples for analysis and for use in our treatment, and to their processing in the andrology laboratory.',
    procedure: ['Samples are collected in a private room or, if agreed, at home and delivered within one hour. The container must be labelled and the label confirmed with a witness.', 'Samples are analysed and prepared according to laboratory protocols.'],
    risks: ['A sample may be insufficient for treatment and a repeat sample may be needed.', 'Surgical retrieval may be advised if no sperm are found; this requires separate consent.'],
    fields: [consultantF, F('collectionSite', 'Collection', 'select', true, { options: ['On-site', 'Home (within 1 hour)'] })],
  }),
  T({
    id: 'CT-DSPERM', docNo: 'SOF-ART-CF-050', title: 'Consent for Treatment with Donor Sperm', category: 'Third-party reproduction', version: '1.0', appliesTo: 'Cycle', procedureTypes: [], validityMonths: null, signatories: 'both', regulated: true,
    summary: 'Use of donor sperm obtained through a registered ART bank.',
    purpose: 'This document records our consent to treatment using donor sperm obtained through a registered ART bank, in accordance with applicable law.',
    procedure: ['Donor sperm will be sourced only from a registered ART bank. The donor’s identity is confidential; non-identifying information may be shared as permitted by law.', 'Both partners agree that any child born will be the legitimate child of the couple for all purposes.'],
    risks: ['Despite screening, infectious and genetic risks cannot be completely excluded.', 'Emotional and family considerations have been discussed; counselling has been offered.'],
    fields: [consultantF, F('bankRef', 'ART bank & donor code', 'text', true), F('counselling', 'Implications counselling completed', 'select', true, { options: ['Yes', 'No'] })],
  }),
  T({
    id: 'CT-DOOC', docNo: 'SOF-ART-CF-051', title: 'Consent for Treatment with Donor Oocytes', category: 'Third-party reproduction', version: '1.0', appliesTo: 'Cycle', procedureTypes: [], validityMonths: null, signatories: 'both', regulated: true,
    summary: 'Use of donor oocytes obtained through a registered ART bank.',
    purpose: 'This document records our consent to treatment using oocytes from a donor sourced through a registered ART bank, in accordance with applicable law.',
    procedure: ['Oocytes will be inseminated with the male partner’s sperm and resulting embryos transferred to the female partner.', 'Donor identity remains confidential as required by law.'],
    risks: ['No guarantee of fertilisation, embryo development or pregnancy.', 'Risks of pregnancy as discussed, including those associated with maternal age.'],
    fields: [consultantF, F('bankRef', 'ART bank & donor code', 'text', true), F('counselling', 'Implications counselling completed', 'select', true, { options: ['Yes', 'No'] })],
  }),
  T({
    id: 'CT-EDON', docNo: 'SOF-ART-CF-052', title: 'Embryo Donation Consent', category: 'Third-party reproduction', version: '0.9', appliesTo: 'Couple', procedureTypes: [], validityMonths: null, signatories: 'both', regulated: true, enabled: false,
    summary: 'Donation of surplus embryos — only where permitted by law.',
    purpose: 'This document would record the couple’s decision regarding donation of surplus embryos. Embryo donation is subject to significant legal restriction and must be reviewed by legal advisers before this template is enabled.',
    procedure: ['Disabled by default in this demonstration. Enable only after legal review.'],
    risks: ['Legal, ethical and emotional implications require specialist counselling.'],
    fields: [consultantF],
  }),
  T({
    id: 'CT-AH', docNo: 'SOF-ART-CF-032', title: 'Assisted Hatching Consent', category: 'Laboratory', version: '1.0', appliesTo: 'Cycle', procedureTypes: [], validityMonths: null, signatories: 'both',
    summary: 'Laser-assisted opening of the zona pellucida before transfer.',
    purpose: 'This document records our consent to assisted hatching, in which the embryologist makes a small opening in the outer shell (zona pellucida) of the embryo before transfer.',
    procedure: ['Assisted hatching is performed with a calibrated laser under the microscope immediately before transfer or freezing.'],
    risks: ['A small risk of damage to the embryo.', 'Evidence of benefit varies between patient groups; this has been explained to us.'],
    fields: [consultantF, F('reason', 'Reason discussed', 'text', true)],
  }),
  T({
    id: 'CT-ANAES', docNo: 'SOF-ANA-CF-001', title: 'Anaesthesia & Sedation Consent', category: 'Procedure', version: '3.0', appliesTo: 'Procedure', procedureTypes: ['OPU'], validityMonths: null, signatories: 'female',
    summary: 'Consent for sedation / anaesthesia for a procedure.',
    purpose: 'This document records my consent to receive sedation or anaesthesia, as planned by the anaesthetist, for the procedure named below.',
    procedure: ['The anaesthetist has assessed me, reviewed my medical history and allergies, and explained the planned technique.', 'I have followed the fasting instructions given to me.'],
    risks: ['Nausea, drowsiness, sore throat or headache.', 'Allergic reaction to medication (rare).', 'Serious complications affecting breathing or heart are very rare.'],
    fields: [F('anaesthetist', 'Anaesthetist', 'text', true), F('asa', 'ASA grade (anaesthetist)', 'select', true, { options: ['I', 'II', 'III'] }), F('procedureType', 'Procedure', 'text', true, { prefill: 'procedureType' })],
  }),
  T({
    id: 'CT-SURG', docNo: 'SOF-SUR-CF-001', title: 'Surgical Procedure Consent (TESA / Hysteroscopy)', category: 'Procedure', version: '1.0', appliesTo: 'Procedure', procedureTypes: [], validityMonths: null, signatories: 'female',
    summary: 'Consent for a minor surgical procedure related to fertility treatment.',
    purpose: 'This document records consent to the surgical procedure named below, which has been recommended as part of fertility evaluation or treatment.',
    procedure: ['The nature of the procedure, the expected benefit and the anaesthesia required have been explained.'],
    risks: ['Bleeding, infection, pain, and the rare need for further surgery.'],
    fields: [consultantF, F('surgery', 'Procedure name', 'text', true), F('site', 'Site / side', 'text', false)],
  }),
  T({
    id: 'CT-RENEW', docNo: 'SOF-ART-CF-033', title: 'Storage & Cryopreservation Renewal Consent', category: 'Cryostorage', version: '1.1', appliesTo: 'Couple', procedureTypes: [], validityMonths: 12, signatories: 'both',
    summary: 'Renewal of the storage period for frozen material.',
    purpose: 'This document records our request to renew the storage period of our cryopreserved material held at the Centre.',
    procedure: ['Storage will be extended for the period selected below from the current expiry date, subject to applicable law and payment of storage charges.'],
    risks: ['The risks of continued storage described in the original cryopreservation consent continue to apply.'],
    fields: [F('storageTill', 'Current storage valid till', 'text', true, { prefill: 'storageTill' }), F('extension', 'Extension requested', 'select', true, { options: ['12 months'] })],
  }),
  T({
    id: 'CT-FIN', docNo: 'SOF-ADM-CF-010', title: 'Financial & Treatment Package Acknowledgement', category: 'Administrative', version: '1.2', appliesTo: 'Couple', procedureTypes: [], validityMonths: null, signatories: 'both',
    summary: 'Acknowledgement of package inclusions, exclusions and charges.',
    purpose: 'This document records that the treatment package, its inclusions and exclusions, and the payment schedule have been explained to us.',
    procedure: ['Charges for medication, additional investigations, cryopreservation and storage are outside the package unless listed as included.', 'If treatment is cancelled, refunds will be calculated as per the Centre’s published policy.'],
    risks: ['Additional charges may arise if the treatment plan changes for clinical reasons; these will be discussed before they are incurred.'],
    fields: [F('packageName', 'Package', 'text', true, { prefill: 'packageName' }), F('packagePrice', 'Package price (₹)', 'text', true, { prefill: 'packagePrice' })],
  }),
  T({
    id: 'CT-PRIV', docNo: 'SOF-ADM-CF-001', title: 'Data Privacy & Information Sharing Consent', category: 'Administrative', version: '1.0', appliesTo: 'Couple', procedureTypes: [], validityMonths: null, signatories: 'both',
    summary: 'How personal and health data is used and shared.',
    purpose: 'This document records our consent to the collection and processing of our personal and health information for our treatment, and explains when it may be shared.',
    procedure: ['Information will be shared with the hospital information system, laboratories and staff directly involved in our care. Reporting to the national ART registry is a legal requirement.', 'We may choose whether to receive appointment reminders by SMS or WhatsApp.'],
    risks: ['Despite safeguards, no information system is completely free from risk; the Centre will notify us of any breach as required by law.'],
    fields: [F('reminders', 'Reminder channel', 'select', true, { options: ['SMS', 'WhatsApp', 'Both', 'None'] })],
  }),
  T({
    id: 'CT-DISP', docNo: 'SOF-ART-CF-034', title: 'Embryo / Gamete Disposition Instructions', category: 'Cryostorage', version: '1.0', appliesTo: 'Couple', procedureTypes: [], validityMonths: null, signatories: 'both', regulated: true,
    summary: 'Couple’s instructions on use, donation for research or discard of surplus material.',
    purpose: 'This document records our written instructions regarding surplus embryos or gametes that are not used for our treatment.',
    procedure: ['Any disposition will be carried out only by authorised laboratory staff with a witness and will be recorded with the date, time and authorising person.'],
    risks: ['Some instructions cannot be reversed once carried out.'],
    fields: [F('instruction', 'Instruction for surplus material', 'select', true, { options: ['Continue storage', 'Discard', 'Donate for approved research'] })],
  }),
  T({
    id: 'CT-WD', docNo: 'SOF-ART-CF-090', title: 'Treatment Discontinuation / Withdrawal of Consent', category: 'Administrative', version: '1.0', appliesTo: 'Couple', procedureTypes: [], validityMonths: null, signatories: 'both',
    summary: 'Records withdrawal from treatment or withdrawal of a specific consent.',
    purpose: 'This document records our decision to discontinue treatment or to withdraw a previously given consent.',
    procedure: ['Withdrawal takes effect once this document is received and verified. Actions already completed cannot be reversed.', 'Stored material will be managed according to our written instructions and applicable law.'],
    risks: ['Discontinuing a cycle may mean that medication or procedure costs already incurred are not refundable.'],
    fields: [F('withdrawn', 'Consent / treatment being withdrawn', 'text', true), F('reason', 'Reason (optional for the couple)', 'textarea', false)],
  }),
];

export const TEMPLATE_BY_ID = Object.fromEntries(CONSENT_TEMPLATES.map((t) => [t.id, t])) as Record<string, ConsentTemplate>;

/** Seed shape for the consent-type table (keeps the existing IDs). */
export const CONSENT_TYPES_FROM_TEMPLATES: ConsentType[] = CONSENT_TEMPLATES.map((t) => ({
  id: t.id,
  name: t.title,
  appliesTo: t.appliesTo,
  procedureTypes: t.procedureTypes,
  validityMonths: t.validityMonths,
  description: t.summary,
  demoTemplate: true,
}));
