"""Recheck role-specific Han trimming against every installed page.

Run from the repository root with Playwright available to Node. With --baseline
the six candidates are rebuilt from the pre-trim WOFF2 files in that Git commit
and compared byte-for-byte, including the retained glyph and metric checks.
"""
import argparse, hashlib, json, re, subprocess
from pathlib import Path
from io import BytesIO
from fontTools.ttLib import TTFont
from font_subsets import SITE, ROOT, subset_payload

CONTRACT=ROOT/'pdf-render/contracts/reader-font-roles.json'
FACES=tuple(prefix+'-0.woff2' for prefix in (
    '05817e8ecde26621','1fd6d7dddab714f8','5905a6fb914d6f27',
    '8563d912f7a90640','b338caa746daa6ac','cf33366000ee2314'))

def han(cp):
    return 0x3400<=cp<=0x9fff or 0xf900<=cp<=0xfaff or 0x20000<=cp<=0x323af

def demand(site,scan):
    assets=site/'assets'
    # Keep generated labels and literals in every selected face. UI text and
    # all character classes except Han stay outside this optimization.
    common='国語文法読解一二三四五六七八九十百千問題練習例答注正誤番号第年月日分終了時間'
    for pattern in ('*.js','*.css'):
        for path in assets.glob(pattern):
            text=path.read_text('utf8')
            common+=text+''.join(chr(int(m[1],16)) for m in re.finditer(
                r'\\(?:u([0-9a-fA-F]{4}))' if pattern=='*.js' else r'\\([0-9a-fA-F]{1,6})',text)
                if int(m[1],16)<=0x10ffff)
    shared=set(map(ord,common))
    return {name:shared|set(map(ord,scan['characters'].get(name,''))) for name in FACES}

def scan_pages(site):
    script=Path(__file__).with_name('font_roles.cjs')
    result=json.loads(subprocess.check_output(['node',str(script),str(site)]))
    if result['pages']!=sum('assets/fonts' in p.read_text('utf8') for p in site.rglob('*.html')):
        raise ValueError('Incomplete font profile scan')
    return result

def candidate(payload,needed):
    with TTFont(BytesIO(payload)) as old:
        keep={cp for cp in old.getBestCmap() if not han(cp) or cp in needed}
    data,proof=subset_payload(payload,keep)
    with TTFont(BytesIO(payload)) as old,TTFont(BytesIO(data)) as new:
        dropped=set(old.getBestCmap())-set(new.getBestCmap())
        if not all(map(han,dropped)) or dropped&needed:
            raise ValueError('Unexpected glyph loss')
    return data,''.join(map(chr,sorted(dropped))),proof

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--baseline',help='Git revision with the approved, broader web font subsets')
    args=parser.parse_args()
    plan=json.loads(CONTRACT.read_bytes())
    scan=scan_pages(SITE)
    for name,needed in demand(SITE,scan).items():
        removed=plan['removed'][name]
        conflict=set(map(ord,removed))&needed
        if conflict:
            raise ValueError(f'{name} now needs removed characters '+''.join(map(chr,sorted(conflict))))
        if args.baseline:
            original=subprocess.check_output(['git','show',args.baseline+':astraJLPT/assets/fonts/'+name],cwd=ROOT)
            data,dropped,_=candidate(original,needed)
            if data!=(SITE/'assets/fonts'/name).read_bytes() or dropped!=removed:
                raise ValueError('Shared font differs from verified subset: '+name)
    print(scan['pages'],'pages checked,',len(FACES),'shared faces verified')

if __name__=='__main__':main()

