/* Plain-language definitions for beginners. Educational only — not medical advice. */
export interface GlossaryTerm {
  key: string;
  term: string;
  full?: string;
  definition: string;
  category: 'Clinical' | 'Laboratory' | 'Treatment' | 'Operations';
  /** Why it matters clinically, where it appears in the app, and its workflow stage. */
  relevance?: string;
  where?: string;
  workflow?: string;
}

export const GLOSSARY: GlossaryTerm[] = [
  { key: 'IVF', term: 'IVF', full: 'In Vitro Fertilisation', category: 'Treatment', definition: 'Eggs and sperm are brought together in the laboratory so fertilisation happens outside the body. Resulting embryos can be transferred to the uterus or frozen.' },
  { key: 'ICSI', term: 'ICSI', full: 'Intracytoplasmic Sperm Injection', category: 'Laboratory', definition: 'An embryologist injects a single sperm directly into each mature egg. Often used when sperm count or movement is low.' },
  { key: 'IUI', term: 'IUI', full: 'Intrauterine Insemination', category: 'Treatment', definition: 'Prepared sperm is placed directly into the uterus around ovulation. Fertilisation happens inside the body; no laboratory embryos are created.' },
  { key: 'FET', term: 'FET', full: 'Frozen Embryo Transfer', category: 'Treatment', definition: 'An embryo frozen in an earlier cycle is thawed and transferred into the uterus after the lining has been prepared.' },
  { key: 'AMH', term: 'AMH', full: 'Anti-Müllerian Hormone', category: 'Clinical', definition: 'A blood test that gives an indication of ovarian reserve — roughly how many eggs remain. Clinicians use it with other findings when planning treatment.' },
  { key: 'AFC', term: 'AFC', full: 'Antral Follicle Count', category: 'Clinical', definition: 'The number of small resting follicles seen on an early-cycle ultrasound. Another indicator of ovarian reserve.' },
  { key: 'FSH', term: 'FSH', full: 'Follicle Stimulating Hormone', category: 'Clinical', definition: 'A hormone that drives follicles to grow. Measured early in the cycle; also given as an injection during stimulation.' },
  { key: 'LH', term: 'LH', full: 'Luteinising Hormone', category: 'Clinical', definition: 'A hormone whose surge triggers ovulation. Monitored so eggs are not released before retrieval.' },
  { key: 'E2', term: 'E2', full: 'Estradiol', category: 'Clinical', definition: 'The main oestrogen produced by growing follicles. Its level rises as follicles develop during stimulation.' },
  { key: 'P4', term: 'P4', full: 'Progesterone', category: 'Clinical', definition: 'A hormone that prepares the uterine lining for an embryo. Often given as luteal support after transfer.' },
  { key: 'TSH', term: 'TSH', full: 'Thyroid Stimulating Hormone', category: 'Clinical', definition: 'A thyroid function test. Thyroid problems can affect fertility, so clinicians check it before treatment.' },
  { key: 'PRL', term: 'Prolactin', category: 'Clinical', definition: 'A hormone that, when raised, can interfere with ovulation.' },
  { key: 'Follicle', term: 'Follicle', category: 'Clinical', definition: 'A small fluid-filled sac in the ovary that contains an egg. Follicles are measured in millimetres on ultrasound.' },
  { key: 'Oocyte', term: 'Oocyte', category: 'Laboratory', definition: 'The medical term for an egg cell. Each retrieved oocyte receives its own ID so it can be traced.' },
  { key: 'Stimulation', term: 'Ovarian stimulation', category: 'Treatment', definition: 'Daily hormone injections that encourage several follicles to grow at once, so more eggs can be collected.' },
  { key: 'Protocol', term: 'Protocol', category: 'Treatment', definition: 'The planned sequence of medicines for a cycle, e.g. antagonist or long agonist protocol. Chosen by the fertility specialist.' },
  { key: 'Trigger', term: 'Trigger injection', category: 'Treatment', definition: 'A timed injection that completes egg maturation. OPU is usually scheduled about 34–36 hours later. The clinician decides the timing.' },
  { key: 'OPU', term: 'OPU', full: 'Ovum Pickup', category: 'Treatment', definition: 'A short procedure, under sedation, where a needle guided by ultrasound collects eggs from the follicles.' },
  { key: 'GV', term: 'GV', full: 'Germinal Vesicle', category: 'Laboratory', definition: 'The most immature egg stage. GV eggs cannot be fertilised.' },
  { key: 'MI', term: 'MI', full: 'Metaphase I', category: 'Laboratory', definition: 'An egg that is partly mature. Not yet ready for fertilisation.' },
  { key: 'MII', term: 'MII', full: 'Metaphase II', category: 'Laboratory', definition: 'A mature egg, ready to be fertilised. Only MII eggs are used for ICSI.' },
  { key: '2PN', term: '2PN', full: 'Two pronuclei', category: 'Laboratory', definition: 'The sign of normal fertilisation seen about 16–18 hours after insemination: one nucleus from the egg and one from the sperm.' },
  { key: 'Embryo', term: 'Embryo', category: 'Laboratory', definition: 'A fertilised egg that is dividing. It is observed and recorded day by day in the laboratory.' },
  { key: 'Cleavage', term: 'Cleavage stage', category: 'Laboratory', definition: 'Days 2–3, when the embryo divides into 2, 4, then about 8 cells.' },
  { key: 'Blastocyst', term: 'Blastocyst', category: 'Laboratory', definition: 'A Day 5–6 embryo with a fluid cavity, an inner cell mass (future baby) and an outer layer (future placenta).' },
  { key: 'Grading', term: 'Embryo grading', category: 'Laboratory', definition: 'A structured visual assessment recorded by the embryologist (e.g. Gardner 4AA). Centres use different systems, so the system is configurable.' },
  { key: 'Fragmentation', term: 'Fragmentation', category: 'Laboratory', definition: 'Small pieces of cell material around an embryo, recorded as a percentage on cleavage days.' },
  { key: 'Vitrification', term: 'Vitrification', category: 'Laboratory', definition: 'Ultra-rapid freezing that turns cells glass-like without ice crystals. Used for eggs and embryos.' },
  { key: 'Cryopreservation', term: 'Cryopreservation', category: 'Laboratory', definition: 'Freezing and storing eggs, sperm or embryos in liquid nitrogen at −196 °C for future use.' },
  { key: 'Cryotop', term: 'Cryotop / straw / vial', category: 'Laboratory', definition: 'The labelled carrier device that holds frozen material inside a tank position.' },
  { key: 'ET', term: 'ET', full: 'Embryo Transfer', category: 'Treatment', definition: 'Placing one or more embryos into the uterus with a thin catheter, usually under ultrasound guidance.' },
  { key: 'Endometrium', term: 'Endometrium', category: 'Clinical', definition: 'The lining of the uterus where an embryo implants. Its thickness is measured on ultrasound in millimetres.' },
  { key: 'BetaHCG', term: 'Beta-hCG', category: 'Clinical', definition: 'A blood pregnancy test, usually about 14 days after transfer or IUI. The clinician interprets the result.' },
  { key: 'Luteal', term: 'Luteal support', category: 'Treatment', definition: 'Medication, usually progesterone, given after OPU or transfer to support the uterine lining.' },
  { key: 'OHSS', term: 'OHSS', full: 'Ovarian Hyperstimulation Syndrome', category: 'Clinical', definition: 'An exaggerated response to stimulation. When the risk is high, clinicians may freeze all embryos instead of a fresh transfer.' },
  { key: 'FreezeAll', term: 'Freeze-all', category: 'Treatment', definition: 'A clinical strategy where no fresh transfer happens; all usable embryos are frozen for a later FET.' },
  { key: 'Andrology', term: 'Andrology', category: 'Laboratory', definition: 'The laboratory area that analyses and prepares sperm.' },
  { key: 'SpermPrep', term: 'Sperm preparation', category: 'Laboratory', definition: 'Washing and selecting the healthiest moving sperm (e.g. density gradient) before IUI, IVF or ICSI.' },
  { key: 'Witness', term: 'Witnessing', category: 'Operations', definition: 'A second trained person checks patient identity and labels at every critical laboratory step to prevent mix-ups.' },
  { key: 'Disposition', term: 'Disposition', category: 'Laboratory', definition: 'What finally happens to an embryo or gamete: transferred, frozen, biopsied, discarded or donated — always authorised and audited.' },
  { key: 'ART', term: 'ART Act', full: 'Assisted Reproductive Technology (Regulation) Act, 2021', category: 'Operations', definition: 'Indian law that regulates ART clinics and banks — registration, consent, record-keeping and reporting. This demo does not claim legal compliance.' },
  { key: 'Consent', term: 'Informed consent', category: 'Operations', definition: 'A signed agreement after the couple understands a procedure, its risks and alternatives. Required before key steps.' },
  { key: 'UHID', term: 'UHID', full: 'Unique Health Identification', category: 'Operations', definition: 'The hospital-wide patient number. Kept so the IVF record can link to a hospital HMIS.' },
  { key: 'CoupleID', term: 'Couple ID', category: 'Operations', definition: 'Links the female and male partner records so the treatment journey is managed together.' },
  { key: 'CycleID', term: 'Cycle ID', category: 'Operations', definition: 'Identifies one treatment attempt. Every scan, medicine, procedure, egg and embryo is tied to a cycle.' },
  { key: 'Motility', term: 'Sperm motility', category: 'Laboratory', definition: 'How sperm move. “Progressive” motility means moving forward, which is needed to reach and fertilise an egg.' },
  { key: 'Morphology', term: 'Sperm morphology', category: 'Laboratory', definition: 'The shape of sperm, reported as the percentage with normal form.' },
  { key: 'Package', term: 'IVF package', category: 'Operations', definition: 'A bundled price for a cycle with listed inclusions and exclusions.' },
];

