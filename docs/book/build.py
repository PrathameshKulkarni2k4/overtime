#!/usr/bin/env python3
"""Build OVERTIME - the game design bible (PDF)."""
import sys, os, re, glob
from xml.sax.saxutils import escape

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from reportlab.lib.pagesizes import A4
from reportlab.lib.units import inch
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_JUSTIFY, TA_LEFT, TA_CENTER
from reportlab.platypus import (SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
                                PageBreak, ListFlowable, ListItem, KeepTogether, CondPageBreak)
from reportlab.platypus.tableofcontents import TableOfContents
from reportlab.pdfgen import canvas as rl_canvas

OUT = "/scratch/output/overtime-game-design-bible.pdf"

ACCENT = colors.HexColor("#A63A2B")
DARK = colors.HexColor("#1C2833")
TINT = colors.HexColor("#F5EDEA")
RULE = colors.HexColor("#D9C6C0")
GREY = colors.HexColor("#5A6672")

# ---------- styles ----------
h1 = ParagraphStyle("h1", fontName="Helvetica-Bold", fontSize=18, leading=22,
                    textColor=ACCENT, spaceBefore=4, spaceAfter=8, keepWithNext=1)
h2 = ParagraphStyle("h2", fontName="Helvetica-Bold", fontSize=12.5, leading=15,
                    textColor=DARK, spaceBefore=11, spaceAfter=4, keepWithNext=1)
body = ParagraphStyle("body", fontName="Helvetica", fontSize=10, leading=14.2,
                      textColor=colors.HexColor("#111417"), spaceAfter=6, alignment=TA_JUSTIFY)
bullet = ParagraphStyle("bullet", parent=body, fontSize=9.8, leading=13.2, spaceAfter=3)
quote = ParagraphStyle("quote", parent=body, fontName="Helvetica-Oblique", fontSize=10,
                       leading=14, textColor=DARK, leftIndent=18, rightIndent=18, spaceBefore=4,
                       spaceAfter=8, alignment=TA_LEFT)
cell = ParagraphStyle("cell", fontName="Helvetica", fontSize=8.6, leading=10.8,
                      textColor=colors.HexColor("#111417"))
cellb = ParagraphStyle("cellb", parent=cell, fontName="Helvetica-Bold")
cellh = ParagraphStyle("cellh", parent=cell, fontName="Helvetica-Bold", textColor=colors.white)
caption = ParagraphStyle("caption", fontName="Helvetica-Oblique", fontSize=8.2, leading=10,
                         textColor=GREY, spaceBefore=3, spaceAfter=10)
boxt = ParagraphStyle("boxt", fontName="Helvetica-Bold", fontSize=9.4, leading=12,
                      textColor=ACCENT, spaceAfter=2)
boxb = ParagraphStyle("boxb", fontName="Helvetica", fontSize=9.4, leading=12.6,
                      textColor=colors.HexColor("#111417"), alignment=TA_JUSTIFY)
partno = ParagraphStyle("partno", fontName="Helvetica-Bold", fontSize=11, leading=14,
                        textColor=ACCENT, alignment=TA_CENTER)
parttitle = ParagraphStyle("parttitle", fontName="Helvetica-Bold", fontSize=26, leading=31,
                           textColor=DARK, alignment=TA_CENTER)
partdesc = ParagraphStyle("partdesc", fontName="Helvetica", fontSize=11, leading=15,
                          textColor=GREY, alignment=TA_CENTER)
cover_title = ParagraphStyle("ctitle", fontName="Helvetica-Bold", fontSize=64, leading=68,
                             textColor=colors.white, alignment=TA_CENTER)
cover_sub = ParagraphStyle("csub", fontName="Helvetica", fontSize=15, leading=20,
                           textColor=colors.HexColor("#F0D9D2"), alignment=TA_CENTER)
cover_meta = ParagraphStyle("cmeta", fontName="Helvetica", fontSize=10, leading=15,
                            textColor=colors.HexColor("#8E9AA6"), alignment=TA_CENTER)


def esc(t: str) -> str:
    """Escape for Paragraph XML, then restore **bold**."""
    t = escape(t)
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    return t


def P(t, style=body):
    return Paragraph(esc(t), style)


