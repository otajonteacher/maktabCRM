"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award, BookOpen, CalendarCheck, ChartNoAxesCombined, ClipboardCheck,
  GraduationCap, MessageCircle, ShieldCheck, Users, Wallet,
} from "lucide-react";
import { api } from "@/lib/api";
import { moduleNames } from "@/lib/security-studio";
import {
  EmployeeCapability,
  employeeRoutes,
  expandedEmployeeGrant,
} from "@/lib/employee-capabilities";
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
  const [grants, setGrants] = useState<EmployeeCapability[]>([]),
    [review, setReview] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    api<{ access: { key: string; grants: EmployeeCapability[] } }>(
      "/security-studio/access",
      { signal: c.signal },
    )
      .then((d) => {
        if (!c.signal.aborted) {
          setGrants(d.access.grants);
          setReview(d.access.key === "DEPUTY");
        }
      })
      .catch(() => {});
    return () => c.abort();
  }, []);
  return <EmployeeModuleNavigation grants={grants} canReview={review} {...options} />;
}

export function EmployeeModuleNavigation({
  grants, canReview, exclude = [], inline, onNavigate, activeModule,
}: NavigationOptions & {
  grants: EmployeeCapability[];
  canReview: boolean;
  activeModule?: string;
}) {
  const path = usePathname(), group = useRef<HTMLElement>(null);
  const visible = grants.filter(
    (g) =>
      expandedEmployeeGrant(g) &&
      employeeRoutes[g.module] &&
      !exclude.includes(g.module),
  );
  useEffect(() => {
    if (inline || !group.current?.closest("nav")) return;
    group.current.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [path, activeModule, canReview, inline, visible.length]);
  if (!visible.length && !canReview) return null;
  const reviewPath = "/dashboard/rights-requests";
  const linkClass = inline ? "button secondary" : s.link;
  return (
    <section ref={group} className={inline ? s.inline : s.group}>
      <h2>Qo‘shimcha huquqlar</h2>
      {canReview && (
        <Link
          className={linkClass}
          prefetch={false}
          href={reviewPath}
          aria-current={path === reviewPath ? "page" : undefined}
          onClick={onNavigate}
        >
          <ShieldCheck aria-hidden="true" size={14} />
          Huquq so‘rovlari
        </Link>
      )}
      {visible.map((g) => {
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
