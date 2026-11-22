"use client";
import {EmployeeModuleLinks} from "./employee-module-links";
import { useState } from "react";
import Link from "next/link";
import { ArrowDownToLine, Plus, ShieldAlert } from "lucide-react";
import {
  Row,
  SecuritySection,
  sectionNames,
  post,
  errorText,
  when,
} from "@/lib/security-studio";
import {
  useSecurity,
  Empty,
  LoadError,
  ReasonDialog,
  Panel,
  Table,
} from "./security-ui";
import { SecurityUsers, InviteDialog } from "./security-users";
import { SecurityStaff } from "./security-staff";
import { SecurityRights } from "./security-rights";
import { SecuritySessions, EmergencyDialog } from "./security-sessions";
import { SecurityAudit, SecurityExportDialog } from "./security-audit";
import { SecurityImport } from "./security-import";
import s from "./security.module.css";
const subtitles = {
  users: "Tizimga kira oladigan hamma hisob · xodim, ota-ona, o‘quvchi",
  staff: "Kadrlar yozuvi bilan kirish hisobini bog‘lash va hisob hayot sikli",
  rights:
    "Kim nimani ko‘ra va qila olishini boshqarish. Standart holat: hech narsaga ruxsat yo‘q",
  sessions:
    "Hozir kim va qayerdan ishlayapti, shubhali faollik va kirish siyosati",
  audit:
    "Muhim amallarning o‘zgarmas tarixi: nima bo‘ldi, kim qildi, qachon va qayerdan",
};
export function SecurityStudio({ section }: { section: SecuritySection }) {
  const [revision, setRevision] = useState(0),
    [dialog, setDialog] = useState(""),
    [notice, setNotice] = useState(""),
    load = useSecurity<Row>("/access", revision),
    access = load.data?.access,
    policy = load.data?.policy;
  function changed() {
    setRevision((v) => v + 1);
    setNotice("Amal saqlandi. Zarur tasdiq va tarix serverda qayd etildi.");
  }
  const allowed =
    access &&
    (access.manage ||
      (["rights", "sessions"].includes(section) && access.deputy) ||
      (section === "audit" && access.auditRead));
  return (
    <div className={s.root}>
      <header className={s.heading}>
        <div>
          <span className={s.crumb}>
            Xavfsizlik va Huquqlar › {sectionNames[section]}
          </span>
          <h1>{sectionNames[section]}</h1>
          <p>{subtitles[section]}</p>
        </div>
        <div className={s.actions}>
          {["users", "audit"].includes(section) && access?.director && (
            <button onClick={() => setDialog("export")}>
              <ArrowDownToLine size={13} />
              {section === "audit"
                ? "Jurnal eksporti (tasdiq bilan)"
                : "Eksport"}
            </button>
          )}
          {section === "sessions" && access?.director && (
            <>
              <button onClick={() => setDialog("revoke-all")}>
                Hammasini tugatish
              </button>
              <button
                className={s.danger}
                onClick={() => setDialog("emergency")}
              >
                <ShieldAlert size={14} /> Xavfsizlik rejimi
              </button>
            </>
          )}
          {section === "staff" && access?.manage && (
            <button onClick={() => setDialog("import")}>↥ Excel import</button>
          )}
          {["users", "staff"].includes(section) && access?.manage && (
            <button className={s.primary} onClick={() => setDialog("invite")}>
              <Plus size={14} /> Hisob yaratish
            </button>
          )}
          {section === "rights" && access?.director && (
            <button className={s.primary} onClick={() => setDialog("role")}>
              <Plus size={14} /> Rol yaratish
            </button>
          )}
        </div>
      </header>
      {policy?.emergency && (
        <p className={s.error} role="status">
          🚨 Xavfsizlik rejimi yoqilgan. Moliya va eksport yopiq.{" "}
          {access?.director && (
            <button onClick={() => setDialog("emergency")}>Boshqarish</button>
          )}
        </p>
      )}
      {notice && (
        <p className={s.note} role="status">
          {notice}
        </p>
      )}
      {load.error ? (
        <LoadError error={load.error} reload={load.reload} />
      ) : !load.data ? (
        <Empty>Vakolatlar tekshirilmoqda…</Empty>
      ) : !allowed ? (
        <>
          <p className={s.error}>Bu sahifa uchun ruxsat yo‘q.</p>
          <Link href="/dashboard/activity">Mening faoliyatim</Link>
        </>
      ) : section === "users" ? (
        <SecurityUsers
          revision={revision}
          onChanged={changed}
          onCreate={() => setDialog("invite")}
        />
      ) : section === "staff" ? (
        <SecurityStaff revision={revision} onChanged={changed} />
      ) : section === "rights" ? (
        <SecurityRights
          revision={revision}
          onChanged={changed}
          actorId={load.data.userId}
          create={dialog === "role"}
          onCreated={() => setDialog("")}
        />
      ) : section === "sessions" ? (
        <SecuritySessions
          revision={revision}
          onChanged={changed}
          director={access.director}
        />
      ) : (
        <SecurityAudit revision={revision} />
      )}
      {dialog === "invite" && (
        <InviteDialog onClose={() => setDialog("")} onChanged={changed} />
      )}
      {dialog === "export" && (
        <SecurityExportDialog
          section={section === "audit" ? "audit" : "users"}
          onClose={() => setDialog("")}
        />
      )}
      {dialog === "emergency" && (
        <EmergencyDialog onClose={() => setDialog("")} onChanged={changed} />
      )}
      {dialog === "revoke-all" && (
        <ReasonDialog
          title="Barcha boshqa sessiyalarni tugatish"
          description="O‘zingizning joriy sessiyangiz saqlanadi."
          danger
          onClose={() => setDialog("")}
          onSave={async (reason) => {
            await post("/sessions/revoke-all", { reason });
            changed();
            setDialog("");
          }}
        />
      )}
      {dialog === "import" && (
        <SecurityImport onClose={() => setDialog("")} onChanged={changed} />
      )}
    </div>
  );
}
export function SecurityWorkspace({
  section,
  name,
}: {
  section: SecuritySection;
  name: string;
}) {
  const load = useSecurity<Row>("/access"),
    a = load.data?.access;
  return (
    <div className="journal-personal community-personal">
      <header className="topbar">
        <strong>MaktabCRM · Himoyalangan kabinet</strong>
        <span>{name}</span>
      </header>
      <main>
        <nav
          className="community-workspace-nav"
          aria-label="Xavfsizlik sahifalari"
        >
          {a?.manage && (
            <>
              <Link href="/dashboard/users">Foydalanuvchilar</Link>
              <Link href="/dashboard/users/staff">Xodimlar · Hisoblar</Link>
            </>
          )}
          {(a?.manage || a?.deputy) && (
            <>
              <Link href="/dashboard/users/permissions">Huquqlar</Link>
              <Link href="/dashboard/users/sessions">Sessiyalar</Link>
            </>
          )}
          {(a?.manage || a?.auditor) && (
            <Link href="/dashboard/audit">Jurnal</Link>
          )}
          {a?.deputy && <Link href="/dashboard/parents">Ota-onalar</Link>}
          <Link href="/dashboard/activity">Mening faoliyatim</Link>
        <EmployeeModuleLinks exclude={["accounts","audit"]}/></nav>
        <SecurityStudio section={section} />
      </main>
    </div>
  );
}
export function OwnSecurityActivity() {
  const [page, setPage] = useState(1),
    load = useSecurity("/activity?page=" + page);
  return (
    <main className={`journal-personal ${s.root}`}>
      <div className={s.panel}>
        <h1>Mening faoliyatim</h1>
        <p className={s.muted}>
          Faqat o‘zingizga tegishli amallar. Ko‘rishning o‘zi ham qayd etiladi.
        </p>
        {load.error ? (
          <LoadError error={load.error} reload={load.reload} />
        ) : !load.data ? (
          <Empty>Tarix yuklanmoqda…</Empty>
        ) : (
          <>
            <Table
              items={load.data.items}
              columns={[
                { title: "Vaqt", render: (r) => when(r.createdAt) },
                { title: "Amal", render: (r) => r.action },
                { title: "Obyekt", render: (r) => r.entityId },
              ]}
            />
            <footer className={s.pager}>
              <button
                disabled={page === 1}
                onClick={() => setPage((v) => v - 1)}
              >
                Oldingi
              </button>
              <button
                disabled={!load.data.hasNext}
                onClick={() => setPage((v) => v + 1)}
              >
                Keyingi
              </button>
            </footer>
          </>
        )}
      </div>
    </main>
  );
}
