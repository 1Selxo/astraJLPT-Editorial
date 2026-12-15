"""Collision policy and baseline checks against the installed written editions."""
from collections import defaultdict
from dataclasses import replace
from pathlib import Path
import sys
import unittest

import fitz

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'pdf-render/tools'))
from line_clearance import Glyph, SP, check_body_streams, preserve_page, target_pitch


class ClearancePolicy(unittest.TestCase):
    # Actual justified glyph offsets in the December 2025 N3 paragraph.
    font = str(ROOT / 'pdf-render/fonts/86e2572e8b69-1738155121_A-OTF-RyuminPr5-Regular.otf')
    circle = Glyph(2, ord('②'), 0, 647767, 472950, 7556, font)
    kana = Glyph(0, ord('い'), 148821, -725121, 342034, 845, font)
    normal = 1520435
    metrics = (normal, normal, 192249, 1026111, 2, 0)

    def test_only_competing_ink_expands_the_pair(self):
        self.assertEqual(target_pitch(self.metrics, [self.circle], [self.kana]), round(27 * SP))
        distant = replace(self.kana, x=round(15 * SP))
        self.assertEqual(target_pitch(self.metrics, [self.circle], [distant]), self.normal)
        self.assertEqual(target_pitch(self.metrics, [self.circle], []), self.normal)
        # Two simultaneous conflicts take the largest required pitch once.
        self.assertEqual(target_pitch(self.metrics, [self.circle] * 2, [self.kana]), round(27 * SP))

    def test_only_automatic_note_depth_can_be_reclaimed(self):
        original = 1652582
        note = Glyph(1, ord('注'), 0, 511748, 409890, 2987, self.font)
        distant = replace(self.kana, x=round(20 * SP))
        metrics = (self.normal, original, 560935, 1026111, 1, 560935)
        self.assertEqual(target_pitch(metrics, [note], [distant]), self.normal)
        adjacent = replace(self.kana, code=ord('し'), gid=864, x=240381)
        self.assertEqual(target_pitch(metrics, [note], [adjacent]), original)
        self.assertEqual(target_pitch(metrics, [note, replace(self.circle, role=3)], [distant]), original)
        self.assertEqual(target_pitch((*metrics[:-1], 0), [note], [distant]), original)

    def test_restore_cross_page_pair_first_and_do_not_retry_held_pairs(self):
        before, after = ['ab', 'cd'], ['abc', 'd']
        reductions = {1: ['inside'], 2: ['across']}
        printed = {1: ['inside', 'across']}
        held = set()
        self.assertTrue(preserve_page(before, after, reductions, printed, held))
        self.assertEqual(held, {'across'})
        self.assertTrue(preserve_page(before, after, reductions, printed, held))
        self.assertEqual(held, {'inside', 'across'})
        self.assertFalse(preserve_page(before, after, reductions, printed, held))
        self.assertFalse(preserve_page(before, before, reductions, printed, set()))
        self.assertFalse(preserve_page(after, before, reductions, printed, set()))


