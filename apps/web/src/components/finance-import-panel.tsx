"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Upload, Download, X, FileSpreadsheet } from "lucide-react";
import { api } from "@/lib/api";
import { FinanceCommands } from "@/lib/finance-commands";
import { deskDownload, deskPost } from "@/lib/finance-desk";
import { Cash, Notice, Loading } from "./finance-studio-ui";
import s from "./finance-studio.module.css";
type Choice = { kind: string; title: string; headers: string[] };
type Row = {
  row: number;
  values: string[];
  status: string;
  amount: string;
  cashDelta: string;
  message: string;
  subject: string;
  formulas: {
    formula: string;
    value: string;
    exact: string;
    rounded?: boolean;
    references: { cell: string; value: string }[];
  }[];
};
type Preview = {
  id: string;
  kind: string;
  headers: string[];
  rows: Row[];
  summary: {
    new: number;
    updated: number;
    duplicates: number;
    errors: number;
    total: number;
    amount: string;
    cashDelta: string;
  };
  fingerprint: string;
  duplicateFile: boolean;
  canRepeat: boolean;
  expiresAt: string;
};
const names: Record<string, string> = {
  NEW: "Yangi",
  UPDATE: "Yangilanadi",
  DUPLICATE: "Mavjud",
  ERROR: "Xato",
};
export function financeWhen(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tashkent",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(value));
}
export function FinanceImportPanel({
  preferred,
  close,
  saved,
  blocking,
}: {
  preferred: string;
  close: () => void;
  saved: () => void;
  blocking: (v: boolean) => void;
}) {
  const [uploadSequence, setUploadSequence] = useState(0);
  const [choices, setChoices] = useState<Choice[]>([]),
    [kind, setKind] = useState(""),
    [file, setFile] = useState<File | null>(null),
    [update, setUpdate] = useState(false),
    [repeat, setRepeat] = useState(false),
    [preview, setPreview] = useState<Preview | null>(null),
    [receipt, setReceipt] = useState<Record<string, any> | null>(null),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [catalogLoading, setCatalogLoading] = useState(true),
    [, redraw] = useState(0);
  const savedRef = useRef(saved);
  savedRef.current = saved;
  const commands = useMemo(
    () =>
      new FinanceCommands(
        (path, body) => api(path, deskPost(body)),
        () => redraw((v) => v + 1),
        (result) => {
          setReceipt((result as { result: Record<string, any> }).result);
          savedRef.current();
        },
      ),
    [],
  );
  useEffect(() => {
    const c = new AbortController();
    api<{ items: Choice[] }>("/finance/imports/catalog", { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) {
          setChoices(d.items);
          setKind(
            d.items.find((x) => x.kind === preferred)?.kind ||
              d.items[0]?.kind ||
              "",
          );
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setCatalogLoading(false);
      });
    return () => c.abort();
  }, []);
  useEffect(() => {
    blocking(commands.blocked);
    return () => blocking(false);
  }, [commands.blocked]);
  const locked = loading || commands.blocked,
    choice = choices.find((c) => c.kind === kind);
  function reset() {
    if (locked) return;
    setPreview(null);
    setReceipt(null);
    setRepeat(false);
    setError("");
    commands.reset();
  }
  async function download(path: string, name: string) {
    try {
      await deskDownload(path, name);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fayl yuklanmadi.");
    }
  }
  async function check() {
    if (!file || locked) return;
    setLoading(true);
    setError("");
    setPreview(null);
    setReceipt(null);
    setRepeat(false);
    commands.reset();
    try {
      const form = new FormData();
      form.append("file", file);
      const p = await api<Preview>(
        "/finance/imports/preview?" +
          new URLSearchParams({ kind, update: String(update) }),
        { method: "POST", body: form },
      );
      setPreview(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import tekshirilmadi.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <section
      className={s.card + " " + s.importPanel}
      aria-label="Moliya Excel importi"
    >
      <div className={s.heading}>
        <div>
          <h2 tabIndex={-1}>Excel’dan import</h2>
          <small>
            1. Namuna → 2. Yuklash va tekshirish → 3. Ko‘rib chiqish va saqlash
          </small>
        </div>
        <button
          type="button"
          aria-label="Importni yopish"
          disabled={locked}
          onClick={close}
        >
          <X size={14} />
        </button>
      </div>
      {catalogLoading ? (
        <Loading />
      ) : choices.length ? (
        <>
          <div className={s.filters}>
            <label>
              Import turi
              <select
                value={kind}
                disabled={locked}
                onChange={(e) => {
                  reset();
                  setKind(e.target.value);
                  setFile(null);
                  setUpdate(false);
                }}
              >
                {choices.map((x) => (
                  <option key={x.kind} value={x.kind}>
                    {x.title}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={locked}
              onClick={() =>
                void download(
                  "/finance/imports/template?" + new URLSearchParams({ kind }),
                  "moliya-" + kind.toLowerCase() + "-namuna.xlsx",
                )
              }
            >
              <Download size={14} />
              O‘zbekcha namuna
            </button>
          </div>
          <Notice>
            Faqat .xlsx · 5 MiBgacha · 100 qatorgacha. Namuna varag‘i ko‘rsatma
            uchun, Ma’lumotlar varag‘i import qilinadi. Kodlar Ma’lumotnomada
            beriladi.
          </Notice>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void check();
            }}
            className={s.importUpload}
          >
            <label>
              <span>
                <FileSpreadsheet size={16} />
                Excel faylini tanlash
              </span>
              <input
                aria-label="Moliya Excel fayli"
                type="file"
                accept=".xlsx"
                key={kind + uploadSequence}
                disabled={locked}
                onChange={(e) => {
                  reset();
                  setFile(e.target.files?.[0] || null);
                }}
              />
              {file && (
                <small>
                  {file.name} · {Math.ceil(file.size / 1024)} KB
                </small>
              )}
            </label>
            {["RATES", "SALARIES", "BUDGETS"].includes(kind) && (
              <label className={s.check}>
                <input
                  type="checkbox"
                  checked={update}
                  disabled={locked}
                  onChange={(e) => {
                    reset();
                    setUpdate(e.target.checked);
                  }}
                />
                Mavjud yozuvlarni yangilash
              </label>
            )}
            <button
              className={s.primary}
              type="submit"
              disabled={!file || locked}
            >
              <Upload size={14} />
              {loading ? "Tekshirilmoqda…" : "Tekshirish va ko‘rib chiqish"}
            </button>
          </form>
          {loading && <Loading />}
          {error && <Notice error>{error}</Notice>}
          {preview && !receipt && (
            <>
              <div className={s.importCounts}>
                {(["new", "updated", "duplicates", "errors"] as const).map(
                  (key, i) => (
                    <span
                      key={key}
                      data-tone={["green", "amber", "gray", "red"][i]}
                    >
                      {["Yangi", "Yangilanadi", "Mavjud", "Xato"][i]}:{" "}
                      <strong>{preview.summary[key]}</strong>
                    </span>
                  ),
                )}
              </div>
              <div className={s.tableWrap}>
                <table className={s.table}>
                  <thead>
                    <tr>
                      <th>Qator</th>
                      <th>Ma’lumot</th>
                      <th>Summa / qiymat</th>
                      <th>Holat</th>
                      <th>Natija va izoh</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((row) => (
                      <tr key={row.row} data-import-status={row.status}>
                        <td>{row.row}</td>
                        <td>
                          <strong>
                            {row.subject || row.values.slice(0, 2).join(" · ")}
                          </strong>
                          <details>
                            <summary>Qatorni ko‘rish</summary>
                            <dl className={s.importValues}>
                              {preview.headers.map((h, i) => (
                                <div key={h}>
                                  <dt>{h}</dt>
                                  <dd>{row.values[i] || "—"}</dd>
                                </div>
                              ))}
                            </dl>
                          </details>
                        </td>
                        <td data-money>
                          {kind === "DISCOUNTS" ? (
                            <>
                              {row.amount}
                              {row.values[2]?.toLocaleLowerCase("uz") === "foiz"
                                ? "%"
                                : " so‘m"}
                            </>
                          ) : (
                            <Cash value={row.amount} />
                          )}
                        </td>
                        <td>
                          <span
                            className={s.badge}
                            data-tone={
                              row.status === "ERROR"
                                ? "red"
                                : row.status === "UPDATE"
                                  ? "amber"
                                  : row.status === "NEW"
                                    ? "green"
                                    : undefined
                            }
                          >
                            {names[row.status]}
                          </span>
                        </td>
                        <td>
                          {row.message}
                          {row.formulas.map((f, i) => (
                            <small key={i}>
                              <code>{f.formula}</code> → {f.value}
                              {f.rounded ? " · yakunda yaxlitlandi" : ""}
                            </small>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className={s.preview}>
                <strong>{preview.summary.total} ta qator</strong>
                {kind !== "DISCOUNTS" && (
                  <p>
                    Yangi / yangilanadigan yozuvlar summasi:{" "}
                    <Cash value={preview.summary.amount} />
                  </p>
                )}
                <p>
                  Haqiqiy pul harakati (sof):{" "}
                  <Cash value={preview.summary.cashDelta} />
                </p>
                <small>
                  So‘rov, stavka, budjet va qoralama hisobning o‘zi pul harakati
                  emas.
                </small>
              </div>
              {preview.summary.errors > 0 && (
                <Notice error>
                  Xatoli qatorlarni Excel’da tuzatib, faylni qayta tekshiring.{" "}
                  <button
                    onClick={() =>
                      void download(
                        "/finance/imports/" + preview.id + "/errors",
                        "moliya-import-xatolari.xlsx",
                      )
                    }
                  >
                    Xatolarni yuklab olish
                  </button>
                </Notice>
              )}
              {preview.duplicateFile && (
                <Notice>
                  Bu mazmundagi fayl oldin import qilingan.{" "}
                  {preview.canRepeat
                    ? "Haqiqatan yangi operatsiyalar bo‘lsa quyida alohida belgilang."
                    : "Mavjud yozuvlar qayta yaratilmaydi; takroriy haqiqiy to‘lov taqiqlanadi."}
                </Notice>
              )}
              {preview.duplicateFile && preview.canRepeat && (
                <label className={s.check}>
                  <input
                    type="checkbox"
                    checked={repeat}
                    disabled={locked}
                    onChange={(e) => setRepeat(e.target.checked)}
                  />
                  Yangi operatsiyalar sifatida kiritish — bu boshqa haqiqiy
                  operatsiyalar
                </label>
              )}
              <form
                className={s.form}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!locked)
                    void commands.run(
                      "/finance/imports/" + preview.id + "/confirm",
                      {
                        fingerprint: preview.fingerprint,
                        reason,
                        repeatNew: repeat,
                      },
                    );
                }}
              >
                <label>
                  Importni saqlash asosi *
                  <textarea
                    required
                    minLength={5}
                    maxLength={300}
                    value={reason}
                    disabled={locked}
                    onChange={(e) => {
                      setReason(e.target.value);
                      commands.reset();
                    }}
                    placeholder="Import maqsadi va zarur bo‘lsa yangi operatsiyalar asosini yozing"
                  />
                </label>
                {commands.error && (
                  <Notice error>
                    {commands.error}
                    {commands.uncertain && (
                      <>
                        <p>
                          Natija noma’lum. Yangi import ochilmaydi; ayni
                          so‘rovni tekshiring.
                        </p>
                        <button
                          type="button"
                          disabled={commands.busy}
                          onClick={() => void commands.retry()}
                        >
                          Ayni import natijasini tekshirish
                        </button>
                      </>
                    )}
                  </Notice>
                )}
                <div className={s.formActions}>
                  <small>
                    Tekshiruv muddati: {financeWhen(preview.expiresAt)}
                  </small>
                  <button
                    type="submit"
                    className={s.primary}
                    disabled={
                      locked ||
                      preview.summary.errors > 0 ||
                      (preview.duplicateFile && preview.canRepeat && !repeat)
                    }
                  >
                    {commands.busy ? "Saqlanmoqda…" : "Tasdiqlab import qilish"}
                  </button>
                </div>
              </form>
            </>
          )}
          {receipt && (
            <Notice>
              <strong>Import saqlandi.</strong>
              <p>
                Yangi: {receipt.new} · Yangilandi: {receipt.updated} · Mavjud:{" "}
                {receipt.duplicates}
              </p>
              <p>Kiritildi: {financeWhen(receipt.registeredAt)}</p>
              <small>
                Har bir yozuvning muallifi va kiritilgan vaqti tarixda
                saqlanadi.
              </small>
              <button
                type="button"
                onClick={() => {
                  reset();
                  setFile(null);
                  setUploadSequence((v) => v + 1);
                }}
              >
                Yana fayl yuklash
              </button>
            </Notice>
          )}
          <details className={s.subtle}>
            <summary>Formula va hisoblash qoidalari</summary>
            <p>
              Son ustunlarida + − * /, qavslar va shu qatordagi oddiy son
              kataklari ishlaydi. Masalan: =5000000*0.5. Boshqa varaq/qator,
              SUM, IF, makros va tashqi bog‘lanish taqiqlangan. Natija serverda
              hisoblanadi; KPI, balans va yakuniy oylik CRMda tekshiriladi.
            </p>
            <p>{choice?.headers.join(" · ")}</p>
          </details>
        </>
      ) : (
        <Notice>Bu kabinetda importga ruxsat yo‘q.</Notice>
      )}
    </section>
  );
}
