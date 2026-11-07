import { Prisma } from "@prisma/client";
const D = Prisma.Decimal.clone({
  precision: 40,
  rounding: Prisma.Decimal.ROUND_HALF_UP,
});
export class ArithmeticError extends Error {}
const bad = (message: string): never => {
  throw new ArithmeticError(message);
};
const clean = (x: string) =>
  x
    .trim()
    .replace(/[\s\u00a0\u202f]/g, "")
    .replace(",", ".");
export function inputDecimal(value: string) {
  const s = clean(value);
  if (!/^(?:\d+(?:\.\d+)?)(?:[eE][+-]?\d{1,2})?$/.test(s) || s.length > 40)
    bad("Son noto‘g‘ri yozilgan.");
  const d = new D(s);
  if (!d.isFinite() || d.abs().gt("9999999999.99") || d.decimalPlaces() > 2)
    bad("Summa 10 xonagacha va ikki kasrgacha bo‘lsin.");
  return d;
}
export function financeArithmetic(
  expression: string,
  cells: readonly string[],
  row: number,
  allowed: readonly number[],
) {
  const source = expression
    .trim()
    .replace(/^=/, "")
    .replace(/\s/g, "")
    .replace(/,/g, ".");
  if (!source || source.length > 200) bad("Formula 200 belgigacha bo‘lsin.");
  let at = 0,
    ops = 0,
    depth = 0;
  const references: { cell: string; value: string }[] = [];
  const bounded = (d: InstanceType<typeof D>) => {
    if (!d.isFinite() || d.abs().gt("1000000000000000000"))
      bad("Formula natijasi chegaradan oshdi.");
    return d;
  };
  function atom(): InstanceType<typeof D> {
    if (++depth > 12) bad("Qavslar soni ko‘p.");
    let d: InstanceType<typeof D>;
    const c = source[at];
    if (c === "+" || c === "-") {
      at++;
      if (++ops > 30) bad("Formula amallari ko‘p.");
      d = atom();
      if (c === "-") d = d.negated();
    } else if (c === "(") {
      at++;
      d = add();
      if (source[at++] !== ")") bad("Qavs yopilmagan.");
    } else {
      const ref = /^\$?([A-Z]{1,2})\$?(\d{1,6})/.exec(source.slice(at));
      if (ref) {
        at += ref[0].length;
        let col = 0;
        for (const v of ref[1]) col = col * 26 + v.charCodeAt(0) - 64;
        col--;
        if (Number(ref[2]) !== row || !allowed.includes(col))
          bad(
            "Formula faqat shu qatordagi ruxsatli son katagiga murojaat qiladi.",
          );
        const raw = cells[col]?.trim() || "0";
        if (raw.startsWith("="))
          bad("Formulali katakka zanjirli murojaat taqiqlangan.");
        d = inputDecimal(raw);
        references.push({ cell: ref[0], value: d.toFixed(2) });
      } else {
        const n = /^\d+(?:\.\d+)?/.exec(source.slice(at));
        if (!n)
          bad(
            "Faqat son, +, −, *, /, qavs va shu qator kataklari ruxsat etilgan.",
          );
        at += n![0].length;
        d = bounded(new D(n![0]));
      }
    }
    depth--;
    return bounded(d);
  }
  function mul() {
    let d = atom();
    while (source[at] === "*" || source[at] === "/") {
      if (++ops > 30) bad("Formula amallari ko‘p.");
      const op = source[at++],
        rhs = atom();
      if (op === "/" && rhs.isZero()) bad("Nolga bo‘lish mumkin emas.");
      d = bounded(op === "*" ? d.mul(rhs) : d.div(rhs));
    }
    return d;
  }
  function add() {
    let d = mul();
    while (source[at] === "+" || source[at] === "-") {
      if (++ops > 30) bad("Formula amallari ko‘p.");
      const op = source[at++],
        rhs = mul();
      d = bounded(op === "+" ? d.add(rhs) : d.sub(rhs));
    }
    return d;
  }
  const result = add();
  if (at !== source.length) bad("Bu formula yoki funksiya ruxsat etilmagan.");
  if (result.lt(0) || result.gt("9999999999.99"))
    bad("Yakuniy summa manfiy yoki chegaradan katta.");
  return {
    formula: "=" + source,
    references,
    exact: result.toString(),
    rounded: !result.eq(result.toDecimalPlaces(2)),
    value: result.toDecimalPlaces(2).toFixed(2),
  };
}
