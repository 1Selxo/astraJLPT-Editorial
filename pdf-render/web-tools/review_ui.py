"""Human-readable views of the existing registers. Never writes audit data."""
import base64
import binascii
import difflib
import hashlib
import html
import json
import re
from collections import defaultdict
from pathlib import Path
from public_paths import html_path
from review_json import json_text

SITE = Path(__file__).resolve().parents[2] / 'astraJLPT'
ILLUSTRATIONS = SITE / 'assets/illustrations'
IMAGE_DATA=re.compile(r"""data:image/[a-zA-Z0-9.+-]+;base64,([A-Za-z0-9+/=]+)(?=[\s\\"'&<>)]|$)""")

def link_evidence_images(escaped,illustrations=ILLUSTRATIONS):
    """Replace complete data URLs in escaped evidence text only when the published bytes match."""
    def link(match):
        try:
            data=base64.b64decode(match[1],validate=True)
        except binascii.Error:
            return match[0]
        digest=hashlib.sha256(data).hexdigest()
        for path in illustrations.glob(digest[:20]+'.*'):
            if path.is_file() and path.read_bytes()==data:
                return f'<a href="../assets/illustrations/{html.escape(path.name)}">image SHA-256 {digest}</a>'
        return match[0]
    return IMAGE_DATA.sub(link,escaped)

def esc(value):return html.escape(str(value),quote=True)
def evidence_text(value):return link_evidence_images(esc(value))
def value_text(value):
    if value is None:return 'Not recorded'
    if isinstance(value,dict) and 'html'in value:return value['html']
    return value if isinstance(value,str) else json.dumps(value,ensure_ascii=False,indent=2)

def comparison(before,after):
    a,b=value_text(before),value_text(after); ops=difflib.SequenceMatcher(None,a,b,autojunk=False).get_opcodes()
    changed=[op for op in ops if op[0]!='equal'];first=changed[0] if changed else ('equal',0,120,0,120)
    def excerpt(old):
        text=a if old else b;begin=max(0,first[1 if old else 3]-90);end=min(len(text),first[2 if old else 4]+140)
        out='…' if begin else ''
        for kind,i,j,k,l in ops:
            start,stop=(i,j) if old else (k,l);s=evidence_text(text[max(begin,start):min(end,stop)]) if min(end,stop)>max(begin,start) else ''
            out+=f'<mark class="diff-{"old"if old else"new"}">{s}</mark>' if kind!='equal' and s else s
        return out+('…' if end<len(text) else '')
    return excerpt(True),excerpt(False)

def evidence_label(e,source_links):
    """A citation does not inherit the principal of the surrounding case."""
    label=esc(e.get('source_label','Source'))
    url=e.get('url')
    if url and url.startswith(('https://','http://')):
        return f'<a href="{esc(url)}" target="_blank" rel="noopener">{label}</a>'
    pages=e.get('physical_pages',[])
    if e.get('sha256'):
        selected=source_links.get(e['sha256'])
    else:
        selected=source_links.get(e.get('witness_id')) or source_links.get(e.get('path'))
    if selected and e.get('availability')!='reference_only':
        href=selected+('#page='+str(pages[0]) if pages else '')
        return f'<a href="{esc(href)}" target="_blank" rel="noopener">{label}</a>'
    if pages:
        label+=' · physical '+('page ' if len(pages)==1 else 'pages ')+esc(', '.join(map(str,pages)))
    return label

