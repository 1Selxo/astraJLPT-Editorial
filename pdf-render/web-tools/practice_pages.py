"""Refresh practice metadata and controls without regenerating authored paper bodies.

Time allowances exclude listening and breaks. Sample timers use the approved
counts for each level. Re-estimating against current HTML is read-only.
Sources: https://www.jlpt.jp/e/guideline/testsections.html
https://www.jlpt.jp/e/topics/202009091599642827.html
https://www.jlpt.jp/reference/pdf/guidebook_s_e.pdf (original modern format).
https://ftp.jlpt.jp/tw/reference/pdf/guidebook1.pdf (old-test comparison).
"""
from pathlib import Path
from html import escape
from html.parser import HTMLParser
import copy,json,re,statistics,sys
from settings_ui import install_rubi_controls,settings,site_footer
from question_data import PAGE_DATA,encode,read_page_data,reader_page_data,asset_path,export_asset

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'pdf-render/tools'))
from collection import date_info
SITE=ROOT/'astraJLPT'
READING={'reading','paired_reading','information_retrieval'}
GRAMMAR={'grammar','sentence_composition','cloze'}

def domain(task):
    return 'reading' if task in READING else 'grammar' if task in GRAMMAR else 'vocab'

class Content(HTMLParser):
    """Count each authored passage once; omit ruby readings and answer help."""
    VOID={'area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'}
    SKIP={'section-heading','question-no','option-number','option-feedback','result-text','star-solution','star-unavailable','developer-note','worked-example','visual-only','passage-label','sr-only','source-literal'}
    KEEP={'source-block','question-content','option-text','reading-notes'}
    def __init__(self,markup):
        super().__init__(convert_charrefs=True)
        self.stack=[];self.questions={};self.chars={k:0 for k in ('vocab','grammar','reading')};self.feed(markup)
    def handle_starttag(self,tag,attrs):
        a=dict(attrs);classes=set(a.get('class','').split())
        parent=self.stack[-1][1:] if self.stack else (None,False,False)
        subject,keep,skip=parent
        if 'exam-section' in classes:subject=domain(a['data-task'])
        keep=keep or bool(classes&self.KEEP)
        skip=skip or tag in ('rt','rp','script','style') or bool(classes&self.SKIP)
        if 'question' in classes and subject:self.questions[a['id']]=subject
        if tag not in self.VOID:self.stack.append((tag,subject,keep,skip))
    def handle_endtag(self,tag):
        for i in range(len(self.stack)-1,-1,-1):
            if self.stack[i][0]==tag:del self.stack[i:];break
    def handle_data(self,text):
        if self.stack:
            _,subject,keep,skip=self.stack[-1]
            if subject and keep and not skip:self.chars[subject]+=sum(not c.isspace() for c in text)

def minutes(paper):
    if paper['generation'].startswith('historical'):
        return {'1級':(45,90),'2級':(35,70),'3級':(35,70),'4級':(25,50)}[paper['level']]
    after=(paper['year'],paper.get('month') or 0)>=(2020,12)
    return {'N1':(110,), 'N2':(105,), 'N3':(30,70), 'N4':(25,55) if after else (30,60), 'N5':(20,40) if after else (25,50)}[paper['level']]

SAMPLE_TIMERS=ROOT/'pdf-render/web-src/sample-timers.json'

def sample_estimate(allowance, sample, references):
    """Estimate each timed booklet against its median full-paper length."""
    if len(references)!=3:
        raise ValueError('Expected three distinct sample timing references')
    groups=[('vocab','grammar','reading')] if len(allowance)==1 else [('vocab',),('grammar','reading')]
    ratios=[]
    for group in groups:
        denominator=statistics.median(sum(counts[k] for k in group) for counts in references.values())
        if denominator<=0:raise ValueError('Empty sample timing reference')
        ratios.append(sum(sample[k] for k in group)/denominator)
    adjusted=max(1,int(sum(m*r for m,r in zip(allowance,ratios,strict=True))+.5))
    return adjusted,ratios

