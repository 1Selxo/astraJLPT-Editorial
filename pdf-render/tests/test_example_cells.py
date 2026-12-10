"""Ink clearances in the installed example strips, charts and ruled notices."""
from io import BytesIO
from pathlib import Path
import unittest

import fitz
from fontTools.cffLib import CFFFontSet
from fontTools.pens.boundsPen import BoundsPen

ASSETS = Path(__file__).resolve().parents[2] / 'astraJLPT/assets'


def rules(page):
    """Horizontal rule edges, including stroke width."""
    for draw in page.get_cdrawings():
        if draw['type'] != 's':
            continue
        half = draw['width'] / 2
        for item in draw['items']:
            if item[0] == 'l':
                a, b = item[1:]
                if abs(a[1] - b[1]) < .01:
                    yield fitz.Rect(min(a[0], b[0]), a[1]-half, max(a[0], b[0]), a[1]+half)


def marks(page, characters, rows=None):
    """The Japanese CID fonts here use 1000 units per em. PDF line boxes
    include unprinted space, so check the bounds of the embedded outlines."""
    fonts = {}
    for run in page.get_texttrace():
        for code, gid, (x, y), _ in run['chars']:
            if code < 0 or chr(code) not in characters or (rows and not rows[0] < y < rows[1]):
                continue
            name = run['font']
            if name not in fonts:
                # An embedded diagram can carry a separate subset of the same face.
                fonts[name] = []
                for ref, ext, _, face, *_ in page.get_fonts():
                    if ext == 'cid' and face.split('+')[-1] == name:
                        font = CFFFontSet()
                        font.decompile(BytesIO(page.parent.extract_font(ref)[3]), None)
                        fonts[name].append(font[font.fontNames[0]].CharStrings)
            pen = BoundsPen(None)
            key = f'cid{gid:05d}'
            next(subset[key] for subset in fonts[name] if key in subset).draw(pen)
            a, b, c, d = [v * run['size'] / 1000 for v in pen.bounds]
            yield chr(code), fitz.Rect(x+a, y-d, x+c, y-b)


