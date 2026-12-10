"""Checks for native word boundaries and HTML passage typography."""
from pathlib import Path
import sys
import unittest

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'pdf-render/web-tools'), str(ROOT / 'pdf-render/tools')]
from richtex import unbox_adjacent_commas
from semantic_html import paired_frames, wrap_tail
from tex_html import render_heading


class PassageTypography(unittest.TestCase):
    def test_original_note_line_boundaries_come_from_both_published_pdfs(self):
        import fitz
        import re
        from reader_note_html import index_original_note_lines, mark_original_note_lines
        for unit, count in [('N1_sample_2009', 2), ('N2_07_2010', 1), ('N2_07_2019', 1), ('N2_sample_2009', 2)]:
            with self.subTest(unit=unit):
                html = (ROOT / 'astraJLPT/papers' / (unit + '.html')).read_bytes().decode()
                plain, n = re.subn(r' data-original-note-lines="[0-9 ]+"', '', html)
                self.assertEqual(n, count)
                for directory in ('pdfs', 'pdfs-norubi'):
                    index = {}
                    with fitz.open(ROOT / 'astraJLPT/assets' / directory / (unit + '.pdf')) as doc:
                        for page in doc:
                            index_original_note_lines(page.get_text('dict')['blocks'], index)
                    self.assertEqual(mark_original_note_lines(plain, index), html)
                    self.assertEqual(mark_original_note_lines(html, index), html)

    def test_literal_note_keeps_font_runs_and_vertical_text(self):
        from reader_note_html import reflow_note_markup
        source = ('<div>前（注<span class="tex-latin mixed-before">1</span>）後（注２）（注）'
                  '<sup>（注<span class="tex-latin">3</span>）</sup>'
                  '<span class="sr-only">（注4）</span>'
                  '<div class="vertical-frame">（注5）</div></div>')
        markup = reflow_note_markup(source)
        page = BeautifulSoup(markup, 'html.parser')
        self.assertEqual([n.get_text() for n in page.select('.literal-note-label')],
                         ['（注1）', '（注２）', '（注）', '（注3）'])
        self.assertEqual(page.select_one('.literal-note-label .mixed-before').string, '1')
        self.assertIsNotNone(page.select_one('sup > .literal-note-label'))
        self.assertEqual(page.get_text(), BeautifulSoup(source, 'html.parser').get_text())
        self.assertEqual(reflow_note_markup(markup), markup)

    def test_circle_groups_only_its_first_ruby_and_clearance(self):
        from reader_note_html import reflow_note_markup
        source = ('<u data-reference-label="②"><span class="old-reference-label">②</span>'
                  '<span class="old-reference-clearance"></span><ruby>図太<rt>ずぶと</rt></ruby>い神経がいる</u>')
        markup = reflow_note_markup(source)
        node = BeautifulSoup(markup, 'html.parser').u
        start = node.select_one(':scope > .old-reference-start')
        self.assertEqual([n.name for n in start.children], ['span', 'span', 'ruby'])
        self.assertEqual(start.next_sibling, 'い神経がいる')
        self.assertEqual(node.ruby, BeautifulSoup(source, 'html.parser').ruby)
        self.assertEqual(reflow_note_markup(markup), markup)

    def test_glossary_breaks_leave_authored_text_and_word_spaces_unchanged(self):
        from reader_note_html import reflow_note_markup
        source = ('<div class="reading-notes"><span class="glossary-label" data-word-gap=""></span>'
                  '<span class="glossary-label-source sr-only">（注3） </span>'
                  '<ruby>得手<rt>えて</rt></ruby><ruby>不得手<rt>ふえて</rt></ruby>'
                  '<span data-note-definition-colon="">：</span><ruby>得意<rt>とくい</rt></ruby></div>')
        markup = reflow_note_markup(source)
        page = BeautifulSoup(markup, 'html.parser')
        self.assertEqual(len(page.select('ruby + wbr + ruby')), 1)
        self.assertEqual(len(page.select('[data-note-definition-colon] + wbr + ruby')), 1)
        for br in page.select('wbr'):
            br.decompose()
        self.assertEqual(page, BeautifulSoup(source, 'html.parser'))
        self.assertEqual(reflow_note_markup(markup), markup)

    def test_reading_heading_placement_matches_modern_and_historical_print(self):
        import build
        from reader_contract import resolve_metrics

        for unit, bid, label, start, standalone in [
            ('N1_07_2013', 'reading-b002', '（2）', 'これから起こる', True),
            ('N1_07_2009', 'reading-b002', '（1）', '模倣であれ', False),
        ]:
            with self.subTest(unit=unit):
                model = build.compose(unit)
                model['web_metrics'] = resolve_metrics(model, build.SITE / build.site_pdf(unit))
                item = next(i for s in model['document']['sections'] for i in s['items'] if i['id'] == bid)
                block = BeautifulSoup(build.prepare_block(model, item, 'reading'), 'html.parser').div
                first = block.find('p')
                if standalone:
                    self.assertIn('passage-label', first['class'])
                    self.assertEqual(first.get_text(), label)
                    self.assertTrue(first.find_next_sibling().get_text().startswith(start))
                else:
                    self.assertIsNone(block.select_one('.passage-label'))
                    self.assertTrue(first.get_text().startswith(label + start))

    def test_numbered_heading_only_splits_the_opening_line(self):
        from passage_html import separate_passage_heading

        tail = '<ruby>雨<rt>あめ</rt></ruby>。<br/><u>次の行</u></p><p>（2） 本文</p>'
        soup = BeautifulSoup('<p>（1）   ' + tail, 'html.parser')
        separate_passage_heading(soup, 1, {'paragraph_indent_em': 1})
        self.assertEqual(soup.p.get_text(), '（1）')
        self.assertEqual(''.join(map(str, soup.p.next_siblings)), '<p>' + tail)
        for source in ['<p>（1）<br/>' + tail, '<p>（1）　</p><p>' + tail]:
            separate = BeautifulSoup(source, 'html.parser')
            separate_passage_heading(separate, 1, {'paragraph_indent_em': 1})
            self.assertEqual(str(separate), source)

    def test_rebuild_accepts_only_the_separator_at_a_standalone_heading(self):
        from rebuild import content

        def passage(markup):
            return BeautifulSoup('<section data-task="reading"><div class="source-block" id="b">'
                                 + markup + '</div></section>', 'html.parser')
        old = passage('<p>（<span>2</span>）  この 文章</p>')
        fresh = passage('<p class="passage-label">（<span>2</span>）</p><p>この 文章</p>')
        self.assertEqual(content(old, standalone_headings={'b'}), content(fresh))
        self.assertNotEqual(content(old), content(fresh))
        self.assertNotEqual(content(old, standalone_headings={'b'}), content(passage('<p>（2）この文章</p>')))

    def test_glossary_breaks_separate_numbered_entries_and_preserve_explanations(self):
        from build import clean

        first = '（注１）<ruby>体<rt>てい</rt></ruby>：<u>ような形</u>'
        second = '<span>(注 2)</span> 平坦な：同じ高さの'
        third = '（注３） 目を配る 注意を向ける'
        # Keep the break in the explanation and the space before a new list.
        tail = '<br/><br/>補足の段落<br/><br/>（注1）別の項目：説明'
        source = '<p>' + first + '<br/>\n<br/><br/>' + second + '<br/><br/>' + third + tail + '</p>'
        expected = '<p>' + first + '<br/>\n' + second + '<br/>' + third + tail + '</p>'
        actual=clean({'html':source},glossary=True)
        self.assertEqual(actual,clean({'html':expected},glossary=True))
        self.assertEqual(actual.count('<br/>'),expected.count('<br/>'))
        self.assertEqual(clean({'html': source}), source)

    def test_authored_glossary_newlines_survive_html_cleanup(self):
        from build import clean
        from rebuild import content

        first = '（注1）<ruby>本能<rt>ほんのう</rt></ruby>：生まれつきの性質'
        second = '（注2）獲物：食べるための動物'
        marker = '<span data-authored-plain-break="line">\n</span>'
        rendered = clean({'html': first + marker * 2 + second}, glossary=True)
        self.assertEqual(rendered,clean({'html':first+'<br/>'+second},glossary=True))
        self.assertEqual(rendered.count('<br/>'),1)
        def projection(markup):
            return content(BeautifulSoup('<div class="reading-notes">' + markup + '</div>', 'html.parser'))
        self.assertEqual(projection(first + '\n' + second), projection(rendered))
        self.assertNotEqual(projection('長い\n説明'), projection('長い説明'))

    def test_definition_rows_own_their_gap_and_preserve_formatted_labels(self):
        from build import clean
        from note_definitions import presentation
        from rebuild import content

        markup = ('<p>（注１）<ruby>要<rt>かなめ</rt></ruby>：大切な部分</p>'
                  '<p><b>(注</b> 2) Headword：本文中の（注1）を保持</p>'
                  '<p>（注10）次：次の項目</p><p>（注）番号なし：説明</p>')
        result = BeautifulSoup(clean({'html':markup},glossary=True), 'html.parser')
        labels = result.select('.glossary-label')
        self.assertEqual([s['data-number'] for s in labels], ['1', '2', '10', ''])
        self.assertTrue(all(not s.has_attr('data-pad') for s in labels))
        self.assertEqual([s.has_attr('data-word-gap') for s in labels], [False, True, False, False])
        self.assertTrue(all(s['aria-hidden'] == 'true' for s in labels))
        original = BeautifulSoup(markup, 'html.parser')
        self.assertEqual(result.get_text(), original.get_text())
        self.assertEqual(content(result), content(original))
        self.assertEqual(result.ruby, original.ruby)
        from model import Projection
        _,rows=presentation({'html':markup})
        text=Projection({'html':markup}).text
        for row in rows:
            self.assertEqual(text[row['label_start']:row['label_end']],row['literal'])
            self.assertEqual(text[row['term_start']:row['term_end']],row['term'])
            self.assertEqual(text[row['definition_start']:row['definition_end']],row['definition'])
        from richtex import RichTeX
        conv=RichTeX(ROOT/'pdf-render/work/assets')
        tex=conv.notes_tex({'html':markup})
        self.assertEqual(tex.count(r'\NoteDefinitionLabel{'),4)
        self.assertIn('本文中の',tex)
        before=conv.note_markers('（注１・2）用語', '（注1）用語：意味\n（注２）別名：意味',
                                 [dict(term_start=6,term_end=8,term='用語',marker_start=0,marker_end=6,marker='（注１・2）')])
        self.assertIn('data-note-label="（注１・2）"',before['html'])

    def test_only_horizontal_notes_use_the_first_character_marker(self):
        from passage_html import present_annotations

        term = '<span data-note-label="（注2）"><ruby>気概<rt>きがい</rt></ruby></span>'
        soup = BeautifulSoup(term + '<div class="vertical-frame">' + term + '</div>', 'html.parser')
        present_annotations(soup, horizontal=True, references=[])
        self.assertEqual(soup.select_one('.inline-note .passage-marker-start').get_text(), '気')
        self.assertEqual(soup.select_one('.inline-note > .sr-only').string, '（注2）')
        self.assertIsNone(soup.select_one('.vertical-frame .passage-marker'))
        self.assertEqual(soup.select_one('.vertical-frame .annotation-label').string, '（注2）')
        self.assertEqual([r.string for r in soup.select('rt')], ['きがい', 'きがい'])

    def test_spaced_historical_label_preserves_its_literal_and_print_cells(self):
        from historical_html import definition_label
        from note_definitions import historical_definition_parts

        literal='（ 注　２ ）'
        text=literal+'単語：意味'
        digits,(label,head,meaning)=historical_definition_parts(text)
        self.assertEqual([text[a:b] for a,b in (label,head,meaning)],[literal,'単語：','意味'])
        soup=BeautifulSoup('<span>'+literal+'</span>','html.parser')
        definition_label(soup,soup.span,{'style':{'note_pt':11}},digits)
        self.assertEqual(soup.get_text(),literal)
        self.assertEqual(len(soup.select('.old-note-parenthesis')),2)
        self.assertEqual(''.join(n.string for n in soup.select('.sr-only')),' 　 ')

    def test_note_starts_on_the_word_beside_a_historical_reference(self):
        from passage_html import present_annotations

        soup=BeautifulSoup('<span data-note-label="（注1）"><u data-reference-label="②">'
                           '<span aria-hidden="true" class="old-reference-label visual-only">②</span>'
                           '<span aria-hidden="true" class="old-reference-clearance visual-only"></span>'
                           '<ruby>正解<rt>せいかい</rt></ruby></u></span>','html.parser')
        present_annotations(soup,horizontal=True,references=[])
        reference,clearance,ruby=soup.select_one('.old-reference-start').contents
        self.assertEqual(reference.get_text(),'②')
        self.assertIn('old-reference-clearance',clearance['class'])
        self.assertIs(ruby,soup.ruby)
        self.assertEqual(soup.select_one('ruby .passage-marker-start').get_text(),'正')
        self.assertIsNotNone(soup.select_one('ruby .shared-reference-note'))
        self.assertEqual(soup.rt.string,'せいかい')

    def test_historical_underline_owns_one_circle_and_keeps_its_lexical_note(self):
        import build
        import fitz

        for unit,bid,page,labels,circle,phrase,note,word in [
            ('N1_2000','reading-b001',12,'①②③④⑤','②','ライフスタイルの見直しが急務である','（注1）','ラ'),
            ('N2_2000','reading-b002',14,'①②','①','これが正解です','（注3）','正'),
        ]:
            with self.subTest(unit=unit):
                model=build.compose(unit);pdf=build.SITE/build.site_pdf(unit)
                model['web_metrics']=build.resolve_metrics(model,pdf)
                item=next(i for s in model['document']['sections'] for i in s['items'] if i['id']==bid)
                block=BeautifulSoup(build.prepare_block(model,item,'reading'),'html.parser')
                self.assertEqual([m.string for m in block.select('u .old-reference-label')],list(labels))
                underline=block.select_one(f'u[data-reference-label="{circle}"]')
                mark=underline.select_one(f'.annotation-label[data-label="{note}"]')
                self.assertEqual(mark.parent.next_sibling,word)
                self.assertEqual('shared-reference-note' in mark['class'],word==phrase[0])
                for extra in underline.select('.visual-only,.sr-only,rt,rp'):
                    extra.decompose()
                self.assertEqual(underline.get_text(),phrase)

                with fitz.open(pdf) as doc:
                    chars=[c for b in doc[page-1].get_text('rawdict')['blocks'] for line in b.get('lines',[])
                           for span in line['spans'] for c in span['chars']]
                printed,=[c for c in chars if c['c']==circle]
                x,y=printed['origin']
                # The circle sits directly below the start of this phrase on both printed pages.
                self.assertTrue(any(c['c']==phrase[0] and abs(c['origin'][0]-x)<.1 and 0<y-c['origin'][1]<12
                                    for c in chars))

    def test_restored_note_links_match_definition_identity_and_term(self):
        from passage_roles import restore_note_links

        anchor=dict(term='語',term_start=0,term_end=1,label='（注 ２）',definition_term='単語')
        rendered=restore_note_links('語です。','(注2) 単語：意味',[anchor])
        self.assertEqual(BeautifulSoup(rendered['html'],'html.parser').span['data-note-label'],anchor['label'])
        with self.assertRaisesRegex(ValueError,'existing definition'):
            restore_note_links('語です。','(注2) 別語：意味',[anchor])

    def test_prose_paragraph_breaks_preserve_inline_markup_and_frame(self):
        from passage_html import split_passage_paragraphs

        soup = BeautifulSoup('<div><p id="passage"><u>本文</u><br/><br/>\n'
                             '<ruby>次<rt>つぎ</rt></ruby>。<br/><br/></p></div>', 'html.parser')
        split_passage_paragraphs(soup.p)
        self.assertEqual([p.decode_contents().strip() for p in soup.div.find_all('p', recursive=False)],
                         ['<u>本文</u>', '<ruby>次<rt>つぎ</rt></ruby>。'])
        self.assertEqual(len(soup.select('#passage')), 1)
        single = BeautifulSoup('<div>一<br/>二</div>', 'html.parser')
        split_passage_paragraphs(single.div)
        self.assertEqual(str(single), '<div>一<br/>二</div>')
        framed = BeautifulSoup('<div><center>題</center>一<br/><br/>二</div>', 'html.parser')
        split_passage_paragraphs(framed.div)
        self.assertEqual(framed.div.decode_contents(), '<center>題</center><p>一</p><p>二</p>')

    def test_scene_and_continuation_have_different_line_starts(self):
        for unit, question in [('N1_07_2025','vocab-q039'), ('N3_12_2022','reading-q001')]:
            with self.subTest(unit=unit):
                page=BeautifulSoup((ROOT/f'astraJLPT/papers/{unit}.html').read_text('utf-8'),'html.parser')
                markers=page.select(f'#{question} .question-content > br + .stem-paragraph-indent')
                self.assertEqual(len(markers),1)
                self.assertEqual(markers[0]['aria-hidden'],'true')
        page=BeautifulSoup((ROOT/'astraJLPT/papers/N2_12_2020.html').read_text('utf-8'),'html.parser')
        for question in ('vocab-q035','vocab-q039'):
            self.assertIsNotNone(page.select_one(f'#{question} .question-content > br + [data-answer-blank]'))

    def test_original_notice_and_letter_geometry(self):
        notice=BeautifulSoup((ROOT/'astraJLPT/papers/N3_12_2020.html').read_text('utf-8'),'html.parser')
        panel=notice.select_one('#reading-b004 .notice-frame')
        self.assertIsNotNone(panel)
        self.assertEqual([n.get_text()[:3] for n in panel.select('.printed-instruction-line')],['ゴミ袋'])
        self.assertEqual(len(panel.select('.document-metadata-row')),5)
        letter=BeautifulSoup((ROOT/'astraJLPT/papers/N3_12_2021.html').read_text('utf-8'),'html.parser')
        block=letter.select_one('#reading-b004')
        self.assertIsNotNone(block.select_one(':scope > .passage-label'))
        self.assertEqual(len(block.select('.notice-frame [data-document-group="body"]')),1)

    def test_vertical_soft_wraps_stay_inside_their_paragraph(self):
        from model import digest
        from semantic_html import prepare_semantic_value
        from vertical_flow import prepare

        source = {'html': '（4）<br><br>記憶を含<br>んだ。<br><br>次の段落。'}
        marked = prepare(source, {'content_sha256': digest(source), 'join_br_indices': [2]})
        value = prepare_semantic_value(marked, {}, {}, 'passage')
        paragraphs = BeautifulSoup(value['html'], 'html.parser').find_all('p')
        self.assertEqual([p.get_text() for p in paragraphs], ['（4）', '記憶を含んだ。', '次の段落。'])
        self.assertIsNotNone(paragraphs[1].select_one('br[data-vertical-soft-break="true"]'))

    def test_july_2022_n1_reader_passage_endings(self):
        reader = ROOT / 'astraJLPT/papers/N1_07_2022.html'
        soup = BeautifulSoup(reader.read_text(encoding='utf-8'), 'html.parser')
        vertical = soup.select('#reading-b004 .vertical-frame > p')
        self.assertEqual(len(vertical), 1)
        self.assertIn('含んだ「私の記憶」', vertical[0].get_text())
        self.assertEqual(len(vertical[0].select('br.source-joined-break')), 8)
        horizontal = soup.select('#reading-b010 > p')
        self.assertIn('それに対して人間はきちんと責任を取らなければならない。', horizontal[-1].get_text())
        self.assertTrue(horizontal[-2].get_text().endswith('共生関係とも呼べる。'))
        self.assertIsNotNone(soup.select_one('#reading-b010 > .reading-notes'))

    def test_n4_cloze_matches_printed_height_and_depth_in_both_editions(self):
        import fitz
        from public_paths import site_pdf

        # In the 2018 N4 grammar reference, the five inline frames on physical
        # page 8 are 19.05 PDF points high and descend 4.67 points below text.
        for variant in ('regular', 'norubi'):
            with self.subTest(variant=variant), fitz.open(ROOT/'astraJLPT'/site_pdf('N4_workbook_2018',variant)) as doc:
                page=next(p for p in doc if p.search_for('水泳'))
                glyphs=page.get_text('rawdict')['blocks']
                baselines=[c['origin'] for b in glyphs for line in b.get('lines',[]) for span in line['spans']
                           if 10<span['size']<17 for c in span['chars'] if 'ぁ'<=c['c']<='ヿ' or '一'<=c['c']<='龯']
                rules=[d for d in page.get_drawings() if 35<d['rect'].width<38 and d['rect'].height<.02 and d['rect'].y0>155]
                self.assertEqual(len(rules),10)
                depths=[]
                for top,bottom in zip(rules[::2],rules[1::2]):
                    box=top['rect']
                    edge=bottom['rect'].y0+bottom['width']/2
                    self.assertAlmostEqual(edge-(box.y0-top['width']/2),19.05,delta=.03)
                    nearby=[(min(abs(x-box.x0),abs(x-box.x1)),y) for x,y in baselines
                            if not box.x0<x<box.x1 and edge-8<y<edge]
                    if nearby:depths.append(edge-min(nearby)[1])
                self.assertGreaterEqual(len(depths),3)
                for depth in depths:self.assertAlmostEqual(depth,4.67,delta=.04)

    def test_measured_gaps_and_natural_corner_brackets_reach_both_formats(self):
        from inline_layout import prepare_inline
        from model import compose, digest
        from richtex import RichTeX
        from tex_html import render_inline

        source = 'に「こま屋」に。午後3時'
        value = prepare_inline(source, {
            'content_sha256': digest(source),
            'fullwidth_corner_quotes': ['「こま屋」'],
            'measured_gaps': [{'text': '午後3時', 'after': '午後', 'width_em': 0.8}],
        })
        soup = BeautifulSoup(render_inline(value, compose('N4_07_2021')), 'html.parser')
        gap = soup.select_one('[data-inline-gap-em]')
        self.assertIn('display:inline-block', gap['style'])
        self.assertIn('width:0.8em', gap['style'])
        brackets = soup.select('[data-fullwidth-bracket]')
        self.assertEqual([b.get_text() for b in brackets], ['「', '」'])
        for bracket in brackets:
            self.assertIn('font-feature-settings:"palt" 0', bracket['style'])
        native = RichTeX(ROOT).value(value)
        self.assertEqual(native.count(r'\addjfontfeatures{RawFeature={-palt}}'), 2)
        self.assertIn(r'\hspace{0.8em}', native)

    def test_framed_word_groups_keep_natural_pitch_and_authored_alignment(self):
        from section_html import present

        soup = BeautifulSoup(
            '<section class="reading-passage"><h3>お知らせ</h3><p><span class="wakachi">'
            'きょうしつに</span></p><p class="passage-author">アリ</p></section>'
            '<section class="reading-passage"><p>連続した文章。</p></section>', 'html.parser')
        present(soup, {'section_count': 2, 'frame_style': 'box'}, {})
        spaced, continuous = soup.select('.document-section')
        self.assertIn('text-align:start', spaced['style'])
        self.assertNotIn('text-align:', continuous['style'])
        self.assertIn('text-align:center', spaced.h3['style'])
        self.assertIn('text-align:right', spaced.select_one('.passage-author')['style'])

    def test_unboxed_example_choices_leave_the_answer_table_intact(self):
        from example_layout import prepare_ordinary_choices
        from model import compose
        from tex_html import render_inline

        model = compose('N4_07_2021')
        model['modern_wakachi'] = True
        value = prepare_ordinary_choices('（れい）\n1 あ\n2 い\n3 う\n4 え', [1, 2, 3, 4])
        value['html'] += '<table><tr><td>（れい）</td><td>①②③●</td></tr></table>'
        soup = BeautifulSoup(render_inline(value, model, 'example'), 'html.parser')
        cells = soup.select('.example-native-options > span')
        self.assertEqual([''.join(c.get_text().split()) for c in cells], ['1あ', '2い', '3う', '4え'])
        self.assertEqual([table.get_text() for table in soup.find_all('table')], ['（れい）①②③●'])
        for cell in cells:
            gap = cell.select_one('.mixed-word-space.wakachi-gap')
            self.assertEqual(gap['data-native-space-em'], '0.4')
            self.assertIn('calc(var(--nominal-em) * 0.4)', gap['style'])

    def test_numbered_example_columns_keep_only_their_own_spaces(self):
        from richtex import RichTeX

        renderer = RichTeX(ROOT, word_space_em=0.4)
        renderer.modern_wakachi = renderer.keep_spaced_words = renderer.passage_word_flow = True
        renderer.example_choice_numerals = True
        choices = ['1　スプーン　です', '2　ストーブ', '3　デパート', '4　ニュース']
        row = renderer.example('　　'.join(choices), 'ordinary')
        self.assertEqual(row.count(r'\ExampleChoiceNumber{'), 4)
        self.assertIn(r'\mbox{スプーン}\hskip 1em\relax \mbox{です}', row)
        self.assertNotIn(r'\hskip 2.0em', row)

    def test_native_word_final_commas_keep_japanese_spacing(self):
        pairs = [
            (r'\mbox{て、}\mbox{下}', r'\mbox{て}、\mbox{下}'),
            (r'\mbox{て、}\allowbreak{}\ruby{下}{した}', r'\mbox{て}、\allowbreak{}\ruby{下}{した}'),
            (r'\mbox{から、}い', r'\mbox{から}、い'),
            (r'\mbox{、}1', '、1'),
            (r'\mbox{て、}\hspace{.3em}下', r'\mbox{て、}\hspace{.3em}下'),
            (r'\mbox{て、}\par', r'\mbox{て、}\par'),
        ]
        for source, expected in pairs:
            with self.subTest(source=source):
                self.assertEqual(unbox_adjacent_commas(source), expected)
                self.assertEqual(unbox_adjacent_commas(expected), expected)

    def test_comma_before_ruby_and_selector_uses_normal_heading_text(self):
        from model import compose
        model = compose('N5_12_2025')
        value = {'html': '見て、<ruby>下<rt>した</rt></ruby>。答えは、1・2・3・4から、いちばん'}
        soup = BeautifulSoup(render_heading(value, model, 'reading-s06', prepared=True), 'html.parser')
        self.assertEqual(soup.get_text().count('、'), 3)
        self.assertTrue(soup.find('rt', string='した'))
        self.assertFalse(soup.find('span', class_='heading-punctuation', string='、'))

    def test_quoted_underlines_cover_the_same_words_in_the_passage_and_question(self):
        from model import compose, Projection
        cases = [
            ('N1_2002', 'reading-b001', 'reading-q003', '演劇を創るということは、ラブレターを書くようなものだ'),
            ('N2_12_2013', 'reading-b005', 'reading-q005', 'この2タイプ'),
            ('N2_07_2025', 'reading-b011', 'reading-q016', '「分かる」とは「分ける」ことだ'),
            ('N2_07_2026', 'reading-b009', 'reading-q064', 'おすすめだ'),
        ]
        for unit, passage, question, phrase in cases:
            with self.subTest(unit=unit):
                sections = compose(unit)['canonical_editorial']['sections']
                items = {item['id']: item for section in sections for item in section['items']}
                for field in (items[passage]['content'], items[question]['stem']):
                    soup = BeautifulSoup(field['html'], 'html.parser')
                    marked = [Projection({'html': str(n)}).text.replace(' ', '') for n in soup.find_all('u')]
                    self.assertIn(phrase, marked)

    def test_passage_uses_existing_border_and_excludes_citation(self):
        soup = BeautifulSoup(
            '<p class="context-intro">導入</p><div class="source-native-frame" data-native-frame="box">'
            '<p>本文</p></div><p><span data-paragraph-role="citation">出典</span></p>', 'html.parser')
        frame = wrap_tail(soup, 'cloze-frame')
        self.assertEqual(frame.get_text(), '本文')
        self.assertEqual(len(soup.select('.cloze-frame, .source-native-frame')), 1)
        self.assertIn('text-align:right', soup.select_one('[data-paragraph-role]').parent['style'])

    def test_paired_passages_each_keep_their_own_frame_shape(self):
        soup = BeautifulSoup(
            '<p>A</p><div data-native-frame="rules"><p>甲</p></div><p></p>'
            '<p>B</p><div data-native-frame="box"><p>乙</p></div><p></p>', 'html.parser')
        paired_frames(soup, {})
        frames = soup.select('.paired-frame')
        self.assertEqual([f['data-frame-style'] for f in frames], ['horizontal_rules', 'box'])
        self.assertEqual([f.get_text() for f in frames], ['甲', '乙'])
        self.assertFalse(soup.select('[data-native-frame]'))


if __name__ == '__main__':
    unittest.main()
