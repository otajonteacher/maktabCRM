"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { post, errorMessage, shortDate } from "@/lib/staff-hub";
import { staffTypes } from "@/lib/staff-directory";
import {
  kpi,
  KpiMeta,
  KpiSpec,
  KpiTemplate,
  KpiCriterion,
  KpiGroup,
  KpiCycle,
  KpiComputed,
  kpiFormat,
  kpiMethodNames,
  kpiTypeNames,
  kpiPercent,
  kpiRubric,
} from "@/lib/kpi-studio";
import { KpiDialog, KpiWeights, KpiAction } from "./kpi-studio-common";
import s from "./staff-hub.module.css";
import c from "./kpi-studio.module.css";
const round = (n: number) => Math.round(n * 100) / 100;
export function KpiTemplates({
  meta,
  refresh,
}: {
  meta: KpiMeta;
  refresh: () => void;
}) {
  const [selected, setSelected] = useState(""),
    [spec, setSpec] = useState<KpiSpec | null>(null),
    [year, setYear] = useState(
      meta.years.find((y) => y.status === "ACTIVE")?.id ||
        meta.years[0]?.id ||
        "",
    ),
    [dirty, setDirty] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [editor, setEditor] = useState<{
      criterion: KpiCriterion;
      groupKey: string;
      isNew: boolean;
    } | null>(null),
    [groupEditor, setGroupEditor] = useState(false),
    [setup, setSetup] = useState<
      "STARTERS" | "NEW" | "COPY" | "SAVE_VERSION" | null
    >(null),
    [action, setAction] = useState<{
      title: string;
      act: (reason: string) => Promise<unknown>;
    } | null>(null),
    [calculator, setCalculator] = useState(false);
  const templates = meta.templates.filter(
      (t) =>
        meta.terms.find((x) => x.id === t.effectiveTermId)?.academicYearId ===
        year,
    ),
    latest = [
      ...new Map(
        templates
          .map((t) => t.templateKey)
          .map((key) => [key, templates.find((t) => t.templateKey === key)!]),
      ).values(),
    ],
    template = meta.templates.find((t) => t.id === selected),
    period = meta.terms.find((t) => t.id === template?.effectiveTermId),
    nextTerm = meta.terms
      .filter((t) => period && t.startDate > period.startDate)
      .sort((a, b) => a.startDate.localeCompare(b.startDate))[0],
    total = spec?.groups.reduce((n, g) => n + g.weight, 0) || 0,
    root = meta.access.director || !!meta.access.prepare;
  useEffect(() => {
    if (!templates.some((t) => t.id === selected))
      setSelected(latest[0]?.id || "");
  }, [year, meta]);
  useEffect(() => {
    const t = meta.templates.find((t) => t.id === selected);
    setSpec(t ? structuredClone(t.spec) : null);
    setDirty(false);
  }, [selected, meta]);
  function change(next: KpiSpec) {
    setSpec(next);
    setDirty(true);
  }
  async function save() {
    if (!template || !spec) return;
    if (template.status !== "DRAFT") {
      setSetup("SAVE_VERSION");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api(
        kpi + "/templates/" + template.id,
        post({
          version: template.version,
          spec,
          reason: "KPI shabloni va mezonlari yangilandi",
        }),
      );
      setNotice(
        "Shablon qoralamasi saqlandi. Tasdiqlangach yangi siklda ishlatiladi.",
      );
      refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  function editCriterion(groupKey: string, k: KpiCriterion, isNew = false) {
    setEditor({ criterion: structuredClone(k), groupKey, isNew });
  }
  function criterionSaved(k: KpiCriterion, groupKey: string) {
    if (!spec || !editor) return;
    const groups = spec.groups
      .map((g) => ({
        ...g,
        criteria: g.criteria.filter((x) => x.key !== editor.criterion.key),
      }))
      .map((g) => {
        if (g.key === groupKey) g.criteria.push(k);
        g.weight = round(
          g.criteria
            .filter((x) => x.status === "ACTIVE")
            .reduce((n, x) => n + x.weight, 0),
        );
        return g;
      });
    change({ ...spec, groups });
    setEditor(null);
  }
  function newCriterion() {
    if (!spec?.groups.length) return;
    editCriterion(
      spec.groups[0].key,
      {
        key:
          "criterion_" + crypto.randomUUID().replaceAll("-", "").slice(0, 20),
        name: "",
        type: "MANUAL",
        source: "MANUAL",
        method: "RUBRIC",
        weight: 0,
        zero: 0,
        target: 100,
        deduction: 2,
        automaticShare: 50,
        status: "ACTIVE",
        steps: [],
        rubric: kpiRubric(),
        subjectIds: [],
        position: "",
        homeroomOnly: false,
      },
      true,
    );
  }
  const count = (t: KpiTemplate) =>
    meta.staffCounts
      .filter((p) => t.spec.staffTypes.includes(p.staffType))
      .reduce((n, p) => n + p.count, 0);
  return (
    <>
      <header className={s.heading}>
        <div>
          <p className={s.muted}>Xodimlar KPI › KPI mezonlari</p>
          <h1>KPI mezonlari</h1>
          <p className={s.help}>
            Xodim turi bo‘yicha KPI shablonlari: guruhlar, mezonlar va vaznlar
          </p>
        </div>
        {root && (
          <div className={s.actions}>
            <button onClick={() => setSetup("STARTERS")}>
              Tayyor shablonlar
            </button>
            <button onClick={() => setSetup("COPY")}>
              O‘tgan yildan nusxa
            </button>
            <button className={s.primary} onClick={() => setSetup("NEW")}>
              + Yangi shablon
            </button>
          </div>
        )}
      </header>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className={s.notice} role="status">
          {notice}
        </p>
      )}
      <div className={c.templateLayout}>
        <aside className={s.card + " " + s.stack}>
          <div className={s.between}>
            <h2>Shablonlar</h2>
            <select
              aria-label="KPI shablonlari o‘quv yili"
              style={{ maxWidth: 115 }}
              value={year}
              onChange={(e) => setYear(e.target.value)}
            >
              {meta.years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                </option>
              ))}
            </select>
          </div>
          <div className={c.templateList}>
            {latest.map((t) => (
              <button
                className={c.templateButton}
                key={t.id}
                aria-pressed={
                  selected === t.id || template?.templateKey === t.templateKey
                }
                onClick={() => {
                  setSelected(t.id);
                  setNotice("");
                }}
              >
                <strong>{t.spec.name}</strong>
                <div className={s.between}>
                  <small>
                    {count(t)} xodim · {t.revision}-versiya
                  </small>
                  <span className={s.tag + " " + s.green}>Yig‘indi 100% ✓</span>
                </div>
                {t.status === "DRAFT" && (
                  <span className={s.help}>Qoralama</span>
                )}
              </button>
            ))}
            {!latest.length && (
              <p className={s.help}>
                Bu yil uchun shablon yo‘q. Tayyor shablondan boshlang yoki
                oldingi yil nusxasini oling.
              </p>
            )}
          </div>
          <p className={s.help}>
            Shablon xodim turiga tayinlanadi. O‘zgarish faqat keyingi davrga
            qo‘llanadi.
          </p>
        </aside>
        <section className={s.card + " " + s.stack}>
          {template && spec ? (
            <>
              <div className={s.heading}>
                <div>
                  <div className={c.captionRow}>
                    <h2>{spec.name}</h2>
                    <span
                      className={
                        s.tag +
                        " " +
                        (template.status === "APPROVED" ? s.green : s.yellow)
                      }
                    >
                      {template.status === "APPROVED"
                        ? "Faol"
                        : template.status === "ARCHIVED"
                          ? "Arxiv"
                          : "Qoralama"}
                    </span>
                    <span className={s.tag}>{template.revision}-versiya</span>
                  </div>
                  <p className={s.help}>
                    {count(template)} xodimga tegishli · choraklik ·{" "}
                    {period?.name || "Davr"}dan amal qiladi
                    {template.approvedAt ? " · direktor tasdiqlagan" : ""}
                  </p>
                </div>
                <div className={s.actions}>
                  <button onClick={() => setCalculator(true)}>
                    Namuna kalkulyator
                  </button>
                  {root && (
                    <>
                      <button
                        className={s.primary}
                        disabled={busy || !dirty || total !== 100}
                        onClick={() => void save()}
                      >
                        {busy ? "Saqlanmoqda…" : "Saqlash"}
                      </button>
                      {meta.access.director && template.status === "DRAFT" && (
                        <button
                          disabled={dirty || busy}
                          onClick={() =>
                            setAction({
                              title: "Shablonni tasdiqlash",
                              act: (reason) =>
                                api(
                                  kpi +
                                    "/templates/" +
                                    template.id +
                                    "/approve",
                                  post({ version: template.version, reason }),
                                ),
                            })
                          }
                        >
                          Tasdiqlash
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
              <div className={c.toolbar}>
                <label className={s.help}>
                  Versiya
                  <select
                    aria-label="Shablon versiyasi"
                    value={selected}
                    onChange={(e) => setSelected(e.target.value)}
                  >
                    {templates
                      .filter((t) => t.templateKey === template.templateKey)
                      .map((t) => (
                        <option value={t.id} key={t.id}>
                          {t.revision}-versiya ·{" "}
                          {
                            meta.terms.find((x) => x.id === t.effectiveTermId)
                              ?.name
                          }{" "}
                          ·{" "}
                          {t.status === "DRAFT"
                            ? "Qoralama"
                            : t.status === "APPROVED"
                              ? "Tasdiqlangan"
                              : "Arxiv"}
                        </option>
                      ))}
                  </select>
                </label>
                {dirty && (
                  <span className={c.saveNotice}>
                    Saqlanmagan o‘zgarishlar bor
                  </span>
                )}
              </div>
              <KpiWeights spec={spec} />
              <div className={s.between}>
                <span
                  className={
                    s.tag + " " + (round(total) === 100 ? s.green : s.yellow)
                  }
                >
                  Yig‘indi {kpiFormat(total)}% {round(total) === 100 ? "✓" : ""}
                </span>
                <span className={s.help}>
                  Qo‘shimcha yutuqlar: +{spec.settings.bonusCap} ballgacha (jami
                  100 dan oshmaydi)
                </span>
              </div>
              {spec.groups.map((g, i) => (
                <details className={c.group} key={g.key} open={i < 3}>
                  <summary>
                    <span>{g.name}</span>
                    <small>
                      {kpiFormat(g.weight)}% · {g.criteria.length} mezon
                      {g.weight === 0 ? " · keyingi bosqich" : ""}
                    </small>
                  </summary>
                  <div className={s.tableWrap}>
                    <table className={s.table + " " + c.criteriaTable}>
                      <thead>
                        <tr>
                          <th>Mezon</th>
                          <th>Tur</th>
                          <th>Manba</th>
                          <th>Hisoblash</th>
                          <th>Ball</th>
                          <th>
                            <span className="sr-only">Tahrirlash</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.criteria.map((k) => (
                          <tr key={k.key}>
                            <td>
                              {k.name}
                              {k.homeroomOnly && (
                                <small className={c.smallLabel}>
                                  Sinf rahbarlari uchun
                                </small>
                              )}
                            </td>
                            <td>
                              <span
                                className={
                                  s.tag +
                                  " " +
                                  (k.type === "AUTO"
                                    ? s.green
                                    : k.type === "MANUAL"
                                      ? s.blue
                                      : s.yellow)
                                }
                              >
                                {kpiTypeNames[k.type]}
                              </span>
                            </td>
                            <td>
                              {meta.sources.find((x) => x.key === k.source)
                                ?.name || k.source}
                              {k.status !== "ACTIVE" && (
                                <small className={c.smallLabel}>
                                  {k.status === "DRAFT" ? "Qoralama" : "Arxiv"}
                                </small>
                              )}
                            </td>
                            <td>
                              {kpiMethodNames[k.method]}
                              {k.method === "LINEAR"
                                ? " · " + k.zero + " → " + k.target
                                : k.method === "DEDUCTION"
                                  ? " · −" + k.deduction + " ball"
                                  : k.method === "RUBRIC"
                                    ? " 1–" + k.rubric.length
                                    : ""}
                            </td>
                            <td>{kpiFormat(k.weight)}</td>
                            <td>
                              {root && (
                                <button
                                  className={s.icon}
                                  aria-label={k.name + " mezonini tahrirlash"}
                                  onClick={() => editCriterion(g.key, k)}
                                >
                                  <Pencil size={13} />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              ))}
              {root && (
                <div className={s.row}>
                  <button onClick={() => setGroupEditor(true)}>
                    + Guruh qo‘shish
                  </button>
                  <button
                    disabled={
                      spec.groups.flatMap((g) => g.criteria).length >= 30
                    }
                    onClick={newCriterion}
                  >
                    + Mezon qo‘shish
                  </button>
                </div>
              )}
              <details className={c.group}>
                <summary>
                  <span>Shkala va mukofot tavsiyasi</span>
                </summary>
                <fieldset
                  disabled={!root}
                  className={c.settingsGrid}
                  style={{ marginTop: 12 }}
                >
                  {(
                    [
                      ["excellent", "A’lo chegarasi"],
                      ["good", "Yaxshi chegarasi"],
                      ["satisfactory", "Qoniqarli chegarasi"],
                      ["commentHigh", "Yuqori ballga izoh (%)"],
                      ["commentLow", "Past ballga izoh (%)"],
                      ["conflict", "Farqli baholar chegarasi"],
                      ["bonusCap", "Qo‘shimcha yutuq chegarasi"],
                      ["minimumWorkPercent", "Minimal ishlagan kun (%)"],
                      ["probationMonths", "Sinov davri (oy)"],
                      ["excellentBonus", "A’lo: mukofot (%)"],
                      ["goodBonus", "Yaxshi: mukofot (%)"],
                      ["satisfactoryBonus", "Qoniqarli: mukofot (%)"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key}>
                      {label}
                      <input
                        type="number"
                        step={
                          ["probationMonths", "minimumWorkPercent"].includes(
                            key,
                          )
                            ? 1
                            : 0.01
                        }
                        min={0}
                        max={
                          key === "bonusCap"
                            ? 10
                            : key === "probationMonths"
                              ? 6
                              : 100
                        }
                        value={spec.settings[key]}
                        onChange={(e) =>
                          change({
                            ...spec,
                            settings: {
                              ...spec.settings,
                              [key]: Number(e.target.value),
                            },
                          })
                        }
                      />
                    </label>
                  ))}
                </fieldset>
              </details>
              <p className={c.mutedNote}>
                So‘rov va hamkasb baholashi boshlanishida o‘chirilgan. Ularning
                ulushi faol mezonlarga taqsimlangan. Ma’lumoti yo‘q ko‘rsatkich
                nol deb olinmaydi.
              </p>
            </>
          ) : (
            <div className={s.empty}>
              Avval shablon yarating yoki chapdan tanlang.
            </div>
          )}
        </section>
      </div>
      <p className={s.help}>
        Avtomatik mezonlar tizim ma’lumotidan hisoblanadi. “O‘sish” ko‘rsatkichi
        sinfning oldingi natijasi va parallel sinflar bilan taqqoslash uchun
        qo‘shilgan.
      </p>
      {editor && spec && (
        <KpiCriterionEditor
          initial={editor.criterion}
          groupKey={editor.groupKey}
          spec={spec}
          meta={meta}
          subtitle={
            spec.name +
            " · " +
            spec.groups.find((g) => g.key === editor.groupKey)?.name
          }
          effective={
            template?.status === "DRAFT" ? period?.name : nextTerm?.name
          }
          close={() => setEditor(null)}
          saved={criterionSaved}
        />
      )}{" "}
      {groupEditor && spec && (
        <KpiGroupDialog
          close={() => setGroupEditor(false)}
          saved={(g) => {
            change({ ...spec, groups: [...spec.groups, g] });
            setGroupEditor(false);
          }}
        />
      )}
      {setup && (
        <KpiTemplateSetup
          mode={setup}
          meta={meta}
          current={template}
          spec={spec}
          nextTermId={nextTerm?.id}
          close={() => setSetup(null)}
          done={(id) => {
            setSetup(null);
            setSelected(id);
            setNotice(
              "Yangi qoralama versiya yaratildi. Mezonlarni tekshirib, tasdiqlang.",
            );
            refresh();
          }}
        />
      )}
      {action && (
        <KpiAction
          title={action.title}
          description="Tasdiqlangan versiya saqlanadi. Keyingi o‘zgarish uchun yangi davrga versiya yaratiladi."
          act={action.act}
          close={() => setAction(null)}
          done={() => {
            setAction(null);
            refresh();
          }}
        />
      )}
      {calculator && spec && (
        <KpiTemplateCalculator spec={spec} close={() => setCalculator(false)} />
      )}
    </>
  );
}
function KpiGroupDialog({
  close,
  saved,
}: {
  close: () => void;
  saved: (g: KpiGroup) => void;
}) {
  const [name, setName] = useState(""),
    [color, setColor] = useState("#35559c");
  return (
    <KpiDialog title="Guruh qo‘shish" close={close}>
      <form
        className={s.stack}
        onSubmit={(e) => {
          e.preventDefault();
          saved({
            key:
              "group_" + crypto.randomUUID().replaceAll("-", "").slice(0, 16),
            name,
            color,
            weight: 0,
            criteria: [],
          });
        }}
      >
        <label>
          Nomi
          <input
            required
            minLength={2}
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Rang
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
          />
        </label>
        <p className={s.help}>
          Guruh vazni unga qo‘shilgan faol mezonlar ballaridan olinadi.
        </p>
        <footer>
          <button type="button" onClick={close}>
            Bekor qilish
          </button>
          <button className={s.primary}>Qo‘shish</button>
        </footer>
      </form>
    </KpiDialog>
  );
}
function KpiTemplateSetup({
  mode,
  meta,
  current,
  spec,
  nextTermId,
  close,
  done,
}: {
  mode: string;
  meta: KpiMeta;
  current?: KpiTemplate;
  spec: KpiSpec | null;
  nextTermId?: string;
  close: () => void;
  done: (id: string) => void;
}) {
  const [family, setFamily] = useState("TEACHER"),
    [name, setName] = useState(""),
    [termId, setTermId] = useState(
      mode === "SAVE_VERSION"
        ? nextTermId || ""
        : meta.terms.find(
            (t) => t.startDate <= meta.today && t.endDate >= meta.today,
          )?.id ||
            meta.terms[0]?.id ||
            "",
    ),
    [source, setSource] = useState(current?.id || meta.templates[0]?.id || ""),
    [reason, setReason] = useState("KPI shablonini yangi davrga tayyorlash"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      let id = "";
      if (mode === "STARTERS") {
        const r = await api<{ items: KpiTemplate[] }>(
          kpi + "/templates/starters",
          post({ effectiveTermId: termId, family, reason }),
        );
        id = r.items[0]?.id || "";
      } else if (mode === "COPY") {
        const r = await api<{ id: string }>(
          kpi + "/templates/" + source + "/copy",
          post({ effectiveTermId: termId, reason, ...(name ? { name } : {}) }),
        );
        id = r.id;
      } else {
        const proposed =
            mode === "SAVE_VERSION" && spec
              ? spec
              : structuredClone(
                  meta.defaults.find((d) => d.key === family)!.spec,
                ),
          r = await api<{ id: string }>(
            kpi + "/templates",
            post({
              effectiveTermId: termId,
              spec: { ...proposed, ...(name ? { name } : {}) },
              reason,
              ...(mode === "SAVE_VERSION"
                ? { templateKey: current?.templateKey }
                : {}),
            }),
          );
        id = r.id;
      }
      done(id);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const title =
    mode === "STARTERS"
      ? "Tayyor shablonlar"
      : mode === "COPY"
        ? "O‘tgan yildan nusxa"
        : mode === "SAVE_VERSION"
          ? "Keyingi davr uchun yangi versiya"
          : "Yangi KPI shabloni";
  return (
    <KpiDialog title={title} close={close} busy={busy}>
      <form className={s.stack} onSubmit={submit}>
        <fieldset disabled={busy}>
          {["STARTERS", "NEW"].includes(mode) && (
            <label>
              Xodim turi
              <select
                value={family}
                onChange={(e) => setFamily(e.target.value)}
              >
                {meta.defaults.map((d) => (
                  <option key={d.key} value={d.key}>
                    {d.spec.name}
                  </option>
                ))}
                {mode === "STARTERS" && (
                  <option value="ALL">Hamma tur uchun</option>
                )}
              </select>
            </label>
          )}
          {mode === "COPY" && (
            <label>
              Manba versiya
              <select
                required
                value={source}
                onChange={(e) => setSource(e.target.value)}
              >
                <option value="">Tanlang</option>
                {meta.templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.spec.name} · v{t.revision} ·{" "}
                    {
                      meta.years.find(
                        (y) =>
                          y.id ===
                          meta.terms.find((p) => p.id === t.effectiveTermId)
                            ?.academicYearId,
                      )?.name
                    }{" "}
                    · {meta.terms.find((p) => p.id === t.effectiveTermId)?.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Qaysi davrdan amal qiladi
            <select
              required
              value={termId}
              onChange={(e) => setTermId(e.target.value)}
            >
              <option value="">Davrni tanlang</option>
              {meta.terms
                .filter(
                  (t) =>
                    mode !== "SAVE_VERSION" ||
                    !current ||
                    t.startDate >
                      (meta.terms.find((p) => p.id === current.effectiveTermId)
                        ?.startDate || ""),
                )
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {meta.years.find((y) => y.id === t.academicYearId)?.name} ·{" "}
                    {t.name}
                  </option>
                ))}
            </select>
          </label>
          {mode !== "STARTERS" && (
            <label>
              Shablon nomi (ixtiyoriy)
              <input
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={spec?.name || "KPI shabloni"}
              />
            </label>
          )}
          <label>
            Sabab
            <textarea
              required
              minLength={5}
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <p className={c.scopeNote}>
            O‘tgan sikl va natijalar o‘zgarmaydi. Nusxa avval qoralama bo‘ladi,
            direktor tasdiqlaydi.
          </p>
        </fieldset>
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <footer>
          <button type="button" onClick={close} disabled={busy}>
            Bekor qilish
          </button>
          <button className={s.primary} disabled={busy || !termId}>
            {busy ? "Yaratilmoqda…" : "Qoralama yaratish"}
          </button>
        </footer>
      </form>
    </KpiDialog>
  );
}
function KpiCriterionEditor({
  initial,
  groupKey,
  spec,
  meta,
  subtitle,
  effective,
  close,
  saved,
}: {
  initial: KpiCriterion;
  groupKey: string;
  spec: KpiSpec;
  meta: KpiMeta;
  subtitle: string;
  effective?: string;
  close: () => void;
  saved: (k: KpiCriterion, groupKey: string) => void;
}) {
  const [draft, setDraft] = useState(initial),
    [group, setGroup] = useState(groupKey),
    [value, setValue] = useState(initial.type === "MANUAL" ? 1 : 82),
    [error, setError] = useState("");
  const [examples, setExamples] = useState<{ name: string; value: number }[]>(
    [],
  );
  useEffect(() => {
    const ac = new AbortController();
    if (!meta.access.director || initial.type === "MANUAL") return;
    api<{ items: KpiCycle[] }>(kpi + "/cycles", { signal: ac.signal })
      .then(async (data) => {
        const ids = meta.templates
            .filter((t) => t.spec.name === spec.name)
            .map((t) => t.id),
          cycle = data.items.find((c) => ids.includes(c.templateVersionId));
        if (!cycle) return;
        const review = await api<{ items: KpiComputed[] }>(
          kpi + "/cycles/" + cycle.id + "/review",
          { signal: ac.signal },
        );
        if (!ac.signal.aborted)
          setExamples(
            review.items
              .flatMap((p) => {
                const m = p.measures.find((m) => m.key === initial.key);
                return m?.value === null || m?.value === undefined
                  ? []
                  : [{ name: p.person.name, value: m.value }];
              })
              .slice(0, 3),
          );
      })
      .catch(() => {});
    return () => ac.abort();
  }, [initial.key, meta, spec.name]);
  function change(p: Partial<KpiCriterion>) {
    setDraft((d) => ({ ...d, ...p }));
  }
  const percent = kpiPercent(draft, value),
    points = round((percent * draft.weight) / 100),
    available =
      meta.sources.find((s) => s.key === draft.source)?.ready !== false;
  function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (draft.status === "ACTIVE" && !available && draft.weight > 0) {
      setError("Ulanmagan manbaga ball ajratilmaydi.");
      return;
    }
    if (draft.method === "LINEAR" && draft.zero === draft.target) {
      setError("Chegaralar farq qilsin.");
      return;
    }
    saved(
      { ...draft, weight: draft.status === "ACTIVE" ? draft.weight : 0 },
      group,
    );
  }
  const maxRaw =
      draft.method === "RUBRIC"
        ? Math.max(5, ...draft.rubric.map((r) => r.level))
        : Math.max(100, draft.target, ...draft.steps.map((s) => s.from)),
    minRaw = Math.min(0, draft.zero, ...draft.steps.map((s) => s.from)),
    line = Array.from({ length: 41 }, (_, i) => {
      const v = minRaw + ((maxRaw - minRaw) * i) / 40;
      return 20 + i * 12 + "," + (90 - kpiPercent(draft, v) * 0.7);
    }).join(" ");
  return (
    <KpiDialog
      title="Mezonni tahrirlash"
      subtitle={subtitle}
      close={close}
      wide
    >
      <form className={s.stack} onSubmit={submit}>
        <div className={c.criterionLayout}>
          <div className={c.criterionForm}>
            <div className={c.criterionName}>
              <label>
                Nomi
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={draft.name}
                  onChange={(e) => change({ name: e.target.value })}
                />
              </label>
              <label>
                Guruh
                <select
                  value={group}
                  onChange={(e) => setGroup(e.target.value)}
                >
                  {spec.groups.map((g) => (
                    <option key={g.key} value={g.key}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Vazn (ball)
                <input
                  required
                  type="number"
                  min={0}
                  max={100}
                  step={0.01}
                  value={draft.weight}
                  onChange={(e) => change({ weight: Number(e.target.value) })}
                />
              </label>
            </div>
            <h3>Turi</h3>
            <div className={c.segments}>
              {Object.entries(kpiTypeNames).map(([v, t]) => (
                <button
                  type="button"
                  aria-pressed={draft.type === v}
                  key={v}
                  onClick={() => {
                    change({
                      type: v,
                      source:
                        v === "MANUAL"
                          ? "MANUAL"
                          : draft.source === "MANUAL"
                            ? "JOURNAL"
                            : draft.source,
                      method:
                        v === "MANUAL"
                          ? "RUBRIC"
                          : draft.method === "RUBRIC"
                            ? "LINEAR"
                            : draft.method,
                      rubric: draft.rubric.length ? draft.rubric : kpiRubric(),
                    });
                    setValue(v === "MANUAL" ? 1 : 82);
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
            <label>
              Ma’lumot manbai
              <select
                value={draft.source}
                onChange={(e) => change({ source: e.target.value })}
              >
                {meta.sources
                  .filter((x) =>
                    draft.type === "MANUAL"
                      ? x.key === "MANUAL"
                      : x.key !== "MANUAL",
                  )
                  .map((x) => (
                    <option
                      key={x.key}
                      value={x.key}
                      disabled={!x.ready && x.key !== draft.source}
                    >
                      {x.name}
                    </option>
                  ))}
              </select>
            </label>
            <p className={s.help}>
              {draft.type === "MANUAL"
                ? "Baholovchi rubrika va kuzatuv asosida ball qo‘yadi."
                : "Tizimdagi haqiqiy ma’lumotdan olinadi. Hisob har kecha yangilanadi."}
            </p>
            <h3>Hisoblash usuli</h3>
            <div className={c.segments}>
              {Object.entries(kpiMethodNames)
                .filter(([v]) =>
                  draft.type === "MANUAL"
                    ? ["RUBRIC", "BOOLEAN"].includes(v)
                    : v !== "RUBRIC",
                )
                .map(([v, t]) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={draft.method === v}
                    onClick={() =>
                      change({
                        method: v,
                        ...(v === "STEPS" && !draft.steps.length
                          ? {
                              steps: [
                                { from: 0, percent: 0 },
                                { from: 80, percent: 100 },
                              ],
                            }
                          : {}),
                      })
                    }
                  >
                    {t}
                  </button>
                ))}
            </div>
            {draft.method === "LINEAR" && (
              <div className={s.formGrid}>
                <label>
                  To‘liq ball (maqsad)
                  <input
                    type="number"
                    min={-1000}
                    max={1000}
                    step={0.01}
                    required
                    value={draft.target}
                    onChange={(e) => change({ target: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Nol ball chegarasi
                  <input
                    type="number"
                    min={-1000}
                    max={1000}
                    step={0.01}
                    required
                    value={draft.zero}
                    onChange={(e) => change({ zero: Number(e.target.value) })}
                  />
                </label>
              </div>
            )}
            {draft.method === "DEDUCTION" && (
              <label>
                Har bir hodisaga ayriladigan ball
                <input
                  type="number"
                  required
                  min={0.01}
                  max={100}
                  step={0.01}
                  value={draft.deduction}
                  onChange={(e) =>
                    change({ deduction: Number(e.target.value) })
                  }
                />
              </label>
            )}
            {draft.method === "BOOLEAN" && (
              <label>
                “Ha” qiymatining minimal chegarasi
                <input
                  type="number"
                  required
                  min={-1000}
                  max={1000}
                  step={0.01}
                  value={draft.target}
                  onChange={(e) => change({ target: Number(e.target.value) })}
                />
              </label>
            )}
            {draft.method === "STEPS" && (
              <div className={s.stack}>
                <div className={s.formGrid}>
                  <small>Qiymat shu chegaradan boshlab</small>
                  <small>Beriladigan foiz</small>
                </div>
                {draft.steps.map((step, i) => (
                  <div className={c.rubricRow} key={i}>
                    <span>{i + 1}</span>
                    <input
                      aria-label={i + 1 + "-pog‘ona chegarasi"}
                      type="number"
                      min={-1000}
                      max={1000}
                      step={0.01}
                      value={step.from}
                      onChange={(e) =>
                        change({
                          steps: draft.steps.map((x, j) =>
                            j === i
                              ? { ...x, from: Number(e.target.value) }
                              : x,
                          ),
                        })
                      }
                    />
                    <input
                      aria-label={i + 1 + "-pog‘ona foizi"}
                      type="number"
                      min={0}
                      max={100}
                      step={0.01}
                      value={step.percent}
                      onChange={(e) =>
                        change({
                          steps: draft.steps.map((x, j) =>
                            j === i
                              ? { ...x, percent: Number(e.target.value) }
                              : x,
                          ),
                        })
                      }
                    />
                    <button
                      type="button"
                      className={s.icon}
                      aria-label="Pog‘onani olib tashlash"
                      disabled={draft.steps.length <= 1}
                      onClick={() =>
                        change({ steps: draft.steps.filter((_, j) => j !== i) })
                      }
                    >
                      ×
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  disabled={draft.steps.length >= 20}
                  onClick={() =>
                    change({
                      steps: [
                        ...draft.steps,
                        { from: draft.steps.length * 10, percent: 100 },
                      ],
                    })
                  }
                >
                  + Pog‘ona
                </button>
              </div>
            )}
            {draft.type !== "AUTO" && draft.method !== "BOOLEAN" && (
              <div className={s.stack}>
                <h3>Rubrika darajalari</h3>
                {draft.rubric.map((r, i) => (
                  <div className={c.rubricRow} key={r.level}>
                    <strong>{r.level}</strong>
                    <input
                      aria-label={r.level + "-daraja foizi"}
                      type="number"
                      min={0}
                      max={100}
                      step={0.01}
                      value={r.percent}
                      onChange={(e) =>
                        change({
                          rubric: draft.rubric.map((x, j) =>
                            j === i
                              ? { ...x, percent: Number(e.target.value) }
                              : x,
                          ),
                        })
                      }
                    />
                    <input
                      required
                      minLength={3}
                      maxLength={300}
                      aria-label={r.level + "-daraja ta’rifi"}
                      value={r.description}
                      onChange={(e) =>
                        change({
                          rubric: draft.rubric.map((x, j) =>
                            j === i ? { ...x, description: e.target.value } : x,
                          ),
                        })
                      }
                    />
                    <button
                      type="button"
                      className={s.icon}
                      aria-label="Darajani olib tashlash"
                      disabled={draft.rubric.length <= 2}
                      onClick={() =>
                        change({
                          rubric: draft.rubric.filter((_, j) => j !== i),
                        })
                      }
                    >
                      ×
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  disabled={draft.rubric.length >= 10}
                  onClick={() =>
                    change({
                      rubric: [
                        ...draft.rubric,
                        {
                          level:
                            Math.max(...draft.rubric.map((x) => x.level)) + 1,
                          percent: 100,
                          description: "Yangi daraja ta’rifi",
                        },
                      ],
                    })
                  }
                >
                  + Daraja
                </button>
              </div>
            )}
            {draft.type === "MIXED" && (
              <>
                <label>
                  Avtomatik ko‘rsatkich ulushi (%)
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.01}
                    value={draft.automaticShare}
                    onChange={(e) =>
                      change({ automaticShare: Number(e.target.value) })
                    }
                  />
                  <small>
                    Qolgan {100 - draft.automaticShare}% — qo‘lda baholash.
                  </small>
                </label>
              </>
            )}
            <div className={c.graphPanel}>
              <h3>Ball qanday o‘zgaradi</h3>
              <svg
                viewBox="0 0 520 110"
                role="img"
                aria-label="Qiymat va KPI balli bog‘liqligi"
              >
                <path
                  d="M20 10 V90 H500"
                  stroke="#cbd5e5"
                  fill="none"
                  strokeWidth="1.5"
                />
                <polyline
                  points={line}
                  stroke="#35559c"
                  fill="none"
                  strokeWidth="3"
                />
              </svg>
              <div className={c.graphLabels}>
                <span>{minRaw}</span>
                <span>{draft.zero} · 0 ball</span>
                <span>
                  {draft.target} · {draft.weight} ball
                </span>
                <span>{maxRaw}</span>
              </div>
            </div>
            <h3>Kimlarga qo‘llanadi</h3>
            <p className={s.help}>
              {spec.staffTypes
                .map((x) => staffTypes[x as keyof typeof staffTypes] || x)
                .join(", ")}
            </p>
            <label className={s.check}>
              <input
                type="checkbox"
                checked={draft.homeroomOnly}
                onChange={(e) => change({ homeroomOnly: e.target.checked })}
              />
              Sinf rahbarlari uchun alohida
            </label>
            <label>
              Lavozim (ixtiyoriy)
              <input
                maxLength={120}
                value={draft.position}
                onChange={(e) => change({ position: e.target.value })}
              />
            </label>
            <details>
              <summary className={s.help}>
                Fan bo‘yicha qo‘llanishi ·{" "}
                {draft.subjectIds.length || "barchasi"}
              </summary>
              <div className={c.selectionList}>
                {meta.subjects.map((subject) => (
                  <label className={s.check} key={subject.id}>
                    <input
                      type="checkbox"
                      checked={draft.subjectIds.includes(subject.id)}
                      onChange={(e) =>
                        change({
                          subjectIds: e.target.checked
                            ? [...draft.subjectIds, subject.id]
                            : draft.subjectIds.filter((x) => x !== subject.id),
                        })
                      }
                    />
                    {subject.name}
                  </label>
                ))}
              </div>
            </details>
            <label>
              Holati
              <select
                value={draft.status}
                onChange={(e) => change({ status: e.target.value })}
              >
                <option value="ACTIVE">Faol</option>
                <option value="DRAFT">Qoralama</option>
                <option value="ARCHIVED">Arxiv</option>
              </select>
            </label>
            <p className={c.scopeNote}>
              {effective
                ? "O‘zgarish " + effective + "dan boshlab amal qiladi."
                : "O‘zgarish keyingi davr uchun yangi versiyada saqlanadi."}{" "}
              O‘tgan natijalar o‘zgarmaydi.
            </p>
          </div>
          <aside className={s.card + " " + s.stack}>
            <h2>Namuna kalkulyator</h2>
            <p className={s.help}>
              Qiymat kiritib, ball qanday chiqishini ko‘ring
            </p>
            <label>
              {draft.name || "Qiymat"}
              <input
                type="number"
                min={-1000}
                max={1000}
                step={0.01}
                value={value}
                onChange={(e) => setValue(Number(e.target.value))}
              />
            </label>
            <div className={c.calculatorScore}>
              <small>Ball</small>
              <strong>
                {kpiFormat(points)} <small>/ {draft.weight}</small>
              </strong>
            </div>
            {examples.length > 0 && (
              <>
                <h3>Hozirgi xodimlar bo‘yicha</h3>
                {examples.map((e) => (
                  <div className={s.between} key={e.name}>
                    <span>{e.name}</span>
                    <span>{kpiFormat(e.value)}</span>
                    <strong>
                      {kpiFormat(
                        (kpiPercent(draft, e.value) * draft.weight) / 100,
                      )}
                    </strong>
                  </div>
                ))}
              </>
            )}
            <p className={s.help}>
              Hisob:{" "}
              {draft.method === "LINEAR"
                ? "(qiymat − " +
                  draft.zero +
                  ") / (" +
                  draft.target +
                  " − " +
                  draft.zero +
                  ") × " +
                  draft.weight
                : kpiMethodNames[draft.method]}{" "}
              · natija 0–{draft.weight} oralig‘ida.
            </p>
            <p className={s.help}>
              Bu namuna xodimning haqiqiy natijasini o‘zgartirmaydi.
            </p>
          </aside>
        </div>
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <footer>
          <button type="button" onClick={close}>
            Bekor qilish
          </button>
          <button className={s.primary}>Shablonga qo‘llash</button>
        </footer>
      </form>
    </KpiDialog>
  );
}
function KpiTemplateCalculator({
  spec,
  close,
}: {
  spec: KpiSpec;
  close: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const criteria = spec.groups
      .flatMap((g) => g.criteria)
      .filter((k) => k.status === "ACTIVE" && k.weight > 0),
    score = criteria.reduce(
      (n, k) =>
        n + (kpiPercent(k, Number(values[k.key] || 0)) * k.weight) / 100,
      0,
    );
  return (
    <KpiDialog
      title="Namuna kalkulyator"
      subtitle="Xayoliy qiymatlar; hech qaysi xodim natijasi o‘zgarmaydi"
      close={close}
    >
      <div className={c.calculatorScore}>
        <small>Shablon bo‘yicha namuna</small>
        <strong>{kpiFormat(score)} / 100</strong>
      </div>
      <div className={s.tableWrap}>
        <table className={s.table}>
          <thead>
            <tr>
              <th>Mezon</th>
              <th>Qiymat</th>
              <th>Ball</th>
            </tr>
          </thead>
          <tbody>
            {criteria.map((k) => (
              <tr key={k.key}>
                <td>{k.name}</td>
                <td>
                  <input
                    type="number"
                    min={-1000}
                    max={1000}
                    step={0.01}
                    value={values[k.key] || ""}
                    aria-label={k.name + " uchun namuna qiymat"}
                    onChange={(e) =>
                      setValues({ ...values, [k.key]: e.target.value })
                    }
                  />
                </td>
                <td>
                  {kpiFormat(
                    (kpiPercent(k, Number(values[k.key] || 0)) * k.weight) /
                      100,
                  )}{" "}
                  / {k.weight}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </KpiDialog>
  );
}
