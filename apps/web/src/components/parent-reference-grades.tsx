"use client";
import { useState } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { ParentMeta, ParentGrades, GradeRow } from "@/lib/parent-portal";
import {
  v,
  Header,
  Button,
  Tabs,
  Pills,
  Card,
  Metrics,
  Badge,
  Table,
  Empty,
  Notice,
  useData,
  Load,
  useAction,
  downloadPersonal,
  number,
  shortDate,
  names,
} from "./parent-reference-ui";
const value = (r: GradeRow) =>
  r.finalState === "Yakunlangan" ? r.final : r.dailyAverage;
const average = (values: (number | null)[]) => {
  const xs = values.filter((x): x is number => x !== null);
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
};
export function ParentGradePage({ meta }: { meta: ParentMeta }) {
  const child = meta.children.find((c) => c.id === meta.childId)!,
    [term, setTerm] = useState(
      meta.terms.find(
        (t) =>
          t.startDate.slice(0, 10) <= meta.today &&
          t.endDate.slice(0, 10) >= meta.today,
      )?.id ??
        meta.terms[0]?.id ??
        "",
    ),
    [tab, setTab] = useState("subjects"),
    [subject, setSubject] = useState("");
  const root = "/parent-portal/grades?studentId=" + child.id,
    d = useData<ParentGrades>(root + (term ? "&termId=" + term : "")),
    all = useData<ParentGrades>(root),
    action = useAction(),
    selected = meta.terms.find((t) => t.id === term),
    rows = d.data?.rows ?? [],
    marks = (d.data?.marks ?? []).filter((m) => m.score !== null),
    currentMarks = marks.filter((m) => m.subjectId === subject),
    subjectRow = rows.find((r) => r.subjectId === subject),
    subjects = [...new Map(rows.map((r) => [r.subjectId, r])).values()],
    best = [...subjects]
      .filter((r) => value(r) !== null)
      .sort((a, b) => value(b)! - value(a)!)[0],
    previous = meta.terms[meta.terms.findIndex((t) => t.id === term) - 1],
    prevRows = all.data?.rows.filter((r) => r.termId === previous?.id) ?? [];
  const prev = average(prevRows.map(value)),
    delta =
      d.data?.average != null && prev != null ? d.data.average - prev : null,
    bySubjectPrevious = prevRows.find((r) => r.subjectId === subject),
    subjectDelta =
      subjectRow &&
      bySubjectPrevious &&
      value(subjectRow) != null &&
      value(bySubjectPrevious) != null
        ? value(subjectRow)! - value(bySubjectPrevious)!
        : null;
  const weak = [...currentMarks]
      .filter((m) => m.topic)
      .sort((a, b) => a.score! - b.score!)[0],
    subjectName = subjectRow?.subject ?? "Fan",
    title = subject ? subjectName : "Baholar",
    teachers = [
      ...new Set(currentMarks.map((m) => m.teacherName).filter(Boolean)),
    ].join(", "),
    homework = d.data?.homework.filter((h) => h.subjectId === subject) ?? [];
  const change = (id: string) => {
      setTerm(id);
      setSubject("");
    },
    pdf = () =>
      void action.run(() =>
        downloadPersonal("grades", child.id, {
          ...(term && tab === "subjects" ? { termId: term } : {}),
        }),
      ),
    trend = (xs: ParentGrades["marks"]) => {
      const data = [...xs]
          .filter((m) => m.score !== null)
          .sort((a, b) => a.date.localeCompare(b.date)),
        min = data.length
          ? Math.max(
              0,
              Math.floor(Math.min(...data.map((x) => x.score!)) / 5) * 5 - 5,
            )
          : 0;
      return data.length ? (
        <div className={v.chart}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={data}
              margin={{ top: 6, right: 8, left: -12, bottom: 0 }}
            >
              <CartesianGrid vertical={false} stroke="#edf1f8" />
              <XAxis
                dataKey="date"
                tickFormatter={shortDate}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                domain={[min, 100]}
                tickLine={false}
                axisLine={false}
                width={42}
              />
              <Tooltip labelFormatter={(x) => shortDate(String(x))} />
              <Line
                dataKey="score"
                name="Ball"
                stroke="#176b47"
                strokeWidth={1.8}
                dot={{ r: 2.5, fill: "white" }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <Empty>Fan bo‘yicha baho kiritilmagan.</Empty>
      );
    };
  const deltaBadge = (n: number | null) =>
    n === null ? null : (
      <Badge tone={n >= 0 ? "green" : "red"}>
        {n >= 0 ? "▲" : "▼"} {number(Math.abs(n), "%")}
      </Badge>
    );
  return (
    <div className={v.page}>
      <Header
        title={title}
        subtitle={
          subject ? (
            <>
              {selected?.name} · O‘qituvchi: {teachers || "Ma’lumot yo‘q"}
            </>
          ) : tab === "quarters" ? (
            "Choraklik va yillik natijalar"
          ) : (
            `${child.name} · ${selected?.name ?? "O‘quv yili"} · 100 ballik shkala`
          )
        }
        actions={
          subject ? (
            <Button onClick={() => setSubject("")}>‹ Baholarga qaytish</Button>
          ) : (
            <Button disabled={action.busy} onClick={pdf}>
              ↓ Qaydnoma (PDF)
            </Button>
          )
        }
      />
      {action.error && <Notice tone="red">{action.error}</Notice>}
      {!subject && (
        <Tabs
          items={[
            ["subjects", "Fanlar"],
            ["quarters", "Choraklik natijalar"],
          ]}
          value={tab}
          onChange={setTab}
        />
      )}
      {tab === "subjects" && !subject && (
        <Pills
          items={meta.terms}
          value={term}
          onChange={change}
          label="Chorak tanlash"
        />
      )}
      <Load {...d} />
      {tab === "quarters" && <Load {...all} />}
      {d.data &&
        (subject ? (
          <>
            <Metrics
              items={[
                {
                  label: "Chorak o‘rtachasi",
                  value: number(subjectRow ? value(subjectRow) : null, "%"),
                  tone: "green",
                  note: deltaBadge(subjectDelta),
                },
                { label: "Baholar soni", value: currentMarks.length },
                {
                  label: "Eng yuqori",
                  value: currentMarks.length
                    ? Math.max(...currentMarks.map((m) => m.score!))
                    : "—",
                },
                {
                  label: "Eng kuchsiz mavzu",
                  value: weak ? `${weak.topic} · ${weak.score}` : "—",
                  small: true,
                },
              ]}
            />
            <div className={`${v.two} ${v.wideLeft}`}>
              <Card title="Baholar dinamikasi" hint="ball">
                {trend(currentMarks)}
              </Card>
              <Card title="Mavzu va uy vazifasi">
                {homework.slice(0, 5).map((h) => (
                  <div className={v.row} key={h.id}>
                    <div>
                      <strong>
                        {shortDate(h.date)} · {h.topic || h.subjectName}
                      </strong>
                      <small>Uy vazifasi: {h.homework}</small>
                    </div>
                    <Badge>berilgan</Badge>
                  </div>
                ))}
                {!homework.length && <Empty>Uy vazifasi kiritilmagan.</Empty>}
              </Card>
            </div>
            <Card title="Baholar ro‘yxati">
              <Table heads={["Sana", "Tur", "Ball", "Dars"]}>
                {[...currentMarks]
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .map((m) => (
                    <tr key={m.id}>
                      <td>{shortDate(m.date)}</td>
                      <td>{m.assessment || names[m.kind ?? ""] || "Baho"}</td>
                      <td>{number(m.score)}</td>
                      <td>{m.ordinal ? m.ordinal + "-dars" : "—"}</td>
                    </tr>
                  ))}
              </Table>
              {!currentMarks.length && <Empty />}
            </Card>
          </>
        ) : tab === "subjects" ? (
          <>
            <Metrics
              items={[
                {
                  label: "O‘rtacha ball",
                  value: number(d.data.average, "%"),
                  tone: "green",
                  note: deltaBadge(delta),
                },
                { label: "Fanlar", value: subjects.length },
                {
                  label: "Eng yuqori",
                  value: best
                    ? best.subject + " · " + number(value(best))
                    : "—",
                  small: true,
                },
                {
                  label: "Baholar soni",
                  value: marks.length,
                  note: <Badge>{selected?.name ?? "O‘quv yili"}</Badge>,
                },
              ]}
            />
            <div className={`${v.two} ${v.gradeGrid}`}>
              <Card title="Fanlar bo‘yicha" hint="bosing: tafsilot">
                {subjects.map((r) => (
                  <button
                    key={r.subjectId}
                    className={v.subjectBar}
                    onClick={() => setSubject(r.subjectId)}
                  >
                    <span>{r.subject}</span>
                    <span className={v.track}>
                      <i
                        style={{
                          width:
                            Math.max(0, Math.min(100, value(r) ?? 0)) + "%",
                        }}
                      />
                    </span>
                    <strong>{number(value(r), "%")}</strong>
                  </button>
                ))}
                {!subjects.length && <Empty />}
              </Card>
              <Card title="So‘nggi baholar">
                <Table heads={["Sana", "Fan", "Turi", "Ball", "O‘qituvchi"]}>
                  {[...marks]
                    .sort((a, b) => b.date.localeCompare(a.date))
                    .slice(0, 6)
                    .map((m) => (
                      <tr key={m.id}>
                        <td>{shortDate(m.date)}</td>
                        <td>
                          <button
                            className={v.textButton}
                            onClick={() => setSubject(m.subjectId)}
                          >
                            {m.subjectName}
                          </button>
                        </td>
                        <td>{m.assessment || names[m.kind ?? ""] || "Baho"}</td>
                        <td data-tone="green">{number(m.score)}</td>
                        <td>{m.teacherName || "—"}</td>
                      </tr>
                    ))}
                </Table>
                {!marks.length && <Empty />}
              </Card>
            </div>
          </>
        ) : all.data ? (
          <>
            <Metrics
              items={[
                ...meta.terms.slice(0, 3).map((t) => {
                  const xs = all.data!.rows.filter((r) => r.termId === t.id),
                    closed =
                      xs.length > 0 &&
                      xs.every((r) => r.finalState === "Yakunlangan");
                  return {
                    label: t.name,
                    value: number(
                      closed ? average(xs.map((r) => r.final)) : null,
                      "%",
                    ),
                    tone: closed ? "green" : undefined,
                    note: (
                      <Badge tone={closed ? "green" : "blue"}>
                        {closed ? "yopilgan" : "kutilmoqda"}
                      </Badge>
                    ),
                  };
                }),
                {
                  label: "Yillik",
                  value: number(
                    average([
                      ...new Map(
                        all.data.rows.map((r) => [r.subjectId, r.annual]),
                      ).values(),
                    ]),
                    "%",
                  ),
                  tone: "green",
                },
              ]}
            />
            <Card title="Choraklik natijalar">
              <Table
                heads={["Fan", ...meta.terms.map((t) => t.name), "Yillik"]}
              >
                {[
                  ...new Map(
                    all.data.rows.map((r) => [r.subjectId, r.subject]),
                  ).entries(),
                ].map(([id, name]) => (
                  <tr key={id}>
                    <td>{name}</td>
                    {meta.terms.map((t) => {
                      const row = all.data!.rows.find(
                        (r) => r.subjectId === id && r.termId === t.id,
                      );
                      return (
                        <td
                          key={t.id}
                          data-tone={
                            row?.finalState === "Yakunlangan"
                              ? "green"
                              : undefined
                          }
                        >
                          {row?.finalState === "Yakunlangan"
                            ? number(row.final)
                            : "—"}
                        </td>
                      );
                    })}
                    <td>
                      {number(
                        all.data!.rows.find(
                          (r) => r.subjectId === id && r.annual !== null,
                        )?.annual,
                      )}
                    </td>
                  </tr>
                ))}
              </Table>
              {!all.data.rows.length && <Empty />}
            </Card>
          </>
        ) : null)}
    </div>
  );
}