/** [clinical relevance, where in the application, related workflow] */
const EXTRA: Record<string, [string, string, string]> = {
  IVF: ['Used when tubes are blocked, sperm is reduced or the cause is unexplained.', 'Treatment cycles, Embryology', 'Cycle type'],
  ICSI: ['Overcomes many sperm problems.', 'Embryology → Oocytes', 'Fertilisation'],
  IUI: ['A simpler option for some couples.', 'Treatment cycles, Procedures', 'IUI pathway'],
  FET: ['Allows another attempt without OPU.', 'Treatment cycles, Cryostorage', 'Frozen embryo transfer'],
  AMH: ['Helps the specialist anticipate the response to stimulation.', 'Clinical assessment → Investigations', 'Fertility assessment'],
  AFC: ['Complements AMH in estimating egg reserve.', 'Clinical assessment → Investigations', 'Fertility assessment'],
  FSH: ['Raised baseline FSH can indicate reduced reserve.', 'Investigations; Medication', 'Assessment & stimulation'],
  LH: ['An early surge can cause premature ovulation.', 'Investigations; Monitoring', 'Monitoring'],
  E2: ['Rises as follicles grow; reviewed with scans.', 'Monitoring', 'Follicular monitoring'],
  P4: ['Supports implantation; monitored and given after OPU/transfer.', 'Monitoring; Medication', 'Luteal phase'],
  TSH: ['Thyroid problems are corrected before treatment.', 'Investigations', 'Fertility assessment'],
  PRL: ['High levels may need treatment first.', 'Investigations', 'Fertility assessment'],
  Follicle: ['Follicle size helps time the trigger (clinician decides).', 'Monitoring', 'Follicular monitoring'],
  Oocyte: ['Each egg is tracked individually.', 'Embryology → Oocytes', 'OPU → fertilisation'],
  Stimulation: ['Determines how many eggs can be collected.', 'Treatment cycles → Medication', 'Ovarian stimulation'],
  Protocol: ['Chosen by the specialist for each patient.', 'Treatment cycles; Administration → Masters', 'Cycle creation'],
  Trigger: ['Timing is a clinical decision.', 'Monitoring; Medication', 'Trigger decision'],
  OPU: ['The step that brings eggs into the lab.', 'Procedures', 'Ovum pickup'],
  GV: ['Cannot be fertilised.', 'Embryology → Oocytes', 'Oocyte assessment'],
  MI: ['Not ready for ICSI.', 'Embryology → Oocytes', 'Oocyte assessment'],
  MII: ['Only MII eggs are injected in ICSI.', 'Embryology → Oocytes', 'ICSI'],
  '2PN': ['Only 2PN eggs become embryos.', 'Embryology → Oocytes', 'Fertilisation check'],
  Embryo: ['Tracked from creation to final disposition.', 'Embryology', 'Embryo development'],
  Cleavage: ['Early development check.', 'Embryology → embryo record', 'Day 2–3 observation'],
  Blastocyst: ['Often the stage chosen for transfer or freezing.', 'Embryology → embryo record', 'Day 5–6 observation'],
  Grading: ['Helps compare embryos; never a guarantee.', 'Embryology; Administration → Masters', 'Embryo grading'],
  Fragmentation: ['Recorded on cleavage days.', 'Embryology → embryo record', 'Day-wise observation'],
  Vitrification: ['Protects cells from ice damage.', 'Cryostorage', 'Freezing'],
  Cryopreservation: ['Keeps material for future use.', 'Cryostorage', 'Freezing & storage'],
  Cryotop: ['Each device has a barcode-ready label.', 'Cryostorage', 'Storage'],
  ET: ['The moment an embryo is placed in the uterus.', 'Procedures', 'Embryo transfer'],
  Endometrium: ['Its thickness is checked before transfer.', 'Monitoring', 'Monitoring / FET preparation'],
  BetaHCG: ['A positive result is not the same as a clinical pregnancy.', 'Treatment cycles → Outcome', 'Pregnancy follow-up'],
  Luteal: ['Supports the lining after OPU or transfer.', 'Treatment cycles → Medication', 'Luteal phase'],
  OHSS: ['May lead to a freeze-all decision.', 'Treatment cycles', 'Stimulation safety'],
  FreezeAll: ['A safety-driven strategy.', 'Treatment cycles, Cryostorage', 'Transfer / freezing'],
  Andrology: ['Supplies prepared sperm to the lab and IUI.', 'Andrology', 'Sperm preparation'],
  SpermPrep: ['Improves the sample used for treatment.', 'Andrology', 'Sperm preparation'],
  Witness: ['Prevents mix-ups.', 'Embryology, Cryostorage', 'Every lab step'],
  Disposition: ['Always authorised by a second person.', 'Embryology, Cryostorage', 'Final use of an embryo'],
  ART: ['Sets registration, consent and record rules.', 'Consent & compliance', 'Regulatory'],
  Consent: ['Procedures are blocked until verified.', 'Consent & compliance; Procedures', 'Before each key step'],
  UHID: ['Enables HMIS integration.', 'Couples & patients', 'Registration'],
  CoupleID: ['Links both partners’ records.', 'Couples & patients', 'Registration'],
  CycleID: ['Groups everything in one attempt.', 'Treatment cycles', 'Cycle creation'],
  Package: ['Defines what is included in the price.', 'Billing', 'Billing'],
  Motility: ['Influences IUI vs IVF vs ICSI.', 'Andrology', 'Semen analysis'],
  Morphology: ['Part of the semen analysis report.', 'Andrology', 'Semen analysis'],
};
GLOSSARY.forEach((g) => {
  const x = EXTRA[g.key];
  if (x) [g.relevance, g.where, g.workflow] = x;
});

export const GLOSSARY_BY_KEY: Record<string, GlossaryTerm> = Object.fromEntries(GLOSSARY.map((g) => [g.key, g]));
