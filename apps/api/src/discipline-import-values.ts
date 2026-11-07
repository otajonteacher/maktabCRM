import { SettingsError } from "./settings-rules";

const normalized = (value: string) =>
  value
    .normalize("NFKC")
    .replace(/[‘’ʻʼ`]/g, "'")
    .trim()
    .toLocaleLowerCase("uz");

// Excel uses human-readable Uzbek; stored rules retain their API enum values.
// Older downloaded v1 workbooks remain readable.
export function importChoice(
  value: string,
  choices: Record<string, string>,
  fallback: string,
  label: string,
) {
  if (!value.trim()) return fallback;
  const key = normalized(value);
  const match = Object.entries(choices).find(
    ([name, code]) => normalized(name) === key || normalized(code) === key,
  );
  if (!match)
    throw new SettingsError(
      `${label}: ${Object.keys(choices).join(", ")} tanlovlaridan birini yozing.`,
    );
  return match[1];
}

export const pointChoices = { "Qat’iy": "FIXED", Oraliq: "RANGE" };
export const severityChoices = {
  Yengil: "LIGHT",
  "O‘rta": "MEDIUM",
  "Og‘ir": "HEAVY",
};
export const giverChoices = {
  "O‘qituvchi": "TEACHER",
  "Sinf rahbari": "HOMEROOM",
  Zavuch: "DEPUTY",
  Direktor: "DIRECTOR",
};
export const noteChoices = { Ha: "YES", "Yo‘q": "NO" };
export const statusChoices = { Faol: "ACTIVE", Arxivlangan: "ARCHIVED" };

export function importGrades(text: string) {
  if (!text || ["hamma", "all"].includes(normalized(text)))
    return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const grades = text.split(/[;,]/).flatMap((part) => {
    if (!/^\s*\d{1,2}\s*(?:[-–—]\s*\d{1,2}\s*)?$/.test(part))
      throw new SettingsError(
        "Kimga: Hamma yoki 1-4;5-9;10-11 kabi sinflarni yozing.",
      );
    const [from, end] = part
        .trim()
        .split(/\s*[-–—]\s*/)
        .map(Number),
      to = end ?? from;
    if (from < 1 || to > 11 || from > to)
      throw new SettingsError("Sinf bosqichi 1–11 oralig‘ida bo‘lsin.");
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  });
  return [...new Set(grades)];
}
