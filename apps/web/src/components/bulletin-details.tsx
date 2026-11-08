"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import {
  Catalog,
  Detail,
  Kind,
  Preview,
  date,
  num,
  percent,
  privateFile,
  send,
  states,
  textError,
} from "@/lib/bulletin";
import { Badge, Empty, Metrics, Modal, SafeText } from "./bulletin-parts";
import s from "./bulletin.module.css";
export function PostDetails({
  id,
  kind,
  catalog,
  onClose,
  onChanged,
}: {
  id: string;
  kind: Kind;
  catalog: Catalog;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<Detail | null>(null),
    [tab, setTab] = useState("all"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0),
    [operation, setOperation] = useState<"retry" | "remind" | null>(null),
    [preview, setPreview] = useState<Preview | null>(null);
  const key = useRef(crypto.randomUUID());
  const [statusPage, setStatusPage] = useState(1);
  async function refreshStatus() {
    setBusy(true);
    try {
      const d = await send<{ hasNext: boolean }>(
        `/bulletin/posts/${id}/status`,
        { page: statusPage },
      );
      setStatusPage(d.hasNext ? statusPage + 1 : 1);
      setRevision((v) => v + 1);
    } catch (e) {
      setError(textError(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const c = new AbortController();
    api<Detail>("/bulletin/posts/" + id, { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) setDetail(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(textError(e));
      });
    return () => c.abort();
  }, [id, revision]);
  const ann = kind === "ANNOUNCEMENT",
    rs = detail?.recipients ?? [],
    delivered = rs.filter((r) => r.delivered),
    read = rs.filter((r) => r.readAt),
    seen = rs.filter((r) => r.seenAt || r.readAt),
    ack = rs.filter((r) => r.acknowledgedAt),
    failed = rs.filter((r) => r.retryable || r.reason),
    unseen = rs.filter((r) => !r.seenAt && !r.readAt);
  const filtered = rs.filter((r) =>
    ann
      ? tab === "all" || (tab === "unseen" && !r.seenAt && !r.readAt)
      : tab === "all" ||
        (tab === "delivered" && r.delivered) ||
        (tab === "read" && r.readAt) ||
        (tab === "failed" && (r.retryable || r.reason)),
  );
  async function file(recipients: string) {
    setBusy(true);
    try {
      await privateFile("/bulletin/export", "qabul-qiluvchilar.xlsx", {
        kind,
        tab: ann ? "active" : "sent",
        format: "xlsx",
        postId: id,
        recipients,
        masked: true,
        page: 1,
      });
    } catch (e) {
      setError(textError(e));
    } finally {
      setBusy(false);
    }
  }
  async function prepare(op: "retry" | "remind") {
    setBusy(true);
    try {
      const p = await send<Preview>(`/bulletin/posts/${id}/${op}/preview`, {});
      setPreview(p);
      setOperation(op);
      key.current = crypto.randomUUID();
    } catch (e) {
      setError(textError(e));
    } finally {
      setBusy(false);
    }
  }
  async function execute() {
    if (!preview || !operation || !detail) return;
    setBusy(true);
    try {
      await send(`/bulletin/posts/${id}/${operation}`, {
        key: key.current,
        version: detail.post.version,
        fingerprint: preview.fingerprint,
        reason:
          operation === "retry"
            ? "Yetmagan SMSlarni tekshirib qayta yuborish"
            : "E’lonni ko‘rmaganlarga tekshirilgan eslatma",
      });
      setPreview(null);
      setOperation(null);
      setRevision((v) => v + 1);
      onChanged();
    } catch (e) {
      setError(textError(e));
    } finally {
      setBusy(false);
    }
  }
  const classNames = [...new Set(rs.flatMap((r) => r.classes ?? []))];
  return (
    <Modal
      title={
        detail?.post.title ?? (ann ? "E’lon statistikasi" : "Xabar tafsiloti")
      }
      subtitle={
        detail
          ? `${date(detail.post.publishAt, true)} · ${ann ? "E’lon" : "Bir tomonlama xabar"} · Kabinet${detail.post.channel === "BOTH" ? " va SMS" : ""}`
          : undefined
      }
      busy={busy}
      onClose={onClose}
    >
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {!detail ? (
        <Empty>Ma’lumotlar yuklanmoqda…</Empty>
      ) : (
        <>
          <div className={s.note}>
            <SafeText text={detail.post.body} />
          </div>
          <div style={{ marginTop: 14 }}>
            <Metrics
              items={
                ann
                  ? [
                      {
                        id: "seen",
                        label: "Ko‘rdi",
                        value: rs.length
                          ? (seen.length / rs.length) * 100
                          : null,
                        kind: "percent",
                        note: num(seen.length) + " ta",
                      },
                      {
                        id: "ack",
                        label: "“O‘qidim”",
                        value: rs.length
                          ? (ack.length / rs.length) * 100
                          : null,
                        kind: "percent",
                        note: num(ack.length) + " ta",
                      },
                      {
                        id: "unseen",
                        label: "Ko‘rmagan",
                        value: unseen.length,
                      },
                      {
                        id: "remaining",
                        label: "Qolgan muddat",
                        value: detail.post.expiresAt
                          ? Math.max(
                              0,
                              Math.ceil(
                                (new Date(detail.post.expiresAt).getTime() -
                                  Date.now()) /
                                  86400000,
                              ),
                            )
                          : null,
                        note: "kun",
                      },
                    ]
                  : [
                      {
                        id: "recipients",
                        label: "Qabul qiluvchi",
                        value: rs.length,
                      },
                      {
                        id: "delivered",
                        label: "Yetdi",
                        value: delivered.length,
                        note: percent(
                          rs.length
                            ? (delivered.length / rs.length) * 100
                            : null,
                        ),
                      },
                      {
                        id: "read",
                        label: "O‘qildi",
                        value: read.length,
                        note: percent(
                          rs.length ? (read.length / rs.length) * 100 : null,
                        ),
                      },
                      {
                        id: "failed",
                        label: "Yetmadi / yuborilmadi",
                        value: failed.length,
                      },
                    ]
              }
            />
          </div>
          {ann && (
            <section className={s.panel}>
              <h3>Sinflar bo‘yicha ko‘rdi</h3>
              {classNames.map((code) => {
                const rows = rs.filter((r) => r.classes?.includes(code)),
                  n = rows.filter((r) => r.seenAt || r.readAt).length;
                return (
                  <div className={s.barRow} key={code}>
                    <span>{code}</span>
                    <span className={s.bar}>
                      <i
                        style={{
                          width: (n / rows.length) * 100 + "%",
                          background: "#176c49",
                        }}
                      />
                    </span>
                    <strong>{percent((n / rows.length) * 100)}</strong>
                  </div>
                );
              })}
              {!classNames.length && (
                <Empty>Sinfga bog‘langan qabul qiluvchi yo‘q.</Empty>
              )}
            </section>
          )}
          <div className={s.chips}>
            {(ann
              ? [
                  ["all", "Hammasi", rs.length],
                  ["unseen", "Ko‘rmaganlar", unseen.length],
                ]
              : [
                  ["all", "Hammasi", rs.length],
                  ["delivered", "Yetdi", delivered.length],
                  ["read", "O‘qildi", read.length],
                  ["failed", "Yetmadi", failed.length],
                ]
            ).map(([k, v, n]) => (
              <button
                className={s.chip}
                aria-pressed={tab === k}
                key={k}
                onClick={() => setTab(String(k))}
              >
                {v} {num(n)}
              </button>
            ))}
          </div>
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead>
                <tr>
                  {["Qabul qiluvchi", "O‘quvchi", "Holat", "SMS", "Vaqt"].map(
                    (v) => (
                      <th key={v}>{v}</th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td>{r.students}</td>
                    <td>
                      <Badge
                        status={
                          r.reason
                            ? "FAILED"
                            : r.delivered
                              ? "DELIVERED"
                              : undefined
                        }
                      >
                        {r.reason
                          ? (states[r.reason] ?? r.reason)
                          : ann
                            ? r.acknowledgedAt
                              ? "O‘qidim"
                              : r.seenAt || r.readAt
                                ? "Ko‘rdi"
                                : "Ko‘rmagan"
                            : r.readAt
                              ? "Yetdi · O‘qildi"
                              : r.delivered
                                ? "Yetdi"
                                : "Navbatda"}
                      </Badge>
                    </td>
                    <td>{states[r.smsState] ?? r.smsState}</td>
                    <td>{date(r.readAt ?? r.availableAt, true)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filtered.length && <Empty />}
          </div>
          {detail.post.attachmentId && (
            <p>
              <button
                onClick={() =>
                  privateFile(
                    "/bulletin/attachments/" + detail.post.attachmentId,
                    "ilova",
                  ).catch((e) => setError(textError(e)))
                }
              >
                Ilovani yuklab olish
              </button>
            </p>
          )}
          <details style={{ marginTop: 16 }}>
            <summary>Tahrirlar tarixi ({detail.history.length})</summary>
            {detail.history.map((h) => (
              <div className={s.history} key={h.revision}>
                v{h.revision} · {h.reason} · {date(h.createdAt, true)}
              </div>
            ))}
          </details>
          {preview && (
            <section className={s.note}>
              <h3>
                {operation === "retry"
                  ? "Qayta yuborish oldidan"
                  : "Eslatma oldidan"}
              </h3>
              <p>
                {num(preview.summary.recipients)} qabul qiluvchi ·{" "}
                {num(preview.summary.sms)} SMS / {num(preview.summary.segments)}{" "}
                segment · Telefonsiz {num(preview.summary.missingPhone)}.
              </p>
              <p>{preview.preview[0]?.body}</p>
              <p>
                Taxminiy narx:{" "}
                {preview.summary.estimatedCost == null
                  ? "sozlanmagan"
                  : num(preview.summary.estimatedCost) + " so‘m"}
                {preview.summary.requiresApproval
                  ? " · Tasdiq talab qilinadi."
                  : ""}
              </p>
              <div className={s.actions}>
                <button
                  disabled={busy}
                  onClick={() => {
                    setPreview(null);
                    setOperation(null);
                  }}
                >
                  Bekor qilish
                </button>
                <button disabled={busy} className={s.primary} onClick={execute}>
                  {busy ? "Bajarilmoqda…" : "Tasdiqlash va yuborish"}
                </button>
              </div>
            </section>
          )}
          <footer className={s.modalFooter}>
            <small>
              {ann
                ? "Ko‘rish va “O‘qidim” alohida hisoblanadi."
                : "Natijasi noaniq yoki yuborilayotgan SMS qayta yuborilmaydi."}
            </small>
            <div className={s.actions}>
              {rs.some((r) => r.smsState === "ACCEPTED") && (
                <button disabled={busy} onClick={refreshStatus}>
                  SMS holatini tekshirish
                  {statusPage > 1 ? ` (${statusPage})` : ""}
                </button>
              )}
              {catalog.access.export && (
                <button
                  disabled={busy}
                  onClick={() => file(ann ? "unread" : "failed")}
                >
                  ↓ {ann ? "Ko‘rmaganlar" : "Yetmaganlar"} (Excel)
                </button>
              )}
              {!detail.post.legacy && (
                <button
                  className={s.primary}
                  disabled={
                    busy ||
                    (ann ? unseen.length === 0 : !rs.some((r) => r.retryable))
                  }
                  onClick={() => prepare(ann ? "remind" : "retry")}
                >
                  {ann ? "Ko‘rmaganlarga eslatma" : "Qayta yuborish"} (
                  {ann ? unseen.length : rs.filter((r) => r.retryable).length})
                </button>
              )}
            </div>
          </footer>
        </>
      )}
    </Modal>
  );
}
