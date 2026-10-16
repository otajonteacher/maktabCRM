"""Optional authoring tool; deployed API serves the committed PDF without Python.

Requires reportlab and DejaVu Sans fonts. Run from any directory:
    python scripts/build-grading-guide.py
"""
from pathlib import Path
from html import escape
import re

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, PageBreak, Table, TableStyle

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "docs/BAHOLASH-SIYOSATI-QOLLANMA.md"
OUTPUT = ROOT / "apps/api/resources/guides/baholash-siyosati.pdf"
FONT_DIR = Path("/usr/share/fonts/truetype/dejavu")
pdfmetrics.registerFont(TTFont("Guide", str(FONT_DIR / "DejaVuSans.ttf")))
pdfmetrics.registerFont(TTFont("GuideBold", str(FONT_DIR / "DejaVuSans-Bold.ttf")))
PURPLE = colors.HexColor("#6d45e9")
INK = colors.HexColor("#20223f")
MUTED = colors.HexColor("#69718c")
styles = {
    "body": ParagraphStyle("body", fontName="Guide", fontSize=9.4, leading=14.4, textColor=INK, spaceAfter=9),
    "h1": ParagraphStyle("h1", fontName="GuideBold", fontSize=23, leading=29, textColor=INK, spaceAfter=16),
    "h2": ParagraphStyle("h2", fontName="GuideBold", fontSize=13, leading=19, textColor=PURPLE, spaceAfter=14),
    "h3": ParagraphStyle("h3", fontName="GuideBold", fontSize=11, leading=16, textColor=PURPLE, spaceBefore=9, spaceAfter=7),
    "cell": ParagraphStyle("cell", fontName="Guide", fontSize=8.5, leading=12.8, textColor=INK, alignment=TA_LEFT),
}

def footer(canvas, doc):
    canvas.setStrokeColor(colors.HexColor("#ded7f5"))
    canvas.line(44, 40, A4[0] - 44, 40)
    canvas.setFont("Guide", 8)
    canvas.setFillColor(MUTED)
    canvas.drawString(44, 25, "MaktabCRM · Baholash siyosati · Qo‘llanma")
    canvas.drawRightString(A4[0] - 44, 25, str(doc.page))

def build():
    story = []
    pages = SOURCE.read_text(encoding="utf-8").split("---PAGE---")
    for number, page in enumerate(pages):
        if number:
            story.append(PageBreak())
        lines = page.strip().splitlines()
        index = 0
        while index < len(lines):
            line = lines[index].strip()
            if not line:
                index += 1
                continue
            if line.startswith("|"):
                rows = []
                while index < len(lines) and lines[index].strip().startswith("|"):
                    cells = lines[index].strip().strip("|").split("|")
                    rows.append([Paragraph(escape(c.strip()), styles["cell"]) for c in cells])
                    index += 1
                widths = [145, A4[0] - 88 - 145] if len(rows[0]) == 2 else [(A4[0] - 88) / len(rows[0])] * len(rows[0])
                table = Table(rows, colWidths=widths, repeatRows=1, hAlign="LEFT")
                table.setStyle(TableStyle([
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#ebe5fc")),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.HexColor("#f7f5fc"), colors.white]),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 8),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                    ("LEFTPADDING", (0, 0), (-1, -1), 9),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 9),
                    ("LINEBELOW", (0, 0), (-1, -1), 0.4, colors.HexColor("#e3def2")),
                ]))
                story.extend([table, Spacer(1, 13)])
                continue
            match = re.match(r"^(#{1,3}) (.+)", line)
            key, value = ("h" + str(len(match[1])), match[2]) if match else ("body", line)
            story.append(Paragraph(escape(value), styles[key]))
            index += 1
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    doc = SimpleDocTemplate(str(OUTPUT), pagesize=A4, leftMargin=44, rightMargin=44, topMargin=43, bottomMargin=57,
                            title="Baholash siyosati — foydalanuvchi qo‘llanmasi", author="MaktabCRM", invariant=True)
    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    print("Generated " + str(OUTPUT.relative_to(ROOT)))

if __name__ == "__main__":
    build()
