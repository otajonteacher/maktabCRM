"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { office } from "@/lib/staff-office";
import { errorMessage, post } from "@/lib/staff-hub";
import s from "@/components/staff-hub.module.css";
type Preferences = {
  hidden: boolean;
  enforcedHidden: boolean;
  telegramReady: boolean;
  telegramLinked: boolean;
};
export default function StaffPreferences() {
  const [data, setData] = useState<Preferences | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [url, setUrl] = useState("");
  useEffect(() => {
    const ac = new AbortController();
    api<Preferences>(office + "/own/preferences", { signal: ac.signal })
      .then(setData)
      .catch((e) => {
        if (!ac.signal.aborted) setError(errorMessage(e));
      });
    return () => ac.abort();
  }, []);
  async function save() {
    if (!data) return;
    setBusy(true);
    setError("");
    try {
      await api(office + "/own/preferences", post({ hidden: data.hidden }));
      setNotice("Sozlama saqlandi.");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function telegram() {
    setBusy(true);
    setError("");
    try {
      if (data?.telegramLinked) {
        await api(office + "/own/telegram-unlink", post({}));
        setData({ ...data, telegramLinked: false });
        setUrl("");
      } else {
        const d = await api<{ url: string }>(
          office + "/own/telegram-link",
          post({}),
        );
        setUrl(d.url);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="journal-personal">
      <div
        className={s.root}
        style={{ maxWidth: 680, margin: "32px auto", padding: 16 }}
      >
        <a href="/dashboard">← Kabinetga qaytish</a>
        <h1>Mening sozlamalarim</h1>
        <section className={s.card + " " + s.stack}>
          <h2>Maxfiylik</h2>
          {data ? (
            <>
              <label className={s.check}>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={data.hidden}
                  onChange={(e) =>
                    setData({ ...data, hidden: e.target.checked })
                  }
                />
                Tug‘ilgan kunimni yashirish
              </label>
              <p className={s.help}>
                Tug‘ilgan kuningiz ro‘yxatda ko‘rinmaydi va sizga tabrik
                yuborilmaydi.
              </p>
              {data.enforcedHidden && (
                <p className={s.warning}>
                  Maktab administratori ham tug‘ilgan kuningizni yashirgan.
                </p>
              )}
              <button disabled={busy} className={s.primary} onClick={save}>
                Saqlash
              </button>
            </>
          ) : (
            !error && <p>Yuklanmoqda…</p>
          )}
        </section>
        {data && (
          <section className={s.card + " " + s.stack}>
            <h2>Telegram</h2>
            <p className={s.help}>
              {!data.telegramReady
                ? "Ulanmagan. Maktab boti tayyor bo‘lgach ulash mumkin."
                : data.telegramLinked
                  ? "Shaxsiy Telegram hisobingiz ulangan."
                  : "Tabriklarni olish uchun shaxsiy Telegram hisobingizni ulang."}
            </p>
            <button disabled={busy || !data.telegramReady} onClick={telegram}>
              {data.telegramLinked ? "Telegramni uzish" : "Telegramni ulash"}
            </button>
            {url && (
              <a href={url} rel="noreferrer" target="_blank">
                Botni ochish · havola 15 daqiqa amal qiladi
              </a>
            )}
          </section>
        )}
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
        <a href="/account/password">Parolni almashtirish →</a>
      </div>
    </main>
  );
}
