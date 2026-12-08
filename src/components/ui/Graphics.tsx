/* Small graphic atoms that give records a face: couple avatars, embryo stage
   glyphs and a spectrum progress ring. Pure SVG/CSS, no images. */
import type { CSSProperties } from 'react';

const AVATAR_TINTS = ['#de4a2f', '#b6424a', '#8c466a', '#6a3f78', '#4f4a9e', '#3a5ba8', '#2c6c9c', '#24827f', '#2a8556', '#a8731a'];
function tintFor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_TINTS[h % AVATAR_TINTS.length];
}
const initial = (s?: string) => (s ?? '?').replace(/^(Mrs\.|Mr\.|Ms\.|Dr\.)\s*/, '').trim().charAt(0).toUpperCase();

/** Two overlapping initials — the couple is the unit of care. */
export function CoupleAvatar({ female, male, id, size = 34 }: { female?: string; male?: string; id: string; size?: number }) {
  const t = tintFor(id);
  return (
    <span className="couple-av" style={{ ['--av' as string]: `${size}px`, ['--t' as string]: t } as CSSProperties} aria-hidden>
      <span className="couple-av__f">{initial(female)}</span>
      <span className="couple-av__m">{initial(male)}</span>
    </span>
  );
}

export function PersonAvatar({ name, id, size = 30 }: { name?: string; id: string; size?: number }) {
  return (
    <span className="person-av" style={{ ['--av' as string]: `${size}px`, ['--t' as string]: tintFor(id) } as CSSProperties} aria-hidden>
      {initial(name)}
    </span>
  );
}

/** Embryo development glyph by day / stage (D0 oocyte → D5 blastocyst). Illustrative only. */
export function EmbryoGlyph({ day, stage, size = 36 }: { day: number; stage?: string; size?: number }) {
  const s = (stage ?? '').toLowerCase();
  const thaw = s.includes('thaw');
  const blast = day >= 5 || s.includes('blast');
  const morula = !blast && (day === 4 || s.includes('morula'));
  const cells = blast || morula ? 0 : day <= 0 ? 1 : day === 1 ? 1 : day === 2 ? 4 : 8;
  const pn = day === 1 && !s.includes('cleav');
  return (
    <svg className={`embryo-glyph ${thaw ? 'is-thaw' : ''}`} width={size} height={size} viewBox="0 0 40 40" aria-hidden>
      <defs>
        <radialGradient id="eg-cyto" cx="40%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#fff9f2" />
          <stop offset="100%" stopColor="#f1dccb" />
        </radialGradient>
      </defs>
      <circle cx="20" cy="20" r="18.5" fill="none" stroke="currentColor" strokeOpacity=".35" strokeWidth="1.5" />
      <circle cx="20" cy="20" r="15.5" fill="url(#eg-cyto)" stroke="currentColor" strokeOpacity=".55" strokeWidth="1" />
      {blast && (
        <>
          <circle cx="20" cy="20" r="12" fill="#fffdf9" stroke="currentColor" strokeOpacity=".45" strokeDasharray="2.4 1.6" />
          <ellipse cx="15" cy="15.5" rx="5" ry="3.6" fill="currentColor" fillOpacity=".55" />
        </>
      )}
      {morula &&
        [0, 1, 2, 3, 4, 5, 6].map((i) => {
          const a = (i / 7) * Math.PI * 2;
          return <circle key={i} cx={20 + Math.cos(a) * 6.4} cy={20 + Math.sin(a) * 6.4} r="4.2" fill="#f6e6d8" stroke="currentColor" strokeOpacity=".5" />;
        })}
      {morula && <circle cx="20" cy="20" r="4" fill="#f6e6d8" stroke="currentColor" strokeOpacity=".5" />}
      {cells === 4 &&
        [
          [15.5, 15.5],
          [24.5, 15.5],
          [15.5, 24.5],
          [24.5, 24.5],
        ].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5.6" fill="#f8e9dc" stroke="currentColor" strokeOpacity=".55" />)}
      {cells === 8 &&
        [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
          const a = (i / 8) * Math.PI * 2;
          return <circle key={i} cx={20 + Math.cos(a) * 7} cy={20 + Math.sin(a) * 7} r="4.2" fill="#f8e9dc" stroke="currentColor" strokeOpacity=".55" />;
        })}
      {pn && (
        <>
          <circle cx="16.5" cy="20" r="3.2" fill="none" stroke="currentColor" strokeOpacity=".7" />
          <circle cx="23.5" cy="20" r="3.2" fill="none" stroke="currentColor" strokeOpacity=".7" />
        </>
      )}
      {cells === 1 && !pn && <circle cx="26" cy="11.5" r="2" fill="#f8e9dc" stroke="currentColor" strokeOpacity=".6" />}
    </svg>
  );
}

/** Progress ring painted with the brand spectrum. */
export function SpectrumRing({ value, max, size = 44, label }: { value: number; max: number; size?: number; label?: string }) {
  const r = (size - 6) / 2;
  const c = 2 * Math.PI * r;
  const pct = max ? Math.min(1, value / max) : 0;
  const gid = `sr-${size}`;
  return (
    <span className="spectrum-ring" style={{ width: size, height: size }} role="img" aria-label={label ?? `${value} of ${max}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#de402e" />
            <stop offset="50%" stopColor="#793f55" />
            <stop offset="100%" stopColor="#1c376b" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--c-border)" strokeWidth="4" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#${gid})`} strokeWidth="4" strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <span className="spectrum-ring__v">{value}<small>/{max}</small></span>
    </span>
  );
}
