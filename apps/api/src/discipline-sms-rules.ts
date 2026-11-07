export const disciplinePhone = (s: string) => {
  const n = s.replace(/[\s()+-]/g, "");
  return /^998\d{9}$/.test(n) ? n : "";
};
export const disciplineSmsText = (p: {
  kind: string;
  points: number;
  criterionName: string;
  note: string;
}) =>
  "Maktab: farzandingizga " +
  (p.kind === "REWARD" ? "+" : "−") +
  p.points +
  " ball. " +
  p.criterionName +
  ". " +
  p.note.slice(0, 200) +
  " Batafsil: Intizom kabineti.";
