"use client";
import { Button as UiButton, Tag as UiTag } from "./compact-ui";

import type { ReactNode, ButtonHTMLAttributes } from "react";
import s from "./exam-studio.module.css";
export function Badge({
  children,
  tone = "gray",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <UiTag className={`${s.badge} ${s[tone] || s.gray}`}>{children}</UiTag>;
}
export function StudioButton({
  children,
  primary = false,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <UiButton
      type="button"
      {...props}
      className={`${s.button} ${primary ? s.primary : ""} ${props.className || ""}`}
    >
      {children}
    </UiButton>
  );
}
