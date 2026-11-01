import { parentPort, workerData } from "node:worker_threads";
import { PDFDocument, PDFDict, PDFName, PDFArray, PDFRawStream } from "pdf-lib";
(async () => {
  try {
    const bytes = Buffer.from(workerData.bytes);
    const src = await PDFDocument.load(bytes, {
      ignoreEncryption: false,
      updateMetadata: false,
      throwOnInvalidObject: true,
    });
    if (
      src.getPageCount() < 1 ||
      src.getPageCount() > 10 ||
      src.context.enumerateIndirectObjects().length > 3000
    )
      throw Error();
    const forbidden = new Set([
      "JavaScript",
      "JS",
      "OpenAction",
      "AA",
      "Launch",
      "EmbeddedFiles",
      "EmbeddedFile",
      "RichMedia",
      "XFA",
      "SubmitForm",
      "ImportData",
      "GoToR",
      "GoToE",
      "URI",
      "Filespec",
      "AcroForm",
      "PS",
      "PostScript",
      "Collection",
    ]);
    // Inspect direct/nested dictionaries too, including stream metadata.
    const visited = new Set<object>();
    let nodes = 0;
    function inspect(obj: unknown, depth = 0) {
      if (++nodes > 20000 || depth > 60) throw Error();
      if (!obj || typeof obj !== "object" || visited.has(obj)) return;
      visited.add(obj);
      if (obj instanceof PDFName) {
        if (forbidden.has(obj.decodeText())) throw Error();
        return;
      }
      if (obj instanceof PDFRawStream) {
        inspect(obj.dict, depth + 1);
        return;
      }
      if (obj instanceof PDFArray) {
        for (const item of obj.asArray()) inspect(item, depth + 1);
        return;
      }
      if (obj instanceof PDFDict)
        for (const [k, v] of obj.entries()) {
          if (forbidden.has(k.decodeText())) throw Error();
          inspect(v, depth + 1);
        }
    }
    for (const [, obj] of src.context.enumerateIndirectObjects()) inspect(obj);
    const out = await PDFDocument.create();
    for (const p of src.getPages()) {
      if (p.getWidth() > 3000 || p.getHeight() > 3000) throw Error();
      const embedded = await out.embedPage(p);
      const dest = out.addPage([embedded.width, embedded.height]);
      dest.drawPage(embedded);
    }
    const safe = await out.save();
    if (safe.length > 4 * 1024 * 1024) throw Error();
    parentPort!.postMessage({ bytes: safe });
  } catch {
    parentPort!.postMessage({ error: true });
  }
})();
