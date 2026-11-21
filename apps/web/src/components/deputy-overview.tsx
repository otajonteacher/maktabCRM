"use client";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import type { Detail } from "@/lib/bulletin";
import { api } from "@/lib/api";
import {
  DeputyHome,
  DeputyMeta,
  Approvals,
  Approval,
  DeputyStudents,
} from "@/lib/deputy";
import {
  Heading,
  Stats,
  Tag,
  Card,
  Tabs,
  Table,
  Button,
  Notice,
  Modal,
  Empty,
  Loading,
  useLoad,
  s,
  fmt,
  date,
  post,
  message,
  labels,
} from "./deputy-ui";
export function AttendanceBars({
  classes,
}: {
  classes: NonNullable<DeputyHome["attendance"]>["classes"];
}) {
  return (
    <>
      <div className={s.legend}>
        {[
          ["#6bc79d", "Keldi"],
          ["#9aafe7", "Sababli"],
          ["#ed705e", "Sababsiz"],
          ["#ffc76a", "Kechikdi"],
        ].map(([color, label]) => (
          <span key={label}>
            <i style={{ background: color }} />
            {label}
          </span>
        ))}
      </div>
      {classes.length ? (
        classes.map((c) => (
          <div key={c.id} className={s.barRow}>
            <span>{c.code}</span>
            <div
              className={s.attBar}
              aria-label={`${c.code}: ${fmt(c.rate, "%")}`}
              title={`Keldi: ${c.present}, sababli: ${c.excused}, sababsiz: ${c.absent}, kechikdi: ${c.late}, belgilanmagan: ${c.unknown}`}
            >
              <i
                style={{
                  background: "#6bc79d",
                  width:
                    (c.total
                      ? (Math.max(0, c.present - c.late) / c.total) * 100
                      : 0) + "%",
                }}
              />
              <i
                style={{
                  background: "#9aafe7",
                  width: (c.total ? (c.excused / c.total) * 100 : 0) + "%",
                }}
              />
              <i
                style={{
                  background: "#ed705e",
                  width: (c.total ? (c.absent / c.total) * 100 : 0) + "%",
                }}
              />
              <i
                style={{
                  background: "#ffc76a",
                  width: (c.total ? (c.late / c.total) * 100 : 0) + "%",
                }}
              />
            </div>
            <b>{fmt(c.rate, "%")}</b>
          </div>
        ))
      ) : (
        <Empty>Bugun uchun darslar yo‘q.</Empty>
      )}
    </>
  );
}
export function DeputyHomePage({
  data,
  error,
  meta,
}: {
  data: DeputyHome | null;
  error: string;
  meta: DeputyMeta;
}) {
  const risk = useLoad<DeputyStudents>(
    meta.permissions.students?.read && meta.permissions.points?.read
      ? "/deputy/students?status=TASK"
      : null,
  );
  const [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  async function remind() {
    setBusy(true);
    try {
      const d = await api<{ count: number }>(
        "/attendance/remind",
        post({ date: meta.today }),
      );
      setNotice(`${d.count} ta eslatma tayyorlandi.`);
    } catch (e) {
      setNotice(message(e));
    } finally {
      setBusy(false);
    }
  }
  if (!data) return <Loading error={error} />;
  const a = data.attendance,
    j = data.journal,
    missing = a?.classes.filter((c) => c.missing > 0) ?? [];
  return (
    <>
      <Heading
        title={
          "Xayrli kun, " +
          (meta.profile.name.split(" ")[1] ?? meta.profile.name.split(" ")[0])
        }
        subtitle={
          (() => {
            const d = new Date(meta.today + "T12:00:00Z"),
              days = [
                "Yakshanba",
                "Dushanba",
                "Seshanba",
                "Chorshanba",
                "Payshanba",
                "Juma",
                "Shanba",
              ],
              months = [
                "yanvar",
                "fevral",
                "mart",
                "aprel",
                "may",
                "iyun",
                "iyul",
                "avgust",
                "sentyabr",
                "oktyabr",
                "noyabr",
                "dekabr",
              ];
            return `${days[d.getUTCDay()]}, ${d.getUTCDate()}-${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
          })() +
          " · " +
          (meta.profile.position || "Direktor o‘rinbosari")
        }
        actions={
          <>
            <Link className={s.button} href="/dashboard/approvals">
              Tasdiqlashlar
            </Link>
            <Link
              className={`${s.button} ${s.primary}`}
              href="/dashboard/schedule/substitutions"
            >
              Zamena tayinlash
            </Link>
          </>
        }
      />
      <Stats
        items={[
          {
            label: "Maktab davomati (bugun)",
            value: fmt(a?.summary.rate, "%"),
            tone: "green",
            note: (
              <Tag tone="green">
                {fmt(a?.summary.present)} / {fmt(a?.summary.total)} o‘quvchi
              </Tag>
            ),
          },
          {
            label: "Tasdiq kutayotgan",
            value: data.approvals.total,
            note: <Tag tone="amber">sizning qaroringiz</Tag>,
          },
          {
            label: "Zamena kerak",
            value: data.replacementNeed,
            tone: "red",
            note: <Tag tone="red">bugun</Tag>,
          },
          {
            label: "Jurnal to‘ldirilmagan",
            value: fmt(j?.missing),
            tone: "amber",
            note: <Tag tone="amber">shu oy · dars</Tag>,
          },
        ]}
      />
      {notice && <Notice>{notice}</Notice>}
      <div className={s.two}>
        <Card
          title="Parallellar bo‘yicha bugungi davomat"
          aside={<small>%</small>}
        >
          {a ? (
            <AttendanceBars
              classes={Array.from(new Set(a.classes.map((c) => c.grade)))
                .sort((x, y) => x - y)
                .map((grade) => {
                  const rows = a.classes.filter((c) => c.grade === grade),
                    sum = (
                      key:
                        | "present"
                        | "known"
                        | "total"
                        | "unknown"
                        | "absent"
                        | "excused"
                        | "late"
                        | "missing",
                    ) => rows.reduce((n, c) => n + c[key], 0);
                  return {
                    id: String(grade),
                    code: grade + "-sinf",
                    grade,
                    homeroom: "",
                    sources: [],
                    present: sum("present"),
                    known: sum("known"),
                    total: sum("total"),
                    unknown: sum("unknown"),
                    absent: sum("absent"),
                    excused: sum("excused"),
                    late: sum("late"),
                    missing: sum("missing"),
                    rate: sum("known")
                      ? Math.round((sum("present") / sum("known")) * 1000) / 10
                      : null,
                  };
                })}
            />
          ) : (
            <Empty>Davomatni ko‘rish huquqi berilmagan.</Empty>
          )}
          {missing.length > 0 && (
            <Notice tone="amber">
              <div className={s.actions}>
                <span>
                  {missing.length} ta sinf davomati to‘liq belgilanmagan:{" "}
                  {missing.map((c) => c.code).join(", ")}
                </span>
                <Button disabled={busy} onClick={() => void remind()}>
                  Eslatma yuborish
                </Button>
              </div>
            </Notice>
          )}
        </Card>
        <Card title="Tasdiqlash markazi">
          {data.approvals.items.map((x) => (
            <div key={x.kind + x.id} className={s.approvalItem}>
              <div>
                <Tag
                  tone={
                    x.kind === "point"
                      ? "red"
                      : x.kind === "appeal"
                        ? "amber"
                        : "blue"
                  }
                >
                  {kindName[x.kind]}
                </Tag>{" "}
                <strong>{x.title}</strong>
                <p>
                  {x.description} · {x.requester}
                </p>
              </div>
              <Link
                className={s.button}
                href={"/dashboard/approvals?item=" + x.id}
              >
                Ko‘rish
              </Link>
            </div>
          ))}
          {!data.approvals.items.length && (
            <Empty>Tasdiq kutayotgan so‘rovlar yo‘q.</Empty>
          )}
          <Link className={s.textLink} href="/dashboard/approvals">
            Hammasi: Tasdiqlashlar ›
          </Link>
        </Card>
      </div>
      <div className={s.three}>
        <Card title="Dars almashtirish">
          {data.absences.map((x) => (
            <div className={s.listItem} key={x.id}>
              <strong>{x.teacher}</strong>
              <p>
                {labels[x.reason] ?? x.reason} · {x.needed} darsga zamena kerak
              </p>
              <Link
                className={s.textLink}
                href="/dashboard/schedule/substitutions"
              >
                Bugungi darslarni ko‘rish ›
              </Link>
            </div>
          ))}
          {!data.absences.length && (
            <Empty>Bugun yo‘qligi tasdiqlangan o‘qituvchi yo‘q.</Empty>
          )}
        </Card>
        <Card title="Chora vazifasi bor o‘quvchilar">
          {risk.error ? (
            <Notice tone="red">{risk.error}</Notice>
          ) : (
            risk.data?.items.slice(0, 4).map((x) => (
              <div className={s.listItem} key={x.id}>
                <div>
                  <strong>
                    {x.name} · {x.classCode}
                  </strong>
                  <Tag tone="amber">{fmt(x.balance)}</Tag>
                </div>
                <p>Intizom bo‘yicha chora vazifasi</p>
              </div>
            ))
          )}
          {!risk.data?.items.length && <Empty>Faol chora vazifasi yo‘q.</Empty>}
          <Link className={s.textLink} href="/dashboard/students?tab=TASK">
            O‘quvchilarni ko‘rish ›
          </Link>
        </Card>
        <Card title="Imtihonlar bu hafta">
          {data.exams.map((x) => (
            <div className={s.listItem} key={x.id}>
              <strong>{x.name}</strong>
              <p>
                {date(x.startsAt)} · {x.subject}
              </p>
            </div>
          ))}
          {!data.exams.length && (
            <Empty>Yaqin yetti kunda imtihon rejalashtirilmagan.</Empty>
          )}
        </Card>
      </div>
    </>
  );
}
const kindName: Record<string, string> = {
  appeal: "E’tiroz",
  point: "Jarima va rag‘bat",
  bulletin: "Xabar va e’lon",
  journal: "Jurnal",
  absence: "Zamena va ta’til",
};
export function DeputyApprovalsPage() {
  const [tab, setTab] = useState(
      () => new URLSearchParams(window.location.search).get("tab") ?? "all",
    ),
    [history, setHistory] = useState(false),
    [revision, refresh] = useState(0),
    [kind, setKind] = useState(""),
    [requester, setRequester] = useState(""),
    [due, setDue] = useState(""),
    [selected, setSelected] = useState<Approval | null>(null),
    [initialChoice, setInitialChoice] = useState<string | undefined>(),
    requested = useRef(new URLSearchParams(window.location.search).get("item")),
    data = useLoad<Approvals>(
      history ? "/deputy/history" : "/deputy/approvals",
      revision,
    );
  useEffect(() => {
    if (data.data && requested.current) {
      const found = data.data.items.find((x) => x.id === requested.current);
      requested.current = null;
      if (found) {
        setInitialChoice(
          new URLSearchParams(window.location.search).get("action") ??
            undefined,
        );
        setSelected(found);
      }
    }
  }, [data.data]);
  function open(row: Approval, choice?: string) {
    setInitialChoice(choice);
    setSelected(row);
  }
  const items =
    data.data?.items.filter(
      (x) =>
        (tab === "all" || x.kind === tab) &&
        (!kind || x.kind === kind) &&
        (!requester || x.requester === requester) &&
        (!due ||
          (!!x.deadline &&
            Date.parse(x.deadline) - Date.now() < Number(due) * 86400000)),
    ) ?? [];
  const appeals = items.filter((x) => x.kind === "appeal"),
    counts = data.data?.counts ?? {};
  return (
    <>
      <Heading
        title={history ? "Qaror tarixi" : "Tasdiqlash markazi"}
        subtitle="Sizning qaroringizni kutayotgan so‘rovlar bir joyda"
        actions={
          <Button
            onClick={() => {
              setHistory(!history);
              setSelected(null);
            }}
          >
            {history ? "Kutilayotgan so‘rovlar" : "Qaror tarixi"}
          </Button>
        }
      />
      <Tabs
        value={tab}
        onChange={(v) => {
          setTab(v);
          setKind("");
        }}
        items={[
          ["all", "Hammasi " + (data.data?.total ?? "")],
          ["point", "Jarima va rag‘bat " + (counts.point ?? 0)],
          ["appeal", "E’tirozlar " + (counts.appeal ?? 0)],
          ["bulletin", "Xabar va e’lonlar " + (counts.bulletin ?? 0)],
          ["journal", "Jurnal tuzatish " + (counts.journal ?? 0)],
          ["absence", "Zamena va ta’til " + (counts.absence ?? 0)],
        ]}
      />
      <Stats
        items={
          tab === "appeal"
            ? [
                {
                  label: "Kutayotgan e’tirozlar",
                  value: counts.appeal ?? "—",
                  tone: "amber",
                  note: <Tag tone="amber">3 kunlik muddat</Tag>,
                },
                {
                  label: "Shu chorak ko‘rilgan",
                  value: data.data?.summary.reviewed ?? "—",
                },
                { label: "Qoldirilgan", value: data.data?.summary.kept ?? "—" },
                {
                  label: "O‘zgartirilgan / bekor",
                  value: data.data?.summary.changed ?? "—",
                },
              ]
            : [
                { label: "Jami kutayotgan", value: data.data?.total ?? "—" },
                {
                  label: "Ustuvor",
                  value:
                    data.data?.items.filter((x) => x.severity === "HEAVY")
                      .length ?? "—",
                  tone: "red",
                  note: <Tag tone="red">og‘ir mezon</Tag>,
                },
                {
                  label: "Muddati yaqin",
                  value:
                    data.data?.items.filter(
                      (x) =>
                        x.deadline &&
                        Date.parse(x.deadline) - Date.now() <= 2 * 86400000,
                    ).length ?? "—",
                  tone: "amber",
                  note: <Tag tone="amber">1–2 kun</Tag>,
                },
                {
                  label: "Bugun hal qilingan",
                  value: data.data?.summary.todayResolved ?? "—",
                  tone: "green",
                },
              ]
        }
      />
      {!data.data ? (
        <Loading error={data.error} />
      ) : (
        <>
          <div className={s.filters}>
            <select
              aria-label="So‘rov turi"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
            >
              <option value="">Turi</option>
              {Object.entries(kindName).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select
              aria-label="Kim so‘ragan"
              value={requester}
              onChange={(e) => setRequester(e.target.value)}
            >
              <option value="">Kim so‘ragan</option>
              {[...new Set(data.data.items.map((x) => x.requester))].map(
                (x) => (
                  <option key={x}>{x}</option>
                ),
              )}
            </select>
            <select
              aria-label="Muddat"
              value={due}
              onChange={(e) => setDue(e.target.value)}
            >
              <option value="">Muddat</option>
              <option value="1">1 kun ichida</option>
              <option value="2">2 kun ichida</option>
              <option value="3">3 kun ichida</option>
            </select>
          </div>
          {tab === "appeal" ? (
            <div className={`${s.two} ${s.equal}`}>
              {appeals.map((x) => (
                <Card key={x.id}>
                  <div className={s.actions}>
                    <strong>
                      {x.studentName} · {x.classCode}
                    </strong>
                    <Tag tone="amber">{x.title}</Tag>
                  </div>
                  <Notice>Ota-ona izohi: {x.appeal?.reason || "—"}</Notice>
                  {x.note && (
                    <Notice tone="amber">Yozuv izohi: {x.note}</Notice>
                  )}
                  <div className={s.actions}>
                    <Button primary={!history} onClick={() => open(x)}>
                      {history ? "Qarorni ko‘rish" : "Ko‘rib chiqish"}
                    </Button>
                    <Link
                      className={s.button}
                      href={
                        "/dashboard/students?q=" +
                        encodeURIComponent(x.studentName ?? "")
                      }
                    >
                      O‘quvchi kartasi
                    </Link>
                  </div>
                </Card>
              ))}
              {!appeals.length && (
                <Card>
                  <Empty>E’tirozlar mavjud emas.</Empty>
                </Card>
              )}
            </div>
          ) : (
            <Card
              title={history ? "Qarorlar" : "Kutayotgan so‘rovlar"}
              aside={
                <small>
                  {items.length} / {data.data.total} ko‘rsatilgan
                </small>
              }
            >
              <Table
                columns={["Turi", "So‘rov", "Kim", "Sana", "Muddat", "Amal"]}
              >
                {items.map((x) => (
                  <tr key={x.kind + x.id}>
                    <td>
                      <Tag
                        tone={
                          x.kind === "point"
                            ? "red"
                            : x.kind === "appeal"
                              ? "amber"
                              : "blue"
                        }
                      >
                        {kindName[x.kind]}
                      </Tag>
                    </td>
                    <td>
                      <strong>{x.title}</strong>
                      <small>{x.description}</small>
                    </td>
                    <td>{x.requester}</td>
                    <td>{date(x.date)}</td>
                    <td>
                      {x.deadline ? (
                        <Tag tone="amber">{date(x.deadline)}</Tag>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <div className={s.actions}>
                        <Button onClick={() => open(x)}>Ko‘rish</Button>
                        {!history && (
                          <>
                            <Button
                              green
                              onClick={() =>
                                open(
                                  x,
                                  x.kind === "appeal" ? "KEEP" : "APPROVE",
                                )
                              }
                            >
                              ✓ Tasdiqlash
                            </Button>
                            <Button
                              ariaLabel={"Rad etish: " + x.title}
                              onClick={() =>
                                open(
                                  x,
                                  x.kind === "appeal" ? "CANCEL" : "REJECT",
                                )
                              }
                            >
                              ×
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </Table>
              {!items.length && <Empty>Tanlovga mos so‘rovlar yo‘q.</Empty>}
            </Card>
          )}
        </>
      )}
      {selected && (
        <ApprovalDialog
          row={selected}
          initialChoice={initialChoice}
          history={history}
          close={() => setSelected(null)}
          saved={() => {
            setSelected(null);
            refresh((n) => n + 1);
          }}
        />
      )}
    </>
  );
}
export function ApprovalDialog({
  row,
  initialChoice,
  history,
  close,
  saved,
}: {
  row: Approval;
  initialChoice?: string;
  history?: boolean;
  close: () => void;
  saved: () => void;
}) {
  const bulletin = useLoad<Detail>(
    row.kind === "bulletin" ? "/bulletin/posts/" + row.id : null,
  );
  const [choice, setChoice] = useState(
      (row.kind === "appeal"
        ? ["KEEP", "CHANGE", "CANCEL"]
        : ["APPROVE", "REJECT"]
      ).includes(initialChoice ?? "")
        ? initialChoice!
        : row.kind === "appeal"
          ? "KEEP"
          : "APPROVE",
    ),
    [points, setPoints] = useState(row.points ?? 1),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (row.kind === "point" || row.kind === "appeal")
        await api(
          "/discipline/records/" + row.id + "/change",
          post({
            version: row.version,
            action:
              row.kind === "point"
                ? choice === "APPROVE"
                  ? "APPROVE"
                  : "VOID"
                : choice,
            reason,
            ...(choice === "CHANGE" ? { points } : {}),
          }),
        );
      else if (row.kind === "bulletin") {
        const preview =
          choice === "APPROVE"
            ? await api<{ fingerprint: string }>(
                "/bulletin/posts/" + row.id + "/ready",
                post({}),
              )
            : null;
        await api(
          "/bulletin/posts/" +
            row.id +
            "/" +
            (choice === "APPROVE" ? "approve" : "reject"),
          post({
            key: crypto.randomUUID(),
            version: row.version,
            reason,
            ...(preview ? { fingerprint: preview.fingerprint } : {}),
          }),
        );
      } else if (row.kind === "absence")
        await api(
          "/substitutions/absence/" +
            row.id +
            "/" +
            (choice === "APPROVE" ? "approve" : "cancel"),
          post({ version: row.version, reason }),
        );
      else if (row.kind === "journal")
        await api(
          "/deputy/requests/" + row.id + "/decide",
          post({
            version: row.version,
            decision: choice === "APPROVE" ? "APPROVED" : "REJECTED",
            reason,
          }),
        );
      saved();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        row.kind === "appeal"
          ? "E’tirozni ko‘rib chiqish"
          : "So‘rovni ko‘rib chiqish"
      }
      subtitle={row.description + " · " + row.title}
      wide={row.kind === "appeal"}
      close={close}
      busy={busy}
    >
      <form onSubmit={submit}>
        <div className={`${s.two} ${s.equal}`}>
          <section>
            <h3 className={s.small}>YOZUV</h3>
            <div className={s.facts}>
              <div>
                <span>Sana</span>
                <strong>{date(row.date)}</strong>
              </div>
              <div>
                <span>Kim so‘ragan</span>
                <strong>{row.requester}</strong>
              </div>
              <div>
                <span>Asos</span>
                <strong>{row.title}</strong>
              </div>
            </div>
            {row.appeal && (
              <>
                <h3 className={s.small}>OTA-ONA IZОHI</h3>
                <Notice>{row.appeal.reason || "—"}</Notice>
                <p className={s.small}>
                  {row.appeal.hasDocument
                    ? "Hujjat biriktirilgan"
                    : "Hujjat yo‘q"}
                </p>
                {row.appeal.hasDocument && (
                  <a
                    className={s.button}
                    href={
                      "/api/discipline/records/" + row.id + "/appeal/document"
                    }
                  >
                    Hujjatni ko‘rish
                  </a>
                )}
              </>
            )}
            {row.note && <Notice tone="amber">Yozuv izohi: {row.note}</Notice>}
          </section>
          <section>
            {history ? (
              <>
                <h3 className={s.small}>QAROR</h3>
                <Tag>{labels[row.state] ?? row.state}</Tag>
                <Notice>
                  {row.appeal?.decisionReason || "Qaror saqlangan."}
                </Notice>
              </>
            ) : (
              <>
                <h3 className={s.small}>QAROR</h3>
                {(row.kind === "appeal"
                  ? [
                      ["KEEP", "Qoldirish", "Yozuv o‘zgarmaydi"],
                      ["CHANGE", "O‘zgartirish", "Mezon doirasida yangi ball"],
                      ["CANCEL", "Bekor qilish", "Yozuv hisoblanmaydi"],
                    ]
                  : [
                      ["APPROVE", "Tasdiqlash", "So‘rov tasdiqlanadi"],
                      ["REJECT", "Rad etish", "So‘rov rad etiladi"],
                    ]
                ).map(([id, title, hint]) => (
                  <label className={s.choice} key={id}>
                    <input
                      type="radio"
                      name="decision"
                      checked={choice === id}
                      onChange={() => setChoice(id)}
                    />
                    <div>
                      <strong>{title}</strong>
                      <small>{hint}</small>
                    </div>
                  </label>
                ))}
                {choice === "CHANGE" && (
                  <label className={s.field}>
                    Yangi ball
                    <input
                      type="number"
                      required
                      min={row.minimum ?? 1}
                      max={row.maximum ?? 1000}
                      value={points}
                      onChange={(e) => setPoints(Number(e.target.value))}
                    />
                  </label>
                )}
                <label className={s.field}>
                  Qaror sababi *
                  <textarea
                    required
                    minLength={5}
                    maxLength={300}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                {row.kind === "appeal" && (
                  <Notice>Qaror ota-onaga kabinetida ko‘rinadi.</Notice>
                )}
              </>
            )}
          </section>
        </div>
        {error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )}
        <footer>
          <Button disabled={busy} onClick={close}>
            {history ? "Yopish" : "Bekor qilish"}
          </Button>
          {!history && (
            <Button primary disabled={busy} type="submit">
              Qarorni saqlash
            </Button>
          )}
        </footer>
      </form>
    </Modal>
  );
}
