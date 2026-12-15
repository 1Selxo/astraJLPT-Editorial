"""Check the translation boundary and the review builder without a browser."""
from pathlib import Path
import html
import json
import re
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
LOCALE = ROOT / 'astraJLPT/locale'
sys.path[:0] = [str(ROOT / 'pdf-render/web-tools'), str(ROOT / 'pdf-render/tools')]
from review_ui import registers


def read_dictionary(path):
    def unique(pairs):
        values = {}
        for key, value in pairs:
            if key in values:
                raise ValueError(f'{path}: duplicate key {key}')
            if not isinstance(value, str) or not value.strip() or "[DON'T TRANSLATE]" in value:
                raise ValueError(f'{path}: invalid value for {key}')
            values[key] = value
        return values

    values = json.loads(path.read_bytes().decode('utf-8'), object_pairs_hook=unique)
    if not isinstance(values, dict) or not values:
        raise ValueError(f'{path}: expected a dictionary of messages')
    return values


class LocaleTest(unittest.TestCase):
    def test_english_scope(self):
        en = read_dictionary(LOCALE / 'en.json')
        fixed = read_dictionary(LOCALE / 'internal/english-only.json')
        self.assertFalse(en.keys() & fixed.keys())
        self.assertFalse(any(key.startswith('review.') for key in en))
        self.assertEqual(fixed['catalog.cardArt'], '{level} hanafuda')
        for key in ('catalog.rubi', 'catalog.kanjiCoverage', 'settings.reading.rubi',
                    'reader.reviewCount', 'settings.browser.principalDifferencesAndEditorialCasesAre'):
            self.assertIn(key, fixed)
        for key in ('catalog.rubiHint', 'catalog.kanjiHint', 'catalog.restoredHint',
                    'catalog.officialMirrorHint', 'reader.review', 'catalog.cases'):
            self.assertIn(key, en)

    def test_translations(self):
        en = read_dictionary(LOCALE / 'en.json')
        tokens = re.compile(r'\{\w+\}|[{}]|SHIFT\+CLICK|ALT\+SHIFT\+D|astraJLPT|来年')
        for path in LOCALE.glob('*.json'):
            if path.name == 'en.json':
                continue
            with self.subTest(language=path.stem):
                messages = read_dictionary(path)
                # Partial contributions can omit keys, but cannot override English-only text.
                self.assertEqual(messages.keys() - en.keys(), set())
                for key, text in messages.items():
                    self.assertCountEqual(tokens.findall(text), tokens.findall(en[key]), key)
                    if key in ('catalog.restored', 'reader.noRubi', 'reader.tabTitleNoRubi'):
                        self.assertIn('rubi', text, key)
                    if key == 'export.beforePreview':
                        self.assertTrue(text.endswith('→ { … }'), key)
                    if key == 'export.afterPreview':
                        self.assertTrue(text.startswith('{ … } →'), key)

    def test_review_coverage_notes(self):
        fixed = read_dictionary(LOCALE / 'internal/english-only.json')
        for unit in ('N1_2002', 'N3_2000', 'N3_2002'):
            with self.subTest(unit=unit):
                markup, _ = registers({'unit': unit, 'document': {'sections': []}},
                                      {'unresolved_cases': [{'case_id': 'test'}]}, 'source.pdf', str)
                if unit == 'N3_2002':  # This paper has only a learner-facing notice.
                    self.assertNotIn('class="coverage-notice"', markup)
                else:
                    text = html.escape(fixed['review.paperNote.' + unit])
                    self.assertIn(f'<p class="coverage-notice">{text}</p>', markup)


if __name__ == '__main__':
    unittest.main()
