"""Selected rebuilding is read-only until validated installation and stays scoped."""
from pathlib import Path
import copy,io,json,sys,tempfile,unittest
from contextlib import redirect_stdout
from unittest.mock import patch
from bs4 import BeautifulSoup
ROOT=Path(__file__).resolve().parents[2]
sys.path[:0]=[str(ROOT/'pdf-render/web-tools'),str(ROOT/'pdf-render/tools')]
import rebuild
from font_profiles import installed_profile
from question_data import PAGE_DATA, read_page_data
from llm_paper import export_sections

UNITS=('N3_07_2025','N3_12_2023','N3_12_2024','N3_12_2025',
       'N4_sample_2009','N5_sample_2009','N4_07_2025','N4_12_2024',
       'N4_12_2025','N5_07_2025','N5_12_2025')

class ScopedRebuild(unittest.TestCase):
    def test_review_links_require_the_complete_published_image(self):
        import base64,hashlib
        from review_ui import link_evidence_images
        data=bytes(range(128))
        literal='data:image/png;base64,'+base64.b64encode(data).decode()
        digest=hashlib.sha256(data).hexdigest()
        with tempfile.TemporaryDirectory() as folder:
            directory=Path(folder);path=directory/(digest[:20]+'.png')
            text='&lt;img src=&quot;'+literal+'&quot;&gt;'
            self.assertEqual(link_evidence_images(text,directory),text)
            path.write_bytes(data[:-1])
            self.assertEqual(link_evidence_images(text,directory),text)
            path.write_bytes(data)
            expected=f'<a href="../assets/illustrations/{path.name}">image SHA-256 {digest}</a>'
            self.assertEqual(link_evidence_images(text,directory),text.replace(literal,expected))
            self.assertEqual(link_evidence_images(literal.replace('image/png','image/jpeg'),directory),expected)
            for invalid in (literal[:-16],literal+'%bad',literal+'A'):
                self.assertEqual(link_evidence_images(invalid,directory),invalid)

    def test_citations_require_matching_evidence(self):
        from review_ui import evidence_label
        links={'default':'principal.pdf','print':'principal.pdf','good':'reading.pdf'}
        item={'source_label':'A & B','physical_pages':[26],'witness_id':'print','sha256':'other'}
        self.assertEqual(evidence_label(item,links),'A &amp; B · physical page 26')
        self.assertEqual(evidence_label({'source_label':'Report'},links),'Report')
        item['sha256']='good'
        self.assertIn('href="reading.pdf#page=26"',evidence_label(item,links))
        item['availability']='reference_only'
        self.assertEqual(evidence_label(item,links),'A &amp; B · physical page 26')

    def test_review_evidence_keeps_its_own_labels_and_links(self):
        from review_ui import registers
        row={'case_id':'test','status':'unresolved','rationale':'Conflicting witnesses','field':'stem',
             'evidence':[{'source_label':'Print','witness_id':'print','physical_pages':[3]},
                         {'source_label':'Index','availability':'reference_only','physical_pages':[2,4]},
                         {'source_label':'Archive','url':'https://example.org/archive'}]}
        markup,_=registers({'unit':'N1_07_2014','document':{'sections':[]}},
                           {'unresolved_cases':[row]},'principal.pdf',str,{'print':'print.pdf'})
        record=BeautifulSoup(markup,'html.parser').select_one('.review-record')
        self.assertEqual(record.select_one('.review-label').get_text(),'Unresolved · stem · ')
        evidence=record.select('.evidence-list li')
        self.assertEqual([(a.text,a['href']) for a in record.select('.evidence-list a')],
                         [('Print','print.pdf#page=3'),('Archive','https://example.org/archive')])
        self.assertIn('Index · physical pages 2, 4',evidence[1].get_text())
        self.assertIn('<pre>{\n  "case_id": "test",', markup)
        self.assertEqual(json.loads(record.select_one('details pre').get_text()), row)

    def test_build_reports_paper_and_question_for_invalid_editorial_key(self):
        unit = 'N5_sample_2009'
        question = {'id': 'vocab-q001', 'stem': '問', 'options': ['a', 'b', 'c', 'd']}
        for change in ({}, {'key': None}, {'key': 0}, {'key': 5}, {'key': True},
                       {'key': 1.0}, {'key': '1'}, {'key': 4, 'options': ['a', 'b', 'c']}):
            with self.subTest(change=change), patch('current_editorial.editorial_path') as source:
                source.return_value.read_bytes.return_value = json.dumps({'sections': [{'items': [question | change]}]}).encode()
                with self.assertRaisesRegex(ValueError, unit + '/vocab-q001: invalid answer key'):
                    rebuild.prepare([unit])

    def test_reader_and_clipboard_validate_playable_keys_and_keep_worked_examples(self):
        unit = 'N5_sample_2009'
        examples = [{'id': 'e1', 'type': 'example', 'content': '例'},
                    {'id': 'e2', 'type': 'example', 'content': '例', 'options': ['a', 'b'], 'key': 2}]
        question = {'id': 'q1', 'stem': '問', 'options': ['a', 'b', 'c', 'd'], 'key': 4}
        document = {'sections': [{'id': 's1', 'heading': '', 'items': [*examples, question]}],
                    'layout': {'sections': {'s1': {'task': 'vocabulary'}},
                               'items': {'e1': {}, 'e2': {}, 'q1': {'printed_label': {'value': 1}}}}}
        with patch('current_editorial.editorial_path') as source:
            source.return_value.read_bytes.return_value = json.dumps(document).encode()
            group = export_sections(unit, [{'id': 'q1', 'key': 4}])[0]['groups'][0]
            self.assertEqual(group['context'], examples)
            self.assertEqual([(row['id'], row['key']) for row in group['questions']], [('q1', 4)])
            bad = [{'id': 'q1', 'key': True}]
            with self.assertRaisesRegex(ValueError, unit + '/q1: invalid answer key'):
                export_sections(unit, bad)
            data = json.dumps({'paper': {'unit': unit}, 'questions': bad})
            with self.assertRaisesRegex(ValueError, unit + '/q1: invalid answer key'):
                read_page_data(f'<script id="page-data">{data}</script>')

    def test_visual_furniture_is_counted_once_but_authored_changes_fail(self):
        old=BeautifulSoup('<p>[19]から[22]</p>','html.parser')
        new=BeautifulSoup('<p><span class="source-literal sr-only">[19]</span><span class="visual-only">19</span>から<span class="source-literal sr-only">[22]</span><span class="visual-only">22</span></p>','html.parser')
        self.assertEqual(rebuild.content(old),rebuild.content(new))
        new.select_one('.source-literal').string='[18]'
        self.assertNotEqual(rebuild.content(old),rebuild.content(new))

    def test_long_reader_keeps_void_controls_and_their_labels_as_siblings(self):
        controls=''.join(f'<div><input id="answer-{i}" type="radio"/><label for="answer-{i}">'+('answer text '*40)+'</label></div>' for i in range(500))
        markup='<html><head></head><body>'+controls+'</body></html>'
        soup=rebuild.parse_html(markup)
        self.assertEqual(len(soup.select('input + label')),500)
        self.assertTrue(all(not node.contents for node in soup.select('input')))
        self.assertEqual(soup.get_text(),('answer text '*40)*500)
        self.assertEqual(str(rebuild.parse_html(str(soup))),str(soup))

    def test_complete_selected_batch_has_no_writes_or_unrelated_outputs(self):
        allowed={rebuild.html_path(unit) for unit in UNITS}
        allowed|={'assets/fonts-f4eee5aa5250fb09.css','assets/fonts-8f5b8b92d80fa170.css'}
        with patch.object(Path,'write_bytes',side_effect=AssertionError('Unexpected write')),patch.object(Path,'write_text',side_effect=AssertionError('Unexpected write')),redirect_stdout(io.StringIO()):
            outputs,results=rebuild.prepare(UNITS)
        self.assertEqual(len(results),len(UNITS))
        self.assertLessEqual(set(outputs),allowed)
        for unit in UNITS:
            name=rebuild.html_path(unit)
            markup=outputs[name] if name in outputs else (rebuild.web.SITE/name).read_bytes()
            paper=json.loads(PAGE_DATA.search(markup.decode())[2])['paper']
            for variant,field in [('regular','release_sha256'),('norubi','norubi_pdf_sha256')]:
                self.assertEqual(paper[field],rebuild.web.sha(rebuild.web.SITE/rebuild.site_pdf(unit,variant)),name)

    def test_reviewed_n2_workbook_rebuilds_one_reader_without_writes(self):
        with patch.object(Path,'write_bytes',side_effect=AssertionError('Unexpected write')),patch.object(Path,'write_text',side_effect=AssertionError('Unexpected write')),redirect_stdout(io.StringIO()):
            outputs,results=rebuild.prepare(['N2_workbook_2018'])
        self.assertEqual([r['unit'] for r in results],['N2_workbook_2018'])
        self.assertLessEqual(set(outputs),{'papers/N2_workbook_2018.html','assets/fonts-ee4ad3289fbbce9b.css'})
        self.assertNotIn('assets/fonts-ee4ad3289fbbce9b.css',set(outputs))

    def test_late_validation_failure_does_not_write_an_earlier_unit(self):
        compose=rebuild.web.compose
        def changed(unit):
            m=compose(unit)
            if unit=='N5_sample_2009':m['style']['section_styles']['reading-b002']['content_sha256']='0'*64
            return m
        with patch.object(rebuild.web,'compose',side_effect=changed),patch.object(Path,'write_bytes',side_effect=AssertionError('Unexpected write')),patch.object(Path,'write_text',side_effect=AssertionError('Unexpected write')),redirect_stdout(io.StringIO()):
            with self.assertRaisesRegex(ValueError,'Stale semantic section'):
                rebuild.prepare(['N4_sample_2009','N5_sample_2009'])

    def test_failed_install_restores_existing_files_and_removes_new_files(self):
        work=ROOT/'pdf-render/work';work.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=work) as folder:
            site=Path(folder);(site/'first').write_bytes(b'original');(site/'last').write_bytes(b'old')
            writer=Path.write_bytes;failed=False
            def fail_once(path,data):
                nonlocal failed
                if path.name=='last' and not failed:failed=True;raise OSError('simulated write failure')
                return writer(path,data)
            with patch.object(rebuild.web,'SITE',site),patch.object(Path,'write_bytes',fail_once):
                with self.assertRaises(OSError):rebuild.install({'first':b'changed','new':b'new','last':b'changed'})
            self.assertEqual((site/'first').read_bytes(),b'original')
            self.assertEqual((site/'last').read_bytes(),b'old')
            self.assertFalse((site/'new').exists())

    def test_missing_selector_glyphs_rejected_without_resubsetting(self):
        m=rebuild.web.compose('N4_sample_2009')
        with patch('font_profiles.TTFont') as font:
            font.return_value.__enter__.return_value.getBestCmap.return_value={}
            with self.assertRaisesRegex(ValueError,'lacks required glyphs'):
                installed_profile(m,ROOT/'astraJLPT')

if __name__=='__main__':unittest.main()
