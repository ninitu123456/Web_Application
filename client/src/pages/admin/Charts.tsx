import { useId } from "react";
import { fillDays, niceMax } from "../../lib/admin-charts";
import type { Dashboard } from "../../lib/extended-types";
import { Table } from "./shared";

const monthLabel = (month: string) => `T${Number(month.slice(5))}`;

/** Grouped columns per month: red Bị mất, green Nhặt được. Drawn in SVG. */
export function MonthlyBars({
  rows,
}: {
  rows: NonNullable<Dashboard["monthlyItems"]>;
}) {
  const id = useId();
  const width = 640,
    height = 230,
    top = 22,
    left = 28,
    bottom = 26;
  const plot = height - top - bottom;
  const max = niceMax(rows.flatMap((row) => [row.lost, row.found]));
  const slot = (width - left) / Math.max(1, rows.length);
  const bar = Math.min(16, slot / 3);
  const y = (value: number) => top + plot - (value / max) * plot;
  const peak = rows.reduce(
    (best, row, index) =>
      Math.max(row.lost, row.found) > best.value
        ? { index, value: Math.max(row.lost, row.found) }
        : best,
    { index: -1, value: 0 },
  );
  return (
    <figure className="adm-bars">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-labelledby={id}
        preserveAspectRatio="none"
      >
        <title id={id}>
          {`Bài đăng 12 tháng gần nhất. ${rows.map((row) => `${monthLabel(row.month)}: ${row.lost} bị mất, ${row.found} nhặt được`).join("; ")}`}
        </title>
        {[0, max / 2, max].map((tick) => (
          <g key={tick}>
            <line
              className="grid"
              x1={left}
              x2={width}
              y1={y(tick)}
              y2={y(tick)}
            />
            <text
              className="tick"
              x={left - 8}
              y={y(tick) + 4}
              textAnchor="end"
            >
              {tick}
            </text>
          </g>
        ))}
        {rows.map((row, index) => {
          const center = left + slot * index + slot / 2;
          return (
            <g key={row.month}>
              {(["lost", "found"] as const).map((kind, side) => {
                const value = row[kind];
                // Empty months still show a faint stub so the axis reads as continuous.
                const h = value ? Math.max(3, (value / max) * plot) : 3;
                return (
                  <rect
                    key={kind}
                    className={value ? kind : "empty"}
                    x={center + (side ? 1.5 : -bar - 1.5)}
                    y={top + plot - h}
                    width={bar}
                    height={h}
                    rx="3"
                  />
                );
              })}
              {index === peak.index && (
                <text
                  className="peak"
                  x={center}
                  y={y(peak.value) - 8}
                  textAnchor="middle"
                >
                  {peak.value}
                </text>
              )}
              <text
                className="tick"
                x={center}
                y={height - 6}
                textAnchor="middle"
              >
                {monthLabel(row.month)}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

/** Actions per day for the whole window; days without activity show as empty columns. */
export function ActivityChart({
  rows,
  days,
}: {
  rows: { date: string; count: number }[];
  days: number;
}) {
  const id = useId();
  const filled = fillDays(rows, days);
  const max = niceMax(filled.map((row) => row.count));
  const every = Math.max(1, Math.round(days / 4));
  const label = (date: string) => date.slice(5).split("-").reverse().join("/");
  return (
    <>
      <div
        className="adm-columns"
        role="group"
        aria-label={`Biểu đồ số thao tác theo ngày trong ${days} ngày`}
        aria-describedby={id}
      >
        {filled.map((row, index) => (
          <div className="adm-column" key={row.date}>
            <button
              type="button"
              className={row.count ? "" : "empty"}
              aria-label={`${label(row.date)}: ${row.count} thao tác`}
              data-tooltip={`${label(row.date)}: ${row.count} thao tác`}
              style={{
                height: row.count ? `${(row.count / max) * 100}%` : undefined,
              }}
            />
            <span aria-hidden="true">
              {index % every === 0 || index === filled.length - 1
                ? label(row.date)
                : ""}
            </span>
          </div>
        ))}
      </div>
      <p id={id} className="sr-only">
        Mỗi cột là một ngày; ngày không có thao tác hiển thị cột trống.
      </p>
      <details className="admin-data-table">
        <summary>Xem bảng số liệu</summary>
        <Table columns={["Ngày", { label: "Số thao tác", numeric: true }]}>
          {filled.map((row) => (
            <tr key={row.date}>
              <td>{label(row.date)}</td>
              <td className="num">{row.count}</td>
            </tr>
          ))}
        </Table>
      </details>
    </>
  );
}
