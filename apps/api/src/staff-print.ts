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
  typeLabel?: string;
  detail?: string;
  login?: string;
  password?: string;
  initials: string;
  year: string;
  qr: string;
};
export function staffIdCardBounds(format: string, index: number, back = false) {
  const slot = index % 6,
    x = format === "CR80" ? 0 : 92 + (back ? 1 - (slot % 2) : slot % 2) * 258,
    y = format === "CR80" ? 0 : 553 - Math.floor(slot / 2) * 251;
  return {
    x,
    y,
    width: 153,
    height: 244,
    avatar: { x: x + 45.5, y: y + 150, size: 62 },
  };
}
type Design = {
  mode: "LOGIN" | "ID";
  format: "A4" | "CR80";
  back: boolean;
  schoolName: string;
  address: string;
  phone: string;
  website: string;
  footer?: string;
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
  maxCards = 500,
) {
  if (!cards.length || cards.length > Math.min(maxCards, 10000))
    throw new RangeError("Card limit");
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
    const ink = "0.0784 0.1294 0.2392",
      muted = "0.3569 0.4196 0.5294",
      pale = "0.9569 0.9647 0.9804";
    const measure = (value: string, size: number) =>
      [...value].reduce(
        (n, c) => n + (width(glyph(c.codePointAt(0)!)) * size) / 1000,
        0,
      );
    const text = (
      value: string,
      x: number,
      y: number,
      size = 9,
      color = ink,
      bold = false,
    ) =>
      "q " +
      color +
      " rg " +
      color +
      " RG " +
      // Fill real vector glyphs only. Stroking glyphs inherited the card's
      // dashed cutting line and made letters/passwords appear jagged.
      "0 Tr " +
      "BT /F1 " +
      size +
      " Tf " +
      x +
      " " +
      y +
      " Td <" +
      encode(
        value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " "),
      ) +
      "> Tj ET Q\n";
    const fit = (value: string, max: number, size: number) => {
      let result = "";
      for (const c of value) {
        if (measure(result + c + "…", size) > max && measure(value, size) > max)
          return result + "…";
        result += c;
      }
      return result;
    };
    const wrap = (value: string, max: number, size: number) => {
      const lines: string[] = [];
      let line = "";
      for (const word of value.trim().split(/\s+/)) {
        if (line && measure(line + " " + word, size) > max) {
          lines.push(line);
          line = word;
        } else line += (line ? " " : "") + word;
      }
      if (line) lines.push(line);
      return lines;
    };
    const centered = (
      value: string,
      x: number,
      y: number,
      w: number,
      size = 9,
      color = ink,
      bold = false,
    ) => text(value, x + (w - measure(value, size)) / 2, y, size, color, bold);
    const right = (
      value: string,
      x: number,
      y: number,
      size = 9,
      color = ink,
      bold = false,
    ) => text(value, x - measure(value, size), y, size, color, bold);
    const rect = (x: number, y: number, w: number, h: number, color: string) =>
      "q " + color + " rg " + x + " " + y + " " + w + " " + h + " re f Q\n";
    const roundPath = (
      x: number,
      y: number,
      w: number,
      h: number,
      r: number,
    ) => {
      const k = 0.55228475 * r;
      return `${x + r} ${y} m ${x + w - r} ${y} l ${x + w - r + k} ${y} ${x + w} ${y + r - k} ${x + w} ${y + r} c ${x + w} ${y + h - r} l ${x + w} ${y + h - r + k} ${x + w - r + k} ${y + h} ${x + w - r} ${y + h} c ${x + r} ${y + h} l ${x + r - k} ${y + h} ${x} ${y + h - r + k} ${x} ${y + h - r} c ${x} ${y + r} l ${x} ${y + r - k} ${x + r - k} ${y} ${x + r} ${y} c h `;
    };
    const circle = (cx: number, cy: number, r: number, color: string) => {
      const k = 0.55228475 * r;
      return `q ${color} rg ${cx + r} ${cy} m ${cx + r} ${cy + k} ${cx + k} ${cy + r} ${cx} ${cy + r} c ${cx - k} ${cy + r} ${cx - r} ${cy + k} ${cx - r} ${cy} c ${cx - r} ${cy - k} ${cx - k} ${cy - r} ${cx} ${cy - r} c ${cx + k} ${cy - r} ${cx + r} ${cy - k} ${cx + r} ${cy} c f Q\n`;
    };
    const pill = (label: string, cx: number, y: number) => {
      const size = 7,
        w = Math.min(128, measure(label, size) + 13),
        x = cx - w / 2;
      return (
        "q 0.89 0.92 0.99 rg " +
        roundPath(x, y, w, 13, 6.5) +
        "f Q\n" +
        centered(
          fit(label, w - 10, size),
          x,
          y + 4,
          w,
          size,
          "0.20 0.31 0.56",
          true,
        )
      );
    };
    const matrices = new Map<
      string,
      ReturnType<typeof QRCode.create>["modules"]
    >();
    const qr = (value: string, x: number, y: number, size: number) => {
      let matrix = matrices.get(value);
      if (!matrix) {
        matrix = QRCode.create(value, { errorCorrectionLevel: "M" }).modules;
        matrices.set(value, matrix);
      }
      const n = matrix.size,
        cell = size / (n + 8);
      let result = rect(x, y, size, size, "1 1 1") + "q " + ink + " rg ";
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
    const headerColor = rgb || ink,
      channels = headerColor.split(" ").map(Number),
      headerInk =
        channels[0] * 0.299 + channels[1] * 0.587 + channels[2] * 0.114 > 0.62
          ? ink
          : "1 1 1";
    pageStreams = [];
    for (let start = 0; start < cards.length; start += perPage) {
      for (const back of design.mode === "ID" && design.back
        ? [false, true]
        : [false]) {
        let content = "";
        cards.slice(start, start + perPage).forEach((c, index) => {
          const login = design.mode === "LOGIN",
            bounds = staffIdCardBounds(design.format, index, back),
            w = login ? 259 : bounds.width,
            h = login ? 239 : bounds.height,
            x = login ? 30 + (index % 2) * 273 : bounds.x,
            y = login ? 558 - Math.floor(index / 2) * 251 : bounds.y,
            r = login ? 9 : 10;
          const outline = roundPath(x, y, w, h, r);
          content +=
            "q 1 1 1 rg 0.84 0.88 0.94 RG 0.5 w " +
            (login ? "[2 2] 0 d " : "") +
            outline +
            "B " +
            outline +
            "W n\n";
          if (back) {
            content += qr(c.qr, x + 38, y + 126, 77);
            content += centered(
              "Kartani skanerlang",
              x,
              y + 115,
              w,
              8,
              ink,
              true,
            );
            content += centered(
              "Xodim profili · kirish talab qilinadi",
              x,
              y + 104,
              w,
              5.6,
              muted,
            );
            const schoolLines = wrap(design.schoolName, 133, 7).slice(0, 2);
            schoolLines.forEach((line, n) => {
              content += centered(
                fit(line, 133, 7),
                x,
                y + 82 - n * 9,
                w,
                7,
                ink,
                true,
              );
            });
            const addressLines = wrap(
              design.address || "Maktab manzili kiritilmagan",
              133,
              6.3,
            ).slice(0, 2);
            addressLines.forEach((line, n) => {
              content += centered(
                fit(line, 133, 6.3),
                x,
                y + 59 - n * 8,
                w,
                6.3,
                muted,
              );
            });
            content +=
              centered(design.phone, x, y + 34, w, 7, muted) +
              centered(
                fit(design.website.replace(/^https?:\/\//, ""), 133, 6.2),
                x,
                y + 23,
                w,
                6.2,
                muted,
              ) +
              centered(
                "Topib olgan bo‘lsangiz, maktabga qaytaring",
                x,
                y + 11,
                w,
                5.3,
                muted,
              );
          } else {
            const headerHeight = login ? 40 : 63;
            content += rect(
              x,
              y + h - headerHeight,
              w,
              headerHeight,
              headerColor,
            );
            if (logo) {
              const size = login ? 21 : 16,
                lx = x + (login ? 10 : 9),
                ly = y + h - (login ? 31 : 27);
              content +=
                "q 1 1 1 rg " +
                roundPath(lx - 1, ly - 1, size + 2, size + 2, 3) +
                "f Q\nq " +
                size +
                " 0 0 " +
                size +
                " " +
                lx +
                " " +
                ly +
                " cm /BrandLogo Do Q\n";
            } else {
              const size = login ? 20 : 16,
                lx = x + 9,
                ly = y + h - (login ? 30 : 27);
              content +=
                "q 0.988 0.639 0.067 rg " +
                roundPath(lx, ly, size, size, 4) +
                "f Q\n" +
                centered(
                  design.schoolName
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((v) => v[0])
                    .join(""),
                  lx,
                  ly + (login ? 6 : 4.5),
                  size,
                  login ? 8 : 6,
                  ink,
                  true,
                );
            }
            const brandX = x + (login ? 40 : 32),
              brandWidth = w - (login ? 50 : 41),
              brandSize = login ? 9.5 : 6.8;
            const brandLines = wrap(
              design.schoolName,
              brandWidth,
              brandSize,
            ).slice(0, 2);
            brandLines.forEach((line, n) => {
              content += text(
                fit(line, brandWidth, brandSize),
                brandX,
                y +
                  h -
                  (brandLines.length === 1 ? 23 : 18) -
                  n * (brandSize + 2),
                brandSize,
                headerInk,
                true,
              );
            });
            if (login) {
              wrap(c.name, 235, 10)
                .slice(0, 2)
                .forEach((line, n) => {
                  content += text(
                    fit(line, 235, 10),
                    x + 12,
                    y + h - 60 - n * 13,
                    10,
                    ink,
                    true,
                  );
                });
              content += text(
                fit(c.role, 235, 9),
                x + 12,
                y + h - 87,
                9,
                muted,
              );
              if (c.detail)
                content += text(
                  fit(c.detail, 235, 7),
                  x + 12,
                  y + h - 100,
                  7,
                  muted,
                );
              for (const [i, label, value] of [
                [0, "Login", c.login || ""],
                [1, "Vaqtinchalik parol", c.password || ""],
              ] as [number, string, string][]) {
                const lineY = y + h - 123 - i * 38;
                content +=
                  "q " +
                  pale +
                  " rg " +
                  roundPath(x + 12, lineY - 17, 235, 34, 5) +
                  "f Q\n" +
                  text(label, x + 18, lineY + 8, 7.5, muted);
                const size =
                  measure(value, 12) <= 223
                    ? 12
                    : Math.max(6, 223 / measure(value, 1));
                content += text(value, x + 18, lineY - 6, size, ink);
              }
              content +=
                qr(c.qr, x + w - 60, y + 10, 46) +
                text(
                  fit(design.website.replace(/^https?:\/\//, ""), 170, 8),
                  x + 12,
                  y + 42,
                  8,
                  muted,
                ) +
                text(
                  "Birinchi kirishda parolni almashtiring",
                  x + 12,
                  y + 24,
                  7,
                  muted,
                );
            } else {
              const avatar = bounds.avatar,
                cx = avatar.x + avatar.size / 2,
                cy = avatar.y + avatar.size / 2;
              content +=
                circle(cx, cy, avatar.size / 2 + 3, "1 1 1") +
                circle(cx, cy, avatar.size / 2, "0.86 0.89 0.96");
              content += centered(c.initials, x, cy - 9, w, 26, ink, true);
              let nameSize = 10.5,
                nameLines = wrap(c.name, 131, nameSize);
              while (nameLines.length > 3 && nameSize > 7) {
                nameSize -= 0.5;
                nameLines = wrap(c.name, 131, nameSize);
              }
              const nameStart =
                122 +
                ((Math.min(nameLines.length, 3) - 1) * (nameSize + 2)) / 2;
              nameLines.slice(0, 3).forEach((line, n) => {
                content += centered(
                  fit(line, 131, nameSize),
                  x,
                  y + nameStart - n * (nameSize + 2),
                  w,
                  nameSize,
                  ink,
                  true,
                );
              });
              wrap(c.role, 131, 7.5)
                .slice(0, 2)
                .forEach((line, n) => {
                  content += centered(
                    fit(line, 131, 7.5),
                    x,
                    y + 84 - n * 10,
                    w,
                    7.5,
                    muted,
                    true,
                  );
                });
              content += pill(c.typeLabel || c.role, x + w / 2, y + 53);
              content +=
                rect(x, y, w, 31, pale) +
                text("Kod", x + 10, y + 21, 5.8, muted) +
                text(fit(c.employeeNo, 68, 8), x + 10, y + 8, 8, ink, true) +
                right("Amal qiladi", x + w - 10, y + 21, 5.8, muted) +
                right(fit(c.year, 64, 8), x + w - 10, y + 8, 8, ink, true);
            }
          }
          content += "Q\n";
        });
        if (!plastic)
          content += text(
            fit(
              (design.footer || "Maktab") +
                " · " +
                (start / perPage + 1) +
                " / " +
                Math.ceil(cards.length / perPage),
              535,
              7,
            ),
            30,
            24,
            7,
            muted,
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