def mk_table(head, rows, widths, cap=None):
    data = [[Paragraph(esc(h), cellh) for h in head]]
    for r in rows:
        data.append([Paragraph(esc(str(c)), cell) for c in r])
    t = Table(data, colWidths=[w * doc.width for w in widths], repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), ACCENT),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("BACKGROUND", (0, 1), (-1, -1), colors.white),
        ("TEXTCOLOR", (0, 1), (-1, -1), colors.HexColor("#111417")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F7F5F3")]),
        ("GRID", (0, 0), (-1, -1), 0.4, RULE),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 3.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
    ]))
    if cap:
        return [t, Paragraph(esc(cap), caption)]
    return [t, Spacer(1, 8)]


def mk_box(title, text):
    inner = [[Paragraph(esc(title), boxt)], [Paragraph(esc(text), boxb)]]
    t = Table(inner, colWidths=[doc.width - 2])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), TINT),
        ("LINEBEFORE", (0, 0), (0, -1), 3, ACCENT),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, 0), 7),
        ("BOTTOMPADDING", (0, -1), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, 0), 1),
    ]))
    return [Spacer(1, 3), t, Spacer(1, 10)]


def mk_part(no, title, desc):
    return [Spacer(1, 210), Paragraph(esc(no), partno), Spacer(1, 8),
            Paragraph(esc(title), parttitle), Spacer(1, 14), Paragraph(esc(desc), partdesc),
            PageBreak()]


def mk_cover():
    t = Table([[Paragraph("OVERTIME", cover_title)],
               [Paragraph("A Game Design Bible", cover_sub)],
               [Spacer(1, 26)],
               [Paragraph("Every system, room, number and scare in the night-shift "
                          "office horror game", cover_meta)],
               [Spacer(1, 150)],
               [Paragraph("Prathamesh Kulkarni", cover_meta)],
               [Paragraph("Version 1.0 &nbsp;&nbsp;|&nbsp;&nbsp; 31 December 2026", cover_meta)]],
              colWidths=[doc.width])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), DARK),
        ("TOPPADDING", (0, 0), (-1, 0), 150),
        ("BOTTOMPADDING", (0, -1), (-1, -1), 40),
        ("LEFTPADDING", (0, 0), (-1, -1), 24),
        ("RIGHTPADDING", (0, 0), (-1, -1), 24),
    ]))
    return [t, PageBreak()]


# ---------- document ----------
class Doc(SimpleDocTemplate):
    def afterFlowable(self, f):
        name = getattr(getattr(f, "style", None), "name", "")
        if name == "h1":
            self.notify("TOCEntry", (1, f.getPlainText(), self.page))
        elif name == "parttitle":
            self.notify("TOCEntry", (0, f.getPlainText(), self.page))


class NumberedCanvas(rl_canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._pages = []

    def showPage(self):
        self._pages.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        total = len(self._pages)
        for state in self._pages:
            self.__dict__.update(state)
            if self._pageNumber > 1:
                w, h = self._pagesize
                self.setFont("Helvetica", 7.5)
                self.setFillColor(GREY)
                self.drawString(doc.leftMargin, h - doc.topMargin + 12,
                                "OVERTIME  /  GAME DESIGN BIBLE")
                self.drawRightString(w - doc.rightMargin, h - doc.topMargin + 12, "v1.0")
                self.setStrokeColor(RULE)
                self.setLineWidth(0.5)
                self.line(doc.leftMargin, h - doc.topMargin + 8, w - doc.rightMargin, h - doc.topMargin + 8)
                self.line(doc.leftMargin, doc.bottomMargin - 16, w - doc.rightMargin, doc.bottomMargin - 16)
                self.drawRightString(w - doc.rightMargin, doc.bottomMargin - 28, f"Page {self._pageNumber} of {total}")
            super().showPage()
        super().save()


doc = Doc(OUT, pagesize=A4, leftMargin=0.95 * inch, rightMargin=0.95 * inch,
          topMargin=0.95 * inch, bottomMargin=0.95 * inch, title="OVERTIME — Game Design Bible",
          author="Prathamesh Kulkarni")

# ---------- load content ----------
ITEMS = []
paths = glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), "content", "c*.py"))
paths.sort(key=lambda p: int("".join(ch for ch in os.path.basename(p) if ch.isdigit()) or 0))
for path in paths:
    ns = {}
    with open(path) as fh:
        exec(fh.read(), ns)
    ITEMS.extend(ns["ITEMS"])

