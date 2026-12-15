"""The Q45 reference must sit beside the vertical text in both editions."""
from pathlib import Path
import unittest

import fitz

ROOT = Path(__file__).resolve().parents[2]


class DecemberTategaki(unittest.TestCase):
    def test_reference_clears_the_vertical_glyphs(self):
        phrase = '極めて興味深い現象である'
        for edition in ('pdfs', 'pdfs-norubi'):
            path = ROOT / 'astraJLPT/assets' / edition / 'N1_12_2026.pdf'
            with self.subTest(edition=edition), fitz.open(path) as doc:
                page, = [p for p in doc if p.search_for(phrase + 'のは何か')]
                stem, = page.search_for(phrase)
                note, = page.search_for('対極：ここでは、反対側')
                self.assertLess(note.y1, stem.y0)
                # LuaTeX positions each upright glyph separately. The closing
                # phrase occupies the leftmost column above the definition.
                spans = [s for b in page.get_text('dict')['blocks'] for line in b.get('lines', [])
                         for s in line['spans'] if len(s['text']) == 1 and s['bbox'][3] < note.y0]
                left = min(s['origin'][0] for s in spans if s['text'] == '極')
                column = sorted((s for s in spans if abs(s['origin'][0] - left) < .5),
                                key=lambda s: s['origin'][1])
                text = ''.join(s['text'] for s in column)
                start = text.index(phrase)
                glyphs = column[start:start + len(phrase)]
                em = glyphs[0]['size']
                right = max(s['bbox'][2] for s in glyphs)
                rules = [d['rect'] for d in page.get_drawings()
                         if d['rect'].width < 1 and abs(d['rect'].height - len(phrase) * em) < em]
                rule, = rules
                self.assertGreater(rule.x0, right)
                self.assertLess(rule.x0, right + .5 * em)
                self.assertLess(abs(rule.y0 - glyphs[0]['bbox'][1]), .5 * em)
                self.assertLess(abs(rule.y1 - glyphs[-1]['bbox'][3]), .5 * em)
