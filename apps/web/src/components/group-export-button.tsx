"use client";
import { useEffect, useRef, useState } from "react";
import { Download, FileSpreadsheet, LoaderCircle } from "lucide-react";
import { Button } from "./button";
import { api } from "@/lib/api";
export function GroupExportButton({
  onError,
  schemeId,
  date,
  q = "",
  groupId,
  scope,
  disabled = false,
  text = false,
}: {
  onError: (message: string) => void;
  schemeId: string;
  date: string;
  q?: string;
  groupId?: string;
  scope: "ALL" | "UNASSIGNED" | "GROUP";
  disabled?: boolean;
  text?: boolean;
}) {
  const label =
    scope === "ALL"
      ? "Tanlangan sinflardagi barcha o‘quvchilarni Excelga eksport qilish"
      : scope === "UNASSIGNED"
        ? "Biriktirilmagan o‘quvchilarni Excelga eksport qilish"
        : "Shu guruhdagi o‘quvchilarni Excelga eksport qilish";
  const [busy, setBusy] = useState(false);
  const held = useRef(false),
    controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function download() {
    if (held.current) return;
    held.current = true;
    setBusy(true);
    onError("");
    const request = new AbortController();
    controller.current = request;
    try {
      const csrf = await api<{ token: string }>("/auth/csrf", {
        signal: request.signal,
      });
      const response = await fetch(
        "/api/groups/schemes/" + schemeId + "/export",
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          signal: request.signal,
          headers: {
            "content-type": "application/json",
            "x-csrf-token": csrf.token,
          },
          body: JSON.stringify({
            scope,
            date,
            q,
            ...(groupId ? { groupId } : {}),
          }),
        },
      );
      if (response.status === 401) {
        window.location.assign("/login");
        throw Error("Qayta kiring.");
      }
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw Error(data.message || "Eksport tayyorlanmadi.");
      }
      if (
        !response.headers
          .get("content-type")
          ?.startsWith(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          )
      )
        throw Error("Excel fayli olinmadi.");
      const blob = await response.blob();
      if (request.signal.aborted) return;
      const url = URL.createObjectURL(blob),
        anchor = document.createElement("a");
      anchor.href = url;
      anchor.download =
        /filename="(guruhlar-(?:all|unassigned|group)-\d{4}-\d{2}-\d{2}\.xlsx)"/.exec(
          response.headers.get("content-disposition") || "",
        )?.[1] || "guruhlar.xlsx";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      if (!request.signal.aborted)
        onError(
          error instanceof Error ? error.message : "Eksport tayyorlanmadi.",
        );
    } finally {
      held.current = false;
      if (!request.signal.aborted) setBusy(false);
    }
  }
  return (
    <Button
      secondary
      type="button"
      className="student-export-button"
      disabled={busy || disabled}
      aria-busy={busy}
      aria-label={busy ? "Excel eksporti tayyorlanmoqda" : label}
      title={label + " · Barcha sahifalar · Importga mos 5 ustun"}
      onClick={() => void download()}
    >
      {text ? "Eksport" : <FileSpreadsheet size={22} aria-hidden="true" />}
      {busy ? (
        <LoaderCircle className="export-spinner" size={16} aria-hidden="true" />
      ) : (
        <Download size={16} aria-hidden="true" />
      )}
    </Button>
  );
}
