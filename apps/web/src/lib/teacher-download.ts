import { api } from "./api";
// Existing private report export: server rechecks actor, scope and requested format.
export async function teacherReportDownload(
  body: Record<string, unknown>,
  format: "xlsx" | "pdf",
) {
  const csrf = await api<{ token: string }>("/auth/csrf");
  const res = await fetch("/api/reports/studio/export", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "content-type": "application/json", "x-csrf-token": csrf.token },
    body: JSON.stringify({ ...body, format, masked: true, background: false }),
  });
  if (!res.ok) {
    if (res.status === 401) location.assign("/login");
    const d = await res.json().catch(() => ({}));
    throw Error(
      typeof d.message === "string" ? d.message : "Eksport bajarilmadi.",
    );
  }
  if (res.status === 202)
    throw Error("Hisobot hajmi katta. Davr yoki guruh filtrini toraytiring.");
  const url = URL.createObjectURL(await res.blob()),
    a = document.createElement("a");
  a.href = url;
  a.download = "oqituvchi-hisobot." + format;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
