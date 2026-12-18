/**
 * Layered contour lines evoking the strata of a quarry: knowledge cut and set down in layers.
 * Purely decorative.
 */
const LAYERS = Array.from({ length: 16 }, (_, index) => {
  const y = 40 + index * 30;
  const lift = 14 + (index % 4) * 7;
  const drift = index % 2 === 0 ? 1 : -1;
  return {
    d: `M-40 ${y} C 120 ${y - lift * drift}, 260 ${y + lift}, 400 ${y - 4 * drift} S 620 ${y + lift * 0.6 * drift}, 760 ${y - 8}`,
    opacity: 0.05 + (index / 16) * 0.13,
  };
});

const TONES = {
  inverse: { line: '#f8f8f5', accent: '#7cc4bb', fade: '#104a4d' },
  light: { line: '#155e63', accent: '#155e63', fade: '#f8f8f5' },
} as const;

export function StrataArt({
  className,
  tone = 'inverse',
}: {
  className?: string;
  tone?: keyof typeof TONES;
}) {
  const colors = TONES[tone];
  const fadeId = `strata-fade-${tone}`;

  return (
    <svg
      aria-hidden
      viewBox="0 0 720 520"
      preserveAspectRatio="xMidYMax slice"
      className={className}
      fill="none"
    >
      <defs>
        <linearGradient id={fadeId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={colors.fade} stopOpacity="1" />
          <stop offset="0.35" stopColor={colors.fade} stopOpacity="0" />
        </linearGradient>
      </defs>
      {LAYERS.map((layer, index) => (
        <path
          key={index}
          d={layer.d}
          stroke={colors.line}
          strokeOpacity={layer.opacity}
          strokeWidth={index === 9 ? 1.5 : 1}
        />
      ))}
      <path d={LAYERS[9].d} stroke={colors.accent} strokeOpacity="0.75" strokeWidth="1.5" />
      <rect x="470" y="300" width="96" height="60" rx="2" fill={colors.line} fillOpacity="0.06" stroke={colors.line} strokeOpacity="0.22" />
      <rect x="486" y="316" width="40" height="3" rx="1.5" fill={colors.line} fillOpacity="0.5" />
      <rect x="486" y="327" width="64" height="3" rx="1.5" fill={colors.line} fillOpacity="0.25" />
      <rect x="486" y="338" width="52" height="3" rx="1.5" fill={colors.line} fillOpacity="0.25" />
      <rect x="0" y="0" width="720" height="520" fill={`url(#${fadeId})`} />
    </svg>
  );
}
