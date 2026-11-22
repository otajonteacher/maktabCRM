"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { EmployeeCapability } from "@/lib/employee-capabilities";
import { DelegatedWorkspace } from "./delegated-workspace";
import { ChangeDialog } from "./security-rights";
import {
  useSecurity,
  Panel,
  Table,
  Pager,
  LoadError,
  Empty,
} from "./security-ui";
import { Row, when } from "@/lib/security-studio";
import s from "./security.module.css";
function ReviewList({ actorId }: { actorId: string }) {
  const [page, setPage] = useState(1),
    [decision, setDecision] = useState<Row | null>(null),
    load = useSecurity("/delegations/review?page=" + page),
    d = load.data;
  return (
    <div className={s.root}>
      <h1>Huquq so‘rovlari</h1>
      <p className={s.note}>
        Direktor yuborgan yoki birinchi tasdiqdan o‘tgan so‘rovlar. Qaror mavjud
        autentifikator bilan tasdiqlanadi.
      </p>
      {load.error ? (
        <LoadError error={load.error} reload={load.reload} />
      ) : !d ? (
        <Empty>So‘rovlar yuklanmoqda…</Empty>
      ) : (
        <Panel title={"Ko‘rib chiqish kerak · " + d.total}>
          <Table
            items={d.items}
            columns={[
              { title: "So‘rovchi", render: (r) => r.name },
              {
                title: "So‘rov",
                render: (r) => (
                  <>
                    <strong>
                      {r.kind === "USER_GRANTS"
                        ? "Xodimlarga qo‘shimcha huquq"
                        : r.kind === "GRANTS"
                          ? "Rol ruxsatlari"
                          : r.kind === "ROLE_ASSIGN"
                            ? "Rol biriktirish"
                            : "Eksport ruxsati"}
                    </strong>
                    <small>{r.reason}</small>
                    {r.note && <small>{r.note}</small>}
                  </>
                ),
              },
              { title: "Muddati", render: (r) => when(r.expiresAt) },
              {
                title: "Amal",
                render: (r) => (
                  <button
                    disabled={!r.canDecide}
                    onClick={() => setDecision(r)}
                  >
                    Ko‘rib chiqish
                  </button>
                ),
              },
            ]}
          />
          {!d.items.length && <Empty>Kutayotgan huquq so‘rovi yo‘q.</Empty>}
          <Pager data={d} onPage={setPage} />
        </Panel>
      )}
      {decision && (
        <ChangeDialog
          row={decision}
          actorId={actorId}
          onClose={() => setDecision(null)}
          onChanged={load.reload}
        />
      )}
    </div>
  );
}
export function EmployeeRightsReview() {
  const [data, setData] = useState<{
      me: { id: string; name: string; role: string };
      access: { key: string; name: string; grants: EmployeeCapability[] };
    } | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    Promise.all([
      api<{ id: string; name: string; role: string }>("/auth/me", {
        signal: c.signal,
      }),
      api<{
        access: { key: string; name: string; grants: EmployeeCapability[] };
      }>("/security-studio/access", { signal: c.signal }),
    ])
      .then(([me, { access }]) => {
        if (c.signal.aborted) return;
        if (access.key !== "DEPUTY")
          setError("Bu bo‘limga kirish ruxsati yo‘q.");
        else setData({ me, access });
      })
      .catch(() =>
        setError("Ma’lumot ochilmadi. Qayta kiring yoki ulanishni tekshiring."),
      );
    return () => c.abort();
  }, []);
  if (!data)
    return (
      <main className="loading" role={error ? "alert" : "status"}>
        {error || "Ruxsatlar tekshirilmoqda…"}
      </main>
    );
  return (
    <DelegatedWorkspace
      name={data.me.name}
      role={data.me.role}
      roleName={data.access.name}
      grants={data.access.grants}
      page="rights-requests"
      canReview
    >
      <ReviewList actorId={data.me.id} />
    </DelegatedWorkspace>
  );
}
