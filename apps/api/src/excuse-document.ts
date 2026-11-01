import { Worker } from "node:worker_threads";
import { join } from "node:path";
import { SettingsError } from "./settings-rules";
import { brandImage } from "./branding";
const jobs = new Set<string>();
export async function sanitizeExcuseDocument(
  actorId: string,
  file?: { buffer: Buffer; size: number; originalname: string },
) {
  if (!file || file.size > 2 * 1024 * 1024 || !file.size)
    throw new SettingsError("Surat yoki PDF fayl tanlang (2 MiBgacha).");
  if (jobs.has(actorId) || jobs.size >= 2)
    throw new SettingsError("Hujjat qayta ishlanmoqda. Biroz kuting.", 429);
  jobs.add(actorId);
  try {
    const b = file.buffer;
    if (
      /\.pdf$/i.test(file.originalname) &&
      b.subarray(0, 5).toString() === "%PDF-"
    ) {
      const bytes = await new Promise<Buffer>((resolve, reject) => {
        const worker = new Worker(
          join(__dirname, "excuse-document-worker.js"),
          {
            workerData: { bytes: b },
            resourceLimits: { maxOldGenerationSizeMb: 128 },
          },
        );
        let done = false;
        const finish = (result?: Buffer) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          void worker.terminate();
          result
            ? resolve(result)
            : reject(
                new SettingsError(
                  "PDF ochilmadi yoki xavfli tarkib aniqlandi. Oddiy PDF (10 betgacha) yoki surat yuboring.",
                ),
              );
        };
        const timer = setTimeout(() => finish(), 8000);
        worker.on("message", (m) =>
          finish(m.error ? undefined : Buffer.from(m.bytes)),
        );
        worker.on("error", () => finish());
        worker.on("exit", () => finish());
      });
      return { bytes, mime: "application/pdf" };
    }
    if (
      !/\.(png|jpe?g|webp)$/i.test(file.originalname) ||
      !(
        b
          .subarray(0, 8)
          .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
        (b[0] === 255 && b[1] === 216) ||
        (b.toString("ascii", 0, 4) === "RIFF" &&
          b.toString("ascii", 8, 12) === "WEBP")
      )
    )
      throw new SettingsError("Haqiqiy PNG, JPEG, WebP yoki PDF yuboring.");
    const image = await brandImage(b, "document").catch(() => {
      throw new SettingsError("Hujjat rasmi ochilmadi.");
    });
    return { bytes: image.bytes, mime: "image/png" };
  } finally {
    file.buffer.fill(0);
    jobs.delete(actorId);
  }
}
