"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { office, Birthdays } from "@/lib/staff-office";
export function StaffTodayBirthdays() {
  const [data, setData] = useState<Birthdays | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    api<Birthdays>(office + "/birthdays", { signal: ac.signal })
      .then(setData)
      .catch(() => {});
    return () => ac.abort();
  }, []);
  if (!data?.todayItems.length) return null;
  return (
    <section className="dh-card" style={{ background: "#fff7e6", padding: 14 }}>
      <div className="dh-card-heading">
        <h2>Bugungi tug‘ilgan kunlar · {data.summary.today}</h2>
        <a href="/dashboard/staff?tab=birthdays">Tabriklash →</a>
      </div>
      <p style={{ fontSize: 12 }}>
        {data.todayItems
          .slice(0, 5)
          .map((p) => p.name + " · " + p.typeName)
          .join(" · ")}
      </p>
    </section>
  );
}
