"""Build the listening sections in the installed static readers, without fetching audio."""
import argparse
import calendar
import hashlib
import io
import json
import re
from html import escape
from pathlib import Path

from PIL import Image
from listening_import import REPO, REV, require, sessions

ROOT = Path(__file__).resolve().parents[2]
SITE = ROOT / 'astraJLPT'
SRC = ROOT / 'pdf-render/web-src'
BEGIN, END = '<!-- listening:start -->', '<!-- listening:end -->'
LINK = '<a href="#listening" lang="ja">聴解</a>'
STANDALONE = {f'N{n}_{date}' for n in (1, 2, 3) for date in ('07_2011', '12_2016')}


def digest(data):
    return hashlib.sha256(data).hexdigest()[:16]


def choices(group, key, label, answers):
    rows = group['printed'] or [[''] * (group['spoken'] or 4)]
    result = []
    for part, row in enumerate(rows, 1):
        title = f'質問{part}' if len(rows) > 1 else ''
        style = 'printed' if row[0] else 'numbers'
        answer = next(answers)
        require(answer == '?' or answer in '1234'[:len(row)], f'Invalid answer for {key}-{part}')
        attr = '' if answer == '?' else f' data-answer="{answer}"'
        result.append(f'<fieldset class="listen-choices {style}" lang="ja"{attr}><legend><span class="sr-only">{label} </span>{title}</legend>')
        for i, option in enumerate(row, 1):
            result.append(f'<label><input type="radio" name="{key}-{part}" value="{i}">'
                          f'<span><b>{i}</b>{escape(option)}</span></label>')
        result.append('<span class="listen-feedback" lang="en" hidden></span></fieldset>')
    return ''.join(result)


def transcript(cues, ids):
    lines = []
    for index in ids:
        start, end, words = cues[index-1]
        lines.append(f'<button type="button" data-cue="{start}" data-end="{end}" lang="ja">{escape(words)}</button>')
    return ('<details class="listen-transcript"><summary>Transcript</summary>'
            '<div>' + ''.join(lines) + '</div></details>')


PLAYER = """
<div class="listen-player" hidden>
  <div class="listen-transport">
    <button type="button" id="listen-toggle">▶ Play</button>
    <button type="button" id="listen-replay" aria-label="Replay current question" title="Replay current question">
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6">
        <path d="M3 9a7 7 0 1 1 2 6M3 3v6h6"/>
      </svg>
    </button>
    <a id="listen-current" href="#listen-1-1" lang="ja">問題1 · 1番</a>
    <label><input type="checkbox" id="listen-continuous"> Continuous</label>
    <select id="listen-speed" aria-label="Playback speed">
      <option value="0.75">0.75×</option><option value="1" selected>1×</option>
      <option value="1.25">1.25×</option><option value="1.5">1.5×</option>
    </select>
  </div>
  <div class="listen-timeline">
    <span id="listen-time">0:00</span>
    <input id="listen-seek" type="range" min="0" value="0" step="0.1" aria-label="Recording position">
    <span id="listen-duration"></span>
  </div>
  <div id="listen-message" role="status"></div>
</div>
<audio preload="none" id="listen-audio"></audio>
"""