def registers(m,registers,principal,decorate,source_links=None):
    # Keep digest lookups private to citations. The page lists public source roles.
    source_links=dict(source_links or {})
    for asset in m.get('web_principal_assets',[]):
        source_links[asset['sha256']]=source_links[asset['role']]
    english_only = json.loads((SITE / 'locale/internal/english-only.json').read_bytes())
    coverage_note = english_only.get('review.paperNote.' + m['unit'])
    by_item=defaultdict(list);mapping={};order=[];allitems={}
    for section in m['document']['sections']:
        order.append(section['id']);allitems[section['id']]=section
        for item in section['items']:order.append(item['id']);allitems[item['id']]=item
    for kind,rows in registers.items():
        for row in rows:by_item[row.get('item_id')].append((kind,row))
    groups=[]
    for target in sorted(by_item,key=lambda k:order.index(k) if k in order else -1):
        rows=by_item[target];anchor='review-'+(target or 'coverage');mapping[target]=anchor
        flags=set();blocks=[]
        for kind,row in rows:
            difference=kind=='principal_differences';status='difference' if difference else row.get('status','unresolved');flags.add(status)
            rid=kind+'-'+row.get('difference_id',row.get('case_id'));p=row.get('principal',{});old=p.get('reading') if difference else row.get('before');new=row.get('editorial_reading') if difference else row.get('current_value')
            old_label='Principal' if difference else 'Before'
            if not difference and old is None:
                old_label='Alternative'
                old=next((a['value'] for a in row.get('alternatives',[]) if 'value'in a),None)
            left,right=comparison(old,new);status_label='Principal difference' if difference else status.replace('_',' ').capitalize()
            if old is None:left='No alternative recorded';right=evidence_text(value_text(new))
            where=p.get('locator',row.get('context',''));pages=p.get('physical_pages',[])
            selected=source_links.get(p.get('witness_id'),source_links.get(p.get('path'),principal))
            link=selected+('#page='+str(pages[0]) if pages else '')
            evidence=''
            for e in row.get('evidence',[]):
                label=evidence_label(e,source_links)
                evidence+=f'<li>{label} · {esc(e.get("locator",""))}<p>{evidence_text(e.get("reading",""))}</p></li>'
            uncertainty=f'<p class="remaining"><strong>Remaining uncertainty</strong><br>{esc(row["remaining_uncertainty"])}</p>' if row.get('remaining_uncertainty') else ''
            blocks.append(f'<div class="review-record" id="{esc(rid)}"><div class="review-label">{status_label} · {esc(row.get("field",""))} · {esc(row.get("comparison_confidence",row.get("confidence","")))}</div><div class="comparison"><div><h4>{old_label}</h4><pre>{left}</pre></div><div><h4>Editorial</h4><pre>{right}</pre></div></div><p>{esc(row.get("rationale",""))}</p>{uncertainty}<a href="{esc(link)}" target="_blank" rel="noopener">Source ↗</a> <span class="control-help">{esc(where)}</span>'+('<ul class="evidence-list">'+evidence+'</ul>' if evidence else '')+f'<details><summary>Full published record · {esc(rid)}</summary><pre>{link_evidence_images(json_text(row))}</pre></details></div>')
        item=allitems.get(target);preview=''
        if target is None and coverage_note:
            preview = f'<p class="coverage-notice">{esc(coverage_note)}</p>'
        if item:
            preview=decorate(item.get('stem',item.get('content',item.get('heading',''))))
            if 'stem'in item:preview+='<ol>'+''.join('<li>'+decorate(o)+'</li>' for o in item['options'])+'</ol><p>Editorial key: '+str(item['key'])+'</p>'
            preview='<details class="review-context"><summary>Current editorial context</summary><div lang="ja">'+preview+'</div></details>'
        groups.append(f'<section class="review-group" id="{anchor}" data-kinds="{" ".join(sorted(flags))}"><div class="review-group-heading"><h2>{esc(target or "Paper coverage")}</h2><a href="../{html_path(m["unit"])}#{esc(target or "content")}">Open in paper →</a></div>{preview}{"".join(blocks)}</section>')
    controls='<div class="review-controls"><label>Show <select id="review-filter"><option value="all">All records</option><option value="difference">Principal differences</option><option value="unresolved">Unresolved cases</option><option value="provisional_fix">Provisional fixes</option></select></label><label>Find <input id="review-search" type="search" placeholder="Item, wording, evidence…"></label></div><p id="review-count" class="control-help" role="status"></p>'
    return controls+''.join(groups),mapping
