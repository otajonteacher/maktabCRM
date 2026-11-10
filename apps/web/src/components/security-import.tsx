"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Row, post, errorText, roleNames } from "@/lib/security-studio";
import { Modal, Table, Tag } from "./security-ui";
import s from "./security.module.css";
async function download(path: string, reason?: string) {
  const csrf = reason ? await api<{ token: string }>("/auth/csrf") : null,
    response = await fetch("/api/security-studio" + path, {
      method: reason ? "POST" : "GET",
      credentials: "same-origin",
      cache: "no-store",
      ...(reason
        ? {
            headers: {
              "content-type": "application/json",
              "x-csrf-token": csrf!.token,
            },
            body: JSON.stringify({ reason }),
          }
        : {}),
    });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.message || "Fayl olinmadi.");
  }
  const url = URL.createObjectURL(await response.blob()),
    a = document.createElement("a");
  a.href = url;
  a.download = reason
    ? "xodim_takliflari.xlsx"
    : "xodim_hisoblari_shablon.xlsx";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function SecurityImport({
  onClose,
  onChanged,
}: {
  onClose: () => void;
  onChanged: () => void;
}) {
  const [file, setFile] = useState<File | null>(null),
    [reason, setReason] = useState(""),
    [data, setData] = useState<Row | null>(null),
    [filter, setFilter] = useState("ALL"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [progress, setProgress] = useState<Row | null>(null);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function preview() {
    if (!file) return;
    const csrf = await api<{ token: string }>("/auth/csrf"),
      body = new FormData();
    body.append("file", file);
    body.append("reason", reason);
    const response = await fetch("/api/security-studio/imports/preview", {
        method: "POST",
        credentials: "same-origin",
        headers: { "x-csrf-token": csrf.token },
        body,
        cache: "no-store",
      }),
      result = await response.json();
    if (!response.ok) throw new Error(result.message || "Fayl tekshirilmadi.");
    setData(result);
    setProgress(null);
  }
  async function confirm() {
    if (!data) return;
    let next: Row = {
      id: data.id,
      version: progress?.version ?? data.version,
      done: false,
    };
    while (!next.done) {
      next = await post("/imports/confirm", {
        id: data.id,
        version: next.version,
        reason,
      });
      setProgress(next);
    }
    onChanged();
  }
  return (
    <Modal
      title="Xodim hisoblarini Exceldan yaratish"
      subtitle="Shablon → Fayl yuklash → Tekshirish va yaratish"
      onClose={onClose}
      busy={busy}
    >
      <div className={s.form}>
        <p className={s.note}>
          Telefon va lavozim kadrlar bazasi bilan tekshiriladi. Rol fayldan
          berilmaydi. Taklif havolalari shaxsiy faylda olinadi; SMS
          yuborilmaydi.
        </p>
        <button
          disabled={busy}
          onClick={() => run(() => download("/imports/template"))}
        >
          ↓ Shablonni yuklab olish
        </button>
        <label>
          Sabab *
          <textarea
            minLength={5}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={busy || !!data}
          />
        </label>
        {!data ? (
          <>
            <label>
              XLSX fayl · 2 MiB, 200 qatorgacha
              <input
                type="file"
                accept=".xlsx"
                disabled={busy}
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <button
              className={s.primary}
              disabled={busy || !file || reason.trim().length < 5}
              onClick={() => run(preview)}
            >
              Tekshirish
            </button>
          </>
        ) : (
          <>
            <strong>{file?.name}</strong>
            <div className={s.chips}>
              {[
                ["ALL", "Hammasi", data.rows.length],
                ["NEW", "Yangi", data.newCount],
                ["EXISTING", "Mavjud", data.existingCount],
                ["ERROR", "Xato", data.errorCount],
              ].map(([id, label, count]) => (
                <button
                  key={id}
                  className={filter === id ? s.active : ""}
                  onClick={() => setFilter(String(id))}
                >
                  {label} {count}
                </button>
              ))}
            </div>
            <Table
              items={data.rows.filter(
                (r: Row) => filter === "ALL" || r.state === filter,
              )}
              columns={[
                { title: "№", render: (r) => r.number },
                { title: "Xodim", render: (r) => r.name },
                { title: "Telefon", render: (r) => r.phone },
                { title: "Lavozim", render: (r) => r.position },
                { title: "Rol", render: (r) => roleNames[r.role] ?? r.role },
                {
                  title: "Tekshiruv",
                  render: (r) => (
                    <Tag
                      tone={
                        r.state === "NEW"
                          ? "green"
                          : r.state === "ERROR"
                            ? "red"
                            : "amber"
                      }
                    >
                      {r.message}
                    </Tag>
                  ),
                },
              ]}
            />
            {progress && (
              <p className={s.note}>
                {progress.done ? "Yakunlandi" : "Bajarilmoqda"}:{" "}
                {progress.accepted} ta hisob yaratildi ·{" "}
                {progress.processed ?? data.rows.length}/{data.rows.length}
              </p>
            )}
            <footer className={s.modalFoot}>
              <button
                disabled={busy}
                onClick={() => {
                  setData(null);
                  setProgress(null);
                }}
              >
                Boshqa fayl
              </button>
              {progress?.done ? (
                <button
                  className={s.primary}
                  disabled={busy}
                  onClick={() =>
                    run(() => download("/imports/" + data.id + "/file", reason))
                  }
                >
                  Shaxsiy takliflar faylini olish
                </button>
              ) : (
                <button
                  className={s.primary}
                  disabled={busy || !data.newCount}
                  onClick={() => run(confirm)}
                >
                  {busy
                    ? "Yaratilmoqda…"
                    : data.newCount + " ta hisob yaratish"}
                </button>
              )}
            </footer>
          </>
        )}
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
