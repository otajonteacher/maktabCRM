"use client";
import {EmployeeModuleLinks} from "./employee-module-links";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { office, OfficeAccounts, StaffTab } from "@/lib/staff-office";
import { StaffAccountsPanel } from "./staff-accounts-panel";
import { StaffBirthdaysPanel } from "./staff-birthdays-panel";
import { CreateAccounts } from "./staff-hub-dialogs";
import { StaffIdCards, StaffPackageView } from "./staff-hub-print";
import { StaffProfileView } from "./staff-hub-profile";
import { errorMessage } from "@/lib/staff-hub";
import s from "./staff-hub.module.css";
export function StaffOfficeWorkspace({ name }: { name: string }) {
  const [total, setTotal] = useState(0);
  const [ids, setIds] = useState<string[] | null>(null);
  const [tab, setTab] = useState<StaffTab>("accounts"),
    [profile, setProfile] = useState<string | null>(null),
    [pkg, setPkg] = useState<string | null>(null),
    [create, setCreate] = useState<{
      scope: string;
      ids: string[];
      missing: number;
    } | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    const ac = new AbortController();
    api<OfficeAccounts>(office + "/accounts", { signal: ac.signal })
      .then((d) => setTotal(d.allTotal))
      .catch(() => {});
    const params = new URLSearchParams(window.location.search);
    if (params.get("tab") === "birthdays") setTab("birthdays");
    const p = params.get("profile");
    if (p && /^[a-f0-9-]{36}$/i.test(p)) setProfile(p);
    return () => ac.abort();
  }, []);
  async function logout() {
    try {
      await api("/auth/logout", { method: "POST" });
      window.location.assign("/login");
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  const Panel = tab === "birthdays" ? StaffBirthdaysPanel : StaffAccountsPanel;
  return (
    <div className="journal-personal">
      <header className="topbar">
        <strong>MaktabCRM · Kadrlar</strong>
        <span>{name}</span>
        <a href="/dashboard">Kabinet</a>
        <a href="/account/preferences">Mening sozlamalarim</a>
        <button onClick={logout}>Chiqish</button>
      </header>
      <main>
        <EmployeeModuleLinks className="button secondary"/>
        <div className={s.root}>
          {error && <p className={s.error}>{error}</p>}
          {ids ? (
            <StaffIdCards ids={ids} total={total} onBack={() => setIds(null)} />
          ) : pkg ? (
            <StaffPackageView id={pkg} onBack={() => setPkg(null)} />
          ) : profile ? (
            <StaffProfileView
              director={false}
              id={profile}
              onBack={() => setProfile(null)}
              onCreate={() =>
                setCreate({ scope: "ONE", ids: [profile], missing: 1 })
              }
              onPackage={setPkg}
              onEdit={() =>
                setError(
                  "Shaxsiy profilni tahrirlash uchun direktorga murojaat qiling.",
                )
              }
              onDelete={() => setError("O‘chirish faqat direktor vakolatida.")}
              onIds={() => setIds([profile])}
              onSms={() =>
                setError("Tabrik uchun Tug‘ilgan kunlar bo‘limini oching.")
              }
            />
          ) : (
            <Panel
              onTab={(v) =>
                v === "list" ? window.location.assign("/dashboard") : setTab(v)
              }
              onProfile={setProfile}
              onCreate={setCreate}
              onPackage={setPkg}
            />
          )}{" "}
          {create && (
            <CreateAccounts
              {...create}
              onClose={() => setCreate(null)}
              onCreated={(id) => {
                setCreate(null);
                setPkg(id);
              }}
            />
          )}
        </div>
      </main>
    </div>
  );
}
