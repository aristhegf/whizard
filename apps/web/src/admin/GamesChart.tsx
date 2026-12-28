import { useState, type PointerEvent } from "react";
import { formatNumber, shortDate } from "../format";
import { useMediaQuery } from "../ui/common";

/** A step that gives about four even gridlines, e.g. 0, 200, 400, 600, 800. */
function niceMax(max: number): { top: number; step: number } {
  if (max <= 4) return { top: 4, step: 1 };
  const raw = max / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw)!;
  return { top: step * Math.ceil(max / step), step };
}

/**
 * A count per day as a line over a faint fill: finished games, or visitors. The line is SVG stretched to the panel;
 * the labels, the dot and the tooltip are HTML on top, so they stay crisp at any width.
 */
export function GamesChart({
  days,
  unit = ["game", "games"],
  what = "games finished",
}: {
  days: { day: string; count: number }[];
  /** The count's name, one and many. */
  unit?: [string, string];
  /** For screen readers, e.g. "games finished". */
  what?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const narrow = useMediaQuery("(max-width: 700px)");
  const max = Math.max(0, ...days.map((d) => d.count));
  const { top, step } = niceMax(max);
  const n = days.length;
  const x = (i: number) => (n <= 1 ? 50 : (i / (n - 1)) * 100);
  const y = (v: number) => 100 - (v / top) * 100;
  const points = days.map((d, i) => `${x(i)},${y(d.count)}`).join(" ");
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  // Fewer dates on a phone, so they don't run into each other.
  const labelEvery = Math.max(1, Math.ceil(n / (narrow ? 4 : 8)));
  const total = days.reduce((sum, d) => sum + d.count, 0);

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = (event.clientX - box.left) / box.width;
    setHover(Math.min(n - 1, Math.max(0, Math.round(at * (n - 1)))));
  };
  const shown = hover !== null ? days[hover] : null;

  return (
    <div className="games-chart">
      <div className="chart-y" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t} style={{ bottom: `${(t / top) * 100}%` }}>
            {formatNumber(t)}
          </span>
        ))}
      </div>
      <div
        className="chart-plot"
        role="img"
        aria-label={`${formatNumber(total)} ${what}, at most ${formatNumber(max)} in a day`}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((t) => (
          <span key={t} className="chart-grid" style={{ bottom: `${(t / top) * 100}%` }} />
        ))}
        {n > 0 && (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <polygon
              points={`0,100 ${points} 100,100`}
              fill="var(--accent-soft)"
              fillOpacity="0.12"
            />
            <polyline
              points={points}
              fill="none"
              stroke="var(--accent-soft)"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        )}
        {shown && hover !== null && (
          <span className="chart-dot" style={{ left: `${x(hover)}%`, top: `${y(shown.count)}%` }} />
        )}
        {shown && hover !== null && (
          <span
            className="chart-tip"
            style={{
              left: `${Math.min(88, Math.max(12, x(hover)))}%`,
              top: `${y(shown.count)}%`,
            }}
          >
            <strong>
              {formatNumber(shown.count)} {shown.count === 1 ? unit[0] : unit[1]}
            </strong>
            <span>{shortDate(shown.day)}</span>
          </span>
        )}
      </div>
      <div className="chart-x" aria-hidden="true">
        {days.map((d, i) =>
          // Every few days, and the last, but not one crowding the last.
          (i % labelEvery === 0 && n - 1 - i >= labelEvery * 0.75) || i === n - 1 ? (
            <span key={d.day} style={{ left: `${x(i)}%` }}>
              {shortDate(d.day)}
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
}

export interface ChartSeries {
  id: string;
  label: string;
  color: string;
  unit: [string, string];
  days: { day: string; count: number }[];
}

/** Multiple daily counts on one chart, each in its own color, sharing one axis and tooltip. */
export function MultiSeriesChart({ series }: { series: ChartSeries[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const narrow = useMediaQuery("(max-width: 700px)");
  const baseDays = series[0]?.days ?? [];
  const n = baseDays.length;
  const max = Math.max(0, ...series.flatMap((s) => s.days.map((d) => d.count)));
  const { top, step } = niceMax(max);
  const x = (i: number) => (n <= 1 ? 50 : (i / (n - 1)) * 100);
  const y = (v: number) => 100 - (v / top) * 100;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const labelEvery = Math.max(1, Math.ceil(n / (narrow ? 4 : 8)));

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = (event.clientX - box.left) / box.width;
    setHover(Math.min(n - 1, Math.max(0, Math.round(at * (n - 1)))));
  };

  const hoveredDay = hover !== null ? baseDays[hover]?.day : null;
  const highestHovered =
    hover !== null ? Math.max(...series.map((s) => s.days[hover]?.count ?? 0)) : 0;
  const summary = series
    .map((s) => {
      const total = s.days.reduce((sum, d) => sum + d.count, 0);
      return `${formatNumber(total)} ${total === 1 ? s.unit[0] : s.unit[1]}`;
    })
    .join(", ");

  return (
    <div className="games-chart">
      <div className="chart-y" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t} style={{ bottom: `${(t / top) * 100}%` }}>
            {formatNumber(t)}
          </span>
        ))}
      </div>
      <div
        className="chart-plot"
        role="img"
        aria-label={`${summary} over the last ${n} days, peak ${formatNumber(max)} in a day`}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((t) => (
          <span key={t} className="chart-grid" style={{ bottom: `${(t / top) * 100}%` }} />
        ))}
        {n > 0 && (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {series.map((s) => {
              const pts = s.days.map((d, i) => `${x(i)},${y(d.count)}`).join(" ");
              return (
                <g key={s.id}>
                  <polygon points={`0,100 ${pts} 100,100`} fill={s.color} fillOpacity="0.1" />
                  <polyline
                    points={pts}
                    fill="none"
                    stroke={s.color}
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              );
            })}
          </svg>
        )}
        {hover !== null && (
          <span className="chart-guide" style={{ left: `${x(hover)}%` }} aria-hidden="true" />
        )}
        {hover !== null &&
          series.map((s) => {
            const point = s.days[hover];
            if (!point) return null;
            return (
              <span
                key={s.id}
                className="chart-dot"
                style={{
                  left: `${x(hover)}%`,
                  top: `${y(point.count)}%`,
                  background: s.color,
                }}
              />
            );
          })}
        {hover !== null && hoveredDay && (
          <span
            className="chart-tip"
            style={{
              left: `${Math.min(84, Math.max(16, x(hover)))}%`,
              top: `${y(highestHovered)}%`,
            }}
          >
            <span className="chart-tip-day">{shortDate(hoveredDay)}</span>
            {series.map((s) => {
              const count = s.days[hover]?.count ?? 0;
              return (
                <span key={s.id} className="chart-tip-row">
                  <span className="metric-dot" style={{ background: s.color }} aria-hidden="true" />
                  <strong>
                    {formatNumber(count)} {count === 1 ? s.unit[0] : s.unit[1]}
                  </strong>
                </span>
              );
            })}
          </span>
        )}
      </div>
      <div className="chart-x" aria-hidden="true">
        {baseDays.map((d, i) =>
          (i % labelEvery === 0 && n - 1 - i >= labelEvery * 0.75) || i === n - 1 ? (
            <span key={d.day} style={{ left: `${x(i)}%` }}>
              {shortDate(d.day)}
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
}
