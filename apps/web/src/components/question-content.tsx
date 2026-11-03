
import { Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow } from "./compact-ui";
import { Fragment, ReactNode } from "react";
import s from "./exam-studio.module.css";

/** Deliberately small text format: React escapes every user-provided character. */
export function QuestionInline({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/(\*\*[^*\n]+\*\*|_[^_\n]+_)/g)
        .map((part, i) =>
          part.startsWith("**") && part.endsWith("**") ? (
            <strong key={i}>{part.slice(2, -2)}</strong>
          ) : part.startsWith("_") && part.endsWith("_") ? (
            <em key={i}>{part.slice(1, -1)}</em>
          ) : (
            <Fragment key={i}>{part}</Fragment>
          ),
        )}
    </>
  );
}
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
export function QuestionContent({ text }: { text: string }) {
  const lines = text.split("\n"),
    blocks: ReactNode[] = [];
  let plain: string[] = [];
  const flush = () => {
    if (plain.length) {
      blocks.push(
        <span className={s.questionProse} key={blocks.length}>
          <QuestionInline text={plain.join("\n")} />
        </span>,
      );
      plain = [];
    }
  };
  for (let i = 0; i < lines.length; i++) {
    const columns = cells(lines[i]);
    if (
      i + 1 < lines.length &&
      columns.length > 1 &&
      lines[i].includes("|") &&
      cells(lines[i + 1]).every((c) => /^:?-{3,}:?$/.test(c))
    ) {
      flush();
      const rows: string[][] = [];
      i++;
      while (i + 1 < lines.length && lines[i + 1].includes("|"))
        rows.push(cells(lines[++i]));
      blocks.push(
        <div className={s.questionTable} key={blocks.length}>
          <UiTable kind="default">
            <thead>
              <UiTableRow>
                {columns.map((c, n) => (
                  <UiTableHeadCell key={n}>
                    <QuestionInline text={c} />
                  </UiTableHeadCell>
                ))}
              </UiTableRow>
            </thead>
            <tbody>
              {rows.map((row, n) => (
                <UiTableRow key={n}>
                  {columns.map((_, j) => (
                    <UiTableCell key={j}>
                      <QuestionInline text={row[j] || ""} />
                    </UiTableCell>
                  ))}
                </UiTableRow>
              ))}
            </tbody>
          </UiTable>
        </div>,
      );
    } else plain.push(lines[i]);
  }
  flush();
  return <div className={s.questionContent}>{blocks}</div>;
}
