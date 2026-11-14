"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { staffDownload } from "@/lib/staff-directory";
import { hub, PasswordReset, errorMessage, post } from "@/lib/staff-hub";
import s from "./staff-hub.module.css";

export function StaffPasswordReset({
  result,
  onClose,
}: {
  result: PasswordReset;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [error, setError] = useState(""),
    [sent, setSent] = useState(false);
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={s.card + " " + s.stack} aria-label="Parol tiklandi">
      <h2>Parol tiklandi</h2>
      <div className={s.password}>
        <small>Vaqtinchalik parol · faqat hozir ko‘rinadi</small>
        <code>{result.password}</code>
        <span>Login: {result.login}</span>
      </div>
      <div className={s.actions}>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await navigator.clipboard.writeText(result.password);
              setNotice("Parol nusxalandi.");
            })
          }
        >
          Nusxa
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await staffDownload(
                hub + "/password-resets/" + result.id + "/pdf",
                "xodim-kirish-kartasi.pdf",
              );
            })
          }
        >
          Karta
        </button>
        <button
          type="button"
          className={s.primary}
          disabled={busy || !result.smsReady || sent}
          onClick={() =>
            void run(async () => {
              const data = await api<{ states: Record<string, string> }>(
                hub + "/password-resets/" + result.id + "/sms",
                post({}),
              );
              setSent(true);
              setNotice(
                Object.values(data.states).includes("ACCEPTED")
                  ? "SMS provayder tomonidan qabul qilindi."
                  : "SMS yuborilmadi yoki yetkazilishi tasdiqlanmadi. Parolni shaxsan bering.",
              );
            })
          }
        >
          {sent ? "SMS so‘raldi" : "SMS"}
        </button>
      </div>
      {!result.smsReady && (
        <p className={s.help}>
          SMS uchun provayder va xodimning telefon raqami sozlangan bo‘lishi
          kerak.
        </p>
      )}
      <p className={s.help}>
        Eski parol ishlamaydi, faol sessiyalar yopildi. Xodim kirgach parolini
        almashtiradi. Amal o‘zgarishlar jurnaliga yozildi. Bu oynani yopgach
        parol qayta ko‘rsatilmaydi; karta va SMS 10 daqiqa ichida olinadi.
      </p>
      {notice && (
        <p role="status" className={s.notice}>
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <button type="button" disabled={busy} onClick={onClose}>
        Parolni yashirish
      </button>
    </section>
  );
}
