"""Reflow the printed labels and source credits in horizontal passages."""
from itertools import pairwise
import re
import unicodedata

from bs4 import NavigableString
from model import Projection
from note_definitions import label_runs


def separate_passage_heading(soup, first_line_indent, style):
    """Split a modern reading's leading number before inline font and ruby layout."""
    paragraph = soup.find(recursive=False)
    if not paragraph or paragraph.name != 'p' or not paragraph.contents:
        return
    first = paragraph.contents[0]
    if not isinstance(first, NavigableString):
        return
    label = re.match(r'([（(][0-9０-９]{1,2}[）)])[ \t]*', first)
    if not label:
        return
    rest = first[label.end():]
    if not rest.strip():
        following = next((n for n in first.next_siblings if n.name or n.strip()), None)
        if following is None or following.name == 'br':
            return

    # TeX discards the half-em side bearing of opening Japanese punctuation.
    from semantic_html import add_style
    heading = soup.new_tag('p', attrs={'class': 'passage-label', 'style': 'text-spacing-trim:trim-start'})
    heading.string = label[1]
    paragraph.insert_before(heading)
    if rest:
        first.replace_with(rest)
    else:
        first.extract()
    if first_line_indent != style['paragraph_indent_em']:
        add_style(paragraph, text_indent=f'calc(var(--nominal-em) * {first_line_indent})')
    # A bound scene ends its own printed paragraph before the prose resumes.
    scene = paragraph.contents[0]
    if scene.name == 'span' and scene.get('data-paragraph-role') == 'scene':
        from paragraph_layout import DEFAULTS
        scene_indent = style.get('paragraph_roles', DEFAULTS)['scene']['indent_em']
        if scene.next_sibling is not None:
            lead = soup.new_tag('p')
            paragraph.insert_before(lead)
            lead.append(scene.extract())
        add_style(scene, margin_left=f'calc(var(--nominal-em) * {scene_indent})')
    opening = heading.find_next_sibling()
    if opening.get_text(strip=True).startswith(('「', '『', '（', '【')):
        add_style(opening, text_spacing_trim='trim-start')


def split_passage_paragraphs(container):
    """Match the native collapse of successive paragraph breaks in ordinary prose."""
    def plain_break(node):
        return node.name == 'br' and not node.attrs and not node.contents

    if any(br.attrs and not br.has_attr('data-vertical-soft-break')
           for br in container.find_all('br', recursive=False)):
        return
    children = (n for n in container.contents if n.name or n.strip())
    if not any(plain_break(a) and plain_break(b) for a, b in pairwise(children)):
        return
    from section_layout import flow_lines
    lines = [p for p in flow_lines(list(container.contents))
             if p.name != 'p' or p.attrs or any(n.name or n.strip() for n in p.contents)]
    if container.name == 'p':
        attrs = dict(container.attrs)
        identity = attrs.pop('id', None)
        for line in lines:
            line.attrs.update(attrs)
        if identity and lines:
            lines[0]['id'] = identity
        container.replace_with(*lines)
    else:
        container.clear()
        container.extend(lines)


def glossary_breaks(soup):
    """Remove empty lines only between consecutive numbered glossary entries."""
    def number(nodes):
        for node in nodes:
            if not node.name:
                continue
            label = node if node.has_attr('data-bound-definition') else node.find(attrs={'data-bound-definition': True})
            if label is not None and label['data-number']:
                return int(label['data-number'])
        return None

    for parent in [soup, *soup.select(':has(> br)')]:
        rows = [[]]
        breaks = []
        for node in parent.contents:
            if node.name == 'br' and not node.contents:
                breaks.append(node)
                rows.append([])
            else:
                rows[-1].append(node)
        occupied = [i for i, row in enumerate(rows) if any(n.name or n.strip() for n in row)]
        for left, right in pairwise(occupied):
            if right == left + 1:
                continue
            previous = number(rows[left])
            if previous is not None and number(rows[right]) == previous + 1:
                for extra in breaks[left+1:right]:
                    extra.decompose()


def glossary_label(projection, row):
    """Paint one bound label while keeping its exact source runs in reading order."""
    for index, (a, b) in enumerate(label_runs(projection, row['start'], row['body_start'])):
        literal = '<span class="glossary-label-source sr-only">' + projection.raw[a:b] + '</span>'
        if index == 0:
            gap = ' data-word-gap=""' if row['gap'] else ''
            bound = ' data-bound-definition=""' if 'term' in row else ''
            literal = (f'<span aria-hidden="true" class="glossary-label" data-number="{row["label"]}"'
                       f'{gap}{bound}></span>' + literal)
        yield a, b, literal


def first_base_text(word):
    excluded = {id(text) for element in word.select('rt,rp,.visual-only,.sr-only,[aria-hidden=true]')
                for text in element.strings}
    return next(text for text in word.strings if text.strip() and id(text) not in excluded)


