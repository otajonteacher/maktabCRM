"use client";
import { useEffect, useState } from "react";
import { Plus, Pencil, Search, Link2 } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "./button";
import { Pagination, Reason, useAction } from "./student-controls";
import {
  Guardian,
  GuardianLink,
  Page,
  StudentDetail,
  relationshipNames,
  studentName,
} from "@/lib/students";
export function GuardianPanel({
  row,
  onSaved,
}: {
  row: StudentDetail;
  onSaved: () => Promise<void>;
}) {
  const [links, setLinks] = useState<Page<GuardianLink>>({
      items: [],
      total: 0,
      nextCursor: null,
    }),
    [cursors, setCursors] = useState<(string | null)[]>([null]),
    [q, setQ] = useState(""),
    [results, setResults] = useState<Guardian[]>([]),
    [selected, setSelected] = useState<Guardian | null>(null),
    [editing, setEditing] = useState<Guardian | null | undefined>(undefined),
    [relationship, setRelationship] = useState("MOTHER"),
    [primaryContact, setPrimary] = useState(false),
    [financialAccess, setFinancial] = useState(false),
    [notifications, setNotifications] = useState(false),
    [reason, setReason] = useState(""),
    [revoking, setRevoking] = useState<string | null>(null),
    [revokeReason, setRevokeReason] = useState(""),
    [error, setError] = useState("");
  const action = useAction();
  useEffect(() => {
    const controller = new AbortController();
    api<Page<GuardianLink>>(
      "/students/" +
        row.id +
        "/guardians?limit=25" +
        (cursors.at(-1) ? "&cursor=" + cursors.at(-1) : ""),
      { signal: controller.signal },
    )
      .then((value) => {
        if (!controller.signal.aborted) setLinks(value);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [row.id, cursors]);
  async function search() {
    const result = await api<Page<Guardian>>(
      "/guardians?active=true&limit=25&q=" + encodeURIComponent(q),
    );
    setResults(result.items);
  }
  return (
    <>
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      {action.error && (
        <p role="alert" className="alert error">
          {action.error}
        </p>
      )}
      <section>
        <h3>Ota-onalar / vasiylar</h3>
        <p className="muted student-note">
          Vasiy bir nechta farzandga bog‘lanishi mumkin. Har bir bog‘lanish va
          huquq direktor tomonidan alohida tasdiqlanadi.
        </p>
        <div className="guardian-list">
          {links.items.map((link) => (
            <article key={link.id} className="guardian-item">
              <div>
                <strong>{studentName(link.guardian)}</strong>
                <small>
                  {relationshipNames[link.relationship]} ·{" "}
                  {link.validTo
                    ? "Bog‘lanish bekor qilingan"
                    : link.primaryContact
                      ? "Asosiy aloqa"
                      : "Qo‘shimcha aloqa"}
                </small>
                <span>{link.guardian.phone || "Telefon ko‘rsatilmagan"}</span>
                <small>
                  Moliyaviy ko‘rish: {link.financialAccess ? "Ha" : "Yo‘q"} ·
                  Bildirishnoma: {link.notifications ? "Ha" : "Yo‘q"}
                </small>
              </div>
              <div className="staff-actions">
                <Button
                  secondary
                  disabled={action.busy}
                  onClick={() => setEditing(link.guardian)}
                >
                  <Pencil size={14} />
                  Kontaktni tahrirlash
                </Button>
                {!link.validTo && (
                  <Button
                    secondary
                    disabled={action.busy}
                    onClick={() => {
                      setRevoking(link.id);
                      setRevokeReason("");
                    }}
                  >
                    Bog‘lanishni bekor qilish
                  </Button>
                )}
              </div>
              {revoking === link.id && (
                <form
                  aria-busy={action.busy}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void action.run(async () => {
                      await api(
                        "/students/" +
                          row.id +
                          "/guardians/" +
                          link.id +
                          "/revoke",
                        {
                          method: "POST",
                          body: JSON.stringify({
                            version: row.version,
                            reason: revokeReason,
                          }),
                        },
                      );
                      await onSaved();
                    });
                  }}
                >
                  <Reason value={revokeReason} onChange={setRevokeReason} />
                  <div className="form-actions">
                    <Button
                      secondary
                      type="button"
                      disabled={action.busy}
                      onClick={() => setRevoking(null)}
                    >
                      Qaytish
                    </Button>
                    <Button disabled={action.busy}>
                      Bekor qilishni tasdiqlash
                    </Button>
                  </div>
                </form>
              )}
            </article>
          ))}
        </div>
        {!links.items.length && (
          <p className="empty">Vasiy hali bog‘lanmagan.</p>
        )}
        <Pagination
          total={links.total}
          count={links.items.length}
          index={cursors.length}
          busy={action.busy}
          previous={
            cursors.length > 1
              ? () => setCursors((v) => v.slice(0, -1))
              : undefined
          }
          next={
            links.nextCursor
              ? () => setCursors((v) => [...v, links.nextCursor])
              : undefined
          }
        />
      </section>
      {editing !== undefined ? (
        <section className="student-section">
          <h3>
            {editing ? "Vasiy kontaktini tahrirlash" : "Yangi vasiy kartasi"}
          </h3>
          <GuardianForm
            key={editing?.id || "new"}
            row={editing || undefined}
            onCancel={() => setEditing(undefined)}
            onSaved={async (value) => {
              setEditing(undefined);
              setSelected(value);
              if (editing) await onSaved();
            }}
          />
        </section>
      ) : (
        <section className="student-section">
          <div className="card-heading">
            <h3>Vasiyni bog‘lash</h3>
            <Button
              secondary
              disabled={action.busy}
              onClick={() => setEditing(null)}
            >
              <Plus size={16} />
              Vasiy qo‘shish
            </Button>
          </div>
          <form
            aria-busy={action.busy}
            className="guardian-search"
            onSubmit={(e) => {
              e.preventDefault();
              void action.run(search);
            }}
          >
            <label>
              Mavjud vasiyni qidirish
              <input
                maxLength={100}
                placeholder="Ism yoki familiya"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
            <Button secondary disabled={action.busy}>
              <Search size={16} />
              Qidirish
            </Button>
          </form>
          <div className="guardian-results">
            {results.map((g) => (
              <button
                key={g.id}
                className={selected?.id === g.id ? "selected" : ""}
                disabled={action.busy}
                onClick={() =>
                  void action.run(async () =>
                    setSelected(await api<Guardian>("/guardians/" + g.id)),
                  )
                }
              >
                {studentName(g)}
              </button>
            ))}
          </div>
          {selected && (
            <form
              aria-busy={action.busy}
              onSubmit={(e) => {
                e.preventDefault();
                void action.run(async () => {
                  await api("/students/" + row.id + "/guardians", {
                    method: "POST",
                    body: JSON.stringify({
                      version: row.version,
                      guardianId: selected.id,
                      relationship,
                      primaryContact,
                      financialAccess,
                      notifications,
                      reason,
                    }),
                  });
                  await onSaved();
                });
              }}
            >
              <p className="student-note">
                <strong>{studentName(selected)}</strong> ·{" "}
                {selected.phone || "Telefon ko‘rsatilmagan"}
              </p>
              <fieldset disabled={action.busy} className="student-fields">
                <label>
                  Qarindoshlik
                  <select
                    aria-label="Qarindoshlik"
                    value={relationship}
                    onChange={(e) => setRelationship(e.target.value)}
                  >
                    {Object.entries(relationshipNames).map(([key, name]) => (
                      <option key={key} value={key}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="guardian-permissions">
                  <label>
                    <input
                      type="checkbox"
                      checked={primaryContact}
                      onChange={(e) => setPrimary(e.target.checked)}
                    />
                    Asosiy aloqa
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={financialAccess}
                      onChange={(e) => setFinancial(e.target.checked)}
                    />
                    Moliyaviy ma’lumotlarni ko‘rish huquqi
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={notifications}
                      onChange={(e) => setNotifications(e.target.checked)}
                    />
                    Bildirishnomalar olish huquqi
                  </label>
                </div>
                <Reason value={reason} onChange={setReason} />
              </fieldset>
              <Button disabled={action.busy}>
                <Link2 size={16} />
                {action.busy ? "Bajarilmoqda…" : "Bog‘lanishni tasdiqlash"}
              </Button>
            </form>
          )}
        </section>
      )}
    </>
  );
}
function GuardianForm({
  row,
  onSaved,
  onCancel,
}: {
  row?: Guardian;
  onSaved: (value: Guardian) => Promise<void>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState({
    lastName: row?.lastName || "",
    firstName: row?.firstName || "",
    middleName: row?.middleName || "",
    phone: row?.phone || "",
  });
  const action = useAction();
  return (
    <form
      aria-busy={action.busy}
      onSubmit={(e) => {
        e.preventDefault();
        void action.run(async () => {
          const value = await api<Guardian>(
            "/guardians" + (row ? "/" + row.id : ""),
            {
              method: row ? "PATCH" : "POST",
              body: JSON.stringify({
                ...draft,
                ...(row ? { version: row.version, active: row.active } : {}),
              }),
            },
          );
          await onSaved(value);
        });
      }}
    >
      {action.error && (
        <p role="alert" className="alert error">
          {action.error}
        </p>
      )}
      <fieldset disabled={action.busy} className="student-fields">
        <div className="staff-form-grid">
          {(["lastName", "firstName", "middleName", "phone"] as const).map(
            (key, i) => (
              <label key={key}>
                {["Familiya", "Ism", "Otasining ismi", "Telefon"][i]}
                <input
                  required={i < 2}
                  maxLength={key === "phone" ? 20 : 100}
                  type={key === "phone" ? "tel" : "text"}
                  placeholder={key === "phone" ? "+998901234567" : undefined}
                  value={draft[key]}
                  onChange={(e) =>
                    setDraft({ ...draft, [key]: e.target.value })
                  }
                />
              </label>
            ),
          )}
        </div>
      </fieldset>
      <div className="form-actions">
        <Button
          secondary
          type="button"
          disabled={action.busy}
          onClick={onCancel}
        >
          Bekor qilish
        </Button>
        <Button disabled={action.busy}>Vasiy kartasini saqlash</Button>
      </div>
    </form>
  );
}
