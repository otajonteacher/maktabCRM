// Independent ZIP/XML reader for generated, synthetic Excel artifacts.
import { fromBuffer } from "yauzl";
import { SaxesParser } from "saxes";
export function readXlsx(bytes: Buffer): Promise<Record<string, string>> {
  return new Promise((resolve, reject) =>
    fromBuffer(bytes, { lazyEntries: true }, (error, zip) => {
      if (error || !zip) return reject(error || Error("ZIP missing"));
      const parts: Record<string, string> = {};
      zip
        .on("error", reject)
        .on("end", () => resolve(parts))
        .on("entry", (entry) => {
          zip.openReadStream(entry, (error, stream) => {
            if (error || !stream)
              return reject(error || Error("Stream missing"));
            const chunks: Buffer[] = [];
            stream
              .on("data", (chunk) => chunks.push(chunk))
              .on("error", reject)
              .on("end", () => {
                parts[entry.fileName] = Buffer.concat(chunks).toString("utf8");
                zip.readEntry();
              });
          });
        });
      zip.readEntry();
    }),
  );
}
export function sheetCells(xml: string) {
  const rows: { ref: string; type: string; style: string; value: string }[][] =
    [];
  const parser = new SaxesParser({ xmlns: false });
  let cell: (typeof rows)[number][number] | undefined,
    inside = false;
  parser.on("opentag", (node) => {
    if (node.name === "row") rows.push([]);
    if (node.name === "c")
      cell = {
        ref: String(node.attributes.r),
        type: String(node.attributes.t),
        style: String(node.attributes.s),
        value: "",
      };
    if (node.name === "t") inside = true;
  });
  parser.on("text", (text) => {
    if (inside && cell) cell.value += text;
  });
  parser.on("closetag", (node) => {
    if (node.name === "t") inside = false;
    if (node.name === "c" && cell) {
      rows.at(-1)!.push(cell);
      cell = undefined;
    }
  });
  parser.write(xml).close();
  return rows;
}
