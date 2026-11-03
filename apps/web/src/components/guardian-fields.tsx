"use client";
import { Input as UiInput, Select as UiSelect } from "./compact-ui";

export type GuardianDraft = {
  lastName: string;
  firstName: string;
  middleName: string;
  relationship: "FATHER" | "MOTHER" | "GUARDIAN";
  phone: string;
  secondaryPhone: string;
  email: string;
  telegram: string;
};
export const blankGuardian: GuardianDraft = {
  lastName: "",
  firstName: "",
  middleName: "",
  relationship: "FATHER",
  phone: "",
  secondaryPhone: "",
  email: "",
  telegram: "",
};
export function GuardianFields({
  value,
  onChange,
  relationship = true,
}: {
  value: GuardianDraft;
  onChange: (value: GuardianDraft) => void;
  relationship?: boolean;
}) {
  return (
    <div className="staff-form-grid">
      {relationship && (
        <label>
          Qarindoshligi
          <UiSelect
          aria-label="Qarindoshligi"
            value={value.relationship}
            onChange={(e) =>
              onChange({
                ...value,
                relationship: e.target.value as GuardianDraft["relationship"],
              })
            }
          >
            <option value="FATHER">Otasi</option>
            <option value="MOTHER">Onasi</option>
            <option value="GUARDIAN">Vasiy</option>
          </UiSelect>
        </label>
      )}
      {(
        [
          "lastName",
          "firstName",
          "middleName",
          "phone",
          "secondaryPhone",
          "email",
          "telegram",
        ] as const
      ).map((key, i) => (
        <label key={key}>
          {
            [
              "Vasiy familiyasi",
              "Vasiy ismi",
              "Vasiy otasining ismi (ixtiyoriy)",
              "Vasiy telefoni",
              "Qo‘shimcha telefon (ixtiyoriy)",
              "Email (ixtiyoriy)",
              "Telegram (ixtiyoriy)",
            ][i]
          }
          <UiInput
            required={["lastName", "firstName", "phone"].includes(key)}
            type={
              key === "email"
                ? "email"
                : ["phone", "secondaryPhone"].includes(key)
                  ? "tel"
                  : "text"
            }
            maxLength={
              key === "email"
                ? 254
                : key === "telegram"
                  ? 33
                  : key.endsWith("Phone") || key === "phone"
                    ? 20
                    : 100
            }
            pattern={
              key === "phone" || key === "secondaryPhone"
                ? "\\+[1-9][0-9]{7,14}"
                : key === "telegram"
                  ? "@[A-Za-z][A-Za-z0-9_]{4,31}"
                  : undefined
            }
            placeholder={
              key === "phone" || key === "secondaryPhone"
                ? "+998 XX XXX XX XX"
                : key === "telegram"
                  ? "@username"
                  : undefined
            }
            value={value[key]}
            onChange={(e) => onChange({ ...value, [key]: e.target.value })}
          />
        </label>
      ))}
    </div>
  );
}
