"""Generate the installed shells, catalog cards and covers for newly admitted written papers.

Uses the current editorial, source assessment, sealed answer bindings, both installed
PDFs and the shared reader components. Ordinary scoped updates remain in rebuild.py.
"""
import argparse
import copy
import json
import re
import sys
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'pdf-render/tools'))
import fitz
import rebuild
import build as web
from catalog_html import cards
from font_profiles import installed_profile
from package_sources import rewrite_review
from practice_pages import reader,timer_metadata
from practice_rankings import PUBLIC_FIELDS,level_page
from public_paths import html_path,site_pdf
from question_data import asset_path,export_asset,reader_page_data
from release_contract import owner
from renditions import select
from review_refresh import prepare as prepare_review,reader as reader_notes
from shared_styles import reuse_site_styles
from unit_identity import legacy_unit


def paper_metadata(model,assessment,counts):
    unit=model['unit']
    section_rows=[{'id':s['id'],'task':model['tasks'][s['id']],
                   'questions':sum('stem' in q for q in s['items'])} for s in model['document']['sections']]
    return {'unit':unit,**web.date_info(unit),'edition':model['edition'],'public_class':model['public_output']['class'],
            **({'storage_unit':legacy_unit(unit)} if legacy_unit(unit)!=unit else {}),
            'public_identity':model['public_output'],'source_witness':model['input'],
            'release_sha256':web.sha(web.SITE/site_pdf(unit)),
            'norubi_pdf_sha256':web.sha(web.SITE/site_pdf(unit,'norubi')),
            'public_path':html_path(unit),'pdf_path':site_pdf(unit),'questions':sum(s['questions'] for s in section_rows),
            'sections':section_rows,'domains':web.domains(model),'case_counts':counts,
            'partial':bool(model['partial_warning']),'coverage':model['partial_warning'],'coverage_code':model['coverage'],
            'render_assumptions':model['render_assumptions'],'assessment_note':None,'uncertainty':assessment['index'],
            'uncertainty_assessment':{k:assessment[k] for k in PUBLIC_FIELDS}}


def paper_shell(model,markup,nav,questions,paper,themes,font,review,outputs):
    unit=model['unit'];name=html_path(unit)
    jumps=''.join(f'<a href="#{sid}">{label}</a>' for sid,label in nav)
    warning=f'<p class="coverage-notice">{web.esc(model["partial_warning"])}</p>' if model['partial_warning'] else ''
    style=web.ptvars(model['style'])+';--glyph-scale:'+str(model['web_metrics']['japanese_glyph_scale'])
    body=(
        '<div class="reader-subbar"><a class="return-top" href="#page-top" aria-label="Return to top" title="Return to top">'
        '↑<span class="return-top-label">top</span></a><nav class="section-nav" aria-label="Jump to subject">'
        +jumps+'</nav><div class="reader-actions"><output id="progress" class="js-only" aria-live="polite">'
        +f'<span id="progress-count">0 / {len(questions)}</span><span class="progress-correct">correct</span>'
        +'<span id="progress-detail"></span></output>'+web.settings_markup(themes,reader=True,labelled=True)+'</div></div>'
        +'<main id="content" class="paper-stage">'+warning+f'<div class="paper editorial" lang="ja" style="{style}">'
        +markup+'</div><div class="paper-end"><button id="clear-answers" type="button" class="js-only">'
        +'Clear answers</button></div></main>')
    data={'paper':paper,'revision':model['input']['editorial_sha256'],'questions':questions}
    date=web.date_info(unit)
    page=web.shell(date['level']+' · '+date['sitting'],body,themes,'../',True,data,
                   web.paper_navigation(unit,date),font_stylesheet=font)
    soup=rebuild.parse_html(page)
    reader_notes(soup,unit,review,web.safe_json)
    timing=timer_metadata(paper)
    scoring=json.loads((web.WEB/'web-src/historical-scoring.json').read_bytes())
    version,script=export_asset(unit,questions)
    outputs[asset_path(unit)]=script.encode()
    page=reader(str(soup),data,timing,scoring,version)
    soup=rebuild.parse_html(page)
    reader_notes(soup,unit,review,web.safe_json)
    data=json.loads(soup.select_one('#page-data').string)
    page=reader_page_data(reuse_site_styles(web.SITE,name,str(soup)),data,version)
    return rebuild.version_selected(page,outputs).encode()


