"""Passage frames stay visible at reduced zoom and continue across page breaks."""
from pathlib import Path
import sys
import unittest
import fitz

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT/'pdf-render/tools'))
from public_paths import site_pdf


class GrammarPassageFrames(unittest.TestCase):
    def assert_frame_edges(self, page, expected, background=None):
        drawings = page.get_drawings()
        background = background or max((d for d in drawings if d['type'] == 'f' and d['fill'] == (1, 1, 1)),
                         key=lambda d: d['rect'].get_area())
        rect = background['rect']
        self.assertGreater(rect.width, page.rect.width / 2, 'Expected a passage-sized frame')
        edges = []
        for d in drawings:
            if (d['fill'] if d['type'] == 'f' else d['color']) != (0, 0, 0):
                continue
            b = d['rect']
            x, y = (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2
            if (b.width < 2 and min(abs(x - rect.x0), abs(x - rect.x1)) < 2
                    and abs(b.y0 - rect.y0) < 2 and abs(b.y1 - rect.y1) < 2):
                edges.append('left' if x < rect.x0 + 2 else 'right')
            elif b.width > rect.width - 2 and b.height < 2 and min(abs(y - rect.y0), abs(y - rect.y1)) < 2:
                edges.append('top' if y < rect.y0 + 2 else 'bottom')
            else:
                continue
            self.assertGreater(d['seqno'], background['seqno'],
                               'A later white fill can erase a thin border in PDF viewers')
        self.assertCountEqual(edges, expected)
        return rect

    def test_december_frames_paint_all_four_edges_after_the_background(self):
        # The restored N1 worked example moves the grammar passage one page.
        for unit,page,total in [('N1_12_2026',11,34),('N2_12_2026',12,32)]:
            for edition in ['pdfs','pdfs-norubi']:
                with self.subTest(unit=unit,edition=edition),fitz.open(ROOT/'astraJLPT/assets'/edition/(unit+'.pdf')) as doc:
                    self.assertEqual(len(doc),total)
                    self.assert_frame_edges(doc[page-1], ['left', 'right', 'top', 'bottom'])

    def test_earlier_frames_paint_left_edge_after_background_in_both_renditions(self):
        # Includes both thin strokes and filled rules, plus two boxes on one page.
        cases = [('N1_sample_2009', 8, 1), ('N1_set_2011_2012', 11, 1), ('N2_12_2010', 13, 1),
                 ('N3_set_2011_2012', 12, 1), ('N4_07_2021', 16, 1), ('N5_07_2024', 14, 2)]
        for unit, page, count in cases:
            for mode in ('regular', 'norubi'):
                with self.subTest(unit=unit, mode=mode), fitz.open(ROOT/'astraJLPT'/site_pdf(unit, mode)) as doc:
                    p = doc[page-1]
                    boxes = [d for d in p.get_drawings() if d['type'] == 'f' and d['fill'] == (1, 1, 1)
                             and d['rect'].width > p.rect.width / 2 and d['rect'].height > 100]
                    self.assertEqual(len(boxes), count)
                    for box in boxes:
                        self.assert_frame_edges(p, ['left', 'right', 'top', 'bottom'], box)

    def test_n1_continuations_align_and_close_on_the_second_page(self):
        for unit, page, total in [('N1_12_2019', 10, 31), ('N1_12_2020', 10, 30),
                                  ('N1_07_2022', 10, 30), ('N1_12_2024', 11, 32)]:
            for edition in ['pdfs', 'pdfs-norubi']:
                with self.subTest(unit=unit, edition=edition), fitz.open(ROOT/'astraJLPT/assets'/edition/(unit+'.pdf')) as doc:
                    self.assertEqual(len(doc), total)
                    start = self.assert_frame_edges(doc[page-1], ['left', 'right', 'top'])
                    end = self.assert_frame_edges(doc[page], ['left', 'right', 'bottom'])
                    self.assertAlmostEqual(start.x0, end.x0, delta=.1)
                    self.assertAlmostEqual(start.x1, end.x1, delta=.1)


if __name__=='__main__':unittest.main()
