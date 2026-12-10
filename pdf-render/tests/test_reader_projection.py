"""Reader projections must follow the authored artwork and reference bindings."""
from pathlib import Path
import re
import json
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT/'pdf-render/web-tools'), str(ROOT/'pdf-render/tools')]
import rebuild
from native_svg import Vector
from passage_html import present_annotations


class PassageReferences(unittest.TestCase):
    def test_prefix_binds_exact_adjacent_phrase_only(self):
        source = '<p>①<u>引用</u>と① <u><span><ruby>奇妙<rt>きみょう</rt></ruby></span>な話</u></p>'
        soup = rebuild.parse_html(source)
        before = soup.get_text()
        binding = {'label':'①','text':'奇妙な話','clearance_below_pt':3}
        present_annotations(soup, horizontal=True, references=[binding])
        self.assertEqual(soup.get_text(), before)
        self.assertEqual(soup.u.previous_sibling, '①')
        self.assertEqual(soup.select_one('u:last-child').previous_sibling, ' ')
        self.assertEqual(soup.ruby.get_text(), '奇妙')
        self.assertEqual(soup.rt.string, 'きみょう')
        mark = soup.select_one('u .passage-marker[aria-hidden=true] > .reference-label')
        self.assertEqual(mark['data-label'], '①')
        self.assertIn('3', mark['style'])
        for bad in [source*2, source.replace('奇妙','別')]:
            with self.assertRaises(ValueError):
                present_annotations(rebuild.parse_html(bad), horizontal=True, references=[binding])

    def test_installed_bound_markers_and_quoted_question(self):
        counts = {}
        reserved = owners = 0
        for path in (ROOT/'editorial-json').glob('N*/*/editorial_*.json'):
            raw = path.read_text('utf8')
            if '"underline_references"' not in raw:
                continue
            doc = json.loads(raw)
            bindings = doc['render_overrides']['underline_references']
            owners += 1
            page = rebuild.parse_html((ROOT/'astraJLPT/papers'/f"{doc['unit']}.html").read_text('utf8'))
            for bid, group in bindings.items():
                block = page.find(id=bid)
                for row in group['markers']:
                    label = row['label']
                    kind = row.get('source_placement','prefix')
                    counts[kind] = counts.get(kind,0)+1
                    marks = block.select(f'u .reference-label[data-label="{label}"]')
                    self.assertEqual(len(marks), 1, (path, bid, label))
                    mark = marks[0]
                    if kind == 'prefix':
                        literal = mark.find_parent('u').find_previous_sibling()
                        self.assertIn('sr-only', literal['class'])
                        self.assertEqual(literal.text, label)
                    if 'clearance_below_pt' in row:
                        reserved += 1
                        self.assertIn(f"var(--point) * {row['clearance_below_pt']}", mark['style'])
            if doc['unit'] == 'N3_12_2025':
                stem = page.select_one('#reading-q006 .question-content')
                self.assertIn('②', stem.get_text())
                self.assertIsNone(stem.select_one('.reference-label'))
        self.assertEqual((owners, reserved), (17,7))
        self.assertEqual(counts, {'prefix':34, 'css_below':17, 'css_column':2})


class VectorProjection(unittest.TestCase):
    def test_notice_rules_and_decorative_arch_are_bound(self):
        for unit, count in [('N1_07_2017',1), ('N3_07_2017',2), ('N5_12_2025',0)]:
            with self.subTest(unit=unit):
                page = rebuild.parse_html((ROOT/'astraJLPT/papers'/f'{unit}.html').read_text('utf8'))
                if count:
                    titles = page.select('.notice-heading-rule')
                    self.assertEqual(len(titles), count)
                    for node in titles:
                        self.assertIn('border-bottom', node.get('style',''))
                else:
                    self.assertEqual(page.select_one('.notice-arch').text, 'ようふくの やまもと')

    def test_named_edges_respect_anchor_and_padding(self):
        v = Vector('', {}, 'example')
        with patch.object(v, 'widths', return_value=22):
            v.node('(right)at(100,10){A}', {'anchor':'east', 'inner sep':'1pt'})
            v.node('(mid)at(100,10){B}', {})
            v.node('(top)at(10,20){C}', {'anchor':'north west'})
        self.assertEqual(v.coordinate('right.west'), (76,10))
        self.assertEqual(v.coordinate('right.east'), (100,10))
        self.assertEqual(v.coordinate('[xshift=-2pt]right.west'), (74,10))
        self.assertEqual(v.coordinate('mid.west'), (89,10))
        self.assertEqual(v.coordinate('top.north'), (21,20))
        with self.assertRaises(ValueError):
            v.coordinate('[xshift=bogus]right.west')

    def test_measured_survey_arms_and_flow_caption(self):
        for unit, question in [('N1_1995','reading-q019'), ('N2_1995','reading-q018'),
                               ('N1_1999','reading-b008')]:
            with self.subTest(unit=unit):
                # Exercise the native generators independently of the installed
                # artwork. A no-op dry run cannot certify the shipped vectors.
                _, checks = rebuild.prepare([unit])
                self.assertEqual([(r['unit'],r['status']) for r in checks], [(unit,'pass')])
                name = f'papers/{unit}.html'
                html = (ROOT/'astraJLPT'/name).read_bytes()
                block = rebuild.parse_html(html.decode()).find(id=question)
                if unit == 'N1_1999':
                    title = next(g for g in block.select('svg g') if g.get_text() == '図2-1')
                    self.assertIn('translate(90 98)', title['transform'])
                    continue
                chart = block.select_one('svg.native-artwork')
                arms = [p['d'] for p in chart.select('path[d]') if ' L45,' in p['d']]
                self.assertEqual(len(arms), 3)
                for j, y in enumerate(range(134, 415, 56)):
                    label = chart.find('g', transform=f'translate(146 {y}) scale(1 1)')
                    self.assertTrue(label.get_text().startswith(['女性','男性'][j % 2]))
                    end = arms[j//2].split()[0 if j%2 == 0 else -1]
                    x, row = map(float, end[1:].split(','))
                    self.assertEqual(row, y)
                    self.assertGreater(x, 45)
                    self.assertAlmostEqual(146 + float(label.find('text')['x']) - x, 2, places=3)
                values = [v.get_text() for v in chart.select('text') if re.fullmatch(r'\d+\.\d', v.get_text())]
                self.assertEqual(len(values), 36)
                self.assertEqual([values[4], values[-2]], ['0.6' if unit=='N1_1995' else '0.5']*2)