def timer_metadata(paper):
    if paper['content_kind']!='sample':
        allowance=minutes(paper)
        return {'seconds':sum(allowance)*60,'basis':'level-era','written_minutes':list(allowance),
                'note':'Combined written sections; listening and breaks are excluded.'}
    unit=paper['unit']
    approved=json.loads(SAMPLE_TIMERS.read_bytes())['samples'].get(unit)
    if not approved:
        raise ValueError('Missing approved sample timer: '+unit)
    # Only the recorded inputs can reproduce the published ratios. Later reader
    # layouts draw some note labels and answer blanks outside text nodes.
    allowance=approved['written_minutes']
    estimate,ratios=sample_estimate(allowance,approved['sample'],approved['references'])
    if type(approved['minutes']) is not int or estimate!=approved['minutes']:
        raise ValueError('Approved sample timer disagrees with its recorded inputs: '+unit)
    return {'seconds':approved['minutes']*60,'basis':'sample-moji-estimate','written_minutes':allowance,
            'reference_units':list(approved['references']),'moji':approved['sample'],'ratios':ratios,
            'note':'Approximate sample allowance, proportional to visible text in nearby full papers. Listening and breaks are excluded.'}

def timing_references(paper,papers):
    """Select nearby complete papers for a deliberate re-estimate only."""
    candidates=(p for p in papers if p['level']==paper['level'] and p['generation']==paper['generation']
                and p['content_kind'] in ('calendar','practice_set') and not p['partial'])
    def distance(p):
        return abs(p['year']-paper['year']),p['year'],p.get('month') or 0
    return [p['unit'] for p in sorted(candidates,key=distance)[:3]]

def estimate_sample_timers():
    papers=reader_papers()
    def count(unit):
        return Content((SITE/'papers'/(unit+'.html')).read_text('utf8')).chars
    report={}
    for unit,paper in papers.items():
        if paper['content_kind']!='sample':continue
        sample=count(unit)
        references={key:count(key) for key in timing_references(paper,papers.values())}
        estimate,_=sample_estimate(minutes(paper),sample,references)
        report[unit]={'approved_minutes':timer_metadata(paper)['seconds']//60,
                      'estimated_minutes':estimate,'sample':sample,'references':references}
    return report

def replace_settings(markup,fresh):
    start=re.search(r'<details\b[^>]*\bid="settings"[^>]*>',markup)
    if not start:return markup
    depth=0
    for tag in re.finditer(r'</?details\b[^>]*>',markup[start.start():]):
        depth+=-1 if tag[0].startswith('</') else 1
        if depth==0:return markup[:start.start()]+fresh+markup[start.start()+tag.end():]
    raise ValueError('Unclosed settings')

TIMER='''<span id="timer-banner" class="timer-banner js-only"><span id="timer-display" role="timer" aria-live="off">0:00:00</span><span id="timer-banner-controls" hidden><button type="button" data-timer-action="pause" aria-label="Pause timer"><span class="timer-action-icon" aria-hidden="true">Ⅱ</span><span class="timer-action-label">pause</span></button><button type="button" data-timer-action="reset" aria-label="Reset timer"><span class="timer-action-icon" aria-hidden="true">↺</span><span class="timer-action-label">reset timer</span></button></span></span>'''

def grade_bar(position):
    return f'<div class="grade-toolbar js-only" data-practice="{position}"><button type="button" class="grade-button" data-grade aria-pressed="false" hidden>Grade now</button></div>'

DIALOGS='''<dialog id="time-up-dialog" class="practice-dialog" aria-labelledby="time-up-title" data-practice="time-up"><h2 id="time-up-title">Time’s up</h2><p>Your countdown has finished. You can keep answering or adjust the timer.</p><button type="button" data-dialog-close autofocus>Close</button></dialog>
<dialog id="score-dialog" class="practice-dialog" aria-labelledby="score-title" data-practice="score"><h2 id="score-title">Your practice score</h2><div class="score-table-wrap"><table><caption class="sr-only">Scores for the available written sections</caption><thead><tr><th scope="col">Section</th><th scope="col">Score</th><th scope="col">Answers</th><th scope="col">Method</th></tr></thead><tbody id="score-sections"></tbody></table></div><p id="score-total"></p><p id="score-explanation" class="score-note"></p><p id="score-coverage" class="score-note"></p><p id="score-source"></p><button type="button" data-dialog-close autofocus>Close</button></dialog>'''

