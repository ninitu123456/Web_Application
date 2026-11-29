export const chartColors = [
  "#1d6bff",
  "#f79009",
  "#7a5af8",
  "#12b76a",
  "#c3cee2",
];
export function distribution(rows: { label: string; count: number }[]) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  let position = 0;
  const stops = rows.map((row, index) => {
    const start = position;
    position += total ? (row.count / total) * 100 : 0;
    return `${chartColors[index % chartColors.length]} ${start}% ${position}%`;
  });
  return {
    total,
    background: total ? `conic-gradient(${stops.join(",")})` : "#e6ecf8",
  };
}
export function barScale(values: number[]) {
  return Math.max(1, ...values);
}

/** One row per UTC day for the last `days` days, ending today; missing days are 0. */
export function fillDays(
  rows: { date: string; count: number }[],
  days: number,
  now = new Date(),
) {
  const counts = new Map(rows.map((row) => [row.date, row.count]));
  const today = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(today - (days - 1 - index) * 86400000)
      .toISOString()
      .slice(0, 10);
    return { date, count: counts.get(date) ?? 0 };
  });
}
/** A rounded axis maximum with three evenly spaced ticks (0, half, max). */
export function niceMax(values: number[]) {
  const max = Math.max(0, ...values);
  if (max <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(max));
  const rounded = Math.ceil(max / step) * step;
  return rounded % 2 ? rounded + step : rounded;
}
