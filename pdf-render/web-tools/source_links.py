"""Public source links, using the already installed principal bindings."""
import html
import json
from functools import cache
from pathlib import Path
from urllib.parse import quote
from h28_identity import SAMPLES
from package_paths import ROOT
from public_paths import stem, html_path, site_pdf
from release_contract import owner, registered_workbooks
from unit_identity import canonical_unit

OFFICIAL_DOWNLOAD = 'https://www.jlpt.jp/samples/sampleindex.html'
OFFICIAL_SAMPLE_DOWNLOAD = 'https://www.jlpt.jp/samples/sample09.html'
MIRROR_WORKBOOKS = True
MIRROR_ROOT = 'https://github.com/astraJLPT/astraJLPT-Editorial/tree/main/additional-assets/OfficialDownloads'
MIRROR_TITLE = "The JLPT website is PWNED lol, when they're back up this will hyperlink them"


def official_url(unit):
    unit = canonical_unit(unit)
    if unit in SAMPLES:
        return OFFICIAL_SAMPLE_DOWNLOAD
    book = registered_workbooks().get(unit)
    if book:
        if MIRROR_WORKBOOKS:
            return f"{MIRROR_ROOT}/{book['publication_year']}/{book['level']}"
        return OFFICIAL_DOWNLOAD
    return None


def official_link(unit, css_class=''):
    url = official_url(unit)
    if not url:
        return ''
    cls = f' class="{css_class}"' if css_class else ''
    title = f' title="{html.escape(MIRROR_TITLE, quote=True)}"' if url.startswith(MIRROR_ROOT + '/') else ''
    return f'<a{cls} href="{url}" target="_blank" rel="noopener"{title}>Official Download ↗</a>'


def principal_target(row, assets):
    """Principal bindings use logical site paths even for repository-only PDFs."""
    unit = row['unit']
    pdfs = [a['path'] for a in assets[unit] if a['path'].lower().endswith('.pdf')]
    if pdfs and all((ROOT/'astraJLPT'/path).is_file() for path in pdfs):
        return pdfs[0] if len(pdfs) == 1 else 'sources/' + stem(unit) + '.html'
    if len(pdfs) == 1 and (ROOT/'additional-assets/principals'/Path(pdfs[0]).name).is_file():
        return None
    raise ValueError('Missing or incomplete principal PDFs: ' + unit)


def repository_principal_url(assets):
    for asset in assets:
        source = Path(asset['path'])
        if asset['role'] == 'principal' and source.suffix.lower() == '.pdf':
            path = Path('additional-assets/principals') / source.name
            if (ROOT / path).is_file():
                return 'https://github.com/astraJLPT/astraJLPT-Editorial/blob/main/' + quote(path.as_posix())
    raise ValueError(f'Missing repository principal: {assets}')


@cache
def installed_principals():
    return json.loads((ROOT/'pdf-render/contracts/principal-assets.json').read_bytes())


def source_row(unit):
    return {'unit': unit, 'public_class': owner(unit)['public_output']['class']}


def document_links(row, assets, *, catalog):
    """Use identical PDF and witness destinations in both navigation surfaces."""
    unit = row['unit']
    pdf_class = ' class="start-link"' if catalog else ''
    source_class = 'start-link developer-only' if catalog else ''
    links = ''.join(
        f'<a{pdf_class} data-rubi-only="{mode}" href="../{site_pdf(unit, edition)}" '
        'target="_blank" rel="noopener">PDF ↗</a>'
        for mode, edition in [('show', 'regular'), ('hide', 'norubi')])
    links += official_link(unit, source_class)
    target = principal_target(row, assets)
    url = '../' + target if target else repository_principal_url(assets[unit])
    label = 'Open principal source' if target else 'Open GitHub principal source'
    cls = f' class="{source_class}"' if source_class else ''
    return links + f'<a{cls} href="{html.escape(url, quote=True)}" target="_blank" rel="noopener">{label} ↗</a>'


def launch_links(row, assets):
    return ('<div class="paper-launch-links">'
            f'<a class="start-link" href="../{html_path(row["unit"])}">Start paper →</a>'
            + document_links(row, assets, catalog=True) + '</div>')


def paper_navigation(unit, date):
    label = '<span class="rendition-label" data-rubi-only="hide"> · no rubi</span>'
    return ('<div class="paper-nav"><a href="../levels/'+date['catalog_level']+'.html">← '+date['level']+' papers</a><span>'
            + date['level']+' <span class="muted">/</span> '+date['sitting']+label+'</span>'
            + document_links(source_row(unit), installed_principals(), catalog=False)
            + f'<a class="developer-only" href="../reviews/{unit}.html">Review</a></div>')


def source_pages(catalog, assets, themes, shell, write):
    labels = {'vocabulary_questions': 'Vocabulary', 'grammar_questions': 'Grammar',
              'reading_questions': 'Reading', 'principal': 'Principal source'}
    for row in catalog:
        target = principal_target(row, assets)
        if not target or not target.startswith('sources/'):
            continue
        title = row['level'] + ' · ' + row['sitting']
        links = ''.join('<li><a href="../' + html.escape(a['path'], quote=True)
                        + '" target="_blank" rel="noopener">'
                        + html.escape(labels.get(a['role'], a['role'].replace('_', ' ').title()))
                        + ' PDF ↗</a></li>' for a in assets[row['unit']]
                        if a['path'].lower().endswith('.pdf'))
        body = ('<main id="content" class="source-page"><a class="back-link" href="../levels/'
                + row['catalog_level'] + '.html">← ' + row['level'] + ' papers</a><h1>'
                + html.escape(title) + '</h1><h2>Principal source PDFs</h2>'
                + '<p>This workbook has separate written-section PDFs.</p><ul>' + links
                + '</ul><p>' + official_link(row['unit']) + '</p></main>')
        write(target, shell('Principal sources · ' + title, body, themes, '../'))
