"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";
import { Modal } from "./bulletin-parts";
import { errorText, when } from "@/lib/security-studio";
import s from "./security.module.css";
type Challenge = {
  challengeId: string;
  label: string;
  mfa: boolean;
  expiresAt: string;
  resolve: (id: string) => void;
  reject: (e: Error) => void;
};
export function SecurityShell() {
  const [reasons, setReasons] = useState<
      { resolve: (v: string) => void; reject: (e: Error) => void }[]
    >([]),
    [reason, setReason] = useState("");
  const path = usePathname(),
    [queue, setQueue] = useState<Challenge[]>([]),
    [code, setCode] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [name, setName] = useState(""),
    [stamp, setStamp] = useState(""),
    pending = useRef(new Map<string, Promise<string>>()),
    activity = useRef(Date.now()),
    live = useRef(true),
    challenge = queue[0];
  useEffect(() => {
    live.current = true;
    const original = window.fetch.bind(window);
    const active = (e: Event) => {
      if (e.isTrusted) activity.current = Date.now();
    };
    for (const type of ["pointerdown", "keydown", "scroll", "focus"])
      window.addEventListener(type, active, { passive: true });
    window.fetch = async (input, init) => {
      const url = new URL(
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.href
              : input.url,
          location.origin,
        ),
        isApi =
          url.origin === location.origin && url.pathname.startsWith("/api/");
      let options = init;
      if (
        isApi &&
        (init?.method ?? (input instanceof Request ? input.method : "GET")) ===
          "GET" &&
        Date.now() - activity.current > 60000
      ) {
        const headers = new Headers(
          init?.headers ??
            (input instanceof Request ? input.headers : undefined),
        );
        headers.set("x-background-refresh", "1");
        options = { ...init, headers };
      }
      const clone = input instanceof Request ? input.clone() : input;
      const response = await original(input, options);
      if (isApi && url.pathname === "/api/auth/me" && response.ok)
        void response
          .clone()
          .json()
          .then((u) => {
            if (live.current && typeof u.name === "string") setName(u.name);
          })
          .catch(() => {});
      if (
        !isApi ||
        url.pathname === "/api/security-studio/proof" ||
        response.status !== 403 ||
        !response.headers.get("content-type")?.includes("json")
      )
        return response;
      const data = await response
        .clone()
        .json()
        .catch(() => null);
      if (data?.code === "SECURITY_EXPORT_REASON_REQUIRED") {
        const why = await new Promise<string>((resolve, reject) =>
          setReasons((q) => [...q, { resolve, reject }]),
        );
        const h = new Headers(
          options?.headers ??
            (clone instanceof Request ? clone.headers : undefined),
        );
        h.set("x-security-reason", encodeURIComponent(why));
        return window.fetch(clone, { ...options, headers: h });
      }
      if (
        data?.code !== "SECURITY_STEP_UP_REQUIRED" ||
        !data.detail?.challengeId
      )
        return response;
      let promise = pending.current.get(data.detail.challengeId);
      if (!promise) {
        promise = new Promise<string>((resolve, reject) => {
          setQueue((q) => [...q, { ...data.detail, resolve, reject }]);
        });
        pending.current.set(data.detail.challengeId, promise);
        void promise
          .finally(() => pending.current.delete(data.detail.challengeId))
          .catch(() => {});
      }
      const proofId = await promise;
      if (options?.signal?.aborted)
        throw new DOMException("Aborted", "AbortError");
      const headers = new Headers(
        options?.headers ??
          (clone instanceof Request ? clone.headers : undefined),
      );
      headers.set("x-security-proof", proofId);
      return original(clone, { ...options, headers });
    };
    const timer = setInterval(
      () => setStamp(when(new Date().toISOString())),
      60000,
    );
    setStamp(when(new Date().toISOString()));
    return () => {
      live.current = false;
      window.fetch = original;
      clearInterval(timer);
      for (const type of ["pointerdown", "keydown", "scroll", "focus"])
        window.removeEventListener(type, active);
    };
  }, []);
  useEffect(() => {
    setCode("");
    setPassword("");
    setError("");
  }, [challenge?.challengeId]);
  function cancel() {
    challenge?.reject(new Error("Qayta tasdiq bekor qilindi."));
    setQueue((q) => q.slice(1));
  }
  return (
    <div className={s.root}>
      {reasons[0] && (
        <Modal
          title="Eksport"
          subtitle="Fayl suv belgisi va audit bilan beriladi"
          small
          onClose={() => {
            reasons[0].reject(new Error("Eksport bekor qilindi."));
            setReasons((q) => q.slice(1));
            setReason("");
          }}
        >
          <form
            className={s.form}
            onSubmit={(e) => {
              e.preventDefault();
              reasons[0].resolve(reason.trim());
              setReasons((q) => q.slice(1));
              setReason("");
            }}
          >
            <label>
              Sabab *
              <textarea
                autoFocus
                required
                minLength={5}
                maxLength={300}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <footer className={s.modalFoot}>
              <button className={s.primary} disabled={reason.trim().length < 5}>
                Davom etish
              </button>
            </footer>
          </form>
        </Modal>
      )}
      {name &&
        (/^\/dashboard\/(?:finance|reports\/finance)/.test(path) ||
          path === "/dashboard") && (
          <div className={s.watermark} aria-hidden="true">
            {name} · {stamp}
          </div>
        )}
      {challenge && (
        <Modal
          title="Qayta tasdiq"
          subtitle={challenge.label}
          small
          busy={busy}
          onClose={cancel}
        >
          <form
            className={s.form}
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                const result = await api<{ proofId: string }>(
                  "/security-studio/proof",
                  {
                    method: "POST",
                    body: JSON.stringify({
                      challengeId: challenge.challengeId,
                      ...(challenge.mfa ? { code } : { password }),
                    }),
                  },
                );
                challenge.resolve(result.proofId);
                setQueue((q) => q.slice(1));
                setCode("");
                setPassword("");
              } catch (e) {
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <p className={s.note}>
              {challenge.mfa
                ? "Autentifikator ilovangizdagi joriy kodni kiriting. SMS yuborilmaydi."
                : "Joriy parolingizni kiriting. Parol qayd etilmaydi."}
            </p>
            {challenge.mfa ? (
              <label>
                Autentifikator kodi
                <input
                  autoFocus
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                />
              </label>
            ) : (
              <label>
                Joriy parol
                <input
                  type="password"
                  autoFocus
                  autoComplete="current-password"
                  maxLength={128}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
            )}
            <small>
              Kod shu amal va sessiya uchun. 5 daqiqa amal qiladi, 3 urinish.
            </small>
            {error && (
              <p className={s.error} role="alert">
                {error}
              </p>
            )}
            <footer className={s.modalFoot}>
              <button type="button" onClick={cancel} disabled={busy}>
                Bekor qilish
              </button>
              <button className={s.primary} disabled={busy}>
                {busy ? "Tekshirilmoqda…" : "Tasdiqlash"}
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </div>
  );
}
