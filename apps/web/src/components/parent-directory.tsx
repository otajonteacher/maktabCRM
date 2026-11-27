"use client";
import { RevealPhone } from "./security-users";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  MoreHorizontal,
  Pencil,
  ChevronLeft,
  ChevronRight,
  X,
  LogOut,
} from "lucide-react";
import { api } from "@/lib/api";
import {
  ParentCredentials,
  ParentAccountsPanel,
  ParentAccountStats,
  useParentAccountList,
} from "./parent-credentials";
import {
  ParentAccountDialog,
  ParentCardsDialog,
} from "./parent-account-dialogs";
import { ParentAccountAction, ParentCardsChoice } from "@/lib/parent-accounts";
import h from "./staff-hub.module.css";
import c from "./parent-credentials.module.css";
import { auditDate } from "@/lib/dates";
import { staffDownload } from "@/lib/staff-directory";
import { Dialog } from "./student-controls";
import {
  ParentForm,
  ParentChildForm,
  ParentMergeDialog,
  ParentMessageDialog,
  ParentLinkEditor,
} from "./parent-forms";
import {
  ParentRow,
  ParentLimited,
  ParentMeta,
  ParentFilters,
  ParentResult,
  parentName,
  parentRelation,
  parentChildStatus,
  parentCabinet,
  parentPost,
  displayPhone,
  displayMoney,
} from "@/lib/parents";
import s from "./parents.module.css";
const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Amal bajarilmadi.";
export function ParentDirectoryLink() {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    api("/parents/meta", { signal: c.signal })
      .then(() => setAllowed(true))
      .catch(() => {});
    return () => c.abort();
  }, []);
  return allowed ? <Link href="/dashboard/parents">Ota-onalar</Link> : null;
}
export function ParentWorkspace({ name }: { name: string }) {
  return (
    <div className="journal-personal">
      <header className="topbar">
        <strong>MaktabCRM</strong>
        <span>{name}</span>
        <Link href="/dashboard">Kabinet</Link>
        <button
          aria-label="Tizimdan chiqish"
          onClick={() =>
            void api("/auth/logout", parentPost({})).then(() =>
              window.location.assign("/login"),
            )
          }
        >
          <LogOut size={18} />
        </button>
      </header>
      <main>
        <ParentDirectory />
      </main>
    </div>
  );
}
export function ParentDirectory({technicalAdmin=false}:{technicalAdmin?:boolean}={}) {
  const [meta, setMeta] = useState<ParentMeta | null>(null),
    [result, setResult] = useState<ParentResult | null>(null),
    [filter, setFilter] = useState<ParentFilters>({
      q: "",
      status: "ALL",
      cabinet: "ALL",
      children: "ALL",
      quick: "ALL",
    }),
    [page, setPage] = useState(1),
    [revision, setRevision] = useState(0),
    [selected, setSelected] = useState<string[]>([]),
    [profile, setProfile] = useState<string | null>(null),
    [tab, setTab] = useState<"list" | "accounts">("list"),
    [accountAction, setAccountAction] = useState<ParentAccountAction | null>(
      null,
    ),
    [cards, setCards] = useState<ParentCardsChoice | null>(null),
    [creating, setCreating] = useState(false),
    [merging, setMerging] = useState(false),
    [message, setMessage] = useState<string[] | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    api<ParentMeta>("/parents/meta", { signal: c.signal })
      .then((m) => {
        setMeta(m);
        const id = new URLSearchParams(window.location.search).get("id");
        if (id && /^[a-f0-9-]{36}$/i.test(id)) setProfile(id);
        if (
          !technicalAdmin && new URLSearchParams(window.location.search).get("tab") === "accounts"
        )
          setTab("accounts");
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorText(e));
      });
    return () => c.abort();
  }, [technicalAdmin]);
  useEffect(() => {
    if (!meta || profile) return;
    const c = new AbortController();
    setResult(null);
    const timer = setTimeout(
      () =>
        api<ParentResult>("/parents/search", {
          ...parentPost({ ...filter, page, limit: 25 }),
          signal: c.signal,
        })
          .then((d) => {
            if (!c.signal.aborted) {
              setResult(d);
              setError("");
            }
          })
          .catch((e) => {
            if (!c.signal.aborted) setError(errorText(e));
          }),
      250,
    );
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [meta, filter, page, revision, profile]);
  const accounts = useParentAccountList(!technicalAdmin && !!meta?.access.manage, revision);
  function changeTab(next: "list" | "accounts") {
    setTab(next);
    setSelected([]);
    const url = new URL(window.location.href);
    next === "accounts"
      ? url.searchParams.set("tab", "accounts")
      : url.searchParams.delete("tab");
    window.history.replaceState(null, "", url.pathname + url.search);
  }
  function refresh() {
    setRevision((n) => n + 1);
    setSelected([]);
  }
  function change(next: Partial<ParentFilters>) {
    setFilter((f) => ({ ...f, ...next }));
    setResult(null);
    setPage(1);
    setSelected([]);
  }
  function open(id: string | null, notice = "") {
    setNotice(notice);
    setProfile(id);
    setSelected([]);
    const url = new URL(window.location.href);
    id ? url.searchParams.set("id", id) : url.searchParams.delete("id");
    window.history.replaceState(null, "", url.pathname + url.search);
  }
  async function exportRows(ids = selected) {
    setBusy(true);
    setError("");
    try {
      await staffDownload("/parents/export", "ota-onalar.xlsx", {
        ...filter,
        ids,
      });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  if (!meta)
    return (
      <div className={s.workspace}>
        {error ? (
          <p role="alert" className={s.error}>
            {error}
          </p>
        ) : (
          <p>Ota-onalar yuklanmoqda…</p>
        )}
      </div>
    );
  if (profile)
    return (
      <ParentProfile
        key={profile}
        id={profile}
        meta={meta}
        technicalAdmin={technicalAdmin}
        initialNotice={notice}
        back={() => {
          open(null);
          refresh();
        }}
      />
    );
  const stats = result?.stats,
    a = meta.access,
    rows = result?.items ?? [];
  return (
    <div className={`${s.workspace} ${c.compact}`}>
      <header className={s.heading}>
        <div>
          <p className={s.breadcrumb}>O‘quvchilar › Ota-onalar</p>
          <h1>Ota-onalar</h1>
          <p>
            Ota-ona va vasiylar bazasi · bir ota-ona bir nechta farzandga
            biriktiriladi
          </p>
        </div>
        <div className={s.actions}>
          {!technicalAdmin&&<button
            className={s.secondary}
            disabled={busy || !result}
            onClick={() => void exportRows()}
          >
            Eksport
          </button>}
          {!technicalAdmin&&a.manage && (
            <>
              <button
                className={s.secondary}
                onClick={() => setCards({ ids: [] })}
              >
                Karta chop etish
              </button>
              <button
                className={s.primary}
                disabled={!accounts.rows?.some((r) => r.eligible)}
                onClick={() => setAccountAction({ ids: [], mode: "ISSUE" })}
              >
                Login yaratish
              </button>
            </>
          )}
          {a.manage && (
            <button className={s.primary} onClick={() => setCreating(true)}>
              + Yangi ota-ona
            </button>
          )}
        </div>
      </header>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className={s.success}>
          {notice}
        </p>
      )}
      {!technicalAdmin&&a.manage && <ParentAccountStats rows={accounts.rows} />}
      <section
        className={`${s.card} ${s.list}`}
        aria-busy={tab === "list" && !result}
      >
        {!technicalAdmin&&a.manage && (
          <div
            className={`${h.root} ${h.tabs} ${c.tabs}`}
            role="tablist"
            aria-label="Ota-onalar bo‘limlari"
          >
            {(
              [
                ["list", "Ro‘yxat"],
                ["accounts", "Hisoblar (login)"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                role="tab"
                aria-selected={tab === value}
                onClick={() => changeTab(value)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {tab === "accounts" && a.manage ? (
          <ParentAccountsPanel
            {...accounts}
            onAction={setAccountAction}
            onCards={setCards}
            onProfile={(id) => open(id)}
          />
        ) : (
          <>
            <div className={s.filters}>
              <input
                aria-label="Ota-onalardan qidirish"
                placeholder={
                  a.manage
                    ? "Ism, telefon, kod yoki farzand ismi bo‘yicha qidirish…"
                    : a.contactOnly
                      ? "Ota-ona ismi yoki telefoni bo‘yicha qidirish…"
                      : "Ota-ona ismi yoki kodi bo‘yicha qidirish…"
                }
                maxLength={100}
                value={filter.q}
                onChange={(e) => change({ q: e.target.value })}
              />
              {(a.manage || a.contactOnly) && (
                <select
                  aria-label="Sinf"
                  value={filter.classId ?? ""}
                  onChange={(e) =>
                    change({ classId: e.target.value || undefined })
                  }
                >
                  <option value="">Sinf</option>
                  {meta.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code}
                    </option>
                  ))}
                </select>
              )}
              {a.manage && (
                <>
                  <select
                    aria-label="Kabinet"
                    value={filter.cabinet}
                    onChange={(e) => change({ cabinet: e.target.value })}
                  >
                    <option value="ALL">Kabinet</option>
                    <option value="ACTIVE">Faol</option>
                    <option value="NEVER">Kirmagan</option>
                    <option value="BLOCKED">Bloklangan</option>
                  </select>
                  <select
                    aria-label="Farzandlar soni"
                    value={filter.children}
                    onChange={(e) => change({ children: e.target.value })}
                  >
                    <option value="ALL">Farzandlar soni</option>
                    <option value="ONE">1 farzand</option>
                    <option value="MULTIPLE">Bir nechta</option>
                    <option value="NONE">Faol farzandi yo‘q</option>
                  </select>
                  <select
                    aria-label="Holat"
                    value={filter.status}
                    onChange={(e) => change({ status: e.target.value })}
                  >
                    <option value="ALL">Holat</option>
                    <option value="ACTIVE">Faol</option>
                    <option value="INACTIVE">Faol emas</option>
                  </select>
                </>
              )}
            </div>
            {a.manage && (
              <div className={s.quick}>
                {[
                  ["ALL", "Hammasi", stats?.total],
                  ["NEVER", "Kabinetga kirmagan", stats?.never],
                  ["MULTIPLE", "Bir nechta farzandli", stats?.multiple],
                  ["BLOCKED", "Bloklangan", stats?.blocked],
                ].map(([value, label, count]) => (
                  <button
                    key={value}
                    aria-pressed={filter.quick === value}
                    onClick={() => change({ quick: String(value) })}
                  >
                    {label} {count ?? "—"}
                  </button>
                ))}
              </div>
            )}
            {!technicalAdmin&&selected.length > 0 && (
              <div className={`${h.bulk} ${c.bulk}`}>
                <strong>{selected.length} ta ota-ona tanlandi</strong>
                <div className={h.row}>
                  {a.manage && (
                    <>
                      <button
                        onClick={() =>
                          setAccountAction({ ids: selected, mode: "ISSUE" })
                        }
                      >
                        Login yaratish
                      </button>
                      <button onClick={() => setCards({ ids: selected })}>
                        Karta chop etish
                      </button>
                      <button onClick={() => setMessage(selected)}>
                        Xabar yuborish
                      </button>
                    </>
                  )}
                  <button disabled={busy} onClick={() => void exportRows()}>
                    Eksport
                  </button>
                  <button
                    aria-label="Tanlovni tozalash"
                    onClick={() => setSelected([])}
                  >
                    ×
                  </button>
                </div>
              </div>
            )}
            <div className={s.tableScroll}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>
                      <input
                        type="checkbox"
                        aria-label="Sahifadagi ota-onalarni tanlash"
                        disabled={!rows.length}
                        checked={
                          !!rows.length && selected.length === rows.length
                        }
                        onChange={(e) =>
                          setSelected(
                            e.target.checked ? rows.map((p) => p.id) : [],
                          )
                        }
                      />
                    </th>
                    {a.contactOnly ? (
                      <>
                        <th>Ota-ona / vasiy</th>
                        <th>Telefon</th>
                      </>
                    ) : !a.manage ? (
                      <>
                        <th>Kod</th>
                        <th>Ota-ona / vasiy</th>
                        <th>Joriy qarz</th>
                        <th>Keyingi to‘lov</th>
                      </>
                    ) : (
                      <>
                        <th>Kod</th>
                        <th>Ota-ona / vasiy</th>
                        <th>Telefon</th>
                        <th>Farzandlari</th>
                        <th>Kabinet</th>
                        <th>Holat</th>
                        <th />
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => {
                    if (!a.manage) {
                      const g = p as ParentLimited;
                      return (
                        <tr key={p.id}>
                          <td>
                            <input
                              aria-label={g.name + "ni tanlash"}
                              type="checkbox"
                              checked={selected.includes(p.id)}
                              onChange={(e) =>
                                setSelected((v) =>
                                  e.target.checked
                                    ? [...v, p.id]
                                    : v.filter((id) => id !== p.id),
                                )
                              }
                            />
                          </td>
                          {a.contactOnly ? (
                            <>
                              <td>{g.name}</td>
                              <td>
                                {a.reveal ? (
                                  <RevealPhone
                                    id={g.id}
                                    masked={displayPhone(g.phone ?? "")}
                                  />
                                ) : (
                                  displayPhone(g.phone ?? "")
                                )}
                              </td>
                            </>
                          ) : (
                            <>
                              <td className={s.code}>{g.guardianNo}</td>
                              <td>
                                <button
                                  className={s.rowName}
                                  onClick={() => open(p.id)}
                                >
                                  {g.name}
                                </button>
                              </td>
                              <td>{displayMoney(g.finance?.debt ?? "0")}</td>
                              <td>
                                {g.finance?.nextPayment?.date ?? "Mavjud emas"}
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    }
                    const g = p as ParentRow;
                    return (
                      <tr key={g.id} className={!g.active ? s.inactive : ""}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={g.guardianNo + "ni tanlash"}
                            checked={selected.includes(g.id)}
                            onChange={(e) =>
                              setSelected((v) =>
                                e.target.checked
                                  ? [...v, g.id]
                                  : v.filter((id) => id !== g.id),
                              )
                            }
                          />
                        </td>
                        <td className={s.code}>{g.guardianNo}</td>
                        <td>
                          <button
                            className={s.rowName}
                            onClick={() => open(g.id)}
                          >
                            <strong>
                              {g.lastName} {g.firstName}
                            </strong>
                            <span>{g.middleName || "Mavjud emas"}</span>
                          </button>
                        </td>
                        <td className={s.phone}>
                          {displayPhone(g.phone) || "Mavjud emas"}
                        </td>
                        <td>
                          <div className={s.childChips}>
                            {g.children.map((c) => (
                              <span
                                className={!c.current ? s.formerChild : ""}
                                key={c.id}
                              >
                                <strong>
                                  {c.lastName} {c.firstName}
                                </strong>
                                <small>
                                  {c.class?.code} ·{" "}
                                  {parentRelation[c.relationship]}
                                  {c.status === "PROBATION" ? " · sinovda" : ""}
                                  {!c.current
                                    ? " · " +
                                      parentChildStatus(c).toLocaleLowerCase(
                                        "uz",
                                      )
                                    : ""}
                                </small>
                              </span>
                            ))}
                            {(g.childrenMore ?? 0) > 0 && (
                              <button
                                className={s.textButton}
                                onClick={() => open(g.id)}
                              >
                                + yana {g.childrenMore} farzand →
                              </button>
                            )}
                            {!g.children.length && (
                              <span className={s.muted}>Mavjud emas</span>
                            )}
                          </div>
                        </td>
                        <td>
                          <span
                            className={`${s.badge} ${g.cabinet === "ACTIVE" ? s.green : g.cabinet === "NEVER" ? s.yellow : s.red}`}
                          >
                            {parentCabinet[g.cabinet]}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`${s.badge} ${g.active ? s.green : s.gray}`}
                          >
                            {g.active ? "Faol" : "Faol emas"}
                          </span>
                        </td>
                        <td>
                          <details className={s.menu}>
                            <summary aria-label={g.guardianNo + " amallari"}>
                              <MoreHorizontal size={18} />
                            </summary>
                            <div>
                              <button onClick={() => open(g.id)}>
                                Profilni ochish
                              </button>
                              <button
                                onClick={() =>
                                  setAccountAction({
                                    ids: [g.id],
                                    mode: "ISSUE",
                                  })
                                }
                              >
                                Login yaratish
                              </button>
                              <button
                                onClick={() => {
                                  changeTab("accounts");
                                }}
                              >
                                Hisoblar (login)
                              </button>
                              <button onClick={() => setMessage([g.id])}>
                                Xabar yuborish
                              </button>
                              <button onClick={() => void exportRows([g.id])}>
                                Eksport
                              </button>
                              {g.duplicate && (
                                <button onClick={() => setMerging(true)}>
                                  Birlashtirish
                                </button>
                              )}
                            </div>
                          </details>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!result ? (
              <p className={s.empty} role="status">
                Yuklanmoqda…
              </p>
            ) : !rows.length ? (
              <p className={s.empty}>Ota-ona topilmadi.</p>
            ) : null}
            <footer className={s.pagination}>
              <span>
                {result?.total
                  ? (page - 1) * 25 +
                    1 +
                    "–" +
                    Math.min(page * 25, result.total)
                  : "0"}{" "}
                / {result?.total ?? 0} ota-ona · sahifada 25 ta
              </span>
              <div>
                <button
                  aria-label="Oldingi sahifa"
                  disabled={page <= 1 || !result}
                  onClick={() => {
                    setPage((n) => n - 1);
                    setSelected([]);
                  }}
                >
                  <ChevronLeft size={17} />
                </button>
                {Array.from(
                  { length: Math.min(3, Math.ceil((result?.total ?? 0) / 25)) },
                  (_, i) =>
                    Math.max(
                      1,
                      Math.min(
                        page - 1,
                        Math.max(1, Math.ceil((result?.total ?? 0) / 25) - 2),
                      ),
                    ) + i,
                ).map((n) => (
                  <button
                    key={n}
                    aria-current={page === n ? "page" : undefined}
                    disabled={!result}
                    onClick={() => {
                      setPage(n);
                      setSelected([]);
                    }}
                  >
                    {n}
                  </button>
                ))}
                <button
                  aria-label="Keyingi sahifa"
                  disabled={!result?.hasNext}
                  onClick={() => {
                    setPage((n) => n + 1);
                    setSelected([]);
                  }}
                >
                  <ChevronRight size={17} />
                </button>
              </div>
              <button
                disabled={!result?.hasNext}
                onClick={() => {
                  setPage((n) => n + 1);
                  setSelected([]);
                }}
              >
                Keyingi 25 ta →
              </button>
            </footer>
          </>
        )}
      </section>
      <p className={s.note}>
        Ota-ona odatda o‘quvchi qo‘shilganda avtomatik yaratiladi (telefon
        bo‘yicha). Bu sahifada ma’lumotlarni tahrirlash, kabinetni boshqarish va
        xabar yuborish mumkin. Bu bo‘lim faqat ruxsati bor xodimlarga ochiladi.
      </p>
      {creating && (
        <ParentForm
          meta={meta}
          technicalAdmin={technicalAdmin}
          close={() => setCreating(false)}
          saved={(id, notice) => {
            setCreating(false);
            open(id, notice ?? "");
          }}
        />
      )}
      {merging && (
        <ParentMergeDialog
          close={() => setMerging(false)}
          saved={(id) => {
            setMerging(false);
            open(id);
          }}
        />
      )}
      {message && (
        <ParentMessageDialog
          ids={message}
          smsReady={meta.smsReady}
          close={() => setMessage(null)}
          saved={() => {
            setMessage(null);
            setNotice(
              "Xabar tasdiqlandi. Yuborilish holati “Xabarlar” bo‘limida ko‘rinadi.",
            );
          }}
        />
      )}

      {accountAction && (
        <ParentAccountDialog
          action={accountAction}
          onClose={() => {
            setAccountAction(null);
            refresh();
          }}
          onDone={(d) => {
            setAccountAction(null);
            refresh();
            changeTab("accounts");
            setCards(d);
          }}
        />
      )}
      {cards && (
        <ParentCardsDialog choice={cards} onClose={() => setCards(null)} />
      )}
    </div>
  );
}
function ParentProfile({id,meta,back,initialNotice,technicalAdmin=false}:{id:string;meta:ParentMeta;back:()=>void;initialNotice?:string;technicalAdmin?:boolean}){
 const [credentials,setCredentials]=useState(false),[p,setParent]=useState<ParentRow|ParentLimited|null>(null),[rev,setRev]=useState(0),[error,setError]=useState(''),[notice,setNotice]=useState(initialNotice??''),[editing,setEditing]=useState(false),[attach,setAttach]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(false),[action,setAction]=useState<'BLOCK'|'UNBLOCK'|'DELETE'|null>(null),[linkEdit,setLinkEdit]=useState<ParentRow['children'][number]|null>(null),[unlink,setUnlink]=useState<ParentRow['children'][number]|null>(null),[reason,setReason]=useState('');
 useEffect(()=>{const c=new AbortController();api<ParentRow|ParentLimited>('/parents/'+id,{signal:c.signal}).then(d=>{setParent(d);setError('')}).catch(e=>{if(!c.signal.aborted)setError(errorText(e))});return()=>c.abort()},[id,rev]);
 const refresh=()=>{setRev(n=>n+1);setReason('')};
 async function command(){if(!p)return;setBusy(true);setError('');try{if(action==='DELETE'){await api('/parents/'+id+'/delete',parentPost({version:('version'in p?p.version:0),reason}));back();return;}else if(unlink){await api('/parents/'+id+'/children/'+unlink.linkId+'/unlink',parentPost({version:('version'in p?p.version:0),reason}));setUnlink(null);}else await api('/parents/'+id+'/cabinet',parentPost({version:('version'in p?p.version:0),blocked:action==='BLOCK',reason}));setAction(null);refresh();}catch(e){setError(errorText(e))}finally{setBusy(false)}}
 async function preference(key:keyof ParentRow['preferences']){if(!p||!('preferences'in p)||busy)return;setBusy(true);try{await api('/parents/'+id+'/preferences',parentPost({version:p.version,...p.preferences,[key]:!p.preferences[key]}));refresh();}catch(e){setError(errorText(e))}finally{setBusy(false)}}
 if(credentials&&meta.access.manage)return <ParentCredentials ids={[id]} back={()=>{setCredentials(false);refresh()}}/>;
 if(!p)return <div className={s.workspace}><button className={s.textButton} onClick={back}>‹ Ota-onalar</button>{error?<p role="alert" className={s.error}>{error}</p>:<p>Profil yuklanmoqda…</p>}</div>;
 const g=p as ParentRow,a=meta.access,displayName='name'in p?p.name:parentName(g);
 return <div className={s.workspace}><p className={s.breadcrumb}><button onClick={back}>O‘quvchilar › Ota-onalar</button> › {displayName}</p><header className={`${s.card} ${s.profileHeader}`}><div className={s.identity}><span className={s.avatar}>{displayName.split(' ').slice(0,2).map(n=>n[0]).join('')}</span><div><h1>{displayName}</h1><div className={s.identityBadges}><code>{g.guardianNo}</code>{a.manage&&<><span className={`${s.badge} ${g.active?s.green:s.gray}`}>{g.active?'Faol':'Faol emas'}</span><span className={`${s.badge} ${g.cabinet==='ACTIVE'?s.green:g.cabinet==='NEVER'?s.yellow:s.red}`}>Kabinet {parentCabinet[g.cabinet].toLocaleLowerCase('uz')}</span><span className={`${s.badge} ${s.blue}`}>{g.children.length} farzand</span></>}</div></div></div>{a.manage&&<div className={s.actions}><button className={s.secondary} onClick={()=>setEditing(true)}>Tahrirlash</button>{!technicalAdmin&&<><button className={s.secondary} onClick={()=>setMessage(true)}>Xabar yuborish</button><button className={s.danger} disabled={!g.active} title={!g.active?'Kabinet uchun faol farzand kerak':undefined} onClick={()=>{if(!g.hasCabinet){setCredentials(true);return;}setAction(g.cabinet==='BLOCKED'?'UNBLOCK':'BLOCK');setReason('')}}>{!g.hasCabinet?'Login-parol yaratish':g.cabinet==='BLOCKED'?'Blokdan chiqarish':'Kabinetni bloklash'}</button></>}</div>}</header>
 {error&&<p role="alert" className={s.error}>{error}</p>}{notice&&<p role="status" className={s.success}>{notice}</p>}
 <div className={s.profileGrid}>{a.manage&&<aside className={s.profileColumn}><section className={s.card}><div className={s.cardHeading}><h2>Aloqa</h2><button className={s.textButton} aria-label="Aloqani tahrirlash" onClick={()=>setEditing(true)}><Pencil size={16}/></button></div><dl className={s.facts}>{[['Telefon (asosiy)',displayPhone(g.phone)],['Qo‘shimcha telefon',displayPhone(g.secondaryPhone)],['Telegram',g.telegram],['Email',g.email],['Xabar tili',g.language==='UZ'?'O‘zbek':'Rus']].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value||'Mavjud emas'}</dd></div>)}</dl></section>
 <section className={s.card}><h2>Kabinet (tizimga kirish)</h2><dl className={s.facts}><div><dt>Login</dt><dd>{g.login||'Hali yaratilmagan'}</dd></div><div><dt>Oxirgi kirish</dt><dd>{g.lastLoginAt?auditDate(g.lastLoginAt):'Mavjud emas'}</dd></div><div><dt>Holati</dt><dd><span className={`${s.badge} ${g.cabinet==='ACTIVE'?s.green:g.cabinet==='NEVER'?s.yellow:s.red}`}>{parentCabinet[g.cabinet]}</span></dd></div></dl>{technicalAdmin?<Link href="/dashboard/users">Hisobni boshqarish</Link>:<><button className={`${s.secondary} ${s.fullWidth}`} onClick={()=>setCredentials(true)}>Login-parol kartasi / Parolni tiklash</button><small className={s.hint}>Login-parol kartasini yaratib, ota-onaga shaxsan bering. Birinchi kirishda ota-ona parolini o‘zgartiradi.</small></>}</section>
 {!technicalAdmin&&<><section className={s.card}><h2>Xabarnomalar (SMS / Telegram)</h2><div className={s.preferences}>{([['attendance','Davomat'],['grades','Baholar'],['payments','To‘lov va qarzdorlik'],['announcements','E’lonlar'],['marketing','Reklama va yangiliklar']] as const).map(([key,label])=><div key={key}><span>{label}</span><button className={s.toggle} role="switch" aria-label={label} aria-checked={g.preferences[key]} disabled={busy} onClick={()=>void preference(key)}><span/></button></div>)}</div><small className={s.hint}>Telegram manzili botga ulanishni anglatmaydi. Xabar yetkazilishi kanal sozlamalariga bog‘liq.</small></section>
 {!g.children.length&&!g.hasCabinet&&<button className={s.danger} onClick={()=>setAction('DELETE')}>Foydalanilmagan yozuvni o‘chirish</button>}</>}</aside>}
 <div className={s.profileColumn}>{a.manage&&<section className={s.card}><div className={s.cardHeading}><h2>Farzandlari</h2><button className={s.secondary} onClick={()=>setAttach(true)}>+ Farzand biriktirish</button></div><div className={s.tableScroll}><table className={`${s.table} ${s.childrenTable}`}><thead><tr><th>Kod</th><th>O‘quvchi</th><th>Sinf</th><th>Qarindoshlik</th>{!technicalAdmin&&<th>Shartnoma</th>}<th>Davomat</th><th>O‘rtacha</th><th/></tr></thead><tbody>{g.children.map(c=><tr key={c.id} className={!c.current?s.inactive:''}><td className={s.code}>{c.studentNo}</td><td><strong>{c.lastName} {c.firstName}</strong><div><span className={`${s.badge} ${c.status==='PROBATION'?s.yellow:c.current?s.green:s.gray}`}>{parentChildStatus(c)}</span></div></td><td>{c.class?.code??'—'}</td><td>{parentRelation[c.relationship]}</td>{!technicalAdmin&&<td>{c.contractOwner?<span className={`${s.badge} ${s.blue}`}>Egasi</span>:'—'}</td>}<td>{c.attendance===null?'—':c.attendance+'%'}</td><td><strong>{c.average===null?'—':String(c.average).replace('.',',')}</strong></td><td>{!technicalAdmin&&(c.linked??c.current)&&<button className={s.textButton} aria-label={parentName(c)+' bog‘lanishini tahrirlash'} onClick={()=>setLinkEdit(c)}><Pencil size={14}/></button>}{!technicalAdmin&&(c.linked??c.current)&&<button className={s.textButton} aria-label={parentName(c)+' bog‘lanishini uzish'} onClick={()=>{setUnlink(c);setReason('')}}><X size={14}/></button>}</td></tr>)}</tbody></table></div>{!g.children.length&&<p className={s.empty}>Farzand biriktirilmagan.</p>}<p className={s.hint}>“Shartnoma egasi” — to‘lov va qarzdorlik xabarlari yuboriladigan shaxs. Asosiy aloqa har bir farzand uchun alohida saqlanadi.</p><small className={s.hint}>Davomat va o‘rtacha mavjud jurnal yozuvlari asosida hisoblanadi; baho yo‘q bo‘lsa “—”.</small></section>}
 {a.finance&&p.finance&&<section className={s.card}><div className={s.cardHeading}><h2>Moliya xulosasi</h2><span className={`${s.badge} ${s.gray}`}>Faqat admin va buxgalter</span></div><div className={s.financeGrid}><article><span>Joriy qarz</span><strong className={Number(p.finance.debt)>0?s.due:s.paid}>{displayMoney(p.finance.debt)}</strong></article><article><span>Keyingi to‘lov</span><strong>{p.finance.nextPayment?p.finance.nextPayment.date.slice(8,10)+'.'+p.finance.nextPayment.date.slice(5,7):'Mavjud emas'}</strong>{p.finance.nextPayment&&<small>{displayMoney(p.finance.nextPayment.amount)}</small>}</article><article><span>Chegirma</span><strong>{p.finance.discounts.length?p.finance.discounts.map(d=>d.kind==='PERCENT'?Number(d.value)+'%':displayMoney(d.value)).join(', '):'Mavjud emas'}</strong><small>Amaldagi chegirmalar</small></article></div><Link className={s.textButton} href="/dashboard/finance/payments">To‘lovlar tarixi →</Link></section>}
 {a.manage&&<section className={s.card}><h2>Oxirgi faoliyat</h2><div className={s.activity}>{g.activity?.map(e=><div key={e.id}><time>{auditDate(e.createdAt)}</time><span>{e.action}{e.actorName!=='Tizim'?' · '+e.actorName:''}</span></div>)}</div>{!g.activity?.length&&<p className={s.hint}>Hozircha faoliyat yozuvi yo‘q.</p>}</section>}</div></div>
 {linkEdit&&<ParentLinkEditor parent={g} child={linkEdit} close={()=>setLinkEdit(null)} saved={()=>{setLinkEdit(null);refresh()}}/>}{editing&&<ParentForm meta={meta} technicalAdmin={technicalAdmin} row={g} close={()=>setEditing(false)} saved={()=>{setEditing(false);refresh()}}/>}{attach&&<ParentChildForm technicalAdmin={technicalAdmin} parent={g} close={()=>setAttach(false)} saved={()=>{setAttach(false);refresh()}}/>}{message&&<ParentMessageDialog ids={[id]} smsReady={meta.smsReady} close={()=>setMessage(false)} saved={()=>{setMessage(false);refresh();setNotice('Xabar tasdiqlandi.')}}/>}
 {(action||unlink)&&<Dialog title={unlink?'Farzand bog‘lanishini uzish':action==='DELETE'?'Ota-onani o‘chirish':action==='BLOCK'?'Kabinetni bloklash':'Kabinetni ochish'} className={s.dialog} onClose={()=>{if(!busy){setAction(null);setUnlink(null)}}}><form aria-busy={busy} onSubmit={e=>{e.preventDefault();void command()}}><p>{unlink?parentName(unlink)+' bilan amaldagi bog‘lanish yopiladi. Oldingi tarix saqlanadi.':action==='BLOCK'?'Ota-onaning barcha amaldagi sessiyalari va kirish kodlari bekor qilinadi.':action==='UNBLOCK'?'Kabinet uchun maktab tasdiqlagan farzand tekshiriladi. Parol kerak bo‘lsa, login-parol kartasi bo‘limida tiklang.':action==='DELETE'?'Faqat farzand va kabinet tarixisiz yozuv olib tashlanadi. Kodi qayta ishlatilmaydi.':'Yangi kirish kodi so‘raladi. Oldingi kodlar bekor qilinadi.'}</p>{<label className={s.formLabel}>Sabab<textarea required minLength={5} maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></label>}{error&&<p role="alert" className={s.error}>{error}</p>}<footer className={s.formFooter}><button type="button" className={s.secondary} disabled={busy} onClick={()=>{setAction(null);setUnlink(null)}}>Ortga</button><button className={action==='BLOCK'||action==='DELETE'||unlink?s.danger:s.primary} disabled={busy}>Tasdiqlash</button></footer></form></Dialog>}
 </div>;
}
