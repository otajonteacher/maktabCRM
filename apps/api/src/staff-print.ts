import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { deflateSync } from "node:zlib";
import QRCode from "qrcode";
// Only this bundled, licensed font is parsed. No uploaded font, URL, markup,
// JavaScript, attachment or caller-supplied PDF instruction is accepted.
let fontPromise: Promise<Buffer> | undefined;
const font = () =>
  (fontPromise ??= readFile(
    join(__dirname, "../resources/fonts/DejaVuSans.ttf"),
  ));
export type StaffPrintCard = {
  name: string;
  employeeNo: string;
  role: string;
  login?: string;
  password?: string;
  initials: string;
  year: string;
  qr: string;
};
type Design = {
  mode: "LOGIN" | "ID";
  format: "A4" | "CR80";
  back: boolean;
  schoolName: string;
  address: string;
  phone: string;
  website: string;
};
type PdfOptions = {
  footer: string;
  maxLines: number;
  maxWrapped: number;
  cardGroups: string[][];
  cards: StaffPrintCard[];
  design: Design;
};
type PdfBrand = { logo: Uint8Array | null; color: string };
export function staffPrintPdf(
  cards: StaffPrintCard[],
  design: Design,
  brand: PdfBrand,
) {
  if (!cards.length || cards.length > 500) throw new RangeError("Card limit");
  return textPdf(
    [],
    {
      footer: "Maktab · Xodim kartalari",
      maxLines: 0,
      maxWrapped: 0,
      cardGroups: [],
      cards,
      design,
    },
    0,
    0,
    brand,
  );
}
async function textPdf(
  lines: string[],
  options: PdfOptions | undefined,
  lineLimit: number,
  wrappedLimit: number,
  brand?: PdfBrand,
): Promise<Buffer> {
  const bytes = await font();
  if (brand?.logo && brand.logo.length > 1048576)
    throw new RangeError("Brand logo limit");
  const logo = brand?.logo
    ? await sharp(brand.logo, { limitInputPixels: 300000 })
        .resize(500, 70, { fit: "inside" })
        .flatten({ background: "#ffffff" })
        .removeAlpha()
        .toColourspace("srgb")
        .raw()
        .toBuffer({ resolveWithObject: true })
    : null;
  const rgb =
    brand && /^#[0-9a-f]{6}$/i.test(brand.color)
      ? [1, 3, 5]
          .map((i) =>
            (parseInt(brand.color.slice(i, i + 2), 16) / 255).toFixed(4),
          )
          .join(" ")
      : null;
  if (
    bytes.length > 2 * 1024 * 1024 ||
    lines.length > Math.min(options?.maxLines ?? 100, lineLimit)
  )
    throw new RangeError("Receipt limit");
  const tables = new Map<string, number>();
  for (let i = 0; i < bytes.readUInt16BE(4); i++) {
    const at = 12 + i * 16;
    tables.set(bytes.toString("ascii", at, at + 4), bytes.readUInt32BE(at + 8));
  }
  const head = tables.get("head")!,
    hhea = tables.get("hhea")!,
    hmtx = tables.get("hmtx")!,
    cmap = tables.get("cmap")!,
    units = bytes.readUInt16BE(head + 18),
    metrics = bytes.readUInt16BE(hhea + 34);
  let map = 0;
  for (let i = 0; i < bytes.readUInt16BE(cmap + 2); i++) {
    const at = cmap + 4 + i * 8,
      offset = cmap + bytes.readUInt32BE(at + 4),
      format = bytes.readUInt16BE(offset);
    if (format === 12) {
      map = offset;
      break;
    }
    if (format === 4) map = offset;
  }
  function glyph(code: number) {
    if (bytes.readUInt16BE(map) === 12) {
      let low = 0,
        high = bytes.readUInt32BE(map + 12) - 1;
      while (low <= high) {
        const mid = (low + high) >>> 1,
          at = map + 16 + mid * 12,
          start = bytes.readUInt32BE(at),
          end = bytes.readUInt32BE(at + 4);
        if (code < start) high = mid - 1;
        else if (code > end) low = mid + 1;
        else return bytes.readUInt32BE(at + 8) + code - start;
      }
      return 0;
    }
    const count = bytes.readUInt16BE(map + 6) / 2,
      end = map + 14,
      start = end + count * 2 + 2,
      delta = start + count * 2,
      range = delta + count * 2;
    for (let i = 0; i < count; i++) {
      if (
        code > bytes.readUInt16BE(end + i * 2) ||
        code < bytes.readUInt16BE(start + i * 2)
      )
        continue;
      const r = bytes.readUInt16BE(range + i * 2),
        d = bytes.readInt16BE(delta + i * 2);
      if (!r) return (code + d) & 65535;
      const g = bytes.readUInt16BE(
        range + i * 2 + r + 2 * (code - bytes.readUInt16BE(start + i * 2)),
      );
      return g ? (g + d) & 65535 : 0;
    }
    return 0;
  }
  const width = (g: number) =>
      Math.round(
        (bytes.readUInt16BE(hmtx + Math.min(g, metrics - 1) * 4) * 1000) /
          units,
      ),
    used = new Map<number, string>();
  const encode = (text: string) =>
    [...text]
      .map((c) => {
        const g = glyph(c.codePointAt(0)!);
        used.set(g, c);
        return g.toString(16).padStart(4, "0");
      })
      .join("");
  const wrapped: string[] = [];
  for (const raw of lines) {
    const clean = raw.replace(
      /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,
      " ",
    );
    let line = "",
      size = 0;
    for (const c of clean) {
      const w = (width(glyph(c.codePointAt(0)!)) * 11) / 1000;
      if (size + w > 500) {
        wrapped.push(line);
        line = "";
        size = 0;
      }
      line += c;
      size += w;
    }
    wrapped.push(line);
  }
  if (wrapped.length > Math.min(options?.maxWrapped ?? 160, wrappedLimit))
    throw new RangeError("Receipt limit");
  const chunks: Array<string[]> = [];
  const perPage = logo ? 38 : 43;
  for (let i = 0; i < wrapped.length; i += perPage)
    chunks.push(wrapped.slice(i, i + perPage));
  let pageStreams = chunks.map(
    (chunk, index) =>
      "BT /F1 11 Tf 44 " +
      (logo ? 710 : 790) +
      " Td 16 TL " +
      chunk
        .map((line, i) => (i ? "T* " : "") + "<" + encode(line) + "> Tj")
        .join("\n") +
      "\nET\nBT /F1 9 Tf 44 30 Td <" +
      encode(
        (options?.footer ?? "Ichki kvitansiya") +
          " · " +
          (index + 1) +
          " / " +
          chunks.length,
      ) +
      "> Tj ET",
  );
  if (options) {
    const { cards, design } = options,
      plastic = design.mode === "ID" && design.format === "CR80",
      perPage = plastic ? 1 : 6;
    const qr = (value: string, x: number, y: number, size: number) => {
      const matrix = QRCode.create(value, {
          errorCorrectionLevel: "M",
        }).modules,
        n = matrix.size,
        cell = size / (n + 8);
      let result =
        "q 1 1 1 rg " +
        x +
        " " +
        y +
        " " +
        size +
        " " +
        size +
        " re f 0.09 0.13 0.23 rg ";
      for (let row = 0; row < n; row++)
        for (let col = 0; col < n; col++)
          if (matrix.get(row, col))
            result +=
              (x + (col + 4) * cell).toFixed(3) +
              " " +
              (y + (n - row + 3) * cell).toFixed(3) +
              " " +
              (cell + 0.01).toFixed(3) +
              " " +
              (cell + 0.01).toFixed(3) +
              " re f ";
      return result + "Q\n";
    };
    const text = (
      value: string,
      x: number,
      y: number,
      size = 9,
      white = false,
    ) =>
      "q " +
      (white ? "1 1 1" : "0.09 0.13 0.23") +
      " rg BT /F1 " +
      size +
      " Tf " +
      x +
      " " +
      y +
      " Td <" +
      encode(value.replace(/[\u0000-\u001f\u007f]/g, " ")) +
      "> Tj ET Q\n";
    const fit = (value: string, max: number, size: number) => {
      let result = "";
      for (const c of value) {
        if (
          [...(result + c)].reduce(
            (a, ch) => a + (width(glyph(ch.codePointAt(0)!)) * size) / 1000,
            0,
          ) > max
        )
          return result + "…";
        result += c;
      }
      return result;
    };
    const wrap = (value: string, max: number, size: number) => {
      const lines: string[] = [];
      let line = "";
      for (const word of value.split(/\s+/)) {
        if (line && fit(line + " " + word, max, size) !== line + " " + word) {
          lines.push(line);
          line = word;
        } else line += (line ? " " : "") + word;
      }
      if (line) lines.push(line);
      return lines;
    };
    pageStreams = [];
    for (let start = 0; start < cards.length; start += perPage) {
      for (const back of design.mode === "ID" && design.back
        ? [false, true]
        : [false]) {
        let content = "";
        cards.slice(start, start + perPage).forEach((c, index) => {
          const login = design.mode === "LOGIN",
            w = login ? 259 : 153,
            h = login ? 239 : 244,
            x = plastic
              ? 0
              : login
                ? 30 + (index % 2) * 273
                : 92 + (back ? 1 - (index % 2) : index % 2) * 258,
            y = plastic ? 0 : 797 - h - Math.floor(index / 2) * 251;
          content +=
            "q 1 1 1 rg " +
            x +
            " " +
            y +
            " " +
            w +
            " " +
            h +
            " re f 0.75 0.80 0.88 RG 0.5 w [3 3] 0 d " +
            x +
            " " +
            y +
            " " +
            w +
            " " +
            h +
            " re S Q\n";
          if (back) {
            content += qr(c.qr, x + 34, y + 116, 85);
            content += text("Kartani skanerlang", x + 20, y + 100, 9);
            content += text(fit(design.schoolName, 135, 8), x + 10, y + 75, 8);
            content += text(
              fit(design.address || "Maktabga qaytaring", 135, 7),
              x + 10,
              y + 57,
              7,
            );
            content +=
              text(design.phone, x + 10, y + 42, 8) +
              text(fit(design.website, 135, 7), x + 10, y + 26, 7);
          } else {
            content +=
              "q " +
              (rgb || "0.08 0.13 0.24") +
              " rg " +
              x +
              " " +
              (y + h - 40) +
              " " +
              w +
              " 40 re f Q\n";
            if (logo)
              content +=
                "q 26 0 0 26 " +
                (x + 9) +
                " " +
                (y + h - 33) +
                " cm /BrandLogo Do Q\n";
            content += text(
              fit(design.schoolName, w - (logo ? 52 : 20), login ? 10 : 8),
              x + (logo ? 43 : 10),
              y + h - 24,
              login ? 10 : 8,
              true,
            );
            if (login) {
              content +=
                wrap(c.name, 235, 10)
                  .slice(0, 2)
                  .map((line, n) =>
                    text(fit(line, 235, 10), x + 12, y + h - 60 - n * 13, 10),
                  )
                  .join("") + text(fit(c.role, 235, 9), x + 12, y + h - 85, 9);
              for (const [i, label, value] of [
                [0, "Login", c.login || ""],
                [1, "Vaqtinchalik parol", c.password || ""],
              ] as [number, string, string][]) {
                const lineY = y + h - 118 - i * 30;
                content +=
                  "q 0.95 0.96 0.98 rg " +
                  (x + 12) +
                  " " +
                  (lineY - 9) +
                  " 235 24 re f Q\n";
                content +=
                  text(label, x + 18, lineY, 8) +
                  text(value, x + 132, lineY, 10);
              }
              content +=
                qr(c.qr, x + w - 66, y + 13, 52) +
                text(fit(design.website, 170, 8), x + 12, y + 42, 8) +
                text(
                  "Birinchi kirishda parolni almashtiring",
                  x + 12,
                  y + 24,
                  7,
                );
            } else {
              content +=
                "q 0.88 0.91 0.97 rg " +
                (x + 42) +
                " " +
                (y + 125) +
                " 70 70 re f Q\n";
              content +=
                text(c.initials, x + 54, y + 149, 24) +
                wrap(c.name, 135, 9)
                  .slice(0, 3)
                  .map((line, n) =>
                    text(fit(line, 135, 9), x + 10, y + 106 - n * 11, 9),
                  )
                  .join("") +
                text(fit(c.role, 135, 8), x + 10, y + 66, 8);
              content +=
                text(c.employeeNo, x + 10, y + 33, 9) +
                text(c.year, x + 10, y + 16, 8);
            }
          }
        });
        if (!plastic)
          content += text(
            "Maktab · " +
              (start / perPage + 1) +
              " / " +
              Math.ceil(cards.length / perPage),
            30,
            24,
            7,
          );
        pageStreams.push(content);
      }
    }
  }
  const hex = (text: string) => {
    const b = Buffer.from(text, "utf16le");
    b.swap16();
    return b.toString("hex");
  };
  const mappings = [...used].map(
    ([g, c]) => "<" + g.toString(16).padStart(4, "0") + "> <" + hex(c) + ">",
  );
  let unicode =
    "/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /ReceiptUnicode def /CMapType 2 def 1 begincodespacerange <0000> <ffff> endcodespacerange\n";
  for (let i = 0; i < mappings.length; i += 100) {
    const part = mappings.slice(i, i + 100);
    unicode +=
      part.length + " beginbfchar\n" + part.join("\n") + "\nendbfchar\n";
  }
  unicode += "endcmap CMapName currentdict /CMap defineresource pop end end";
  const objects: Buffer[] = [];
  const add = (data: string | Buffer) => {
    objects.push(typeof data === "string" ? Buffer.from(data, "ascii") : data);
    return objects.length;
  };
  const stream = (data: Buffer, extra = "") => {
    const zipped = deflateSync(data);
    return Buffer.concat([
      Buffer.from(
        "<< /Length " +
          zipped.length +
          " /Filter /FlateDecode " +
          extra +
          " >>\nstream\n",
      ),
      zipped,
      Buffer.from("\nendstream"),
    ]);
  };
  const catalog = add(""),
    pages = add(""),
    fontFile = add(stream(bytes, "/Length1 " + bytes.length));
  const scale = (n: number) => Math.round((n * 1000) / units),
    bbox = [0, 1, 2, 3]
      .map((i) => scale(bytes.readInt16BE(head + 36 + i * 2)))
      .join(" ");
  const descriptor = add(
    "<< /Type /FontDescriptor /FontName /DejaVuSans /Flags 32 /FontBBox [" +
      bbox +
      "] /ItalicAngle 0 /Ascent " +
      scale(bytes.readInt16BE(hhea + 4)) +
      " /Descent " +
      scale(bytes.readInt16BE(hhea + 6)) +
      " /CapHeight 730 /StemV 80 /FontFile2 " +
      fontFile +
      " 0 R >>",
  );
  const cid = add(
    "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /DejaVuSans /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor " +
      descriptor +
      " 0 R /CIDToGIDMap /Identity /DW 600 /W [" +
      [...used.keys()].map((g) => g + " [" + width(g) + "]").join(" ") +
      "] >>",
  );
  const toUnicode = add(stream(Buffer.from(unicode, "ascii"))),
    type0 = add(
      "<< /Type /Font /Subtype /Type0 /BaseFont /DejaVuSans /Encoding /Identity-H /DescendantFonts [" +
        cid +
        " 0 R] /ToUnicode " +
        toUnicode +
        " 0 R >>",
    );
  const logoId = logo
    ? add(
        stream(
          logo.data,
          "/Type /XObject /Subtype /Image /Width " +
            logo.info.width +
            " /Height " +
            logo.info.height +
            " /ColorSpace /DeviceRGB /BitsPerComponent 8",
        ),
      )
    : null;
  if (brand && !options?.cardGroups)
    pageStreams = pageStreams.map(
      (content) =>
        (rgb ? "q " + rgb + " rg 44 817 507 4 re f Q\n" : "") +
        (logo
          ? "q " +
            logo.info.width +
            " 0 0 " +
            logo.info.height +
            " 44 735 cm /BrandLogo Do Q\n"
          : "") +
        content,
    );
  const pageIds = pageStreams.map((content) => {
    const c = add(stream(Buffer.from(content, "ascii")));
    return add(
      "<< /Type /Page /Parent " +
        pages +
        " 0 R /MediaBox [0 0 " +
        (options?.design.mode === "ID" && options.design.format === "CR80"
          ? "153 244"
          : "595 842") +
        "] /Resources << /Font << /F1 " +
        type0 +
        " 0 R >> " +
        (logoId ? "/XObject << /BrandLogo " + logoId + " 0 R >> " : "") +
        " >> /Contents " +
        c +
        " 0 R >>",
    );
  });
  objects[catalog - 1] = Buffer.from(
    "<< /Type /Catalog /Pages " + pages + " 0 R >>",
  );
  objects[pages - 1] = Buffer.from(
    "<< /Type /Pages /Kids [" +
      pageIds.map((id) => id + " 0 R").join(" ") +
      "] /Count " +
      pageIds.length +
      " >>",
  );
  const out = [Buffer.from("%PDF-1.7\n%\xff\xff\xff\xff\n", "binary")],
    offsets = [0];
  let length = out[0].length;
  objects.forEach((object, i) => {
    offsets.push(length);
    const part = Buffer.concat([
      Buffer.from(i + 1 + " 0 obj\n"),
      object,
      Buffer.from("\nendobj\n"),
    ]);
    out.push(part);
    length += part.length;
  });
  const xref = length;
  out.push(
    Buffer.from(
      "xref\n0 " +
        (objects.length + 1) +
        "\n0000000000 65535 f \n" +
        offsets
          .slice(1)
          .map((n) => String(n).padStart(10, "0") + " 00000 n \n")
          .join("") +
        "trailer\n<< /Size " +
        (objects.length + 1) +
        " /Root " +
        catalog +
        " 0 R >>\nstartxref\n" +
        xref +
        "\n%%EOF\n",
    ),
  );
  return Buffer.concat(out);
}