story = []
story += mk_cover()

toc = TableOfContents()
toc.levelStyles = [
    ParagraphStyle("toc0", fontName="Helvetica-Bold", fontSize=10.5, leading=16, textColor=ACCENT,
                   spaceBefore=8),
    ParagraphStyle("toc1", fontName="Helvetica", fontSize=9.4, leading=13.5, leftIndent=14,
                   textColor=colors.HexColor("#111417")),
]
story.append(Paragraph("Contents", ParagraphStyle("toch", fontName="Helvetica-Bold", fontSize=24,
                                                  leading=28, textColor=DARK, spaceAfter=12)))
story.append(toc)
story.append(PageBreak())

words = 0
for item in ITEMS:
    kind = item[0]
    if kind == "part":
        story += mk_part(item[1], item[2], item[3])
    elif kind == "h1":
        story.append(Paragraph(esc(item[1]), h1))
        words += len(item[1].split())
    elif kind == "h2":
        story.append(Paragraph(esc(item[1]), h2))
        words += len(item[1].split())
    elif kind == "p":
        story.append(P(item[1]))
        words += len(item[1].split())
    elif kind == "quote":
        story.append(Paragraph(esc(item[1]), quote))
        words += len(item[1].split())
    elif kind == "bullets":
        flow = ListFlowable([ListItem(Paragraph(esc(t), bullet)) for t in item[1]],
                            bulletType="bullet", leftIndent=14, bulletFontSize=7)
        story.append(flow)
        story.append(Spacer(1, 6))
        words += sum(len(t.split()) for t in item[1])
    elif kind == "numbers":
        flow = ListFlowable([ListItem(Paragraph(esc(t), bullet)) for t in item[1]],
                            bulletType="1", leftIndent=16, bulletFontSize=9)
        story.append(flow)
        story.append(Spacer(1, 6))
        words += sum(len(t.split()) for t in item[1])
    elif kind == "table":
        head, rows, widths = item[1], item[2], item[3]
        cap = item[4] if len(item) > 4 else None
        story.extend(mk_table(head, rows, widths, cap))
        words += sum(len(str(c).split()) for c in head) + sum(len(str(c).split()) for r in rows for c in r)
    elif kind == "box":
        story.extend(mk_box(item[1], item[2]))
        words += len((item[1] + " " + item[2]).split())
    elif kind == "space":
        story.append(Spacer(1, item[1]))
    elif kind == "pre":
        pre = ParagraphStyle("pre", fontName="Courier", fontSize=8.4, leading=10.4,
                             textColor=colors.HexColor("#1C2833"), backColor=colors.HexColor("#F5F2EF"),
                             borderPadding=6, spaceBefore=4, spaceAfter=10)
        story.append(Paragraph("<br/>".join(escape(l) for l in item[1]), pre))
    else:
        raise ValueError(f"unknown item {kind}")

doc.multiBuild(story, canvasmaker=NumberedCanvas)

# ---------- report ----------
import pdfplumber
with pdfplumber.open(OUT) as pdf:
    n, low, last = len(pdf.pages), [], 0.0
    for i, p in enumerate(pdf.pages, 1):
        top, bot = doc.topMargin, p.height - doc.bottomMargin
        bottoms = [o["bottom"] for o in p.extract_words() + p.images
                   if o["top"] >= top - 2 and o["bottom"] <= bot + 2]
        fill = (max(bottoms, default=top) - top) / (bot - top)
        txt = (p.extract_text() or "")[:300]
        skip = ("Contents" in txt) or ("GAME DESIGN BIBLE" in txt and "PART" in txt) or txt.count(" . ") > 5 or any(k in txt for k in ("What Overtime is, what the player does", "The rules the player learns", "Five floors, five tasks, every email", "The graphics bar, the render pipeline", "The code, the frame budget", "The night as the player lives it"))
        if 1 < i < n and fill < 0.5 and not skip:
            low.append(f"p{i} {fill:.0%}")
        last = fill
print(f"pages: {n} | words: {words} | words/page: {words // max(n, 1)}")
print(f"under half full: {', '.join(low) or 'none'} | last page {last:.0%}")
