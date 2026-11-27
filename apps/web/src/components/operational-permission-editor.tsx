"use client";

import { operationalPages } from "@/lib/operational-pages";
import s from "./finance-permission-editor.module.css";

const actions = [
  ["read", "Ko‘rish"], ["create", "Yaratish"], ["update", "Tahrirlash"],
  ["archive", "O‘chirish"], ["approve", "Tasdiqlash"], ["export", "Eksport"],
] as const;

export function OperationalPermissionEditor({ module, value, disabled, allowed, onChange }: {
  module: string;
  value?: string[] | null;
  disabled?: boolean;
  allowed: Record<string, boolean>;
  onChange: (value: string[]) => void;
}) {
  const pages = operationalPages[module], selected = value ?? [];
  if (!pages) return null;
  return (
    <details className={s.editor}>
      <summary>Ichki sahifalar{value ? ` · ${selected.filter(key => key.endsWith(".read")).length}` : ""}</summary>
      <fieldset disabled={disabled}>
        {value == null && <p>Modulning umumiy ruxsati amal qiladi.</p>}
        <button type="button" disabled={!allowed.read} onClick={() =>
          onChange([...new Set([...selected, ...pages.map(p => `${module}.${p.key}.read`)])])
        }>Barcha sahifalarni ko‘rish</button>
        {pages.map(p => (
          <div className={s.row} key={p.key}>
            <strong>{p.label}</strong>
            <div>
              {actions.filter(([action]) => allowed[action] && (module !== "staff" || p.key !== "birthdays" || action === "read")).map(([action, label]) => {
                const prefix = `${module}.${p.key}.`;
                const key = prefix + action;
                return (
                  <label key={key}>
                    <input type="checkbox" checked={selected.includes(key)} onChange={e => onChange(
                      e.target.checked ? [...new Set([...selected, prefix + "read", key])]
                        : selected.filter(item => action === "read" ? !item.startsWith(prefix) : item !== key),
                    )} />
                    {label}
                  </label>
                );
              })}
            </div>
          </div>
        ))}
        {selected.length > 0 && <button type="button" onClick={() => onChange([])}>Barcha sahifalarni yopish</button>}
      </fieldset>
    </details>
  );
}