class PublishedSpacing(unittest.TestCase):
    def test_approved_adjusted_pagination_matches_every_n2_2006_body_page(self):
        from release_contract import contract
        approved = contract()['owners']['N2_2006']['clearance_body_sha256']
        self.assertEqual(set(approved), {'regular'})
        with fitz.open(ROOT/'astraJLPT/assets/pdfs/N2_2006.pdf') as doc:
            # Physical pages 1 and 10 are the two booklet covers.
            self.assertEqual(len(doc), 28)
            pages = [p for p in doc if p.number not in (0, 9)]
            check_body_streams(pages, approved['regular'])
            self.assertIn('さて、昼寝をたっぷりとると', doc[10].get_text())
            self.assertNotIn('さて、昼寝をたっぷりとると', doc[11].get_text())
            pages[8], pages[9] = pages[9], pages[8]
            with self.assertRaisesRegex(ValueError, 'approved page streams'):
                check_body_streams(pages, approved['regular'])

    def page(self, paper, number, folder='pdfs'):
        doc = fitz.open(ROOT / 'astraJLPT/assets' / folder / (paper + '.pdf'))
        self.addCleanup(doc.close)
        page = doc[number - 1]
        self.glyphs = [(chr(code), x, y, run['size']) for run in page.get_texttrace()
                       for code, _, (x, y), _ in run['chars'] if 0 < code <= 0x10ffff]
        body = defaultdict(list)
        for c, x, y, size in self.glyphs:
            if size > 9 and not c.isspace():
                body[round(y, 2)].append((x, c))
        self.lines = {y: ''.join(c for _, c in sorted(row)) for y, row in body.items()}
        return page

    def pitch(self, first, second, expected):
        a, = [y for y, text in self.lines.items() if first in text]
        b, = [y for y, text in self.lines.items() if second in text]
        self.assertAlmostEqual(b - a, expected, delta=.025)

    def test_circled_anchors_and_explicit_clearance(self):
        for paper, page, label, x, expected in [
            ('N3_12_2025', 19, '②', 360.08, 27),
            ('N1_12_2009', 17, '②', 327.42, 27),
            ('N1_2004', 19, '②', 112.02, 27),
            ('N1_1992', 15, '①', 224.65, 27),
            ('N2_1999', 13, '①', 130.19, 27),
            ('N3_07_2025', 18, '②', 180.18, 29.43),
        ]:
            with self.subTest(paper=paper):
                self.page(paper, page)
                (anchor, y), = [(cx, cy) for c, cx, cy, f in self.glyphs if c == label and f < 8]
                self.assertAlmostEqual(anchor, x, delta=.025)
                above = max(t for t in self.lines if t < y)
                below = min(t for t in self.lines if t > y)
                self.assertAlmostEqual(below - above, expected, delta=.025)

    def test_shared_underline_and_glossary_clearance(self):
        for folder in ('pdfs', 'pdfs-norubi'):
            for paper, x in [('N1_2004', 458.08), ('N1_2003', 272.33)]:
                with self.subTest(paper=paper, folder=folder):
                    page = self.page(paper, 11, folder)
                    y, = [y for c, cx, y, f in self.glyphs if c == '注' and f < 7 and abs(cx - x) < .02]
                    stroke, = [(a, b, d['width']) for d in page.get_cdrawings() if d['type'] == 's'
                               for kind, a, b, *rest in d['items'] if kind == 'l'
                               and a[0] < x < b[0] and 0 < y - a[1] < 10]
                    a, b, width = stroke
                    self.assertAlmostEqual(y - a[1] - width / 2, 6.48, delta=.025)
                    if paper == 'N1_2004':
                        self.assertAlmostEqual(a[0], 397.903, delta=.02)
                        self.assertAlmostEqual(b[0], 522.919, delta=.02)

    def test_vertical_inset(self):
        for folder in ('pdfs', 'pdfs-norubi'):
            page = self.page('N1_1999', 26, folder)
            refs = [(x, y) for c, x, y, f in self.glyphs if c == '②' and f < 8]
            self.assertEqual(len(refs), 2)
            for x, y in refs:
                rule, = [d for d in page.get_cdrawings() if d['type'] == 's'
                         and 0 < x - d['rect'][0] < 3 and d['rect'][1] < y < d['rect'][3]]
                self.assertGreater(x - rule['rect'][0] - rule['width']/2, .5)
            notes = [x for c, x, y, f in self.glyphs if c == '注' and f < 7 and 460 < y < 465]
            self.assertEqual(len(notes), 1)
            self.assertAlmostEqual(notes[0], 323.26, delta=.025)

    def test_bracket_and_component_transitions(self):
        for folder in ('pdfs', 'pdfs-norubi'):
            for paper, page, first, second, gap in [
                ('N2_1992', 13, 'タタミは暮らし', '最近では、タタミ', 26.90),
                ('N2_1994', 13, 'に行われたケーラー', 'チンパンジーの手', 23.11),
                ('N2_1995', 13, '場してきます', 'それでは、その中', 23.11),
                ('N2_1996', 13, 'マ数字には', '右回りにしろ', 23.11),
                ('N2_1996', 13, 'ほとんどの人がクジラ', '時計はたんに', 23.11),
                ('N1_1997', 25, 'どこかに入る文', '新しくスペイン語', 31.08),
                ('N2_1997', 21, 'どこかに入る文', '七年ぶり', 40.05),
                ('N2_1997', 21, '七年ぶり', '入学式後', 23.11),
                ('N3_2001', 19, 'かしこまりました', 'おかあさん、ただいま', 36.08),
            ]:
                with self.subTest(paper=paper, folder=folder, first=first):
                    self.page(paper, page, folder)
                    self.pitch(first, second, gap)

    def test_neighboring_notes_have_independent_reserves(self):
        self.page('N2_07_2009', 14)
        self.pitch('人と同じでなくても', 'の生徒がいれば', 23.11)
        self.pitch('の生徒がいれば', 'いい、投げ出さず', 25.12)


if __name__ == '__main__':
    unittest.main()
