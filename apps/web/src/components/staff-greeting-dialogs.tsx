"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import {
  office,
  BirthdayPerson,
  BirthdayPolicy,
  notificationStates,
} from "@/lib/staff-office";
import { errorMessage, post, shortDate } from "@/lib/staff-hub";
import { staffTypes } from "@/lib/staff-directory";
import { HubDialog } from "./staff-hub-dialogs";
import s from "./staff-hub.module.css";
import c from "./staff-office.module.css";
const localNow = () =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(new Date())
    .replace(" ", "T");
export function StaffGreetingDialog({
  initial,
  people,
  schoolName,
  smsReady,
  telegramReady,
  templates,
  onClose,
  onDone,
}: {
  initial: BirthdayPerson[];
  people: BirthdayPerson[];
  schoolName: string;
  smsReady: boolean;
  telegramReady: boolean;
  templates: Record<string, string>;
  onClose: () => void;
  onDone: () => void;
}) {
  const [ids, setIds] = useState(initial.map((p) => p.id)),
    [channel, setChannel] = useState("SMS"),
    [templateName, setTemplateName] = useState("SIMPLE"),
    [text, setText] = useState(templates.SIMPLE || ""),
    [when, setWhen] = useState("NOW"),
    [scheduled, setScheduled] = useState(localNow()),
    [more, setMore] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const held = useRef(false),
    key = useRef(crypto.randomUUID()),
    all = [...new Map([...initial, ...people].map((p) => [p.id, p])).values()],
    selected = all.filter((p) => ids.includes(p.id)),
    first = selected[0],
    preview = text
      .replaceAll("{ism}", first?.firstName || "Ism")
      .replaceAll("{maktab}", schoolName),
    ready =
      (channel === "TELEGRAM" || smsReady) &&
      (channel === "SMS" || telegramReady);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (held.current) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      await api(
        office + "/birthdays/greetings",
        post({
          ids,
          channel,
          template: text,
          requestKey: key.current,
          reason: "Xodimning tug‘ilgan kuni bilan tabriklash",
          ...(when === "NOW"
            ? {}
            : {
                scheduledLocal:
                  when === "EIGHT"
                    ? localNow().slice(0, 10) + "T08:00"
                    : scheduled,
              }),
        }),
      );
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
      title="Tabrik yuborish"
      subtitle="Tug‘ilgan kun bilan tabriklash"
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={submit} className={s.stack}>
        <fieldset disabled={busy}>
          <div className={c.greetingSplit}>
            <div className={s.stack}>
              <h3>Kimga</h3>
              <div className={c.recipientChips}>
                {selected.map((p) => (
                  <button
                    type="button"
                    key={p.id}
                    onClick={() => setIds(ids.filter((id) => id !== p.id))}
                    aria-label={p.name + "ni olib tashlash"}
                  >
                    {p.name} ×
                  </button>
                ))}
                <button type="button" onClick={() => setMore(!more)}>
                  + Yana xodim
                </button>
              </div>
              {more && (
                <div className={c.choosePeople}>
                  {all.map((p) => (
                    <label className={s.check} key={p.id}>
                      <input
                        type="checkbox"
                        checked={ids.includes(p.id)}
                        disabled={!ids.includes(p.id) && ids.length >= 100}
                        onChange={(e) =>
                          setIds(
                            e.target.checked
                              ? [...ids, p.id]
                              : ids.filter((id) => id !== p.id),
                          )
                        }
                      />
                      {p.name}
                    </label>
                  ))}
                </div>
              )}
              <p className={s.help}>
                {selected.length} xodim ·{" "}
                {selected.filter((p) => p.phone).length} tasida telefon ·{" "}
                {selected.filter((p) => p.hasTelegram).length} tasida Telegram
                ulangan
              </p>
              <h3>Kanal</h3>
              <div className={s.row}>
                {[
                  ["SMS", "SMS", smsReady],
                  ["TELEGRAM", "Telegram", telegramReady],
                  ["BOTH", "Ikkalasi", smsReady && telegramReady],
                ].map(([v, t, ok]) => (
                  <button
                    type="button"
                    key={String(v)}
                    disabled={!ok}
                    aria-pressed={channel === v}
                    className={channel === v ? s.dark : ""}
                    onClick={() => setChannel(String(v))}
                  >
                    {t}
                    {!ok ? " · Ulanmagan" : ""}
                  </button>
                ))}
              </div>
              <label>
                Shablon
                <select
                  value={templateName}
                  onChange={(e) => {
                    setTemplateName(e.target.value);
                    if (e.target.value !== "CUSTOM")
                      setText(templates[e.target.value]);
                  }}
                >
                  <option value="SIMPLE">Oddiy tabrik</option>
                  <option value="FORMAL">Rasmiy tabrik</option>
                  <option value="JUBILEE">Jubiley</option>
                  <option value="CUSTOM">O‘zim yozaman</option>
                </select>
              </label>
              <label>
                Matn
                <textarea
                  required
                  minLength={10}
                  maxLength={1000}
                  rows={7}
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    setTemplateName("CUSTOM");
                  }}
                />
              </label>
              <div className={s.between}>
                <small>O‘zgaruvchilar: {"{ism}, {maktab}"}</small>
                <small>{text.length} belgi</small>
              </div>
              <h3>Qachon</h3>
              <div className={s.row}>
                {[
                  ["NOW", "Hozir"],
                  ["EIGHT", "Bugun 08:00 ga"],
                  ["CUSTOM", "Boshqa vaqt"],
                ].map(([v, t]) => (
                  <button
                    type="button"
                    key={v}
                    className={when === v ? s.dark : ""}
                    onClick={() => setWhen(v)}
                  >
                    {t}
                  </button>
                ))}
              </div>
              {when === "CUSTOM" && (
                <label>
                  Yuborish vaqti · Toshkent
                  <input
                    type="datetime-local"
                    required
                    value={scheduled}
                    min={localNow()}
                    onChange={(e) => setScheduled(e.target.value)}
                  />
                </label>
              )}
              {when === "EIGHT" && localNow().slice(11) >= "08:00" && (
                <p className={s.warning}>
                  Bugungi 08:00 o‘tgan. Hozir yoki boshqa kelajak vaqtni
                  tanlang.
                </p>
              )}
            </div>
            <div className={s.stack}>
              <h3>Qabul qiluvchi ko‘radi</h3>
              <div className={c.phonePreview}>
                <p className={s.help} style={{ textAlign: "center" }}>
                  {schoolName}
                </p>
                <div className={c.messageBubble}>{preview}</div>
                <div className={c.phoneTime}>
                  {when === "NOW"
                    ? localNow().slice(11)
                    : when === "EIGHT"
                      ? "08:00"
                      : scheduled.slice(11)}
                </div>
              </div>
              <p className={s.warning}>
                Xabarda yosh yozilmaydi. Faqat ism va tabrik matni.
              </p>
              <p className={s.help}>
                SMS oylik limit asosida yuboriladi. Ulanmagan yoki telefoni yo‘q
                qabul qiluvchining holati tarixda ko‘rinadi.
              </p>
            </div>
          </div>
          {error && (
            <p className={s.error} role="alert">
              {error}
            </p>
          )}
        </fieldset>
        <footer>
          <span className={s.help} style={{ marginRight: "auto" }}>
            Tabrik yuborilganlar tarixida saqlanadi
          </span>
          <button type="button" onClick={onClose} disabled={busy}>
            Bekor qilish
          </button>
          <button
            className={s.primary}
            disabled={
              busy ||
              !ids.length ||
              !ready ||
              (when === "EIGHT" && localNow().slice(11) >= "08:00")
            }
          >
            {busy ? "Navbatga qo‘yilmoqda…" : "Tabrik yuborish"}
          </button>
        </footer>
      </form>
    </HubDialog>
  );
}
function Toggle({
  value,
  onChange,
  label,
  disabled = false,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      aria-label={label}
      className={c.switch}
      disabled={disabled}
      onClick={() => onChange(!value)}
    >
      <span />
    </button>
  );
}
export function StaffBirthdaySettings({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: () => void;
}) {
  const [data, setData] = useState<BirthdayPolicy | null>(null),
    [draft, setDraft] = useState<BirthdayPolicy | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const ctrl = new AbortController();
    api<BirthdayPolicy>(office + "/birthdays/settings", { signal: ctrl.signal })
      .then((d) => {
        setData(d);
        setDraft(d);
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(errorMessage(e));
      });
    return () => ctrl.abort();
  }, []);
  function change<K extends keyof BirthdayPolicy>(k: K, v: BirthdayPolicy[K]) {
    setDraft((d) => (d ? { ...d, [k]: v } : d));
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!draft || busy) return;
    setBusy(true);
    setError("");
    try {
      const {
        version,
        enabled,
        channel,
        minute,
        scope,
        staffTypes,
        template,
        jubileeEnabled,
        jubileeTemplate,
        skipHidden,
        retirementEnabled,
        retirementAge,
        blockOnLeave,
        passwordReminder,
      } = draft;
      await api(
        office + "/birthdays/settings",
        post({
          version,
          enabled,
          channel,
          minute,
          scope,
          staffTypes,
          template,
          jubileeEnabled,
          jubileeTemplate,
          skipHidden,
          retirementEnabled,
          retirementAge,
          blockOnLeave,
          passwordReminder,
        }),
      );
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <HubDialog
      title="Avtomatik tabrik"
      subtitle="Tug‘ilgan kunda tabrik o‘zi yuboriladi"
      onClose={onClose}
      busy={busy}
    >
      {!data || !draft ? (
        <p className={s.help}>{error || "Yuklanmoqda…"}</p>
      ) : (
        <form onSubmit={submit} className={s.stack}>
          <fieldset disabled={busy || !data.access.director}>
            <div className={c.policyRow}>
              <div>
                <h3>Avtomatik tabrikni yoqish</h3>
                <small>Standart holatda o‘chirilgan</small>
              </div>
              <Toggle
                label="Avtomatik tabrik"
                value={draft.enabled}
                onChange={(v) => change("enabled", v)}
              />
            </div>
            <div className={c.policyRow}>
              <h3>Kanal</h3>
              <div className={s.row}>
                {[
                  ["SMS", "SMS", data.smsReady],
                  ["TELEGRAM", "Telegram", data.telegramReady],
                  ["BOTH", "Ikkalasi", data.smsReady && data.telegramReady],
                ].map(([v, t, ok]) => (
                  <button
                    type="button"
                    key={String(v)}
                    disabled={!ok}
                    className={draft.channel === v ? s.dark : ""}
                    onClick={() => change("channel", String(v))}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <p className={s.help}>
              {!data.telegramReady &&
                "Telegram · Ulanmagan. Botni keyin ulash mumkin. "}
              {!data.smsReady && "SMS provayderi ulanmagan. "}
            </p>
            <div className={c.policyRow}>
              <div>
                <h3>Yuborish vaqti</h3>
                <small>Tug‘ilgan kuni · Toshkent vaqti</small>
              </div>
              <input
                aria-label="Yuborish vaqti"
                type="time"
                required
                value={
                  String(Math.floor(draft.minute / 60)).padStart(2, "0") +
                  ":" +
                  String(draft.minute % 60).padStart(2, "0")
                }
                onChange={(e) => {
                  const [h, m] = e.target.value.split(":").map(Number);
                  change("minute", h * 60 + m);
                }}
              />
            </div>
            <div className={c.policyRow}>
              <div>
                <h3>Kimlarga</h3>
                <small>Faqat faol xodimlar, ketganlar kirmaydi</small>
              </div>
              <select
                aria-label="Tabrik auditoriyasi"
                value={draft.scope}
                onChange={(e) => change("scope", e.target.value)}
              >
                <option value="ALL">Hamma xodim</option>
                <option value="TEACHERS">Faqat o‘qituvchilar</option>
                <option value="TYPES">Turi bo‘yicha</option>
              </select>
            </div>
            {draft.scope === "TYPES" && (
              <div className={c.policyTypes}>
                {Object.entries(staffTypes).map(([v, t]) => (
                  <label key={v} className={s.check}>
                    <input
                      type="checkbox"
                      checked={draft.staffTypes.includes(v)}
                      onChange={(e) =>
                        change(
                          "staffTypes",
                          e.target.checked
                            ? [...draft.staffTypes, v]
                            : draft.staffTypes.filter((x) => x !== v),
                        )
                      }
                    />
                    {t}
                  </label>
                ))}
              </div>
            )}
            <label>
              Oddiy tabrik shabloni
              <textarea
                required
                minLength={10}
                maxLength={1000}
                rows={3}
                value={draft.template}
                onChange={(e) => change("template", e.target.value)}
              />
            </label>
            <div className={c.policyRow}>
              <h3>Jubiley (30, 40, 50, 55, 60) uchun alohida shablon</h3>
              <Toggle
                value={draft.jubileeEnabled}
                label="Jubiley shabloni"
                onChange={(v) => change("jubileeEnabled", v)}
              />
            </div>
            {draft.jubileeEnabled && (
              <label>
                Jubiley matni
                <textarea
                  required
                  minLength={10}
                  maxLength={1000}
                  value={draft.jubileeTemplate}
                  onChange={(e) => change("jubileeTemplate", e.target.value)}
                />
              </label>
            )}
            <div className={c.policyRow}>
              <div>
                <h3>Kunini yashirgan xodimga yuborilmasin</h3>
                <small>Xodimning profil sozlamasi hisobga olinadi</small>
              </div>
              <span className={s.tag + " " + s.green}>Doim</span>
            </div>
            <div className={c.policyRow}>
              <h3>Xabarda yosh yozilmaydi</h3>
              <span className={s.tag + " " + s.green}>Doim</span>
            </div>
            <div className={c.policyRetire}>
              <div className={s.between}>
                <div>
                  <h3>Nafaqa yoshiga yaqinlar eslatmasi</h3>
                  <p className={s.help}>
                    Faqat admin ko‘radi. Yosh chegarasini siz belgilaysiz.
                  </p>
                </div>
                <Toggle
                  value={draft.retirementEnabled}
                  label="Nafaqa eslatmasi"
                  onChange={(v) => change("retirementEnabled", v)}
                />
              </div>
              <label style={{ marginTop: 12 }}>
                Yosh chegarasi
                <input
                  type="number"
                  min={18}
                  max={100}
                  required={draft.retirementEnabled}
                  disabled={!draft.retirementEnabled}
                  value={draft.retirementAge ?? ""}
                  placeholder="Kiriting"
                  onChange={(e) =>
                    change(
                      "retirementAge",
                      e.target.value ? Number(e.target.value) : null,
                    )
                  }
                />
              </label>
            </div>
            <div className={c.policyRow}>
              <div>
                <h3>Vaqtinchalik parol eslatmasi</h3>
                <small>1, 3, 6 va 7-kun · SMS</small>
              </div>
              <Toggle
                value={draft.passwordReminder}
                label="Parol eslatmasi"
                onChange={(v) => change("passwordReminder", v)}
              />
            </div>
            <div className={c.policyRow}>
              <div>
                <h3>Ta’tildagi xodimning hisobini bloklash</h3>
                <small>Keyingi holat o‘zgarishida qo‘llanadi</small>
              </div>
              <Toggle
                value={draft.blockOnLeave}
                label="Ta’tilda bloklash"
                onChange={(v) => change("blockOnLeave", v)}
              />
            </div>
          </fieldset>
          <h3>Yuborilgan tabriklar</h3>
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>Sana</th>
                  <th>Xodim</th>
                  <th>Kanal</th>
                  <th>Holat</th>
                </tr>
              </thead>
              <tbody>
                {data.history.map((row) => (
                  <tr key={row.id}>
                    <td>{shortDate(row.scheduledAt)}</td>
                    <td>{row.name}</td>
                    <td>{row.channel}</td>
                    <td>
                      <span
                        className={
                          s.tag +
                          " " +
                          (row.state === "ACCEPTED"
                            ? s.green
                            : row.state === "PENDING"
                              ? s.blue
                              : s.yellow)
                        }
                      >
                        {notificationStates[row.state] || row.state}
                      </span>
                    </td>
                  </tr>
                ))}
                {!data.history.length && (
                  <tr>
                    <td colSpan={4} className={s.empty}>
                      Hali tabrik yuborilmagan
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {error && (
            <p role="alert" className={s.error}>
              {error}
            </p>
          )}
          <footer>
            <button type="button" disabled={busy} onClick={onClose}>
              Bekor qilish
            </button>
            {data.access.director && (
              <button className={s.primary} disabled={busy}>
                {busy ? "Saqlanmoqda…" : "Saqlash"}
              </button>
            )}
          </footer>
        </form>
      )}
    </HubDialog>
  );
}
