"""Line-break opportunities for printed notes in a completed reader fragment."""
import re
from itertools import groupby

from bs4 import BeautifulSoup, NavigableString


LITERAL = re.compile(r'[（(][ \u3000]*注[ \u3000]*[0-9０-９]*[ \u3000]*[）)]')
SKIP_CLASSES = {'sr-only', 'visual-only', 'old-note-label', 'annotation-label',
                'literal-note-label', 'vertical-frame'}


def literal_labels(soup):
    """Bind a literal label across its Japanese punctuation and typeset digit."""
    changed = False
    parents = {id(t.parent): t.parent for t in soup.find_all(string=re.compile('注'))}
    for parent in parents.values():
        if any(p.name in ('rt', 'rp', 'svg') or p.get('aria-hidden') == 'true'
               or SKIP_CLASSES.intersection(p.get('class', ())) for p in (parent, *parent.parents)):
            continue
        def inline(n):
            return isinstance(n, NavigableString) or (
                'tex-latin' in n.get('class', ()) and n.string is not None
                and re.fullmatch(r'[0-9０-９()（）]+', n.string))
        for eligible, nodes in groupby(list(parent.contents), key=lambda n: bool(inline(n))):
            if not eligible:
                continue
            runs = []
            text = ''
            for n in nodes:
                value = str(n) if isinstance(n, NavigableString) else n.string
                runs.append((len(text), len(text) + len(value), n))
                text += value
            matches = list(LITERAL.finditer(text))
            if not matches:
                continue
            edges = sorted({i for match in matches for i in match.span()})
            pieces = []
            for a, b, n in runs:
                cuts = [a, *(i for i in edges if a < i < b), b]
                if len(cuts) == 2:
                    pieces.append((a, b, n))
                    continue
                assert isinstance(n, NavigableString)
                parts = [(x, y, NavigableString(text[x:y])) for x, y in zip(cuts, cuts[1:])]
                n.replace_with(*(part for _, _, part in parts))
                pieces.extend(parts)
            for match in matches:
                first, *rest = [n for a, b, n in pieces if match.start() <= a < b <= match.end()]
                label = first.wrap(soup.new_tag('span', attrs={'class': 'literal-note-label'}))
                for n in rest:
                    label.append(n.extract())
                changed = True
    return changed


def reflow_note_markup(markup):
    """Keep source text, ruby and the widths of printed word gaps intact."""
    if '注' not in markup and 'old-reference-label' not in markup:
        return markup
    # Whitespace-only nodes can hold authored glossary breaks and word gaps.
    soup = BeautifulSoup(markup, 'html.parser', preserve_whitespace_tags={'div', 'section', 'p', 'pre', 'textarea'})
    changed = literal_labels(soup)
    for mark in soup.select('u[data-reference-label] > .old-reference-label'):
        if not re.fullmatch('[①-⑳]', mark.get_text()) or mark.find_parent(class_='vertical-frame'):
            continue
        # An inline nowrap span still allows WebKit to break before a ruby.
        # Bind just the opening ruby and any explicit descent to the circle.
        group = []
        for n in mark.next_siblings:
            group.append(n)
            if n.name == 'ruby':
                anchor = mark.wrap(soup.new_tag('span', attrs={'class': 'old-reference-start'}))
                for child in group:
                    anchor.append(child.extract())
                changed = True
                break
            if (n.name and 'old-reference-clearance' not in n.get('class', ())) or (not n.name and n.strip()):
                break
    for colon in soup.select('.reading-notes [data-note-definition-colon]'):
        # Separate the definition from a following ruby. Otherwise some
        # engines carry the headword, colon and first definition ruby together.
        if getattr(colon.next_sibling, 'name', None) == 'ruby':
            colon.insert_after(soup.new_tag('wbr', attrs={'class': 'glossary-break'}))
            changed = True
        term = colon.previous_sibling
        while getattr(term, 'name', None) == 'ruby' and getattr(term.previous_sibling, 'name', None) == 'ruby':
            previous = term.previous_sibling
            term.insert_before(soup.new_tag('wbr', attrs={'class': 'glossary-break'}))
            changed = True
            term = previous
    return str(soup) if changed else markup


def index_original_note_lines(blocks, index, minimum_size=8):
    """Index body lines ending in or immediately after a fullwidth note.

    Require a complete PDF line match, including punctuation, before using any
    break in HTML. Ruby and vertical text belong to a different baseline.
    """
    runs = [s for b in blocks for line in b.get('lines', ())
            if line.get('dir') == (1., 0.) for s in line['spans'] if s['size'] >= minimum_size]
    if not any('注' in s['text'] for s in runs):
        return
    rows = []
    for s in runs:
        x, y = s['origin']
        row = next((r for r in rows if abs(r[0] - y) < 2), None)
        if row is None:
            row = (y, [])
            rows.append(row)
        row[1].append((x, s['text']))
    lines = [re.sub(r'\s+', '', ''.join(t for _, t in sorted(r))) for _, r in sorted(rows)]
    for i, (line, following) in enumerate(zip(lines, lines[1:])):
        edge = len(line)
        if any(m.start() < edge <= m.end() + 2 for m in re.finditer(r'（注[\d０-９]*）', line + following[:8])):
            for start in range(i + 1):
                if lines[start]:
                    index.setdefault(lines[start][:4], []).append(lines[start:i + 1])


def mark_original_note_lines(markup, index):
    """Record verified PDF offsets without reserializing the reader fragment."""
    if not index or 'literal-note-label' not in markup:
        return markup
    def mark(match):
        opening, body = match.groups()
        if 'literal-note-label' not in body or 'data-original-note-lines=' in opening:
            return match[0]
        p = BeautifulSoup(body, 'html.parser')
        for el in p.select('rt,rp,.sr-only,.visual-only,[aria-hidden=true]'):
            el.decompose()
        text = re.sub(r'\s+', '', p.get_text())
        if text.startswith(('（注', '(注')):
            return match[0]
        lines = max((ls for ls in index.get(text[:4], ()) if text.startswith(''.join(ls))), key=len, default=())
        if not lines:
            return match[0]
        sizes = ' '.join(str(len(line)) for line in lines)
        return opening[:-1] + f' data-original-note-lines="{sizes}">' + body + '</p>'
    return re.sub(r'(<p(?:\s[^>]*|)>)(.*?)</p>', mark, markup, flags=re.S)
