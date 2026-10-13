import {
  Body,
  CallHandler,
  Controller,
  ExecutionContext,
  Get,
  HttpException,
  Injectable,
  NestInterceptor,
  NotFoundException,
  OnModuleDestroy,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Response } from "express";
import { defer, finalize, switchMap } from "rxjs";
import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { Prisma } from "@prisma/client";
import { Database } from "./database";
import { AcademicService } from "./academic";
import { ScheduleService } from "./schedule";
import { AuthRequest, Director } from "./security";
import { ImportUploadSlots } from "./import-upload";
import { config } from "./config";
import { canonical, digest } from "./crypto";
import { dateOnly, nextDate, schoolToday } from "./student-rules";
import { LessonBody } from "./schedule-dto";
import { ScheduleError, scheduleDbError } from "./schedule-rules";
import {
  parseInWorker,
  SCHEDULE_TEMPLATE_VERSION,
  templateParts,
  XLSX_LIMIT,
  zipParts,
} from "./teacher-xlsx";
import { XLSX_MIME } from "./xlsx-workbook";
import {
  ImportCellChoice,
  ImportReviewBody,
  ScheduleImportConfirm,
  ScheduleImportScope,
  ScheduleImportLookup,
} from "./schedule-import-dto";
const messages = {
  IMPORT_TYPE:
    "Faqat .xlsx formatidagi, 5 MiBdan kichik Excel faylini yuklang.",
  IMPORT_STRUCTURE:
    "Excel tuzilishi mos emas. Yangi namuna oling; formula, makros, tashqi havola va yashirin kataklar qabul qilinmaydi.",
  EXPORT_EMPTY:
    "Tanlangan boshlanish sanasida bu sinfning jadvali yo‘q. Jadval amal qilgan sanani tanlang.",
  EXPORT_AMBIGUOUS:
    "Bir katakda turli fanlar bor. Fan nomlaridan iborat Excel buni bitta katakda ifodalay olmaydi; tegishli guruh jadvalini qo‘lda tayyorlang.",
  IMPORT_EMPTY:
    "Malumotlar varag‘idagi kamida bitta katakka fan nomini yozing.",
  IMPORT_INVALID:
    "Barcha xatolarni tuzating, guruh va xonalarni tanlab qayta tekshiring.",
  IMPORT_CHANGED:
    "Jadval yoki biriktiruvlar o‘zgargan. Oldindan ko‘rishni qayta tekshiring.",
  IMPORT_EXPIRED: "Oldindan ko‘rish muddati tugagan. Faylni qayta yuklang.",
} as const;
export class ScheduleImportError extends HttpException {
  constructor(
    readonly code: keyof typeof messages,
    status = 400,
  ) {
    super({ code, message: messages[code] }, status);
  }
}
type Tx = Prisma.TransactionClient;
type Cell = {
  key: string;
  row: number;
  weekday: number;
  ordinal: number;
  subjectName: string;
};
type Option = {
  key: string;
  label: string;
  teacher: string;
  mode: string;
  schemeId?: string;
};
type Issue = { cell: string; row: number; column: string; message: string };
type Item = {
  cell: string;
  sourceKey: string;
  subjectName: string;
  teacher: string;
  group: string | null;
  roomId: string;
  room: string;
  weekday: number;
  ordinal: number;
  startMinute: number;
  endMinute: number;
  startDate: string;
  endDate: string;
  unchanged: boolean;
};
type Snapshot = {
  scope: ScheduleImportScope;
  cells: Cell[];
  choices: ImportCellChoice[];
  checkedHash: string;
  version: string;
  sourceHash: string;
  result: Report;
};
type Report = {
  cells: (Cell & { options: Option[]; selected: string[] })[];
  items: Item[];
  issues: Issue[];
  rooms: { id: string; code: string; name: string }[];
  count: number;
  unchanged: number;
  weekDays: number;
};
const stamp = (d: Date) => d.toISOString().slice(0, 10);
const normalized = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/[‘’ʻʼ`]/g, "'")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("uz");
const key = Buffer.from(
  hkdfSync(
    "sha256",
    config.encryptionKey,
    Buffer.alloc(0),
    "maktabcrm:schedule-import:v1",
    32,
  ),
);
function seal(id: string, s: Snapshot) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(id));
  const bytes = Buffer.concat([c.update(JSON.stringify(s), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), bytes]).toString("base64");
}
function open(id: string, text: string): Snapshot {
  const b = Buffer.from(text, "base64"),
    c = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
  c.setAAD(Buffer.from(id));
  c.setAuthTag(b.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([c.update(b.subarray(28)), c.final()]).toString("utf8"),
  );
}
const reportSelect = {
  id: true,
  termId: true,
  classId: true,
  status: true,
  total: true,
  errors: true,
  accepted: true,
  unchanged: true,
  expiresAt: true,
} as const;
@Injectable()
export class ScheduleImportService implements OnModuleDestroy {
  private readonly timer: NodeJS.Timeout;
  constructor(
    private readonly db: Database,
    private readonly academic: AcademicService,
    private readonly schedule: ScheduleService,
    private readonly slots: ImportUploadSlots,
  ) {
    this.timer = setInterval(
      () =>
        void this.db.scheduleImport
          .deleteMany({ where: { expiresAt: { lte: new Date() } } })
          .catch(() => {}),
      60000,
    );
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  reserve(r: AuthRequest) {
    return this.slots.reserve(r, "schedule");
  }
  release(r: AuthRequest) {
    this.slots.release(r);
  }
  async context(tx: Tx, r: AuthRequest, scope: ScheduleImportScope) {
    const sid = r.actor.schoolId,
      term = await this.schedule.term(tx, sid, scope.termId),
      year = await this.academic.year(tx, sid, term.academicYearId);
    this.academic.editable(year.status);
    const start = dateOnly(scope.startDate),
      end = nextDate(dateOnly(scope.endDate));
    if (scope.startDate < schoolToday() || !(start < end))
      throw new ScheduleError("SCHEDULE_HISTORY", 400);
    await this.schedule.checkTerm(tx, sid, term.id, year.id, {
      startDate: start,
      endDate: end,
    });
    const cls = await tx.schoolClass.findFirst({
      where: {
        id: scope.classId,
        schoolId: sid,
        academicYearId: year.id,
        active: true,
      },
      select: {
        id: true,
        code: true,
        shift: true,
        mainRoomId: true,
        version: true,
      },
    });
    if (!cls) throw new NotFoundException();
    if (
      scope.roomId &&
      !(await tx.room.count({
        where: { id: scope.roomId, schoolId: sid, active: true },
      }))
    )
      throw new NotFoundException();
    const profiles = (
      await this.schedule.list(
        r,
        { academicYearId: year.id, shift: cls.shift },
        tx,
      )
    ).items.filter(
      (p) => p.allClasses || p.classes.some((c) => c.classId === cls.id),
    );
    const cuts = [
      ...new Set([
        start.getTime(),
        end.getTime(),
        ...profiles.flatMap((p) => [
          p.startDate.getTime(),
          p.endDate.getTime(),
        ]),
      ]),
    ]
      .filter((n) => n >= start.getTime() && n <= end.getTime())
      .sort((a, b) => a - b);
    const pieces = cuts.slice(0, -1).map((at, i) => ({
      start: new Date(at),
      end: new Date(cuts[i + 1]),
      profile:
        profiles.find(
          (p) =>
            !p.allClasses &&
            p.startDate.getTime() <= at &&
            p.endDate.getTime() > at,
        ) ||
        profiles.find(
          (p) =>
            p.allClasses &&
            p.startDate.getTime() <= at &&
            p.endDate.getTime() > at,
        ),
    }));
    if (pieces.some((p) => !p.profile))
      throw new ScheduleError("SCHEDULE_PROFILE", 400);
    return {
      sid,
      term,
      year,
      cls,
      profiles,
      pieces,
      weekDays: Math.max(...pieces.map((p) => p.profile!.weekDays)),
      maxOrdinal: Math.max(
        ...pieces.flatMap((p) => p.profile!.slots.map((s) => s.ordinal)),
      ),
    };
  }
  async template(r: AuthRequest, scope: ScheduleImportScope) {
    return this.academic.write(r, async (tx) => {
      const c = await this.context(tx, r, scope);
      return zipParts(
        templateParts(
          Array.from({ length: c.maxOrdinal }, (_, i) => [
            String(i + 1),
            ...Array(c.weekDays).fill(""),
          ]),
          c.weekDays === 6 ? "schedule6" : "schedule5",
        ),
      );
    });
  }
  async export(r: AuthRequest, scope: ScheduleImportScope) {
    return this.academic.write(r, async (tx) => {
      const c = await this.context(tx, r, scope),
        at = dateOnly(scope.startDate),
        profile = c.pieces[0].profile!;
      const rules = await tx.scheduleLesson.findMany({
        where: {
          schoolId: c.sid,
          termId: c.term.id,
          startDate: { lte: at },
          endDate: { gt: at },
          OR: [
            { plan: { classId: c.cls.id } },
            {
              group: {
                scheme: {
                  plans: {
                    some: {
                      classId: c.cls.id,
                      startDate: { lte: at },
                      endDate: { gt: at },
                    },
                  },
                },
              },
            },
          ],
        },
        select: {
          id: true,
          slot: {
            select: { weekday: true, startMinute: true, endMinute: true },
          },
          plan: { select: { subject: { select: { name: true } } } },
          group: {
            select: {
              scheme: { select: { subject: { select: { name: true } } } },
            },
          },
        },
        take: 5001,
        orderBy: { id: "asc" },
      });
      if (!rules.length) throw new ScheduleImportError("EXPORT_EMPTY");
      if (rules.length > 5000) throw new ScheduleError("SCHEDULE_LIMIT");
      const rows = Array.from({ length: c.maxOrdinal }, (_, i) => [
        String(i + 1),
        ...Array(c.weekDays).fill(""),
      ]);
      for (const rule of rules) {
        const slot = profile.slots.find(
          (x) =>
            x.weekday === rule.slot.weekday &&
            x.startMinute === rule.slot.startMinute &&
            x.endMinute === rule.slot.endMinute,
        );
        if (!slot) throw new ScheduleError("SCHEDULE_PROFILE");
        const name = rule.plan?.subject.name || rule.group!.scheme.subject.name;
        const old = rows[slot.ordinal - 1][slot.weekday];
        if (old && normalized(old) !== normalized(name))
          throw new ScheduleImportError("EXPORT_AMBIGUOUS", 409);
        rows[slot.ordinal - 1][slot.weekday] = name;
      }
      const bytes = await zipParts(
        templateParts(rows, c.weekDays === 6 ? "schedule6" : "schedule5"),
      );
      await this.schedule.record(tx, r, "SCHEDULE_EXPORT_PREPARED", c.term.id, {
        classId: c.cls.id,
        termId: c.term.id,
        sourceDate: scope.startDate,
        lessons: rules.length,
        format: "XLSX",
      });
      return bytes;
    });
  }
  async checked(
    tx: Tx,
    r: AuthRequest,
    scope: ScheduleImportScope,
    cells: Cell[],
    choices: ImportCellChoice[],
  ) {
    const c = await this.context(tx, r, scope),
      issues: Issue[] = [],
      items: Item[] = [],
      data: Prisma.ScheduleLessonCreateManyInput[] = [],
      out: Report["cells"] = [],
      dataCells = new Map<string, string>(),
      seriesBySource = new Map<string, string>(),
      sourceCache = new Map<string, string>();
    const add = (cell: Cell, message: string) => {
      if (issues.length < 1000)
        issues.push({
          cell: cell.key,
          row: cell.row,
          column:
            [
              "",
              "Dushanba",
              "Seshanba",
              "Chorshanba",
              "Payshanba",
              "Juma",
              "Shanba",
            ][cell.weekday] || "Dars",
          message,
        });
    };
    if (
      new Set(choices.map((x) => x.cell)).size !== choices.length ||
      choices.some((x) => !cells.some((y) => y.key === x.cell))
    )
      throw new ScheduleImportError("IMPORT_INVALID");
    const rooms = await tx.room.findMany({
      where: { schoolId: c.sid, active: true },
      select: { id: true, code: true, name: true },
      orderBy: { code: "asc" },
      take: 1001,
    });
    if (rooms.length > 1000) throw new ScheduleError("SCHEDULE_LIMIT");
    const existing = await tx.scheduleLesson.findMany({
      where: { schoolId: c.sid, endDate: { gt: dateOnly(schoolToday()) } },
      select: {
        id: true,
        version: true,
        termId: true,
        planId: true,
        groupId: true,
        teacherId: true,
        roomId: true,
        startDate: true,
        endDate: true,
        slot: { select: { weekday: true, startMinute: true, endMinute: true } },
      },
      orderBy: { id: "asc" },
      take: 5001,
    });
    if (existing.length > 5000) throw new ScheduleError("SCHEDULE_LIMIT");
    const available: Awaited<ReturnType<ScheduleService["choices"]>>[] = [];
    for (const piece of c.pieces) {
      available.push(
        await this.schedule.choices(
          r,
          {
            termId: c.term.id,
            scheduleId: piece.profile!.id,
            startDate: stamp(piece.start),
            endDate: stamp(new Date(piece.end.getTime() - 86400000)),
          },
          tx,
        ),
      );
    }
    for (const cell of cells) {
      if (
        !Number.isInteger(cell.ordinal) ||
        cell.ordinal < 1 ||
        cell.ordinal > 30 ||
        cell.subjectName.length > 100
      ) {
        add(cell, "Dars raqami 1–30 orasida, fan nomi 100 belgigacha bo‘lsin.");
        out.push({ ...cell, options: [], selected: [] });
        continue;
      }
      const perPiece = c.pieces.map((piece, i) => {
        const at = piece.start,
          until = piece.end;
        const ps = available[i].plans.filter(
          (p) =>
            p.classId === c.cls.id &&
            normalized(p.subject.name) === normalized(cell.subjectName),
        );
        const gs = available[i].groups.filter(
          (g) =>
            g.teachers.length === 1 &&
            normalized(g.scheme.subject.name) ===
              normalized(cell.subjectName) &&
            g.scheme.plans.some(
              (p) =>
                p.schoolClass.id === c.cls.id &&
                p.startDate <= at &&
                p.endDate >= until,
            ),
        );
        return {
          piece,
          ps,
          gs,
          options: [
            ...ps.map((p) => ({
              key: "P:" + p.id,
              label: p.subject.name,
              teacher: [
                p.teacher!.lastName,
                p.teacher!.firstName,
                p.teacher!.middleName,
              ]
                .join(" ")
                .trim(),
              mode: "WHOLE_CLASS",
            })),
            ...gs.map((g) => ({
              key: "G:" + g.id,
              label: g.name,
              teacher: [
                g.teachers[0].teacher.lastName,
                g.teachers[0].teacher.firstName,
                g.teachers[0].teacher.middleName,
              ]
                .join(" ")
                .trim(),
              mode: g.scheme.mode,
              schemeId: g.schemeId,
            })),
          ] as Option[],
        };
      });
      const options = [
        ...new Map(
          perPiece.flatMap((p) => p.options).map((o) => [o.key, o]),
        ).values(),
      ];
      if (options.length > 100) throw new ScheduleError("SCHEDULE_LIMIT");
      const explicit = choices.find((x) => x.cell === cell.key);
      let selected = explicit?.sources;
      if (!selected) {
        const candidate = perPiece[0]?.options || [];
        if (candidate.length === 1 && candidate[0].mode === "WHOLE_CLASS")
          selected = [candidate[0].key];
        else if (
          candidate.length &&
          candidate.every(
            (o) => o.schemeId && o.schemeId === candidate[0].schemeId,
          )
        ) {
          const all = await tx.teachingGroup.findMany({
            where: {
              schoolId: c.sid,
              schemeId: candidate[0].schemeId,
              active: true,
              deletedAt: null,
              startDate: { lt: c.pieces[0].end },
              endDate: { gt: c.pieces[0].start },
            },
            select: { id: true },
            take: 1001,
          });
          if (all.length > 1000) throw new ScheduleError("SCHEDULE_LIMIT");
          if (all.length === candidate.length)
            selected = candidate.map((o) => o.key);
        }
      }
      selected = selected || [];
      out.push({ ...cell, options, selected });
      if (!selected.length) {
        add(
          cell,
          options.length
            ? "Mos fan rejasi yoki guruhni tanlang. Biriktiruv butun davrga mos bo‘lsin."
            : "Fan nomini va shu sinfning fan rejasi/o‘qituvchi biriktiruvini tekshiring.",
        );
        continue;
      }
      if (
        new Set(selected).size !== selected.length ||
        selected.some((k) => !options.some((o) => o.key === k)) ||
        explicit?.rooms.some((x) => !selected!.includes(x.sourceKey)) ||
        new Set(explicit?.rooms.map((x) => x.sourceKey)).size !==
          (explicit?.rooms.length || 0)
      )
        throw new ScheduleImportError("IMPORT_INVALID");
      for (const { piece, options: partOptions } of perPiece) {
        const weekday = piece.start.getUTCDay() || 7;
        if (
          piece.start.getTime() +
            ((cell.weekday - weekday + 7) % 7) * 86400000 >=
          piece.end.getTime()
        )
          continue;
        const slot = piece.profile!.slots.find(
          (s) => s.weekday === cell.weekday && s.ordinal === cell.ordinal,
        );
        if (!slot) {
          add(cell, "Bu kun yoki dars raqami sinfning vaqt tartibida yo‘q.");
          continue;
        }
        for (const sourceKey of selected) {
          const option = partOptions.find((o) => o.key === sourceKey);
          if (!option) {
            add(
              cell,
              "Tanlangan biriktiruv butun davrga mos emas. Import davrini aniqlashtiring.",
            );
            continue;
          }
          const roomId =
            explicit?.rooms.find((x) => x.sourceKey === sourceKey)?.roomId ||
            scope.roomId ||
            (option.mode === "WHOLE_CLASS" ? c.cls.mainRoomId : null);
          const room = rooms.find((x) => x.id === roomId);
          if (!room) {
            add(
              cell,
              "Dars uchun xona tanlang. Parallel guruhlarga alohida xonalar kerak.",
            );
            continue;
          }
          const body: LessonBody = {
            termId: c.term.id,
            slotId: slot.id,
            ...(sourceKey.startsWith("P:")
              ? { planId: sourceKey.slice(2) }
              : { groupId: sourceKey.slice(2) }),
            roomId: room.id,
            startDate: stamp(piece.start),
            endDate: stamp(new Date(piece.end.getTime() - 86400000)),
          };
          const dates = { startDate: piece.start, endDate: piece.end };
          let teacherId: string;
          try {
            // Identity/source checks depend on profile, source, room and dates.
            // Each candidate weekday has already been checked above; actual
            // slot times and conflicts are still validated by the DB below.
            const sourceCacheKey = [
              piece.profile!.id,
              sourceKey,
              room.id,
              body.startDate,
              body.endDate,
            ].join(":");
            teacherId =
              sourceCache.get(sourceCacheKey) ||
              (await this.schedule.source(tx, c.sid, body, dates));
            sourceCache.set(sourceCacheKey, teacherId);
          } catch (e) {
            if (e instanceof ScheduleError) {
              add(
                cell,
                String((e.getResponse() as { message: string }).message),
              );
              continue;
            }
            if (e instanceof NotFoundException) {
              add(cell, "Biriktiruv yoki xona topilmadi. Qayta tekshiring.");
              continue;
            }
            throw e;
          }
          const unchanged = existing.some(
            (x) =>
              x.termId === c.term.id &&
              x.planId === (body.planId || null) &&
              x.groupId === (body.groupId || null) &&
              x.teacherId === teacherId &&
              x.roomId === room.id &&
              x.startDate.getTime() === piece.start.getTime() &&
              x.endDate.getTime() === piece.end.getTime() &&
              x.slot.weekday === cell.weekday &&
              x.slot.startMinute === slot.startMinute &&
              x.slot.endMinute === slot.endMinute,
          );
          items.push({
            cell: cell.key,
            sourceKey,
            subjectName: cell.subjectName,
            teacher: option.teacher,
            group: option.mode === "WHOLE_CLASS" ? null : option.label,
            roomId: room.id,
            room: room.code,
            weekday: cell.weekday,
            ordinal: cell.ordinal,
            startMinute: slot.startMinute,
            endMinute: slot.endMinute,
            startDate: body.startDate,
            endDate: body.endDate,
            unchanged,
          });
          if (!unchanged) {
            const id = randomUUID(),
              seriesKey = cell.key + ":" + sourceKey,
              series = seriesBySource.get(seriesKey) || id;
            seriesBySource.set(seriesKey, series);
            dataCells.set(id, cell.key);
            data.push({
              id,
              seriesId: series,
              schoolId: c.sid,
              termId: c.term.id,
              slotId: slot.id,
              planId: body.planId || null,
              groupId: body.groupId || null,
              roomId: room.id,
              teacherId,
              ...dates,
            });
          }
          if (items.length > 5000 || existing.length + data.length > 5000)
            throw new ScheduleError("SCHEDULE_LIMIT");
        }
      }
    }
    // Execute actual DB guards in a savepoint, including conflicts between file
    // cells. Nothing from this dry run survives, even when a later cell fails.
    await tx.$executeRawUnsafe("SAVEPOINT schedule_import_preview");
    try {
      try {
        // A valid matrix uses one statement, preserving every DB guard.
        if (data.length) await tx.scheduleLesson.createMany({ data });
      } catch (error) {
        await tx.$executeRawUnsafe(
          "ROLLBACK TO SAVEPOINT schedule_import_preview",
        );
        if (!scheduleDbError(error)) throw error;
        // Retry only a rejected batch to locate the affected Excel cells.
        for (const cell of cells) {
          const rows = data.filter(
            (x) => dataCells.get(String(x.id)) === cell.key,
          );
          if (!rows.length) continue;
          await tx.$executeRawUnsafe("SAVEPOINT schedule_import_cell");
          try {
            await tx.scheduleLesson.createMany({ data: rows });
            await tx.$executeRawUnsafe(
              "RELEASE SAVEPOINT schedule_import_cell",
            );
          } catch (e) {
            await tx.$executeRawUnsafe(
              "ROLLBACK TO SAVEPOINT schedule_import_cell",
            );
            await tx.$executeRawUnsafe(
              "RELEASE SAVEPOINT schedule_import_cell",
            );
            const safe = scheduleDbError(e);
            if (!safe) throw e;
            add(cell, (safe.getResponse() as { message: string }).message);
          }
        }
      }
    } finally {
      await tx.$executeRawUnsafe(
        "ROLLBACK TO SAVEPOINT schedule_import_preview",
      );
      await tx.$executeRawUnsafe("RELEASE SAVEPOINT schedule_import_preview");
    }
    const result: Report = {
      cells: out,
      items,
      issues,
      rooms,
      count: data.length,
      unchanged: items.filter((i) => i.unchanged).length,
      weekDays: c.weekDays,
    };
    return {
      result,
      data,
      checkedHash: digest(
        canonical(
          JSON.parse(
            JSON.stringify({
              scope,
              term: c.term,
              year: c.year,
              cls: c.cls,
              profiles: c.profiles,
              result,
              existing,
            }),
          ),
        ),
      ),
    };
  }
  async upload(
    r: AuthRequest,
    file: { originalname: string; size: number; buffer: Buffer } | undefined,
    scope: ScheduleImportScope,
  ) {
    if (
      !file?.buffer ||
      !/^[^\x00-\x1f/\\]{1,190}\.xlsx$/i.test(file.originalname) ||
      file.size > XLSX_LIMIT ||
      file.buffer.length !== file.size
    )
      throw new ScheduleImportError("IMPORT_TYPE");
    const c = await this.context(this.db, r, scope);
    let raw: string[][];
    try {
      raw = await parseInWorker(
        file.buffer,
        c.weekDays === 6 ? "schedule6" : "schedule5",
      );
    } catch {
      throw new ScheduleImportError("IMPORT_STRUCTURE");
    }
    if (raw.length > 30) throw new ScheduleImportError("IMPORT_STRUCTURE");
    const cells: Cell[] = [];
    const ordinals = new Set<number>();
    raw.forEach((values, i) => {
      if (!values.some((v) => v.trim())) return;
      const ordinal = Number(values[0]);
      if (
        !/^\d{1,2}$/.test(values[0]) ||
        ordinal < 1 ||
        ordinal > 30 ||
        ordinals.has(ordinal)
      )
        throw new ScheduleImportError("IMPORT_STRUCTURE");
      ordinals.add(ordinal);
      values.slice(1).forEach((name, d) => {
        if (name.trim())
          cells.push({
            key: i + 2 + ":" + (d + 1),
            row: i + 2,
            ordinal,
            weekday: d + 1,
            subjectName: name.normalize("NFC").trim(),
          });
      });
    });
    if (!cells.length) throw new ScheduleImportError("IMPORT_EMPTY");
    const id = randomUUID(),
      sourceHash = digest(file.buffer.toString("base64"));
    return this.academic.write(r, async (tx) => {
      const checked = await this.checked(tx, r, scope, cells, []),
        status = checked.result.issues.length ? "INVALID" : "READY";
      await tx.scheduleImport.create({
        data: {
          id,
          schoolId: r.actor.schoolId,
          actorId: r.actor.id,
          sessionId: r.sessionId,
          termId: scope.termId,
          classId: scope.classId,
          status,
          sourceHash,
          templateVersion: SCHEDULE_TEMPLATE_VERSION,
          total: cells.length,
          errors: checked.result.issues.length,
          expiresAt: new Date(Date.now() + 1800000),
          encryptedPreview: seal(id, {
            scope,
            cells,
            choices: [],
            checkedHash: checked.checkedHash,
            version: SCHEDULE_TEMPLATE_VERSION,
            sourceHash,
            result: checked.result,
          }),
        },
      });
      await this.schedule.record(tx, r, "SCHEDULE_IMPORT_CHECKED", id, {
        termId: scope.termId,
        classId: scope.classId,
        status,
        total: cells.length,
        errors: checked.result.issues.length,
      });
      return this.preview(r, id, tx);
    });
  }
  async current(r: AuthRequest, q: ScheduleImportLookup) {
    const job = await this.db.scheduleImport.findFirst({
      where: {
        schoolId: r.actor.schoolId,
        actorId: r.actor.id,
        sessionId: r.sessionId,
        termId: q.termId,
        classId: q.classId,
        expiresAt: { gt: new Date() },
        status: { not: "CANCELLED" },
      },
      select: { id: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    return { job: job ? await this.preview(r, job.id) : null };
  }
  async owned(tx: Tx, r: AuthRequest, id: string) {
    const job = await tx.scheduleImport.findFirst({
      where: {
        id,
        schoolId: r.actor.schoolId,
        actorId: r.actor.id,
        sessionId: r.sessionId,
      },
    });
    if (!job) throw new NotFoundException();
    if (job.expiresAt <= new Date())
      throw new ScheduleImportError("IMPORT_EXPIRED", 410);
    return job;
  }
  async preview(r: AuthRequest, id: string, tx: Tx = this.db) {
    const job = await this.owned(tx, r, id),
      summary = Object.fromEntries(
        Object.keys(reportSelect).map((k) => [k, job[k as keyof typeof job]]),
      );
    if (!job.encryptedPreview) return { ...summary };
    const s = open(id, job.encryptedPreview);
    if (
      s.version !== SCHEDULE_TEMPLATE_VERSION ||
      s.sourceHash !== job.sourceHash
    )
      throw new ScheduleImportError("IMPORT_CHANGED", 409);
    return { ...summary, ...s.result, scope: s.scope };
  }
  async review(r: AuthRequest, id: string, b: ImportReviewBody) {
    return this.academic.write(r, async (tx) => {
      const job = await this.owned(tx, r, id);
      if (!["READY", "INVALID"].includes(job.status) || !job.encryptedPreview)
        throw new ScheduleImportError("IMPORT_INVALID", 409);
      const s = open(id, job.encryptedPreview);
      if (
        s.version !== SCHEDULE_TEMPLATE_VERSION ||
        s.sourceHash !== job.sourceHash
      )
        throw new ScheduleImportError("IMPORT_CHANGED", 409);
      const checked = await this.checked(tx, r, s.scope, s.cells, b.choices),
        status = checked.result.issues.length ? "INVALID" : "READY";
      await tx.scheduleImport.update({
        where: { id },
        data: {
          status,
          errors: checked.result.issues.length,
          encryptedPreview: seal(id, {
            ...s,
            choices: b.choices,
            checkedHash: checked.checkedHash,
            result: checked.result,
          }),
        },
      });
      await this.schedule.record(tx, r, "SCHEDULE_IMPORT_CHECKED", id, {
        status,
        total: job.total,
        errors: checked.result.issues.length,
      });
      return this.preview(r, id, tx);
    });
  }
  async confirm(r: AuthRequest, id: string) {
    return this.academic.write(r, async (tx) => {
      const job = await this.owned(tx, r, id);
      if (job.status === "COMPLETED")
        return {
          id,
          status: job.status,
          accepted: job.accepted,
          unchanged: job.unchanged,
        };
      if (job.status !== "READY" || !job.encryptedPreview)
        throw new ScheduleImportError("IMPORT_INVALID", 409);
      const s = open(id, job.encryptedPreview);
      if (
        s.version !== SCHEDULE_TEMPLATE_VERSION ||
        s.sourceHash !== job.sourceHash
      )
        throw new ScheduleImportError("IMPORT_CHANGED", 409);
      const checked = await this.checked(tx, r, s.scope, s.cells, s.choices);
      if (checked.result.issues.length || checked.checkedHash !== s.checkedHash)
        throw new ScheduleImportError("IMPORT_CHANGED", 409);
      await tx.scheduleLesson.createMany({ data: checked.data });
      await tx.scheduleImport.update({
        where: { id },
        data: {
          status: "COMPLETED",
          accepted: checked.data.length,
          unchanged: checked.result.unchanged,
          encryptedPreview: null,
        },
      });
      await this.schedule.record(tx, r, "SCHEDULE_IMPORT_COMPLETED", id, {
        termId: job.termId,
        classId: job.classId,
        accepted: checked.data.length,
        unchanged: checked.result.unchanged,
        lessons: checked.data.map(({ schoolId: _school, ...x }) => x),
      });
      return {
        id,
        status: "COMPLETED",
        accepted: checked.data.length,
        unchanged: checked.result.unchanged,
      };
    });
  }
  async cancel(r: AuthRequest, id: string) {
    return this.academic.write(r, async (tx) => {
      const job = await this.owned(tx, r, id);
      if (job.status === "COMPLETED")
        throw new ScheduleImportError("IMPORT_INVALID", 409);
      await tx.scheduleImport.update({
        where: { id },
        data: { status: "CANCELLED", encryptedPreview: null },
      });
      await this.schedule.record(tx, r, "SCHEDULE_IMPORT_CANCELLED", id, {
        status: "CANCELLED",
      });
      return { id, status: "CANCELLED" };
    });
  }
}
@Injectable()
class ScheduleUploadLimit implements NestInterceptor {
  constructor(private readonly service: ScheduleImportService) {}
  intercept(context: ExecutionContext, next: CallHandler) {
    const r = context.switchToHttp().getRequest<AuthRequest>();
    let reserved = false;
    return defer(async () => {
      await this.service.reserve(r);
      reserved = true;
      return true;
    }).pipe(
      switchMap(() => next.handle()),
      finalize(() => {
        const file = (r as AuthRequest & { file?: { buffer?: Buffer } }).file;
        if (Buffer.isBuffer(file?.buffer)) file.buffer.fill(0);
        if (reserved) this.service.release(r);
      }),
    );
  }
}
@Controller("imports/schedule")
@Director()
export class ScheduleImportController {
  constructor(private readonly imports: ScheduleImportService) {}
  @Get("template") async template(
    @Req() r: AuthRequest,
    @Query() q: ScheduleImportScope,
    @Res() res: Response,
  ) {
    const bytes = await this.imports.template(r, q),
      clear = () => bytes.fill(0);
    res.once("finish", clear);
    res.once("close", clear);
    res
      .type(XLSX_MIME)
      .setHeader(
        "Content-Disposition",
        'attachment; filename="dars-jadvali-v1.xlsx"',
      );
    res.send(bytes);
  }
  @Get("export") async export(
    @Req() r: AuthRequest,
    @Query() q: ScheduleImportScope,
    @Res() res: Response,
  ) {
    const bytes = await this.imports.export(r, q),
      clear = () => bytes.fill(0);
    res.once("finish", clear);
    res.once("close", clear);
    res
      .type(XLSX_MIME)
      .setHeader(
        "Content-Disposition",
        'attachment; filename="dars-jadvali-v1.xlsx"',
      );
    res.send(bytes);
  }
  @Post()
  @UseInterceptors(
    ScheduleUploadLimit,
    FileInterceptor("file", {
      limits: {
        fileSize: XLSX_LIMIT,
        files: 1,
        fields: 0,
        parts: 2,
        headerPairs: 100,
      },
    }),
  )
  upload(
    @Req() r: AuthRequest,
    @Query() q: ScheduleImportScope,
    @UploadedFile()
    file: { originalname: string; size: number; buffer: Buffer } | undefined,
  ) {
    return this.imports.upload(r, file, q);
  }
  @Get("current") current(
    @Req() r: AuthRequest,
    @Query() q: ScheduleImportLookup,
  ) {
    return this.imports.current(r, q);
  }
  @Get(":id") preview(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.imports.preview(r, id);
  }
  @Post(":id/review") review(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: ImportReviewBody,
  ) {
    return this.imports.review(r, id, b);
  }
  @Post(":id/confirm") confirm(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() _b: ScheduleImportConfirm,
  ) {
    return this.imports.confirm(r, id);
  }
  @Post(":id/cancel") cancel(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() _b: ScheduleImportConfirm,
  ) {
    return this.imports.cancel(r, id);
  }
}
