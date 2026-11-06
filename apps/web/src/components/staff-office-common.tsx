"use client";
import { FormEvent, useRef, useState } from "react";
import { api } from "@/lib/api";
import { office, StaffTab } from "@/lib/staff-office";
import { errorMessage, post } from "@/lib/staff-hub";
import { HubDialog } from "./staff-hub-dialogs";
import s from "./staff-hub.module.css";
import c from "./staff-office.module.css";
export function StaffOfficeTabs({
  active,
  onTab,
  allowList = true,
  allowBirthdays = true,
}: {
  active: StaffTab;
  onTab: (tab: StaffTab) => void;
  allowList?: boolean;
  allowBirthdays?: boolean;
}) {
  return (
    <div className={s.tabs} role="tablist" aria-label="Xodimlar bo‘limlari">
      {[
        ["list", "Ro‘yxat"],
        ["accounts", "Hisoblar (login)"],
        ["birthdays", "Tug‘ilgan kunlar"],
      ].map(([v, t]) => (
        <button
          key={v}
          role="tab"
          aria-selected={active === v}
          disabled={
            (v === "list" && !allowList) ||
            (v === "birthdays" && !allowBirthdays)
          }
          onClick={() => onTab(v as StaffTab)}
        >
          {t}
        </button>
      ))}
    </div>
  );
}
export function StaffBulkDialog({
  action,
  ids,
  onClose,
  onDone,
}: {
  action: string;
  ids: string[];
  onClose: () => void;
  onDone: (packageId?: string) => void;
}) {
  const names: Record<string, string> = {
      RESET: "Parolni tiklash",
      BLOCK: "Hisoblarni bloklash",
      UNBLOCK: "Blokdan chiqarish",
      REVOKE: "Sessiyalarni yopish",
      REMIND: "Parolni almashtirish eslatmasi",
    },
    [reason, setReason] = useState(""),
    [password, setPassword] = useState(""),
    [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    held = useRef(false),
    key = useRef(crypto.randomUUID());
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (held.current) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ packageId?: string; batchId?: string }>(
        office + "/accounts/bulk",
        post({
          action,
          ids,
          reason,
          requestKey: key.current,
          ...(action === "RESET" ? { currentPassword: password, code } : {}),
        }),
      );
      setPassword("");
      setCode("");
      onDone(result.packageId);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  return (
    <HubDialog
      title={names[action] || "Ommaviy amal"}
      subtitle={ids.length + " ta xodim tanlandi"}
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={submit} className={s.stack}>
        <fieldset disabled={busy}>
          <p className={s.help}>
            {action === "RESET"
              ? "Har bir xodimga yangi vaqtinchalik parol yaratiladi, eski sessiyalar yopiladi. Yangi varaqlar 24 soatlik maxfiy paketda bo‘ladi."
              : action === "REMIND"
                ? "Xabarda parol yuborilmaydi. Eslatma SMS navbatiga qo‘yiladi va oylik limitdan foydalanadi."
                : "Amal tanlangan xodimlarga qo‘llanadi va o‘zgarishlar jurnaliga yoziladi."}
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
          {action === "RESET" && (
            <div className={s.formGrid}>
              <label>
                Joriy parolingiz
                <input
                  type="password"
                  required
                  maxLength={128}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <label>
                Autentifikator kodi
                <input
                  required
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  autoComplete="one-time-code"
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
            {busy ? "Bajarilmoqda…" : names[action]}
          </button>
        </footer>
      </form>
    </HubDialog>
  );
}
export function OfficeStats({
  items,
  six = false,
}: {
  items: {
    label: string;
    value: number | string | undefined;
    tone?: "green" | "yellow" | "red" | "blue";
    help?: string;
    onClick?: () => void;
  }[];
  six?: boolean;
}) {
  return (
    <div className={s.stats + " " + (six ? c.sixStats : s.statsFour)}>
      {items.map((item) => (
        <section
          key={item.label}
          className={
            s.card +
            " " +
            s.stat +
            (item.tone === "yellow"
              ? " " + s.warning
              : item.tone === "red"
                ? " " + c.statDanger
                : "")
          }
        >
          <p>{item.label}</p>
          <strong className={item.tone ? c["value" + item.tone] : ""}>
            {item.value ?? "—"}
          </strong>
          {item.onClick ? (
            <button className={s.textButton} onClick={item.onClick}>
              {item.help || "Ochish →"}
            </button>
          ) : (
            item.help && <small>{item.help}</small>
          )}
        </section>
      ))}
    </div>
  );
}
