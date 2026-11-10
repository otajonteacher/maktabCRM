"use client";
import type { OfficeCallbacks } from "@/lib/staff-office";
import { SecurityStudio } from "./security-studio";
export function StaffAccountsPanel({ onTab }: OfficeCallbacks) {
  return (
    <div>
      <button type="button" onClick={() => onTab("list")}>
        ← Ortga
      </button>
      <button type="button" onClick={() => onTab("birthdays")}>
        Tug‘ilgan kunlar
      </button>
      <SecurityStudio section="staff" />
    </div>
  );
}
