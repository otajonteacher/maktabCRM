"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { moduleNames } from "@/lib/security-studio";
import {
  EmployeeCapability,
  employeeRoutes,
  expandedEmployeeGrant,
} from "@/lib/employee-capabilities";
export function EmployeeModuleLinks({
  className = "nav-item",
  exclude = [],
}: {
  className?: string;
  exclude?: string[];
}) {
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
  const visible = grants.filter(
    (g) =>
      expandedEmployeeGrant(g) &&
      employeeRoutes[g.module] &&
      !exclude.includes(g.module),
  );
  if (!visible.length && !review) return null;
  return (
    <div>
      <span className="nav-label">QO‘SHIMCHA HUQUQLAR</span>
      {review && (
        <Link
          className={className}
          prefetch={false}
          href="/dashboard/rights-requests"
        >
          Huquq so‘rovlari
        </Link>
      )}
      {visible.map((g) => (
        <Link
          key={g.module}
          className={className}
          prefetch={false}
          href={"/dashboard/" + employeeRoutes[g.module]}
        >
          {moduleNames[g.module]}
        </Link>
      ))}
    </div>
  );
}
