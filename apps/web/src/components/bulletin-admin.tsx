"use client";
import { FormEvent, useEffect, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { api } from "@/lib/api";
import {
  Catalog,
  Rule,
  Settings,
  Template,
  date,
  labels,
  minute,
  monthNow,
  num,
  send,
  textError,
  time,
} from "@/lib/bulletin";
import {
  Badge,
  Empty,
  Mandatory,
  Metrics,
  Modal,
  Toggle,
} from "./bulletin-parts";
import s from "./bulletin.module.css";
export function Templates({
  catalog,
  onChanged,
}: {
  catalog: Catalog;
  onChanged: () => void;
}) {
  const [search, setSearch] = useState(""),
    [category, setCategory] = useState(""),
    [language, setLanguage] = useState("uz"),
    [type, setType] = useState(""),
    [editing, setEditing] = useState<Template | null | undefined>(undefined);
  const all = catalog.templates,
    items = all.filter(
      (t) =>
        (!category || t.category === category) &&
        t.language === language &&
        (!type || (type === "system" ? t.system : !t.system)) &&
        t.name.toLowerCase().includes(search.toLowerCase()),
    );
  return (
    <>
      <Metrics
        items={[
          { id: "total", label: "Shablonlar", value: all.length },
          {
            id: "system",
            label: "Tizim shablonlari",
            value: all.filter((t) => t.system).length,
            note: "tahrirlanadi, o‘chirilmaydi",
          },
          {
            id: "custom",
            label: "Qo‘lda yaratilgan",
            value: all.filter((t) => !t.system).length,
          },
          {
            id: "languages",
            label: "Tillar",
            value: new Set(all.map((t) => t.language)).size,
            note: "o‘zbek (lotin), rus",
          },
        ]}
      />
      <div className={s.filters}>
        <select
          aria-label="Shablon toifasi"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">Toifa</option>
          {Object.entries(labels).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          aria-label="Shablon tili"
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
        >
          <option value="uz">Til: o‘zbek</option>
          <option value="ru">Til: rus</option>
        </select>
        <select
          aria-label="Shablon turi"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="">Turi</option>
          <option value="system">Tizim</option>
          <option value="custom">Qo‘lda</option>
        </select>
        <input
          type="search"
          placeholder="Shablon nomi…"
          aria-label="Shablon qidirish"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <section className={s.panel}>
        <div className={s.panelHeading}>
          <h2>Shablonlar</h2>
          <button className={s.primary} onClick={() => setEditing(null)}>
            <Plus size={13} /> Shablon qo‘shish
          </button>
        </div>
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                {[
                  "Nomi",
                  "Toifa",
                  "Matn",
                  "O‘zgaruvchilar",
                  "Til",
                  "Turi",
                  "",
                ].map((t, i) => (
                  <th key={i}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((t) => (
                <tr key={t.id}>
                  <td>{t.name}</td>
                  <td>
                    <Badge category={t.category} />
                  </td>
                  <td>{t.body}</td>
                  <td>
                    <div className={s.variables}>
                      {[...new Set(t.body.match(/\{[^}]+\}/g))].map((v) => (
                        <code key={v}>{v}</code>
                      ))}
                    </div>
                  </td>
                  <td>{t.language}</td>
                  <td>
                    <Badge>{t.system ? "Tizim" : "Qo‘lda"}</Badge>
                  </td>
                  <td>
                    <button
                      className={s.iconButton}
                      disabled={t.editable === false}
                      onClick={() => setEditing(t)}
                      aria-label={t.name + " shablonini tahrirlash"}
                    >
                      <Pencil size={12} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!items.length && <Empty />}
        </div>
      </section>
      {editing !== undefined && (
        <TemplateEditor
          template={editing}
          catalog={catalog}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            onChanged();
          }}
        />
      )}
    </>
  );
}
function TemplateEditor({
  template,
  catalog,
  onClose,
  onSaved,
}: {
  template: Template | null;
  catalog: Catalog;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(template?.name ?? ""),
    [category, setCategory] = useState(
      template?.category ??
        (catalog.access.mode === "ACCOUNTANT" ? "FINANCE" : "GENERAL"),
    ),
    [language, setLanguage] = useState(template?.language ?? "uz"),
    [body, setBody] = useState(template?.body ?? ""),
    [reason, setReason] = useState(""),
    [history, setHistory] = useState<
      { version: number; name: string; body: string; createdAt: string }[]
    >([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!template) return;
    const c = new AbortController();
    api<typeof history>("/bulletin/templates/" + template.id + "/history", {
      signal: c.signal,
    })
      .then((h) => {
        if (!c.signal.aborted) setHistory(h);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(textError(e));
      });
    return () => c.abort();
  }, [template]);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await send("/bulletin/templates", {
        ...(template ? { id: template.id } : {}),
        name,
        category,
        language,
        body,
        version: template?.version ?? 0,
        reason,
      });
      onSaved();
    } catch (e) {
      setError(textError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={template ? "Shablonni tahrirlash" : "Yangi shablon"}
      subtitle={
        template?.system
          ? "Tizim shabloni (o‘chirilmaydi)"
          : "Shaxsiy yoki vakolatingizdagi maktab shabloni"
      }
      small
      onClose={onClose}
      busy={busy}
    >
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      <form onSubmit={save}>
        <div className={s.formGrid}>
          <label className={s.field}>
            <span>Nomi *</span>
            <input
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className={s.field}>
            <span>Toifa</span>
            <select
              disabled={template?.system}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {Object.entries(labels)
                .filter(([k]) =>
                  catalog.access.mode === "ACCOUNTANT"
                    ? k === "FINANCE"
                    : catalog.access.finance || k !== "FINANCE",
                )
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <div className={s.field}>
          <span>Til</span>
          <div className={s.chips}>
            {[
              ["uz", "O‘zbek (lotin)"],
              ["ru", "Rus"],
            ].map(([k, v]) => (
              <button
                type="button"
                key={k}
                className={s.chip}
                aria-pressed={language === k}
                onClick={() => setLanguage(k)}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
        <label className={s.field}>
          <span>Matn *</span>
          <textarea
            required
            rows={5}
            maxLength={4000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </label>
        <div className={s.variables}>
          {[
            "o‘quvchi",
            "sinf",
            "dars",
            "sana",
            ...(category === "FINANCE" ? ["qarz"] : []),
          ].map((v) => (
            <button
              type="button"
              key={v}
              className={s.iconButton}
              style={{ width: "auto" }}
              onClick={() => setBody((b) => b + "{" + v + "}")}
            >
              {"{" + v + "}"}
            </button>
          ))}
        </div>
        <p className={s.note}>
          Oldindan ko‘rish: {body.replace(/\{[^}]+\}/g, "[…]")}
          <br />
          <small>
            Haqiqiy qiymatlar xabar auditoriyasi tanlangach to‘ldiriladi.
          </small>
        </p>
        <label className={s.field} style={{ marginTop: 16 }}>
          <span>O‘zgartirish sababi *</span>
          <input
            required
            minLength={5}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {history.length > 0 && (
          <details>
            <summary>Tahrirlar tarixi ({history.length})</summary>
            {history.map((h) => (
              <div className={s.history} key={h.version}>
                <b>
                  v{h.version} · {h.name}
                </b>
                <small> · {date(h.createdAt, true)}</small>
                <p>{h.body}</p>
              </div>
            ))}
          </details>
        )}
        <footer className={s.modalFooter}>
          <span />
          <div className={s.actions}>
            <button type="button" onClick={onClose} disabled={busy}>
              Bekor qilish
            </button>
            <button className={s.primary} disabled={busy}>
              {busy ? "Saqlanmoqda…" : "Saqlash"}
            </button>
          </div>
        </footer>
      </form>
    </Modal>
  );
}
export function Automatic({
  catalog,
  revision,
  onChanged,
}: {
  catalog: Catalog;
  revision: number;
  onChanged: () => void;
}) {
  const [items, setItems] = useState<Rule[] | null>(null),
    [editing, setEditing] = useState<Rule | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    api<{ items: Rule[] }>("/bulletin/rules", { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) setItems(d.items);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(textError(e));
      });
    return () => c.abort();
  }, [revision]);
  async function change(rule: Rule) {
    if (busy) return;
    setBusy(true);
    try {
      await send("/bulletin/rules", {
        key: rule.key,
        enabled: rule.enabled,
        sms: rule.sms,
        quiet: rule.quiet,
        dailyLimit: rule.dailyLimit,
        ...(rule.templateId ? { templateId: rule.templateId } : {}),
        version: rule.version,
        reason: "Avtomatik xabar qoidasini o‘zgartirish",
      });
      setEditing(null);
      onChanged();
    } catch (e) {
      setError(textError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      <Metrics
        items={[
          {
            id: "enabled",
            label: "Faol qoidalar",
            value: items ? items.filter((r) => r.enabled).length : null,
            note: `/ ${items?.length ?? 11} ta hodisa`,
          },
          {
            id: "today",
            label: "Bugun avtomatik yuborilgan",
            value: items ? items.reduce((n, r) => n + (r.today ?? 0), 0) : null,
            note: "xabar",
          },
          {
            id: "quiet",
            label: "Tinch soatlar",
            value: null,
            note:
              time(catalog.settings.quietStart) +
              "–" +
              time(catalog.settings.quietEnd),
          },
          {
            id: "mandatory",
            label: "Majburiy xabarlar",
            value: 3,
            note: "ota-ona o‘chira olmaydi",
          },
        ]}
      />
      <section className={s.panel}>
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                {[
                  "Hodisa",
                  "Kimga",
                  "Kanal",
                  "Vaqt qoidasi",
                  "Limit",
                  "Bugun",
                  "Yoqiq",
                  "",
                ].map((v, i) => (
                  <th key={i}>{v}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items?.map((r) => (
                <tr key={r.key}>
                  <td>{r.name}</td>
                  <td>{r.audience}</td>
                  <td>Kabinet{r.sms ? " · SMS" : ""}</td>
                  <td>
                    {r.quiet ? "Tinch soatlardan tashqari" : "Hodisa bo‘yicha"}
                  </td>
                  <td>kuniga {r.dailyLimit}</td>
                  <td>{num(r.today ?? 0)}</td>
                  <td>
                    <Toggle
                      value={r.enabled}
                      disabled={!catalog.access.settings || busy}
                      label={r.name + "ni yoqish"}
                      onChange={() => change({ ...r, enabled: !r.enabled })}
                    />
                  </td>
                  <td>
                    <button
                      className={s.iconButton}
                      disabled={!catalog.access.settings}
                      onClick={() => setEditing(r)}
                      aria-label={r.name + " qoidasini tahrirlash"}
                    >
                      <Pencil size={12} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!items && <Empty>Qoidalar yuklanmoqda…</Empty>}
        </div>
      </section>
      {editing && (
        <Modal
          title="Avtomatik xabar qoidasi"
          subtitle={editing.name}
          small
          busy={busy}
          onClose={() => setEditing(null)}
        >
          <label className={s.settingRow}>
            Faol
            <Toggle
              value={editing.enabled}
              label="Qoida faol"
              onChange={() =>
                setEditing({ ...editing, enabled: !editing.enabled })
              }
            />
          </label>
          <label className={s.settingRow}>
            SMS (kabinetdan tashqari)
            <Toggle
              value={editing.sms}
              disabled={!catalog.smsReady}
              label="Qoida SMS kanali"
              onChange={() => setEditing({ ...editing, sms: !editing.sms })}
            />
          </label>
          <label className={s.settingRow}>
            Tinch soatlarga rioya qilish
            <Toggle
              value={editing.quiet}
              label="Tinch soatlar"
              onChange={() => setEditing({ ...editing, quiet: !editing.quiet })}
            />
          </label>
          <label className={s.field} style={{ marginTop: 16 }}>
            <span>Kunlik limit</span>
            <input
              type="number"
              min={1}
              max={20}
              value={editing.dailyLimit}
              onChange={(e) =>
                setEditing({ ...editing, dailyLimit: Number(e.target.value) })
              }
            />
          </label>
          <label className={s.field}>
            <span>Shablon</span>
            <select
              value={editing.templateId ?? ""}
              onChange={(e) =>
                setEditing({
                  ...editing,
                  templateId: e.target.value || undefined,
                })
              }
            >
              <option value="">Tizim shabloni</option>
              {catalog.templates
                .filter((t) => t.system && t.key === editing.key)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} · {t.language}
                  </option>
                ))}
            </select>
          </label>
          <p className={s.note}>
            Telegram bot hali ulanmagan. Majburiy va shoshilinch xabarlarda
            tinch soat istisnosi serverda qo‘llanadi.
          </p>
          <footer className={s.modalFooter}>
            <span />
            <button
              className={s.primary}
              disabled={busy}
              onClick={() => change(editing)}
            >
              Saqlash
            </button>
          </footer>
        </Modal>
      )}
    </>
  );
}
export function SettingsPanel({
  catalog,
  onChanged,
}: {
  catalog: Catalog;
  onChanged: () => void;
}) {
  const [draft, setDraft] = useState<Settings>(catalog.settings),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [budgetOpen, setBudgetOpen] = useState(false),
    [limit, setLimit] = useState(catalog.budget?.limit ?? 0);
  const [budgetMonth, setBudgetMonth] = useState(
      catalog.budget?.month ?? monthNow(),
    ),
    [currentBudget, setCurrentBudget] = useState<Catalog["budget"]>(null);
  useEffect(() => {
    if (!budgetOpen) return;
    const c = new AbortController();
    setCurrentBudget(null);
    api<NonNullable<Catalog["budget"]>>(
      "/bulletin/budget?" + new URLSearchParams({ month: budgetMonth }),
      { signal: c.signal },
    )
      .then((b) => {
        if (!c.signal.aborted) {
          setCurrentBudget(b);
          setLimit(b.limit);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(textError(e));
      });
    return () => c.abort();
  }, [budgetOpen, budgetMonth]);
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await send("/bulletin/settings", {
        quietStart: draft.quietStart,
        quietEnd: draft.quietEnd,
        dailyLimit: draft.dailyLimit,
        approvalThreshold: draft.approvalThreshold,
        dedupeMinutes: draft.dedupeMinutes,
        smsUnitPrice: draft.smsUnitPrice,
        version: draft.version,
        reason,
      });
      onChanged();
      setReason("");
    } catch (e) {
      setError(textError(e));
    } finally {
      setBusy(false);
    }
  }
  async function budget(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await send("/community/sms-budget", {
        month: budgetMonth,
        limit,
        version: currentBudget?.version ?? 0,
        reason,
      });
      setBudgetOpen(false);
      setReason("");
      onChanged();
    } catch (e) {
      setError(textError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <div className={`${s.grid} ${s.thirds}`}>
        <section className={s.panel}>
          <h3>Kanallar</h3>
          <div className={s.settingRow}>
            Kabinet<Badge status="PUBLISHED">faol · doim</Badge>
          </div>
          <div className={s.settingRow}>
            SMS
            <Badge status={catalog.smsReady ? "PUBLISHED" : "FAILED"}>
              {catalog.smsReady ? "ulangan" : "ulanmagan"}
            </Badge>
          </div>
          <p className={s.help}>
            Oylik SMS limiti: {num(catalog.budget?.limit ?? 0)} · Band:{" "}
            {num(catalog.budget?.reserved ?? 0)} segment. Bu provayderdagi pul
            balansi emas.
          </p>
          <button onClick={() => setBudgetOpen(true)}>
            SMS limitini sozlash
          </button>
          <div className={s.settingRow}>
            Telegram<Badge status="FAILED">bot ulanmagan</Badge>
          </div>
        </section>
        <section className={s.panel}>
          <h3>Telegram botni ulash</h3>
          <ol className={s.settingsHelp}>
            <li>Telegramda @BotFather orqali bot yaratiladi.</li>
            <li>Bot tokeni serverning maxfiy konfiguratsiyasiga kiritiladi.</li>
            <li>Ota-onalar telefon raqami orqali xavfsiz ulanadi.</li>
            <li>Ulangach, xabar avval Telegramga ketadi.</li>
          </ol>
          <input
            disabled
            type="password"
            aria-label="Bot tokeni"
            placeholder="Bot hali ulanmagan"
          />
          <p className={s.help}>
            Token brauzerda saqlanmaydi. Hozir bu kanal faol emas.
          </p>
        </section>
        <section className={s.panel}>
          <h3>Tinch soatlar va limit</h3>
          <div className={s.settingRow}>
            Tinch soatlar
            <span>
              {time(draft.quietStart)} – {time(draft.quietEnd)}
            </span>
          </div>
          <div className={s.settingRow}>
            Oddiy xabar limiti<span>kuniga {draft.dailyLimit} ta</span>
          </div>
          <div className={s.settingRow}>
            Tasdiq chegarasi<span>{draft.approvalThreshold} dan ortiq</span>
          </div>
          <div className={s.settingRow}>
            Takror bloki<span>{draft.dedupeMinutes} daqiqa</span>
          </div>
          <p className={s.help}>
            Shoshilinch va majburiy xabarlar tinch soatlarda ham ketadi.
          </p>
        </section>
      </div>
      <div className={`${s.grid} ${s.equal}`}>
        <section className={s.panel}>
          <h3>Majburiy xabarlar</h3>
          <p className={s.help}>Ota-ona kabinetda o‘chira olmaydi</p>
          {[
            "Qarz va to‘lov eslatmasi",
            "Jarima chegarasi (choraga yetdi)",
            "Shoshilinch e’lon va xabar",
          ].map((v) => (
            <div className={s.settingRow} key={v}>
              {v}
              <Mandatory />
            </div>
          ))}
        </section>
        <section className={s.panel}>
          <h3>Xabarlar turi</h3>
          <p className={s.note}>
            Bir tomonlama: ota-ona xabarga javob yoza olmaydi. Savol bo‘lsa,
            sinf rahbariga murojaat qiladi.
          </p>
          <div className={s.settingRow}>
            Til<span>O‘zbek (lotin), rus</span>
          </div>
          <div className={s.settingRow}>
            Matnda shaxsiy ma’lumot<span>minimal</span>
          </div>
        </section>
      </div>
      <section className={s.panel}>
        <h3>Qoidalarni o‘zgartirish · faqat direktor</h3>
        <form onSubmit={save}>
          <div className={s.formGrid}>
            <label className={s.field}>
              <span>Tinch soatlar boshlanishi</span>
              <input
                type="time"
                required
                value={time(draft.quietStart)}
                onChange={(e) =>
                  setDraft({ ...draft, quietStart: minute(e.target.value) })
                }
              />
            </label>
            <label className={s.field}>
              <span>Tugashi</span>
              <input
                type="time"
                required
                value={time(draft.quietEnd)}
                onChange={(e) =>
                  setDraft({ ...draft, quietEnd: minute(e.target.value) })
                }
              />
            </label>
            {(
              [
                ["dailyLimit", "Bir kishiga kunlik limit", 1, 20],
                ["approvalThreshold", "Tasdiq chegarasi", 1, 1000],
                ["dedupeMinutes", "Takror bloki (daqiqa)", 60, 1440],
              ] as const
            ).map(([key, label, min, max]) => (
              <label className={s.field} key={key}>
                <span>{label}</span>
                <input
                  required
                  type="number"
                  min={min}
                  max={max}
                  value={draft[key]}
                  onChange={(e) =>
                    setDraft({ ...draft, [key]: Number(e.target.value) })
                  }
                />
              </label>
            ))}
            <label className={s.field}>
              <span>1 SMS segment narxi (so‘m)</span>
              <input
                required
                inputMode="decimal"
                pattern="\d{1,8}(\.\d{1,2})?"
                value={draft.smsUnitPrice}
                onChange={(e) =>
                  setDraft({ ...draft, smsUnitPrice: e.target.value })
                }
              />
            </label>
          </div>
          <label className={s.field}>
            <span>O‘zgartirish sababi *</span>
            <input
              required
              minLength={5}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <button className={s.primary} disabled={busy}>
            {busy ? "Saqlanmoqda…" : "Sozlamalarni saqlash"}
          </button>
        </form>
      </section>
      {budgetOpen && (
        <Modal
          title="SMS segmentlar limiti"
          subtitle="Limit provayder balansini to‘ldirmaydi."
          small
          busy={busy}
          onClose={() => setBudgetOpen(false)}
        >
          <form onSubmit={budget}>
            <label className={s.field}>
              <span>Oy</span>
              <input
                type="month"
                required
                value={budgetMonth}
                onChange={(e) =>
                  e.target.value && setBudgetMonth(e.target.value)
                }
              />
            </label>
            <label className={s.field}>
              <span>Oylik segment limiti</span>
              <input
                required
                type="number"
                min={currentBudget?.reserved ?? 0}
                max={1000000}
                value={limit}
                onChange={(e) => setLimit(Number(e.target.value))}
              />
            </label>
            <label className={s.field}>
              <span>Sabab *</span>
              <input
                required
                minLength={5}
                maxLength={300}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <button className={s.primary} disabled={busy || !currentBudget}>
              Saqlash
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