def attach_marker(soup, word, label, *, glossary=False, size=None, clearance=0):
    """Keep a zero-advance marker on the first glyph, even inside source ruby."""
    first = first_base_text(word)
    begin = len(first) - len(first.lstrip())
    end = begin + 1
    while end < len(first) and unicodedata.category(first[end]).startswith('M'):
        end += 1
    start = soup.new_tag('span', attrs={'class': 'passage-marker-start'})
    slot = soup.new_tag('span', attrs={'class': 'passage-marker', 'aria-hidden': 'true'})
    classes = ['passage-marker-text', 'annotation-label' if glossary else 'reference-label']
    underline = first.find_parent('u')
    if (glossary and underline and re.fullmatch('[①-⑳]', underline.get('data-reference-label', ''))
            and first is first_base_text(underline)
            and (reference := underline.select_one(':scope > .old-reference-label')) is not None):
        classes.append('shared-reference-note')
        # A breakable term can move its first glyph to the next line. Keep
        # the circle and any printed clearance inside that glyph's nowrap span.
        reserve = reference.find_next_sibling()
        anchor = start
        ruby = first.find_parent('ruby')
        if ruby and ruby.find_parent('u') is underline:
            # Keep the decorative glyph out of the ruby base and its reading.
            anchor = ruby.wrap(soup.new_tag('span', attrs={'class': 'old-reference-start'}))
        anchor.insert(0, reference.extract())
        if reserve and 'old-reference-clearance' in reserve.get('class', []):
            anchor.insert(1, reserve.extract())
    ink = soup.new_tag('span', attrs={'class': classes, 'data-label': label})
    styles = []
    if size:
        styles.append('font-size:' + size)
    if clearance:
        styles.append(f'padding-bottom:calc(var(--point) * {clearance})')
    if styles:
        ink['style'] = ';'.join(styles)
    slot.append(ink)
    start.extend([slot, NavigableString(first[begin:end])])
    first.replace_with(NavigableString(first[:begin]), start, NavigableString(first[end:]))


def present_annotations(soup, *, horizontal, references):
    publisher_notes = False
    for term in soup.select('[data-note-label]'):
        label = term['data-note-label']
        positioned = horizontal and term.find_parent(class_='vertical-frame') is None
        classes = [*term.get('class', []), 'annotated-term']
        base = soup.new_tag('span', attrs={'class': 'annotation-base'})
        base.extend(list(term.contents))
        term.append(base)
        if positioned:
            publisher_notes = publisher_notes or base.select_one('.issuer-note') is not None
            classes.append('inline-note')
            attach_marker(soup, base, label, glossary=True)
        term['class'] = classes
        # Keep the actual marker in reading and copy order. The positioned
        # glyph is painted from data-label and adds no text to the ruby base.
        note = soup.new_tag('span', attrs={'class': 'sr-only' if positioned else 'annotation-label'})
        note.string = label
        term.append(note)

    if publisher_notes:
        # The native note transform splits the original positioning wrapper
        # at the lexical boundary. A leftover fragment can contain text (を).
        for shell in soup.select('span.issuer-note'):
            positioned = shell.find('span', style=re.compile(r'position\s*:\s*absolute'))
            if positioned and positioned.get_text(strip=True):
                continue
            if positioned and not positioned.contents:
                positioned.decompose()
            shell.unwrap()

    if not horizontal:
        return
    # Only this block's editorial bindings authorize moving a prefix. A
    # question can quote exactly the same circled text and underline inline.
    for row in references:
        if row.get('source_placement', 'prefix') != 'prefix':
            continue
        label = row['label']
        matches = [u for u in soup.find_all('u')
                   if isinstance(u.previous_sibling, NavigableString)
                   and u.previous_sibling.rstrip().endswith(label)
                   and Projection({'html': str(u)}).text == row['text']]
        if len(matches) != 1:
            raise ValueError('Expected one adjacent underline reference for ' + label)
        word, = matches
        previous = word.previous_sibling
        before, _, space = previous.rpartition(label)
        literal = soup.new_tag('span', attrs={'class': 'sr-only source-literal'})
        literal.string = label
        previous.replace_with(NavigableString(before), literal, NavigableString(space))
        attach_marker(soup, word, label, clearance=row.get('clearance_below_pt', 0))

    clearance = {row['label']: row.get('clearance_below_pt', 0) for row in references
                 if row.get('source_placement') in ('css_below', 'css_column')}
    for word in soup.select('span > u'):
        shell = word.parent
        marker = word.find_next_sibling()
        if not marker or marker.name != 'span' or not re.fullmatch('[①-⑳]', marker.get_text()):
            continue
        children = [child for child in shell.contents if child.name or child.strip()]
        style = re.sub(r'\s+', '', shell.get('style', ''))
        below = 'display:inline-block' in style and 'position:relative' in style
        column = 'display:inline-flex' in style and 'flex-direction:column' in style
        if children != [word, marker] or not (below or column):
            continue
        size = re.search(r'font-size\s*:\s*([^;]+)', marker.get('style', ''))
        text = marker.get_text()
        attach_marker(soup, word, text, size=size[1].strip() if size else None,
                      clearance=clearance.get(text, 0))
        marker.attrs.pop('style', None)
        marker['class'] = ['sr-only']
        shell.unwrap()


def citation_breaks(soup):
    """Offer URL component breaks without changing the literal or its font runs."""
    for url in soup.select('[data-citation-url="breakable"]'):
        text = url.get_text()
        authority = text.index('://') + 3
        offset = 0
        for node in list(url.strings):
            start = 0
            pieces = []
            for match in re.finditer(r'[/\?&=]', node):
                end = match.end()
                if authority < offset + end < len(text.rstrip('>〉》')):
                    pieces.extend([NavigableString(node[start:end]), soup.new_tag('wbr')])
                    start = end
            offset += len(node)
            if pieces:
                node.replace_with(*pieces, NavigableString(node[start:]))
