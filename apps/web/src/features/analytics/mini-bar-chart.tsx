'use client';

type SeriesPoint = {
  label: string;
  value: number;
};

export function MiniBarChart({
  points,
  ariaLabel,
  emptyLabel,
}: {
  points: SeriesPoint[];
  ariaLabel: string;
  emptyLabel: string;
}) {
  if (points.length === 0) {
    return <p className="py-8 text-sm text-muted">{emptyLabel}</p>;
  }

  const max = Math.max(1, ...points.map((p) => p.value));
  const width = 640;
  const height = 180;
  const padBottom = 26;
  const padTop = 12;
  const chartHeight = height - padBottom - padTop;
  const barSlot = width / Math.max(1, points.length);
  const barWidth = Math.max(4, Math.min(28, barSlot * 0.65));

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={ariaLabel}
        className="h-48 w-full min-w-[320px]"
      >
        <line
          x1={0}
          y1={height - padBottom}
          x2={width}
          y2={height - padBottom}
          stroke="#DCE2E5"
          strokeWidth={1}
        />
        {points.map((p, idx) => {
          const barH = Math.max(p.value > 0 ? 3 : 0, (p.value / max) * chartHeight);
          const x = idx * barSlot + (barSlot - barWidth) / 2;
          const y = height - padBottom - barH;
          const showLabel =
            points.length <= 10 || idx === 0 || idx === points.length - 1 || idx % Math.ceil(points.length / 6) === 0;
          return (
            <g key={p.label}>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={barH}
                rx={3}
                fill="#155E63"
              >
                <title>{`${p.label}: ${p.value}`}</title>
              </rect>
              {showLabel ? (
                <text
                  x={x + barWidth / 2}
                  y={height - 8}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#526170"
                >
                  {p.label.slice(5)}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
