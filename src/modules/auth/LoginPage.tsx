import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  Banknote,
  HeartHandshake,
  Landmark,
  Syringe,
  BriefcaseMedical,
  CalendarCheck,
  CircleAlert,
  Eye,
  EyeOff,
  FlaskConical,
  GraduationCap,
  KeyRound,
  LineChart,
  Lock,
  Microscope,
  ShieldCheck,
  Stethoscope,
  User as UserIcon,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useSession } from '../../store/session';
import { DEMO_PASSWORD, ROLES, demoUserForRole } from '../../data/reference';
import { ROLE_ACCESS } from '../../config/permissions';
import { NAV_BY_KEY } from '../../config/navigation';
import { BrandLogo } from '../../components/brand/BrandLogo';
import { Dialog } from '../../components/ui/Overlay';
import { useUi } from '../../store/ui';
import type { RoleId } from '../../types/entities';

const schema = z.object({
  username: z.string().trim().min(3, 'Enter your username (at least 3 characters).'),
  password: z.string().min(1, 'Enter your password.'),
  remember: z.boolean(),
});
type FormValues = z.infer<typeof schema>;

const ROLE_ICON: Record<RoleId, LucideIcon> = {
  admin: ShieldCheck,
  specialist: Stethoscope,
  nurse: BriefcaseMedical,
  embryologist: Microscope,
  andrologist: FlaskConical,
  receptionist: CalendarCheck,
  billing: Banknote,
  manager: LineChart,
  ot: Syringe,
  accounts: Landmark,
  counsellor: HeartHandshake,
};

const JOURNEY = ['Registration', 'Assessment', 'Cycle start', 'Stimulation', 'Monitoring', 'Trigger', 'OPU', 'Fertilisation', 'Embryo culture', 'Transfer / freeze', 'Follow-up'];

