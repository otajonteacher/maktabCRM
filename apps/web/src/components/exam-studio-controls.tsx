"use client";
import type { ReactNode, ButtonHTMLAttributes } from "react";
import s from "./exam-studio.module.css";
export function Badge({
  children,
  tone = "gray",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={`${s.badge} ${s[tone] || s.gray}`}>{children}</span>;
}
export function StudioButton({
  children,
  primary = false,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={`${s.button} ${primary ? s.primary : ""} ${props.className || ""}`}
    >
      {children}
    </button>
  );
}
