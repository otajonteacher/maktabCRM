"use client";

import { financeActionNames, financeSections, type FinanceActionKey } from "@/lib/finance-permissions";
import s from "./finance-permission-editor.module.css";

export function FinancePermissionEditor({
  value, disabled, actions, onChange,
}: {
  value: string[] | null | undefined;
  disabled?: boolean;
  actions?: Partial<Record<FinanceActionKey, boolean>>;
  onChange: (value: string[]) => void;
}) {
  const selected = value ?? [];
  return (
    <details className={s.editor}>
      <summary>Moliya bo‘limlari{value ? ` · ${selected.filter(key => key.endsWith(".read")).length}` : ""}</summary>
      <fieldset disabled={disabled}>
        {value == null && <p>Hozir moliya vakolatlari umumiy ruxsatga amal qiladi.</p>}
        <button type="button" onClick={() => {
          const pages = financeSections.filter(section => "view" in section && !("tab" in section));
          onChange([...new Set([...selected, ...pages.map(section => section.key + ".read")])]);
        }}>Barcha asosiy sahifalarni ko‘rish</button>
        {financeSections.map(section => (
          <div key={section.key} className={s.row}>
            <strong>{section.label}</strong>
            <div>
              {section.actions.map(action => {
                const prefix = section.key + ".", key = prefix + action;
                return (
                  <label key={key}>
                    <input
                      type="checkbox"
                      checked={selected.includes(key)}
                      disabled={actions?.[action] === false}
                      onChange={e => onChange(e.target.checked
                        ? [...new Set([...selected, prefix + "read", key,
                            ...(section.key === "wallets" ? ["overview.read"] : [])])]
                        : selected.filter(item => action === "read" ? !item.startsWith(prefix) : item !== key))}
                    />
                    {financeActionNames[action]}
                  </label>
                );
              })}
            </div>
          </div>
        ))}
        {!!selected.length && <button type="button" onClick={() => onChange([])}>Moliya bo‘limlarini yopish</button>}
      </fieldset>
    </details>
  );
}
