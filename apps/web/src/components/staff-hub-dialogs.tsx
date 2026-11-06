"use client";
import {
  FormEvent,
  ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { X } from "lucide-react";
import { api } from "@/lib/api";
import { hub, errorMessage, post, roleNames } from "@/lib/staff-hub";
import s from "./staff-hub.module.css";
export function HubDialog({
  title,
  subtitle,
  children,
  onClose,
  busy = false,
}: {
  title: string;
  subtitle?: string;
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
      className={s.dialog + " " + s.root}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className={s.dialogInner}>
        <div className={s.between}>
          <div className={s.stack} style={{ gap: 4 }}>
            <h2 id={id}>{title}</h2>
            {subtitle && <p className={s.help}>{subtitle}</p>}
          </div>
          <button
            type="button"
            className={s.icon}
            disabled={busy}
            onClick={onClose}
            aria-label="Oynani yopish"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function CreateAccounts({
  scope,
  ids,
  missing,
  onClose,
  onCreated,
}: {
  scope: string;
  ids: string[];
  missing: number;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const [target, setTarget] = useState(scope),
    [mode, setMode] = useState("CODE"),
    [preview, setPreview] = useState<{
      items: {
        id: string;
        name: string;
        employeeNo: string;
        login: string;
        role: string;
      }[];
      count: number;
      skipped: number;
      phones: number;
      smsReady: boolean;
    } | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [reason, setReason] = useState(
      "Xodim uchun tizimga kirish hisobini yaratish",
    ),
    [created, setCreated] = useState<string | null>(null),
    [pdf, setPdf] = useState(true),
    [excel, setExcel] = useState(true),
    [sms, setSms] = useState(false);
  const key = useRef(crypto.randomUUID()),
    held = useRef(false);
  useEffect(() => {
    const c = new AbortController();
    setPreview(null);
    setError("");
    api<typeof preview>(hub + "/accounts/preview", {
      ...post({
        scope: target,
        ids: target === "MISSING" ? [] : ids,
        loginMode: mode,
        reason,
        requestKey: key.current,
      }),
      signal: c.signal,
    })
      .then(setPreview)
      .catch((e) => {
        if (!c.signal.aborted) setError(errorMessage(e));
      });
    return () => c.abort();
  }, [target, mode, ids, reason]);
  async function create(e: FormEvent) {
    e.preventDefault();
    if (held.current || !preview?.count) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ id: string }>(
        hub + "/accounts",
        post({
          scope: target,
          ids: target === "MISSING" ? [] : ids,
          loginMode: mode,
          pdf,
          excel,
          reason,
          requestKey: key.current,
        }),
      );
      if (sms) {
        try {
          await api(hub + "/packages/" + result.id + "/sms", post({}));
        } catch (e) {
          setCreated(result.id);
          setError("Hisoblar yaratildi. SMS yuborilmadi: " + errorMessage(e));
          return;
        }
      }
      onCreated(result.id);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  return (
    <HubDialog
      title="Login va parol yaratish"
      subtitle="Xodimlar uchun tizimga kirish hisoblari"
      onClose={onClose}
      busy={busy}
    >
      <form className={s.stack} onSubmit={create}>
        <fieldset disabled={busy}>
          <span className={s.sectionLabel}>1 · KIMLAR UCHUN</span>
          <div className={s.choiceGrid}>
            {[
              ["MISSING", "Hisobi yo‘qlar", missing + " ta xodim"],
              ["SELECTED", "Tanlanganlar", ids.length + " ta xodim"],
              ["ONE", "Bitta xodim", "Xodim kartasidan"],
            ].map(([v, t, h]) => (
              <button
                type="button"
                key={v}
                className={s.choice}
                aria-pressed={target === v}
                disabled={
                  (v === "ONE" && ids.length !== 1) ||
                  (v === "SELECTED" && !ids.length)
                }
                onClick={() => setTarget(v)}
              >
                <strong>{t}</strong>
                <small>{h}</small>
              </button>
            ))}
          </div>
          <p className={s.help}>
            Hisobi bor xodimlar o‘tkazib yuboriladi. Ketgan xodimlarga hisob
            yaratilmaydi.
          </p>
          <span className={s.sectionLabel + " " + s.green}>
            2 · LOGIN VA PAROL QOIDASI
          </span>
          <div className={s.twoColumns}>
            <div className={s.stack}>
              <h3>Login</h3>
              {[
                ["CODE", "Xodim kodi bo‘yicha", "ustoz0001"],
                ["NAME", "Ism.familiya", "dilnoza.karimova"],
              ].map(([v, t, h]) => (
                <button
                  key={v}
                  className={s.choice}
                  type="button"
                  aria-pressed={mode === v}
                  onClick={() => setMode(v)}
                >
                  <strong>{t}</strong>
                  <small>{h}</small>
                </button>
              ))}
            </div>
            <div className={s.stack}>
              <h3>Parol</h3>
              <div className={s.card}>
                <strong>Tasodifiy, 9 belgi</strong>
                <p className={s.help}>
                  0, O, 1, l kabi chalkash belgilarsiz. Har bir xodimga alohida
                  parol.
                </p>
              </div>
              <label className={s.check}>
                <input type="checkbox" checked readOnly />
                Birinchi kirishda parol majburan almashtiriladi
              </label>
            </div>
          </div>
          <p className={s.help}>
            Rol xodim turidan belgilanadi: O‘qituvchi → Ustoz; O‘IBDO‘ va
            MMIBDO‘ → Zavuch; Buxgalter → Buxgalter; Kassir → Kassir; Boshqa →
            Cheklangan.
          </p>
          <span className={s.sectionLabel + " " + s.yellow}>
            3 · NATIJANI QANDAY OLASIZ
          </span>
          <label className={s.check}>
            <input
              type="checkbox"
              checked={pdf}
              onChange={(e) => setPdf(e.target.checked)}
            />
            PDF: A4 ga 6 tadan login kartalari
          </label>
          <label className={s.check}>
            <input
              type="checkbox"
              checked={excel}
              onChange={(e) => setExcel(e.target.checked)}
            />
            Excel: xodim, login, vaqtinchalik parol
          </label>
          <label className={s.check}>
            <input
              type="checkbox"
              checked={sms}
              disabled={!preview?.smsReady}
              onChange={(e) => setSms(e.target.checked)}
            />
            Xodim telefoniga SMS yuborish ({preview?.phones || 0} ta; SMS limiti
            sarflanadi)
          </label>
          <p className={s.help}>
            PDF va Excel paket sahifasidan yuklab olinadi. SMS faqat xizmat va
            oylik limit sozlanganda yuboriladi.
          </p>
          <label>
            Sabab
            <input
              required
              minLength={5}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <section className={s.card + " " + s.blue}>
            <h3>OLDINDAN KO‘RISH</h3>
            <p>
              {preview
                ? preview.count +
                  " ta hisob yaratiladi" +
                  (preview.skipped
                    ? " · " + preview.skipped + " ta o‘tkaziladi"
                    : "")
                : "Tekshirilmoqda…"}
            </p>
            {preview && (
              <div className={s.tableWrap}>
                <table className={s.table}>
                  <thead>
                    <tr>
                      <th>Xodim</th>
                      <th>Login</th>
                      <th>Rol</th>
                      <th>Parol</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.items.slice(0, 5).map((p) => (
                      <tr key={p.id}>
                        <td>{p.name}</td>
                        <td>
                          <code>{p.login}</code>
                        </td>
                        <td>{p.role}</td>
                        <td>Yaratilganda</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {preview && preview.count > 5 && (
              <small>Yana {preview.count - 5} ta xodim</small>
            )}
          </section>
          <p className={s.warning}>
            Parollar bazada ochiq saqlanmaydi. Yuklab olish paketi shifrlanadi
            va 24 soatdan keyin o‘chiriladi. Parol yo‘qolsa, yangisi tiklanadi.
          </p>
          {error && (
            <p className={s.error} role="alert">
              {error}
            </p>
          )}
        </fieldset>
        <footer>
          {created && (
            <button
              type="button"
              className={s.primary}
              onClick={() => onCreated(created)}
            >
              Login varaqlarini ochish
            </button>
          )}
          <button type="button" disabled={busy} onClick={onClose}>
            Bekor qilish
          </button>
          <button
            className={s.primary}
            disabled={
              busy || !preview?.count || !!created || (!pdf && !excel && !sms)
            }
          >
            {busy
              ? "Hisoblar yaratilmoqda…"
              : (preview?.count || 0) + " ta hisob yaratish"}
          </button>
        </footer>
      </form>
    </HubDialog>
  );
}
export type ProofAction = {
  kind: "reset" | "role" | "state" | "sessions";
  id: string;
  version: number;
  active?: boolean;
  sessionId?: string;
  role?: string;
};
export function SecurityAction({
  action,
  onClose,
  onDone,
}: {
  action: ProofAction;
  onClose: () => void;
  onDone: (packageId?: string) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [reason, setReason] = useState(""),
    [password, setPassword] = useState(""),
    [code, setCode] = useState(""),
    [role, setRole] = useState(action.role || "LIMITED"),
    key = useRef(crypto.randomUUID()),
    held = useRef(false);
  const proof = ["reset", "role"].includes(action.kind),
    title =
      action.kind === "reset"
        ? "Parolni tiklash"
        : action.kind === "role"
          ? "Hisob rolini o‘zgartirish"
          : action.kind === "state"
            ? action.active
              ? "Hisobni faollashtirish"
              : "Hisobni bloklash"
            : "Sessiyadan chiqarish";
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (held.current) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      const path =
          action.kind === "sessions"
            ? "/sessions/" +
              (action.sessionId ? action.sessionId + "/" : "") +
              "revoke"
            : "/" + action.kind,
        result = await api<{ id?: string }>(
          hub + "/" + action.id + path,
          post({
            version: action.version,
            reason,
            ...(proof ? { currentPassword: password, code } : {}),
            ...(action.kind === "reset" ? { requestKey: key.current } : {}),
            ...(action.kind === "role" ? { cabinetRole: role } : {}),
            ...(action.kind === "state" ? { active: action.active } : {}),
          }),
        );
      setPassword("");
      setCode("");
      onDone(action.kind === "reset" ? result.id : undefined);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  return (
    <HubDialog title={title} onClose={onClose} busy={busy}>
      <form className={s.stack} onSubmit={submit}>
        <fieldset disabled={busy}>
          {action.kind === "role" && (
            <label>
              Yangi rol
              <select value={role} onChange={(e) => setRole(e.target.value)}>
                {Object.entries(roleNames).map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className={s.help}>
            {action.kind === "reset"
              ? "Yangi vaqtinchalik parol yaratiladi. Eski parol ishlamaydi, faol sessiyalar yopiladi."
              : action.kind === "role"
                ? "Vakolat o‘zgarganda faol sessiyalar yopiladi."
                : "Amal o‘zgarishlar jurnaliga yoziladi."}
          </p>
          <label>
            Sabab
            <textarea
              required
              minLength={5}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          {proof && (
            <div className={s.formGrid}>
              <label>
                Direktorning joriy paroli
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <label>
                Autentifikator kodi
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                />
              </label>
            </div>
          )}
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
            {busy ? "Bajarilmoqda…" : title}
          </button>
        </footer>
      </form>
    </HubDialog>
  );
}
export function StaffSms({
  ids,
  ready,
  onClose,
  onDone,
}: {
  ids: string[];
  ready: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [text, setText] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [result, setResult] = useState<Record<string, string> | null>(null),
    key = useRef(crypto.randomUUID()),
    held = useRef(false);
  async function send(e: FormEvent) {
    e.preventDefault();
    if (held.current) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      const r = await api<{ states: Record<string, string> }>(
        hub + "/messages",
        post({
          ids,
          all: false,
          text,
          reason: "Xodimlarga SMS xabar yuborish",
          requestKey: key.current,
        }),
      );
      setResult(r.states);
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  return (
    <HubDialog
      title="SMS yuborish"
      subtitle={ids.length + " ta xodim tanlangan"}
      onClose={onClose}
      busy={busy}
    >
      <form className={s.stack} onSubmit={send}>
        <label>
          Xabar matni
          <textarea
            required
            maxLength={500}
            value={text}
            disabled={busy || !!result}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <p className={s.help}>
          {text.length}/500 belgi · oylik SMS limiti sarflanadi. Telefonsiz yoki
          ketgan xodimlar o‘tkaziladi.
        </p>
        {!ready && (
          <p className={s.warning}>SMS provayderi hali sozlanmagan.</p>
        )}
        {error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )}
        {result && (
          <p className={s.notice}>
            Qabul qilindi:{" "}
            {Object.values(result).filter((v) => v === "ACCEPTED").length};
            xato: {Object.values(result).filter((v) => v === "FAILED").length};
            holati noma’lum:{" "}
            {
              Object.values(result).filter((v) =>
                ["UNKNOWN", "SENDING"].includes(v),
              ).length
            }
            ; o‘tkazildi:{" "}
            {
              Object.values(result).filter((v) =>
                ["SKIPPED", "NO_PHONE"].includes(v),
              ).length
            }
            .
          </p>
        )}
        <footer>
          <button type="button" disabled={busy} onClick={onClose}>
            Yopish
          </button>
          <button className={s.primary} disabled={busy || !ready || !!result}>
            {busy ? "Yuborilmoqda…" : "SMS yuborish"}
          </button>
        </footer>
      </form>
    </HubDialog>
  );
}
