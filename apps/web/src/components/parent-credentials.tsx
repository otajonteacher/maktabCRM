"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { parentPost } from "@/lib/parents";
import {
  ParentAccountAction,
  ParentAccountRow,
  ParentCardsChoice,
  parentAccountError,
  parentAccountStates,
} from "@/lib/parent-accounts";
import {
  ParentAccountDialog,
  ParentCardsDialog,
} from "./parent-account-dialogs";
import h from "./staff-hub.module.css";
import s from "./parent-credentials.module.css";
export function useParentAccountList(
  enabled: boolean,
  revision: number,
  ids: string[] = [],
) {
  const [rows, setRows] = useState<ParentAccountRow[] | null>(null),
    [error, setError] = useState("");
  const scope = ids.join(",");
  useEffect(() => {
    if (!enabled) return;
    const c = new AbortController();
    setRows(null);
    setError("");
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
  }, [enabled, revision, scope]);
  return { rows, error };
}
export function ParentAccountStats({
  rows,
}: {
  rows: ParentAccountRow[] | null;
}) {
  const cells = [
    ["Jami ota-onalar", rows?.length, ""],
    [
      "Hisobi bor",
      rows?.filter(
        (r) => r.accountState === "ACTIVE" || r.accountState === "PENDING",
      ).length,
      "green",
    ],
    [
      "Hisobi yo‘q",
      rows?.filter((r) => r.accountState === "NONE").length,
      "yellow",
    ],
    [
      "Birinchi kirishni kutmoqda",
      rows?.filter((r) => r.accountState === "PENDING").length,
      "",
    ],
    [
      "Bloklangan",
      rows?.filter((r) => r.accountState === "BLOCKED").length,
      "red",
    ],
  ];
  return (
    <div className={`${h.root} ${h.stats} ${s.stats}`}>
      {cells.map(([label, value, tone]) => (
        <article
          key={label}
          className={`${h.card} ${h.stat} ${tone === "yellow" ? h.warning : ""}`}
        >
          <p>{label}</p>
          <strong
            style={{
              color:
                tone === "green"
                  ? "#17764e"
                  : tone === "red"
                    ? "#c3322c"
                    : undefined,
            }}
          >
            {value ?? "—"}
          </strong>
          {tone === "yellow" && <small>Login yaratish kerak</small>}
        </article>
      ))}
    </div>
  );
}
export function ParentAccountsPanel({
  rows,
  error,
  onAction,
  onCards,
  onProfile,
}: {
  rows: ParentAccountRow[] | null;
  error: string;
  onAction: (action: ParentAccountAction) => void;
  onCards: (choice: ParentCardsChoice) => void;
  onProfile: (id: string) => void;
}) {
  const [query, setQuery] = useState(""),
    [state, setState] = useState("ALL"),
    [selected, setSelected] = useState<string[]>([]),
    [page, setPage] = useState(1);
  useEffect(() => {
    setSelected([]);
    setPage(1);
  }, [query, state]);
  const filtered =
      rows?.filter(
        (r) =>
          (r.name + " " + r.guardianNo + " " + (r.login ?? ""))
            .toLocaleLowerCase("uz")
            .includes(query.trim().toLocaleLowerCase("uz")) &&
          (state === "ALL" || r.accountState === state),
      ) ?? [],
    pages = Math.max(1, Math.ceil(filtered.length / 25)),
    current = Math.min(page, pages),
    shown = filtered.slice((current - 1) * 25, current * 25),
    toggle = (id: string) =>
      setSelected((v) =>
        v.includes(id) ? v.filter((x) => x !== id) : [...v, id],
      );
  return (
    <div className={`${h.root} ${s.compact}`}>
      <div className={s.accountFilters}>
        <input
          aria-label="Hisoblardan qidirish"
          placeholder="Ism, kod yoki login bo‘yicha qidirish…"
          maxLength={100}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label="Hisob holati"
          value={state}
          onChange={(e) => setState(e.target.value)}
        >
          <option value="ALL">Barcha kabinetlar</option>
          {Object.entries(parentAccountStates).map(([v, t]) => (
            <option value={v} key={v}>
              {t}
            </option>
          ))}
        </select>
      </div>
      {selected.length > 0 && (
        <div className={h.bulk}>
          <strong>{selected.length} ta ota-ona tanlandi</strong>
          <div className={h.row}>
            <button
              disabled={
                !rows?.some((r) => selected.includes(r.id) && r.eligible)
              }
              onClick={() => onAction({ ids: selected, mode: "ISSUE" })}
            >
              Login yaratish
            </button>
            <button onClick={() => onCards({ ids: selected })}>
              Karta chop etish
            </button>
            <button
              aria-label="Tanlovni tozalash"
              onClick={() => setSelected([])}
            >
              ×
            </button>
          </div>
        </div>
      )}
      {error && (
        <p className={h.error} role="alert">
          {error}
        </p>
      )}
      <div className={h.tableWrap}>
        <table className={`${h.table} ${s.accountsTable}`}>
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  aria-label="Sahifadagi hisoblarni tanlash"
                  disabled={!shown.length}
                  checked={
                    !!shown.length &&
                    shown.every((r) => selected.includes(r.id))
                  }
                  onChange={(e) =>
                    setSelected((v) =>
                      e.target.checked
                        ? [...new Set([...v, ...shown.map((r) => r.id)])]
                        : v.filter((id) => !shown.some((r) => r.id === id)),
                    )
                  }
                />
              </th>
              <th>Kod</th>
              <th>Ota-ona / vasiy</th>
              <th>Farzandlar</th>
              <th>Login</th>
              <th>Kabinet</th>
              <th>Amal</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={r.guardianNo + " hisobini tanlash"}
                    checked={selected.includes(r.id)}
                    onChange={() => toggle(r.id)}
                  />
                </td>
                <td>
                  <code>{r.guardianNo}</code>
                </td>
                <td>
                  <button
                    className={h.textButton}
                    onClick={() => onProfile(r.id)}
                  >
                    {r.name}
                  </button>
                </td>
                <td>{r.children}</td>
                <td>
                  <code>{r.login ?? "—"}</code>
                </td>
                <td>
                  <span
                    className={`${h.tag} ${r.accountState === "ACTIVE" ? h.green : r.accountState === "PENDING" ? h.yellow : r.accountState === "BLOCKED" ? h.red : h.blue}`}
                  >
                    {parentAccountStates[r.accountState]}
                  </span>
                </td>
                <td>
                  <div className={h.row}>
                    {r.eligible ? (
                      <button
                        onClick={() => onAction({ ids: [r.id], mode: "ISSUE" })}
                      >
                        Login yaratish
                      </button>
                    ) : r.resetAllowed ? (
                      <button
                        onClick={() => onAction({ ids: [r.id], mode: "RESET" })}
                      >
                        Parolni tiklash
                      </button>
                    ) : (
                      <span className={h.help}>
                        {r.reason || "Amal mavjud emas"}
                      </span>
                    )}
                    {r.accountState === "PENDING" && (
                      <button onClick={() => onCards({ ids: [r.id] })}>
                        Karta
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows && !error ? (
        <p role="status" className={h.empty}>
          Hisoblar yuklanmoqda…
        </p>
      ) : (
        !filtered.length && <p className={h.empty}>Ota-ona topilmadi.</p>
      )}
      <footer className={h.between}>
        <small>
          {filtered.length} ta hisob · {current} / {pages}-sahifa
        </small>
        <div className={h.row}>
          <button disabled={current === 1} onClick={() => setPage(current - 1)}>
            Oldingi
          </button>
          <button
            disabled={current === pages}
            onClick={() => setPage(current + 1)}
          >
            Keyingi
          </button>
        </div>
      </footer>
    </div>
  );
}
// Profile entry uses the same accounts table, creation dialog and printable cards.
export function ParentCredentials({
  ids = [],
  back,
}: {
  ids?: string[];
  back: () => void;
}) {
  const [revision, refresh] = useState(0),
    [action, setAction] = useState<ParentAccountAction | null>(null),
    [cards, setCards] = useState<ParentCardsChoice | null>(null),
    accounts = useParentAccountList(true, revision, ids);
  return (
    <div className={`${h.root} ${s.compact}`}>
      <header className={h.heading}>
        <div>
          <button onClick={back}>← Ota-onaga qaytish</button>
          <h1>Hisoblar (login)</h1>
        </div>
        <div className={h.actions}>
          <button onClick={() => setCards({ ids })}>Karta chop etish</button>
          <button
            className={h.primary}
            disabled={!accounts.rows?.some((r) => r.eligible)}
            onClick={() => setAction({ ids, mode: "ISSUE" })}
          >
            Login yaratish
          </button>
        </div>
      </header>
      <ParentAccountStats rows={accounts.rows} />
      <section className={h.card}>
        <ParentAccountsPanel
          {...accounts}
          onProfile={back}
          onAction={setAction}
          onCards={setCards}
        />
      </section>
      {action && (
        <ParentAccountDialog
          action={action}
          onClose={() => {
            setAction(null);
            refresh((v) => v + 1);
          }}
          onDone={(d) => {
            setAction(null);
            refresh((v) => v + 1);
            setCards(d);
          }}
        />
      )}
      {cards && (
        <ParentCardsDialog choice={cards} onClose={() => setCards(null)} />
      )}
    </div>
  );
}
