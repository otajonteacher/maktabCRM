"use client";
import { Button as UiButton, Input as UiInput, PageHeader as UiPageHeader, Select as UiSelect } from "./compact-ui";

import { useEffect, useState } from "react";
import { Plus, Pencil, Search, Link2 } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "./button";
import { Pagination, Reason, useAction } from "./student-controls";
import {
  blankGuardian,
  GuardianDraft,
  GuardianFields,
} from "./guardian-fields";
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
  const [links, setLinks] = useState<
      Page<GuardianLink> & { activeCount: number }
    >({
      items: [],
      total: 0,
      nextCursor: null,
      activeCount: 0,
    }),
    [cursors, setCursors] = useState<(string | null)[]>([null]),
    [q, setQ] = useState(""),
    [results, setResults] = useState<Guardian[]>([]),
    [selected, setSelected] = useState<Guardian | null>(null),
    [editing, setEditing] = useState<Guardian | null | undefined>(undefined),
    [relationship, setRelationship] = useState("MOTHER"),
    [financialAccess, setFinancial] = useState(false),
    [notifications, setNotifications] = useState(false),
    [reason, setReason] = useState(""),
    [revoking, setRevoking] = useState<string | null>(null),
    [revokeReason, setRevokeReason] = useState(""),
    [error, setError] = useState("");
  const action = useAction();
  useEffect(() => {
    const controller = new AbortController();
    api<Page<GuardianLink> & { activeCount: number }>(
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
  }, [row.id, row.version, cursors]);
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
        <h3>Ota-ona / vasiy</h3>
        <p className="muted student-note">
          Bitta faol ota-ona yoki vasiy. Kontaktlar faqat shu kartada ko‘rinadi.
          Telegram manzilini saqlash botga ulanish yoki xabar olish roziligini
          bermaydi.
        </p>
        <div className="guardian-list">
          {links.items.map((link) => (
            <article key={link.id} className="guardian-item">
              <div>
                <strong>
                  {link.validTo ? "Avvalgi bog‘lanish" : "Asosiy aloqa shaxsi"}
                </strong>
                <dl className="guardian-details">
                  {[
                    ["F.I.Sh.", studentName(link.guardian)],
                    ["Qarindoshligi", relationshipNames[link.relationship]],
                    ["Telefon", link.guardian.phone || "Kiritilmagan"],
                    [
                      "Qo‘shimcha telefon",
                      link.guardian.secondaryPhone || "Kiritilmagan",
                    ],
                    ["Email", link.guardian.email || "Kiritilmagan"],
                    [
                      "Telegram",
                      link.guardian.telegram
                        ? `${link.guardian.telegram} · botga ulanmagan`
                        : "Ulanmagan",
                    ],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
                {link.validTo && <small>Bog‘lanish bekor qilingan</small>}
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
            student={!editing ? row : undefined}
            onCancel={() => setEditing(undefined)}
            onSaved={async (value) => {
              setEditing(undefined);
              if (editing) setSelected(value);
              await onSaved();
            }}
          />
        </section>
      ) : links.activeCount === 0 ? (
        <section className="student-section">
          <UiPageHeader level="card" as="div" className="card-heading">
            <h3>Vasiyni bog‘lash</h3>
            <Button
              secondary
              disabled={action.busy}
              onClick={() => setEditing(null)}
            >
              <Plus size={16} />
              Vasiy qo‘shish
            </Button>
          </UiPageHeader>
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
              <UiInput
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
              <UiButton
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
              </UiButton>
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
                      primaryContact: true,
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
                  <UiSelect
                    aria-label="Qarindoshlik"
                    value={relationship}
                    onChange={(e) => setRelationship(e.target.value)}
                  >
                    {Object.entries(relationshipNames)
                      .filter(([key]) => key !== "OTHER")
                      .map(([key, name]) => (
                        <option key={key} value={key}>
                          {name}
                        </option>
                      ))}
                  </UiSelect>
                </label>
                <div className="guardian-permissions">
                  <label>
                    <UiInput
                      type="checkbox"
                      checked={financialAccess}
                      onChange={(e) => setFinancial(e.target.checked)}
                    />
                    Moliyaviy ma’lumotlarni ko‘rish huquqi
                  </label>
                  <label>
                    <UiInput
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
      ) : null}
    </>
  );
}
function GuardianForm({
  row,
  student,
  onSaved,
  onCancel,
}: {
  row?: Guardian;
  student?: StudentDetail;
  onSaved: (value: Guardian) => Promise<void>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<GuardianDraft>({
    ...blankGuardian,
    lastName: row?.lastName || "",
    firstName: row?.firstName || "",
    middleName: row?.middleName || "",
    phone: row?.phone || "",
    secondaryPhone: row?.secondaryPhone || "",
    email: row?.email || "",
    telegram: row?.telegram || "",
  });
  const [reason, setReason] = useState("");
  const action = useAction();
  return (
    <form
      aria-busy={action.busy}
      onSubmit={(e) => {
        e.preventDefault();
        void action.run(async () => {
          const value = await api<Guardian>(
            student
              ? "/students/" + student.id + "/contact"
              : "/guardians/" + row!.id,
            {
              method: row ? "PATCH" : "POST",
              body: JSON.stringify(
                student
                  ? { version: student.version, guardian: draft, reason }
                  : {
                      lastName: draft.lastName,
                      firstName: draft.firstName,
                      middleName: draft.middleName,
                      phone: draft.phone,
                      secondaryPhone: draft.secondaryPhone,
                      email: draft.email,
                      telegram: draft.telegram,
                      version: row!.version,
                      active: row!.active,
                    },
              ),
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
        {row && (
          <p className="muted student-note">
            Bu vasiy boshqa farzandga ham bog‘langan bo‘lsa, kontakt tahriri
            uning kartasida ham aks etadi.
          </p>
        )}
        <GuardianFields
          value={draft}
          onChange={setDraft}
          relationship={!!student}
        />
        {student && <Reason value={reason} onChange={setReason} />}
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