def prepare(units):
    assets=json.loads((web.WEB/'contracts/principal-assets.json').read_bytes())
    uncertainty=json.loads((ROOT/'editorial-json/uncertainty_index.json').read_bytes())
    assessments={r['unit']:r for r in uncertainty['entries']}
    themes=web.prepare_themes(json.loads((web.VENDOR/'data/themes.json').read_bytes()),web.VENDOR)
    outputs={};new_cards={}
    for unit in units:
        if owner(unit).get('reader_binding_format')!='authored-question-v1':
            raise ValueError('An existing reader with retained progress must use rebuild.py: '+unit)
        model=web.compose(unit);web.audit_layout(model)
        font,font_data=installed_profile(model,web.SITE)
        outputs[font]=font_data
        pdf=web.SITE/site_pdf(unit)
        model['web_metrics']=web.resolve_metrics(model,pdf)
        orders=web.star_data([model])
        markup,nav,questions=web.paper(model,orders)
        plain=select(copy.deepcopy(model),'norubi')
        no_markup,no_nav,no_questions=web.paper(plain,orders)
        if nav!=no_nav or questions!=no_questions or rebuild.parse_html(no_markup).find(['ruby','rt','rp']):
            raise ValueError('No-rubi answer bindings, navigation or suppression failed: '+unit)
        from image_html import inventory
        for row in inventory(model).values():
            outputs[row['path']]=row['data']
        review=prepare_review(model,web);assessment=assessments[unit]
        def emit_review(name,page):
            from review_refresh import page as refresh_review
            soup=rebuild.parse_html(str(rebuild.parse_html(page)))
            refresh_review(soup,review)
            packaged,_=rewrite_review(web.SITE/name,str(soup))
            outputs[name]=rebuild.version_selected(reuse_site_styles(web.SITE,name,packaged),outputs).encode()
        counts=web.reviews(model,web.ENTRIES[unit],themes,font,assessment,writer=emit_review)
        info=paper_metadata(model,assessment,counts)
        outputs[html_path(unit)]=paper_shell(model,markup,nav,questions,info,themes,font,review,outputs)
        with fitz.open(pdf) as document:
            outputs['assets/covers/'+unit+'.png']=document[0].get_pixmap(matrix=fitz.Matrix(.6,.6),alpha=False).tobytes('png')
        new_cards[unit]=cards([{**info,'ruby':web.ruby_diagnostics(model)}],info['level'],assets)
    for level in sorted({u[:2] for u in units}):
        name=f'levels/{level}.html';page=(web.SITE/name).read_text('utf-8')
        for unit in (u for u in units if u.startswith(level+'_')):
            pattern=r'<article\b[^>]*class="paper-card"[^>]*>(?:(?!</article>).)*?href="\.\./papers/'+re.escape(unit)+r'\.html"(?:(?!</article>).)*?</article>'
            page,matches=re.subn(pattern,'',page,flags=re.S)
            if matches>1:raise ValueError('Duplicate card: '+unit)
            opener='<div class="paper-grid">'
            if page.count(opener)!=1:raise ValueError('Missing catalog grid: '+level)
            page=page.replace(opener,opener+new_cards[unit],1)
        outputs[name]=level_page(page,assessments,set(),ROOT).encode()
    return outputs


def check_fonts(units):
    from reader_font_extensions import CONTRACT,prepare as subset
    accepted=json.loads(CONTRACT.read_bytes())
    for unit in units:
        rows,files=subset(web.compose(unit),web.SITE)
        if rows!=accepted.get(unit,{}) or rebuild.changed_outputs(files):
            raise ValueError('Web font supplements differ from native source glyphs: '+unit)
        print(unit,len(files),'verified font supplements')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--unit',action='append',required=True)
    parser.add_argument('--write',action='store_true')
    parser.add_argument('--check-fonts',action='store_true',help='Reproduce font extensions and compare all outlines and installed bytes')
    args=parser.parse_args()
    if args.check_fonts:
        check_fonts(args.unit)
        raise SystemExit(0)
    changes=rebuild.changed_outputs(prepare(list(dict.fromkeys(args.unit))))
    if args.write:rebuild.install(changes)
    print(json.dumps({'changed':sorted(changes),'written':args.write},indent=2))
    raise SystemExit(bool(changes) and not args.write)
