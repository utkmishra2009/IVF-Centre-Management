import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CircleAlert, Sparkles } from 'lucide-react';
import { PartnerSource, type PartnerPick } from './PartnerSource';
import { Drawer } from '../../components/ui/Overlay';
import { Field } from '../../components/ui/Misc';
import { Term } from '../../components/ui/Term';
import { BRANCHES, SPECIALIST_IDS, USERS } from '../../data/reference';
import { registerCouple, type PartnerRef } from '../../services/workflows';
import { useToast } from '../../store/toast';
import { addDays, todayIST } from '../../utils/format';
import { db } from '../../data/db';

const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
const phone = z.string().trim().regex(/^[+\d][\d\s-]{9,15}$/, 'Enter a valid phone number (10 digits).');
const partner = z.object({
  firstName: z.string().trim().min(2, 'Required'),
  lastName: z.string().trim().min(2, 'Required'),
  dob: z.string().min(1, 'Required').refine((d) => d < addDays(todayIST(), -365 * 18), 'Must be at least 18 years old'),
  phone,
  email: z.union([z.literal(''), z.string().email('Enter a valid email')]),
  bloodGroup: z.enum(BLOOD, { message: 'Select a blood group' }),
  medicalHistory: z.string(),
  allergyHistory: z.string(),
});
const schema = z.object({
  female: partner.extend({ menstrualHistory: z.string(), obstetricHistory: z.string() }),
  male: partner.extend({ reproductiveHistory: z.string() }),
  address: z.string().trim().min(5, 'Enter the address'),
  city: z.string().trim().min(2, 'Required'),
  marriageDate: z.string(),
  consultantId: z.string().min(1, 'Select a consultant'),
  branchId: z.string().min(1, 'Required'),
  infertilityYears: z.coerce.number<number>().min(0, '0 or more').max(30, 'Check the value'),
  infertilityType: z.enum(['Primary', 'Secondary']),
  referralSource: z.string().trim().min(2, 'Required'),
});
type Values = z.infer<typeof schema>;

const blankPartner = { firstName: '', lastName: '', dob: '', phone: '', email: '', bloodGroup: undefined as unknown as Values['female']['bloodGroup'], medicalHistory: '', allergyHistory: '' };

/** Fictional sample values for demonstrations — clearly invented, never real data. */
function sample(): Values {
  const n = Math.floor(Math.random() * 900 + 100);
  return {
    female: { ...blankPartner, firstName: 'Meghna', lastName: `Rao-${n}`, dob: addDays(todayIST(), -365 * 31), phone: `+91 98${n}0 1${n}`, email: '', bloodGroup: 'B+', medicalHistory: 'No significant history (demo)', allergyHistory: 'No known drug allergies', menstrualHistory: 'Regular, 28–30 days', obstetricHistory: 'G0 P0 L0 A0' },
    male: { ...blankPartner, firstName: 'Kunal', lastName: `Rao-${n}`, dob: addDays(todayIST(), -365 * 34), phone: `+91 97${n}0 2${n}`, email: '', bloodGroup: 'O+', medicalHistory: 'No significant history (demo)', allergyHistory: 'No known drug allergies', reproductiveHistory: 'No children' },
    address: '12, Demo Residency, Andheri (W)',
    city: 'Mumbai',
    marriageDate: addDays(todayIST(), -365 * 4),
    consultantId: SPECIALIST_IDS[0],
    branchId: 'BR-MUM',
    infertilityYears: 3,
    infertilityType: 'Primary',
    referralSource: 'Website enquiry',
  };
}