export function LoginPage() {
  const { user, login, prefs } = useSession();
  const { openLearn } = useUi();
  const navigate = useNavigate();
  const location = useLocation();
  const [showPw, setShowPw] = useState(false);
  const [fails, setFails] = useState(0);
  const [authError, setAuthError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const [selectedRole, setSelectedRole] = useState<RoleId | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { username: prefs.rememberedUsername, password: '', remember: !!prefs.rememberedUsername },
  });

  if (user) return <Navigate to="/dashboard" replace />;


  const onSubmit = async (v: FormValues) => {
    setAuthError(null);
    // Short, honest pause so the loading state is visible (authentication itself is simulated locally).
    await new Promise((r) => setTimeout(r, /jsdom/i.test(navigator.userAgent) ? 0 : 450));
    const res = login(v.username, v.password, v.remember);
    if (!res.ok) {
      setAuthError(res.error);
      setFails((n) => n + 1);
      return;
    }
    const from = (location.state as { from?: string } | null)?.from;
    const role = selectedRole ?? ROLES.find((r) => demoUserForRole(r.id).username === v.username.trim().toLowerCase())?.id ?? 'admin';
    navigate(from && from !== '/login' ? from : NAV_BY_KEY[ROLE_ACCESS[role].home].path, { replace: true });
  };

  const pickRole = (role: RoleId) => {
    const u = demoUserForRole(role);
    setSelectedRole(role);
    setValue('username', u.username, { shouldValidate: true });
    setValue('password', DEMO_PASSWORD, { shouldValidate: true });
    setAuthError(null);
  };

  return (
    <div className="login">
      <section className="login__story" aria-label="About the product">
        <BrandLogo height={40} />
        <div className="login__headline">
          <p className="login__eyebrow">IVF Centre Management</p>
          <h1>
            Every journey.
            <br />
            Every embryo.
            <br />
            <span>Every detail.</span>
          </h1>
          <p className="login__lede">One traceable record from couple registration to embryo transfer — and an academy that teaches IVF while you use it.</p>
        </div>
        <ol className="journey-bars" aria-label="The IVF treatment journey">
          {JOURNEY.map((s, i) => (
            <li key={s} style={{ ['--h' as string]: `${34 + Math.sin((i / (JOURNEY.length - 1)) * Math.PI) * 66}%`, ['--c' as string]: `var(--sp-${Math.min(8, 1 + Math.round((i * 7) / (JOURNEY.length - 1)))})`, animationDelay: `${80 + i * 45}ms` }}>
              <span className="journey-bars__bar" aria-hidden />
              <span className="journey-bars__label">{s}</span>
            </li>
          ))}
        </ol>
        <p className="login__fine">© Sofscript Systems &amp; Services Ltd. · Demonstration build with fictional data</p>
      </section>

      <section className="login__panel">
        <div className="login__card">
          <div className="login__card-head">
            <span className="demo-tag">Demonstration environment</span>
            <h2>Sign in</h2>
            <p className="muted">Use a demo role below, or type a demo username.</p>
          </div>

          <fieldset className="role-picker">
            <legend>Demo access — choose a role</legend>
            <div className="role-picker__grid">
              {ROLES.map((r) => {
                const Icon = ROLE_ICON[r.id];
                return (
                  <button key={r.id} type="button" className="role-chip" aria-pressed={selectedRole === r.id} onClick={() => pickRole(r.id)} title={r.description}>
                    <Icon aria-hidden />
                    <span>{r.short}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="login__form">
            <div className="field">
              <label className="field__label" htmlFor="username">
                Username <span className="field__req">*</span>
              </label>
              <div className="neo-input">
                <UserIcon aria-hidden />
                <input id="username" autoComplete="username" placeholder="e.g. dr.ananya" aria-invalid={!!errors.username} {...register('username')} />
              </div>
              {errors.username && <span className="field__error">{errors.username.message}</span>}
            </div>
            <div className="field">
              <label className="field__label" htmlFor="password">
                Password <span className="field__req">*</span>
              </label>
              <div className="neo-input">
                <Lock aria-hidden />
                <input id="password" type={showPw ? 'text' : 'password'} autoComplete="current-password" aria-invalid={!!errors.password} {...register('password')} />
                <button type="button" className="neo-input__toggle" onClick={() => setShowPw((s) => !s)} aria-label={showPw ? 'Hide password' : 'Show password'}>
                  {showPw ? <EyeOff /> : <Eye />}
                </button>
              </div>
              {errors.password && <span className="field__error">{errors.password.message}</span>}
            </div>
            <div className="login__row">
              <label className="check">
                <input type="checkbox" {...register('remember')} /> Remember me
              </label>
              <button type="button" className="link-btn" onClick={() => setForgot(true)}>
                Forgot password?
              </button>
            </div>
            {authError && (
              <div className="callout callout--danger" role="alert">
                <CircleAlert aria-hidden /> {authError}
              </div>
            )}
            <button type="submit" className={`btn btn--primary btn--lg btn--block login__submit ${isSubmitting ? 'is-loading' : ''}`} disabled={isSubmitting} aria-busy={isSubmitting}>
              {isSubmitting ? <><span className="spinner spinner--light" aria-hidden /> Signing in…</> : 'Sign in'}
            </button>
            {fails >= 3 && <p className="login__hint" role="status">Several attempts failed. Use “Forgot password?” or choose a demo role above — every demo account uses the same password.</p>}
          </form>

          <div className="login__creds">
            <KeyRound aria-hidden />
            <span>
              Demo password for every account: <code>{DEMO_PASSWORD}</code>. Authentication is simulated in the browser and is not production-grade security.
            </span>
          </div>
          <button type="button" className="learn-btn" style={{ justifySelf: 'start' }} onClick={() => openLearn('login')}>
            <GraduationCap aria-hidden /> New to IVF? Learn how this works
          </button>
        </div>
      </section>

      {forgot && (
        <Dialog
          title="Reset password"
          onClose={() => setForgot(false)}
          footer={
            <button type="button" className="btn btn--primary" onClick={() => setForgot(false)}>
              Understood
            </button>
          }
        >
          <p>
            In a production deployment, a reset link would be sent to the registered email address after identity verification. In this demonstration, every
            account uses the password <code>{DEMO_PASSWORD}</code>. No email is sent.
          </p>
        </Dialog>
      )}
    </div>
  );
}
