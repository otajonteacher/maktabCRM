"use client";
import { Button as UiButton, Input as UiInput, Modal as UiModal, PageHeader as UiPageHeader, Select as UiSelect, Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow, Textarea as UiTextarea } from "./compact-ui";

import { FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { examIso, examLocal } from "@/lib/exams";
import {
  BankQuestion,
  BankPage,
  StudioCatalog,
  StudioDetail,
  CheckPreview,
  purposes,
  questionKinds,
  difficulties,
  failure,
  post,
  bankDownload,
} from "@/lib/exam-studio";
import { Badge, StudioButton } from "./exam-studio-controls";
import s from "./exam-studio.module.css";
import { ExamNumberInput } from "./exam-number-input";
export function StudioDialog({
  title,
  subtitle,
  children,
  close,
  extra,
  exam = false,
  question = false,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  close: () => void;
  extra?: ReactNode;
  exam?: boolean;
  question?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    heading = useRef("exam-dialog-" + Math.random().toString(36).slice(2));
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <UiModal
      ref={ref}
      aria-labelledby={heading.current}
      className={`${s.dialog} ${exam || question ? s.referenceDialog : ""} ${question ? s.referenceQuestionDialog : ""}`}
      onCancel={(ev) => {
        ev.preventDefault();
        close();
      }}
    >
      <div className={s.modal}>
        <UiPageHeader className={s.modalHeader}>
          <div>
            <h2 data-ui-title="dialog" id={heading.current}>{title}</h2>
            {subtitle && <p className={s.muted}>{subtitle}</p>}
          </div>
          <div className={s.actions}>
            {extra}
            <UiButton
              type="button"
              className={s.close}
              aria-label="Oynani yopish"
              onClick={close}
            >
              ×
            </UiButton>
          </div>
        </UiPageHeader>
        {children}
      </div>
    </UiModal>
  );
}
function Segments({
  values,
  value,
  change,
  label,
}: {
  values: Record<string, string>;
  value: string;
  change: (v: string) => void;
  label: string;
}) {
  return (
    <div className={s.segments} role="group" aria-label={label}>
      {Object.entries(values).map(([id, t]) => (
        <UiButton
          type="button"
          key={id}
          className={value === id ? s.segmentActive : ""}
          aria-pressed={value === id}
          onClick={() => change(id)}
        >
          {t}
        </UiButton>
      ))}
    </div>
  );
}
function Tag({
  children,
  tone = "blue",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return (
    <span className={s.sectionTag} data-tone={tone}>
      {children}
    </span>
  );
}
function Toggle({
  label,
  note,
  value,
  change,
}: {
  label: string;
  note?: string;
  value: boolean;
  change: (v: boolean) => void;
}) {
  return (
    <div className={s.toggleRow}>
      <div>
        {label}
        {note && <small>{note}</small>}
      </div>
      <UiButton plain
        type="button"
        className={s.switch}
        role="switch"
        aria-label={label}
        aria-checked={value}
        onClick={() => change(!value)}
      >
        <span />
      </UiButton>
    </div>
  );
}
export function StudioTopicForm({
  catalog,
  defaults,
  close,
  saved,
}: {
  catalog: StudioCatalog;
  defaults: { subjectId: string; grade: number };
  close: () => void;
  saved: (data: { subjectId: string; grade: number; topic: string }) => void;
}) {
  const [subject, setSubject] = useState(
      defaults.subjectId || catalog.subjects[0]?.id || "",
    ),
    [grade, setGrade] = useState(defaults.grade),
    [topic, setTopic] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      saved(
        await post("/exam-studio/topics", {
          subjectId: subject,
          grade,
          topic: topic.trim(),
        }),
      );
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <StudioDialog
      title="Mavzu qo‘shish"
      subtitle="Fan va sinf uchun yangi mavzu"
      close={() => {
        if (!busy) close();
      }}
    >
      <form onSubmit={submit}>
        <div className={s.fields}>
          <label>
            Fan
            <UiSelect
              aria-label="Fan"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            >
              {catalog.subjects.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </UiSelect>
          </label>
          <label>
            Sinf bosqichi
            <UiSelect
              aria-label="Sinf bosqichi"
              value={grade}
              onChange={(e) => setGrade(Number(e.target.value))}
            >
              {Array.from({ length: 11 }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </UiSelect>
          </label>
          <label>
            Mavzu nomi
            <UiInput
              autoFocus
              required
              maxLength={100}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            />
          </label>
        </div>
        {error && (
          <p className={`${s.alert} ${s.error}`} role="alert">
            {error}
          </p>
        )}
        <footer className={s.modalFooter}>
          <StudioButton disabled={busy} onClick={close}>
            Bekor qilish
          </StudioButton>
          <StudioButton type="submit" primary disabled={busy || !topic.trim()}>
            Saqlash
          </StudioButton>
        </footer>
      </form>
    </StudioDialog>
  );
}
type QuestionDraft = {
  id: string;
  kind: string;
  text: string;
  image: string;
  options: string[];
  answers: number[];
  shortAnswer: string;
  answerMode: string;
  difficulty: string;
  points: number;
  explanation: string;
};
const blankQuestionDraft = (): QuestionDraft => ({
  id: crypto.randomUUID(),
  kind: "CHOICE",
  text: "",
  image: "",
  options: ["", "", "", ""],
  answers: [0],
  shortAnswer: "",
  answerMode: "TEXT",
  difficulty: "MEDIUM",
  points: 1,
  explanation: "",
});
function draftProblem(d: QuestionDraft) {
  if (!d.text.trim()) return "Savol matnini kiriting.";
  if (!Number.isInteger(d.points) || d.points < 1 || d.points > 1000)
    return "Ball 1–1000 oralig‘ida bo‘lsin.";
  if (["CHOICE", "MULTI", "BOOLEAN"].includes(d.kind)) {
    if (d.options.length < 2 || d.options.some((v) => !v.trim()))
      return "Javob variantlarini to‘ldiring.";
    if (new Set(d.options.map((v) => v.trim())).size !== d.options.length)
      return "Javob variantlari takrorlanmasin.";
    if (
      !d.answers.length ||
      d.answers.some((n) => n < 0 || n >= d.options.length)
    )
      return "To‘g‘ri javobni belgilang.";
  }
  if (
    d.kind === "SHORT" &&
    (!d.shortAnswer.trim() ||
      (d.answerMode === "NUMBER" &&
        !/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(d.shortAnswer.trim())))
  )
    return "Qisqa javobni to‘g‘ri kiriting.";
  return "";
}
export function StudioQuestionForm({
  catalog,
  question,
  defaults,
  close,
  saved,
  requiresApproval = true,
}: {
  requiresApproval?: boolean;
  catalog: StudioCatalog;
  question?: BankQuestion;
  defaults: { subjectId: string; grade: number; topic: string };
  close: () => void;
  saved: (again: boolean, code?: string, count?: number) => void;
}) {
  const [subject, setSubject] = useState(
      question?.subjectId ||
        defaults.subjectId ||
        catalog.subjects[0]?.id ||
        "",
    ),
    [grade, setGrade] = useState(question?.grade || defaults.grade),
    [topic, setTopic] = useState(question?.topic || defaults.topic),
    [kind, setKind] = useState(question?.kind || "CHOICE"),
    [text, setText] = useState(question?.text || ""),
    [image, setImage] = useState(question?.image || ""),
    [options, setOptions] = useState(
      question?.options.length ? question.options : ["", "", "", ""],
    ),
    [answers, setAnswers] = useState<number[]>(
      question?.kind === "MULTI" && Array.isArray(question.answerData)
        ? question.answerData
        : [question?.answer ?? 0],
    ),
    [shortAnswer, setShortAnswer] = useState(
      question?.kind === "SHORT" && !Array.isArray(question.answerData)
        ? question.answerData?.value || ""
        : "",
    ),
    [answerMode, setAnswerMode] = useState(
      question?.kind === "SHORT" && !Array.isArray(question.answerData)
        ? question.answerData?.mode || "TEXT"
        : "TEXT",
    ),
    [difficulty, setDifficulty] = useState(question?.difficulty || "MEDIUM"),
    [points, setPoints] = useState(question?.maxPoints || 1),
    [explanation, setExplanation] = useState(question?.explanation || ""),
    [status, setStatus] = useState(
      question?.status === "APPROVED" && !catalog.manage
        ? "REVIEW"
        : question?.status || "DRAFT",
    ),
    [similar, setSimilar] = useState<
      { id: string; code: string; text: string }[]
    >([]),
    [topics, setTopics] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [reason, setReason] = useState(""),
    [again, setAgain] = useState(false),
    [drafts, setDrafts] = useState<QuestionDraft[]>(() => [
      blankQuestionDraft(),
    ]),
    [draftIndex, setDraftIndex] = useState(0);
  const draftId = useRef(drafts[0].id),
    request = useRef<{ payload: string; key: string } | null>(null);
  function snapshot(): QuestionDraft {
    return {
      id: draftId.current,
      kind,
      text,
      image,
      options: [...options],
      answers: [...answers],
      shortAnswer,
      answerMode,
      difficulty,
      points,
      explanation,
    };
  }
  function allDrafts() {
    return drafts.map((d, i) => (i === draftIndex ? snapshot() : d));
  }
  function loadDraft(d: QuestionDraft) {
    draftId.current = d.id;
    setKind(d.kind);
    setText(d.text);
    setImage(d.image);
    setOptions(d.options);
    setAnswers(d.answers);
    setShortAnswer(d.shortAnswer);
    setAnswerMode(d.answerMode);
    setDifficulty(d.difficulty);
    setPoints(d.points);
    setExplanation(d.explanation);
    setSimilar([]);
  }
  function selectDraft(index: number) {
    if (busy || index === draftIndex) return;
    const next = allDrafts();
    setDrafts(next);
    setDraftIndex(index);
    loadDraft(next[index]);
    setError("");
  }
  function addDraft() {
    if (busy || drafts.length >= 50) return;
    const next = [...allDrafts(), blankQuestionDraft()];
    setDrafts(next);
    setDraftIndex(next.length - 1);
    loadDraft(next[next.length - 1]);
    setError("");
    requestAnimationFrame(() => editor.current?.focus());
  }
  function removeDraft() {
    if (busy || drafts.length === 1) return;
    const next = allDrafts().filter((_, i) => i !== draftIndex),
      index = Math.min(draftIndex, next.length - 1);
    setDrafts(next);
    setDraftIndex(index);
    loadDraft(next[index]);
    setError("");
  }
  const editor = useRef<HTMLTextAreaElement>(null),
    draftTabs = useRef<HTMLDivElement>(null),
    file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const tabs = draftTabs.current;
    if (!tabs) return;
    const reveal = () => {
      const active = tabs.querySelector<HTMLButtonElement>(
        '[aria-pressed="true"]',
      );
      if (active)
        tabs.scrollLeft = Math.max(
          0,
          active.offsetLeft - (tabs.clientWidth - active.offsetWidth) / 2,
        );
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(tabs);
    reveal();
    return () => observer.disconnect();
  }, [draftIndex, drafts.length]);
  useEffect(() => {
    const c = new AbortController();
    api<BankPage>(
      "/exam-studio/bank?subjectId=" + subject + "&grade=" + grade,
      { signal: c.signal },
    )
      .then((d) =>
        setTopics([
          ...new Set(
            d.tree.flatMap((f) =>
              f.id === subject
                ? f.grades
                    .filter((g) => g.grade === grade)
                    .flatMap((g) => g.topics.map((t) => t.name))
                : [],
            ),
          ),
        ]),
      )
      .catch(() => {});
    return () => c.abort();
  }, [subject, grade]);
  useEffect(() => {
    if (text.trim().length < 10) {
      setSimilar([]);
      return;
    }
    const c = new AbortController(),
      timer = setTimeout(
        () =>
          post<{ items: typeof similar }>("/exam-studio/similar", {
            subjectId: subject,
            text,
            ...(question ? { id: question.id } : {}),
          })
            .then((d) => {
              if (!c.signal.aborted) setSimilar(d.items);
            })
            .catch(() => {}),
        450,
      );
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [subject, text, question]);
  function insert(v: string, wrap = false) {
    const el = editor.current;
    if (!el) return;
    const a = el.selectionStart,
      b = el.selectionEnd,
      next =
        text.slice(0, a) +
        v +
        (wrap ? text.slice(a, b) + v : "") +
        text.slice(b);
    if (next.length > 4000) {
      setError("Savol matni 4000 belgidan oshmasin.");
      return;
    }
    setText(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + v.length, a + v.length + (wrap ? b - a : 0));
    });
  }
  function changeKind(v: string) {
    setKind(v);
    setAnswers([0]);
    if (v === "BOOLEAN") setOptions(["To‘g‘ri", "Noto‘g‘ri"]);
    else if (options.length < 2 || kind === "BOOLEAN")
      setOptions(["", "", "", ""]);
  }
  async function loadImage(f?: File) {
    if (!f) return;
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(f.type) ||
      f.size > 280000
    ) {
      setError("PNG/JPEG/WebP rasmini 256 KiBgacha kichraytiring.");
      return;
    }
    const reader = new FileReader();
    const target = draftId.current;
    reader.onload = () => {
      const image = String(reader.result);
      if (draftId.current === target) setImage(image);
      else
        setDrafts((ds) =>
          ds.map((d) => (d.id === target ? { ...d, image } : d)),
        );
    };
    reader.readAsDataURL(f);
  }
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (busy) return;
    const rows = question ? [snapshot()] : allDrafts();
    if (!subject || !topic.trim()) {
      setError("Fan, sinf va mavzuni tanlang.");
      return;
    }
    const seen = new Set<string>();
    for (const [i, d] of rows.entries()) {
      const normalized = d.text
          .normalize("NFKC")
          .trim()
          .toLocaleLowerCase("uz"),
        problem =
          draftProblem(d) ||
          (!question && seen.has(normalized)
            ? "Savol to‘plamda takrorlangan."
            : "");
      if (problem) {
        if (!question) {
          setDrafts(rows);
          setDraftIndex(i);
          loadDraft(d);
        }
        setError(`${i + 1}-savol: ${problem}`);
        return;
      }
      seen.add(normalized);
    }
    setBusy(true);
    setError("");
    try {
      const items = rows.map((d) => ({
        kind: d.kind,
        text: d.text,
        options: ["SHORT", "WRITTEN"].includes(d.kind) ? [] : d.options,
        ...(["CHOICE", "BOOLEAN"].includes(d.kind)
          ? { answer: d.answers[0] }
          : {}),
        answers: d.kind === "MULTI" ? d.answers : [],
        shortAnswer: d.shortAnswer,
        answerMode: d.answerMode,
        difficulty: d.difficulty,
        maxPoints: d.points,
        explanation: d.explanation,
        image: d.image,
      }));
      let code: string | undefined;
      if (question) {
        const result = await api<{ code?: string }>(
          "/exams/questions/" + question.id,
          {
            method: "PATCH",
            body: JSON.stringify({
              ...items[0],
              subjectId: subject,
              grade,
              topic,
              status,
              active: status === "APPROVED",
              version: question.version,
              reason: reason || "Savol bankka saqlandi",
            }),
          },
        );
        code = result.code;
      } else {
        const body = {
            subjectId: subject,
            grade,
            topic,
            status,
            questions: items,
          },
          payload = JSON.stringify(body);
        if (new Blob([payload]).size > 3 * 1024 * 1024) {
          setError("Savollar va rasmlar jami 3 MiBdan oshmasin.");
          return;
        }
        if (!request.current || request.current.payload !== payload)
          request.current = { payload, key: crypto.randomUUID() };
        const result = await post<{
          created: number;
          items: { code: string }[];
        }>("/exam-studio/questions/batch", {
          ...body,
          requestKey: request.current.key,
        });
        code = result.items[0]?.code;
        request.current = null;
      }
      saved(again, code, rows.length);
      if (again) {
        const blank = {
          ...blankQuestionDraft(),
          kind,
          difficulty,
          points,
          options:
            kind === "BOOLEAN" ? ["To‘g‘ri", "Noto‘g‘ri"] : ["", "", "", ""],
        };
        setDrafts([blank]);
        setDraftIndex(0);
        loadDraft(blank);
        setStatus("DRAFT");
        editor.current?.focus();
      }
    } catch (e) {
      const message = failure(e),
        match = /^(\d+)-savol/.exec(message);
      if (!question && match && rows[Number(match[1]) - 1]) {
        const index = Number(match[1]) - 1;
        setDrafts(rows);
        setDraftIndex(index);
        loadDraft(rows[index]);
      }
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <StudioDialog
      question
      title={question ? "Savolni tahrirlash" : "Savol qo‘shish"}
      subtitle={[
        catalog.subjects.find((f) => f.id === subject)?.name,
        grade + "-sinf",
        topic,
      ]
        .filter(Boolean)
        .join(" · ")}
      close={() => {
        if (!busy) close();
      }}
      extra={
        <>
          <Badge tone="green">Kod avtomatik</Badge>
          <span
            className={s.questionCode}
            title={question?.code || "Saqlanganda avtomatik kod beriladi"}
          >
            <Badge>{question?.code || "q•••••"}</Badge>
          </span>
        </>
      }
    >
      <form onSubmit={submit} noValidate={!question}>
        <fieldset className={s.questionFormFields} disabled={busy}>
          <section className={s.section}>
            <Tag>QAYERGA TEGISHLI</Tag>
            <div className={s.fields}>
              <label>
                Fan
                <UiSelect
                  aria-label="Fan"
                  required
                  value={subject}
                  onChange={(ev) => setSubject(ev.target.value)}
                >
                  {catalog.subjects.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </UiSelect>
              </label>
              <label>
                Sinf bosqichi
                <UiSelect
                  aria-label="Sinf bosqichi"
                  value={grade}
                  onChange={(ev) => setGrade(Number(ev.target.value))}
                >
                  {Array.from({ length: 11 }, (_, n) => (
                    <option key={n} value={n + 1}>
                      {n + 1}
                    </option>
                  ))}
                </UiSelect>
              </label>
              <label>
                Mavzu
                <UiInput
                  aria-label="Mavzu"
                  list="exam-topic-options"
                  required
                  maxLength={100}
                  placeholder="Mavzuni tanlang yoki kiriting"
                  value={topic}
                  onChange={(ev) => setTopic(ev.target.value)}
                />
                <datalist id="exam-topic-options">
                  {topics.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </datalist>
              </label>
            </div>
          </section>
          <section className={s.section}>
            <Tag tone="purple">SAVOL</Tag>
            <div className={s.labelLine}>
              <strong>Savol turi</strong>
            </div>
            <Segments
              label="Savol turi"
              values={questionKinds}
              value={kind}
              change={changeKind}
            />
            <div className={s.labelLine}>
              <strong>Savol matni</strong>
              <small>formula va rasm qo‘shish mumkin</small>
            </div>
            <div className={s.editor}>
              <div data-ui="filters"
                className={s.toolbar}
                role="toolbar"
                aria-label="Formula uskunalari"
              >
                {[
                  ["B", "**", "Qalin matn"],
                  ["I", "_", "Kursiv matn"],
                  ["x²", "²", "Daraja"],
                  ["x₂", "₂", "Pastki indeks"],
                  ["∑", "∑", "Yig‘indi"],
                  ["√", "√", "Kvadrat ildiz"],
                ].map(([label, v, title], i) => (
                  <UiButton
                    type="button"
                    key={i}
                    title={title}
                    aria-label={title}
                    onClick={() => insert(v, i < 2)}
                  >
                    {label}
                  </UiButton>
                ))}
                <UiButton
                  type="button"
                  aria-label="Rasm qo‘shish"
                  title="Rasm qo‘shish"
                  onClick={() => file.current?.click()}
                >
                  ▣
                </UiButton>
                <UiButton
                  type="button"
                  aria-label="Jadval qo‘shish"
                  title="Jadval qo‘shish"
                  onClick={() =>
                    insert("\n| Ustun 1 | Ustun 2 |\n| --- | --- |\n|  |  |\n")
                  }
                >
                  ⊞
                </UiButton>
              </div>
              <UiTextarea
                ref={editor}
                aria-label="Savol matni"
                required
                maxLength={4000}
                rows={4}
                placeholder="Savol matnini kiriting…"
                value={text}
                onChange={(ev) => setText(ev.target.value)}
              />
            </div>
            <UiInput
              ref={file}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={(ev) => void loadImage(ev.target.files?.[0])}
            />
            {image && (
              <div className={s.section}>
                <img
                  src={image}
                  alt="Savol rasmi"
                  className={s.questionImage}
                />
                <UiButton
                  type="button"
                  className={s.subtle}
                  onClick={() => setImage("")}
                >
                  Rasmni olib tashlash
                </UiButton>
              </div>
            )}
            {["CHOICE", "MULTI", "BOOLEAN"].includes(kind) ? (
              <>
                <div className={s.labelLine}>
                  <strong>Javob variantlari</strong>
                  <small>
                    to‘g‘ri javob{kind === "MULTI" ? "larni" : "ni"} belgilang
                  </small>
                </div>
                {options.map((v, i) => (
                  <div key={i} className={s.answerRow}>
                    <span>{String.fromCharCode(65 + i)}</span>
                    <UiInput
                      aria-label={
                        String.fromCharCode(65 + i) + " to‘g‘ri javob"
                      }
                      type={kind === "MULTI" ? "checkbox" : "radio"}
                      name="correct-answer"
                      checked={answers.includes(i)}
                      onChange={(ev) =>
                        setAnswers(
                          kind === "MULTI"
                            ? ev.target.checked
                              ? [...answers, i]
                              : answers.filter((n) => n !== i)
                            : [i],
                        )
                      }
                    />
                    <UiInput
                      aria-label={String.fromCharCode(65 + i) + " varianti"}
                      required
                      maxLength={1000}
                      type="text"
                      value={v}
                      onChange={(ev) =>
                        setOptions((vs) =>
                          vs.map((a, n) => (n === i ? ev.target.value : a)),
                        )
                      }
                    />
                    {kind !== "BOOLEAN" && (
                      <UiButton
                        type="button"
                        aria-label={
                          String.fromCharCode(65 + i) + " variantini o‘chirish"
                        }
                        disabled={options.length <= 2}
                        onClick={() => {
                          setOptions((vs) => vs.filter((_, n) => n !== i));
                          setAnswers((vs) =>
                            vs
                              .filter((n) => n !== i)
                              .map((n) => (n > i ? n - 1 : n)),
                          );
                        }}
                      >
                        ×
                      </UiButton>
                    )}
                  </div>
                ))}
              </>
            ) : kind === "SHORT" ? (
              <div className={`${s.fields} ${s.twoFields} ${s.section}`}>
                <label>
                  Javob turi
                  <UiSelect
                    value={answerMode}
                    onChange={(ev) => setAnswerMode(ev.target.value)}
                  >
                    <option value="TEXT">Matn</option>
                    <option value="NUMBER">Son</option>
                  </UiSelect>
                </label>
                <label>
                  To‘g‘ri javob
                  <UiInput
                    required
                    maxLength={300}
                    value={shortAnswer}
                    onChange={(ev) => setShortAnswer(ev.target.value)}
                  />
                </label>
              </div>
            ) : (
              <p className={s.absence}>
                Bu savolga o‘quvchi erkin javob yozadi. Javobni o‘qituvchi
                qo‘lda baholaydi.
              </p>
            )}
          </section>
          {!question && (
            <div className={s.batchNavigation}>
              <div className={s.labelLine}>
                <strong>
                  {drafts.length} ta savol · bitta fan, sinf va mavzu
                </strong>
                <small>50 tagacha</small>
              </div>
              <div data-ui="filters" className={s.batchToolbar}>
                <div
                  ref={draftTabs}
                  className={s.batchTabs}
                  aria-label="Kiritilayotgan savollar"
                >
                  {drafts.map((d, i) => (
                    <UiButton
                      key={d.id}
                      type="button"
                      disabled={busy}
                      aria-pressed={i === draftIndex}
                      onClick={() => selectDraft(i)}
                    >
                      {i + 1}-savol
                    </UiButton>
                  ))}
                </div>
                <UiButton
                  type="button"
                  disabled={busy || drafts.length >= 50}
                  onClick={addDraft}
                >
                  + Yana savol
                </UiButton>
              </div>
              <div className={s.labelLine}>
                <strong>{draftIndex + 1}-savol</strong>
                <UiButton
                  type="button"
                  className={s.subtle}
                  disabled={busy || drafts.length === 1}
                  onClick={removeDraft}
                >
                  Savolni olib tashlash
                </UiButton>
              </div>
            </div>
          )}
          <section className={`${s.section} ${s.additionalQuestion}`}>
            <div className={s.questionExtraHeader}>
              {["CHOICE", "MULTI"].includes(kind) && (
                <UiButton
                  type="button"
                  className={s.subtle}
                  disabled={options.length >= 6}
                  onClick={() => setOptions((v) => [...v, ""])}
                >
                  + Variant qo‘shish
                </UiButton>
              )}
              <Tag tone="green">QO‘SHIMCHA</Tag>
            </div>
            <div className={`${s.fields} ${s.twoFields}`}>
              <div>
                <div className={s.labelLine}>
                  <strong>Qiyinlik</strong>
                </div>
                <Segments
                  values={difficulties}
                  value={difficulty}
                  change={setDifficulty}
                  label="Qiyinlik"
                />
              </div>
              <label>
                <span className={s.labelLine}>
                  Ball{" "}
                  <small className={s.muted}>
                    imtihonda o‘zgartirsa bo‘ladi
                  </small>
                </span>
                <span className={s.unitField}>
                  <ExamNumberInput
                    key={draftId.current}
                    aria-label="Ball"
                    required
                    min={1}
                    max={1000}
                    value={points}
                    change={setPoints}
                  />
                  <span>ball</span>
                </span>
              </label>
            </div>
            <div className={s.labelLine}>
              <strong>Tushuntirish</strong>
              <Badge>ixtiyoriy</Badge>
            </div>
            <UiTextarea
              aria-label="Tushuntirish"
              rows={2}
              maxLength={2000}
              placeholder="To‘g‘ri javobni tushuntiring..."
              value={explanation}
              onChange={(ev) => setExplanation(ev.target.value)}
            />
            {similar.map((q) => (
              <div key={q.id} className={s.warning}>
                Shunga o‘xshash savol bankda bor: <strong>{q.code}</strong> “
                <span title={q.text}>
                  {q.text.length > 26 ? q.text.slice(0, 26) + "…" : q.text}
                </span>
                ”. Takrorlamaslik uchun ko‘rib chiqing.
              </div>
            ))}
            <div className={s.labelLine}>
              <strong>
                {question ? "Holati" : "Barcha savollarning holati"}
              </strong>
            </div>
            <Segments
              label="Savol holati"
              values={{
                DRAFT: "Qoralama",
                REVIEW: "Tasdiqlash uchun yuborish",
                ...(catalog.manage && question?.status === "APPROVED"
                  ? { APPROVED: "Tasdiqlangan" }
                  : {}),
                ...(question?.status === "ARCHIVED"
                  ? { ARCHIVED: "Arxiv" }
                  : {}),
              }}
              value={status}
              change={setStatus}
            />
            {!requiresApproval && (
              <p className={s.muted}>
                Tasdiqlash talabi o‘chirilgan: yuborilgan savol avtomatik
                tasdiqlanadi.
              </p>
            )}
            {question && (
              <label className={s.section}>
                Tahrirlash sababi
                <UiInput
                  required
                  minLength={5}
                  maxLength={300}
                  value={reason}
                  onChange={(ev) => setReason(ev.target.value)}
                />
              </label>
            )}
          </section>
        </fieldset>
        {error && (
          <div className={`${s.alert} ${s.error}`} role="alert">
            {error}
          </div>
        )}
        <footer className={s.modalFooter}>
          <StudioButton disabled={busy} onClick={close}>
            Bekor qilish
          </StudioButton>
          {!question && (
            <StudioButton
              type="submit"
              disabled={busy}
              onClick={() => setAgain(true)}
            >
              Saqlash va yana qo‘shish
            </StudioButton>
          )}
          <StudioButton
            primary
            type="submit"
            disabled={busy}
            onClick={() => setAgain(false)}
          >
            {busy
              ? "Saqlanmoqda…"
              : question
                ? "Saqlash"
                : "Barchasini saqlash"}
          </StudioButton>
        </footer>
      </form>
    </StudioDialog>
  );
}
export function StudioExamForm({
  initial,
  catalog,
  close,
  saved,
}: {
  catalog: StudioCatalog;
  initial?: StudioDetail;
  close: () => void;
  saved: (id: string) => void;
}) {
  const initialExam = initial?.exam,
    settings = initialExam?.settings;
  const now = new Date(Date.now() + 5 * 3600000),
    today = now.toISOString().slice(0, 10),
    [subject, setSubject] = useState(
      initialExam?.subjectId || catalog.subjects[0]?.id || "",
    ),
    [term, setTerm] = useState(
      initialExam?.termId ||
        catalog.terms.find(
          (t) =>
            t.status !== "CLOSED" &&
            t.startDate.slice(0, 10) <= today &&
            t.endDate.slice(0, 10) >= today,
        )?.id ||
        catalog.terms.find((t) => t.status !== "CLOSED")?.id ||
        "",
    ),
    [purpose, setPurpose] = useState(initialExam?.purpose || "CONTROL"),
    [name, setName] = useState(initialExam?.name || ""),
    [customName, setCustomName] = useState(!!initial),
    [courses, setCourses] = useState<string[]>(
      initial?.scopes.map((s) => s.sourceId) || [],
    ),
    [date, setDate] = useState(
      initialExam ? examLocal(initialExam.startsAt).slice(0, 10) : today,
    ),
    [time, setTime] = useState(
      initialExam ? examLocal(initialExam.startsAt).slice(11, 16) : "09:50",
    ),
    [duration, setDuration] = useState(initialExam?.duration || 45),
    [mode, setMode] = useState(initialExam?.mode || "ONLINE"),
    [invigilator, setInvigilator] = useState(initialExam?.invigilatorId || ""),
    [room, setRoom] = useState(initialExam?.roomId || ""),
    [late, setLate] = useState(settings?.lateMinutes ?? 10),
    [selection, setSelection] = useState(settings?.selection || "AUTO"),
    [bank, setBank] = useState<BankPage | null>(null),
    [bankError, setBankError] = useState(""),
    [bankLoading, setBankLoading] = useState(true),
    [bankRevision, setBankRevision] = useState(0),
    [recipe, setRecipe] = useState<
      { topic: string; easy: number; medium: number; hard: number }[]
    >(
      settings?.recipe?.length
        ? settings.recipe
        : [{ topic: "", easy: 0, medium: 0, hard: 0 }],
    ),
    [ids, setIds] = useState<string[]>(initial?.selectedQuestionIds || []),
    [manualPage, setManualPage] = useState(1),
    [points, setPoints] = useState(settings?.pointsPerQuestion || 5),
    [shuffleQuestions, setShuffleQuestions] = useState(
      settings?.shuffleQuestions ?? true,
    ),
    [shuffleOptions, setShuffleOptions] = useState(
      settings?.shuffleOptions ?? true,
    ),
    [focus, setFocus] = useState(settings?.trackFocus ?? true),
    [visibility, setVisibility] = useState(settings?.visibility || "PUBLISHED"),
    [journal] = useState(initialExam?.countInJournal ?? true),
    [preview, setPreview] = useState<CheckPreview | null>(null),
    [conflictReason, setConflictReason] = useState(
      initialExam?.conflictReason || "",
    ),
    [error, setError] = useState(""),
    [checkError, setCheckError] = useState(""),
    [busy, setBusy] = useState(false),
    [checking, setChecking] = useState(false),
    [reason, setReason] = useState(""),
    [publish, setPublish] = useState(false);
  const requestKey = useRef(crypto.randomUUID()),
    chosenTerm = catalog.terms.find((t) => t.id === term),
    year = chosenTerm?.academicYearId || catalog.years[0]?.id || "",
    topics = [
      ...new Set(
        bank?.tree.flatMap((f) =>
          f.id === subject
            ? f.grades.flatMap((g) => g.topics.map((t) => t.name))
            : [],
        ) || [],
      ),
    ];
  useEffect(() => {
    if (!customName)
      setName(
        (catalog.subjects.find((f) => f.id === subject)?.name || "") +
          " · " +
          purposes[purpose],
      );
  }, [subject, purpose, catalog, customName]);
  useEffect(() => {
    const c = new AbortController();
    setBankError("");
    if (selection === "NONE") {
      setBankLoading(false);
      return;
    }
    setBankLoading(true);
    setBank(null);
    api<BankPage>(
      "/exam-studio/bank?subjectId=" +
        subject +
        "&bankStatus=APPROVED&forExam=true&page=" +
        manualPage,
      { signal: c.signal },
    )
      .then((d) => {
        if (!c.signal.aborted) setBank(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setBankError(failure(e));
      })
      .finally(() => {
        if (!c.signal.aborted) setBankLoading(false);
      });
    return () => c.abort();
  }, [subject, manualPage, selection, bankRevision]);
  function payload(publishNow = false) {
    const startsAt = examIso(date + "T" + time),
      endsAt = new Date(
        new Date(startsAt).getTime() + duration * 60000,
      ).toISOString();
    return {
      requestKey: requestKey.current,
      name,
      kind: (
        {
          CONTROL: "INTERIM",
          QUARTER: "QUARTER",
          FINAL: "ANNUAL",
          PRACTICE: "OTHER",
          LEVEL: "ENTRY",
        } as Record<string, string>
      )[purpose],
      mode,
      academicYearId: year,
      termId: term,
      subjectId: subject,
      startsAt,
      endsAt,
      duration,
      ...(room ? { roomId: room } : {}),
      ...(invigilator ? { invigilatorId: invigilator } : {}),
      scopes: courses.map((sourceId) => ({ sourceId })),
      passingPercent: 56,
      maximumAttempts: 2,
      retakeRule: "BEST",
      countInJournal: journal && !["LEVEL", "PRACTICE"].includes(purpose),
      assessmentKind: "CONTROL",
      conflictReason,
      purpose,
      selection,
      recipe,
      questionIds: ids,
      pointsPerQuestion: points,
      shuffleQuestions,
      shuffleOptions,
      trackFocus: focus,
      lateMinutes: late,
      visibility,
      publishNow,
      reason: reason || "Imtihon ro‘yxatga kiritildi",
    };
  }
  const fingerprint = JSON.stringify({
    subject,
    term,
    purpose,
    name,
    courses,
    date,
    time,
    duration,
    mode,
    room,
    invigilator,
    selection,
    recipe,
    ids,
    points,
    shuffleQuestions,
    shuffleOptions,
    focus,
    late,
    visibility,
    journal,
    conflictReason,
  });
  useEffect(() => {
    setPreview(null);
    setCheckError("");
    setError("");
    setChecking(false);
    if (
      !subject ||
      !term ||
      !courses.length ||
      !date ||
      !time ||
      duration < 5 ||
      (selection !== "NONE" && points < 1) ||
      !name ||
      (selection === "AUTO" &&
        !recipe.some((r) => r.topic && r.easy + r.medium + r.hard > 0)) ||
      (selection === "MANUAL" && !ids.length)
    )
      return;
    let alive = true;
    const timer = setTimeout(() => {
      setChecking(true);
      post<CheckPreview>("/exam-studio/preview", payload())
        .then((d) => {
          if (alive) setPreview(d);
        })
        .catch((e) => {
          if (alive) setCheckError(failure(e));
        })
        .finally(() => {
          if (alive) setChecking(false);
        });
    }, 500);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [fingerprint]);
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (busy) return;
    if (selection !== "NONE" && questionCount < 1) {
      setError("Kamida bitta savol tanlang.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const b = payload(publish);
      await post("/exam-studio/preview", b);
      const d = initial
        ? await api<{ id: string }>("/exam-studio/" + initial.exam.id, {
            method: "PATCH",
            body: JSON.stringify({ ...b, version: initial.exam.version }),
          })
        : await post<{ id: string }>("/exam-studio/create", b);
      saved(d.id);
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  const questionCount =
    selection === "AUTO"
      ? recipe.reduce((n, r) => n + r.easy + r.medium + r.hard, 0)
      : selection === "MANUAL"
        ? ids.length
        : 0;
  return (
    <StudioDialog
      exam
      title={initial ? "Qoralamani tahrirlash" : "Imtihon yaratish"}
      subtitle={
        (catalog.years.find((y) => y.id === year)?.name || "") +
        " · bitta oynada: savollar, vaqt va sinflar"
      }
      close={() => {
        if (!busy) close();
      }}
    >
      <form onSubmit={submit}>
        <section className={s.section}>
          <Tag>1 · ASOSIY</Tag>
          <div className={`${s.fields} ${s.basicFields}`}>
            <label>
              <span className={s.labelLine} style={{ margin: 0 }}>
                Nomi <Badge tone="green">avtomatik taklif</Badge>
              </span>
              <UiInput
                aria-label="Nomi"
                autoFocus
                required
                maxLength={160}
                value={name}
                onChange={(ev) => {
                  setCustomName(true);
                  setName(ev.target.value);
                }}
              />
            </label>
            <label>
              Fan
              <UiSelect
                aria-label="Fan"
                required
                value={subject}
                onChange={(ev) => {
                  setSubject(ev.target.value);
                  setCourses([]);
                  setRecipe([{ topic: "", easy: 0, medium: 0, hard: 0 }]);
                  setIds([]);
                  setManualPage(1);
                }}
              >
                {catalog.subjects.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </UiSelect>
            </label>
            <label>
              Davr
              <UiSelect
                aria-label="Davr"
                required
                value={term}
                onChange={(ev) => {
                  setTerm(ev.target.value);
                  setCourses([]);
                }}
              >
                {catalog.terms
                  .filter((t) => t.status !== "CLOSED")
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </UiSelect>
            </label>
          </div>
          <div className={s.labelLine}>
            <strong>Turi</strong>
            <small>
              tur jurnalga qaysi baho sifatida tushishini belgilaydi
            </small>
          </div>
          <Segments
            values={purposes}
            value={purpose}
            change={setPurpose}
            label="Imtihon turi"
          />
        </section>
        <section className={s.section}>
          <Tag tone="green">2 · KIMLAR UCHUN</Tag>
          <div className={s.classPills}>
            {catalog.courses
              .filter(
                (c) => c.subjectId === subject && c.academicYearId === year,
              )
              .map((c) => (
                <UiButton
                  key={c.id}
                  type="button"
                  aria-pressed={courses.includes(c.id)}
                  className={courses.includes(c.id) ? s.classActive : ""}
                  onClick={() =>
                    setCourses((v) =>
                      v.includes(c.id)
                        ? v.filter((id) => id !== c.id)
                        : [...v, c.id],
                    )
                  }
                >
                  {c.name}
                  {courses.includes(c.id) &&
                  (preview?.scopeCounts?.find((s) => s.sourceId === c.id)
                    ?.students ?? c.studentCount) !== undefined
                    ? " · " +
                      (preview?.scopeCounts?.find((s) => s.sourceId === c.id)
                        ?.students ?? c.studentCount)
                    : ""}
                  {c.mode === "LEVEL_GROUP"
                    ? " · daraja"
                    : c.mode === "INTERNAL_GROUP"
                      ? " · guruh"
                      : ""}
                </UiButton>
              ))}
            <span className={s.audienceHint}>
              Sinf guruhi yoki daraja guruhi ham tanlanadi
            </span>
          </div>
          {!catalog.courses.some(
            (c) => c.subjectId === subject && c.academicYearId === year,
          ) && (
            <p className={s.warning}>
              Bu fan uchun faol sinf yoki guruh biriktiruvi yo‘q.
            </p>
          )}
          <p className={s.muted}>
            {preview ? (
              <>
                Jami <strong>{preview.students} o‘quvchi</strong> · faol,
                ketganlar kirmaydi
              </>
            ) : courses.length &&
              courses.every(
                (id) =>
                  catalog.courses.find((c) => c.id === id)?.studentCount !==
                  undefined,
              ) ? (
              <>
                Jami{" "}
                <strong>
                  {catalog.courses
                    .filter((c) => courses.includes(c.id))
                    .reduce((n, c) => n + (c.studentCount ?? 0), 0)}{" "}
                  o‘quvchi
                </strong>{" "}
                · hozirgi faol tarkib; imtihon sanasi bo‘yicha tekshiriladi
              </>
            ) : (
              "Sinf yoki guruh tanlang · faol o‘quvchilar hisoblanadi"
            )}
          </p>
        </section>
        <section className={s.section}>
          <Tag tone="amber">3 · VAQT VA SHAKL</Tag>
          <div className={`${s.fields} ${s.fourFields}`}>
            <label>
              Sana
              <UiInput
                required
                type="date"
                value={date}
                min={chosenTerm?.startDate.slice(0, 10)}
                max={chosenTerm?.endDate.slice(0, 10)}
                onChange={(ev) => setDate(ev.target.value)}
              />
            </label>
            <label>
              Boshlanishi
              <UiInput
                required
                type="time"
                value={time}
                onChange={(ev) => setTime(ev.target.value)}
              />
            </label>
            <label>
              Davomiyligi
              <span className={s.unitField}>
                <ExamNumberInput
                  required
                  min={5}
                  max={360}
                  value={duration}
                  change={setDuration}
                />
                <span>daq</span>
              </span>
            </label>
            <div>
              <div className={s.labelLine} style={{ margin: "0 0 6px" }}>
                <strong>Shakl</strong>
              </div>
              <Segments
                label="Imtihon shakli"
                values={{ ONLINE: "Onlayn", PAPER: "Qog‘ozda" }}
                value={mode}
                change={(v) => {
                  setMode(v);
                  if (v === "ONLINE" && selection === "NONE")
                    setSelection("AUTO");
                }}
              />
            </div>
            <label>
              Kuzatuvchi
              <UiSelect
                aria-label="Kuzatuvchi"
                value={invigilator}
                onChange={(ev) => setInvigilator(ev.target.value)}
              >
                <option value="">Tanlanmagan</option>
                {catalog.teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </UiSelect>
            </label>
            <label>
              Xona
              <UiSelect
                aria-label="Xona"
                value={room}
                onChange={(ev) => setRoom(ev.target.value)}
              >
                <option value="">Tanlanmagan</option>
                {catalog.rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </UiSelect>
            </label>
            <label>
              Kechikib kirish
              <span className={s.unitField}>
                <ExamNumberInput
                  required
                  min={0}
                  max={120}
                  value={late}
                  change={setLate}
                />
                <span>daq</span>
              </span>
            </label>
          </div>
        </section>
        <section className={s.section}>
          <Tag tone="purple">4 · SAVOLLAR</Tag>
          <div className={s.choices}>
            {[
              [
                "AUTO",
                "Bankdan avtomatik",
                "Mavzu va qiyinlik bo‘yicha tanlanadi",
              ],
              ["MANUAL", "Qo‘lda tanlash", "Savollar ro‘yxatidan"],
              ["NONE", "Savollarsiz (qog‘oz)", "Faqat natija kiritiladi"],
            ].map(([v, title, note]) => (
              <UiButton
                type="button"
                key={v}
                className={selection === v ? s.choiceActive : ""}
                aria-pressed={selection === v}
                onClick={() => {
                  setSelection(v);
                  if (v === "NONE") setMode("PAPER");
                }}
              >
                <strong>{title}</strong>
                <small>{note}</small>
              </UiButton>
            ))}
          </div>
          {selection !== "NONE" && (
            <>
              {bankError ? (
                <div className={`${s.alert} ${s.error}`} role="alert">
                  Savollar bankini yuklab bo‘lmadi. {bankError}{" "}
                  <StudioButton
                    disabled={bankLoading}
                    onClick={() => setBankRevision((n) => n + 1)}
                  >
                    Qayta yuklash
                  </StudioButton>
                </div>
              ) : bankLoading ? (
                <p className={s.muted} role="status">
                  Savollar banki yuklanmoqda…
                </p>
              ) : !topics.length ? (
                <p className={s.absence}>
                  Bu fan uchun tasdiqlangan savollar yo‘q. Avval savollar
                  bankiga savol qo‘shing va tasdiqlang.
                </p>
              ) : null}
            </>
          )}
          {selection === "AUTO" ? (
            <>
              <div data-ui="table-scroll" className={s.tableWrap}>
                <UiTable kind="default" scroll={false} className={s.recipe}>
                  <thead>
                    <UiTableRow>
                      {["Mavzu", "Oson", "O‘rta", "Qiyin", "Bankda", ""].map(
                        (v, i) => (
                          <UiTableHeadCell key={i}>{v}</UiTableHeadCell>
                        ),
                      )}
                    </UiTableRow>
                  </thead>
                  <tbody>
                    {recipe.map((r, i) => (
                      <UiTableRow key={i}>
                        <UiTableCell>
                          <UiSelect
                            required
                            aria-label={i + 1 + "-mavzu"}
                            value={r.topic}
                            onChange={(ev) =>
                              setRecipe((v) =>
                                v.map((a, n) =>
                                  n === i
                                    ? { ...a, topic: ev.target.value }
                                    : a,
                                ),
                              )
                            }
                          >
                            <option value="">Mavzuni tanlang</option>
                            {topics.map((t) => (
                              <option key={t}>{t}</option>
                            ))}
                          </UiSelect>
                        </UiTableCell>
                        {(["easy", "medium", "hard"] as const).map(
                          (level, j) => (
                            <UiTableCell key={level}>
                              <ExamNumberInput
                                aria-label={
                                  (r.topic || "Mavzu") +
                                  " " +
                                  ["oson", "o‘rta", "qiyin"][j]
                                }
                                min={0}
                                max={100}
                                value={r[level]}
                                change={(count) =>
                                  setRecipe((v) =>
                                    v.map((a, n) =>
                                      n === i
                                        ? {
                                            ...a,
                                            [level]: count,
                                          }
                                        : a,
                                    ),
                                  )
                                }
                              />
                            </UiTableCell>
                          ),
                        )}
                        <UiTableCell>
                          <Badge tone="green">
                            {bank?.tree
                              .find((f) => f.id === subject)
                              ?.grades.reduce(
                                (n, g) =>
                                  n +
                                  g.topics
                                    .filter((t) => t.name === r.topic)
                                    .reduce((n, t) => n + t.count, 0),
                                0,
                              ) ?? 0}
                          </Badge>
                        </UiTableCell>
                        <UiTableCell>
                          <UiButton
                            type="button"
                            className={s.subtle}
                            aria-label="Mavzuni olib tashlash"
                            disabled={recipe.length <= 1}
                            onClick={() =>
                              setRecipe((v) => v.filter((_, n) => n !== i))
                            }
                          >
                            ×
                          </UiButton>
                        </UiTableCell>
                      </UiTableRow>
                    ))}
                  </tbody>
                </UiTable>
              </div>
              <div className={s.total}>
                <strong>
                  Jami {questionCount} savol · har biri{" "}
                  <ExamNumberInput
                    aria-label="Har bir savol bali"
                    className={s.inlinePoints}
                    required
                    min={1}
                    max={1000}
                    value={points}
                    change={setPoints}
                  />{" "}
                  ball = {questionCount * points} ball
                </strong>
                <UiButton
                  type="button"
                  className={s.subtle}
                  disabled={recipe.length >= 30}
                  onClick={() =>
                    setRecipe((v) => [
                      ...v,
                      { topic: "", easy: 0, medium: 0, hard: 0 },
                    ])
                  }
                >
                  + Mavzu qo‘shish
                </UiButton>
              </div>
            </>
          ) : selection === "MANUAL" ? (
            <>
              <div data-ui="table-scroll" className={s.tableWrap}>
                <UiTable kind="default" scroll={false}>
                  <thead>
                    <UiTableRow>
                      <UiTableHeadCell></UiTableHeadCell>
                      <UiTableHeadCell>Kod · savol</UiTableHeadCell>
                      <UiTableHeadCell>Tur</UiTableHeadCell>
                      <UiTableHeadCell>Qiyinlik</UiTableHeadCell>
                    </UiTableRow>
                  </thead>
                  <tbody>
                    {bank?.items.map((q) => (
                      <UiTableRow key={q.id}>
                        <UiTableCell>
                          <UiInput
                            type="checkbox"
                            aria-label={q.code + " tanlash"}
                            checked={ids.includes(q.id)}
                            onChange={(ev) =>
                              setIds((v) =>
                                ev.target.checked
                                  ? [...v, q.id]
                                  : v.filter((id) => id !== q.id),
                              )
                            }
                          />
                        </UiTableCell>
                        <UiTableCell>
                          <span className={s.code}>{q.code}</span> · {q.text}
                        </UiTableCell>
                        <UiTableCell>{questionKinds[q.kind]}</UiTableCell>
                        <UiTableCell>{difficulties[q.difficulty]}</UiTableCell>
                      </UiTableRow>
                    ))}
                  </tbody>
                </UiTable>
              </div>
              <div className={s.foot}>
                <strong>{ids.length} savol tanlangan</strong>
                <div className={s.actions}>
                  <StudioButton
                    disabled={manualPage === 1}
                    onClick={() => setManualPage((n) => n - 1)}
                  >
                    Oldingi
                  </StudioButton>
                  <StudioButton
                    disabled={!bank?.hasNext}
                    onClick={() => setManualPage((n) => n + 1)}
                  >
                    Keyingi
                  </StudioButton>
                </div>
              </div>
            </>
          ) : (
            <p className={s.absence}>
              Savol variantlari kerak emas. Qog‘ozdagi natijalar 100 ballik
              shkala bo‘yicha kiritiladi.
            </p>
          )}
          {selection === "MANUAL" && (
            <label className={s.section} style={{ maxWidth: 200 }}>
              Har bir savol bali
              <ExamNumberInput
                required
                min={1}
                max={1000}
                value={points}
                change={setPoints}
              />
            </label>
          )}
        </section>
        <section className={s.section}>
          <Tag>5 · SOZLAMALAR</Tag>
          <Toggle
            label="Savollar tartibini aralashtirish"
            value={shuffleQuestions}
            change={setShuffleQuestions}
          />
          <Toggle
            label="Variantlar tartibini aralashtirish"
            note="Har o‘quvchiga o‘z tartibi chiqadi"
            value={shuffleOptions}
            change={setShuffleOptions}
          />
          <Toggle
            label="Boshqa oynaga o‘tishni qayd etish"
            note="Natijada belgi bo‘ladi, o‘qituvchi ko‘radi"
            value={focus}
            change={setFocus}
          />
          <div className={s.toggleRow}>
            <span>Natijani ko‘rsatish</span>
            <Segments
              label="Natijani ko‘rsatish"
              values={{
                IMMEDIATE: "Darhol",
                PUBLISHED: "E’londan keyin",
                HIDDEN: "Ko‘rsatilmasin",
              }}
              value={visibility}
              change={setVisibility}
            />
          </div>
        </section>
        <section className={s.checks}>
          <h3>TEKSHIRUV (SAQLASHDAN OLDIN)</h3>
          <strong>
            {questionCount} savol ·{" "}
            {selection === "NONE" ? 100 : questionCount * points} ball ·{" "}
            {duration} daqiqa · {courses.length} sinf/guruh ·{" "}
            {preview?.students ?? "—"} o‘quvchi
          </strong>
          {checking ? (
            <p className={s.muted}>Tekshirilmoqda…</p>
          ) : preview ? (
            preview.checks.map((v) => (
              <div className={s.checkLine} key={v}>
                <b>✓</b>
                <span>{v}</span>
              </div>
            ))
          ) : (
            <p className={s.muted}>
              {checkError ||
                "Asosiy maydonlar, sinf va savollarni tanlang — tekshiruv avtomatik ishlaydi."}
            </p>
          )}
          {preview?.warnings.map((w) => (
            <div className={s.checkLine} key={w}>
              <b style={{ color: "#946000" }}>!</b>
              <span className={s.textAmber}>{w}</span>
            </div>
          ))}
          {preview?.warnings.length || conflictReason ? (
            <label className={s.section}>
              Jadval to‘qnashuvi bo‘yicha kelishuv sababi
              <UiInput
                required
                minLength={5}
                maxLength={300}
                value={conflictReason}
                onChange={(ev) => setConflictReason(ev.target.value)}
              />
            </label>
          ) : null}
        </section>
        {error && (
          <div className={`${s.alert} ${s.error}`} role="alert">
            {error}
          </div>
        )}
        <footer className={s.modalFooter}>
          <small>
            {catalog.manage
              ? "Nashr etilgach o‘quvchilarga, ota-onalarga va kuzatuvchiga xabar boradi"
              : "Qoralamani zavuch yoki direktor nashr etadi."}
          </small>
          <StudioButton
            type="submit"
            disabled={busy || !courses.length}
            onClick={() => setPublish(false)}
          >
            Qoralama sifatida saqlash
          </StudioButton>
          <StudioButton
            type="submit"
            primary
            title={
              catalog.manage
                ? undefined
                : "Nashr etish zavuch yoki direktor vakolatida"
            }
            disabled={!catalog.manage || busy || !preview || !!checkError}
            onClick={() => setPublish(true)}
          >
            {busy ? "Saqlanmoqda…" : "Nashr etish"}
          </StudioButton>
        </footer>
      </form>
    </StudioDialog>
  );
}
export function StudioImport({
  close,
  saved,
}: {
  close: () => void;
  saved: () => void;
}) {
  const [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState<{
      id: string;
      items: {
        row: number;
        state: string;
        text: string;
        message: string;
        destination: {
          subject: string;
          subjectCode: string;
          grade: number;
          topic: string;
          newTopic: boolean;
        };
      }[];
      counts: { new: number; exists: number; errors: number };
    } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function upload(ev: FormEvent) {
    ev.preventDefault();
    if (!file || busy) return;
    if (!/\.xlsx$/i.test(file.name)) {
      setError("Faqat .xlsx shablonini tanlang.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const b = new FormData();
      b.append("file", file);
      setPreview(
        await api("/exam-studio/bank/import", { method: "POST", body: b }),
      );
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    setBusy(true);
    try {
      await post("/exam-studio/bank/confirm", { previewId: preview!.id });
      saved();
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <StudioDialog
      title="Excel import"
      subtitle="Shablonni to‘ldiring, rangli tekshiruvdan so‘ng saqlang"
      close={() => {
        if (!busy) close();
      }}
    >
      <div className={s.actions}>
        <StudioButton
          onClick={() =>
            void bankDownload("xlsx", true).catch((e) => setError(failure(e)))
          }
        >
          Excel shablon
        </StudioButton>
      </div>
      <p className={s.note}>
        500 tagacha savol · 2 MiBgacha .xlsx. Fan kodi shablon ustunida
        yoziladi. Savollar qoralama holatda saqlanadi.
      </p>
      <p className={s.note}>
        Har qator — bitta savol. Fan kodi, Sinf va Mavzu ustunlari uning
        bankdagi joyini belgilaydi. Bitta faylda turli mavzularni kiriting.
        Ruxsatli fan kodlari shablonning Yoriqnoma, misollar Namuna varag‘ida;
        import uchun Malumotlar varag‘ini to‘ldiring.
      </p>
      <form onSubmit={upload}>
        <label>
          Fayl
          <UiInput
            required
            type="file"
            accept=".xlsx"
            onChange={(ev) => {
              setFile(ev.target.files?.[0] || null);
              setPreview(null);
            }}
          />
        </label>
        <div className={s.modalFooter}>
          <StudioButton type="submit" disabled={!file || busy}>
            {busy ? "Tekshirilmoqda…" : "Faylni tekshirish"}
          </StudioButton>
        </div>
      </form>
      {error && (
        <div className={`${s.alert} ${s.error}`} role="alert">
          {error}
        </div>
      )}
      {preview && (
        <>
          <div className={s.actions}>
            <Badge tone="green">Yangi {preview.counts.new}</Badge>
            <Badge tone="amber">Mavjud {preview.counts.exists}</Badge>
            <Badge tone="red">Xato {preview.counts.errors}</Badge>
          </div>
          <div data-ui="table-scroll" className={s.tableWrap}>
            <UiTable kind="default" scroll={false} className={s.importTable}>
              <thead>
                <UiTableRow>
                  <UiTableHeadCell>Qator</UiTableHeadCell>
                  <UiTableHeadCell>Fan · sinf · mavzu</UiTableHeadCell>
                  <UiTableHeadCell>Savol</UiTableHeadCell>
                  <UiTableHeadCell>Tekshiruv</UiTableHeadCell>
                </UiTableRow>
              </thead>
              <tbody>
                {preview.items.map((row) => (
                  <UiTableRow
                    key={row.row}
                    className={
                      row.state === "NEW"
                        ? s.importNew
                        : row.state === "EXISTS"
                          ? s.importExists
                          : s.importError
                    }
                  >
                    <UiTableCell>{row.row}</UiTableCell>
                    <UiTableCell>
                      <strong>{row.destination.subject}</strong>
                      <br />
                      {row.destination.grade}-sinf · {row.destination.topic}
                      {row.destination.newTopic && (
                        <div>
                          <Badge tone="amber">Yangi mavzu</Badge>
                        </div>
                      )}
                    </UiTableCell>
                    <UiTableCell>{row.text}</UiTableCell>
                    <UiTableCell>{row.message}</UiTableCell>
                  </UiTableRow>
                ))}
              </tbody>
            </UiTable>
          </div>
          <footer className={s.modalFooter}>
            <small>
              Mavjud savollar o‘zgartirilmaydi. Xatolar bo‘lsa faylni tuzatib
              qayta yuboring. Yangi mavzular savollar bilan birga yaratiladi.
            </small>
            <StudioButton
              primary
              disabled={busy || !!preview.counts.errors || !preview.counts.new}
              onClick={() => void confirm()}
            >
              Yangi savollarni saqlash
            </StudioButton>
          </footer>
        </>
      )}
    </StudioDialog>
  );
}
export function StudioPolicy({
  policy,
  close,
  saved,
}: {
  policy: BankPage["policy"];
  close: () => void;
  saved: () => void;
}) {
  const [required, setRequired] = useState(policy.requireApproval),
    [leaders, setLeaders] = useState(
      (policy.leaderOptions || [])
        .filter((l) => l.approved)
        .map((l) => l.staffId + ":" + l.subjectId),
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <StudioDialog
      title="Savollarni tasdiqlash"
      subtitle="Zavuch, direktor va biriktirilgan fan rahbarlari"
      close={() => {
        if (!busy) close();
      }}
    >
      <Toggle
        label="Savollar tasdiqlangandan keyin imtihonda ishlatilsin"
        value={required}
        change={setRequired}
      />
      <p className={s.note}>
        Bu qadam o‘chirilsa o‘qituvchining “Tasdiqlash uchun yuborish” amali
        savolni darhol tasdiqlaydi.
      </p>
      <h3>Fan rahbarlari</h3>
      {(policy.leaderOptions || []).map((l) => {
        const key = l.staffId + ":" + l.subjectId;
        return (
          <label
            key={key}
            style={{
              flexDirection: "row",
              margin: "10px 0",
              alignItems: "center",
            }}
          >
            <UiInput
              type="checkbox"
              checked={leaders.includes(key)}
              onChange={(ev) =>
                setLeaders((v) =>
                  ev.target.checked ? [...v, key] : v.filter((k) => k !== key),
                )
              }
            />
            {l.label}
          </label>
        );
      })}
      {error && (
        <p className={`${s.alert} ${s.error}`} role="alert">
          {error}
        </p>
      )}
      <footer className={s.modalFooter}>
        <StudioButton disabled={busy} onClick={close}>
          Orqaga
        </StudioButton>
        <StudioButton
          primary
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await post("/exam-studio/bank-policy", {
                version: policy.version,
                requireApproval: required,
                leaders: leaders.map((k) => {
                  const [staffId, subjectId] = k.split(":");
                  return { staffId, subjectId };
                }),
              });
              saved();
            } catch (e) {
              setError(failure(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          Saqlash
        </StudioButton>
      </footer>
    </StudioDialog>
  );
}
export function StudioLevelTransfer({
  exam,
  close,
  saved,
}: {
  exam: { id: string; subjectId: string; academicYearId: string };
  close: () => void;
  saved: () => void;
}) {
  const [cards, setCards] = useState<
      { id: string; name: string; subject: { id: string } }[]
    >([]),
    [scheme, setScheme] = useState(""),
    [date, setDate] = useState(
      new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10),
    ),
    [preview, setPreview] = useState<
      import("@/lib/level-groups").LGPreview | null
    >(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    api<{ cards: typeof cards }>("/level-groups/meta/" + exam.academicYearId, {
      signal: c.signal,
    })
      .then((d) =>
        setCards(d.cards.filter((c) => c.subject.id === exam.subjectId)),
      )
      .catch((e) => {
        if (!c.signal.aborted) setError(failure(e));
      });
    return () => c.abort();
  }, [exam.academicYearId, exam.subjectId]);
  return (
    <StudioDialog
      title="Daraja guruhlariga uzatish"
      subtitle="Imtihonning baholangan natijalari guruh taqsimotida tekshiriladi"
      close={() => {
        if (!busy) close();
      }}
    >
      <div className={`${s.fields} ${s.twoFields}`}>
        <label>
          Daraja sxemasi
          <UiSelect
            value={scheme}
            onChange={(ev) => {
              setScheme(ev.target.value);
              setPreview(null);
            }}
          >
            <option value="">Tanlang</option>
            {cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </UiSelect>
        </label>
        <label>
          Biriktirish sanasi
          <UiInput
            type="date"
            value={date}
            onChange={(ev) => {
              setDate(ev.target.value);
              setPreview(null);
            }}
          />
        </label>
      </div>
      {preview && (
        <>
          <div className={`${s.actions} ${s.section}`}>
            <Badge tone="green">Yangi {preview.accepted ?? 0}</Badge>
            <Badge tone="amber">Mavjud {preview.existing ?? 0}</Badge>
            <Badge tone="red">Xato {preview.errors ?? 0}</Badge>
          </div>
          <div data-ui="table-scroll" className={s.tableWrap}>
            <UiTable kind="default" scroll={false} className={s.importTable}>
              <thead>
                <UiTableRow>
                  <UiTableHeadCell>O‘quvchi</UiTableHeadCell>
                  <UiTableHeadCell>Sinf</UiTableHeadCell>
                  <UiTableHeadCell>Ball</UiTableHeadCell>
                  <UiTableHeadCell>Daraja / guruh</UiTableHeadCell>
                  <UiTableHeadCell>Holat</UiTableHeadCell>
                </UiTableRow>
              </thead>
              <tbody>
                {preview.rows?.map((r, i) => (
                  <UiTableRow
                    key={i}
                    className={
                      r.state === "NEW"
                        ? s.importNew
                        : r.state === "ERROR"
                          ? s.importError
                          : s.importExists
                    }
                  >
                    <UiTableCell>{r.name}</UiTableCell>
                    <UiTableCell>{r.classCode}</UiTableCell>
                    <UiTableCell>{r.score}</UiTableCell>
                    <UiTableCell>{r.target}</UiTableCell>
                    <UiTableCell>{r.message}</UiTableCell>
                  </UiTableRow>
                ))}
              </tbody>
            </UiTable>
          </div>
        </>
      )}
      {error && (
        <p className={`${s.alert} ${s.error}`} role="alert">
          {error}
        </p>
      )}
      <footer className={s.modalFooter}>
        <StudioButton disabled={busy} onClick={close}>
          Orqaga
        </StudioButton>
        <StudioButton
          primary
          disabled={
            busy || !scheme || !date || (!!preview && !preview.accepted)
          }
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              if (preview) {
                await post("/level-groups/confirm", {
                  previewId: preview.previewId,
                });
                saved();
              } else
                setPreview(
                  await post("/exam-studio/" + exam.id + "/levels", {
                    schemeId: scheme,
                    date,
                  }),
                );
            } catch (e) {
              setError(failure(e));
              setPreview(null);
            } finally {
              setBusy(false);
            }
          }}
        >
          {preview ? "Natijalarni guruhlarga uzatish" : "Taqsimotni tekshirish"}
        </StudioButton>
      </footer>
    </StudioDialog>
  );
}
