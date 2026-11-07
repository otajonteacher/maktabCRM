import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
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
export async function disciplineCertificates(
  school: string,
  term: string,
  items: { name: string; title: string; code: string }[],
) {
  const pdf = await PDFDocument.create();
  pdf.setTitle("Taqdirlash sertifikatlari");
  pdf.setAuthor(school);
  for (const item of items) {
    const parts = item.name.split(" "),
      lines: string[] = [];
    for (const word of parts) {
      const i = lines.length - 1;
      if (i < 0 || lines[i].length + word.length > 40) lines.push(word);
      else lines[i] += " " + word;
    }
    const body = `<svg xmlns="http://www.w3.org/2000/svg" width="1684" height="1190" viewBox="0 0 842 595"><rect width="842" height="595" fill="#fffdf6"/><rect x="24" y="24" width="794" height="547" rx="12" fill="none" stroke="#173d35" stroke-width="3"/><rect x="32" y="32" width="778" height="531" rx="8" fill="none" stroke="#d1ad55"/><path d="M24 100V24H100 M742 571H818V495" fill="none" stroke="#d1ad55" stroke-width="7"/><g text-anchor="middle" font-family="DejaVu Sans, sans-serif"><text x="421" y="89" fill="#173d35" font-size="20" font-weight="bold">${escape(school.slice(0, 70))}</text><circle cx="421" cy="147" r="28" fill="#e6c66f"/><text x="421" y="157" font-size="28" fill="#173d35">★</text><text x="421" y="224" font-size="34" fill="#173d35" font-weight="bold">TAQDIRLASH SERTIFIKATI</text><text x="421" y="259" font-size="13" fill="#8c7748">YAXSHI XULQ, FAOLLIK VA YUTUQLAR UCHUN</text>${lines
      .slice(0, 3)
      .map(
        (line, i) =>
          `<text x="421" y="${309 + i * 31}" font-size="26" font-weight="bold" fill="#17233e">${escape(line)}</text>`,
      )
      .join(
        "",
      )}<text x="421" y="${345 + Math.min(lines.length, 3) * 23}" font-size="15" fill="#173d35">${escape(item.title.slice(0, 90))}</text><text x="421" y="457" font-size="13" fill="#65768c">${escape(term)}</text></g><path d="M125 502h155 M562 502h155" stroke="#b9c4c9"/><text x="125" y="526" font-family="DejaVu Sans" fill="#65768c" font-size="11">Direktor tasdig‘i asosida</text><text x="562" y="526" font-family="DejaVu Sans" fill="#65768c" font-size="10">${escape(item.code)}</text></svg>`;
    const png = await sharp(Buffer.from(body), { limitInputPixels: 3000000 })
        .png()
        .toBuffer(),
      image = await pdf.embedPng(png),
      page = pdf.addPage([842, 595]);
    page.drawImage(image, { x: 0, y: 0, width: 842, height: 595 });
  }
  return Buffer.from(await pdf.save());
}