export function RegisterCoupleDrawer({ onClose, onDone, duplicateDemo }: { onClose: () => void; onDone: (coupleId: string) => void; duplicateDemo?: boolean }) {
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);
  const [fPick, setFPick] = useState<PartnerPick>({ mode: 'hmis' });
  const [mPick, setMPick] = useState<PartnerPick>({ mode: 'hmis' });
  const picks = useRef({ f: fPick, m: mPick });
  picks.current = { f: fPick, m: mPick };
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    // Partner fields are validated only when that partner is registered new.
    resolver: (values, ctx, opts) => {
      const { f, m } = picks.current;
      const sc = schema.extend({ female: f.mode === 'new' ? schema.shape.female : z.any(), male: m.mode === 'new' ? schema.shape.male : z.any() });
      return zodResolver(sc)(values, ctx, opts as never) as never;
    },
    defaultValues: {
      female: { ...blankPartner, menstrualHistory: '', obstetricHistory: '' },
      male: { ...blankPartner, reproductiveHistory: '' },
      address: '',
      city: 'Mumbai',
      marriageDate: '',
      consultantId: '',
      branchId: 'BR-MUM',
      infertilityYears: 0,
      infertilityType: 'Primary',
      referralSource: '',
    },
  });

  // Exception scenario E08: pre-fill with an existing patient's phone to demonstrate duplicate prevention
  useEffect(() => {
    if (!duplicateDemo) return;
    void db.patients.toArray().then((all) => {
      const existing = all.find((p) => p.sex === 'F');
      const s = sample();
      if (existing) s.female.phone = existing.phone;
      setFPick({ mode: 'new' });
      setMPick({ mode: 'new' });
      reset(s);
    });
  }, [duplicateDemo, reset]);

  const submit = async (v: Values) => {
    setServerError(null);
    const ref = (pick: PartnerPick, form: Values['female'] | Values['male'], label: string): PartnerRef => {
      if (pick.mode === 'new') return { source: 'new', ...form };
      if (!pick.selected) throw new Error(`${label}: search HMIS and select the patient, or switch to “New patient”.`);
      return { source: 'hmis', uhid: pick.selected.uhid, completion: pick.completion };
    };
    try {
      const female = ref(fPick, v.female, 'Female partner');
      const male = ref(mPick, v.male, 'Male partner');
      const id = await registerCouple({ ...v, female, male, marriageDate: v.marriageDate || undefined });
      const how = (p: PartnerPick) => (p.mode === 'hmis' ? 'linked from HMIS' : 'new HMIS registration');
      toast.success('Couple created', `${id} · female ${how(fPick)}, male ${how(mPick)}. No duplicate patient records were created.`);
      onDone(id);
    } catch (e) {
      setServerError(e instanceof Error ? e.message : String(e));
    }
  };

  const err = (path: string) => {
    const parts = path.split('.');
    let cur: unknown = errors;
    for (const p of parts) cur = (cur as Record<string, unknown> | undefined)?.[p];
    return (cur as { message?: string } | undefined)?.message;
  };

  const partnerFields = (who: 'female' | 'male') => (
    <div className="form-grid">
      <Field label="First name" required error={err(`${who}.firstName`)} htmlFor={`${who}-fn`}>
        <input id={`${who}-fn`} className="input" autoComplete="off" aria-invalid={!!err(`${who}.firstName`)} {...register(`${who}.firstName`)} />
      </Field>
      <Field label="Last name" required error={err(`${who}.lastName`)} htmlFor={`${who}-ln`}>
        <input id={`${who}-ln`} className="input" autoComplete="off" aria-invalid={!!err(`${who}.lastName`)} {...register(`${who}.lastName`)} />
      </Field>
      <Field label="Date of birth" required error={err(`${who}.dob`)} htmlFor={`${who}-dob`}>
        <input id={`${who}-dob`} type="date" className="input" max={todayIST()} aria-invalid={!!err(`${who}.dob`)} {...register(`${who}.dob`)} />
      </Field>
      <Field label="Mobile" required error={err(`${who}.phone`)} htmlFor={`${who}-ph`} hint="Used to detect duplicate registrations">
        <input id={`${who}-ph`} className="input" inputMode="tel" aria-invalid={!!err(`${who}.phone`)} {...register(`${who}.phone`)} />
      </Field>
      <Field label="Blood group" required error={err(`${who}.bloodGroup`)} htmlFor={`${who}-bg`}>
        <select id={`${who}-bg`} className="select" aria-invalid={!!err(`${who}.bloodGroup`)} {...register(`${who}.bloodGroup`)}>
          <option value="">Select</option>
          {BLOOD.map((b) => (
            <option key={b}>{b}</option>
          ))}
        </select>
      </Field>
      <Field label="Email" error={err(`${who}.email`)} htmlFor={`${who}-em`}>
        <input id={`${who}-em`} type="email" className="input" {...register(`${who}.email`)} />
      </Field>
      <Field label="Medical history" htmlFor={`${who}-mh`}>
        <input id={`${who}-mh`} className="input" {...register(`${who}.medicalHistory`)} />
      </Field>
      <Field label="Allergies" htmlFor={`${who}-al`}>
        <input id={`${who}-al`} className="input" {...register(`${who}.allergyHistory`)} />
      </Field>
      {who === 'female' ? (
        <>
          <Field label="Menstrual history" htmlFor="f-mens">
            <input id="f-mens" className="input" placeholder="e.g. Regular, 28–30 days" {...register('female.menstrualHistory')} />
          </Field>
          <Field label={<>Obstetric history (G P L A)</>} htmlFor="f-obs" hint="Pregnancies · deliveries · living · losses">
            <input id="f-obs" className="input" placeholder="G0 P0 L0 A0" {...register('female.obstetricHistory')} />
          </Field>
        </>
      ) : (
        <Field label="Reproductive history" htmlFor="m-rep">
          <input id="m-rep" className="input" {...register('male.reproductiveHistory')} />
        </Field>
      )}
    </div>
  );

  return (
    <Drawer
      wide
      recordLabel={false}
      title="Register a new couple"
      subtitle={<>Link each partner from the hospital HMIS, or register them new. One <Term k="CoupleID">Couple ID</Term> links both.</>}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={() => { setFPick({ mode: 'new' }); setMPick({ mode: 'new' }); reset(sample()); }} title="Fills fictional demo values (both partners new)">
            <Sparkles aria-hidden /> Fill sample details
          </button>
          <span style={{ flex: 1 }} />
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="register-couple" className="btn btn--primary" disabled={isSubmitting} data-tour="btn-save-couple">
            {isSubmitting ? 'Linking…' : 'Create couple'}
          </button>
        </>
      }
    >
      <form id="register-couple" onSubmit={handleSubmit(submit)} noValidate className="stack">
        {serverError && (
          <div className="callout callout--danger" role="alert">
            <CircleAlert aria-hidden /> {serverError}
          </div>
        )}
        <div className="reg-steps" aria-hidden>
          <span className={fPick.mode === 'new' || fPick.selected ? 'is-done' : 'is-now'}>1 · Female partner</span>
          <span className={mPick.mode === 'new' || mPick.selected ? 'is-done' : fPick.selected || fPick.mode === 'new' ? 'is-now' : ''}>2 · Male partner</span>
          <span>3 · Couple details</span>
        </div>
        <fieldset className="form-section" data-tour="form-female">
          <legend>Female partner</legend>
          <PartnerSource slot="F" value={fPick} onChange={setFPick} other={mPick.selected?.uhid} />
          {fPick.mode === 'new' && partnerFields('female')}
        </fieldset>
        <fieldset className="form-section" data-tour="form-male">
          <legend>Male partner</legend>
          <PartnerSource slot="M" value={mPick} onChange={setMPick} other={fPick.selected?.uhid} />
          {mPick.mode === 'new' && partnerFields('male')}
        </fieldset>
        <fieldset className="form-section" data-tour="form-couple">
          <legend>Couple & treatment details</legend>
          <div className="form-grid">
            <Field label="Address" required error={err('address')} htmlFor="c-ad">
              <input id="c-ad" className="input" {...register('address')} />
            </Field>
            <Field label="City" required error={err('city')} htmlFor="c-ci">
              <input id="c-ci" className="input" {...register('city')} />
            </Field>
            <Field label="Marriage date" htmlFor="c-md" hint="Where relevant">
              <input id="c-md" type="date" className="input" max={todayIST()} {...register('marriageDate')} />
            </Field>
            <Field label="Primary consultant" required error={err('consultantId')} htmlFor="c-co">
              <select id="c-co" className="select" aria-invalid={!!err('consultantId')} {...register('consultantId')}>
                <option value="">Select</option>
                {SPECIALIST_IDS.map((id) => (
                  <option key={id} value={id}>
                    {USERS.find((u) => u.id === id)!.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Branch" required htmlFor="c-br">
              <select id="c-br" className="select" {...register('branchId')}>
                {BRANCHES.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Years trying to conceive" required error={err('infertilityYears')} htmlFor="c-iy">
              <input id="c-iy" type="number" min={0} className="input" {...register('infertilityYears')} />
            </Field>
            <Field label="Infertility type" required htmlFor="c-it" hint="Primary = no previous pregnancy">
              <select id="c-it" className="select" {...register('infertilityType')}>
                <option>Primary</option>
                <option>Secondary</option>
              </select>
            </Field>
            <Field label="Referral source" required error={err('referralSource')} htmlFor="c-rf">
              <input id="c-rf" className="input" {...register('referralSource')} />
            </Field>
          </div>
        </fieldset>
      </form>
    </Drawer>
  );
}
