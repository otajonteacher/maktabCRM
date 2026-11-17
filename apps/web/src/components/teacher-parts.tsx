"use client";
import type { ReactNode } from "react";
import s from "./teacher.module.css";
export function TeacherHeading({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className={s.heading}>
      <div>
        <p>{title}</p>
        <h1>{title}</h1>
        {description && <small>{description}</small>}
      </div>
      {actions && <div className={s.actions}>{actions}</div>}
    </header>
  );
}
export function TeacherCard({
  title,
  children,
  className = "",
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={s.card + " " + className}>
      {title && <h2>{title}</h2>}
      {children}
    </section>
  );
}
export function TeacherStats({
  items,
  compact = false,
}: {
  compact?: boolean;
  items: { label: string; value: ReactNode; note?: string; tone?: string }[];
}) {
  return (
    <div className={s.stats + (compact ? " " + s.compactStats : "")}>
      {items.map((x) => (
        <div className={s.stat} key={x.label}>
          <p>{x.label}</p>
          <strong className={x.tone ? s[x.tone] : ""}>{x.value}</strong>
          {x.note && <small>{x.note}</small>}
        </div>
      ))}
    </div>
  );
}
