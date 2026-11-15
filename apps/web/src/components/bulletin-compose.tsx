"use client";
import { FormEvent, useRef, useState } from "react";
import { api } from "@/lib/api";
import {
  Catalog,
  Detail,
  Kind,
  Preview,
  Write,
  date,
  iso,
  labels,
  local,
  num,
  send,
  textError,
} from "@/lib/bulletin";
import { Badge, Banner, Modal, SafeText } from "./bulletin-parts";
import s from "./bulletin.module.css";
import tp from "./teacher-pages.module.css";
const messageCats = [
  "ATTENDANCE",
  "GRADES",
  "DISCIPLINE",
  "FINANCE",
  "GENERAL",
  "URGENT",
];
const announcementCats = [
  "GENERAL",
  "HOLIDAY",
  "EVENT",
  "PARENTS_MEETING",
  "EXAM",
  "URGENT",
];
export function Compose({
  kind,
  catalog,
  detail,
  onClose,
  onSaved,
  initial,
}: {
  kind: Kind;
  catalog: Catalog;
  detail?: Detail;
  onClose: () => void;
  onSaved: () => void;
  initial?: Partial<Write>;
}) {
  const [draft, setDraft] = useState<Write>(() =>
    detail
      ? { ...detail.input, key: crypto.randomUUID(), fingerprint: undefined }
      : {
          key: crypto.randomUUID(),
          kind,
          category:
            catalog.access.mode === "ACCOUNTANT" ? "FINANCE" : "GENERAL",
          title: "",
          body: "",
          selector: {
            profileKind: "GUARDIAN",
            classIds: [],
            groupIds: [],
            ids: [],
          },
          sms: false,
          telegram: false,
          publishAt: new Date().toISOString(),
          ...(kind === "ANNOUNCEMENT"
            ? { expiresAt: new Date(Date.now() + 7 * 86400000).toISOString() }
            : {}),
          pinned: false,
          banner: false,
          requireAck: false,
          version: 0,
          ...initial,
        },
  );
  const [preview, setPreview] = useState<Preview | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [scheduled, setScheduled] = useState(
      !!detail && new Date(detail.input.publishAt) > new Date(),
    ),
    [search, setSearch] = useState(""),
    [contacts, setContacts] = useState<
      { id: string; name: string; students: string; withoutPhone: boolean }[]
    >([]),
    [manual, setManual] = useState(false),
    [filename, setFilename] = useState(
      detail?.post.attachmentId ? "Saqlangan ilova" : "",
    ),
    [persisted, setPersisted] = useState<{
      id: string;
      version: number;
    } | null>(null);
  const [editId, setEditId] = useState(detail?.post.id);
  async function resumeDraft() {
    if (!persisted || busy) return;
    setBusy(true);
    try {
      const d = await api<Detail>("/bulletin/posts/" + persisted.id);
      setDraft({
        ...d.input,
        key: crypto.randomUUID(),
        fingerprint: undefined,
      });
      setEditId(persisted.id);
      setPersisted(null);
      setPreview(null);
      setError("");
    } catch (e) {
      setError(textError(e));
    } finally {
      setBusy(false);
    }
  }
  const decisionKey = useRef(crypto.randomUUID()),
    form = useRef<HTMLFormElement>(null);
  function patch(next: Partial<Write>) {
    if (busy || persisted) return;
    setDraft((p) => ({ ...p, ...next }));
    setPreview(null);
    setError("");
  }
  function select(next: Partial<Write["selector"]>) {
    patch({ selector: { ...draft.selector, ...next } });
  }
  async function makePreview(e?: FormEvent) {
    e?.preventDefault();
    if (busy || !form.current?.reportValidity()) return;
    setBusy(true);
    setError("");
    try {
      const b = {
        ...draft,
        publishAt: scheduled ? draft.publishAt : new Date().toISOString(),
      };
      const p = await send<Preview>(
        editId ? `/bulletin/posts/${editId}/preview` : "/bulletin/preview",
        b,
      );
      setDraft(b);
      setPreview(p);
    } catch (e) {
      setError(textError(e));
    } finally {
      setBusy(false);
    }
  }
  async function finish(publish: boolean) {
    if (busy || !preview) return;
    setBusy(true);
    setError("");
    try {
      let saved = persisted;
      if (!saved) {
        saved = await send<{ id: string; version: number }>(
          editId ? `/bulletin/posts/${editId}/edit` : "/bulletin/posts",
          { ...draft, fingerprint: preview.fingerprint },
        );
        setPersisted(saved);
      }
      if (publish) {
        const ready = await send<Preview>(
          `/bulletin/posts/${saved.id}/ready`,
          {},
        );
        await send(`/bulletin/posts/${saved.id}/submit`, {
          key: decisionKey.current,
          version: saved.version,
          reason: "Oldindan ko‘rilgan auditoriya va mazmun bilan yuborish",
          fingerprint: ready.fingerprint,
        });
      }
      onSaved();
    } catch (e) {
      setError(textError(e));
    } finally {
      setBusy(false);
    }
  }
  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const data = new FormData();
      data.append("file", file);
      const f = await api<{ id: string; name: string }>(
        "/bulletin/attachments",
        { method: "POST", body: data },
      );
      setDraft((d) => ({ ...d, attachmentId: f.id }));
      setFilename(f.name);
      setPreview(null);
    } catch (e) {
      setError(textError(e));
    } finally {
      setBusy(false);
    }
  }
  async function find() {
    setBusy(true);
    setError("");
    try {
      const d = await send<{ items: typeof contacts }>("/bulletin/contacts", {
        ...draft.selector,
        ids: [],
        category: draft.category,
        search,
        page: 1,
      });
      setContacts(d.items);
    } catch (e) {
      setError(textError(e));
    } finally {
      setBusy(false);
    }
  }
  const ann = kind === "ANNOUNCEMENT",
    cats = (ann ? announcementCats : messageCats).filter((c) =>
      catalog.access.mode === "ACCOUNTANT"
        ? c === "FINANCE"
        : catalog.access.finance || c !== "FINANCE",
    ),
    first = preview?.preview[0];
  if (catalog.access.mode === "TEACHER" && !ann)
    return (
      <Modal
        className={tp.composeDialog}
        title={detail ? "Xabarni tahrirlash" : "Yangi xabar"}
        subtitle="Bir tomonlama · faqat o‘z guruhlaringiz ota-onalariga"
        small
        busy={busy}
        onClose={onClose}
      >
        <div className={tp.page}>
          {error && (
            <p className={tp.error} role="alert">
              {error}
            </p>
          )}
          {persisted && (
            <p className={tp.notice}>
              Qoralama saqlandi. Yuborish holatini tekshiring yoki tahrirlashni
              davom ettiring.{" "}
              <button
                className={tp.button}
                disabled={busy}
                onClick={() => void resumeDraft()}
              >
                Tahrirlash
              </button>
            </p>
          )}
          <form
            ref={form}
            onSubmit={makePreview}
            className={tp.stack}
            aria-busy={busy}
          >
            <fieldset
              disabled={busy || !!persisted}
              style={{
                border: 0,
                padding: 0,
                margin: 0,
                minWidth: 0,
                display: "grid",
                gap: 12,
              }}
            >
              <div>
                <label>Kimga *</label>
                <div className={tp.pillButtons} style={{ marginTop: 6 }}>
                  {catalog.classes.map((c) => (
                    <button
                      type="button"
                      className={tp.button}
                      key={c.id}
                      aria-pressed={draft.selector.classIds.includes(c.id)}
                      onClick={() =>
                        select({
                          ids: [],
                          classIds: draft.selector.classIds.includes(c.id)
                            ? draft.selector.classIds.filter(
                                (id) => id !== c.id,
                              )
                            : [...draft.selector.classIds, c.id],
                        })
                      }
                    >
                      {c.code}
                    </button>
                  ))}
                  {catalog.groups.map((g) => (
                    <button
                      type="button"
                      className={tp.button}
                      key={g.id}
                      aria-pressed={draft.selector.groupIds.includes(g.id)}
                      onClick={() =>
                        select({
                          ids: [],
                          groupIds: draft.selector.groupIds.includes(g.id)
                            ? draft.selector.groupIds.filter(
                                (id) => id !== g.id,
                              )
                            : [...draft.selector.groupIds, g.id],
                        })
                      }
                    >
                      {g.name}
                    </button>
                  ))}
                  {!!draft.selector.ids.length && (
                    <span className={tp.badge}>
                      Tanlangan o‘quvchi ota-onasiga
                    </span>
                  )}
                </div>
                <small className={tp.muted}>
                  Faqat sizga biriktirilgan sinf va guruhlar. Tanlov bo‘sh
                  bo‘lsa, ruxsatli barcha ota-onalar tekshiriladi.
                </small>
              </div>
              <div>
                <label>Toifa</label>
                <div className={tp.pillButtons} style={{ marginTop: 6 }}>
                  {["ATTENDANCE", "GRADES", "DISCIPLINE", "GENERAL"].map(
                    (c) => (
                      <button
                        key={c}
                        type="button"
                        className={tp.button}
                        aria-pressed={draft.category === c}
                        onClick={() =>
                          patch({ category: c, templateId: undefined })
                        }
                      >
                        {labels[c]}
                      </button>
                    ),
                  )}
                  <button type="button" disabled className={tp.button}>
                    Moliya · yopiq
                  </button>
                  <button type="button" disabled className={tp.button}>
                    Shoshilinch · yopiq
                  </button>
                </div>
              </div>
              <div>
                <label>Kanal</label>
                <div className={s.checks}>
                  <label className={s.check}>
                    <input
                      type="checkbox"
                      checked
                      disabled
                      aria-label="Kabinet · doim yuboriladi"
                    />
                    <span>
                      Kabinet<small>doim</small>
                    </span>
                  </label>
                  <label className={s.check}>
                    <input
                      type="checkbox"
                      checked={draft.sms}
                      disabled={!catalog.smsReady}
                      onChange={(e) => patch({ sms: e.target.checked })}
                    />
                    <span>
                      SMS
                      <small>
                        {catalog.smsReady ? "zaxira" : "provayder ulanmagan"}
                      </small>
                    </span>
                  </label>
                  <label className={s.check}>
                    <input type="checkbox" disabled />
                    <span>
                      Telegram<small>bot ulanmagan</small>
                    </span>
                  </label>
                </div>
              </div>
              <label className={tp.field}>
                Matn *{" "}
                <small className={tp.muted}>{draft.body.length} belgi</small>
                <textarea
                  required
                  minLength={5}
                  maxLength={4000}
                  rows={3}
                  value={draft.body}
                  onChange={(e) =>
                    patch({
                      body: e.target.value,
                      title:
                        detail?.input.title ||
                        initial?.title ||
                        e.target.value
                          .trim()
                          .replace(/\s+/g, " ")
                          .slice(0, 120),
                    })
                  }
                />
              </label>
            </fieldset>
            {preview && (
              <p className={tp.notice} role="status">
                Xulosa: {preview.summary.recipients} ta ota-ona. Kabinet:{" "}
                {preview.summary.platform}. SMS: {preview.summary.sms}, segment:{" "}
                {preview.summary.segments}. Telefoni yo‘q:{" "}
                {preview.summary.missingPhone}.{" "}
                {preview.summary.requiresApproval
                  ? "Zavuch yoki direktor tasdig‘i talab qilinadi."
                  : "Yuborishga tayyor."}{" "}
                {preview.summary.deferred > 0
                  ? preview.summary.deferred + " ta yetkazish keyinga suriladi."
                  : ""}
              </p>
            )}
            <p className={tp.notice + " " + tp.warning}>
              Moliya va shoshilinch xabarlar vakolatli xodim tomonidan
              yuboriladi. Qabul qiluvchi, kunlik limit va yuborish vaqti
              tekshiriladi.
            </p>
            <footer className={tp.footer}>
              <button
                type="button"
                className={tp.button}
                disabled={busy}
                onClick={onClose}
              >
                Bekor qilish
              </button>
              {preview ? (
                <>
                  <button
                    type="button"
                    className={tp.button}
                    disabled={busy}
                    onClick={() => void finish(false)}
                  >
                    Qoralama
                  </button>
                  <button
                    type="button"
                    className={tp.button + " " + tp.primary}
                    disabled={busy}
                    onClick={() => void finish(true)}
                  >
                    {busy ? "Yuborilmoqda…" : "Yuborish"}
                  </button>
                </>
              ) : (
                <button
                  className={tp.button + " " + tp.primary}
                  disabled={busy}
                >
                  {busy ? "Tekshirilmoqda…" : "Qabul qiluvchilarni tekshirish"}
                </button>
              )}
            </footer>
          </form>
        </div>
      </Modal>
    );
  return (
    <Modal
      title={
        detail
          ? ann
            ? "E’lonni tahrirlash"
            : "Xabarni tahrirlash"
          : ann
            ? "Yangi e’lon"
            : "Yangi xabar"
      }
      subtitle={
        ann
          ? "Kabinet lentasi va Bosh sahifada ko‘rinadi"
          : "Bir tomonlama: ota-ona javob yoza olmaydi"
      }
      onClose={onClose}
      busy={busy}
    >
      {error && (
        <p className={s.error} role="alert">
          {error}
          {persisted &&
            " Qoralama saqlandi; qayta urinish shu yozuv bilan davom etadi."}
        </p>
      )}
      {detail?.post.kind === "ANNOUNCEMENT" &&
        detail.post.state === "PUBLISHED" && (
          <p className={s.note}>
            Saqlanganda e’lon qoralamaga o‘tadi va qayta tasdiqlanadi. Eski matn
            tahrirlar tarixida qoladi.
          </p>
        )}
      {persisted && error && (
        <button type="button" disabled={busy} onClick={resumeDraft}>
          Qoralamani qayta tahrirlash
        </button>
      )}
      <form ref={form} onSubmit={makePreview}>
        <fieldset
          disabled={busy || !!persisted}
          style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
        >
          <div className={`${s.grid} ${s.equal}`}>
            <div>
              <label className={s.field}>
                <span>Sarlavha *</span>
                <input
                  required
                  maxLength={200}
                  value={draft.title}
                  onChange={(e) => patch({ title: e.target.value })}
                />
              </label>
              <div className={s.field}>
                <span>Kimga</span>
                <div className={s.chips}>
                  {[
                    ["GUARDIAN", "Ota-onalar"],
                    ["STUDENT", "O‘quvchilar"],
                    ["STAFF", "Xodimlar"],
                    ...(ann ? [["ALL", "Hamma"]] : []),
                  ]
                    .filter(
                      ([key]) =>
                        (catalog.access.mode !== "TEACHER" ||
                          key === "GUARDIAN") &&
                        (draft.category !== "FINANCE" || key === "GUARDIAN"),
                    )
                    .map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        className={s.chip}
                        aria-pressed={
                          draft.selector.profileKind === key && !manual
                        }
                        onClick={() => {
                          setManual(false);
                          select({ profileKind: key, ids: [] });
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  <button
                    type="button"
                    className={s.chip}
                    aria-pressed={manual}
                    onClick={() => setManual((v) => !v)}
                  >
                    Bitta odam / tanlash
                  </button>
                </div>
                {draft.selector.profileKind !== "STAFF" && (
                  <>
                    <div className={s.chips}>
                      {draft.selector.classIds.map((id) => (
                        <button
                          type="button"
                          className={s.chip}
                          aria-pressed
                          key={id}
                          onClick={() =>
                            select({
                              classIds: draft.selector.classIds.filter(
                                (v) => v !== id,
                              ),
                            })
                          }
                        >
                          {catalog.classes.find((c) => c.id === id)?.code} ×
                        </button>
                      ))}
                      <select
                        aria-label="Sinf qo‘shish"
                        value=""
                        onChange={(e) =>
                          e.target.value &&
                          select({
                            classIds: [
                              ...new Set([
                                ...draft.selector.classIds,
                                e.target.value,
                              ]),
                            ],
                          })
                        }
                      >
                        <option value="">+ Sinf</option>
                        {catalog.classes
                          .filter(
                            (c) => !draft.selector.classIds.includes(c.id),
                          )
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.code}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div className={s.formGrid}>
                      <select
                        aria-label="Parallel"
                        value={draft.selector.grade ?? ""}
                        onChange={(e) =>
                          select({
                            grade: e.target.value
                              ? Number(e.target.value)
                              : undefined,
                          })
                        }
                      >
                        <option value="">Parallel: hammasi</option>
                        {Array.from({ length: 11 }, (_, i) => (
                          <option key={i} value={i + 1}>
                            {i + 1}-sinf
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Bosqich"
                        value={draft.selector.stage ?? ""}
                        onChange={(e) =>
                          select({ stage: e.target.value || undefined })
                        }
                      >
                        <option value="">Bosqich: hammasi</option>
                        <option value="PRIMARY">Boshlang‘ich</option>
                        <option value="MIDDLE">O‘rta</option>
                        <option value="SENIOR">Yuqori</option>
                      </select>
                      <select
                        aria-label="Guruh"
                        value={draft.selector.groupIds[0] ?? ""}
                        onChange={(e) =>
                          select({
                            groupIds: e.target.value ? [e.target.value] : [],
                          })
                        }
                      >
                        <option value="">Sinf / daraja guruhi</option>
                        {catalog.groups.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Maxsus filtr"
                        value={draft.selector.smart ?? ""}
                        onChange={(e) =>
                          e.target.value === "DEBT"
                            ? patch({
                                category: "FINANCE",
                                templateId: undefined,
                                selector: {
                                  ...draft.selector,
                                  smart: "DEBT",
                                  profileKind: "GUARDIAN",
                                  ids: [],
                                },
                              })
                            : select({ smart: e.target.value || undefined })
                        }
                      >
                        <option value="">Filtr: hammasi</option>
                        {catalog.access.finance && (
                          <option value="DEBT">Qarzdorlar</option>
                        )}
                        <option value="ATTENDANCE">Muammoli davomat</option>
                        <option value="RISK">Xavf guruhi</option>
                      </select>
                    </div>
                  </>
                )}
                {manual && (
                  <div className={s.note}>
                    <div className={s.actions}>
                      <input
                        aria-label="Qabul qiluvchi ismi"
                        value={search}
                        maxLength={100}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Ismi bo‘yicha…"
                      />
                      <button type="button" onClick={find}>
                        Qidirish
                      </button>
                    </div>
                    <small>
                      Faqat joriy tanlov va vakolatingizdagi qabul qiluvchilar.
                    </small>
                    {contacts.map((p) => (
                      <label key={p.id} className={s.settingRow}>
                        <span>
                          {p.name}
                          <small>
                            {" "}
                            · {p.students}
                            {p.withoutPhone ? " · Telefon yo‘q" : ""}
                          </small>
                        </span>
                        <input
                          type="checkbox"
                          checked={draft.selector.ids.includes(p.id)}
                          onChange={(e) =>
                            select({
                              ids: e.target.checked
                                ? [...draft.selector.ids, p.id]
                                : draft.selector.ids.filter(
                                    (id) => id !== p.id,
                                  ),
                            })
                          }
                        />
                      </label>
                    ))}
                    <small>Tanlangan: {draft.selector.ids.length}</small>
                  </div>
                )}
              </div>
              <div className={s.field}>
                <span>Toifa</span>
                <div className={s.chips}>
                  {cats.map((c) => (
                    <button
                      type="button"
                      className={s.chip}
                      aria-pressed={draft.category === c}
                      key={c}
                      onClick={() =>
                        patch({
                          category: c,
                          templateId: undefined,
                          ...(c === "FINANCE"
                            ? {
                                selector: {
                                  ...draft.selector,
                                  profileKind: "GUARDIAN",
                                  ids: [],
                                },
                              }
                            : {}),
                        })
                      }
                    >
                      {labels[c]}
                    </button>
                  ))}
                </div>
              </div>
              <div className={s.field}>
                <span>{ann ? "Qayerda ko‘rinadi" : "Kanal"}</span>
                <div className={s.checks}>
                  <label className={s.check}>
                    <input type="checkbox" checked readOnly />
                    <span>
                      {ann ? "Kabinet lentasi" : "Kabinet"}
                      <small>doim</small>
                    </span>
                  </label>
                  {ann ? (
                    <label className={s.check}>
                      <input
                        type="checkbox"
                        checked={draft.banner}
                        onChange={(e) =>
                          patch({
                            banner: e.target.checked,
                            pinned: e.target.checked || draft.pinned,
                          })
                        }
                      />
                      <span>
                        Bosh sahifa banneri<small>faqat muhim</small>
                      </span>
                    </label>
                  ) : (
                    <label className={s.check}>
                      <input
                        type="checkbox"
                        checked={draft.sms}
                        disabled={!catalog.smsReady}
                        onChange={(e) => patch({ sms: e.target.checked })}
                      />
                      <span>
                        SMS
                        <small>
                          {catalog.smsReady ? "zaxira" : "provayder ulanmagan"}
                        </small>
                      </span>
                    </label>
                  )}
                  <label className={s.check}>
                    <input type="checkbox" disabled />
                    <span>
                      Telegram<small>bot ulanmagan</small>
                    </span>
                  </label>
                </div>
              </div>
              <label className={s.field}>
                <span>Shablon</span>
                <select
                  value={draft.templateId ?? ""}
                  onChange={(e) => {
                    const t = catalog.templates.find(
                      (t) => t.id === e.target.value,
                    );
                    patch({
                      templateId: t?.id,
                      ...(t ? { body: t.body } : {}),
                    });
                  }}
                >
                  <option value="">Shablonsiz yozish</option>
                  {catalog.templates
                    .filter((t) => t.category === draft.category)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} · {t.language}
                      </option>
                    ))}
                </select>
              </label>
              <label className={s.field}>
                <span>Matn *</span>
                {ann && (
                  <div className={s.actions}>
                    <button
                      type="button"
                      onClick={() =>
                        patch({ body: draft.body + " **qalin matn**" })
                      }
                    >
                      B
                    </button>
                    <button
                      type="button"
                      onClick={() => patch({ body: draft.body + "\n• " })}
                    >
                      • Ro‘yxat
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        patch({ body: draft.body + " [Havola](https://)" })
                      }
                    >
                      Havola
                    </button>
                  </div>
                )}
                <textarea
                  required
                  maxLength={4000}
                  rows={ann ? 5 : 4}
                  value={draft.body}
                  onChange={(e) => patch({ body: e.target.value })}
                />
                <small>
                  {draft.body.length} belgi · SMS segmentlari shaxsiy matn
                  bo‘yicha hisoblanadi.
                </small>
              </label>
              <div className={s.variables}>
                {[
                  "o‘quvchi",
                  "sinf",
                  "sana",
                  ...(draft.category === "FINANCE" ? ["qarz"] : []),
                ].map((v) => (
                  <button
                    type="button"
                    className={s.iconButton}
                    style={{ width: "auto" }}
                    key={v}
                    onClick={() => patch({ body: draft.body + "{" + v + "}" })}
                  >
                    {"{" + v + "}"}
                  </button>
                ))}
              </div>
              <div className={s.field}>
                <span>{ann ? "Muddati" : "Yuborish vaqti"} · Toshkent</span>
                {!ann && (
                  <div className={s.chips}>
                    <button
                      type="button"
                      className={s.chip}
                      aria-pressed={!scheduled}
                      onClick={() => {
                        setScheduled(false);
                        setPreview(null);
                      }}
                    >
                      Hozir
                    </button>
                    <button
                      type="button"
                      className={s.chip}
                      aria-pressed={scheduled}
                      onClick={() => {
                        setScheduled(true);
                        setPreview(null);
                      }}
                    >
                      Rejalashtirish
                    </button>
                  </div>
                )}
                <div className={s.formGrid}>
                  {(scheduled || ann) && (
                    <label>
                      Boshlanishi
                      <input
                        required
                        type="datetime-local"
                        value={local(draft.publishAt)}
                        onChange={(e) =>
                          e.target.value &&
                          patch({ publishAt: iso(e.target.value) })
                        }
                      />
                    </label>
                  )}
                  {ann && (
                    <label>
                      Tugashi
                      <input
                        required
                        type="datetime-local"
                        value={draft.expiresAt ? local(draft.expiresAt) : ""}
                        onChange={(e) =>
                          e.target.value &&
                          patch({ expiresAt: iso(e.target.value) })
                        }
                      />
                    </label>
                  )}
                  {ann && (
                    <label>
                      Tadbir sanasi
                      <input
                        type="datetime-local"
                        value={draft.eventAt ? local(draft.eventAt) : ""}
                        onChange={(e) =>
                          patch({
                            eventAt: e.target.value
                              ? iso(e.target.value)
                              : undefined,
                          })
                        }
                      />
                    </label>
                  )}
                </div>
              </div>
              {ann && (
                <div className={s.checks}>
                  <label className={s.check}>
                    <input
                      type="checkbox"
                      checked={draft.pinned}
                      onChange={(e) =>
                        patch({
                          pinned: e.target.checked,
                          banner: e.target.checked && draft.banner,
                        })
                      }
                    />
                    <span>Muhim (yuqoriga qadash)</span>
                  </label>
                  <label className={s.check}>
                    <input
                      type="checkbox"
                      checked={draft.requireAck}
                      onChange={(e) => patch({ requireAck: e.target.checked })}
                    />
                    <span>“O‘qidim” tasdig‘i talab qilinsin</span>
                  </label>
                </div>
              )}
              <label className={s.field} style={{ marginTop: 14 }}>
                <span>Rasm yoki fayl · ixtiyoriy</span>
                <input
                  className={s.upload}
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  onChange={(e) => upload(e.target.files?.[0])}
                />
                <small>
                  {filename ||
                    "PDF, PNG, JPEG, WebP · 2 MB gacha. Fayl yopiq saqlanadi."}
                </small>
              </label>
            </div>
            <aside className={s.preview}>
              <div className={s.field}>
                <span>Oldindan ko‘rish</span>
              </div>
              {ann ? (
                <>
                  <section className={s.panel}>
                    <small>KABINET LENTASIDA</small>
                    <p>
                      <Badge category={draft.category} />
                    </p>
                    <h3>{draft.title || "E’lon sarlavhasi"}</h3>
                    <SafeText text={first?.body ?? draft.body} />
                    {draft.requireAck && (
                      <span className={s.badge}>O‘qidim</span>
                    )}
                  </section>
                  {draft.banner && (
                    <>
                      <small>BOSH SAHIFADA BANNER</small>
                      <Banner
                        post={
                          draft.title
                            ? { title: draft.title, body: draft.body }
                            : null
                        }
                      />
                    </>
                  )}
                </>
              ) : (
                <div className={s.phones}>
                  <div className={s.phone}>
                    <small>Kabinet · Xabarlar</small>
                    <div className={s.bubble}>
                      <Badge category={draft.category} />
                      {draft.title && <strong>{draft.title}</strong>}
                      <p>
                        {first?.body ??
                          (draft.body || "Matnni yozing va oldindan ko‘ring.")}
                      </p>
                    </div>
                  </div>
                  <div className={s.phone}>
                    <small>SMS · Maktab</small>
                    <div className={s.bubble}>
                      {(draft.title ? draft.title + "\n" : "") +
                        (first?.body ?? (draft.body || "SMS ko‘rinishi"))}
                    </div>
                  </div>
                </div>
              )}
              {preview ? (
                <>
                  <p className={s.note}>
                    Xulosa:{" "}
                    <b>{num(preview.summary.recipients)} ta qabul qiluvchi</b>.
                    Kabinet: {num(preview.summary.platform)}. SMS:{" "}
                    {num(preview.summary.sms)} ta /{" "}
                    {num(preview.summary.segments)} segment. Telefoni yo‘q:{" "}
                    {num(preview.summary.missingPhone)} ta.
                    <br />
                    Taxminiy narx:{" "}
                    {preview.summary.estimatedCost == null
                      ? "SMS narxi sozlanmagan"
                      : num(preview.summary.estimatedCost) + " so‘m"}
                    .<br />
                    Yuborish: {date(preview.summary.firstAt, true)}.
                    {preview.summary.deferred > 0 &&
                      ` Kunlik limit sabab ${num(preview.summary.deferred)} ta keyinga suriladi.`}
                    {preview.summary.suppressed > 0 &&
                      ` Sozlama yoki takror blokiga ko‘ra ${num(preview.summary.suppressed)} ta yuborilmaydi.`}
                  </p>
                  <p className={`${s.note} ${s.success}`}>
                    {preview.summary.requiresApproval
                      ? "Zavuch yoki direktor tasdig‘i talab qilinadi."
                      : "Tasdiq chegarasidan kam qabul qiluvchi."}{" "}
                    Bir ota-onaning bir necha farzandi bo‘lsa, bitta xabar
                    ketadi.
                  </p>
                  {preview.missing.length > 0 && (
                    <details className={s.note}>
                      <summary>
                        Telefonsiz qabul qiluvchilar (
                        {preview.summary.missingPhone})
                      </summary>
                      {preview.missing.map((p, i) => (
                        <p key={i}>
                          {p.name} · {p.students}
                        </p>
                      ))}
                    </details>
                  )}
                  {preview.preview.length > 1 && (
                    <details className={s.note}>
                      <summary>
                        Shaxsiy matnlarni tekshirish ({preview.preview.length}{" "}
                        tagacha)
                      </summary>
                      {preview.preview.map((p, i) => (
                        <p key={i}>
                          <b>{p.name}</b> · {p.phone}
                          <br />
                          {p.body}
                        </p>
                      ))}
                    </details>
                  )}
                </>
              ) : (
                <p className={s.note}>
                  Yuborishdan oldin qabul qiluvchilar, shaxsiy matn, telefonlar
                  va xarajat serverda tekshiriladi.
                </p>
              )}
              <p className={s.help}>
                Telegram bot hali ulanmagan. Xabarga javob yozib bo‘lmaydi.
              </p>
            </aside>
          </div>
        </fieldset>
        <footer className={s.modalFooter}>
          <small>
            Yuborilgan xabar o‘chirilmaydi. Rejalashtirilganini yuborilishidan
            oldin bekor qilish mumkin.
          </small>
          <div className={s.actions}>
            <button type="button" disabled={busy} onClick={onClose}>
              Bekor qilish
            </button>
            {preview ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => finish(false)}
                >
                  Qoralama sifatida saqlash
                </button>
                <button
                  type="button"
                  className={s.primary}
                  disabled={busy}
                  onClick={() => finish(true)}
                >
                  {busy
                    ? "Bajarilmoqda…"
                    : preview.summary.requiresApproval &&
                        !catalog.access.approve
                      ? "Tasdiqqa yuborish"
                      : scheduled
                        ? "Rejalashtirish"
                        : "Yuborish"}
                </button>
              </>
            ) : (
              <button className={s.primary} disabled={busy}>
                {busy ? "Tekshirilmoqda…" : "Oldindan ko‘rish"}
              </button>
            )}
          </div>
        </footer>
      </form>
    </Modal>
  );
}
