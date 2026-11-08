import { ForbiddenException, Injectable } from "@nestjs/common";
import { BulletinCore } from "./bulletin-core";
import { BulletinRead } from "./bulletin-read";
import { BulletinExport as ExportBody } from "./bulletin-dto";
import { AuthRequest } from "./security";
import { categoryLabels } from "./bulletin-types";
import { worksheet, workbookParts, XLSX_MIME } from "./xlsx-workbook";
import { zipParts } from "./teacher-xlsx";
import { receiptPdf } from "./finance-pdf";
@Injectable()
export class BulletinExport {
  constructor(
    readonly core: BulletinCore,
    readonly read: BulletinRead,
  ) {}
  async file(r: AuthRequest, q: ExportBody) {
    const rows = await this.core.run(r, async (tx, a) => {
      if (!a.export) throw new ForbiddenException();
      let data: string[][];
      if (q.postId) {
        const d = await this.read.detailIn(tx, r, a, q.postId);
        data = [
          [
            "Qabul qiluvchi",
            "O‘quvchi",
            "Yetdi",
            "O‘qildi",
            "Ko‘rdi",
            "O‘qidim",
            "SMS",
            "Sabab",
          ],
          ...d.recipients
            .filter((p) =>
              q.recipients === "failed"
                ? p.retryable || p.reason
                : q.recipients === "unread"
                  ? !p.seenAt && !p.readAt
                  : true,
            )
            .map((p) => [
              p.name,
              p.students,
              p.delivered ? "Ha" : "Yo‘q",
              p.readAt?.toISOString() ?? "",
              p.seenAt?.toISOString() ?? "",
              p.acknowledgedAt?.toISOString() ?? "",
              p.smsState,
              p.reason ?? "",
            ]),
        ];
      } else {
        const d = await this.read.all(tx, r, a, q);
        data = [
          [
            "Sana",
            "Toifa",
            "Sarlavha",
            "Kimga",
            "Kanal",
            "Yetdi",
            "O‘qildi",
            "Holat",
          ],
          ...d.selected.map((p) => [
            p.publishAt.toISOString(),
            categoryLabels[p.category] ?? p.category,
            p.title,
            String(p.recipients),
            p.channel,
            p.deliveryRate == null ? "" : p.deliveryRate + "%",
            p.readRate == null ? "" : p.readRate + "%",
            p.status,
          ]),
        ];
      }
      const max = q.format === "xlsx" ? 5000 : 500;
      if (data.length - 1 > max)
        this.core.error("Eksport katta. Filtrlarni toraytiring.", 413);
      await this.core.record(tx, r, "EXPORTED", q.postId ?? r.actor.schoolId, {
        kind: q.kind,
        tab: q.tab,
        format: q.format,
        rows: data.length - 1,
        phones: false,
      });
      return data;
    });
    let bytes: Buffer;
    try {
      bytes =
        q.format === "xlsx"
          ? await zipParts(
              workbookParts([
                {
                  name: "Axborotnoma",
                  xml: worksheet(
                    rows,
                    rows[0].map(() => 28),
                    8 * 1024 * 1024,
                  ),
                },
              ]),
            )
          : await receiptPdf(
              ["Axborotnoma", ...rows.map((row) => row.join(" | "))],
              {
                footer: "Axborotnoma · maxfiy nusxa",
                maxLines: 600,
                maxWrapped: 12000,
              },
            );
    } catch {
      this.core.error("Eksport tayyorlanmadi. Tanlovni toraytiring.", 413);
    }
    return {
      bytes: bytes!,
      mime: q.format === "xlsx" ? XLSX_MIME : "application/pdf",
      name: "axborotnoma." + q.format,
    };
  }
}
