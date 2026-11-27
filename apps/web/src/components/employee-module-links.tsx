"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Award, ChevronDown, BookOpen, CalendarCheck, ChartNoAxesCombined, ClipboardCheck,
  GraduationCap, MessageCircle, ShieldCheck, Users, Wallet,
} from "lucide-react";
import { api } from "@/lib/api";
import { moduleNames } from "@/lib/security-studio";
import {
  EmployeeCapability,
  employeeRoutes,
  expandedEmployeeGrant,
} from "@/lib/employee-capabilities";
import { operationalPageLinks } from "@/lib/operational-pages";
import { financeLinks } from "@/lib/finance-permissions";
import s from "./employee-module-links.module.css";

const moduleIcons: Record<string, typeof ShieldCheck> = {
  students: GraduationCap, parents: Users, grades: BookOpen,
  attendance: CalendarCheck, points: Award, exams: ClipboardCheck,
  finance: Wallet, staff: Users, reports: ChartNoAxesCombined,
  bulletin: MessageCircle,
};

type NavigationOptions = {
  exclude?: string[];
  inline?: boolean;
  onNavigate?: () => void;
};

export function EmployeeModuleLinks(options: NavigationOptions) {
  const [grants, setGrants] = useState<EmployeeCapability[]>([]);
  useEffect(() => {
    const c = new AbortController();
    api<{ access: { grants: EmployeeCapability[] } }>(
      "/security-studio/access",
      { signal: c.signal },
    )
      .then((d) => {
        if (!c.signal.aborted) setGrants(d.access.grants);
      })
      .catch(() => {});
    return () => c.abort();
  }, []);
  return <EmployeeModuleNavigation grants={grants} {...options} />;
}

export function EmployeeModuleNavigation({
  grants, exclude = [], inline, onNavigate, activeModule,
}: NavigationOptions & {
  grants: EmployeeCapability[];
  activeModule?: string;
}) {
  const path = usePathname(), group = useRef<HTMLElement>(null);
  const visible = grants.filter(
    (g) =>
      (expandedEmployeeGrant(g) || (g.read && g.pagePermissions != null)) &&
      employeeRoutes[g.module] &&
      !exclude.includes(g.module) &&
      (g.pagePermissions == null || operationalPageLinks(g).length > 0) &&
      (g.module !== "finance" || g.financePermissions == null || financeLinks(g).length > 0),
  );
  useEffect(() => {
    if (inline || !group.current?.closest("nav")) return;
    group.current.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [path, activeModule, inline, visible.length]);
  if (!visible.length) return null;
  const linkClass = inline ? "button secondary" : s.link;
  return (
    <section ref={group} className={inline ? s.inline : s.group}>
      <h2>Qo‘shimcha huquqlar</h2>
      {visible.map((g) => {
        if (g.module === "finance" && g.financePermissions != null)
          return <EmployeeFinanceLinks key={g.module} grant={g} onNavigate={onNavigate} />;
        if (g.pagePermissions != null)
          return <OperationalPageLinks key={g.module} grant={g} onNavigate={onNavigate} />;
        const href = "/dashboard/" + employeeRoutes[g.module];
        const Icon = moduleIcons[g.module] ?? ShieldCheck;
        const current = activeModule === g.module || path === href || path?.startsWith(href + "/");
        return (
          <Link key={g.module} className={linkClass} prefetch={false} href={href}
            aria-current={current ? "page" : undefined} onClick={onNavigate}>
            <Icon aria-hidden="true" size={14} />
            {moduleNames[g.module]}
          </Link>
        );
      })}
    </section>
  );
}

function EmployeeFinanceLinks({ grant, onNavigate }: { grant: EmployeeCapability; onNavigate?: () => void }) {
  const path = usePathname();
  const tab = useSearchParams().get("tab") ?? "";
  const items = financeLinks(grant);
  const current = items.find(item => item.path === path && item.tab === tab) ?? items.find(item => item.path === path);
  return (
    <details className={s.financeGroup} open={current ? true : undefined}>
      <summary><Wallet size={14} aria-hidden /> Moliya <ChevronDown size={12} aria-hidden /></summary>
      {items.map(item => (
        <Link key={item.href} className={s.link} href={item.href} prefetch={false}
          aria-current={item === current ? "page" : undefined} onClick={onNavigate}>
          {item.label}
        </Link>
      ))}
    </details>
  );
}

function OperationalPageLinks({ grant, onNavigate }: { grant: EmployeeCapability; onNavigate?: () => void }) {
  const path = usePathname(), search = useSearchParams();
  const items = operationalPageLinks(grant);
  const current = items.find(item => {
    const [url, params] = item.href.split("?");
    const expected = new URLSearchParams(params);
    return url === path &&
      (path !== "/dashboard/students" || expected.get("status") === search.get("status")) &&
      (path !== "/dashboard/staff" || expected.get("tab") === search.get("tab"));
  });
  const Icon = moduleIcons[grant.module] ?? ShieldCheck;
  return (
    <details className={s.financeGroup} open={current ? true : undefined}>
      <summary><Icon size={14} aria-hidden /> {moduleNames[grant.module]} <ChevronDown size={12} aria-hidden /></summary>
      {items.map(item => (
        <Link key={item.href} className={s.link} href={item.href} prefetch={false}
          aria-current={item === current ? "page" : undefined} onClick={onNavigate}>
          {item.label}
        </Link>
      ))}
    </details>
  );
}
