"use client";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { teacherNumber } from "@/lib/teacher";
import s from "./teacher-pages.module.css";
export const scoreTone = (v: number | null | undefined) =>
  v == null
    ? "#c7d2e5"
    : v >= 85
      ? "#156541"
      : v >= 75
        ? "#334f96"
        : v >= 55
          ? "#dda800"
          : "#d6372b";
export function Progress({
  value,
  percent = true,
}: {
  value: number | null | undefined;
  percent?: boolean;
}) {
  return (
    <span className={s.progress}>
      <span>
        <i
          style={{
            width: Math.min(100, Math.max(0, value ?? 0)) + "%",
            background: scoreTone(value),
          }}
        />
      </span>
      <strong>
        {teacherNumber(value)}
        {value != null && percent ? "%" : ""}
      </strong>
    </span>
  );
}
export function TeacherChart({
  items,
  line = false,
  target,
  unit = "%",
}: {
  items: { name: string; value: number | null }[];
  line?: boolean;
  target?: number;
  unit?: string;
}) {
  if (!items.some((x) => x.value != null))
    return <p className={s.empty}>Hisoblash uchun ma’lumot yetarli emas.</p>;
  return (
    <div
      className={s.chart}
      role="img"
      aria-label={items
        .map(
          (x) =>
            x.name +
            ": " +
            teacherNumber(x.value) +
            (x.value == null ? "" : unit),
        )
        .join("; ")}
    >
      <ResponsiveContainer width="100%" height="100%">
        {line ? (
          <LineChart
            data={items}
            margin={{ top: 15, right: 22, bottom: 5, left: -15 }}
          >
            <CartesianGrid vertical={false} stroke="#edf1f7" />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 10 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              domain={[0, unit === "%" || unit === " ball" ? 100 : "auto"]}
              tick={{ fontSize: 9 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip formatter={(v) => teacherNumber(Number(v)) + unit} />
            <Line
              dataKey="value"
              stroke="#334f96"
              strokeWidth={2}
              dot={{ r: 3, fill: "white" }}
              connectNulls={false}
            />
          </LineChart>
        ) : (
          <BarChart
            data={items}
            margin={{ top: 15, right: 15, bottom: 5, left: -15 }}
          >
            <CartesianGrid vertical={false} stroke="#edf1f7" />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 10 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              domain={[0, unit === "%" || unit === " ball" ? 100 : "auto"]}
              tick={{ fontSize: 9 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip formatter={(v) => teacherNumber(Number(v)) + unit} />
            {target != null && (
              <ReferenceLine
                y={target}
                stroke="#e16e5b"
                strokeDasharray="4 3"
              />
            )}
            <Bar
              dataKey="value"
              fill="#334f96"
              maxBarSize={58}
              radius={[3, 3, 0, 0]}
            >
              {items.map((_, i) => (
                <Cell key={i} fill="#334f96" />
              ))}
            </Bar>
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
