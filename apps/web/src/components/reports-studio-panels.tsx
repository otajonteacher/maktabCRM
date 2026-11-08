"use client";
import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type {
  Column,
  Item,
  Panel,
  Row,
  StudioData,
} from "@/lib/reports-studio";
import { compactMoney, value } from "@/lib/reports-studio";
import styles from "./reports-studio.module.css";
const colors = [
  "#304e94",
  "#69c69b",
  "#f5c45f",
  "#e86e5a",
  "#b594e0",
  "#9db2e4",
];
export function Empty({
  children = "Bu tanlovda ma’lumot yo‘q.",
}: {
  children?: React.ReactNode;
}) {
  return <p className={styles.empty}>{children}</p>;
}
export function tone(v: unknown) {
  const s = String(v ?? "");
  return /Sababsiz|Ketdi|Telefon yo‘q|To‘qnashuv|past|To‘ldirilmagan|Ortiqcha|Yo‘q/.test(
    s,
  )
    ? "red"
    : /Kechik|Kutil|Takror|Bo‘sh yuklama|Yuborilmagan|Ochiq/.test(s)
      ? "amber"
      : /Keldi|Kelgan|Yuborildi|Yopil|To‘langan|Me’yorda|Tasdiqlangan/.test(s)
        ? "green"
        : "blue";
}
export function DataTable({
  panel,
  onRow,
  onCell,
  actions,
}: {
  panel: Panel;
  onRow?: (row: Row) => void;
  onCell?: (row: Row, column: Column) => void;
  actions?: (row: Row) => React.ReactNode;
}) {
  const [page, setPage] = useState(1),
    rows = panel.rows ?? [],
    columns = panel.columns ?? [];
  useEffect(() => setPage(1), [panel.id, rows]);
  const matrix = panel.kind === "matrix",
    shown = rows.slice((page - 1) * 50, page * 50);
  return (
    <>
      {rows.length ? (
        <div
          className={styles.tableWrap}
          tabIndex={0}
          role="region"
          aria-label={panel.title}
        >
          <table className={matrix ? styles.matrix : styles.table}>
            <thead>
              <tr>
                {columns.map((c) => (
                  <th scope="col" key={c.key}>
                    {c.label}
                  </th>
                ))}
                {actions && <th scope="col">Amal</th>}
              </tr>
            </thead>
            <tbody>
              {shown.map((row, i) => (
                <tr
                  key={
                    String(row.id ?? row.studentNo ?? row.classCode ?? i) +
                    ":" +
                    i
                  }
                >
                  {columns.map((c, j) => {
                    const cell = row[c.key],
                      numeric = typeof cell === "number",
                      color =
                        matrix && j > 0
                          ? cell === "Band"
                            ? "#9db2e4"
                            : cell === "Bo‘sh"
                              ? "#f0f3f8"
                              : numeric
                                ? cell >= 85
                                  ? "#c5e8d7"
                                  : cell >= 75
                                    ? "#e2f2ea"
                                    : cell >= 55
                                      ? "#fff0d3"
                                      : "#ffe0d3"
                                : undefined
                          : undefined;
                    const content =
                      c.kind === "progress" ? (
                        <span className={styles.progressValue}>
                          <span className={styles.track}>
                            <i
                              style={{
                                width:
                                  Math.min(
                                    100,
                                    Math.max(0, Number(cell ?? 0)),
                                  ) + "%",
                                background:
                                  Number(cell) > 100 ? "#c6342c" : undefined,
                              }}
                            />
                          </span>
                          <strong>{value(cell, "percent")}</strong>
                        </span>
                      ) : c.kind === "badge" ? (
                        <span className={styles.badge} data-tone={tone(cell)}>
                          {value(cell)}
                        </span>
                      ) : (
                        value(cell, c.kind)
                      );
                    return (
                      <td
                        key={c.key}
                        style={color ? { backgroundColor: color } : undefined}
                        className={
                          c.kind === "money" ? styles.money : undefined
                        }
                      >
                        {matrix && j > 0 && onCell ? (
                          <button
                            type="button"
                            className={styles.cellButton}
                            title={
                              c.key + "Mastery" in row
                                ? `O‘zlashtirish: ${value(row[c.key + "Mastery"], "percent")} · 55% dan past: ${value(row[c.key + "Below"])} ta`
                                : undefined
                            }
                            onClick={() => onCell(row, c)}
                            aria-label={
                              String(row[columns[0].key]) +
                              " · " +
                              c.label +
                              " · " +
                              value(cell, c.kind)
                            }
                          >
                            {content}
                          </button>
                        ) : j === 0 && onRow ? (
                          <button
                            type="button"
                            className={styles.rowButton}
                            onClick={() => onRow(row)}
                          >
                            {content}
                          </button>
                        ) : (
                          content
                        )}
                      </td>
                    );
                  })}
                  {actions && (
                    <td>
                      <div className={styles.rowActions}>{actions(row)}</div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>{panel.empty ?? "Bu tanlovda yozuv yo‘q."}</Empty>
      )}
      {rows.length > 50 && (
        <div className={styles.pagination}>
          <span>
            {(page - 1) * 50 + 1}–{Math.min(page * 50, rows.length)} /{" "}
            {rows.length.toLocaleString("uz-UZ")}
          </span>
          <div>
            <button
              type="button"
              disabled={page === 1}
              onClick={() => setPage((p) => p - 1)}
              aria-label="Oldingi sahifa"
            >
              <ChevronLeft size={14} />
            </button>
            <span>{page}-sahifa</span>
            <button
              type="button"
              disabled={page * 50 >= rows.length}
              onClick={() => setPage((p) => p + 1)}
              aria-label="Keyingi sahifa"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
function minor(v: string) {
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(v);
  return m
    ? (m[1] ? BigInt(-1) : BigInt(1)) *
        (BigInt(m[2]) * BigInt(100) + BigInt((m[3] ?? "").padEnd(2, "0")))
    : BigInt(0);
}
function axisAmount(items: Item[], tick: number) {
  let max = BigInt(100);
  for (const item of items) {
    const ds = item.display?.startsWith("{")
      ? Object.values(JSON.parse(item.display) as Record<string, string>)
      : [item.display ?? "0"];
    for (const x of ds) {
      const n = minor(x),
        abs = n < BigInt(0) ? -n : n;
      if (abs > max) max = abs;
    }
  }
  const n = (max * BigInt(Math.round(tick))) / BigInt(100),
    abs = n < BigInt(0) ? -n : n;
  return compactMoney(
    (n < BigInt(0) ? "-" : "") +
      String(abs / BigInt(100)) +
      "." +
      String(abs % BigInt(100)).padStart(2, "0"),
  );
}

function chartDisplay(item: Item, unit?: string, key?: string, exact = false) {
  if (unit === "money") {
    let raw = item.display;
    if (key && raw?.startsWith("{"))
      raw = (JSON.parse(raw) as Record<string, string>)[key];
    return (exact ? value(raw, "money") : compactMoney(raw)) + " so‘m";
  }
  return value(key ? item.values?.[key] : item.value);
}
export function Diagram({
  panel,
  report,
  onItem,
}: {
  panel: Panel;
  report: StudioData;
  onItem: (item: Item) => void;
}) {
  const items = panel.items ?? [],
    series = panel.series ?? [],
    monetary = panel.unit === "money";
  const nonempty = items.some(
    (i) =>
      i.value !== null ||
      (i.values && Object.values(i.values).some((v) => v !== null)),
  );
  if (!items.length || !nonempty)
    return <Empty>Diagramma uchun yetarli ma’lumot yo‘q.</Empty>;
  if (panel.kind === "bars" || panel.kind === "stacked")
    return (
      <div className={styles.bars}>
        {panel.kind === "stacked" && (
          <div className={styles.legend}>
            {series.map((s) => (
              <span key={s.key}>
                <i style={{ background: s.color }} />
                {s.label}
              </span>
            ))}
          </div>
        )}
        {items.map((item, i) => {
          const max = Math.max(1, ...items.map((x) => Math.abs(x.value ?? 0))),
            total = Object.values(item.values ?? {}).reduce<number>(
              (n, v) => n + (v ?? 0),
              0,
            ),
            percent = !monetary && panel.id !== "hours";
          return (
            <button
              type="button"
              key={item.id ?? item.name + ":" + i}
              className={styles.barRow}
              onClick={() => onItem(item)}
              aria-label={item.name + " · " + chartDisplay(item, panel.unit)}
            >
              <span title={item.name}>{item.name}</span>
              <span className={styles.barTrack}>
                {panel.kind === "stacked" ? (
                  series.map((s) => (
                    <i
                      key={s.key}
                      style={{
                        width:
                          (total
                            ? (Number(item.values?.[s.key] ?? 0) / total) * 100
                            : 0) + "%",
                        background: s.color,
                      }}
                    />
                  ))
                ) : (
                  <i
                    style={{
                      width:
                        (percent
                          ? Math.min(100, Math.abs(item.value ?? 0))
                          : (Math.abs(item.value ?? 0) / max) * 100) + "%",
                      background: item.color ?? colors[0],
                    }}
                  />
                )}
              </span>
              <strong>
                {chartDisplay(item, panel.unit)}
                {percent ? "%" : ""}
              </strong>
            </button>
          );
        })}
      </div>
    );
  if (panel.kind === "donut") {
    const total = items.reduce((n, item) => n + (item.value ?? 0), 0);
    let center = monetary
        ? compactMoney(report.metrics[0]?.value)
        : total.toLocaleString("uz-UZ"),
      suffix = monetary ? "so‘m" : "ta";
    if (panel.id === "reasons") {
      center = value(report.metrics[0]?.value);
      suffix = "o‘quvchi";
    }
    if (panel.id === "cabinet") {
      center =
        Math.round(
          ((items.find((x) => x.name === "Kirgan")?.value ?? 0) /
            Math.max(1, total)) *
            100,
        ) + "%";
      suffix = "kirgan";
    }
    if (panel.id === "attendance" && report.tab === "card") {
      center = value(
        report.metrics.find((m) => m.id === "attendance")?.value,
        "percent",
      );
      suffix = "davomat";
    }
    return (
      <div className={styles.donut}>
        <div className={styles.donutChart} role="img" aria-label={panel.title}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={items.map((item, i) => ({
                  ...item,
                  fill: item.color ?? colors[i % colors.length],
                }))}
                dataKey="value"
                nameKey="name"
                innerRadius="65%"
                outerRadius="91%"
                paddingAngle={0}
                stroke="none"
                isAnimationActive={false}
                onClick={(_entry: unknown, index: number) =>
                  onItem(items[index])
                }
              />
            </PieChart>
          </ResponsiveContainer>
          <div className={styles.donutCenter}>
            <strong>{center}</strong>
            <small>{suffix}</small>
          </div>
        </div>
        <div className={styles.donutLegend}>
          {items.map((item, i) => (
            <button key={i} type="button" onClick={() => onItem(item)}>
              <i
                style={{ background: item.color ?? colors[i % colors.length] }}
              />
              <span>{item.name}</span>
              <strong>{chartDisplay(item, panel.unit)}</strong>
            </button>
          ))}
        </div>
      </div>
    );
  }
  const chartRows = items.map((item) => ({
    ...item,
    ...(item.values ?? {}),
    name: item.name,
    value: item.value,
  }));
  const tooltip = ({
    active,
    payload,
  }: {
    active?: boolean;
    payload?: readonly { payload?: Item; dataKey?: unknown; name?: unknown }[];
  }) =>
    active && payload?.[0]?.payload ? (
      <div className={styles.tooltip}>
        <strong>{payload[0].payload.name}</strong>
        {payload.map(
          (p, i) =>
            p.payload && (
              <div key={i}>
                {series.find((s) => s.key === p.dataKey)?.label ?? panel.title}:{" "}
                {chartDisplay(
                  p.payload,
                  panel.unit,
                  String(p.dataKey) === "value" ? undefined : String(p.dataKey),
                  true,
                )}
              </div>
            ),
        )}
      </div>
    ) : null;
  const click = (state: unknown) => {
    const i = (state as { activeTooltipIndex?: number | string })
      ?.activeTooltipIndex;
    if (i !== undefined && items[Number(i)]) onItem(items[Number(i)]);
  };
  return (
    <>
      <div className={styles.plot} role="img" aria-label={panel.title}>
        <ResponsiveContainer width="100%" height="100%">
          {panel.kind === "line" ? (
            <LineChart
              data={chartRows}
              margin={{ top: 18, right: 18, left: -18, bottom: 0 }}
              onClick={click}
            >
              <CartesianGrid stroke="#edf1f8" vertical={false} />
              <XAxis
                dataKey="name"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 10, fill: "#7d8da8" }}
                minTickGap={14}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 9, fill: "#94a2b9" }}
                tickFormatter={
                  monetary ? (t) => axisAmount(items, Number(t)) : undefined
                }
              />
              <Tooltip content={tooltip} />
              {series.length ? (
                series.map((s) => (
                  <Line
                    key={s.key}
                    dataKey={s.key}
                    stroke={s.color}
                    strokeWidth={1.8}
                    dot={{ r: 3, strokeWidth: 1.3, fill: "#fff" }}
                    isAnimationActive={false}
                    connectNulls={false}
                  />
                ))
              ) : (
                <Line
                  dataKey="value"
                  stroke={monetary ? "#126542" : colors[0]}
                  strokeWidth={1.8}
                  dot={{ r: 3, fill: "#fff", strokeWidth: 1.3 }}
                  isAnimationActive={false}
                  connectNulls={false}
                />
              )}
            </LineChart>
          ) : (
            <BarChart
              data={chartRows}
              margin={{ top: 18, right: 8, left: -18, bottom: 0 }}
              onClick={click}
            >
              <CartesianGrid stroke="#edf1f8" vertical={false} />
              <XAxis
                dataKey="name"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 10, fill: "#7d8da8" }}
                minTickGap={6}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 9, fill: "#94a2b9" }}
                tickFormatter={
                  monetary ? (t) => axisAmount(items, Number(t)) : undefined
                }
              />
              <Tooltip content={tooltip} />
              {panel.target !== undefined && (
                <ReferenceLine
                  y={panel.target}
                  stroke="#dc5c4b"
                  strokeDasharray="3 3"
                />
              )}
              {series.length ? (
                series.map((s) => (
                  <Bar
                    key={s.key}
                    dataKey={s.key}
                    fill={s.color}
                    radius={[3, 3, 0, 0]}
                    maxBarSize={42}
                    isAnimationActive={false}
                  />
                ))
              ) : (
                <Bar
                  dataKey="value"
                  fill={colors[0]}
                  radius={[3, 3, 0, 0]}
                  maxBarSize={46}
                  isAnimationActive={false}
                >
                  {items.map((item, i) => (
                    <Cell key={i} fill={item.color ?? colors[0]} />
                  ))}
                </Bar>
              )}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
      {series.length > 0 && (
        <div className={styles.legend}>
          {series.map((s) => (
            <span key={s.key}>
              <i style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      )}
      <details className={styles.chartValues}>
        <summary>Diagramma ma’lumotlari</summary>
        <table>
          <thead>
            <tr>
              <th>Nomi</th>
              {series.length ? (
                series.map((s) => <th key={s.key}>{s.label}</th>)
              ) : (
                <th>Qiymat</th>
              )}
            </tr>
          </thead>
          <tbody>
            {items.map((item, i) => (
              <tr key={i}>
                <td>{item.name}</td>
                {series.length ? (
                  series.map((s) => (
                    <td key={s.key}>
                      {chartDisplay(item, panel.unit, s.key, true)}
                    </td>
                  ))
                ) : (
                  <td>{chartDisplay(item, panel.unit, undefined, true)}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
