"use client";
import { FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Pencil,
  Printer,
  MessageSquare,
  Upload,
  Download,
  Trash2,
  KeyRound,
} from "lucide-react";
import { api } from "@/lib/api";
import {
  staffTypes,
  staffStates,
  staffPhoneLabel,
  StaffDirectoryRow,
  staffDownload,
  staffToday,
} from "@/lib/staff-directory";
import {
  hub,
  Profile,
  Extra,
  Access,
  Package,
  fullName,
  roleNames,
  shortDate,
  dateTime,
  errorMessage,
  post,
} from "@/lib/staff-hub";
import { HubDialog, ProofAction, SecurityAction } from "./staff-hub-dialogs";
import s from "./staff-hub.module.css";
const tabs = [
  "Umumiy",
  "Yuklama va jadval",
  "Yo‘qliklar va zamena",
  "KPI va ballar",
  "Hujjatlar",
  "Kirish",
];
const weekdays = [
  "",
  "Dushanba",
  "Seshanba",
  "Chorshanba",
  "Payshanba",
  "Juma",
  "Shanba",
  "Yakshanba",
];
const minute = (n: number) =>
  String(Math.floor(n / 60)).padStart(2, "0") +
  ":" +
  String(n % 60).padStart(2, "0");
export function Details({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className={s.details}>
      {rows.map(([label, value]) => (
        <div key={label} className={s.detail}>
          <dt>{label}</dt>
          <dd>{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
function Section({
  title,
  children,
  edit,
}: {
  title: string;
  children: ReactNode;
  edit?: () => void;
}) {
  return (
    <section className={s.card}>
      <div className={s.between}>
        <h2>{title}</h2>
        {edit && (
          <button
            className={s.icon}
            aria-label={title + "ni tahrirlash"}
            onClick={edit}
          >
            <Pencil size={14} />
          </button>
        )}
      </div>
      {children}
    </section>
  );
}
export function StaffProfileView({
  id,
  onBack,
  onEdit,
  onIds,
  onCreate,
  onSms,
  onDelete,
  onPackage,
  director = true,
}: {
  id: string;
  director?: boolean;
  onBack: () => void;
  onEdit: (r: StaffDirectoryRow) => void;
  onIds: () => void;
  onCreate: () => void;
  onSms: () => void;
  onDelete: (r: StaffDirectoryRow) => void;
  onPackage: (id: string) => void;
}) {
  const [data, setData] = useState<Profile | null>(null),
    [tab, setTab] = useState(0),
    [revision, setRevision] = useState(0),
    [error, setError] = useState(""),
    [editing, setEditing] = useState(false),
    [action, setAction] = useState<ProofAction | null>(null),
    [access, setAccess] = useState<Access | null>(null),
    [reset, setReset] = useState<Package | null>(null),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [pointOpen, setPointOpen] = useState(false),
    [docTitle, setDocTitle] = useState(""),
    [doc, setDoc] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null),
    held = useRef(false);
  const refresh = () => setRevision((v) => v + 1);
  useEffect(() => {
    const c = new AbortController();
    setError("");
    api<Profile>(hub + "/" + id, { signal: c.signal })
      .then(setData)
      .catch((e) => {
        if (!c.signal.aborted) setError(errorMessage(e));
      });
    return () => c.abort();
  }, [id, revision]);
  useEffect(() => {
    if (tab !== 5) return;
    const c = new AbortController();
    setAccess(null);
    api<Access>(hub + "/" + id + "/access", { signal: c.signal })
      .then(setAccess)
      .catch((e) => {
        if (!c.signal.aborted) setError(errorMessage(e));
      });
    return () => c.abort();
  }, [tab, id, revision]);
  useEffect(() => () => setReset(null), [id]);
  async function afterAction(packageId?: string) {
    setAction(null);
    refresh();
    if (packageId) {
      try {
        setReset(await api<Package>(hub + "/packages/" + packageId));
      } catch (e) {
        setError(errorMessage(e));
      }
    }
  }
  async function uploadDoc(e: FormEvent) {
    e.preventDefault();
    if (!doc || held.current) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      if (doc.size > 2097152) throw Error("Hujjat hajmi 2 MiBdan oshmasin.");
      const form = new FormData();
      form.set("file", doc);
      await api(
        hub + "/" + id + "/documents?title=" + encodeURIComponent(docTitle),
        { method: "POST", body: form },
      );
      setDoc(null);
      setDocTitle("");
      if (input.current) input.current.value = "";
      refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  async function removeDoc(docId: string) {
    if (!window.confirm("Hujjatni o‘chirasizmi?") || held.current) return;
    held.current = true;
    setBusy(true);
    try {
      await api(hub + "/" + id + "/documents/" + docId, { method: "DELETE" });
      refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      held.current = false;
    }
  }
  if (!data)
    return (
      <div className={s.stack}>
        <button className={s.back} onClick={onBack}>
          <ArrowLeft size={14} />
          Xodimlar
        </button>
        {error ? (
          <p role="alert" className={s.error}>
            {error}
          </p>
        ) : (
          <p className={s.empty}>Profil yuklanmoqda…</p>
        )}
      </div>
    );
  const p = data.person,
    x = data.extra,
    a = access?.account || data.account,
    age = x.birthDate
      ? new Date(staffToday()).getUTCFullYear() -
        new Date(x.birthDate).getUTCFullYear() -
        (staffToday().slice(5) < x.birthDate.slice(5, 10) ? 1 : 0)
      : null,
    years = Math.max(
      0,
      new Date(staffToday()).getUTCFullYear() -
        new Date(p.startDate).getUTCFullYear() -
        (staffToday().slice(5) < p.startDate.slice(5, 10) ? 1 : 0),
    ),
    limit = x.weeklyLimit || data.teaching?.limit || 18,
    load = data.teaching?.load ?? null,
    kpi = data.kpis.find(
      (k) => k.month === staffToday().slice(0, 7) && k.status === "APPROVED",
    ),
    score = data.quarterlyKpis?.length
      ? data.quarterlyKpis[0].score
      : typeof kpi?.snapshot.score === "number"
        ? kpi.snapshot.score
        : null,
    attDays = x.attestationDate
      ? Math.ceil(
          (new Date(x.attestationDate).getTime() -
            new Date(staffToday()).getTime()) /
            86400000,
        )
      : null;
  const proof = (kind: ProofAction["kind"], extra: Partial<ProofAction> = {}) =>
    a &&
    setAction({ kind, id, version: a.version, role: x.cabinetRole, ...extra });
  return (
    <div className={s.stack}>
      <button className={s.back} onClick={onBack}>
        <ArrowLeft size={14} />
        Xodimlar › {p.lastName} {p.firstName}
      </button>
      <header className={s.card + " " + s.profileHead}>
        <div className={s.identity}>
          <div className={s.avatar}>
            {x.hasPhoto ? (
              <img
                src={"/api" + hub + "/" + id + "/photo?v=" + x.version}
                alt="Xodim rasmi"
              />
            ) : (
              p.lastName[0] + p.firstName[0]
            )}
          </div>
          <div>
            <h1>{fullName(p)}</h1>
            <div className={s.row}>
              <code>{p.employeeNo}</code>
              <span className={s.tag + " " + s.blue}>
                {staffTypes[p.staffType]}
              </span>
              <span className={s.tag + " " + (p.active ? s.green : s.yellow)}>
                {staffStates[p.employmentStatus]}
              </span>
              <span
                className={
                  s.tag +
                  " " +
                  (!a
                    ? ""
                    : !a.active
                      ? s.red
                      : a.mustChangePassword
                        ? s.yellow
                        : s.green)
                }
              >
                {!a
                  ? "Kabinet yo‘q"
                  : !a.active
                    ? "Bloklangan"
                    : a.mustChangePassword
                      ? "Kutilmoqda"
                      : "Kabinet faol"}
              </span>
              <small>
                {data.homeroom.length
                  ? "Sinf rahbari " +
                    data.homeroom.map((c) => c.code).join(", ") +
                    " · "
                  : ""}
                {shortDate(p.startDate)} dan ({years} yil)
              </small>
            </div>
          </div>
        </div>
        <div className={s.actions}>
          {director && (
            <button onClick={() => onEdit({ ...p, birthDate: x.birthDate })}>
              <Pencil size={14} />
              Tahrirlash
            </button>
          )}
          <button onClick={onIds}>
            <Printer size={14} />
            ID karta chop etish
          </button>
          {director && (
            <button className={s.danger} onClick={() => onDelete(p)}>
              O‘chirish
            </button>
          )}
          {director && (
            <button onClick={onSms}>
              <MessageSquare size={14} />
              Xabar yuborish
            </button>
          )}
        </div>
      </header>
      <div className={s.tabs} role="tablist" aria-label="Xodim profili">
        {tabs.map((t, i) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === i}
            onClick={() => setTab(i)}
          >
            {t}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className={s.notice}>
          {notice}
        </p>
      )}
      {tab === 0 && (
        <>
          <div className={s.stats + " " + s.statsFour}>
            {[
              [
                "Haftalik yuklama",
                load === null ? "—" : load + " / " + limit,
                load !== null && load > limit
                  ? "+" + (load - limit) + " soat oshgan"
                  : "Biriktirilgan haftalik soat",
              ],
              [
                data.quarterlyKpis?.length
                  ? "KPI (so‘nggi chorak)"
                  : "KPI (shu oy)",
                score ?? "—",
                score === null
                  ? "Tasdiqlangan natija yo‘q"
                  : "Tasdiqlangan natija",
              ],
              [
                "Shu oy zamena",
                data.stats.received,
                "Oldi " + data.stats.received + " · berdi " + data.stats.given,
              ],
              [
                "O‘z vaqtida davomat",
                data.stats.timely === null ? "—" : data.stats.timely + "%",
                "Jurnal va davomat",
              ],
            ].map(([label, value, h], i) => (
              <div
                key={String(label)}
                className={
                  s.card +
                  " " +
                  s.stat +
                  (i === 0 && load !== null && load > limit ? " " + s.red : "")
                }
              >
                <p>{label}</p>
                <strong>{value}</strong>
                <small>{h}</small>
              </div>
            ))}
          </div>
          <div className={s.twoColumns}>
            <div className={s.stack}>
              <Section
                title="Shaxsiy ma’lumotlar"
                edit={() => setEditing(true)}
              >
                <Details
                  rows={[
                    ["Ism, familiya", p.firstName + " " + p.lastName],
                    ["Otasining ismi", p.middleName || "Mavjud emas"],
                    [
                      "Tug‘ilgan sana",
                      shortDate(x.birthDate) +
                        (age === null ? "" : " · " + age + " yosh"),
                    ],
                    [
                      "Jinsi",
                      x.gender === "FEMALE"
                        ? "Ayol"
                        : x.gender === "MALE"
                          ? "Erkak"
                          : "Kiritilmagan",
                    ],
                    ["Manzil", x.address || "Mavjud emas"],
                  ]}
                />
              </Section>
              <Section title="Aloqa" edit={() => setEditing(true)}>
                <Details
                  rows={[
                    ["Telefon", staffPhoneLabel(p.phone)],
                    [
                      "Qo‘shimcha telefon",
                      staffPhoneLabel(x.secondaryPhone || ""),
                    ],
                    ["Telegram", x.telegram],
                    ["Email", x.email],
                    [
                      "Favqulodda aloqa",
                      [x.emergencyName, staffPhoneLabel(x.emergencyPhone || "")]
                        .filter(Boolean)
                        .join(" · "),
                    ],
                  ]}
                />
              </Section>
            </div>
            <div className={s.stack}>
              <Section title="Ish ma’lumotlari" edit={() => setEditing(true)}>
                <Details
                  rows={[
                    ["Xodim turi", staffTypes[p.staffType]],
                    [
                      "Ishni boshlagan",
                      shortDate(p.startDate) + " · staj " + years + " yil",
                    ],
                    ["Ma’lumoti", x.education],
                    [
                      "Malaka toifasi",
                      x.qualification ? (
                        <span className={s.tag + " " + s.green}>
                          {x.qualification}
                        </span>
                      ) : null,
                    ],
                    [
                      "Attestatsiya muddati",
                      x.attestationDate ? (
                        <span
                          className={
                            s.tag +
                            " " +
                            (attDays !== null && attDays <= 60
                              ? s.yellow
                              : s.green)
                          }
                        >
                          {shortDate(x.attestationDate)} ·{" "}
                          {attDays !== null && attDays < 0
                            ? "Muddat o‘tgan"
                            : attDays + " kun qoldi"}
                        </span>
                      ) : null,
                    ],
                    [
                      "Sinf rahbari",
                      data.homeroom.map((c) => c.code).join(", "),
                    ],
                  ]}
                />
              </Section>
              <Section
                title="O‘qitadigan fanlar"
                edit={
                  director
                    ? () => onEdit({ ...p, birthDate: x.birthDate })
                    : undefined
                }
              >
                <div className={s.tags} style={{ marginTop: 12 }}>
                  {p.subjects.length ? (
                    p.subjects.map((t) => (
                      <span className={s.tag + " " + s.blue} key={t.subject.id}>
                        {t.subject.name}
                      </span>
                    ))
                  ) : (
                    <small>Fan biriktirilmagan</small>
                  )}
                </div>
                <p className={s.help} style={{ marginTop: 12 }}>
                  Haftasiga {load ?? "—"} soat.{" "}
                  <button className={s.textButton} onClick={() => setTab(1)}>
                    Yuklamani ochish →
                  </button>
                </p>
              </Section>
              <section className={s.warning}>
                <h2>Eslatmalar</h2>
                <p>
                  {load !== null && load > limit
                    ? "Yuklama me’yordan " + (load - limit) + " soat oshgan. "
                    : ""}
                  {data.birthdays === null
                    ? "Tug‘ilgan sana kiritilmagan. "
                    : data.birthdays === 0
                      ? "Bugun tug‘ilgan kuni! "
                      : `Tug‘ilgan kuniga ${data.birthdays} kun qoldi. `}
                  {attDays !== null && attDays <= 60
                    ? attDays < 0
                      ? "Attestatsiya muddati o‘tgan."
                      : "Attestatsiyaga " + attDays + " kun qoldi."
                    : ""}
                </p>
              </section>
            </div>
          </div>
        </>
      )}
      {tab === 1 && (
        <>
          <Section title="Haftalik yuklama">
            <Details
              rows={[
                ["Haftalik soat", data.teaching?.load?.toString()],
                ["Me’yor", String(limit) + " soat"],
                ["O‘quv yili", data.year?.name],
              ]}
            />
            <div className={s.tableWrap}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>Sinf / guruh</th>
                    <th>Fan</th>
                    <th>Haftalik soat</th>
                  </tr>
                </thead>
                <tbody>
                  {data.teaching?.assignments.map((v) => (
                    <tr key={v.id}>
                      <td>{v.classes.join(", ")}</td>
                      <td>{v.subject}</td>
                      <td>{v.hours}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!data.teaching?.assignments.length && (
                <p className={s.empty}>Faol biriktirish topilmadi.</p>
              )}
            </div>
          </Section>
          <Section title="Shaxsiy dars jadvali">
            <div className={s.tableWrap}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>Kun</th>
                    <th>Dars</th>
                    <th>Vaqt</th>
                    <th>Sinf / guruh</th>
                    <th>Fan</th>
                  </tr>
                </thead>
                <tbody>
                  {[...data.schedule]
                    .sort(
                      (a, b) => a.weekday - b.weekday || a.ordinal - b.ordinal,
                    )
                    .map((v) => (
                      <tr key={v.id}>
                        <td>{weekdays[v.weekday] || v.weekday}</td>
                        <td>{v.ordinal}</td>
                        <td>
                          {minute(v.startMinute)}–{minute(v.endMinute)}
                        </td>
                        <td>{v.scope}</td>
                        <td>{v.subject}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {!data.schedule.length && (
                <p className={s.empty}>Faol jadvalda dars topilmadi.</p>
              )}
            </div>
          </Section>
        </>
      )}
      {tab === 2 && (
        <>
          <Section title="Yo‘qliklar">
            <div className={s.tableWrap}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>Boshlanish</th>
                    <th>Tugash</th>
                    <th>Sabab</th>
                    <th>Holat</th>
                    <th>Izoh</th>
                  </tr>
                </thead>
                <tbody>
                  {data.absences.map((v) => (
                    <tr key={v.id}>
                      <td>{shortDate(v.startDate)}</td>
                      <td>{shortDate(v.endDate)}</td>
                      <td>{v.reason}</td>
                      <td>{v.status}</td>
                      <td>{v.note || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!data.absences.length && (
                <p className={s.empty}>Yo‘qlik qayd etilmagan.</p>
              )}
            </div>
          </Section>
          <Section title="Zamena tarixi">
            <div className={s.tableWrap}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>Sana</th>
                    <th>Sinf / guruh</th>
                    <th>Fan</th>
                    <th>Yo‘nalish</th>
                    <th>Holat</th>
                  </tr>
                </thead>
                <tbody>
                  {data.substitutions.map((v) => (
                    <tr key={v.id}>
                      <td>{shortDate(v.date)}</td>
                      <td>{v.scopeName}</td>
                      <td>{v.subjectName}</td>
                      <td>{v.teacherId === id ? "Oldi" : "Berdi"}</td>
                      <td>{v.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!data.substitutions.length && (
                <p className={s.empty}>Zamena qayd etilmagan.</p>
              )}
            </div>
          </Section>
        </>
      )}
      {tab === 3 && (
        <div className={s.stack}>
          <Section title="KPI va ballar tarixi">
            {!!data.quarterlyKpis?.length && (
              <div className={s.stack}>
                {data.quarterlyKpis.map((v) => (
                  <div className={s.between} key={v.id}>
                    <span>
                      {shortDate(v.createdAt)} · {v.score ?? "—"} / 100
                    </span>
                    <a href={"/dashboard/kpi/results?finalId=" + v.id}>
                      Chorak KPI kartasi →
                    </a>
                  </div>
                ))}
              </div>
            )}
            <p className={s.help}>
              Hisoblangan KPI natijalari, tasdiqlash holati va izohlari.
            </p>
            <div className={s.tableWrap}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>Oy</th>
                    <th>Ball</th>
                    <th>Holat</th>
                    <th>Tahrir</th>
                    <th>Izoh</th>
                  </tr>
                </thead>
                <tbody>
                  {data.kpis.map((v) => (
                    <tr key={v.id}>
                      <td>{v.month}</td>
                      <td>
                        {typeof v.snapshot.score === "number"
                          ? v.snapshot.score
                          : "—"}
                      </td>
                      <td>{v.status}</td>
                      <td>{v.revision}</td>
                      <td>{v.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!data.kpis.length && (
                <p className={s.empty}>KPI natijasi hali yo‘q.</p>
              )}
            </div>
            <a href={"/dashboard/kpi/evaluation?staffId=" + id}>
              KPI baholashni ochish →
            </a>
          </Section>
          <Section title="Jarima va rag‘bat tarixi">
            <div className={s.actions}>
              <button
                className={s.primary}
                disabled={!director || !p.active}
                onClick={() => setPointOpen(true)}
              >
                + Ball qayd etish
              </button>
            </div>
            <p className={s.help}>
              Xodim ballari tarixi. Moliyaviy ish haqi hisobiga avtomatik
              o‘tkazilmaydi.
            </p>
            <div className={s.tableWrap}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>Sana</th>
                    <th>Tur</th>
                    <th>Ball</th>
                    <th>Sabab</th>
                  </tr>
                </thead>
                <tbody>
                  {data.points.map((v) => (
                    <tr key={v.id}>
                      <td>{shortDate(v.date)}</td>
                      <td>
                        <span
                          className={
                            s.tag +
                            " " +
                            (v.kind === "REWARD" ? s.green : s.red)
                          }
                        >
                          {v.kind === "REWARD" ? "Rag‘bat" : "Jarima"}
                        </span>
                      </td>
                      <td>
                        {v.kind === "REWARD" ? "+" : "−"}
                        {v.points}
                      </td>
                      <td>{v.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!data.points.length && (
                <p className={s.empty}>Ballar hali qayd etilmagan.</p>
              )}
            </div>
          </Section>
        </div>
      )}
      {tab === 4 && (
        <Section title="Hujjatlar">
          <p className={s.help}>
            Diplom, shartnoma, malaka toifasi guvohnomasi. PDF, PNG yoki JPEG, 2
            MiBgacha. Fayllar xususiy saqlanadi.
          </p>
          <form
            className={s.formGrid}
            onSubmit={uploadDoc}
            style={{ marginTop: 12 }}
          >
            <label>
              Hujjat nomi
              <input
                required
                maxLength={120}
                value={docTitle}
                disabled={busy || !director}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="Masalan: diplom"
              />
            </label>
            <label>
              Fayl
              <input
                ref={input}
                required
                type="file"
                accept=".pdf,.png,.jpg,.jpeg"
                disabled={busy || !director}
                onChange={(e) => setDoc(e.target.files?.[0] || null)}
              />
            </label>
            <button className={s.primary} disabled={busy || !director || !doc}>
              <Upload size={14} />
              {busy ? "Saqlanmoqda…" : "Hujjat yuklash"}
            </button>
          </form>
          {data.documents.map((d) => (
            <div className={s.doc} key={d.id}>
              <div>
                <strong>{d.title}</strong>
                <p className={s.help}>{shortDate(d.createdAt)}</p>
              </div>
              <div className={s.row}>
                <button
                  className={s.icon}
                  aria-label={d.title + "ni yuklab olish"}
                  disabled={busy || !director}
                  onClick={() =>
                    void staffDownload(
                      hub + "/" + id + "/documents/" + d.id,
                      "hujjat." +
                        (d.mime === "application/pdf" ? "pdf" : "png"),
                    ).catch((e) => setError(errorMessage(e)))
                  }
                >
                  <Download size={14} />
                </button>
                <button
                  className={s.icon + " " + s.danger}
                  aria-label={d.title + "ni o‘chirish"}
                  disabled={busy || !director}
                  onClick={() => void removeDoc(d.id)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </Section>
      )}
      {tab === 5 &&
        (!a ? (
          <section className={s.card + " " + s.stack}>
            <h2>Tizimga kirish hisobi yo‘q</h2>
            <p className={s.help}>
              Faol xodim uchun login va vaqtinchalik parol yaratish mumkin.
            </p>
            <div>
              <button
                className={s.primary}
                disabled={!p.active || p.employmentStatus === "LEFT"}
                onClick={onCreate}
              >
                <KeyRound size={14} />
                Login yaratish
              </button>
            </div>
          </section>
        ) : (
          <div className={s.split}>
            <div className={s.stack}>
              <Section title="Hisob">
                <div className={s.actions} style={{ marginTop: 10 }}>
                  <button disabled={!director} onClick={() => proof("role")}>
                    Rolni o‘zgartirish
                  </button>
                  <button
                    disabled={!a.active || !p.active}
                    onClick={() => proof("reset")}
                  >
                    ↻ Parolni tiklash
                  </button>
                  <button
                    className={s.danger}
                    onClick={() => proof("state", { active: !a.active })}
                  >
                    {a.active ? "Bloklash" : "Faollashtirish"}
                  </button>
                </div>
                <Details
                  rows={[
                    ["Login", <code key="login">{a.login}</code>],
                    ["Rol", roleNames[x.cabinetRole] || a.role],
                    [
                      "Holati",
                      <span
                        key="state"
                        className={
                          s.tag +
                          " " +
                          (!a.active
                            ? s.red
                            : a.mustChangePassword
                              ? s.yellow
                              : s.green)
                        }
                      >
                        {!a.active
                          ? "Bloklangan"
                          : a.mustChangePassword
                            ? "Birinchi kirishni kutmoqda"
                            : "Faol · parol almashtirilgan"}
                      </span>,
                    ],
                    [
                      "Parol oxirgi yangilangan",
                      dateTime(access?.passwordUpdatedAt),
                    ],
                    [
                      "Oxirgi kirish",
                      dateTime(
                        access?.history.find((h) => h.success)?.createdAt,
                      ),
                    ],
                  ]}
                />
              </Section>
              <Section title="Faol sessiyalar">
                <div className={s.actions}>
                  <button
                    disabled={!access?.sessions.length}
                    onClick={() => proof("sessions")}
                  >
                    Hammasidan chiqarish
                  </button>
                </div>
                <div className={s.tableWrap}>
                  <table className={s.table}>
                    <thead>
                      <tr>
                        <th>Qurilma</th>
                        <th>Oxirgi faollik</th>
                        <th>Amal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {access?.sessions.map((v) => (
                        <tr key={v.id}>
                          <td>{v.device}</td>
                          <td>{dateTime(v.lastSeenAt)}</td>
                          <td>
                            <button
                              className={s.textButton}
                              onClick={() =>
                                proof("sessions", { sessionId: v.id })
                              }
                            >
                              Chiqarish
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!access ? (
                    <p className={s.empty}>Yuklanmoqda…</p>
                  ) : (
                    !access.sessions.length && (
                      <p className={s.empty}>Faol sessiya yo‘q.</p>
                    )
                  )}
                </div>
              </Section>
              <Section title="Kirish tarixi">
                <p className={s.help}>Oxirgi 30 kun</p>
                <div className={s.tableWrap}>
                  <table className={s.table}>
                    <thead>
                      <tr>
                        <th>Vaqt</th>
                        <th>Qurilma</th>
                        <th>Natija</th>
                      </tr>
                    </thead>
                    <tbody>
                      {access?.history.map((v) => (
                        <tr key={v.id}>
                          <td>{dateTime(v.createdAt)}</td>
                          <td>{v.device}</td>
                          <td>
                            <span
                              className={
                                s.tag + " " + (v.success ? s.green : s.red)
                              }
                            >
                              {v.success
                                ? "Muvaffaqiyatli"
                                : "Kirish rad etildi"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {access && !access.history.length && (
                    <p className={s.empty}>Kirish qayd etilmagan.</p>
                  )}
                </div>
              </Section>
            </div>
            <aside className={s.stack}>
              {reset && (
                <section className={s.card + " " + s.stack}>
                  <h2>Parol tiklandi</h2>
                  <div className={s.password}>
                    <p>Vaqtinchalik parol · maxfiy</p>
                    <code>
                      {reset.cards[0]?.password || "Parol almashtirilgan"}
                    </code>
                    <small>Login: {reset.cards[0]?.login}</small>
                  </div>
                  <div className={s.row}>
                    <button
                      onClick={() => {
                        void navigator.clipboard
                          .writeText(reset.cards[0]?.password || "")
                          .then(() =>
                            setNotice("Vaqtinchalik parol nusxalandi."),
                          )
                          .catch(() => setError("Nusxalab bo‘lmadi."));
                      }}
                    >
                      Nusxa
                    </button>
                    <button onClick={() => onPackage(reset.id)}>Karta</button>
                    <button
                      className={s.primary}
                      disabled={!reset.smsReady || busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const r = await api<{
                            states: Record<string, string>;
                          }>(hub + "/packages/" + reset.id + "/sms", post({}));
                          setNotice(
                            "SMS holati: " + Object.values(r.states).join(", "),
                          );
                        } catch (e) {
                          setError(errorMessage(e));
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      SMS
                    </button>
                  </div>
                  <p className={s.help}>
                    Eski parol ishlamaydi, faol sessiyalar yopildi. Xodim
                    birinchi kirishda yangi parolni almashtiradi. Amal
                    o‘zgarishlar jurnaliga yozildi.
                  </p>
                </section>
              )}
              <section className={s.warning}>
                <h2>Xavfsizlik</h2>
                <p>
                  Login urinishlari cheklanadi. Parolni tiklash va rolni
                  o‘zgartirish uchun direktorning paroli hamda autentifikator
                  kodi talab qilinadi.
                </p>
                <p>
                  Parollar ro‘yxatda ko‘rsatilmaydi. Yangi parol faqat
                  yaratilgan paketda, 24 soat ichida olinadi.
                </p>
              </section>
            </aside>
          </div>
        ))}
      {pointOpen && (
        <PointEditor
          id={id}
          onClose={() => setPointOpen(false)}
          onSaved={() => {
            setPointOpen(false);
            refresh();
          }}
        />
      )}
      {editing && (
        <ProfileDetailsEditor
          id={id}
          extra={x}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            refresh();
          }}
        />
      )}
      {action && (
        <SecurityAction
          action={action}
          onClose={() => setAction(null)}
          onDone={(packageId) => void afterAction(packageId)}
        />
      )}
    </div>
  );
}
function ProfileDetailsEditor({
  id,
  extra,
  onClose,
  onSaved,
}: {
  id: string;
  extra: Extra;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState({
      version: extra.version,
      birthDate: extra.birthDate?.slice(0, 10) || "",
      birthdayHidden: !!extra.birthdayHidden,
      gender: extra.gender || "UNKNOWN",
      address: extra.address || "",
      secondaryPhone: extra.secondaryPhone || "",
      email: extra.email || "",
      telegram: extra.telegram || "",
      emergencyName: extra.emergencyName || "",
      emergencyPhone: extra.emergencyPhone || "",
      education: extra.education || "",
      qualification: extra.qualification || "",
      attestationDate: extra.attestationDate?.slice(0, 10) || "",
      weeklyLimit: extra.weeklyLimit || 18,
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [photo, setPhoto] = useState<File | null>(null);
  const held = useRef(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (held.current) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ version: number }>(
        hub + "/" + id,
        post({
          ...draft,
          birthDate: draft.birthDate || null,
          attestationDate: draft.attestationDate || null,
        }),
      );
      setDraft((v) => ({ ...v, version: result.version }));
      if (photo) {
        if (photo.size > 1048576) throw Error("Rasm 1 MiBdan oshmasin.");
        const f = new FormData();
        f.set("file", photo);
        await api(hub + "/" + id + "/photo?version=" + result.version, {
          method: "POST",
          body: f,
        });
      }
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      held.current = false;
    }
  }
  const fields: [keyof typeof draft, string, string, number?][] = [
    ["birthDate", "Tug‘ilgan sana", "date"],
    ["address", "Manzil", "text", 400],
    ["secondaryPhone", "Qo‘shimcha telefon (+998…)", "tel", 16],
    ["email", "Email", "email", 150],
    ["telegram", "Telegram", "text", 65],
    ["emergencyName", "Favqulodda aloqa: ism", "text", 150],
    ["emergencyPhone", "Favqulodda aloqa: telefon (+998…)", "tel", 16],
    ["education", "Ma’lumoti", "text", 300],
    ["qualification", "Malaka toifasi", "text", 120],
    ["attestationDate", "Attestatsiya muddati", "date"],
  ];
  return (
    <HubDialog title="Profil ma’lumotlari" onClose={onClose} busy={busy}>
      <form className={s.stack} onSubmit={save}>
        <fieldset disabled={busy}>
          <div className={s.formGrid}>
            {fields.map(([key, label, type, max]) => (
              <label key={key}>
                {label}
                <input
                  type={type}
                  maxLength={max}
                  max={key === "birthDate" ? staffToday() : undefined}
                  value={String(draft[key])}
                  onChange={(e) =>
                    setDraft((v) => ({ ...v, [key]: e.target.value }))
                  }
                />
              </label>
            ))}
            <label>
              Jinsi
              <select
                value={draft.gender}
                onChange={(e) =>
                  setDraft((v) => ({ ...v, gender: e.target.value }))
                }
              >
                <option value="UNKNOWN">Kiritilmagan</option>
                <option value="FEMALE">Ayol</option>
                <option value="MALE">Erkak</option>
              </select>
            </label>
            <label>
              Haftalik yuklama me’yori
              <input
                type="number"
                min={1}
                max={60}
                required
                value={draft.weeklyLimit}
                onChange={(e) =>
                  setDraft((v) => ({
                    ...v,
                    weeklyLimit: Number(e.target.value),
                  }))
                }
              />
            </label>
            <label>
              Profil rasmi (1 MiBgacha)
              <input
                type="file"
                accept=".png,.jpg,.jpeg,.webp"
                onChange={(e) => setPhoto(e.target.files?.[0] || null)}
              />
            </label>
          </div>
          <label className={s.check}>
            <input
              type="checkbox"
              checked={draft.birthdayHidden}
              onChange={(e) =>
                setDraft((v) => ({ ...v, birthdayHidden: e.target.checked }))
              }
            />
            Tug‘ilgan kunini ro‘yxatda yashirish va tabrik yubormaslik
          </label>
          {error && (
            <p className={s.error} role="alert">
              {error}
            </p>
          )}
        </fieldset>
        <footer>
          <button type="button" disabled={busy} onClick={onClose}>
            Bekor qilish
          </button>
          <button className={s.primary} disabled={busy}>
            {busy ? "Saqlanmoqda…" : "Saqlash"}
          </button>
        </footer>
      </form>
    </HubDialog>
  );
}

function PointEditor({
  id,
  onClose,
  onSaved,
}: {
  id: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [kind, setKind] = useState("REWARD"),
    [points, setPoints] = useState(1),
    [date, setDate] = useState(staffToday()),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    key = useRef(crypto.randomUUID()),
    held = useRef(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (held.current) return;
    held.current = true;
    setBusy(true);
    try {
      await api(
        hub + "/" + id + "/points",
        post({ kind, points, date, note, requestKey: key.current }),
      );
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  return (
    <HubDialog title="Xodim ballarini qayd etish" onClose={onClose} busy={busy}>
      <form className={s.stack} onSubmit={save}>
        <fieldset disabled={busy}>
          <div className={s.formGrid}>
            <label>
              Tur
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="REWARD">Rag‘bat</option>
                <option value="PENALTY">Jarima</option>
              </select>
            </label>
            <label>
              Ball
              <input
                required
                type="number"
                min={1}
                max={1000}
                value={points}
                onChange={(e) => setPoints(Number(e.target.value))}
              />
            </label>
            <label>
              Sana
              <input
                required
                type="date"
                min="2000-01-01"
                max={staffToday()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
          </div>
          <label>
            Sabab
            <textarea
              required
              minLength={5}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <p className={s.help}>
            Qayd tarixda saqlanadi va o‘zgarishlar jurnaliga yoziladi.
          </p>
          {error && (
            <p className={s.error} role="alert">
              {error}
            </p>
          )}
        </fieldset>
        <footer>
          <button type="button" disabled={busy} onClick={onClose}>
            Bekor qilish
          </button>
          <button className={s.primary} disabled={busy}>
            Saqlash
          </button>
        </footer>
      </form>
    </HubDialog>
  );
}