def render(session, outputs, keys):
    unit, sections, cues = session['unit'], session['sections'], session['cues']
    level, month, year = unit.split('_')
    title = f'{level} · {calendar.month_name[int(month)]} {year}'
    counts = [sum(len(g['printed']) or 1 for g in s['groups']) for s in sections]
    total = sum(counts)
    require(len(keys) == len(counts) and all(isinstance(k, str) and len(k) == n
            for k, n in zip(keys, counts)), f'Wrong answer counts for {unit}, expected {counts}')
    reviewed = sum(c != '?' for row in keys for c in row)
    check = '<button type="button" class="listen-check" aria-pressed="false" hidden>Check listening answers</button>' if reviewed else ''
    note = ('Ungraded practice. ' if not reviewed else
            f'{reviewed} of {total} answers verified. Only verified items count. ' if reviewed < total else '')
    parts = [f'<section id="listening" data-unit="{unit}" aria-labelledby="listen-title">',
             f'<div class="listen-heading"><h2 id="listen-title" lang="ja">聴解</h2><span>{title}</span>'
             f'<output id="listen-count">0 / {total} answered</output></div>',
             f'<p class="listen-note">{note}Select any transcript line to replay it.</p>',
             f'<p class="listen-note"><a href="{escape(session["audio"])}" id="listen-source" target="_blank" rel="noopener">Open audio ↗</a>'
             f' · <a href="https://github.com/{REPO}/tree/{REV}/exams/{level}/{session["date"]}" target="_blank" rel="noopener">Audiobook source ↗</a></p>',
             f'<div class="listen-review">{check}<output class="listen-result"></output></div>' if check else '',
             PLAYER, '<nav class="listen-nav" lang="ja" aria-label="Listening sections">']
    for i in range(1, 6):
        parts.append(f'<a href="#listen-{i}">問題{i}</a>')
    parts.append('</nav>')
    for i, section in enumerate(sections, 1):
        # Flatten only within a section. The final conversation may have two answers.
        answers = iter(keys[i-1])
        parts.append(f'<h3 lang="ja" id="listen-{i}">問題{i}　{escape(section["title"])}</h3>')
        for group in section['groups']:
            q = group['number']
            label = f'問題{i} · {q}番'
            key = f'listen-{i}-{q}'
            ids = (section['intro'] if q == 1 else []) + group['ids']
            start, end = cues[ids[0]-1][0], cues[ids[-1]-1][1]
            parts.append(f'<article class="listen-item" id="{key}" data-start="{start}" data-stop="{end}" data-label="{label}">'
                         f'<h4><span lang="ja">{q}</span><button type="button" class="listen-play" aria-label="Play {label}" hidden>▶ Play</button></h4>')
            for filename, alt, data in group['pictures']:
                # Four truncated EPUB figures are restored from the corresponding paper.
                replacement = SRC / 'listening-figures' / f'{unit}-{i}-{q}.png'
                if replacement.is_file():
                    require(len(group['pictures']) == 1, 'Ambiguous figure replacement')
                    data = replacement.read_bytes()
                    filename = replacement.name
                path = 'assets/listening-figures/' + digest(data) + Path(filename).suffix
                outputs[path] = data
                with Image.open(io.BytesIO(data)) as image:
                    image.load()
                    width, height = image.size
                parts.append(f'<img src="../{path}" loading="lazy" width="{width}" height="{height}" lang="ja" alt="{escape(alt)}">')
            parts.extend(f'<p lang="ja">{escape(note)}</p>' for note in group['notes'])
            parts.append(choices(group, key, label, answers))
            if (unit, i, q) == ('N3_07_2026', 1, 1) and keys[0][0] == '?':
                # The spoken tasks are clear, but the missing diagram prevents scoring.
                parts.append('<details class="listen-self-check"><summary>Check the two tasks</summary>'
                             '<div lang="ja">男の学生は教室の窓を全部閉めて、黒板を消します。'
                             '宿題のノートは先生が自分で運びます。</div></details>')
            parts.append(transcript(cues, ids))
            parts.append('</article>')
    parts.append(f'<div class="listen-end">{check}<span class="listen-result"></span><button id="listen-clear" type="button" hidden>Clear listening answers</button>'
                 '<a href="#listening">↑ Listening</a></div></section>')
    return '\n'.join(parts)


def listening_font(pages):
    """Supply extra glyphs from the same full Japanese face used for Body."""
    from fontTools.ttLib import TTFont
    from font_subsets import verify_subset
    from fontTools import subset
    chars = {ord(c) for page in pages for c in page if ord(c) > 127}
    regular = next((ROOT / 'pdf-render/fonts').glob('86e2572e8b69-*.otf'))
    shared = SITE / 'assets/fonts/86e2572e8b691610-0.woff2'
    with TTFont(shared) as font:
        chars.difference_update(font.getBestCmap())
    with TTFont(regular) as font:
        chars.intersection_update(font.getBestCmap())
        options = subset.Options()
        options.notdef_outline = True
        options.glyph_names = True
        worker = subset.Subsetter(options=options)
        worker.populate(unicodes=chars)
        font.recalcTimestamp = False
        worker.subset(font)
        font.flavor = 'woff2'
        buffer = io.BytesIO()
        font.save(buffer)
    payload = buffer.getvalue()
    verify_subset(regular.read_bytes(), payload, chars)
    return payload


def clean(markup):
    return re.sub(BEGIN + '.*?' + END, '', markup, flags=re.S)


