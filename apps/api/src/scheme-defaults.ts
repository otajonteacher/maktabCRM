import { createHash } from "node:crypto";

const prefixes: Record<string, string> = {
  matematika: "MATE",
  "rus tili": "RUS",
  "ingliz tili": "INGL",
  "ona tili": "ONA",
  adabiyot: "ADAB",
  fizika: "FIZ",
  kimyo: "KIM",
  biologiya: "BIO",
  geografiya: "GEO",
  tarix: "TAR",
  informatika: "INFO",
  "jismoniy tarbiya": "JISM",
};
const slug = (value: string) =>
  value
    .normalize("NFKD")
    .toUpperCase()
    .replace(/[‘’ʻʼ'`]/g, "")
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

export function schemeDefaults(
  subject: { name: string; code: string },
  classes: { code: string }[],
  mode: string,
) {
  const key = subject.name
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("uz");
  const prefix =
    prefixes[key] ||
    slug(subject.name).split("_")[0]?.slice(0, 4) ||
    slug(subject.code).slice(0, 4) ||
    "FAN";
  const codes = classes.map((c) => c.code);
  const base = `${prefix}_${codes.map(slug).join("_")}`;
  // Keep long multi-class selections deterministic without exceeding the DTO limit.
  const code =
    base.length <= 40
      ? base
      : `${base.slice(0, 31).replace(/_+$/g, "")}_${createHash("sha256").update(base).digest("hex").slice(0, 8).toUpperCase()}`;
  const suffix = mode === "LEVEL_GROUP" ? "daraja guruhlari" : "sinf guruhi";
  const name = `${subject.name} — ${codes.length ? codes.join(", ") + " " : ""}${suffix}`;
  return {
    code,
    name:
      name.length <= 100
        ? name
        : `${subject.name.slice(0, 45)} — ${codes.length} sinf ${suffix}`,
  };
}