SORT='''<label class="catalog-sort js-only" for="catalog-sort">Sort by: <select id="catalog-sort"><option value="recommended">Recommended first</option><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>'''

def dialogs(unit):
    # Use the catalog identity: some retained reader metadata has legacy dates.
    identity=date_info(unit)
    title=identity['level']+' '+identity['sitting']
    lead,separator,subtitle=title.partition(' · ')
    heading=escape(title)
    if separator:
        subtitle=re.sub(r'Vol\. \d+$',lambda m:'<span class="score-title-volume">'+m[0]+'</span>',escape(subtitle))
        heading=('<span class="score-title-main">'+escape(lead)+'</span>'
                 '<span class="sr-only"> · </span><span class="score-title-subtitle">'+subtitle+'</span>')
    return DIALOGS.replace('Your practice score',heading)

def reader(markup,data,timing,registry,export_version):
    paper=data['paper'];paper['timer']=timing
    refresh_set_identity(paper)
    markup=install_rubi_controls(markup)
    content=Content(markup)
    for question in data['questions']:question['domain']=content.questions[question['id']]
    profile=registry['profiles'].get(paper['unit'])
    if profile:
        paper['scoring']=copy.deepcopy(profile)
        source=registry['sources'][profile['source']]
        paper['scoring']['source_path']=source['path'].removeprefix('astraJLPT/')
    else:paper.pop('scoring',None)
    if 'id="timer-banner"' not in markup:
        markup=re.sub(r'(<a\b[^>]*class="return-top"[^>]*>.*?</a>)',lambda m:'<div class="reader-start">'+m[1]+TIMER+'</div>',markup,count=1,flags=re.S)
    markup=re.sub(r'<div class="grade-toolbar js-only" data-practice="[^"]+">.*?</div>','',markup,flags=re.S)
    markup=re.sub(r'(<main\b[^>]*class="paper-stage"[^>]*>)',lambda m:m[1]+grade_bar('top'),markup,count=1)
    markup=markup.replace('<div class="paper-end">',grade_bar('bottom')+'<div class="paper-end">',1)
    markup=markup.replace('<span>End of available questions</span>','',1)
    markup=re.sub(r'\s*<dialog\b[^>]*data-practice="[^"]+"[^>]*>.*?</dialog>\s*','',markup,flags=re.S)
    markup=markup.replace('</body>',dialogs(paper['unit'])+'</body>')
    markup=re.sub(r'<span class="progress-(?:completed|correct)">.*?</span>',
                  '<span class="progress-correct">correct</span>',markup)
    return reader_page_data(markup,data,export_version)

def catalog_timer_example(papers,timings=None):
    sittings=(p for p in papers if p['content_kind'] in ('calendar','historical'))
    latest=max(sittings,key=lambda p:(p['year'],p.get('month') or 0),default=None)
    if latest is None:return {}
    timing=(timings or {}).get(latest['unit']) or latest.get('timer')
    seconds=timing['seconds'] if timing else sum(minutes(latest))*60
    return {'catalog_timer_seconds':seconds}

def catalog(markup,reference,timings=None):
    from bs4 import BeautifulSoup
    soup=BeautifulSoup(markup,'html.parser');back=soup.select_one('.back-link')
    if not soup.select_one('#catalog-sort'):
        row=soup.new_tag('div',attrs={'class':'catalog-navigation'});back.wrap(row)
        row.append(BeautifulSoup(SORT,'html.parser'))
    papers=[]
    for rank,card in enumerate(soup.select('.paper-grid>.paper-card')):
        unit=Path(card.select_one('.paper-cover')['href']).stem
        p=reference[unit]['paper']
        papers.append(p)
        card['data-rank']=str(rank) if not card.has_attr('data-rank') else card['data-rank']
        card['data-year']=str(p['year']);card['data-month']=str(p.get('month') or 0)
    script=soup.find('script',id='page-data')
    if script is not None:
        data=json.loads(script.string or '{}')
        data.pop('catalog_timer_seconds',None)
        data.update(catalog_timer_example(papers,timings))
        script.string=encode(data)
    note=soup.select_one('.collection-note')
    if not soup.select_one('#catalog-order-note'):
        for text in list(note.find_all(string=True)):
            if str(text).startswith('Ordered with higher quality'):text.extract()
        order=soup.new_tag('span',id='catalog-order-note');order.string='Ordered with higher quality papers presented first.'
        note.insert(0,order)
    order=note.select_one('#catalog-order-note')
    for sibling in list(order.next_siblings):
        if getattr(sibling,'name',None)=='br' or not str(sibling).strip():sibling.extract()
        else:break
    order.insert_after(soup.new_tag('br'))
    return str(soup)

