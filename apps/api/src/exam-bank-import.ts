import { BankQuery } from "./exam-studio-dto";
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Worker } from "node:worker_threads";
import { join } from "node:path";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { ExamCore, examJson } from "./exam-core";
import { ExamStudio } from "./exam-studio";
import { AuthRequest } from "./security";
import { QuestionBody } from "./exam-dto";
import { examFail, numericAnswer } from "./exam-rules";
import { encrypt, decrypt } from "./crypto";
import {
  parseInWorker,
  EXAM_BANK_HEADERS,
  templateParts,
  zipParts,
} from "./teacher-xlsx";
import { workbookParts, worksheet } from "./xlsx-workbook";
const active = new Set<string>();
const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[c]!,
  );
@Injectable()
export class ExamBankImport {
  constructor(
    private studio: ExamStudio,
    private core: ExamCore,
  ) {}
  async file(
    r: AuthRequest,
    file?: { buffer: Buffer; size: number; originalname: string },
  ) {
    await this.core.journal.read(r, (tx) => this.studio.staff(tx, r));
    if (
      !file ||
      file.size > 2 * 1024 * 1024 ||
      !/^([^\x00-\x1f/\\]{1,190})\.(xlsx|docx)$/i.test(file.originalname)
    )
      examFail("2 MiBgacha .xlsx yoki .docx shablonini tanlang.", 400);
    if (active.has(r.actor.id) || active.size >= 2)
      examFail("Import qayta ishlanmoqda.", 429);
    active.add(r.actor.id);
    try {
      let raw: string[][];
      if (/\.xlsx$/i.test(file.originalname))
        raw = await parseInWorker(file.buffer, "exam-questions");
      else {
        raw = await new Promise<string[][]>((resolve, reject) => {
          const w = new Worker(join(__dirname, "exam-word-worker.js"), {
            workerData: { bytes: file!.buffer },
            resourceLimits: { maxOldGenerationSizeMb: 128 },
          });
          let done = false;
          const end = (rows?: string[][]) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            void w.terminate();
            rows ? resolve(rows) : reject(Error());
          };
          const timer = setTimeout(() => end(), 6000);
          w.once("message", (m) => end(m.error ? undefined : m.rows));
          w.once("error", () => end());
          w.once("exit", () => end());
        });
        if (JSON.stringify(raw.shift()) !== JSON.stringify(EXAM_BANK_HEADERS))
          examFail("Word jadvali shablon sarlavhasiga mos emas.", 400);
      }
      if (!raw.length || raw.length > 500)
        examFail("1–500 ta savol import qiling.", 400);
      return await this.core.journal.transaction(r, async (tx) => {
        const { a, where: visible } = await this.studio.bankScope(tx, r);
        const subjects = await tx.subject.findMany({
          where: {
            schoolId: r.actor.schoolId,
            active: true,
            ...(!a.manage ? { id: { in: a.subjects } } : {}),
          },
          select: { id: true, code: true, name: true },
        });
        const parsed = [];
        const seen = new Set<string>();
        for (const [i, cells] of raw.entries()) {
          const c = Array.from(
            { length: EXAM_BANK_HEADERS.length },
            (_, n) => cells[n] || "",
          );
          const subject = subjects.find(
            (s) => s.code === c[0] || s.name === c[0],
          );
          const kind =
            (
              {
                CHOICE: "CHOICE",
                MULTI: "MULTI",
                BOOLEAN: "BOOLEAN",
                SHORT: "SHORT",
                SHORT_NUMBER: "SHORT",
                WRITTEN: "WRITTEN",
                "Bitta javob": "CHOICE",
                "Ko‘p javob": "MULTI",
                "To‘g‘ri/noto‘g‘ri": "BOOLEAN",
                "Qisqa javob": "SHORT",
                Ochiq: "WRITTEN",
              } as any
            )[c[3]] || c[3];
          const body = plainToInstance(QuestionBody, {
            subjectId: subject?.id,
            grade: Number(c[1]),
            topic: c[2],
            kind,
            text: c[4],
            options: ["SHORT", "WRITTEN"].includes(kind)
              ? []
              : kind === "BOOLEAN"
                ? ["To‘g‘ri", "Noto‘g‘ri"]
                : c.slice(5, 11).filter(Boolean),
            ...(["CHOICE", "BOOLEAN"].includes(kind)
              ? { answer: Math.max(-1, "ABCDEF".indexOf(c[11])) }
              : {}),
            answers:
              kind === "MULTI"
                ? c[11].split(/[,; ]+/).map((v) => "ABCDEF".indexOf(v))
                : [],
            shortAnswer: kind === "SHORT" ? c[11] : "",
            answerMode: c[3] === "SHORT_NUMBER" ? "NUMBER" : "TEXT",
            difficulty:
              ({ Oson: "EASY", "O‘rta": "MEDIUM", Qiyin: "HARD" } as any)[
                c[12]
              ] || c[12],
            maxPoints: Number(c[13]),
            explanation: c[14] || "",
            active: false,
            status: "DRAFT",
            reason: "Savollar banki tekshirilgan importi",
          });
          const errors = await validate(body, {
            whitelist: true,
            forbidNonWhitelisted: true,
          });
          let error = errors.length ? "Maydonlar yoki fan kodi noto‘g‘ri." : "";
          if (
            !error &&
            (((kind === "CHOICE" || kind === "BOOLEAN") &&
              (body.answer === undefined ||
                body.answer < 0 ||
                body.answer >= body.options.length)) ||
              (kind === "MULTI" &&
                (!body.answers.length ||
                  body.answers.some(
                    (n) => n < 0 || n >= body.options.length,
                  ))) ||
              (kind === "SHORT" && !body.shortAnswer.trim()))
          )
            error = "Javob kaliti noto‘g‘ri.";
          if (
            !error &&
            ((["CHOICE", "MULTI"].includes(kind) && body.options.length < 2) ||
              new Set(body.options.map((v) => v.trim())).size !==
                body.options.length ||
              (kind === "SHORT" &&
                body.answerMode === "NUMBER" &&
                numericAnswer(body.shortAnswer) === null))
          )
            error = "Variantlar yoki sonli javob noto‘g‘ri.";
          const key =
            (subject?.id || "") +
            ":" +
            body.grade +
            ":" +
            body.text.normalize("NFKC").toLocaleLowerCase("uz").trim();
          const match =
            subject && !error
              ? await tx.examQuestion.findFirst({
                  where: {
                    AND: [
                      visible,
                      {
                        subjectId: subject.id,
                        grade: body.grade,
                        text: { equals: body.text, mode: "insensitive" },
                      },
                    ],
                  },
                  select: { id: true, code: true },
                })
              : null;
          const duplicate = seen.has(key) || !!match;
          seen.add(key);
          parsed.push({
            row: i + 2,
            state: error ? "ERROR" : duplicate ? "EXISTS" : "NEW",
            message:
              error ||
              (match
                ? "Mavjud: " + match.code
                : duplicate
                  ? "Faylda takrorlangan"
                  : "Yangi savol"),
            body,
          });
        }
        const job = await tx.examBankImport.create({
          data: {
            schoolId: r.actor.schoolId,
            actorId: r.actor.id,
            sessionId: r.sessionId,
            securityVersion: r.actor.securityVersion,
            expiresAt: new Date(Date.now() + 15 * 60000),
            payload: encrypt(JSON.stringify(parsed)),
          },
        });
        await this.core.record(tx, r, "EXAM_BANK_IMPORT_CREATED", job.id, {
          rows: parsed.length,
        });
        return {
          id: job.id,
          items: parsed.map((p) => ({
            row: p.row,
            state: p.state,
            message: p.message,
            text: p.body.text,
          })),
          counts: {
            new: parsed.filter((p) => p.state === "NEW").length,
            exists: parsed.filter((p) => p.state === "EXISTS").length,
            errors: parsed.filter((p) => p.state === "ERROR").length,
          },
        };
      });
    } catch (e) {
      if ((e as any)?.getStatus) throw e;
      examFail(
        "Fayl ochilmadi. Formula, makros va tashqi bog‘lanishsiz shablonni yuklang.",
        400,
      );
    } finally {
      file.buffer.fill(0);
      active.delete(r.actor.id);
    }
  }
  confirm(r: AuthRequest, id: string) {
    return this.core.journal.transaction(r, async (tx) => {
      const a = await this.studio.staff(tx, r);
      const job = await tx.examBankImport.findFirst({
        where: {
          id,
          schoolId: r.actor.schoolId,
          actorId: r.actor.id,
          sessionId: r.sessionId,
          securityVersion: r.actor.securityVersion,
        },
      });
      if (!job) throw new NotFoundException();
      if (job.status !== "READY" || !job.payload || job.expiresAt <= new Date())
        examFail("Import muddati tugagan yoki saqlangan.");
      const rows = JSON.parse(decrypt(job.payload)) as {
        state: string;
        body: QuestionBody;
      }[];
      if (rows.some((p) => p.state === "ERROR"))
        examFail("Xatolarni tuzatib, faylni qayta yuboring.", 400);
      let count = 0;
      for (const row of rows.filter((p) => p.state === "NEW")) {
        const b = row.body;
        if (!a.manage && !a.subjects.includes(b.subjectId))
          throw new ForbiddenException();
        if (
          !(await tx.subject.count({
            where: {
              id: b.subjectId,
              schoolId: r.actor.schoolId,
              active: true,
            },
          }))
        )
          examFail("Fan o‘zgargan. Qayta tekshiring.");
        const existing = await tx.examQuestion.count({
          where: {
            schoolId: r.actor.schoolId,
            subjectId: b.subjectId,
            grade: b.grade,
            text: b.text,
          },
        });
        if (existing) continue;
        const q = await tx.examQuestion.create({
          data: {
            schoolId: r.actor.schoolId,
            createdById: r.actor.id,
            subjectId: b.subjectId,
            grade: b.grade,
            topic: b.topic,
            kind: b.kind,
            text: b.text,
            options: b.options,
            answer: b.answer ?? null,
            answerData: examJson(
              b.kind === "MULTI"
                ? b.answers
                : b.kind === "SHORT"
                  ? { mode: b.answerMode, value: b.shortAnswer }
                  : null,
            ),
            explanation: b.explanation,
            difficulty: b.difficulty,
            maxPoints: b.maxPoints,
            status: "DRAFT",
            active: false,
          },
        });
        await this.core.record(tx, r, "EXAM_QUESTION_IMPORTED", q.id, {
          subjectId: q.subjectId,
        });
        count++;
      }
      await tx.examBankImport.update({
        where: { id },
        data: { status: "COMPLETED", payload: null },
      });
      await this.core.record(tx, r, "EXAM_BANK_IMPORT_COMPLETED", id, {
        created: count,
      });
      return { created: count };
    });
  }
  async export(
    r: AuthRequest,
    word = false,
    template = false,
    filter: Partial<BankQuery> = {},
  ) {
    const data = await this.core.journal.read(r, async (tx) => {
      await this.studio.staff(tx, r);
      if (template) return [];
      const { rows } = await this.studio.bankRows(
        tx,
        r,
        filter.subjectId,
        filter,
      );
      const subjects = await tx.subject.findMany({
        where: { schoolId: r.actor.schoolId },
        select: { id: true, code: true },
      });
      if (!template)
        await this.core.record(tx, r, "EXAM_BANK_EXPORTED", r.actor.schoolId, {
          rows: rows.length,
        });
      return template
        ? []
        : rows.map((q) => [
            subjects.find((s) => s.id === q.subjectId)?.code || "",
            String(q.grade),
            q.topic,
            q.kind === "SHORT" && (q.answerData as any)?.mode === "NUMBER"
              ? "SHORT_NUMBER"
              : q.kind,
            q.text,
            ...(q.options as string[])
              .concat(["", "", "", "", "", ""])
              .slice(0, 6),
            q.kind === "SHORT"
              ? (q.answerData as any).value
              : q.kind === "MULTI"
                ? (q.answerData as number[]).map((n) => "ABCDEF"[n]).join(",")
                : "ABCDEF"[q.answer ?? 0],
            q.difficulty,
            String(q.maxPoints),
            q.explanation,
          ]);
    });
    if (!word) return zipParts(templateParts(data, "exam-questions"));
    const table = [EXAM_BANK_HEADERS, ...data]
      .map(
        (row) =>
          "<w:tr>" +
          row
            .map(
              (c) =>
                '<w:tc><w:p><w:r><w:t xml:space="preserve">' +
                escape(c) +
                "</w:t></w:r></w:p></w:tc>",
            )
            .join("") +
          "</w:tr>",
      )
      .join("");
    return zipParts({
      "[Content_Types].xml":
        '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      "_rels/.rels":
        '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      "word/document.xml":
        '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl>' +
        table +
        "</w:tbl></w:body></w:document>",
    });
  }
}
