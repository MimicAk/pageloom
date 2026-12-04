export interface UsageChartProps {
  title: string;
  points: Array<{ label: string; value: number }>;
  color?: string;
}

/**
 * Stands in for a heavy component (a charting library, a map, an editor).
 * It is bound with `bindLazyComponent`, so its code is in a chunk of its own
 * that is fetched the first time a page shows it.
 */
export default function UsageChart({ title, points, color = '#0f766e' }: UsageChartProps) {
  const rows = (points ?? []).filter((point) => Number.isFinite(Number(point.value)));
  const most = rows.reduce((max, point) => Math.max(max, Number(point.value)), 0) || 1;
  return (
    <figure className="usage-chart">
      <figcaption className="usage-chart__title">{title}</figcaption>
      <ul className="usage-chart__bars">
        {rows.map((point, index) => (
          <li key={index} className="usage-chart__row">
            <span className="usage-chart__label">{point.label}</span>
            <span className="usage-chart__track">
              <span
                className="usage-chart__bar"
                style={{ width: `${Math.max(0, (Number(point.value) / most) * 100)}%`, background: color }}
              />
            </span>
            <span className="usage-chart__value">{point.value}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
