"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Scheme } from "@/lib/groups";
import { Dialog, Reason, useAction } from "./student-controls";
import { Button } from "./button";

type Status = {
  id: string;
  version: number;
  activeGroups: number;
  members: number;
  teachers: number;
};
export function DeleteScheme({
  scheme,
  onSaved,
  onClose,
}: {
  scheme: Scheme;
  onSaved: () => void;
  onClose: () => void;
}) {
  const action = useAction(),
    [reason, setReason] = useState(""),
    [status, setStatus] = useState<Status | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    api<Status>(`/groups/schemes/${scheme.id}/deletion`, { signal: c.signal })
      .then((v) => {
        if (!c.signal.aborted) setStatus(v);
      })
      .catch((e) => {
        if (!c.signal.aborted)
          setError(e instanceof Error ? e.message : "Sxema holati yuklanmadi.");
      });
    return () => c.abort();
  }, [scheme.id]);
  const blocked =
    !!status && !!(status.activeGroups || status.members || status.teachers);
  const stale = !!status && status.version !== scheme.version;
  return (
    <Dialog title="Sxemani o‘chirish" onClose={onClose}>
      <form
        aria-busy={action.busy}
        onSubmit={(e) => {
          e.preventDefault();
          if (!status || blocked || stale) return;
          void action.run(async () => {
            await api(`/groups/schemes/${scheme.id}/delete`, {
              method: "POST",
              body: JSON.stringify({ version: scheme.version, reason }),
            });
            onSaved();
          });
        }}
      >
        <p>
          <strong>
            {scheme.code} · {scheme.name}
          </strong>
        </p>
        <p className="muted">
          Sxema kartalardan olinadi. Shu sxemaning fan rejalari yakunlanadi yoki
          bekor qilinadi. Oldingi guruh, o‘quvchi, o‘qituvchi va o‘zgarishlar
          tarixi saqlanadi; kod qayta ishlatilmaydi.
        </p>
        {!status && !error && <p role="status">Sxema holati tekshirilmoqda…</p>}
        {blocked && (
          <p className="alert error" role="alert">
            {status!.activeGroups} ta faol guruh, {status!.members} ta amaldagi
            yoki kelgusi o‘quvchi a’zoligi, {status!.teachers} ta o‘qituvchi
            biriktirishi bor. Avval biriktirishlarni yakunlang, guruhlarni
            yoping yoki bo‘sh guruhlarni o‘chiring.
          </p>
        )}
        {stale && (
          <p className="alert error" role="alert">
            Sxema yangilangan. Oynani yoping va ro‘yxatni yangilang.
          </p>
        )}
        {(error || action.error) && (
          <p className="alert error" role="alert">
            {error || action.error}
          </p>
        )}
        <fieldset className="student-fields" disabled={action.busy}>
          <Reason value={reason} onChange={setReason} />
          <div className="form-actions">
            <Button secondary type="button" onClick={onClose}>
              Bekor qilish
            </Button>
            <Button
              disabled={
                !status ||
                blocked ||
                stale ||
                !!error ||
                reason.trim().length < 5
              }
            >
              {action.busy ? "O‘chirilmoqda…" : "O‘chirishni tasdiqlash"}
            </Button>
          </div>
        </fieldset>
      </form>
    </Dialog>
  );
}
