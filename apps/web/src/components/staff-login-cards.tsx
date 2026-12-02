"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Download, Eye, EyeOff, Copy, X } from "lucide-react";
import { api } from "@/lib/api";
import { staffDownload } from "@/lib/staff-directory";
import s from "./staff-hub.module.css";
import cs from "./staff-login-cards.module.css";
const endpoints = {staff:"/staff-logins",student:"/student-logins"};
type Audience=keyof typeof endpoints;
const post = (b: unknown) => ({ method: "POST", body: JSON.stringify(b) });
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Amal bajarilmadi.";
type Person = {
  id: string;
  name: string;
  employeeNo: string;
  position: string;
  action: string;
  state: string;
  login: string | null;
};
type Directory = {
  items: Person[];
  page: number;
  total: number;
  hasNext: boolean;
};
type Preview = {
  snapshot: string;
  items: Person[];
  create: number;
  convert: number;
  skipped: number;
};
type Cards = {
  id: string;
  count: number;
  skipped: number;
  expiresAt: string;
  loginUrl: string;
  cards: {
    id: string;
    name: string;
    employeeNo: string;
    position: string;
    login: string;
    password: string;
  }[];
};
function Dialog({
  title,
  children,
  onClose,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={s.dialog + " " + s.root + " " + cs.dialog}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className={s.dialogInner}>
        <header className={s.between}>
          <h2 id={id}>{title}</h2>
          <button
            type="button"
            className={s.icon}
            disabled={busy}
            aria-label="Oynani yopish"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function StaffLoginDialog({
  initialIds = [],
  onClose,
  onCreated,
  onChanged,
  autoCreate = false,
  audience = "staff",
}: {
  initialIds?: string[];
  onClose: () => void;
  onCreated?: (id: string) => void;
  onChanged?: () => void;
  autoCreate?: boolean;
  audience?: Audience;
}) {
  const base=endpoints[audience],student=audience==="student";
  const [ids, setIds] = useState(initialIds),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(1),
    [directory, setDirectory] = useState<Directory | null>(null),
    [preview, setPreview] = useState<Preview | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [packageId, setPackage] = useState(""),
    [revision, refresh] = useState(0),
    key = useRef(crypto.randomUUID()),
    held = useRef(false),
    autoStarted = useRef(false);
  useEffect(() => {
    const c = new AbortController();
    setDirectory(null);
    api<Directory>(
      base + "?" + new URLSearchParams({ search, page: String(page) }),
      { signal: c.signal },
    )
      .then((d) => {
        if (!c.signal.aborted) setDirectory(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(message(e));
      });
    return () => c.abort();
  }, [search, page, base]);
  const encoded = JSON.stringify([...ids].sort());
  useEffect(() => {
    const c = new AbortController();
    setPreview(null);
    setError("");
    if (ids.length)
      api<Preview>(base + "/preview", { ...post({ ids }), signal: c.signal })
        .then((d) => {
          if (!c.signal.aborted) setPreview(d);
        })
        .catch((e) => {
          if (!c.signal.aborted) setError(message(e));
        });
    return () => c.abort();
  }, [encoded, revision, base]);
  function select(id: string) {
    setIds((v) =>
      v.includes(id)
        ? v.filter((x) => x !== id)
        : v.length < 100
          ? [...v, id]
          : v,
    );
  }
  useEffect(() => {
    if(autoCreate && preview && !autoStarted.current){
      autoStarted.current=true;
      void submit();
    }
  },[autoCreate,preview]);
  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (held.current || !preview) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ id: string }>(
        base + "/create",
        post({
          ids,
          requestKey: key.current,
          snapshot: preview.snapshot,
        }),
      );
      onChanged?.();
      if (onCreated) onCreated(result.id);
      else setPackage(result.id);
    } catch (e) {
      setError(message(e));
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  if (packageId)
    return (
      <Dialog title="Login/parol kartalari tayyor" onClose={onClose}>
        <StaffLoginCards id={packageId} onBack={onClose} audience={audience} compact />
      </Dialog>
    );
  if(autoCreate)return <Dialog title="Login/parol yaratish" onClose={onClose} busy={busy}>
    {error?<><p className={s.error} role="alert">{error}</p><button disabled={busy} onClick={()=>{autoStarted.current=false;refresh(v=>v+1)}}>Qayta tekshirish</button></>:<p role="status">Tanlangan xodimlar uchun login/parol tayyorlanmoqda…</p>}
  </Dialog>;
  return (
    <Dialog
      title={student?"O‘quvchilar uchun login/parol yaratish":"Xodimlar uchun login/parol yaratish"}
      onClose={onClose}
      busy={busy}
    >
      <form className={s.stack} onSubmit={submit}>
        <p className={s.help}>
          {student?"Login o‘quvchi kodi bo‘ladi. Bir martalik parollarni PDF kartalarida tarqating.":
          "Login va vaqtinchalik parol avtomatik yaratiladi. Rol xodimning lavozimidan olinadi. Kartalarni PDF qilib yuklab, xodimlarga tarqatishingiz mumkin."}
        </p>
        <fieldset disabled={busy} className={s.stack}>
          <label>
            {student?"O‘quvchini qidirish":"Xodimni qidirish"}
            <input
              type="search"
              value={search}
              maxLength={100}
              placeholder="Ism, familiya yoki kod"
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <div className={s.row}>
            <strong>{ids.length} ta tanlandi / 100</strong>
            <button
              type="button"
              onClick={() => setIds([])}
              disabled={!ids.length}
            >
              Tanlovni tozalash
            </button>
          </div>
          <div className={cs.choices}>
            {!directory ? (
              <p className={s.help}>{student?"O‘quvchilar yuklanmoqda…":"Xodimlar yuklanmoqda…"}</p>
            ) : (
              directory.items.map((p) => (
                <label
                  key={p.id}
                  className={s.between}
                  style={{
                    borderBottom: "1px solid #e6ebf3",
                    padding: "7px 0",
                    display: "flex",
                    gap: 8,
                    alignItems: "center",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={ids.includes(p.id)}
                    disabled={
                      p.action === "SKIP" ||
                      (!ids.includes(p.id) && ids.length >= 100)
                    }
                    onChange={() => select(p.id)}
                    style={{
                      width: 15,
                      height: 15,
                      minHeight: 15,
                      margin: 0,
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ flex: 1 }}>
                    <strong>{p.name}</strong>
                    <small className={s.help} style={{ display: "block" }}>
                      {p.employeeNo} · {p.position}
                    </small>
                  </span>
                  <span className={s.tag}>
                    {p.action === "CREATE"
                      ? "Hisobi yo‘q"
                      : p.action === "CONVERT"
                        ? student?"Yangi vaqtinchalik parol":"Taklif o‘rniga parol"
                        : p.state === "FUTURE"
                          ? "Ish boshlanmagan"
                          : p.state === "LEFT"
                            ? "Faol emas"
                            : p.state === "BLOCKED"
                              ? "Bloklangan"
                              : "Hisobi bor"}
                  </span>
                </label>
              ))
            )}
          </div>
          {directory && (
            <div className={s.between}>
              <small className={s.help}>
                {directory.total} {student?"ta o‘quvchi":"ta xodim"} · {page}-sahifa
              </small>
              <div className={s.row}>
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((v) => v - 1)}
                >
                  Oldingi
                </button>
                <button
                  type="button"
                  disabled={!directory.hasNext}
                  onClick={() => setPage((v) => v + 1)}
                >
                  Keyingi
                </button>
              </div>
            </div>
          )}
          {preview && (
            <div className={cs.preview}>
              <strong>
                {preview.create} ta yangi hisob · {preview.convert} ta {student?"vaqtinchalik parol yangilanadi":"eski taklif login/parolga o‘tadi"} · {preview.skipped} ta o‘tkaziladi
              </strong>
              {preview.convert > 0 && (
                <p>
                  {student?"Avvalgi vaqtinchalik parol va sessiyalar bekor qilinadi. Yangi parol shu hisobga beriladi.":
                    "Taklif havolalari bekor qilinadi. Yangi vaqtinchalik parol shu hisobga beriladi."}
                </p>
              )}
              <div className={cs.previewList}>
                {preview.items
                  .filter((p) => p.action !== "SKIP")
                  .map((p) => (
                    <p key={p.id}>
                      {p.name} · {p.login} · {p.position}
                    </p>
                  ))}
              </div>
            </div>
          )}
          <p className={s.help}>
            Mavjud faol hisoblarning paroli o‘zgarmaydi. Yangi vaqtinchalik
            parol bilan birinchi kirishda shaxsiy parol o‘rnatiladi. Tegishli
            rollarda autentifikator saqlanadi.
          </p>
        </fieldset>
        {error && (
          <p className={s.error} role="alert">
            {error}{" "}
            <button
              type="button"
              disabled={busy}
              onClick={() => refresh((v) => v + 1)}
            >
              Qayta tekshirish
            </button>
          </p>
        )}
        <footer>
          <button type="button" disabled={busy} onClick={onClose}>
            Bekor qilish
          </button>
          <button
            className={s.primary}
            type="submit"
            disabled={
              busy ||
              !preview ||
              !(preview.create + preview.convert)
            }
          >
            {busy ? "Yaratilmoqda…" : "Login/parol yaratish"}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
export function StaffLoginCards({
  id,
  onBack,
  compact = false,
  audience = "staff",
}: {
  id: string;
  onBack: () => void;
  compact?: boolean;
  audience?: Audience;
}) {
  const base=endpoints[audience],student=audience==="student";
  const [data, setData] = useState<Cards | null>(null),
    [error, setError] = useState(""),
    [visible, setVisible] = useState(false),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [now, setNow] = useState(Date.now());
  useEffect(() => {
    const c = new AbortController();
    setData(null);
    setError("");
    api<Cards>(base + "/packages/" + id, { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) setData(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(message(e));
      });
    return () => c.abort();
  }, [id, base]);
  const expired = !!data && Date.parse(data.expiresAt) <= now;
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (expired) {
      setData((v) => (v ? { ...v, cards: [] } : v));
      setVisible(false);
    }
  }, [expired]);
  async function download() {
    setBusy(true);
    setError("");
    try {
      await staffDownload(
        base + "/packages/" + id + "/pdf",
        student?"oquvchi-login-kartalari.pdf":"xodim-login-kartalari.pdf",
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={`${s.root} ${s.stack}${student && compact ? " " + cs.studentOutput : ""}`}>
      {!compact && (
        <header className={s.heading}>
          <div>
            <p className={s.help}>Xodimlar › Login kartalari</p>
            <h1>Login/parol kartalari tayyor</h1>
          </div>
          <button type="button" onClick={onBack}>
            ← Xodimlar
          </button>
        </header>
      )}
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {!data && !error && <p className={s.help}>Kartalar yuklanmoqda…</p>}
      {data && (
        <>
          <p className={cs.preview}>
            {data.count} ta karta yaratildi. {data.skipped} ta yozuv o‘tkazildi.
            PDFni hozir yuklab oling: bu nusxa{" "}
            {expired
              ? "muddati tugagan"
              : Math.ceil(
                  Math.max(0, Date.parse(data.expiresAt) - now) / 60000,
                ) + " daqiqa ichida o‘chiriladi"}
            . {student?"O‘quvchi birinchi marta kirgach, karta qayta berilmaydi.":
              "Xodim parolini almashtirsa yoki hisob bloklansa, eski karta qayta berilmaydi."}
          </p>
          <div className={s.row}>
            <button
              type="button"
              className={s.primary}
              disabled={busy || expired || !data.cards.length}
              onClick={() => void download()}
            >
              <Download size={14} /> Kartalarni PDF yuklash
            </button>
            <button
              type="button"
              disabled={expired || !data.cards.length}
              onClick={() => setVisible((v) => !v)}
            >
              {visible ? <EyeOff size={14} /> : <Eye size={14} />}{" "}
              {visible ? "Parollarni yashirish" : "Parollarni ko‘rsatish"}
            </button>
          </div>
          <div className={cs.cards + (compact ? " " + cs.compactCards : "")}>
            {data.cards.map((c) => (
              <section key={c.id} className={s.card}>
                <h3>{c.name}</h3>
                <p className={s.help}>
                  {c.position} · {c.employeeNo}
                </p>
                <dl className={cs.facts}>
                  <dt>Kirish manzili</dt>
                  <dd style={{ overflowWrap: "anywhere" }}>{data.loginUrl}</dd>
                  <dt>Login</dt>
                  <dd>
                    <strong>{c.login}</strong>
                  </dd>
                  <dt>Vaqtinchalik parol</dt>
                  <dd>
                    <code>{visible ? c.password : "••••-••••"}</code>
                  </dd>
                </dl>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard
                      .writeText(
                        "Login: " +
                          c.login +
                          "\nVaqtinchalik parol: " +
                          c.password +
                          "\n" +
                          data.loginUrl,
                      )
                      .then(() => setNotice("Kirish ma’lumotlari nusxalandi."))
                      .catch(() =>
                        setError("Nusxalash qo‘llanmadi. PDFni yuklab oling."),
                      );
                  }}
                >
                  <Copy size={13} /> Nusxalash
                </button>
              </section>
            ))}
          </div>
          {!data.cards.length && (
            <p className={s.help}>
              {student?"Amaldagi kartalar qolmagan. Kerak bo‘lsa yangi paket yarating.":
                "Amaldagi kartalar qolmagan. Zarur bo‘lsa xodim profilidan vaqtinchalik parolni tiklang."}
            </p>
          )}
          {notice && (
            <p className={cs.preview} role="status">
              {notice}
            </p>
          )}
        </>
      )}
    </div>
  );
}
