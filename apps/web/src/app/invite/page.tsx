"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { post, errorText } from "@/lib/security-studio";
import s from "@/components/security.module.css";
export default function Invite() {
  const [token, setToken] = useState(""),
    [password, setPassword] = useState(""),
    [repeat, setRepeat] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false);
  useEffect(() => {
    const value = window.location.hash.slice(1);
    history.replaceState(null, "", location.pathname);
    if (/^[a-f0-9]{64}$/.test(value)) setToken(value);
    else setError("Taklif yaroqsiz. Maktabdan yangi taklif so‘rang.");
    return () => setToken("");
  }, []);
  return (
    <main className={`${s.root} ${s.login}`}>
      <section className={s.loginCard}>
        <h1>{done ? "Parol o‘rnatildi" : "Kirishni faollashtirish"}</h1>
        <p>Taklif bir martalik va 24 soat amal qiladi.</p>
        {done ? (
          <>
            <p className={s.note}>
              Endi telefon yoki login va parol bilan kiring. Roli talab qilsa,
              autentifikator ulanadi.
            </p>
            <a href="/login">Kirish sahifasiga o‘tish</a>
          </>
        ) : (
          <form
            className={s.form}
            onSubmit={async (e) => {
              e.preventDefault();
              if (password !== repeat) {
                setError("Parollar bir xil emas.");
                return;
              }
              setBusy(true);
              setError("");
              try {
                await post("/invites/accept", { token, password });
                setToken("");
                setPassword("");
                setRepeat("");
                setDone(true);
              } catch (e) {
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Yangi parol *
              <input
                type="password"
                required
                minLength={14}
                maxLength={128}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <label>
              Parolni takrorlang *
              <input
                type="password"
                required
                minLength={14}
                maxLength={128}
                autoComplete="new-password"
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
              />
            </label>
            <small>Kamida 14 belgi. Parolni boshqalarga bermang.</small>
            {error && (
              <p className={s.error} role="alert">
                {error}
              </p>
            )}
            <button className={s.primary} disabled={busy || !token}>
              {busy ? "Saqlanmoqda…" : "Parolni o‘rnatish"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