def settings_templates(themes):
    # Reuse the installed shared declarations for palette previews.
    from shared_styles import ASSET,RULE,Tags,replace_styles
    sheet=SITE/ASSET
    classes={value:key for key,value in RULE.findall(sheet.read_text('utf8'))} if sheet.exists() else {}
    templates={}
    for initial in ('reading','behavior','appearance'):
        fresh=settings(themes,reader=initial=='reading',initial=initial)
        templates[initial]=replace_styles(fresh,Tags(fresh).rows,classes)[0]
    return templates


def refresh_set_identity(paper):
    """Replace legacy calendar metadata without touching saved progress or source evidence."""
    from public_paths import CONTAINED, site_pdf
    from release_contract import owner
    from unit_identity import legacy_unit
    unit=paper['unit']
    if unit in CONTAINED:
        public=owner(unit)['public_output']
        if paper.get('storage_unit',legacy_unit(unit))!=legacy_unit(unit):
            raise ValueError('Unexpected reader storage identity: '+unit)
        paper.update(date_info(unit), storage_unit=legacy_unit(unit), pdf_path=site_pdf(unit),
                     public_class=public['class'], public_identity=public)


def document_navigation(path,markup,*,workbooks_only=False):
    from release_contract import registered_workbooks
    from source_links import (paper_navigation, launch_links, source_row, installed_principals,
                              official_link, principal_target)
    kind=path.parent.name
    if kind=='papers':
        nav=paper_navigation(path.stem,date_info(path.stem))
        if path.stem in registered_workbooks():
            # Match the installed reader serializer without reserializing the question body.
            from bs4 import BeautifulSoup
            nav=str(BeautifulSoup(nav,'html.parser'))
        markup,count=re.subn(r'<div class="paper-nav">.*?</div>',lambda m:nav,markup,flags=re.S)
        if count!=1:raise ValueError('Expected one paper navigation: '+path.name)
    if kind=='levels':
        pending={u for u,book in registered_workbooks().items() if book['level']==path.stem}
        def links(match):
            unit=match[1]
            if unit in registered_workbooks():
                if unit not in pending:raise ValueError('Duplicate or misplaced workbook: '+unit)
                pending.remove(unit)
            elif workbooks_only:return match[0]
            links = launch_links(source_row(unit),installed_principals())
            listening = re.search(r'<!-- listening:start -->.*?<!-- listening:end -->', match[0], re.S)
            if listening:
                links = links.replace('</a>', '</a>' + listening[0], 1)
            return links
        markup=re.sub(r'<div class="paper-launch-links"><a [^>]*href="\.\./papers/([^"/]+)\.html".*?</div>',
                      links,markup,flags=re.S)
        if pending:raise ValueError('Missing workbook cards: '+str(sorted(pending)))
    if kind=='sources':
        unit,=(u for u in registered_workbooks()
               if principal_target(source_row(u),installed_principals())=='sources/'+path.name)
        markup,count=re.subn(r'<a [^>]*>Official Download ↗</a>',lambda m:official_link(unit),markup)
        if count!=1:raise ValueError('Expected one official link: '+path.name)
    return markup


