import { parentPort, workerData } from "node:worker_threads";
import { fromBuffer } from "yauzl";
import { SaxesParser } from "saxes";
import { crc32 } from "node:zlib";
const bytes = Buffer.from(workerData.bytes);
const fail = () => parentPort!.postMessage({ error: true });
if (
  bytes.length < 22 ||
  bytes.length > 2 * 1024 * 1024 ||
  bytes.readUInt32LE(0) !== 0x04034b50 ||
  bytes.readUInt32LE(bytes.length - 22) !== 0x06054b50
)
  fail();
else
  fromBuffer(
    bytes,
    { lazyEntries: true, validateEntrySizes: true, strictFileNames: true },
    (err, zip) => {
      if (err || !zip) return fail();
      let count = 0,
        total = 0,
        done = false;
      const parts = new Map<string, Buffer>();
      const abort = () => {
        if (done) return;
        done = true;
        zip.close();
        fail();
      };
      zip.on("error", abort);
      zip.on("entry", (entry) => {
        if (
          parts.has(entry.fileName) ||
          ++count > 40 ||
          entry.generalPurposeBitFlag & 1 ||
          entry.uncompressedSize > 2 * 1024 * 1024 ||
          !/^\[Content_Types\]\.xml$|^_rels\/\.rels$|^docProps\/(?:app|core)\.xml$|^word\/(?:document|styles|settings|fontTable|numbering|webSettings|stylesWithEffects)\.xml$|^word\/theme\/theme1\.xml$|^word\/_rels\/document\.xml\.rels$/.test(
            entry.fileName,
          )
        )
          return abort();
        zip.openReadStream(entry, (e, stream) => {
          if (e || !stream) return abort();
          const chunks: Buffer[] = [];
          stream.on("error", abort);
          stream.on("data", (c) => {
            total += c.length;
            if (total > 4 * 1024 * 1024) {
              stream.destroy();
              abort();
            } else chunks.push(c);
          });
          stream.on("end", () => {
            if (done) return;
            const data = Buffer.concat(chunks);
            if (
              data.length !== entry.uncompressedSize ||
              crc32(data) !== entry.crc32
            )
              return abort();
            parts.set(entry.fileName, data);
            zip.readEntry();
          });
        });
      });
      zip.on("end", () => {
        if (done) return;
        done = true;
        try {
          if (
            !parts.has("word/document.xml") ||
            !parts.has("[Content_Types].xml")
          )
            throw Error();
          for (const [path, buffer] of parts) {
            const xml = buffer.toString("utf8");
            if (
              !Buffer.from(xml, "utf8").equals(buffer) ||
              /<!DOCTYPE|<!ENTITY|\u0000|macroEnabled|vbaProject|oleObject|ActiveX/i.test(
                xml,
              )
            )
              throw Error();
            const p = new SaxesParser({ xmlns: true });
            p.on("error", () => {
              throw Error();
            });
            p.on("opentag", (n) => {
              if (n.local === "Relationship") {
                const attrs = Object.fromEntries(
                  Object.values(n.attributes).map((a) => [a.local, a.value]),
                );
                if (
                  attrs.TargetMode === "External" ||
                  /hyperlink|oleObject|aFChunk|attachedTemplate|vbaProject|package|image/i.test(
                    attrs.Type || "",
                  ) ||
                  /\.\.|^\/|:/.test(attrs.Target || "")
                )
                  throw Error();
              }
            });
            p.write(xml).close();
          }
          const parser = new SaxesParser({ xmlns: true });
          let row: string[] | null = null,
            cell: string | null = null,
            inText = false,
            nodes = 0;
          const rows: string[][] = [];
          parser.on("error", () => {
            throw Error();
          });
          parser.on("opentag", (n) => {
            if (++nodes > 30000) throw Error();
            if (
              n.uri ===
              "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            ) {
              if (n.local === "tr") row = [];
              if (n.local === "tc") cell = "";
              if (n.local === "t") inText = true;
              if (n.local === "p" && cell) cell += " ";
            }
          });
          parser.on("text", (t) => {
            if (inText && cell !== null) {
              cell += t;
              if (cell.length > 4000) throw Error();
            }
          });
          parser.on("closetag", (n) => {
            if (n.local === "t") inText = false;
            if (n.local === "tc" && row && cell !== null) {
              row.push(cell.trim());
              cell = null;
            }
            if (n.local === "tr" && row) {
              if (row.length > 15 || rows.length >= 501) throw Error();
              rows.push(row);
              row = null;
            }
          });
          parser
            .write(parts.get("word/document.xml")!.toString("utf8"))
            .close();
          parentPort!.postMessage({ rows });
        } catch {
          fail();
        }
      });
      zip.readEntry();
    },
  );
