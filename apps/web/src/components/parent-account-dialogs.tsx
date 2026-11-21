"use client";
import { CSSProperties, useEffect, useRef, useState } from "react";
import { Download, KeyRound } from "lucide-react";
import { api } from "@/lib/api";
import { parentPost } from "@/lib/parents";
import { staffDownload } from "@/lib/staff-directory";
import { SchoolBrand, brandLogo, brandPalette, monogram } from "@/lib/branding";
import {
  ParentAccountAction,
  ParentAccountRow,
  ParentCardsChoice,
  ParentCardPackage,
  parentAccountError,
} from "@/lib/parent-accounts";
import { HubDialog } from "./staff-hub-dialogs";
import h from "./staff-hub.module.css";
import s from "./parent-credentials.module.css";
type Issue = {
  packageId: string;
  count: number;
  skipped: { id: string; name: string; reason: string }[];
};
export function ParentAccountDialog({
  action,
  onClose,
  onDone,
}: {
  action: ParentAccountAction;
  onClose: () => void;
  onDone: (cards: ParentCardsChoice) => void;
}) {
  const [rows, setRows] = useState<ParentAccountRow[] | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [reason, setReason] = useState(
      action.mode === "RESET"
        ? "Ota-ona yo‘qotgan kirish parolini tiklash"
        : "Ota-onalarga login va vaqtinchalik parol yaratish",
    ),
    [progress, setProgress] = useState({ done: 0, count: 0 }),
    [retry, setRetry] = useState(false);
  const held = useRef(false),
    autoStarted = useRef(false),
    live = useRef(true),
    queue = useRef<
      { requestKey: string; parents: { id: string; version: number }[] }[]
    >([]),
    index = useRef(0),
    result = useRef<ParentCardsChoice>({
      ids: [],
      packageIds: [],
      count: 0,
      skipped: 0,
    });
  const scope = action.ids.join(","),
    mode = action.mode;
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    const c = new AbortController();
    api<{ items: ParentAccountRow[] }>("/parent-access/preview", {
      ...parentPost({ ids: scope ? scope.split(",") : [] }),
      signal: c.signal,
    })
      .then((d) => {
        if (!c.signal.aborted) setRows(d.items);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(parentAccountError(e));
      });
    return () => c.abort();
  }, [scope]);
  const eligible =
    rows?.filter((r) => (mode === "RESET" ? r.resetAllowed : r.eligible)) ?? [];
  useEffect(()=>{
    if(mode==='ISSUE'&&rows&&!autoStarted.current){autoStarted.current=true;void submit()}
  },[rows,mode]);
  async function submit() {
    if (held.current) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      if (!queue.current.length) {
        if (!eligible.length) throw Error("Tanlovda mos hisob yo‘q.");
        queue.current = Array.from(
          { length: Math.ceil(eligible.length / 25) },
          (_, i) => ({
            requestKey: crypto.randomUUID(),
            parents: eligible
              .slice(i * 25, i * 25 + 25)
              .map((r) => ({ id: r.id, version: r.version })),
          }),
        );
        result.current.skipped = (rows?.length ?? 0) - eligible.length;
      }
      while (index.current < queue.current.length && live.current) {
        const b = queue.current[index.current],
          d = await api<Issue>(
            mode === "RESET"
              ? "/parent-access/password/reset"
              : "/parent-access/issue",
            parentPost({ ...b, mode, ...(mode==='RESET'?{reason}:{}) }),
          );
        if (d.count) {
          result.current.packageIds!.push(d.packageId);
          result.current.ids.push(
            ...b.parents
              .filter((p) => !d.skipped.some((skipped) => skipped.id === p.id))
              .map((p) => p.id),
          );
        }
        result.current.count! += d.count;
        result.current.skipped! += d.skipped.length;
        index.current++;
        if (live.current)
          setProgress((p) => ({
            done: p.done + b.parents.length,
            count: result.current.count!,
          }));
      }
      if (live.current) onDone(result.current);
    } catch (e) {
      if (live.current) {
        setError(parentAccountError(e));
        setRetry(queue.current.length > 0);
      }
    } finally {
      held.current = false;
      if (live.current) setBusy(false);
    }
  }
  if(mode==='ISSUE')return <HubDialog title="Login yaratish" busy={busy} onClose={onClose}>
    {error?<><p className={h.error} role="alert">{error}</p><button disabled={busy||!eligible.length} onClick={()=>void submit()}>Qayta urinish</button></>:<p role="status">Ota-onalar uchun login/parol yaratilmoqda… {progress.done>0?`${progress.done} / ${eligible.length}`:''}</p>}
  </HubDialog>;
  return (
    <HubDialog
      title={mode === "RESET" ? "Parolni tiklash" : "Login yaratish"}
      subtitle={
        mode === "RESET"
          ? rows?.[0]?.name
          : action.ids.length
            ? "Tanlangan ota-onalar uchun hisoblar"
            : "Hisobi yo‘q barcha ota-onalar uchun"
      }
      busy={busy}
      onClose={onClose}
    >
      <form
        className={`${h.stack} ${s.compact}`}
        aria-busy={busy}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {!rows ? (
          <p role="status">Ota-onalar tekshirilmoqda…</p>
        ) : (
          <>
            <div className={h.notice}>
              <strong>
                {eligible.length} ta{" "}
                {mode === "RESET" ? "hisob tiklanadi" : "login yaratiladi"}
              </strong>
              {rows.length > eligible.length && (
                <p>
                  {rows.length - eligible.length} ta yozuv o‘tkaziladi: hisob
                  mavjud, bloklangan yoki faol farzand bog‘lanmagan.
                </p>
              )}
            </div>
            <div className={s.dialogList}>
              {rows.slice(0, 6).map((r) => (
                <div key={r.id}>
                  <span>
                    {r.name} <small>· {r.guardianNo}</small>
                  </span>
                  <small>
                    {(mode === "RESET" ? r.resetAllowed : r.eligible)
                      ? "Tayyor"
                      : r.reason || "Tiklashga ruxsat yo‘q"}
                  </small>
                </div>
              ))}
              {rows.length > 6 && (
                <small>Yana {rows.length - 6} ta ota-ona</small>
              )}
            </div>
          </>
        )}
        <p className={h.help}>
          {mode === "RESET"
            ? "Eski parol, sessiyalar va takliflar bekor qilinadi. Yangi vaqtinchalik parol bilan kiradi."
            : "Har bir ota-onaga alohida login va tasodifiy vaqtinchalik parol beriladi. Ishlayotgan hisoblar saqlanadi."}{" "}
          Kartalar keyingi oynada chop etish uchun tayyorlanadi.
        </p>
        <label>
          Amal sababi
          <input
            value={reason}
            minLength={5}
            maxLength={300}
            required
            disabled={busy || retry}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {progress.done > 0 && (
          <div role="status">
            <progress max={eligible.length} value={progress.done} />
            <p>
              {progress.done} / {eligible.length} · {progress.count} ta karta
              yaratildi
            </p>
          </div>
        )}
        {error && (
          <p className={h.error} role="alert">
            {error}
          </p>
        )}
        <footer className={h.actions}>
          <button type="button" disabled={busy} onClick={onClose}>
            Bekor qilish
          </button>
          <button
            className={h.primary}
            disabled={busy || !eligible.length || reason.trim().length < 5}
          >
            <KeyRound size={14} />
            {busy
              ? "Yaratilmoqda…"
              : retry
                ? "Davom ettirish"
                : mode === "RESET"
                  ? "Yangi parol yaratish"
                  : "Login yaratish"}
          </button>
        </footer>
      </form>
    </HubDialog>
  );
}
export function ParentCardsDialog({
  choice,
  onClose,
}: {
  choice: ParentCardsChoice;
  onClose: () => void;
}) {
  const [packages, setPackages] = useState<ParentCardPackage[] | null>(null),
    [rows, setRows] = useState<ParentAccountRow[]>([]),
    [school, setSchool] = useState<SchoolBrand | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const scope = choice.ids.join(",");
  const held = useRef(false), autoStarted = useRef(false);
  useEffect(() => {
    const c = new AbortController(),
      body = parentPost({ ids: scope ? scope.split(",") : [] });
    api<{ items: ParentCardPackage[] }>("/parent-access/packages/list", {
      ...body,
      signal: c.signal,
    })
      .then((d) => {
        if (!c.signal.aborted)
          setPackages(
            choice.packageIds
              ? d.items.filter((p) => choice.packageIds!.includes(p.id))
              : d.items,
          );
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(parentAccountError(e));
      });
    api<{ items: ParentAccountRow[] }>("/parent-access/preview", {
      ...body,
      signal: c.signal,
    })
      .then((d) => {
        if (!c.signal.aborted)
          setRows(d.items.filter((r) => r.accountState === "PENDING"));
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(parentAccountError(e));
      });
    api<SchoolBrand>("/branding", { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) setSchool(d);
      })
      .catch(() => {});
    return () => c.abort();
  }, [scope, choice.packageIds]);
  async function download() {
    if (held.current || !packages?.length) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      await staffDownload(
        "/parent-access/packages/export",
        "ota-ona-kirish-kartalari.pdf",
        {
          packageIds: packages.map((p) => p.id),
          ids: choice.ids,
          reason: "Ota-ona login kartalarini chop etib shaxsan tarqatish",
        },
      );
    } catch (e) {
      setError(parentAccountError(e));
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  useEffect(()=>{
    if(choice.count===undefined&&packages?.length&&!autoStarted.current){autoStarted.current=true;void download()}
  },[packages,choice.count]);
  const palette = school
    ? brandPalette(
        school.color,
        school.menuTheme,
        school.menuBackground,
        school.menuActiveColor,
        school.buttonColor,
        school.logoBackground,
      )
    : null;
  return (
    <HubDialog
      title="Login kartalari"
      subtitle={
        choice.count !== undefined
          ? `${choice.count} ta hisob tayyor · ${choice.skipped ?? 0} ta o‘tkazildi`
          : "Chop etish uchun tayyor kartalar"
      }
      busy={busy}
      onClose={onClose}
    >
      <div className={`${h.stack} ${s.compact}`}>
        <section className={h.notice}>
          <strong>A4 ga 6 tadan · kesib tarqatish uchun</strong>
          <p>
            Kartalar 24 soat ichida olinadi. Birinchi kirishda ota-ona parolini
            almashtiradi.
          </p>
        </section>
        {!packages ? (
          <p role="status">Kartalar tekshirilmoqda…</p>
        ) : !packages.length ? (
          <p className={h.warning}>
            Bu tanlov uchun amaldagi karta paketi yo‘q. Avval login yarating
            yoki yo‘qolgan parolni tiklang.
          </p>
        ) : (
          <>
            <div
              className={s.cardSamples}
              style={
                palette
                  ? ({
                      "--card-brand": palette.menu,
                      "--card-brand-ink": palette.menuInk,
                      "--card-accent": palette.active,
                      "--card-accent-ink": palette.activeInk,
                    } as CSSProperties)
                  : undefined
              }
            >
              {rows.slice(0, 2).map((r) => (
                <article key={r.id} className={h.loginCard}>
                  <div className={h.brand}>
                    {school?.hasSquare ? (
                      <img src={brandLogo(school)} alt="Maktab logosi" />
                    ) : (
                      <b>
                        {school
                          ? monogram(school.shortName || school.name)
                          : "M"}
                      </b>
                    )}
                    <span>
                      {school?.shortName || school?.name || "Kirish kartasi"}
                    </span>
                  </div>
                  <div className={h.credentialBody}>
                    <strong>{r.name}</strong>
                    <small>Ota-ona / vasiy · {r.guardianNo}</small>
                    <div className={h.credentialLine}>
                      <span>Login</span>
                      <code>{r.login}</code>
                    </div>
                    <div className={h.credentialLine}>
                      <span>Vaqtinchalik parol</span>
                      <strong>••••••••••••••</strong>
                    </div>
                    <small>Parol va kirish QR kodi chop etiladigan PDFda</small>
                  </div>
                </article>
              ))}
            </div>
            <p className={h.help}>
              PDFda faqat amaldagi vaqtinchalik parollar chiqadi. Shaxsiy parol
              o‘rnatilgan hisob uchun eski karta qayta berilmaydi.
            </p>
          </>
        )}
        {error && (
          <p className={h.error} role="alert">
            {error}
          </p>
        )}
        <footer className={h.actions}>
          <button disabled={busy} onClick={onClose}>
            Yopish
          </button>
          <button
            className={h.primary}
            disabled={busy || !packages?.length}
            onClick={() => void download()}
          >
            <Download size={14} />
            {busy ? "Tayyorlanmoqda…" : "PDF yuklab olish"}
          </button>
        </footer>
      </div>
    </HubDialog>
  );
}
