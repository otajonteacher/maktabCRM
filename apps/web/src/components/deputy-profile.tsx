"use client";
import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { DeputyMeta } from "@/lib/deputy";
import { actionNames } from "@/lib/security-studio";
import {
  Heading,
  Card,
  Tabs,
  Table,
  Button,
  Notice,
  Empty,
  Loading,
  Pager,
  Tag,
  useLoad,
  s,
  date,
  post,
  message,
} from "./deputy-ui";
type Sessions = {
  items: {
    id: string;
    device: string;
    ipMasked: string | null;
    lastSeenAt: string;
    current: boolean;
    version: number;
  }[];
  total: number;
  page: number;
  hasNext: boolean;
};
type Activity = {
  items: { id: string; action: string; createdAt: string }[];
  total: number;
  page: number;
  hasNext: boolean;
};
export function DeputyProfilePage({ meta }: { meta: DeputyMeta }) {
  const [tab, setTab] = useState("profile"),
    [page, setPage] = useState(1),
    [rev, refresh] = useState(0),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    sessions = useLoad<Sessions>(
      tab === "security" ? "/deputy/sessions?page=" + page : null,
      rev,
    ),
    activity = useLoad<Activity>(
      tab === "activity" ? "/security-studio/activity?page=" + page : null,
    );
  async function revoke(id: string, version: number) {
    setBusy(true);
    try {
      await api("/deputy/sessions/" + id + "/revoke", post({ version }));
      refresh((n) => n + 1);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Heading
        title="Profil va xavfsizlik"
        subtitle={
          meta.profile.name +
          " · " +
          (meta.profile.position || "O‘quv ishlari bo‘yicha o‘rinbosar")
        }
      />
      <Tabs
        items={[
          ["profile", "Profil"],
          ["security", "Xavfsizlik"],
          ["activity", "Faoliyat tarixi"],
        ]}
        value={tab}
        onChange={(v) => {
          setTab(v);
          setPage(1);
        }}
      />
      {error && <Notice tone="red">{error}</Notice>}
      {tab === "profile" ? (
        <div className={`${s.two} ${s.equal}`}>
          <Card title="Mening ma’lumotlarim">
            <div className={s.facts}>
              {[
                ["F.I.O.", meta.profile.name],
                ["Xodim kodi", meta.profile.employeeNo],
                ["Login", meta.profile.login],
                ["Lavozim", meta.profile.position || "O‘IBDO‘"],
                ["Maktab", meta.school.name],
              ].map(([k, v]) => (
                <div key={k}>
                  <span>{k}</span>
                  <strong>{v}</strong>
                </div>
              ))}
            </div>
          </Card>
          <Card title="Kabinet va kirish">
            <Notice>
              O‘quv jarayoni nazorati va sizga biriktirilgan baholash
              vazifalari.
            </Notice>
            <div className={s.actions}>
              <Link className={s.button} href="/account/password">
                Parolni o‘zgartirish
              </Link>
              <Link className={s.button} href="/account/preferences">
                Shaxsiy sozlamalar
              </Link>
            </div>
          </Card>
        </div>
      ) : tab === "security" ? (
        <Card title="Faol qurilmalar">
          {!sessions.data ? (
            <Loading error={sessions.error} />
          ) : (
            <>
              <Table columns={["Qurilma", "Tarmoq", "Oxirgi faollik", "Amal"]}>
                {sessions.data.items.map((x) => (
                  <tr key={x.id}>
                    <td>
                      <strong>{x.device}</strong>{" "}
                      {x.current && <Tag tone="green">joriy</Tag>}
                    </td>
                    <td>{x.ipMasked ?? "Qayd etilmagan"}</td>
                    <td>{date(x.lastSeenAt)}</td>
                    <td>
                      {x.current ? (
                        "—"
                      ) : (
                        <Button
                          disabled={busy}
                          onClick={() => void revoke(x.id, x.version)}
                        >
                          Chiqarish
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </Table>
              <Pager {...sessions.data} onChange={setPage} />
            </>
          )}
        </Card>
      ) : (
        <Card title="Mening faoliyatim">
          {!activity.data ? (
            <Loading error={activity.error} />
          ) : (
            <>
              <Table columns={["Sana", "Amal"]}>
                {activity.data.items.map((x) => (
                  <tr key={x.id}>
                    <td>{date(x.createdAt)}</td>
                    <td>{actionNames[x.action] ?? x.action}</td>
                  </tr>
                ))}
              </Table>
              {!activity.data.items.length && <Empty />}
              <Pager {...activity.data} onChange={setPage} />
            </>
          )}
        </Card>
      )}
    </>
  );
}
