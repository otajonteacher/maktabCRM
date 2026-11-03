"use client";
import { Button as UiButton, Input as UiInput, Tag as UiTag } from "./compact-ui";

import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  Search,
} from "lucide-react";
import {
  Scheme,
  schemeHeading,
  periodText,
  dateValue,
  inclusiveEnd,
} from "@/lib/groups";

function compactDate(value: string) {
  const [year, month, day] = dateValue(value).split("-");
  return `${day}.${month}.${year.slice(-2)}`;
}

export function GroupSchemeCards({
  schemes,
  selectedId,
  busy,
  query,
  onQuery,
  onSelect,
}: {
  schemes: Scheme[];
  selectedId: string;
  busy: boolean;
  query: string;
  onQuery: (value: string) => void;
  onSelect: (id: string) => void;
}) {
  const search = query.trim().toLocaleLowerCase("uz");
  const visible = [...schemes]
    .filter((s) =>
      `${s.subject.name} ${s.name} ${s.code} ${s.plans.map((p) => p.schoolClass.code).join(" ")}`
        .toLocaleLowerCase("uz")
        .includes(search),
    )
    .sort(
      (a, b) =>
        Number(b.active) - Number(a.active) ||
        schemeHeading(a).localeCompare(schemeHeading(b), "uz", {
          numeric: true,
        }) ||
        a.code.localeCompare(b.code, "uz", { numeric: true }),
    );
  return (
    <div className="scheme-catalog" aria-busy={busy}>
      <div data-ui="filters" className="scheme-catalog-toolbar">
        <p className="muted" role="status">
          {busy
            ? "Sxemalar yuklanmoqda…"
            : `${schemes.length} ta sxema${search ? ` · ${visible.length} tasi topildi` : ""}`}
          <span>Guruhlarni ko‘rish uchun kartani tanlang.</span>
        </p>
        {!!schemes.length && (
          <label className="scheme-search">
            <Search size={16} aria-hidden="true" />
            <UiInput
              aria-label="Sxemalarni qidirish"
              type="search"
              placeholder="Fan, sinf yoki sxema kodi"
              maxLength={100}
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              disabled={busy}
            />
          </label>
        )}
      </div>
      <div
        className="scheme-card-grid"
        role="group"
        aria-label="Guruh sxemalarini tanlash"
      >
        {visible.map((s) => {
          const selected = s.id === selectedId;
          const classes = [...s.plans]
            .sort((a, b) =>
              a.schoolClass.code.localeCompare(b.schoolClass.code, "uz", {
                numeric: true,
              }),
            )
            .map((p) => p.schoolClass.code);
          return (
            <UiButton
              type="button"
              key={s.id}
              className={`scheme-choice ${selected ? "is-selected" : ""}`}
              aria-pressed={selected}
              aria-label={`${schemeHeading(s)} · ${s.code}`}
              disabled={busy}
              onClick={() => onSelect(s.id)}
            >
              <span className="scheme-choice-top">
                <span className="scheme-choice-icon">
                  <BookOpen size={18} aria-hidden="true" />
                </span>
                <span className="scheme-class-chips" title={classes.join(", ")}>
                  {classes.slice(0, 2).map((c) => (
                    <span key={c}>{c}</span>
                  ))}
                  {classes.length > 2 && <span>+{classes.length - 2}</span>}
                </span>
                <UiTag className={`scheme-state ${s.active ? "is-active" : ""}`}>
                  {s.active ? "Faol" : "Arxiv"}
                </UiTag>
                <span className="scheme-choice-check" aria-hidden="true">
                  {selected && <Check size={14} />}
                </span>
              </span>
              <span className="scheme-choice-heading">
                <span className="scheme-choice-title">{s.subject.name}</span>
                <span className="scheme-choice-code" title={s.code}>
                  {s.code}
                </span>
              </span>
              <span className="scheme-choice-bottom">
                <span
                  className="scheme-choice-period"
                  title={periodText(s.startDate, s.endDate)}
                >
                  <CalendarDays size={13} aria-hidden="true" />
                  <span>
                    <time dateTime={dateValue(s.startDate)}>
                      {compactDate(s.startDate)}
                    </time>{" "}
                    —{" "}
                    <time dateTime={inclusiveEnd(s.endDate)}>
                      {compactDate(inclusiveEnd(s.endDate))}
                    </time>
                  </span>
                </span>
                <ArrowRight size={15} aria-hidden="true" />
              </span>
            </UiButton>
          );
        })}
      </div>
      {!busy && !!schemes.length && !visible.length && (
        <div className="scheme-search-empty">
          <Search size={22} aria-hidden="true" />
          <strong>Mos sxema topilmadi</strong>
          <p className="muted">
            Boshqa fan, sinf yoki kod bilan qidirib ko‘ring.
          </p>
          <UiButton
            type="button"
            className="text-button"
            onClick={() => onQuery("")}
          >
            Barcha sxemalarni ko‘rsatish
          </UiButton>
        </div>
      )}
    </div>
  );
}