class ExampleAndRuleSpacing(unittest.TestCase):
    def page(self, unit, number, edition):
        doc = fitz.open(ASSETS / edition / (unit + '.pdf'))
        self.addCleanup(doc.close)
        return doc[number-1]

    def strip_centers(self, page, width, height, text):
        top, bottom = sorted((r for r in rules(page) if abs(r.width-width) < .02),
                             key=lambda r: r.y0)
        self.assertAlmostEqual(bottom.y0-top.y1, height, delta=.01)
        middle = (top.y1+bottom.y0)/2
        label = [(c, b) for c, b in marks(page, '（例）れい')
                 if top.x0 < b.x0 < top.x0+50 and top.y1 < b.y1 < bottom.y0]
        self.assertEqual(''.join(c for c, b in label), text)
        ink = (min(b.y0 for c, b in label)+max(b.y1 for c, b in label))/2
        rings = [d for d in page.get_cdrawings() if d['items'][0][0] == 'c'
                 and top.x0 < d['rect'][0] < top.x1 and top.y1 < d['rect'][1] < bottom.y0]
        self.assertEqual(sorted(d['type'] for d in rings), ['f', 's', 's', 's'])
        centers = [(d['rect'][1]+d['rect'][3])/2 for d in rings]
        self.assertLess(max(centers)-min(centers), .002)
        return ink-middle, centers[0]-middle

    def test_modern_reading_centers_as_one_label_and_leaves_bubbles_fixed(self):
        for unit, number, width, height, oval, plain in [
                ('N3_12_2025', 11, 124.798, 21.54, .283, .192),
                ('N4_07_2021', 11, 121.52, 24.381, .489, .213),
                ('N4_2012.workbook', 2, 121.52, 24.381, .490, .214),
                ('N5_07_2023', 9, 123.164, 27.039, .593, .271)]:
            for edition in ('pdfs', 'pdfs-norubi'):
                with self.subTest(unit=unit, edition=edition):
                    ruby = edition == 'pdfs'
                    stem = unit+'.norubi' if not ruby and unit.endswith('.workbook') else unit
                    label, bubble = self.strip_centers(self.page(stem, number, edition),
                                                       width, height, '（れい例）' if ruby else '（例）')
                    self.assertAlmostEqual(label, 0 if ruby else plain, delta=.005)
                    self.assertAlmostEqual(bubble, oval, delta=.005)

    def test_tall_kana_strip_moves_all_five_cells_together(self):
        for unit, width, height, separation in [('N4_1990', 131.043, 33.913, .313),
                                                 ('N4_1991', 125.441, 31.508, .291),
                                                 ('N4_1999', 125.441, 31.508, .291)]:
            for edition in ('pdfs', 'pdfs-norubi'):
                with self.subTest(unit=unit, edition=edition):
                    label, bubble = self.strip_centers(self.page(unit, 2, edition),
                                                       width, height, '（れい）')
                    self.assertAlmostEqual((label+bubble)/2, 0, delta=.005)
                    self.assertAlmostEqual(bubble-label, separation, delta=.005)

    def test_shorter_historical_kana_strip_retains_its_baseline(self):
        for edition in ('pdfs', 'pdfs-norubi'):
            label, bubble = self.strip_centers(self.page('N4_2001', 2, edition),
                                               133.844, 28.574, '（れい）')
            self.assertAlmostEqual(label, .25, delta=.005)
            self.assertAlmostEqual(bubble, .574, delta=.005)

    def test_example_ink_is_centered_and_bubbles_keep_their_own_center(self):
        for unit in ('N3_1991', 'N3_2004', 'N3_2009'):
            for edition in ('pdfs', 'pdfs-norubi'):
                with self.subTest(unit=unit, edition=edition):
                    page = self.page(unit, 2, edition)
                    top, bottom = sorted((r for r in rules(page) if abs(r.width-134.58) < .02),
                                         key=lambda r: r.y0)
                    label = [(c, b) for c, b in marks(page, '（例）れい')
                             if top.x0 < b.x0 < top.x0+48 and top.y0 < b.y1 < bottom.y1]
                    self.assertEqual(''.join(c for c, b in label if c not in 'れい'), '（例）')
                    bubbles = [d['rect'] for d in page.get_cdrawings() if d['items'][0][0] == 'c'
                               and top.y1 < d['rect'][1] < bottom.y0]
                    self.assertEqual(len(bubbles), 4)
                    for _, t, _, b in bubbles:
                        self.assertLess(abs((t+b-top.y1-bottom.y0)/2), .35)
                    if edition == 'pdfs':
                        self.assertEqual(''.join(c for c, b in label), '（れい例）')
                        above = min(b.y0 for c, b in label)-top.y1
                        below = bottom.y0-max(b.y1 for c, b in label)
                        gap = (min(b.y0 for c, b in label if c in '（例）')
                               - max(b.y1 for c, b in label if c in 'れい'))
                        self.assertAlmostEqual(above, 1.764, delta=.02)
                        self.assertAlmostEqual(below, above, delta=.01)
                        self.assertAlmostEqual(gap, 1.589, delta=.02)
                    else:
                        self.assertEqual(len(label), 3)
                        self.assertAlmostEqual(bottom.y0-top.y1, 21.54, delta=.02)
                        self.assertAlmostEqual(min(b.y0 for c, b in label)-top.y1, 4.385, delta=.02)

    def test_survey_brackets_end_before_each_label(self):
        for unit, number in [('N1_1995', 21), ('N2_1995', 18)]:
            for edition in ('pdfs', 'pdfs-norubi'):
                page = self.page(unit, number, edition)
                labels = [b for c, b in marks(page, '男女') if 120 < b.x0 < 165 and b.height < 8]
                self.assertEqual(len(labels), 6)
                for b in labels:
                    arm, = [r for r in rules(page) if b.y0 < r.y0 < b.y1 and 0 < b.x0-r.x0 < 6]
                    self.assertGreater(b.x0-arm.x1, 1)

    def test_flowchart_caption_inside_frame(self):
        for edition in ('pdfs', 'pdfs-norubi'):
            page = self.page('N1_1999', 26, edition)
            title, = [b for c, b in marks(page, '図') if 365 < b.x0 < 390 and 520 < b.y0 < 535]
            frame, = [r for r in rules(page) if 520 < r.y0 < 530 and r.x0 < title.x0 < r.x1]
            self.assertAlmostEqual(title.y0-frame.y1, .80, delta=.02)

    def test_notice_rules_leave_space_on_both_sides(self):
        for unit, number, count in [('N1_07_2017', 13, 1), ('N3_07_2017', 25, 2)]:
            for edition in ('pdfs', 'pdfs-norubi'):
                page = self.page(unit, number, edition)
                bars = [r for r in rules(page) if 380 < r.width < 415 and 150 < r.y0 < 308]
                self.assertEqual(len(bars), count)
                for bar in bars:
                    glyphs = list(marks(page, '重要なお知らせ月水土（）すでに安見山北駅川上寺間',
                                        (bar.y0-5, bar.y1+18)))
                    above = [b.y1 for _, b in glyphs if bar.y0-13 < b.y0 < bar.y0]
                    below = [b.y0 for _, b in glyphs if bar.y1 < b.y0 < bar.y1+14]
                    self.assertGreater(bar.y0-max(above), .5)
                    self.assertGreater(min(below)-bar.y1, 2)
