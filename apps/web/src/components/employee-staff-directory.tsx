"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { EmployeeCapability } from "@/lib/employee-capabilities";
import {
  StaffDirectoryPage,
  StaffDirectoryRow,
  staffTypes,
} from "@/lib/staff-directory";
import { StaffEditor, StaffExport } from "./staff-manager";
import {
  ReasonDialog,
  Panel,
  Table,
  Pager,
  LoadError,
  Empty,
} from "./security-ui";
import s from "./security.module.css";
export function EmployeeStaffDirectory({
  permissions,
}: {
  permissions: EmployeeCapability;
}) {
  const [page, setPage] = useState(1),
    [query, setQuery] = useState(""),
    [search, setSearch] = useState(""),
    [revision, setRevision] = useState(0),
    [data, setData] = useState<StaffDirectoryPage | null>(null),
    [error, setError] = useState(""),
    [editor, setEditor] = useState<StaffDirectoryRow | null | undefined>(),
    [exporting, setExporting] = useState(false),
    [busy, setBusy] = useState(false),
    [remove, setRemove] = useState<StaffDirectoryRow | null>(null),
    [confirmation, setConfirmation] = useState("");
  const can = (action: string) =>
    permissions.delegatedActions?.includes(action) ?? false;
  useEffect(() => {
    const c = new AbortController();
    setData(null);
    setError("");
    api<StaffDirectoryPage>(
      "/staff/directory?page=" +
        page +
        (query ? "&q=" + encodeURIComponent(query) : ""),
      { signal: c.signal },
    )
      .then(setData)
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [page, query, revision]);
  const refresh = () => setRevision((v) => v + 1);
  return (
    <div className={s.root}>
      <div className="page-heading">
        <div>
          <h1>Xodimlar</h1>
          <p>Kadrlar ro‘yxati va direktor bergan amallar</p>
        </div>
        <div>
          {can("export") && (
            <button onClick={() => setExporting(true)}>Eksport</button>
          )}
          {can("create") && (
            <button className={s.primary} onClick={() => setEditor(null)}>
              + Yangi xodim
            </button>
          )}
        </div>
      </div>
      <form
        className={s.filters}
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(search.trim());
          setPage(1);
        }}
      >
        <input
          aria-label="Xodim qidirish"
          maxLength={100}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Ism, familiya yoki kod…"
        />
        <button>Qidirish</button>
      </form>
      {error ? (
        <LoadError error={error} reload={refresh} />
      ) : !data ? (
        <Empty>Yuklanmoqda…</Empty>
      ) : (
        <Panel title={"Xodimlar · " + data.total}>
          <Table
            items={data.items}
            columns={[
              { title: "Kod", render: (r) => r.employeeNo },
              {
                title: "Xodim",
                render: (r) =>
                  [r.lastName, r.firstName, r.middleName]
                    .filter(Boolean)
                    .join(" "),
              },
              {
                title: "Turi",
                render: (r) =>
                  staffTypes[r.staffType as keyof typeof staffTypes],
              },
              {
                title: "Fanlar",
                render: (r) =>
                  r.subjects
                    .map((x: { subject: { name: string } }) => x.subject.name)
                    .join(", "),
              },
              {
                title: "Amal",
                render: (r) => (
                  <>
                    {can("update") && (
                      <button onClick={() => setEditor(r as StaffDirectoryRow)}>
                        Tahrirlash
                      </button>
                    )}
                    {can("archive") && (
                      <button
                        onClick={() => {
                          setConfirmation("");
                          setRemove(r as StaffDirectoryRow);
                        }}
                      >
                        O‘chirish
                      </button>
                    )}
                  </>
                ),
              },
            ]}
          />
          <Pager
            data={{ ...data, hasNext: page < data.pages }}
            onPage={setPage}
          />
        </Panel>
      )}
      {editor !== undefined && (
        <StaffEditor
          delegated
          row={editor}
          onClose={() => setEditor(undefined)}
          onSaved={() => {
            setEditor(undefined);
            refresh();
          }}
        />
      )}
      {exporting && (
        <div className="sd-export-anchor">
          <StaffExport
            filters={{ q: query, staffType: "", employmentStatus: "" }}
            total={data?.total ?? 0}
            allTotal={data?.allTotal ?? 0}
            onClose={() => {
              if (!busy) setExporting(false);
            }}
            onBusy={setBusy}
          />
        </div>
      )}
      {remove && (
        <ReasonDialog
          title="Xodimni o‘chirish"
          description={remove.lastName + " " + remove.firstName}
          onClose={() => setRemove(null)}
          onSave={async (reason) => {
            await api("/staff/" + remove.id, {
              method: "DELETE",
              body: JSON.stringify({
                version: remove.version,
                confirmation,
                reason,
              }),
            });
            setRemove(null);
            refresh();
          }}
        >
          <label>
            O‘chirishni tasdiqlash uchun xodim kodi
            <input
              required
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value.toUpperCase())}
              placeholder={remove.employeeNo.toUpperCase()}
            />
          </label>
        </ReasonDialog>
      )}
    </div>
  );
}
