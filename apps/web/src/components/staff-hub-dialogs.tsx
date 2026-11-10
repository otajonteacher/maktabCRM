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
import { InviteDialog } from "./security-users";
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
  ids,
  onClose,
  onCreated,
}: {
  scope: string;
  ids: string[];
  missing: number;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  return (
    <InviteDialog
      profileId={ids.length === 1 ? ids[0] : undefined}
      onClose={onClose}
      onChanged={() => onCreated("")}
    />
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
function LegacySecurityAction({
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

export function SecurityAction(
  props: Parameters<typeof LegacySecurityAction>[0],
) {
  const { action, onClose, onDone } = props;
  if (action.kind === "reset")
    return (
      <InviteDialog
        profileId={action.id}
        onClose={onClose}
        onChanged={() => onDone()}
      />
    );
  if (action.kind === "role")
    return (
      <HubDialog title="Rol va huquqlar" onClose={onClose}>
        <p>
          Rol va ruxsatlarni Xavfsizlik va Huquqlar bo‘limida boshqaring. Xavfli
          huquq uchun ikki shaxs tasdig‘i talab qilinadi.
        </p>
        <a href="/dashboard/users/permissions">Huquqlarni ochish →</a>
      </HubDialog>
    );
  return <LegacySecurityAction {...props} />;
}