def add_reader(markup, body, assets):
    css, js = assets
    markup = markup.replace('</head>', BEGIN + css + END + '</head>')
    markup = markup.replace('</body>', BEGIN + js + END + '</body>')
    require(markup.count('</main>') == 1, 'Unexpected shell')
    return markup.replace('</main>', '</main>' + BEGIN + body + END)


def build(cache):
    outputs = {}
    books = sessions(cache)
    rows = json.loads((SRC / 'collection.json').read_bytes())['units']
    by_date = {(r['public_level'], r['sitting']['year'], r['sitting']['month']): r['unit']
               for r in rows if r['status'] == 'included' and r['content_kind'] == 'calendar'}
    keys = json.loads((SRC / 'listening-keys.json').read_bytes())
    require(set(keys) == {b['unit'] for b in books}, 'Missing or unknown exam in listening keys')
    pages = {b['unit']: render(b, outputs, keys[b['unit']]) for b in books}
    groups = [g for b in books for s in b['sections'] for g in s['groups']]
    require(len(pages) == len(books) == 94 and len(groups) == 2861 and
            sum(len(b['cues']) for b in books) == 40984, 'Review changed listening inventory')
    require(set(pages) - set(by_date.values()) == STANDALONE, 'Review unmatched dates')
    font = listening_font(pages.values())
    outputs['assets/listening.woff2'] = font
    css = (SRC / 'listening.css').read_text('utf8').replace('listening.woff2', 'listening.woff2?v=' + digest(font)).encode()
    js = (SRC / 'listening.js').read_bytes()
    outputs.update({'assets/listening.css': css, 'assets/listening.js': js})
    assets = (f'<link href="../assets/listening.css?v={digest(css)}" rel="stylesheet">',
              f'<script defer src="../assets/listening.js?v={digest(js)}"></script>')
    for n in (1, 2, 3):
        level = f'N{n}'
        catalog = f'levels/{level}.html'
        shell = clean((SITE / catalog).read_text('utf8'))
        extra = []
        for unit, body in pages.items():
            if not unit.startswith(level):
                continue
            _, month, year = unit.split('_')
            if unit in STANDALONE:
                # Keep legacy paper redirects and their workbook storage keys intact.
                title = f'{level} · {calendar.month_name[int(month)]} {year} · 聴解'
                back = f'<main id="content" class="catalog"><a class="back-link" href="../{catalog}">← {level} papers</a></main>'
                standalone = re.sub(r'<main\b.*?</main>', back, shell, count=1, flags=re.S)
                standalone = standalone.replace(f'<title>{level} papers', f'<title>{title}')
                path = f'listening/{unit}.html'
                outputs[path] = add_reader(standalone, body, assets).encode()
                extra.append(f'<a href="../{path}">{calendar.month_name[int(month)]} {year} →</a>')
                continue
            require(by_date[level, int(year), int(month)] == unit, 'Wrong exam identity')
            path = f'papers/{unit}.html'
            page = clean((SITE / path).read_text('utf8'))
            page, count = re.subn(r'(<nav\b[^>]*class="section-nav"[^>]*>.*?)</nav>',
                                  lambda m: m[1] + BEGIN + LINK + END + '</nav>', page, flags=re.S)
            require(count == 1, f'Unexpected subject navigation: {unit}')
            outputs[path] = add_reader(page, body, assets).encode()
            start = f'<a class="start-link" href="../{path}">Start paper →</a>'
            require(shell.count(start) == 1, f'Missing catalog card: {unit}')
            shell = shell.replace(start, start + BEGIN + f'<a class="start-link" href="../{path}#listening">Listening →</a>' + END)
        links = '<section class="historical"><h2>Listening only</h2><p>' + ' · '.join(extra) + '</p></section>'
        outputs[catalog] = shell.replace('</main>', BEGIN + links + END + '</main>').encode()
    return outputs


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, help='Offline folder of map.json and flat EPUB/SRT pairs')
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    outputs = build(args.cache)
    changed = {SITE / name: data for name, data in outputs.items()
               if not (SITE / name).is_file() or (SITE / name).read_bytes() != data}
    if args.write:
        for path, data in changed.items():
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
    print(f'94 sessions, 88 matched papers, {len(changed)} files {"updated" if args.write else "stale"}')
    raise SystemExit(bool(changed and not args.write))
