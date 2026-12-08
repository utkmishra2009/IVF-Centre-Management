import logoUrl from '../../assets/brand/sofscript-logo.png';
import markUrl from '../../assets/brand/sofscript-mark.png';

/**
 * Official Sofscript Systems & Services Ltd. logo (supplied asset).
 * `BrandMark` is the bar symbol cropped from the same file, used where the
 * full lock-up does not fit (collapsed sidebar, mobile header, favicon).
 */
export function BrandLogo({ height = 28 }: { height?: number }) {
  return <img className="brand-logo" src={logoUrl} alt="Sofscript Systems & Services Ltd." style={{ height, width: 'auto' }} />;
}

export function BrandMark({ size = 28 }: { size?: number }) {
  return <img className="brand-mark" src={markUrl} alt="Sofscript" width={size} height={size} />;
}

/** The logo's spectrum as an abstract bar motif (decorative). */
export function SpectrumBars({ heights = [30, 50, 78, 100, 82, 58, 38, 26], className = '' }: { heights?: number[]; className?: string }) {
  const colours = ['var(--sp-1)', 'var(--sp-2)', 'var(--sp-3)', 'var(--sp-4)', 'var(--sp-5)', 'var(--sp-6)', 'var(--sp-7)', 'var(--sp-8)'];
  return (
    <span className={`spectrum-bars ${className}`} aria-hidden>
      {heights.map((h, i) => (
        <i key={i} style={{ height: `${h}%`, background: colours[Math.round((i * (colours.length - 1)) / Math.max(1, heights.length - 1))] }} />
      ))}
    </span>
  );
}
