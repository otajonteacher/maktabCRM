"use client";
import { useEffect, useRef, useState } from "react";
import { Download, KeyRound, ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";
import { staffDownload } from "@/lib/staff-directory";
import s from "./parent-credentials.module.css";
type Row = {
  id: string;
  name: string;
  guardianNo: string;
  version: number;
  hasAccount: boolean;
  eligible: boolean;
  reason: string | null;
  children: number;
};
type Package = {
  id: string;
  count: number;
  createdAt: string;
  expiresAt: string;
};
type Issue = {
  packageId: string;
  count: number;
  skipped: { id: string; name: string; reason: string }[];
};
const post = (body: unknown) => ({
  method: "POST",
  body: JSON.stringify(body),
});
const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Amal bajarilmadi.";
export function ParentCredentials({
  ids = [],
  back,
}: {
  ids?: string[];
  back: () => void;
}) {
  const [rows, setRows] = useState<Row[] | null>(null),
    [packages, setPackages] = useState<Package[]>([]),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState({ done: 0, total: 0, count: 0 }),
    [page, setPage] = useState(1),
    [query, setQuery] = useState(""),
    [reset, setReset] = useState<Row | null>(null),
    [reason, setReason] = useState(
      "Login-parol kartalarini ota-onalarga tarqatish",
    ),
    [revision, refresh] = useState(0);
  const stop = useRef(false),
    live = useRef(true),
    queue = useRef<
      { key: string; parents: { id: string; version: number }[] }[]
    >([]),
    index = useRef(0),
    completed = useRef<string[]>([]),
    resetKey = useRef(crypto.randomUUID());
  const scope = ids.join(",");
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      stop.current = true;
    };
  }, []);
  useEffect(() => {
    const c = new AbortController();
    api<{ items: Row[] }>("/parent-access/preview", {
      ...post({ ids: scope ? scope.split(",") : [] }),
      signal: c.signal,
    })
      .then((d) => {
        if (!c.signal.aborted) setRows(d.items);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorText(e));
      });
    api<{ items: Package[] }>("/parent-access/packages/list", {
      ...post({ ids: scope ? scope.split(",") : [] }),
      signal: c.signal,
    })
      .then((d) => {
        if (!c.signal.aborted) setPackages(d.items);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorText(e));
      });
    return () => c.abort();
  }, [scope, revision]);
  async function pdf(packageIds: string[]) {
    await staffDownload(
      "/parent-access/packages/export",
      "ota-ona-login-parol-kartalari.pdf",
      {
        packageIds,
        ids: scope ? scope.split(",") : [],
        reason: "Ota-ona kirish kartalarini shaxsan tarqatish uchun chop etish",
      },
    );
  }
  async function issue() {
    if (busy) return;
    setError("");
    setNotice("");
    stop.current = false;
    setBusy(true);
    try {
      if (!queue.current.length) {
        const selected = (rows ?? []).filter((r) => r.eligible);
        queue.current = Array.from(
          { length: Math.ceil(selected.length / 25) },
          (_, i) => ({
            key: crypto.randomUUID(),
            parents: selected
              .slice(i * 25, i * 25 + 25)
              .map((r) => ({ id: r.id, version: r.version })),
          }),
        );
        index.current = 0;
        completed.current = [];
        setProgress({ done: 0, total: selected.length, count: 0 });
      }
      while (index.current < queue.current.length && !stop.current) {
        const batch = queue.current[index.current];
        const d = await api<Issue>(
          "/parent-access/issue",
          post({
            requestKey: batch.key,
            parents: batch.parents,
            mode: "ISSUE",
            reason,
          }),
        );
        if (d.count) completed.current.push(d.packageId);
        index.current++;
        if (live.current)
          setProgress((p) => ({
            done: p.done + batch.parents.length,
            total: p.total,
            count: p.count + d.count,
          }));
      }
      if (!live.current) return;
      if (index.current === queue.current.length) {
        const count = completed.current.length;
        queue.current = [];
        index.current = 0;
        setNotice(
          count
            ? "Kartalar tayyor. PDFni yuklab olib, kesib ota-onalarga tarqating."
            : "Yangi karta yaratilmagan. Ishlayotgan hisoblarning paroli saqlandi.",
        );
        refresh((v) => v + 1);
        if (count) await pdf(completed.current);
      } else
        setNotice(
          "Jarayon to‘xtatildi. Tayyor kartalar saqlangan; davom ettirishingiz mumkin.",
        );
    } catch (e) {
      if (live.current) {
        setError(errorText(e));
        refresh((v) => v + 1);
      }
    } finally {
      if (live.current) setBusy(false);
    }
  }
  async function resetPassword() {
    if (!reset || busy) return;
    setBusy(true);
    setError("");
    try {
      const d = await api<Issue>(
        "/parent-access/password/reset",
        post({
          requestKey: resetKey.current,
          parents: [{ id: reset.id, version: reset.version }],
          mode: "RESET",
          reason,
        }),
      );
      if (!d.count) throw Error(d.skipped[0]?.reason ?? "Parol tiklanmadi.");
      completed.current = [d.packageId];
      setReset(null);
      refresh((v) => v + 1);
      setNotice(
        "Yangi vaqtinchalik parol yaratildi. Eski parol va sessiyalar bekor qilindi.",
      );
      await pdf([d.packageId]);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function printAll() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await pdf(packages.map((p) => p.id));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const eligible = rows?.filter((r) => r.eligible) ?? [],
    filtered =
      rows?.filter((r) =>
        (r.name + " " + r.guardianNo)
          .toLocaleLowerCase("uz")
          .includes(query.trim().toLocaleLowerCase("uz")),
      ) ?? [],
    shown = filtered.slice((page - 1) * 25, page * 25);
  return (
    <div className={s.root}>
      <header className={s.heading}>
        <div>
          <button className={s.back} disabled={busy} onClick={back}>
            <ArrowLeft size={14} /> Ota-onalarga qaytish
          </button>
          <h1>Ota-onalarning login-parollari</h1>
          <p>
            {ids.length ? "Tanlangan ota-onalar" : "Barcha ota-onalar"} · kesib
            tarqatiladigan kirish kartalari
          </p>
        </div>
        <div className={s.actions}>
          <button
            disabled={busy || !packages.length}
            onClick={() => void printAll()}
          >
            <Download size={14} /> Tayyor kartalar PDF
          </button>
        </div>
      </header>
      <div className={s.stats}>
        <section>
          <small>Ro‘yxatda</small>
          <strong>{rows?.length ?? "—"}</strong>
        </section>
        <section>
          <small>Yaratishga tayyor</small>
          <strong>{eligible.length}</strong>
        </section>
        <section>
          <small>Hisobi mavjud</small>
          <strong>{rows?.filter((r) => r.hasAccount).length ?? "—"}</strong>
        </section>
        <section>
          <small>Saqlangan kartalar</small>
          <strong>{packages.reduce((n, p) => n + p.count, 0)}</strong>
        </section>
      </div>
      <section className={s.card}>
        <h2>Login-parollarni bir amalda yaratish</h2>
        <p>
          Bazadagi faol farzand bog‘lanishlari maktab tomonidan ommaviy
          tasdiqlanadi. Yangi kabinetlar avtomatik ochiladi. Ishlayotgan
          hisoblar, bloklar va moliyaviy huquqlar saqlanadi.
        </p>
        <p>
          Har bir ota-onaga alohida tasodifiy vaqtinchalik parol beriladi.
          Ota-ona birinchi kirishda o‘z parolini o‘rnatadi. Kartalar faqat
          direktor uchun 24 soat ichida yuklab olinadi.
        </p>
        <label>
          Amal sababi
          <input
            disabled={busy || !!queue.current.length}
            value={reason}
            minLength={5}
            maxLength={300}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <div className={s.actions}>
          <button
            className={s.primary}
            disabled={
              busy ||
              reason.trim().length < 5 ||
              (!eligible.length && !queue.current.length)
            }
            onClick={() => void issue()}
          >
            <KeyRound size={14} />
            {queue.current.length
              ? "Davom ettirish"
              : eligible.length +
                " ta ota-onaga login-parol yaratish va PDF olish"}
          </button>
          {busy && (
            <button
              onClick={() => {
                stop.current = true;
              }}
            >
              Joriy qismdan keyin to‘xtatish
            </button>
          )}
        </div>
        {!!progress.total && (
          <div role="status">
            <progress max={progress.total} value={progress.done} />
            <p>
              {progress.done} / {progress.total} ta tekshirildi ·{" "}
              {progress.count} ta karta yaratildi
            </p>
          </div>
        )}
      </section>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {!busy && !!queue.current.length && (
        <button
          onClick={() => {
            queue.current = [];
            index.current = 0;
            setError("");
            refresh((v) => v + 1);
          }}
        >
          Ro‘yxatni qayta tekshirish
        </button>
      )}
      {notice && (
        <p className={s.notice} role="status">
          {notice}
        </p>
      )}
      {reset && (
        <section className={s.card} aria-label="Ota-ona parolini tiklash">
          <h2>Parolni tiklash · {reset.name}</h2>
          <p>
            Yangi vaqtinchalik parol va karta yaratiladi. Eski sessiyalar va
            kirish takliflari bekor qilinadi.
          </p>
          <div className={s.actions}>
            <button disabled={busy} onClick={() => setReset(null)}>
              Bekor qilish
            </button>
            <button
              className={s.primary}
              disabled={busy || reason.trim().length < 5}
              onClick={() => void resetPassword()}
            >
              Yangi parol va karta yaratish
            </button>
          </div>
        </section>
      )}
      <section className={s.card}>
        <h2>Ota-onalar va kirish holati</h2>
        <label>
          Ota-ona yoki kod bo‘yicha qidirish
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Ism yoki par0184…"
          />
        </label>
        {!rows ? (
          <p role="status">Ro‘yxat tekshirilmoqda…</p>
        ) : (
          <>
            <div className={s.tableWrap}>
              <table>
                <thead>
                  <tr>
                    <th>Kod</th>
                    <th>Ota-ona / vasiy</th>
                    <th>Farzandlar</th>
                    <th>Holat</th>
                    <th>Amal</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.id}>
                      <td>{r.guardianNo}</td>
                      <td>{r.name}</td>
                      <td>{r.children}</td>
                      <td>
                        {r.eligible ? (
                          <span className={s.ready}>Yaratishga tayyor</span>
                        ) : (
                          r.reason
                        )}
                      </td>
                      <td>
                        {r.hasAccount && (
                          <button
                            disabled={busy || !!queue.current.length}
                            onClick={() => {
                              setReset(r);
                              resetKey.current = crypto.randomUUID();
                              setReason(
                                "Ota-ona yo‘qotgan kirish parolini tiklash",
                              );
                              setError("");
                            }}
                          >
                            Parolni tiklash
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!filtered.length && <p>Ota-ona topilmadi.</p>}
            <footer className={s.actions}>
              <button
                disabled={busy || page === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Oldingi
              </button>
              <span>{page}-sahifa</span>
              <button
                disabled={busy || page * 25 >= filtered.length}
                onClick={() => setPage((p) => p + 1)}
              >
                Keyingi
              </button>
            </footer>
          </>
        )}
      </section>
    </div>
  );
}
