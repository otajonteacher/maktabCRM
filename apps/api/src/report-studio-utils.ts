import { Prisma } from "@prisma/client";
import { ReportError } from "./reports";
import { dateOnly } from "./student-rules";
import type {
  StudioColumn,
  StudioItem,
  StudioMetric,
  StudioPanel,
  StudioRow,
} from "./report-studio-types";
export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const cap = (items: unknown[], max = 10000) => {
  if (items.length > max)
    throw new ReportError(
      "Hisobot hajmi katta. Davr yoki filtrni toraytiring.",
      413,
    );
};
export const ids = (values: string[]) =>
  Prisma.join(
    (values.length ? values : ["00000000-0000-4000-8000-000000000000"]).map(
      (x) => Prisma.sql`${x}::uuid`,
    ),
  );
export const pct = (n: number, d: number) =>
  d ? Math.round((n / d) * 1000) / 10 : null;
export const mean = (a: (number | null)[]) => {
  const x = a.filter((v): v is number => v !== null && Number.isFinite(v));
  return x.length
    ? Math.round((x.reduce((s, v) => s + v, 0) / x.length) * 10) / 10
    : null;
};
export const money = (v: unknown) =>
  new Prisma.Decimal(String(v ?? 0)).toFixed(2);
export const sumMoney = (rows: StudioRow[], key: string) =>
  rows
    .reduce((s, r) => s.plus(String(r[key] ?? 0)), new Prisma.Decimal(0))
    .toFixed(2);
export const sum = (rows: StudioRow[], key: string) =>
  rows.reduce((s, r) => s + Number(r[key] ?? 0), 0);
export const metric = (
  id: string,
  label: string,
  value: string | number | null,
  kind?: StudioMetric["kind"],
  tone?: StudioMetric["tone"],
  note?: string,
): StudioMetric => ({ id, label, value, kind, tone, note, detail: id });
export const table = (
  id: string,
  title: string,
  columns: StudioColumn[],
  rows: StudioRow[],
  width: StudioPanel["width"] = "main",
): StudioPanel => ({
  id,
  title,
  kind: "table",
  columns,
  rows,
  total: rows.length,
  width,
});
export const chart = (
  id: string,
  title: string,
  kind: StudioPanel["kind"],
  items: StudioItem[],
  width: StudioPanel["width"] = "side",
  extra: Partial<StudioPanel> = {},
): StudioPanel => ({ id, title, kind, items, width, ...extra });
export const cols = (
  defs: [string, string, StudioColumn["kind"]?][],
): StudioColumn[] => defs.map(([key, label, kind]) => ({ key, label, kind }));
export const grouped = (rows: StudioRow[], key: string) => {
  const out = new Map<string, StudioRow[]>();
  for (const row of rows) {
    const k = String(row[key] ?? "—");
    const group = out.get(k) || [];
    group.push(row);
    out.set(k, group);
  }
  return out;
};
export const filtered = (rows: StudioRow[], search?: string) =>
  search
    ? rows.filter((r) =>
        Object.values(r).some((v) =>
          String(v ?? "")
            .toLocaleLowerCase("uz")
            .includes(search.toLocaleLowerCase("uz")),
        ),
      )
    : rows;
export function months(from: string, to: string) {
  const list: string[] = [];
  const d = dateOnly(from);
  d.setUTCDate(1);
  for (; iso(d) <= to; d.setUTCMonth(d.getUTCMonth() + 1)) list.push(iso(d));
  return list;
}
export const monthName = (s: string) =>
  dateOnly(s).toLocaleDateString("uz-UZ", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
export const palette = [
  "#304e94",
  "#69c69b",
  "#f5c45f",
  "#e86e5a",
  "#b594e0",
  "#9db2e4",
];
// Decimal is used for the calculation; only normalized chart geometry is numeric.
export function moneyItems(
  rows: { name: string; amount: string; id?: string }[],
): StudioItem[] {
  const max = rows.reduce(
    (s, r) => Prisma.Decimal.max(s, new Prisma.Decimal(r.amount).abs()),
    new Prisma.Decimal(1),
  );
  return rows.map((r, i) => ({
    name: r.name,
    id: r.id,
    value: max.isZero()
      ? 0
      : new Prisma.Decimal(r.amount).div(max).mul(100).toNumber(),
    display: r.amount,
    color: palette[i % palette.length],
  }));
}
export function maskPhone(v: string) {
  const digits = v.replace(/\D/g, "");
  return digits
    ? "+" + digits.slice(0, 5) + " ••• •• " + digits.slice(-2)
    : "—";
}
