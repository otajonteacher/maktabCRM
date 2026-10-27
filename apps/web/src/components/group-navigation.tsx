"use client";
import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Users } from "lucide-react";
import type { GroupMode } from "@/lib/groups";
const choices = [
  ["INTERNAL_GROUP", "Sinf guruhlari", "internal"],
  ["LEVEL_GROUP", "Daraja guruhlari", "level"],
  ["PLANS", "Guruhlar ro‘yxati", "list"],
] as const;
export function GroupNavigation({
  active,
  mode,
  navigate,
}: {
  active: boolean;
  mode: GroupMode | "PLANS";
  navigate: (path: string) => void;
}) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (active) setOpen(true);
  }, [active]);
  return (
    <div>
      <button
        className={`nav-item ${active ? "active" : ""}`}
        aria-expanded={open}
        aria-controls="group-submenu"
        onClick={() => setOpen((v) => !v)}
      >
        <Users size={18} />
        <span>Guruhlar</span>
        {open ? (
          <ChevronDown className="nav-chevron" size={15} />
        ) : (
          <ChevronRight className="nav-chevron" size={15} />
        )}
      </button>
      {open && (
        <div id="group-submenu" className="nav-submenu">
          {choices.map(([value, name, path]) => (
            <button
              key={value}
              className={`nav-item ${active && mode === value ? "active" : ""}`}
              aria-current={active && mode === value ? "page" : undefined}
              onClick={() => navigate("groups/" + path)}
            >
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
