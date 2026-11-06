"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { CommunityAccess } from "@/lib/community";
import { kpi, KpiMeta } from "@/lib/kpi-studio";
import { post, errorMessage } from "@/lib/staff-hub";
import { KpiTemplates } from "./kpi-studio-templates";
import { KpiEvaluationStudio } from "./kpi-studio-evaluation";
import { KpiResultsStudio } from "./kpi-studio-results";
import { LegacyKpiManager } from "./kpi-legacy-manager";
import s from "./staff-hub.module.css";
import c from "./kpi-studio.module.css";
export function KpiManager({
  view,
  access,
  personal = false,
}: {
  view: string;
  access: CommunityAccess;
  personal?: boolean;
}) {
  const [meta, setMeta] = useState<KpiMeta | null>(null),
    [error, setError] = useState(""),
    [revision, refresh] = useState(0),
    [reminders, setReminders] = useState<
      { id: string; cycleId: string; body: string; readAt: string | null }[]
    >([]);
  useEffect(() => {
    if (personal) return;
    const a = new AbortController();
    api<KpiMeta>(kpi + "/meta", { signal: a.signal })
      .then(setMeta)
      .catch((e) => {
        if (!a.signal.aborted) setError(errorMessage(e));
      });
    api<{ items: typeof reminders }>(kpi + "/reminders", { signal: a.signal })
      .then((x) => setReminders(x.items))
      .catch((e) => {
        if (!a.signal.aborted) setError(errorMessage(e));
      });
    return () => a.abort();
  }, [personal, revision]);
  if (view === "archive")
    return (
      <LegacyKpiManager view="results" access={access} personal={personal} />
    );
  return (
    <div className={s.root + " " + c.root}>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {!personal && reminders.some((x) => !x.readAt) && (
        <details className={s.card}>
          <summary>
            KPI eslatmalari · {reminders.filter((x) => !x.readAt).length}
          </summary>
          {reminders
            .filter((x) => !x.readAt)
            .map((x) => (
              <div className={s.between} key={x.id}>
                <a href={"/dashboard/kpi/evaluation?cycleId=" + x.cycleId}>
                  {x.body}
                </a>
                <button
                  onClick={() =>
                    void api(kpi + "/reminders/" + x.id + "/read", post({}))
                      .then(() => refresh((n) => n + 1))
                      .catch((e) => setError(errorMessage(e)))
                  }
                >
                  O‘qildi
                </button>
              </div>
            ))}
        </details>
      )}
      {personal ? (
        <KpiResultsStudio personal />
      ) : !meta ? (
        <p role="status">KPI yuklanmoqda…</p>
      ) : view === "criteria" ? (
        <KpiTemplates meta={meta} refresh={() => refresh((n) => n + 1)} />
      ) : view === "evaluation" ? (
        <KpiEvaluationStudio meta={meta} />
      ) : (
        <KpiResultsStudio meta={meta} />
      )}
    </div>
  );
}