def workbook_pages():
    """Prepare only workbook links and current set metadata in existing shells."""
    from release_contract import registered_workbooks
    from source_links import installed_principals,principal_target,source_row
    paths=set()
    for unit,book in registered_workbooks().items():
        paths.update((SITE/'papers'/(unit+'.html'),SITE/'levels'/(book['level']+'.html')))
        target=principal_target(source_row(unit),installed_principals())
        if target and target.startswith('sources/'):paths.add(SITE/target)
    outputs={}
    for path in sorted(paths):
        markup=path.read_bytes().decode('utf8')
        new=document_navigation(path,markup,workbooks_only=True)
        if path.parent.name=='papers':
            data=read_page_data(new)
            if data['paper']['unit']!=path.stem:raise ValueError('Wrong reader: '+path.name)
            refresh_set_identity(data['paper'])
            new=PAGE_DATA.sub(lambda m:m[1]+encode(data)+m[3],new,count=1)
        if new!=markup:outputs[path.relative_to(SITE).as_posix()]=new.encode('utf8')
    return outputs


def page_controls(path, markup, templates):
    """Refresh navigation and controls while leaving questions, saved IDs and evidence alone."""
    kind=path.parent.name
    initial={'papers':'reading','levels':'behavior'}.get(kind,'appearance')
    prefix='' if path.parent==SITE else '../'
    markup=replace_settings(markup,templates[initial])
    markup=re.sub(r'<footer class="site-footer">.*?</footer>',site_footer(prefix),markup,count=1,flags=re.S)
    markup=re.sub(r'<link\b[^>]*\brel="icon"[^>]*>',
                  f'<link rel="icon" href="{prefix}assets/favicon.png" type="image/png">',markup,count=1)
    markup=document_navigation(path,markup)
    return markup if kind=='papers' else install_rubi_controls(markup)


def reader_papers():
    papers={}
    for path in sorted((SITE/'papers').glob('*.html')):
        match=PAGE_DATA.search(path.read_text('utf8'))
        if match:
            paper=json.loads(match[2])['paper']
            papers[paper['unit']]=paper
    return papers

def refresh():
    from rebuild import install_runtime_assets,refresh_asset_versions
    themes=install_runtime_assets()
    registry=json.loads((ROOT/'pdf-render/web-src/historical-scoring.json').read_text('utf8'))
    papers=reader_papers()
    reference={unit:{'paper':paper} for unit,paper in papers.items()}
    timings={unit:timer_metadata(paper) for unit,paper in papers.items()}
    settings_cache=settings_templates(themes)
    changed=0;exports={};updates={}
    for path in sorted(SITE.rglob('*.html')):
        markup=path.read_text('utf8');match=PAGE_DATA.search(markup)
        if not match:continue
        data=read_page_data(markup);is_reader='paper' in data
        new=page_controls(path,markup,settings_cache)
        if is_reader:
            unit=data['paper']['unit']
            export_version,script=export_asset(unit,data['questions'])
            target=SITE/asset_path(unit)
            if exports.setdefault(target,script)!=script:
                raise ValueError('Reader editions have different export text: '+unit)
            new=reader(new,data,timings[unit],registry,export_version)
        elif path.parent.name=='levels':new=catalog(new,reference,timings)
        if new!=markup:updates[path]=new
    for target,script in exports.items():
        target.parent.mkdir(parents=True,exist_ok=True)
        payload=script.encode('utf-8')
        if not target.is_file() or target.read_bytes()!=payload:target.write_bytes(payload)
    for path,new in updates.items():
        path.write_text(new,encoding='utf8',newline='\n');changed+=1
    refresh_asset_versions()
    print(json.dumps({'practice_pages_refreshed':changed,'papers':len(reference),'sample_minutes':{u:t['seconds']//60 for u,t in timings.items() if t['basis']=='sample-moji-estimate'}},ensure_ascii=False),flush=True)

if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument('--workbook-links',action='store_true',help='Refresh only workbook navigation and set metadata')
    mode.add_argument('--estimate-sample-timers',action='store_true',help='Compare current text counts with approved sample minutes without writing files')
    args=parser.parse_args()
    if args.estimate_sample_timers:
        print(json.dumps(estimate_sample_timers(),indent=2))
    elif args.workbook_links:
        from rebuild import install
        updates=workbook_pages()
        install(updates)
        print(json.dumps({'changed_files':sorted(updates)}))
    else:refresh()
