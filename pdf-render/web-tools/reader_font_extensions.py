"""Extend compact web fonts for new papers without replacing earlier font payloads."""
from io import BytesIO
import hashlib,json
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
from package_paths import BASE,resource

CONTRACT=BASE/'contracts/reader-font-extensions.json'

def extension_rules(model,site,source_bindings):
    records=json.loads(CONTRACT.read_bytes()).get(model.get('unit'),{})
    rules=[]
    for name,logical in source_bindings.items():
        if logical not in records:continue
        row=records[logical];target=site/row['path']
        if not target.resolve().is_relative_to((site/'assets/fonts').resolve()):
            raise ValueError('Web font extension escapes the font directory')
        from font_profiles import font_digest
        if font_digest(target)!=row['sha256']:raise ValueError('Changed web font extension: '+str(target))
        points=','.join('U+'+format(c,'X') for c in row['codepoints'])
        href=row['path'].removeprefix('assets/')+'?v='+row['sha256'][:12]
        rules.append(f'@font-face{{font-family:"{name}";src:url("{href}") format("woff2");'
                     f'font-display:swap;font-weight:400;unicode-range:{points};}}')
    return rules


def unused_han(model):
    """Honor verified omissions only for the unchanged, role-scanned papers.

    A new or edited paper keeps the conservative full-document discovery path.
    The shared role scan separately checks layout changes across all readers.
    """
    plan=json.loads((BASE/'contracts/reader-font-roles.json').read_bytes())
    expected=plan['documents'].get(model.get('unit'))
    if not expected:return {}
    document=json.dumps(model['document'],ensure_ascii=False,sort_keys=True,separators=(',',':'))
    if hashlib.sha256(document.encode()).hexdigest()!=expected:return {}
    return plan['removed']


def prepare(model,site):
    """Find uncovered authored characters in the native font and subset their original outlines."""
    from font_profiles import role_specs,logical_font_target,installed_asset,font_digest
    from ruby_core import iter_fields,Projection
    from fontTools.pens.recordingPen import DecomposingRecordingPen
    characters=set()
    for field in iter_fields(model['document']):
        p=Projection(field['value'])
        characters.update(ord(c) for c in p.text+''.join(r['reading'] for r in p.ruby) if not c.isspace())
    omissions=unused_han(model)
    styles=model['style'];records={};outputs={};seen=set()
    for spec in role_specs(model).values():
        path=resource(spec.get('path',styles['fonts'].get(spec.get('source',''),'')))
        source=font_digest(path);index=spec.get('font_index',0);logical=logical_font_target(source,index)
        if logical in seen:continue
        seen.add(logical)
        asset=Path(installed_asset(logical,site))
        required=characters-set(map(ord,omissions.get(asset.name,'')))
        with TTFont(site/asset) as installed, TTFont(path,fontNumber=index,recalcTimestamp=False) as original:
            missing=sorted((required & original.getBestCmap().keys())-installed.getBestCmap().keys())
            if not missing:continue
            source_glyphs=original.getGlyphSet()
            def outlines(font,glyphs):
                result={}
                for c in missing:
                    glyph=font.getBestCmap()[c];pen=DecomposingRecordingPen(glyphs);glyphs[glyph].draw(pen)
                    result[c]=(pen.value,font['hmtx'][glyph],font['vmtx'][glyph] if 'vmtx' in font else None)
                return result
            expected=outlines(original,source_glyphs)
            options=subset.Options();options.flavor='woff2';options.layout_features=['*'];options.recalc_timestamp=False
            sub=subset.Subsetter(options=options);sub.populate(unicodes=missing);sub.subset(original)
            original.flavor='woff2';output=BytesIO();original.save(output);data=output.getvalue()
            with TTFont(BytesIO(data)) as new:
                if set(new.getBestCmap())!=set(missing) or outlines(new,new.getGlyphSet())!=expected:
                    raise ValueError('Font extension changed a source outline or advance: '+logical)
            sha=hashlib.sha256(data).hexdigest();name=f'assets/fonts/{source[:16]}-{index}-{sha[:16]}.woff2'
            records[logical]={'source_sha256':source,'font_index':index,'codepoints':missing,'path':name,'sha256':sha}
            outputs[name]=data
    return records,outputs
