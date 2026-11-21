"use client";
import { useState } from "react";
import {
  Row,
  post,
  when,
  actionNames,
  downloadSecurity,
  today,
} from "@/lib/security-studio";
import {
  useSecurity,
  Tabs,
  Panel,
  Table,
  Tag,
  Metrics,
  Empty,
  LoadError,
  Pager,
  Modal,
  ReasonDialog,
  Switch,
} from "./security-ui";
import s from "./security.module.css";
const tabs = [
  ["all", "Hammasi"],
  ["security", "Kirish va xavfsizlik"],
  ["data", "Ma’lumot o‘zgarishi"],
  ["private", "Maxfiy ma’lumotni ko‘rish"],
  ["exports", "Eksport va yuklab olish"],
  ["rights", "Huquq o‘zgarishi"],
  ["system", "Tizim"],
];
export function SecurityExportDialog({
  section,
  onClose,
}: {
  section: "users" | "audit" | "sessions";
  onClose: () => void;
}) {
  const [format, setFormat] = useState("XLSX"),
    [approval, setApproval] = useState(""),
    [result, setResult] = useState<Row | null>(null),
    changes = useSecurity<Row>("/changes");
  if (result?.downloaded)
    return (
      <Modal title="Eksport tayyor" onClose={onClose} small>
        <p className={s.note}>
          Fayl suv belgisi bilan yuklandi. Eksport tarixga yozildi.
        </p>
        <footer className={s.modalFoot}>
          <button onClick={onClose} className={s.primary}>
            Yopish
          </button>
        </footer>
      </Modal>
    );
  return (
    <ReasonDialog
      title={section === "audit" ? "Jurnal eksporti (tasdiq bilan)" : "Eksport"}
      description="Sabab, alohida ruxsat va suv belgisi bilan"
      label="Yuklab olish"
      onClose={onClose}
      onSave={async (reason) =>
        setResult(
          await downloadSecurity({
            section,
            format,
            reason,
            ...(approval ? { approvalId: approval } : {}),
            ...(section === "audit" ? { from: today(), to: today() } : {}),
          }),
        )
      }
    >
      <div className={s.chips}>
        <button
          type="button"
          className={format === "XLSX" ? s.selected : ""}
          onClick={() => setFormat("XLSX")}
        >
          Excel
        </button>
        <button
          type="button"
          className={format === "PDF" ? s.selected : ""}
          onClick={() => setFormat("PDF")}
        >
          PDF
        </button>
      </div>
      <label className={s.kv}>
        <span>Telefon raqamlarini niqoblash</span>
        <Switch
          checked
          disabled
          label="Telefon niqobi majburiy"
          onChange={() => {}}
        />
      </label>
      <p className={s.note}>
        Faylga foydalanuvchi ismi, vaqt va kuzatuv kodi qo‘yiladi. Kunlik eksport
        soni cheklanmagan. PDF: 500, Excel: 10 000 qatorgacha.
      </p>
      <p className={s.warning}>
        500 dan ortiq qator yoki jurnal eksporti ikkinchi shaxs tasdig‘ini talab
        qiladi.
      </p>
      {changes.data?.items?.some(
        (x: Row) => x.kind === "EXPORT" && x.state === "APPROVED",
      ) && (
        <label>
          Tasdiqlangan so‘rov
          <select
            value={approval}
            onChange={(e) => setApproval(e.target.value)}
          >
            <option value="">Yangi so‘rov</option>
            {changes.data.items
              .filter((x: Row) => x.kind === "EXPORT" && x.state === "APPROVED")
              .map((x: Row) => (
                <option key={x.id} value={x.id}>
                  {x.targetId} · {when(x.createdAt)}
                </option>
              ))}
          </select>
        </label>
      )}
      {result && !result.downloaded && (
        <p className={s.note}>
          {result.message ?? "Tasdiq so‘rovi yaratildi."}{" "}
          <a href="/dashboard/users/permissions">
            Huquqlar → Ruxsat so‘rovlari
          </a>
        </p>
      )}
    </ReasonDialog>
  );
}
function AuditDetail({
  id,
  onClose,
  onEntity,
}: {
  id: string;
  onClose: () => void;
  onEntity: (entity: string) => void;
}) {
  const load = useSecurity<Row>("/audit/" + id),
    d = load.data;
  return (
    <Modal
      title={d ? "JR-" + d.sequence : "Yozuv tafsiloti"}
      subtitle={
        d
          ? when(d.createdAt) + " · " + (actionNames[d.action] ?? d.action)
          : undefined
      }
      onClose={onClose}
    >
      {load.error ? (
        <LoadError error={load.error} reload={load.reload} />
      ) : !d ? (
        <Empty>Yozuv yuklanmoqda…</Empty>
      ) : (
        <>
          <div className={s.two}>
            <div className={s.kv}>
              <span>Kim</span>
              <strong>
                {d.actorName} · {d.actorRole}
              </strong>
            </div>
            <div className={s.kv}>
              <span>Obyekt</span>
              <strong>{d.entityId}</strong>
            </div>
            <div className={s.kv}>
              <span>IP</span>
              <code>{d.ip}</code>
            </div>
            <div className={s.kv}>
              <span>Qurilma</span>
              <strong>{d.device}</strong>
            </div>
          </div>
          <h3>O‘ZGARISH</h3>
          <Table
            items={[
              ...new Set([
                ...Object.keys(d.before ?? {}),
                ...Object.keys(d.after ?? {}),
              ]),
            ].map((k) => ({
              id: k,
              key: k,
              before: d.before?.[k],
              after: d.after?.[k],
            }))}
            columns={[
              { title: "Maydon", render: (r) => r.key },
              {
                title: "Eski qiymat",
                render: (r) => (
                  <del>{r.before === undefined ? "—" : String(r.before)}</del>
                ),
              },
              {
                title: "Yangi qiymat",
                render: (r) => (
                  <strong>
                    {r.after === undefined ? "—" : String(r.after)}
                  </strong>
                ),
              },
            ]}
          />
          {d.reason && <p>Sabab: {d.reason}</p>}
          <p className={s.note}>
            Yozuv audit zanjirining bir qismi. Parol, kod va token
            ko‘rsatilmaydi. Yozuvni tahrirlash yoki o‘chirish amali yo‘q.
          </p>
          <footer className={s.modalFoot}>
            <small>
              Natija:{" "}
              {d.result === "SUCCESS" ? "Muvaffaqiyatli" : "Rad etilgan"}
            </small>
            <button
              onClick={() => {
                onEntity(d.entityId);
                onClose();
              }}
            >
              Shu obyekt tarixi
            </button>
            <button className={s.primary} onClick={onClose}>
              Yopish
            </button>
          </footer>
        </>
      )}
    </Modal>
  );
}
export function SecurityAudit({ revision }: { revision: number }) {
  const [tab, setTab] = useState("all"),
    [search, setSearch] = useState(""),
    [from, setFrom] = useState(today),
    [to, setTo] = useState(today),
    [page, setPage] = useState(1),
    [entity, setEntity] = useState(""),
    [detail, setDetail] = useState("");
  const q = new URLSearchParams({
      tab,
      page: String(page),
      ...(search ? { search } : {}),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      ...(entity ? { entity } : {}),
    }),
    load = useSecurity("/audit?" + q, revision),
    data = load.data;
  return (
    <>
      <Tabs
        items={tabs.filter(
          ([k]) => !data?.securityOnly || k === "all" || k === "security",
        )}
        value={tab}
        onChange={(v) => {
          setTab(v);
          setPage(1);
        }}
      />
      <div className={s.note}>
        🔒 Jurnal o‘zgarmas: yozuvlarni o‘zgartirish yoki o‘chirib bo‘lmaydi.
        Jurnalni ko‘rish ham jurnalga yoziladi.{" "}
        <Tag tone={data?.checkpoint?.signature ? "green" : "amber"}>
          {data?.checkpoint?.signature
            ? "Kunlik imzo ✓"
            : "Kunlik tekshiruv kutilmoqda"}
        </Tag>
      </div>
      <div className={s.filters}>
        <label>
          <small>Dan</small>{" "}
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
            aria-label="Audit boshlanish sanasi"
          />
        </label>
        <label>
          <small>Gacha</small>{" "}
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
            aria-label="Audit tugash sanasi"
          />
        </label>
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Obyekt kodi, ism yoki amal bo‘yicha qidirish…"
          aria-label="Jurnal qidirish"
        />
        {entity && (
          <button onClick={() => setEntity("")}>Obyekt filtri ×</button>
        )}
      </div>
      {load.error ? (
        <LoadError error={load.error} reload={load.reload} />
      ) : !data ? (
        <Empty>Jurnal yuklanmoqda…</Empty>
      ) : (
        <>
          {["private", "exports"].includes(tab) && (
            <Metrics items={data.metrics} />
          )}
          <Panel
            title={tabs.find((x) => x[0] === tab)?.[1] ?? "Yozuvlar"}
            action={<small>{data.total} ta yozuv</small>}
          >
            <Table
              items={data.items}
              columns={[
                { title: "Vaqt", render: (r) => when(r.createdAt) },
                {
                  title: "Kim",
                  render: (r) => (
                    <>
                      <strong>{r.actorName}</strong> <Tag>{r.actorRole}</Tag>
                    </>
                  ),
                },
                {
                  title: "Amal",
                  render: (r) => actionNames[r.action] ?? r.action,
                },
                { title: "Obyekt", render: (r) => <small>{r.entityId}</small> },
                {
                  title: tab === "data" ? "Eski → yangi" : "O‘zgarish",
                  render: (r) => r.summary,
                },
                { title: "IP", render: (r) => <code>{r.ip}</code> },
                { title: "Natija", render: (r) => <Tag state={r.result} /> },
                {
                  title: "",
                  render: (r) => (
                    <button onClick={() => setDetail(r.id)}>Ko‘rish</button>
                  ),
                },
              ]}
            />
            <Pager data={data} onPage={setPage} />
            <small>
              Maxfiy qiymatlar jurnal proyeksiyasida yashiriladi. Arxiv tarixi
              bazada kamida 10 yil saqlanadi.
            </small>
          </Panel>
        </>
      )}
      {detail && (
        <AuditDetail
          id={detail}
          onClose={() => setDetail("")}
          onEntity={(e) => {
            setEntity(e);
            setPage(1);
          }}
        />
      )}
    </>
  );
}
