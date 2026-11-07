"use client";
import { ReactNode, useEffect, useId, useRef } from "react";
import { FileText, Search, LockKeyhole, X } from "lucide-react";
import { deskTitle } from "@/lib/finance-desk";
import { formatMoney } from "@/lib/finance";
import s from "./finance-studio.module.css";
export function Cash({
  value,
  unit = true,
}: {
  value: string | number | null | undefined;
  unit?: boolean;
}) {
  return (
    <>
      {value === null || value === undefined ? "—" : formatMoney(String(value))}
      {unit && value !== null && value !== undefined && <small> so‘m</small>}
    </>
  );
}
export function Status({ value, label }: { value: string; label?: string }) {
  return (
    <span
      className={s.badge}
      data-tone={
        [
          "PAID",
          "CONFIRMED",
          "ACTIVE",
          "APPROVED",
          "EXECUTED",
          "CLOSED",
        ].includes(value)
          ? "green"
          : [
                "PENDING",
                "DRAFT",
                "PARTIAL_REFUND",
                "UNPAID",
                "EXPIRED",
              ].includes(value)
            ? "amber"
            : [
                  "RETURNED",
                  "REJECTED",
                  "OVERDUE",
                  "VOID",
                  "CANCELLED",
                  "REVERSED",
                  "REFUNDED",
                ].includes(value)
              ? "red"
              : undefined
      }
    >
      {label || deskTitle(value)}
    </span>
  );
}
export function Metrics({
  items,
}: {
  items: {
    title: string;
    value: ReactNode;
    note?: ReactNode;
    tone?: string;
    onClick?: () => void;
  }[];
}) {
  return (
    <div className={s.metrics}>
      {items.map((x) => {
        const Tag = x.onClick ? "button" : "div";
        return (
          <Tag
            type={x.onClick ? "button" : undefined}
            key={x.title}
            onClick={x.onClick}
            className={`${s.metric} ${x.tone === "amber" ? s.warning : x.tone === "red" ? s.error : ""}`}
          >
            <span>{x.title}</span>
            <strong
              className={
                x.tone === "green"
                  ? s.green
                  : x.tone === "red"
                    ? s.red
                    : x.tone === "amber"
                      ? s.amber
                      : undefined
              }
            >
              {x.value}
            </strong>
            {x.note && <small>{x.note}</small>}
          </Tag>
        );
      })}
    </div>
  );
}
export function Empty({
  search = false,
  title,
  description,
  action,
  denied = false,
}: {
  search?: boolean;
  title?: string;
  description?: string;
  action?: ReactNode;
  denied?: boolean;
}) {
  const Icon = denied ? LockKeyhole : search ? Search : FileText;
  return (
    <div className={s.empty}>
      <Icon size={38} />
      <h2>{title || (search ? "Natija topilmadi" : "Hali ma’lumot yo‘q")}</h2>
      <p>
        {description ||
          (search
            ? "Tanlangan qidiruv va filtrlar bo‘yicha yozuv topilmadi."
            : "Birinchi yozuvni yaratib, ishni boshlang.")}
      </p>
      {action}
    </div>
  );
}
export function Loading() {
  return (
    <div
      role="status"
      aria-label="Moliya ma’lumotlari yuklanmoqda"
      className={s.skeleton}
    >
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <i key={i} />
      ))}
    </div>
  );
}
export function DeskDialog({
  title,
  subtitle,
  close,
  children,
}: {
  title: string;
  subtitle?: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    heading = useId();
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={s.dialog + " " + s.studio}
      aria-labelledby={heading}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header className={s.dialogHeader}>
        <div>
          <h2 id={heading}>{title}</h2>
          {subtitle && <small>{subtitle}</small>}
        </div>
        <button
          className={s.icon}
          type="button"
          aria-label="Oynani yopish"
          onClick={close}
        >
          <X size={15} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function Pager({
  total,
  page,
  hasNext,
  setPage,
}: {
  total: number;
  page: number;
  hasNext: boolean;
  setPage: (p: number) => void;
}) {
  return (
    <div className={s.footer}>
      <span>
        {total
          ? `${(page - 1) * 25 + 1}–${Math.min(page * 25, total)} / ${total} ta yozuv`
          : "0 ta yozuv"}
      </span>
      <div className={s.actions}>
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => setPage(page - 1)}
        >
          ‹ Oldingi
        </button>
        <button
          type="button"
          disabled={!hasNext}
          onClick={() => setPage(page + 1)}
        >
          Keyingi 25 ta →
        </button>
      </div>
    </div>
  );
}
export function Tabs({
  items,
  value,
  onChange,
}: {
  items: [string, string][];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div role="tablist" className={s.tabs}>
      {items.map(([id, title]) => (
        <button
          type="button"
          key={id}
          role="tab"
          aria-selected={value === id}
          onClick={() => onChange(id)}
        >
          {title}
        </button>
      ))}
    </div>
  );
}
export function Notice({
  children,
  error = false,
}: {
  children: ReactNode;
  error?: boolean;
}) {
  return (
    <div
      className={s.notice + " " + (error ? s.errorNotice : "")}
      role={error ? "alert" : undefined}
    >
      {children}
    </div>
  );
}
