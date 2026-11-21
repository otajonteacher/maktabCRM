"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { DeputyMeta } from "@/lib/deputy";
import {
  KpiCycle,
  KpiMatrix,
  KpiMatrixRow,
  KpiCell,
  KpiCriterion,
  KpiOverview,
} from "@/lib/kpi-studio";
import {
  Heading,
  Stats,
  Card,
  Tabs,
  Table,
  Button,
  Notice,
  Modal,
  Empty,
  Loading,
  Pager,
  Tag,
  useLoad,
  s,
  fmt,
  date,
  post,
  message,
} from "./deputy-ui";
export function DeputyKpiPage({ meta }: { meta: DeputyMeta }) {
  const [tab, setTab] = useState("manual"),
    [cycle, setCycle] = useState(""),
    [page, setPage] = useState(1),
    [rev, refresh] = useState(0),
    [spec, setSpec] = useState(false),
    [rating, setRating] = useState<{
      person: KpiMatrixRow;
      cell: KpiCell;
      criterion: KpiCriterion;
    } | null>(null),
    cycles = useLoad<{ items: KpiCycle[] }>(
      meta.kpi.read ? "/kpi/studio/cycles" : null,
    ),
    matrix = useLoad<KpiMatrix>(
      cycle ? "/kpi/studio/cycles/" + cycle + "/matrix?page=" + page : null,
      rev,
    ),
    overview = useLoad<KpiOverview>(
      cycle ? "/kpi/studio/cycles/" + cycle : null,
      rev,
    );
  useEffect(() => {
    if (!cycle && cycles.data?.items.length)
      setCycle(
        cycles.data.items.find((c) => c.stage === "MANUAL")?.id ??
          cycles.data.items[0].id,
      );
  }, [cycles.data, cycle]);
  const data = matrix.data,
    progress = overview.data?.progress ?? [],
    total = progress.reduce((n, p) => n + p.total, 0),
    done = progress.reduce((n, p) => n + p.done, 0),
    deadline = cycles.data?.items.find((c) => c.id === cycle)?.deadline;
  return (
    <>
      <Heading
        title="Xodimlar KPI"
        subtitle="Faqat sizga biriktirilgan qo‘lda baholanadigan mezonlar. Yakuniy tasdiq direktorda"
        actions={
          <Button disabled={!data} onClick={() => setSpec(true)}>
            Shablonni ko‘rish
          </Button>
        }
      />
      <Tabs
        items={[
          ["manual", "Qo‘lda baholash"],
          ["results", "Natijalar"],
        ]}
        value={tab}
        onChange={setTab}
      />
      {!meta.kpi.read ? (
        <Notice>
          Direktor KPI ko‘rish va baholash vakolatini hamda tegishli mezonlarni
          biriktirgach, ular shu yerda ko‘rinadi.
        </Notice>
      ) : (
        <>
          <div className={s.filters}>
            <select
              value={cycle}
              aria-label="KPI davri"
              onChange={(e) => {
                setCycle(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Davrni tanlang</option>
              {cycles.data?.items.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>
          <Stats
            items={[
              {
                label: "Baholanmagan",
                value: Math.max(0, total - done),
                tone: "amber",
                note: deadline ? (
                  <Tag tone="amber">muddat {date(deadline)}</Tag>
                ) : undefined,
              },
              { label: "Baholangan", value: done },
              {
                label: "Yakuniy tasdiq",
                value: "direktor",
                note: <Tag>siz baholab yuborasiz</Tag>,
              },
            ]}
          />
          {cycles.error ? (
            <Loading error={cycles.error} />
          ) : !cycle ? (
            <Empty>
              Baholash davri yoki sizga biriktirilgan mezonlar mavjud emas.
            </Empty>
          ) : !data ? (
            <Loading error={matrix.error} />
          ) : (
            <Card
              title={
                tab === "manual"
                  ? "Qo‘lda baholanadigan mezonlar"
                  : "Biriktirilgan o‘qituvchilar natijalari"
              }
            >
              <Table
                columns={
                  tab === "manual"
                    ? ["Xodim", "Mezon", "Maksimal", "Holat", "Amal"]
                    : ["Xodim", "Davr", "Ball", "Holat"]
                }
              >
                {data.items
                  .filter((p) => p.person.staffType === "TEACHER")
                  .flatMap((p) =>
                    tab === "results"
                      ? [
                          <tr key={p.id}>
                            <td>
                              <strong>{p.person.name}</strong>
                            </td>
                            <td>{data.cycle.title}</td>
                            <td>{fmt(p.score)}</td>
                            <td>
                              <Tag>
                                {data.cycle.stage === "CLOSED"
                                  ? "Yakunlangan"
                                  : "Hisoblanmoqda"}
                              </Tag>
                            </td>
                          </tr>,
                        ]
                      : p.cells.map((cell) => {
                          const k = data.criteria.find(
                            (k) => k.key === cell.criterionKey,
                          );
                          if (!k || k.type === "AUTO") return null;
                          return (
                            <tr key={cell.assignmentId}>
                              <td>
                                <strong>{p.person.name}</strong>
                              </td>
                              <td>{k.name}</td>
                              <td>{k.weight} ball</td>
                              <td>
                                <Tag
                                  tone={
                                    cell.points === null ? "amber" : "green"
                                  }
                                >
                                  {cell.points === null
                                    ? "Baholanmagan"
                                    : "Baholandi: " + fmt(cell.points)}
                                </Tag>
                              </td>
                              <td>
                                <Button
                                  primary={cell.points === null}
                                  disabled={
                                    !meta.kpi.write ||
                                    data.cycle.stage !== "MANUAL" ||
                                    p.excluded ||
                                    p.eligibility.state !== "ELIGIBLE"
                                  }
                                  onClick={() =>
                                    setRating({ person: p, cell, criterion: k })
                                  }
                                >
                                  {cell.points === null
                                    ? "Baholash"
                                    : "Ko‘rish / tahrirlash"}
                                </Button>
                              </td>
                            </tr>
                          );
                        }),
                  )}
              </Table>
              {!data.items.length && (
                <Empty>Biriktirilgan qo‘lda baholash vazifalari yo‘q.</Empty>
              )}
              <Pager
                page={page}
                total={data.total}
                hasNext={page < data.pages}
                onChange={setPage}
              />
              <p className={s.small}>
                Avtomatik mezonlarni tizim hisoblaydi. Qo‘lda baholash va har
                bir o‘zgarish tarixda saqlanadi.
              </p>
            </Card>
          )}
        </>
      )}
      {spec && data && (
        <Modal
          title="KPI shabloni"
          subtitle={data.cycle.title}
          close={() => setSpec(false)}
        >
          <Table columns={["Mezon", "Turi", "Maksimal"]}>
            {data.criteria.map((k) => (
              <tr key={k.key}>
                <td>{k.name}</td>
                <td>{k.type === "AUTO" ? "Avtomatik" : "Qo‘lda"}</td>
                <td>{k.weight}</td>
              </tr>
            ))}
          </Table>
          <footer>
            <Button onClick={() => setSpec(false)}>Yopish</Button>
          </footer>
        </Modal>
      )}
      {rating && data && (
        <RatingDialog
          {...rating}
          cycleId={cycle}
          today={meta.today}
          from={overview.data?.cycle.term.startDate.slice(0, 10) ?? meta.today}
          until={overview.data?.cycle.term.endDate.slice(0, 10) ?? meta.today}
          close={() => setRating(null)}
          saved={() => {
            setRating(null);
            refresh((n) => n + 1);
          }}
        />
      )}
    </>
  );
}
const observationFields = [
  "Dars maqsadi va tuzilishi",
  "O‘quvchilarni jalb qilish",
  "Metodika va ko‘rgazma",
  "Vaqtdan foydalanish",
  "Xulosa va uy vazifasi",
];
function RatingDialog({
  person,
  cell,
  criterion: k,
  cycleId,
  today,
  from,
  until,
  close,
  saved,
}: {
  person: KpiMatrixRow;
  cell: KpiCell;
  criterion: KpiCriterion;
  cycleId: string;
  today: string;
  from: string;
  until: string;
  close: () => void;
  saved: () => void;
}) {
  const stored = cell.comment.split("\n"),
    hasObservation =
      stored[0]?.startsWith("Ochiq dars: ") && stored.length >= 6;
  const openLesson = /ochiq\s*dars/i.test(k.name) && k.method !== "BOOLEAN",
    [scores, setScores] = useState<number[]>(
      hasObservation
        ? stored
            .slice(1, 6)
            .map((line) => Number(line.match(/: ([1-5])\/5$/)?.[1] ?? 0))
        : [0, 0, 0, 0, 0],
    ),
    [points, setPoints] = useState(
      cell.points == null ? "" : String(cell.points),
    ),
    [rubric, setRubric] = useState(cell.rubricLevel ?? 0),
    [comment, setComment] = useState(
      hasObservation ? stored.slice(6).join("\n") : cell.comment,
    ),
    [day, setDay] = useState(
      hasObservation ? stored[0].slice(12) : until < today ? until : today,
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const average = scores.every((n) => n > 0)
      ? scores.reduce((n, s) => n + s, 0) / scores.length
      : null,
    weighted =
      average == null ? null : Math.round((average / 5) * k.weight * 100) / 100;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (openLesson)
        await api(
          "/deputy/kpi/observation",
          post({
            cycleId,
            assignmentId: cell.assignmentId,
            version: cell.version,
            date: day,
            scores,
            comment,
          }),
        );
      else
        await api(
          "/kpi/studio/cycles/" + cycleId + "/ratings",
          post({
            reason: "O‘rinbosar qo‘lda baholashi",
            cells: [
              {
                assignmentId: cell.assignmentId,
                version: cell.version,
                points: Number(points),
                comment,
                ...(rubric ? { rubricLevel: rubric } : {}),
              },
            ],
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
      title={openLesson ? "Ochiq darsni baholash" : k.name + " · baholash"}
      subtitle={
        person.person.name +
        " · " +
        person.person.subjects.map((s) => s.name).join(", ")
      }
      close={close}
      busy={busy}
    >
      <form onSubmit={submit}>
        {cell.points !== null && (
          <Notice>
            Oldingi ball: {fmt(cell.points)} / {k.weight}. Yangi baholash
            oldingi qiymatni tarixda saqlaydi.
          </Notice>
        )}
        {openLesson ? (
          <>
            <label className={s.field}>
              Kuzatilgan dars sanasi
              <input
                required
                type="date"
                min={from}
                max={until < today ? until : today}
                value={day}
                onChange={(e) => setDay(e.target.value)}
              />
            </label>
            <p className={s.small}>MEZONLAR (1–5)</p>
            {observationFields.map((title, i) => (
              <div className={s.rubric} key={title}>
                <span>{title}</span>
                <div role="group" aria-label={title}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      type="button"
                      key={n}
                      aria-label={title + ": " + n}
                      aria-pressed={scores[i] === n}
                      onClick={() =>
                        setScores((v) => v.map((old, j) => (i === j ? n : old)))
                      }
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <Notice tone="green">
              <div className={s.actions}>
                <span>Jami: {fmt(average)} / 5</span>
                <strong style={{ marginLeft: "auto" }}>
                  KPI ga qo‘shiladigan ball: {fmt(weighted)} / {k.weight}
                </strong>
              </div>
            </Notice>
          </>
        ) : k.method === "RUBRIC" ? (
          <label className={s.field}>
            Baholash darajasi
            <select
              required
              value={rubric || ""}
              onChange={(e) => {
                const level = k.rubric.find(
                  (x) => x.level === Number(e.target.value),
                );
                setRubric(level?.level ?? 0);
                setPoints(
                  level
                    ? String(Math.round(level.percent * k.weight) / 100)
                    : "",
                );
              }}
            >
              <option value="">Darajani tanlang</option>
              {k.rubric.map((r) => (
                <option key={r.level} value={r.level}>
                  {r.description} · {r.percent}%
                </option>
              ))}
            </select>
          </label>
        ) : k.method === "BOOLEAN" ? (
          <label className={s.field}>
            Natija
            <select
              required
              value={points}
              onChange={(e) => setPoints(e.target.value)}
            >
              <option value="">Tanlang</option>
              <option value="0">Yo‘q · 0 ball</option>
              <option value={k.weight}>Ha · {k.weight} ball</option>
            </select>
          </label>
        ) : (
          <label className={s.field}>
            Ball *
            <input
              required
              type="number"
              step="0.01"
              min={0}
              max={k.weight}
              value={points}
              onChange={(e) => setPoints(e.target.value)}
            />
          </label>
        )}
        <label className={s.field}>
          Izoh
          <textarea
            maxLength={500}
            placeholder="Kuchli tomonlar va tavsiyalar..."
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
        </label>
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <footer>
          <Button disabled={busy} onClick={close}>
            Bekor qilish
          </Button>
          <Button
            primary
            type="submit"
            disabled={busy || (openLesson && average === null)}
          >
            Baholashni yuborish
          </Button>
        </footer>
      </form>
    </Modal>
  );
}
