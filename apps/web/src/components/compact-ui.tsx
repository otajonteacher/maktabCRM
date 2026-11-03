"use client";
import {
  Children,
  createElement,
  isValidElement,
  useLayoutEffect,
  useRef,
  useImperativeHandle,
} from "react";
import type {
  ComponentPropsWithRef,
  ElementType,
  ReactNode,
  HTMLAttributes,
  RefAttributes,
  CSSProperties,
} from "react";
import { Slot } from "@radix-ui/react-slot";

type BoxProps<E extends ElementType> = { as?: E } & ComponentPropsWithRef<E>;
function box<E extends ElementType>(tag: E, ui: string, props: BoxProps<E>) {
  const { as, ...rest } = props;
  return createElement(as || tag, { "data-ui": ui, ...rest });
}
export function PageHeader<E extends ElementType = "header">({
  level = "page",
  ...props
}: BoxProps<E> & { level?: "page" | "card" | "topbar" }) {
  return box(
    "header" as E,
    level === "topbar"
      ? "topbar"
      : level === "card"
        ? "card-header"
        : "page-header",
    props as BoxProps<E>,
  );
}
export function Card(
  props: HTMLAttributes<HTMLElement> &
    RefAttributes<HTMLElement> & { as?: ElementType; open?: boolean },
) {
  const { as, ...rest } = props;
  return createElement(as || "section", {
    "data-ui-card": "",
    "data-ui": "card",
    ...rest,
  });
}
export function StatCard<E extends ElementType = "div">(props: BoxProps<E>) {
  const label = Children.toArray(props.children).find(
    (child) =>
      isValidElement<{ children?: ReactNode }>(child) &&
      typeof child.props.children === "string",
  );
  const title = isValidElement<{ children?: ReactNode }>(label)
    ? String(label.props.children)
    : undefined;
  return box("div" as E, "stat-card", { title, ...props });
}
export function Button({
  asChild,
  size,
  plain,
  ...props
}: ComponentPropsWithRef<"button"> & {
  asChild?: boolean;
  size?: "page" | "card" | "small";
  plain?: boolean;
}) {
  const attrs = {
    "data-ui":
      plain ||
      props.role === "switch" ||
      props.role === "tab" ||
      props.draggable
        ? "plain-button"
        : "button",
    "data-ui-size": size,
    ...props,
  };
  return asChild ? <Slot {...attrs} /> : <button {...attrs} />;
}
export function Input(props: ComponentPropsWithRef<"input">) {
  return <input data-ui="input" {...props} />;
}
export function Select(props: ComponentPropsWithRef<"select">) {
  return <select data-ui="select" {...props} />;
}
export function Textarea(props: ComponentPropsWithRef<"textarea">) {
  return <textarea data-ui="textarea" {...props} />;
}
export function Tabs<E extends ElementType = "nav">(props: BoxProps<E>) {
  return box("nav" as E, "tabs", props);
}
export function Tag(props: ComponentPropsWithRef<"span">) {
  return <span data-ui="tag" {...props} />;
}
export function Pagination<E extends ElementType = "div">(props: BoxProps<E>) {
  return box("div" as E, "pagination", props);
}
export function Modal(props: ComponentPropsWithRef<"dialog">) {
  return <dialog data-ui="modal" {...props} />;
}
export function SidebarItem<E extends ElementType = "button">({
  asChild,
  ...props
}: BoxProps<E> & { asChild?: boolean }) {
  if (asChild)
    return (
      <Slot
        {...(props as ComponentPropsWithRef<typeof Slot>)}
        data-ui="sidebar-item"
      />
    );
  return box("button" as E, "sidebar-item", props as BoxProps<E>);
}
export function TableRow(props: ComponentPropsWithRef<"tr">) {
  return <tr data-ui="row" {...props} />;
}
function textTitle(children: ReactNode) {
  return typeof children === "string" || typeof children === "number"
    ? String(children)
    : undefined;
}
export function TableCell(props: ComponentPropsWithRef<"td">) {
  return (
    <td data-ui="cell" title={textTitle(props.children)} {...props}>
      {textTitle(props.children) !== undefined ? (
        <span data-ui-cell-text>{props.children}</span>
      ) : (
        props.children
      )}
    </td>
  );
}
export function TableHeadCell(props: ComponentPropsWithRef<"th">) {
  return (
    <th data-ui="head-cell" title={textTitle(props.children)} {...props}>
      {textTitle(props.children) !== undefined ? (
        <span data-ui-head-text>{props.children}</span>
      ) : (
        props.children
      )}
    </th>
  );
}
export function Table({
  kind = "default",
  scroll = true,
  ref,
  ...props
}: ComponentPropsWithRef<"table"> & {
  kind?: "default" | "matrix" | "journal" | "attendance";
  scroll?: boolean;
}) {
  const table = useRef<HTMLTableElement>(null);
  useImperativeHandle(ref, () => table.current!);
  useLayoutEffect(() => {
    const el = table.current;
    if (!el) return;
    const layout = () => {
      el.dataset.uiLayout =
        getComputedStyle(el).display === "table" ? "table" : "cards";
    };
    layout();
    window.addEventListener("resize", layout);
    const rows = Array.from(el.rows);
    const columns = Math.max(
      1,
      ...rows
        .slice(0, 3)
        .map((row) =>
          Array.from(row.cells).reduce((sum, cell) => sum + cell.colSpan, 0),
        ),
    );
    el.style.setProperty("--ui-columns", String(columns));
    const first = el.tHead?.rows[0]?.cells[0];
    el.toggleAttribute(
      "data-ui-indexed",
      kind === "journal" &&
        ["№", "#"].includes(first?.textContent?.trim() ?? ""),
    );
    el.toggleAttribute(
      "data-ui-selection",
      !!first?.querySelector('input[type="checkbox"]') &&
        !first.textContent?.trim(),
    );
    // Reuse each table's existing surface rather than introduce a new palette.
    for (const row of rows)
      for (const cell of Array.from(row.cells).slice(
        0,
        el.hasAttribute("data-ui-selection") ||
          el.hasAttribute("data-ui-indexed")
          ? 2
          : 1,
      )) {
        cell.removeAttribute("data-ui-surface");
        if (!transparent(getComputedStyle(cell).backgroundColor)) continue;
        let parent: Element | null = row;
        while (parent && transparent(getComputedStyle(parent).backgroundColor))
          parent = parent.parentElement;
        if (parent) {
          cell.style.setProperty(
            "--ui-cell-surface",
            getComputedStyle(parent).backgroundColor,
          );
          cell.setAttribute("data-ui-surface", "");
        }
      }
    return () => window.removeEventListener("resize", layout);
  }, [props.children, props.className, kind]);
  const content = (
    <table data-ui="table" data-ui-kind={kind} {...props} ref={table} />
  );
  return scroll ? (
    <div data-ui="table-scroll" tabIndex={0} aria-label="Jadval">
      {content}
    </div>
  ) : (
    content
  );
}
function transparent(color: string) {
  return color === "transparent" || color === "rgba(0, 0, 0, 0)";
}

export function ScheduleGrid({
  columns,
  ...props
}: ComponentPropsWithRef<"div"> & { columns: number }) {
  return (
    <div
      data-ui="schedule-grid"
      {...props}
      style={{ ...props.style, "--ui-grid-columns": columns } as CSSProperties}
    />
  );
}
