"use client";
import { CSSProperties, FormEvent, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Download,
  Printer,
  Mail,
  FileSpreadsheet,
} from "lucide-react";
import { api } from "@/lib/api";
import { staffDownload } from "@/lib/staff-directory";
import {
  hub,
  Package,
  PrintCard,
  Organisation,
  roleNames,
  errorMessage,
  post,
} from "@/lib/staff-hub";
import s from "./staff-hub.module.css";
function Brand({ school }: { school: Organisation }) {
  return (
    <div className={s.brand}>
      {school.logo ? (
        <img src={school.logo} alt="Maktab logosi" />
      ) : (
        <b>
          {(school.shortName || school.name)
            .split(" ")
            .slice(0, 2)
            .map((v) => v[0])
            .join("")}
        </b>
      )}
      <span>{school.name}</span>
    </div>
  );
}
function brandInk(color: string) {
  const rgb = /^#[a-f0-9]{6}$/i.test(color)
    ? [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
    : [20, 33, 61];
  return rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 158
    ? "#14213d"
    : "#ffffff";
}
function brandStyle(school: Organisation) {
  return {
    "--card-brand": school.color,
    "--card-accent": school.accent,
    "--card-brand-ink": brandInk(school.color),
    "--card-accent-ink": brandInk(school.accent),
  } as CSSProperties;
}
export function StaffPackageView({
  id,
  onBack,
}: {
  id: string;
  onBack: () => void;
}) {
  const [data, setData] = useState<Package | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [now, setNow] = useState(Date.now()),
    [page, setPage] = useState(0),
    [other, setOther] = useState<
      { id: string; count: number; createdAt: string }[]
    >([]);
  const held = useRef(false);
  useEffect(() => {
    const c = new AbortController();
    setData(null);
    api<Package>(hub + "/packages/" + id, { signal: c.signal })
      .then(setData)
      .catch((e) => {
        if (!c.signal.aborted) setError(errorMessage(e));
      });
    api<typeof other>(hub + "/packages", { signal: c.signal })
      .then(setOther)
      .catch(() => {});
    return () => c.abort();
  }, [id]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = data ? Math.max(0, new Date(data.expiresAt).getTime() - now) : 0,
    expired = !!data && left === 0;
  useEffect(() => {
    if (expired) setData((v) => (v ? { ...v, cards: [] } : v));
  }, [expired]);
  async function download(kind: string) {
    if (held.current) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      await staffDownload(
        hub + "/packages/" + (data?.id || id) + "/" + kind,
        "login-varaqlari." + (kind === "pdf" ? "pdf" : "xlsx"),
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      held.current = false;
    }
  }
  async function sms() {
    if (
      held.current ||
      !window.confirm(
        "Login va vaqtinchalik parollarni xodimlarning telefoniga SMS orqali yuborasizmi? Oylik SMS limiti sarflanadi.",
      )
    )
      return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      const r = await api<{ states: Record<string, string> }>(
        hub + "/packages/" + (data?.id || id) + "/sms",
        post({}),
      );
      setNotice(
        "Qabul qilindi: " +
          Object.values(r.states).filter((v) => v === "ACCEPTED").length +
          "; xato: " +
          Object.values(r.states).filter((v) => v === "FAILED").length +
          "; holati noma’lum: " +
          Object.values(r.states).filter((v) =>
            ["SENDING", "UNKNOWN"].includes(v),
          ).length +
          "; o‘tkazildi: " +
          Object.values(r.states).filter((v) =>
            ["SKIPPED", "NO_PHONE"].includes(v),
          ).length,
      );
      setData((v) => (v ? { ...v, smsState: r.states } : v));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  return (
    <div className={s.stack}>
      <button className={s.back} onClick={onBack}>
        <ArrowLeft size={14} />
        Xodimlar
      </button>
      <header className={s.heading}>
        <div>
          <p className={s.muted}>Xodimlar › Login varaqlari</p>
          <h1>Login varaqlari tayyor</h1>
          <p className={s.help}>
            {data?.count ?? "—"} ta hisob yaratildi · paket 24 soatdan keyin
            o‘chiriladi
          </p>
        </div>
        {data && (
          <span className={s.tag + " " + s.green}>
            ✓ Yaratildi {data.count}
          </span>
        )}
      </header>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {data && Object.keys(data.smsState).length > 0 && (
        <p className={s.notice}>
          SMS: qabul qilindi{" "}
          {Object.values(data.smsState).filter((v) => v === "ACCEPTED").length};
          xato{" "}
          {Object.values(data.smsState).filter((v) => v === "FAILED").length};
          holati noma’lum{" "}
          {
            Object.values(data.smsState).filter((v) =>
              ["UNKNOWN", "SENDING"].includes(v),
            ).length
          }
          ; o‘tkazildi{" "}
          {
            Object.values(data.smsState).filter((v) =>
              ["SKIPPED", "NO_PHONE"].includes(v),
            ).length
          }
          .
        </p>
      )}
      {notice && (
        <p className={s.notice} role="status">
          {notice}
        </p>
      )}
      {!data ? (
        <p className={s.empty}>Paket yuklanmoqda…</p>
      ) : expired ? (
        <p className={s.warning}>
          Paket muddati tugagan. Parol yo‘qolgan bo‘lsa, xodim profilidan
          yangisini tiklang.
        </p>
      ) : (
        <div className={s.twoColumns}>
          <aside className={s.stack}>
            {[
              [
                "pdf",
                "PDF",
                "Login kartalari",
                "A4 ga 6 tadan · " +
                  Math.max(1, Math.ceil(data.cards.length / 6)) +
                  " sahifa · kesib tarqatish uchun",
              ],
              [
                "excel",
                "XLS",
                "Excel ro‘yxati",
                "Xodim, tur, login, vaqtinchalik parol",
              ],
              [
                "sms",
                "SMS",
                "SMS yuborish",
                "Telefon mavjud xodimlarga · oylik limit asosida",
              ],
            ]
              .filter(([kind]) =>
                kind === "pdf"
                  ? (data.formats?.pdf ?? true)
                  : kind === "excel"
                    ? (data.formats?.excel ?? true)
                    : true,
              )
              .map(([kind, icon, title, help]) => (
                <section className={s.card + " " + s.downloadCard} key={kind}>
                  <span
                    className={
                      s.fileIcon +
                      (kind === "excel"
                        ? " " + s.green
                        : kind === "pdf"
                          ? " " + s.red
                          : "")
                    }
                  >
                    {icon}
                  </span>
                  <div>
                    <h2>{title}</h2>
                    <p className={s.help}>{help}</p>
                  </div>
                  <button
                    className={kind === "pdf" ? s.primary : ""}
                    disabled={
                      busy ||
                      !data.cards.length ||
                      (kind === "sms" &&
                        (!data.smsReady ||
                          Object.keys(data.smsState).length > 0))
                    }
                    onClick={() =>
                      kind === "sms" ? void sms() : void download(kind)
                    }
                  >
                    {kind === "sms" ? "Yuborish" : "Yuklab olish"}
                  </button>
                </section>
              ))}
            <section className={s.warning}>
              <h2>Muhim</h2>
              <p>
                Parollar faqat shu paketda va yuklangan fayllarda bor, bazada
                ochiq saqlanmaydi.
              </p>
              <p>
                Paket {String(Math.floor(left / 3600000)).padStart(2, "0")}:
                {String(Math.floor(left / 60000) % 60).padStart(2, "0")} soatdan
                keyin o‘chiriladi. Yuklab olishlar o‘zgarishlar jurnaliga
                yoziladi.
              </p>
              <p>
                Xodim birinchi kirishda parolni o‘zi almashtiradi. Paroli
                almashtirilgan yoki bloklangan hisoblar paketdan chiqariladi.
              </p>
            </section>
            <section className={s.card + " " + s.stack}>
              <h2>Yaratilgan hisoblar</h2>
              {Object.entries(roleNames).map(([v, title]) => (
                <div className={s.between} key={v}>
                  <span>{title}</span>
                  <strong>
                    {data.cards.filter((c) => c.cabinetRole === v).length}
                  </strong>
                </div>
              ))}
              <small>
                O‘tkazib yuborildi: {data.skipped} ta. Amaldagi varaqlar:{" "}
                {data.cards.length} ta.
              </small>
            </section>
            {other.length > 1 && (
              <section className={s.card + " " + s.stack}>
                <h2>Oldingi paketlar</h2>
                <p className={s.help}>
                  Avvalgi 24 soat ichidagi paketlar tarixda saqlanadi. Har bir
                  paket faqat yaratgan direktorga ochiladi.
                </p>
                {other.map((p) => (
                  <a
                    key={p.id}
                    href={"?package=" + p.id}
                    onClick={(e) => {
                      e.preventDefault();
                      setData(null);
                      setError("");
                      void api<Package>(hub + "/packages/" + p.id)
                        .then((d) => {
                          window.history.replaceState(
                            null,
                            "",
                            "?package=" + p.id,
                          );
                          setData(d);
                          setPage(0);
                        })
                        .catch((e) => setError(errorMessage(e)));
                    }}
                  >
                    {new Date(p.createdAt).toLocaleString("uz-UZ")} · {p.count}{" "}
                    ta hisob
                  </a>
                ))}
              </section>
            )}
          </aside>
          <section className={s.stack}>
            <div className={s.between}>
              <h3>PDF ko‘rinishi · {page + 1}-sahifa</h3>
              <div className={s.row}>
                <button
                  className={s.icon}
                  aria-label="Oldingi varaqlar"
                  disabled={page === 0}
                  onClick={() => setPage((p) => p - 1)}
                >
                  ‹
                </button>
                <button
                  className={s.icon}
                  aria-label="Keyingi varaqlar"
                  disabled={(page + 1) * 6 >= data.cards.length}
                  onClick={() => setPage((p) => p + 1)}
                >
                  ›
                </button>
              </div>
            </div>
            <div className={s.paper} style={brandStyle(data.school)}>
              {data.cards.slice(page * 6, page * 6 + 6).map((c) => (
                <article key={c.profileId} className={s.loginCard}>
                  <Brand school={data.school} />
                  <div className={s.credentialBody}>
                    <div>
                      <h3>{c.name}</h3>
                      <small>{roleNames[c.cabinetRole || ""] || c.role}</small>
                    </div>
                    <div className={s.credentialLine}>
                      <span>Login</span>
                      <code>{c.login}</code>
                    </div>
                    <div className={s.credentialLine}>
                      <span>Vaqtinchalik parol</span>
                      <code>{c.password}</code>
                    </div>
                    <div className={s.cardFoot}>
                      <small>
                        {data.school.website.replace(/^https?:\/\//, "")}
                        <br />
                        Birinchi kirishda parolni almashtiring
                      </small>
                      {c.qrImage && (
                        <img
                          className={s.qr}
                          src={c.qrImage}
                          alt="Kirish sahifasi QR kodi"
                        />
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
            <p className={s.help}>
              Punktir chiziq bo‘ylab kesiladi. Maktab nomi, logosi va ranglari
              sozlamalardan olinadi.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
export function StaffIdCards({
  ids,
  total,
  onBack,
}: {
  ids: string[];
  total: number;
  onBack: () => void;
}) {
  const [all, setAll] = useState(false),
    [format, setFormat] = useState("CR80"),
    [back, setBack] = useState(true),
    [data, setData] = useState<{
      cards: PrintCard[];
      school: Organisation;
      total: number;
    } | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [address, setAddress] = useState(""),
    [phone, setPhone] = useState(""),
    [editing, setEditing] = useState(false);
  const held = useRef(false);
  useEffect(() => {
    const c = new AbortController();
    setError("");
    setData(null);
    api<typeof data>(hub + "/id-cards/preview", {
      ...post({
        ids,
        all,
        format,
        back,
        reason: "Xodim ID kartasini oldindan ko‘rish",
      }),
      signal: c.signal,
    })
      .then((d) => {
        setData(d);
        if (d) {
          setAddress(d.school.address);
          setPhone(d.school.phone);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorMessage(e));
      });
    return () => c.abort();
  }, [ids, all, format, back]);
  async function download() {
    if (held.current) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      await staffDownload(hub + "/id-cards/pdf", "xodim-id-kartalari.pdf", {
        ids,
        all,
        format,
        back,
        reason: "Xodim ID kartalarini chop etish",
      });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!data || held.current) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      const row = await api<{ version: number }>(
        hub + "/organisation",
        post({ version: data.school.version, address, phone }),
      );
      setData((v) =>
        v
          ? {
              ...v,
              school: { ...v.school, address, phone, version: row.version },
            }
          : v,
      );
      setEditing(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  return (
    <div className={s.stack}>
      <button className={s.back} onClick={onBack}>
        <ArrowLeft size={14} />
        Xodimlar
      </button>
      <header className={s.heading}>
        <div>
          <p className={s.muted}>Xodimlar › ID karta</p>
          <h1>Xodim ID kartasi</h1>
          <p className={s.help}>
            Chop etish uchun xodim kartasi (old va orqa tomon)
          </p>
        </div>
      </header>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      <div className={s.split}>
        <section className={s.stack}>
          {!data ? (
            <p className={s.empty}>Karta tayyorlanmoqda…</p>
          ) : (
            <>
              {data.cards.map((c, index) => (
                <div
                  className={s.idPreviews}
                  key={c.profileId}
                  style={brandStyle(data.school)}
                >
                  <div className={s.stack}>
                    <h3>{index === 0 ? "Old tomon" : c.name}</h3>
                    <article className={s.idCard}>
                      <Brand school={data.school} />
                      <div className={s.idBody}>
                        <div className={s.avatar}>
                          {c.photo ? (
                            <img src={c.photo} alt={c.name} />
                          ) : (
                            c.initials
                          )}
                        </div>
                        <h2>{c.name}</h2>
                        <p className={s.help}>{c.role}</p>
                        {c.typeLabel && (
                          <span className={s.tag + " " + s.blue}>
                            {c.typeLabel}
                          </span>
                        )}
                      </div>
                      <div className={s.idFoot}>
                        <div>
                          <small>Kod</small>
                          <p>
                            <strong>{c.employeeNo}</strong>
                          </p>
                        </div>
                        <div>
                          <small>Amal qiladi</small>
                          <p>
                            <strong>{c.year}</strong>
                          </p>
                        </div>
                      </div>
                    </article>
                  </div>
                  {back && (
                    <div className={s.stack}>
                      <h3>Orqa tomon</h3>
                      <article className={s.idCard + " " + s.idBack}>
                        <div className={s.idBody}>
                          {c.qrImage && (
                            <img
                              src={c.qrImage}
                              className={s.qr}
                              alt="Himoyalangan xodim profili QR kodi"
                            />
                          )}
                          <h3>Kartani skanerlang</h3>
                          <small>
                            Xodim profili · tizimga kirish talab qilinadi
                          </small>
                          <p>{data.school.name}</p>
                          <small>
                            {data.school.address ||
                              "Maktab manzili kiritilmagan"}
                            <br />
                            {data.school.phone}
                            <br />
                            {data.school.website.replace(/^https?:\/\//, "")}
                          </small>
                          <small>
                            Topib olgan bo‘lsangiz, maktabga qaytaring
                          </small>
                        </div>
                      </article>
                    </div>
                  )}
                </div>
              ))}
              {data.total > 6 && (
                <p className={s.help}>
                  Oldindan ko‘rishda dastlabki 6 ta karta. PDFda barcha{" "}
                  {data.total} ta karta chiqadi.
                </p>
              )}
            </>
          )}
        </section>
        <aside className={s.card + " " + s.stack}>
          <h2>Chop etish</h2>
          <div className={s.stack}>
            <h3>Qaysi xodimlar</h3>
            <div className={s.row}>
              <button
                className={!all ? s.dark : ""}
                onClick={() => setAll(false)}
              >
                Tanlangan ({ids.length})
              </button>
              <button
                className={all ? s.dark : ""}
                onClick={() => setAll(true)}
              >
                Hamma faol ({total})
              </button>
            </div>
            <h3>Format</h3>
            <div className={s.row}>
              <button
                className={format === "CR80" ? s.dark : ""}
                onClick={() => setFormat("CR80")}
              >
                Plastik karta
              </button>
              <button
                className={format === "A4" ? s.dark : ""}
                onClick={() => setFormat("A4")}
              >
                A4 (6 ta)
              </button>
            </div>
            <label className={s.check}>
              <input
                type="checkbox"
                checked={back}
                onChange={(e) => setBack(e.target.checked)}
              />
              Orqa tomon bilan
            </label>
            <p className={s.help}>
              CR80 · 54 × 86 mm. Chop etishda haqiqiy o‘lcham (100%) ni tanlang.
              A4 da old va orqa betlar ketma-ket beriladi.
            </p>
            <button
              className={s.primary}
              disabled={!data || busy}
              onClick={() => void download()}
            >
              <Download size={14} />
              {busy ? "Tayyorlanmoqda…" : "PDF yuklab olish"}
            </button>
            <p className={s.help}>
              Rang, logo va maktab nomi sozlamalardan olinadi. Rasm xodim
              profilida yuklanadi. Amal qilish yili faol o‘quv yilidan olinadi.
            </p>
            <button onClick={() => setEditing((v) => !v)}>
              Manzil va telefonni sozlash
            </button>
            {editing && (
              <form className={s.stack} onSubmit={save}>
                <label>
                  Maktab manzili
                  <input
                    value={address}
                    maxLength={400}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </label>
                <label>
                  Maktab telefoni
                  <input
                    type="tel"
                    placeholder="+998…"
                    value={phone}
                    maxLength={16}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </label>
                <button disabled={busy || !data}>Saqlash</button>
              </form>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
