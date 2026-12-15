"""Release checks for direct workbook owners, expanded sets and official downloads."""
from collections import Counter
from pathlib import Path
import hashlib
import json
import sys
import unittest
from unittest.mock import patch

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[2]
SITE = ROOT / 'astraJLPT'
sys.path[:0] = [str(ROOT / 'pdf-render/web-tools'), str(ROOT / 'pdf-render/tools')]
import modern_public_output
import public_output
import source_links
from collection import ENTRIES
from package_paths import resource
from practice_pages import timing_references, timer_metadata, workbook_pages
from public_paths import publication, renderer_pdf, site_pdf
from question_data import read_page_data
from release_contract import checked_owner, contract, registered_workbooks, validate_workbooks
from unit_identity import canonical_unit, legacy_unit


SETS = {'N1_set_2011_2012': (69, {'reading-q003', 'reading-q024', 'reading-q025'}, 163),
        'N3_set_2011_2012': (72, {'vocab-q019', 'vocab-q023'}, 379)}


def reader(unit):
    return (SITE / 'papers' / (unit + '.html')).read_text('utf8')


class WorkbookRelease(unittest.TestCase):
    def test_roster_and_publication_identities(self):
        owners = contract()['owners']
        self.assertEqual(Counter(o['public_output']['class'] for o in owners.values()),
                         {'base': 68, 'workbook': 10, 'restored': 120, 'sample': 5})
        exports = {u['unit']: u for file in (ROOT / 'ai-ready-json').glob('*.json')
                   for u in json.loads(file.read_bytes())['units']}
        self.assertEqual(set(exports), set(owners))
        for unit, row in owners.items():
            self.assertEqual(exports[unit]['provenance']['collection_class'], row['public_output']['class'])
        books = registered_workbooks()
        for unit, book in books.items():
            with self.subTest(unit=unit):
                row = checked_owner(unit)
                public = row['public_output']
                kind = 'practice_set' if unit in SETS else 'workbook'
                for module in (modern_public_output, public_output):
                    classification = module.classify(unit, {}, list(books.values()), {})
                    self.assertEqual(classification, {k: public[k] for k in classification})
                self.assertEqual(publication(unit)['kind'], kind)
                self.assertEqual(public['publication']['kind'], kind)
                self.assertEqual(ENTRIES[unit]['release_pdf'], public['complete_path'])
                self.assertEqual(row['selection']['render_edition'], 'base')
                self.assertEqual(row['annotation_count'], 6 if unit == 'N2_workbook_2018' else 0)
                exported = exports[unit]
                self.assertEqual(exported['evidence_base'], 100 if unit in SETS else 0)
                identity = exported['provenance']['publication_identity']
                self.assertEqual(identity['kind'], kind)
                self.assertIsNone(identity['sitting'])
                self.assertEqual(identity['year'], 2011 if unit in SETS else book['publication_year'])
                if unit in SETS:
                    self.assertEqual(identity['contains_publication'], public['publication']['contains_publication'])
                    self.assertEqual(exported['uncertainty_index'], SETS[unit][2])
                else:
                    self.assertEqual(identity['id'], book['publication_id'])
                    self.assertNotIn('contains_publication', identity)

    def test_no_implicit_promotions_or_unverified_containment(self):
        books = registered_workbooks()
        unit = 'N1_set_2011_2012'
        for change in [{'publication_year': 2018}, {'relationship': 'authenticated_equality'},
                       {'publication_id': 'JLPT_WORKBOOK_2012_N3'}, {'source_review_status': 'pending'},
                       {'publication_scored_questions': 72}, {'mapping': {}}, {'content_unit': 'N1_12_2011'}]:
            record = {**books[unit], **change}
            with self.subTest(change=change), self.assertRaises(ValueError):
                public_output.classify(record['content_unit'], {}, [record], {})
        for candidates in ([], [books[unit], books[unit]]):
            with self.assertRaises(ValueError):
                public_output.classify(unit, {}, candidates, {})
        direct = dict(books['N2_workbook_2012'], relationship='contained_set')
        with self.assertRaises(ValueError):
            public_output.classify(direct['content_unit'], {}, [direct], {})
        with self.assertRaises(ValueError):
            validate_workbooks({**contract()['owners'], 'N1_12_2011': checked_owner(unit)})

    def test_frozen_maps_cover_all_scored_workbook_questions(self):
        for unit, (count, extras, _) in SETS.items():
            book = registered_workbooks()[unit]
            old = legacy_unit(unit)
            path = ROOT / 'editorial-json/private' / book['level'] / unit / 'audit_work' / f'publication_mapping_{old}.json'
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), book['mapping']['sha256'])
            mapping = json.loads(path.read_bytes())
            self.assertEqual(canonical_unit(mapping['content_unit']), unit)
            self.assertEqual(mapping['publication_id'], book['publication_id'])
            self.assertEqual(mapping['relationship'], 'contained_set')
            questions = read_page_data(reader(unit))['questions']
            keys = {q['id']: q['key'] for q in questions}
            self.assertEqual(len(questions), len(keys))
            rows = mapping['question_mappings']
            self.assertEqual(len(rows), count)
            self.assertEqual(len({r['source_item'] for r in rows}), count)
            mapped = {r['destination']['item_id'] for r in rows}
            self.assertEqual(len(mapped), count)
            self.assertEqual(keys.keys() - mapped, extras)
            self.assertCountEqual(mapping['owner_only_items'], extras)
            for item in rows:
                self.assertEqual(canonical_unit(item['destination']['unit']), unit)
                self.assertEqual(item['key'], keys[item['destination']['item_id']])

    def test_set_paths_aliases_and_reader_bindings(self):
        for unit in SETS:
            public = checked_owner(unit)['public_output']
            paper = read_page_data(reader(unit))['paper']
            self.assertEqual(paper['public_identity'], public)
            self.assertEqual(paper['storage_unit'], legacy_unit(unit))
            self.assertEqual(paper['content_kind'], 'practice_set')
            self.assertEqual(paper['publication']['id'], unit)
            self.assertIsNone(paper['publication']['sitting'])
            for mode, folder, suffix in [('regular', 'pdfs', ''), ('norubi', 'pdfs-norubi', '.norubi')]:
                filename = unit + '.workbook' + suffix + '.pdf'
                path = SITE / 'assets' / folder / filename
                self.assertEqual(SITE / site_pdf(legacy_unit(unit), mode), path)
                self.assertEqual(renderer_pdf(unit, public['complete_path'], mode),
                                 ('output/' if not suffix else 'outputnorubi/') + filename)
                for alias in (legacy_unit(unit), unit):
                    previous = f'astraJLPT/assets/{folder}/{alias}.pdf'
                    self.assertEqual(resource(previous), path)
                    self.assertFalse((ROOT / previous).exists())

    def test_sample_timer_references_are_stable(self):
        for unit in SETS:
            sample = unit[:2] + '_sample_2009'
            reference = {}
            for name in [sample, unit, unit[:2] + '_07_2010', unit[:2] + '_12_2011',
                         unit[:2] + '_07_2012'] + (['N1_12_2010'] if unit.startswith('N1') else []):
                markup = reader(name)
                reference[name] = read_page_data(markup)['paper']
            row = reference[sample]
            timing = timer_metadata(row)
            self.assertIn(unit, timing['reference_units'])
            self.assertEqual(timing, row['timer'])
            self.assertEqual(timing['reference_units'], timing_references(row, reference.values()))
            reference[unit]['content_kind'] = 'calendar'
            self.assertEqual(timing['reference_units'], timing_references(row, reference.values()))

    def test_principal_locations_and_hashes(self):
        assets = source_links.installed_principals()
        routes = Counter()
        for unit in registered_workbooks():
            target = source_links.principal_target(source_links.source_row(unit), assets)
            if unit in SETS:
                self.assertIsNone(target)
                link = source_links.repository_principal_url(assets[unit])
                self.assertIn('/blob/main/additional-assets/principals/', link)
                routes['repository'] += 1
            else:
                self.assertTrue((SITE / target).is_file())
                routes['multi' if target.startswith('sources/') else 'single'] += 1
            for asset in assets[unit]:
                if not asset['path'].endswith('.pdf'):
                    continue
                path = SITE / asset['path']
                if unit in SETS:
                    path = ROOT / 'additional-assets/principals' / path.name
                self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), asset['sha256'])
        self.assertEqual(routes, {'repository': 2, 'single': 3, 'multi': 5})

    def test_switch_rebuilds_all_and_only_workbook_links(self):
        self.assertEqual(workbook_pages(), {})
        for mode in (True, False):
            with patch.object(source_links, 'MIRROR_WORKBOOKS', mode):
                for unit, book in registered_workbooks().items():
                    tag = BeautifulSoup(source_links.official_link(unit), 'html.parser').a
                    folder = f"{book['publication_year']}/{book['level']}"
                    self.assertEqual(tag.text, 'Official Download ↗')
                    self.assertEqual(tag['href'], source_links.MIRROR_ROOT + '/' + folder if mode
                                     else 'https://www.jlpt.jp/samples/sampleindex.html')
                    self.assertEqual(tag.get('title'), source_links.MIRROR_TITLE if mode else None)
                for n in range(1, 6):
                    tag = BeautifulSoup(source_links.official_link(f'N{n}_sample_2009'), 'html.parser').a
                    self.assertEqual(tag['href'], 'https://www.jlpt.jp/samples/sample09.html')
                    self.assertNotIn('title', tag.attrs)
                self.assertEqual(source_links.official_link('N1_12_2011'), '')
        with patch.object(source_links, 'MIRROR_WORKBOOKS', not source_links.MIRROR_WORKBOOKS):
            changed = workbook_pages()
            self.assertEqual(Counter(Path(p).parent.name for p in changed), {'levels': 5, 'papers': 10, 'sources': 5})
            merged = b''.join(changed.values())
            self.assertEqual(merged.count(b'OfficialDownloads/' if source_links.MIRROR_WORKBOOKS else b'sampleindex.html'), 25)
            self.assertEqual(merged.count(b'PWNED'), 25 if source_links.MIRROR_WORKBOOKS else 0)


if __name__ == '__main__':
    unittest.main()
