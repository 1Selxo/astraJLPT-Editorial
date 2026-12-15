"""Serialize review JSON as selectable HTML text and normalize older review shells."""

import argparse
import html
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[2]


def json_text(value):
    """For <pre> text only. Attributes and script data require different escaping."""
    return html.escape(json.dumps(value, ensure_ascii=False, indent=2), quote=False)


DETAIL = re.compile(
    r'(<details><summary>(Assessment evidence and original source scores|Full published record · [^<]+)'
    r'</summary><pre>)(.*?)(</pre></details>)', re.DOTALL)
IMAGE_LINK = re.compile(r'<a href="\.\./assets/illustrations/[0-9a-f]{20}\.[a-zA-Z0-9]+">'
                        r'(image SHA-256 [0-9a-f]{64})</a>')


def normalize_review(markup):
    """Keep installed identities, evidence links and all bytes outside JSON text."""
    histories = records = 0

    def visible_text(body):
        # These fixed-format links contain no entities in their attributes.
        text = IMAGE_LINK.sub(r'\1', body)
        if '<' in text:
            raise ValueError('Unexpected markup in review JSON')
        return html.unescape(text)

    def normalize(match):
        nonlocal histories, records
        opening, title, body, closing = match.groups()
        if title.startswith('Full published record'):
            records += 1
        else:
            histories += 1
        plain = visible_text(body)
        json.loads(plain)
        result = body.replace('&quot;', '"').replace('&#x27;', "'")
        if plain != visible_text(result):
            raise ValueError('Review JSON text changed in ' + title)
        return opening + result + closing

    updated = DETAIL.sub(normalize, markup)
    if histories != 1 or records != markup.count('class="review-record"'):
        raise ValueError('Missing or unexpected review details')
    return updated


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--check', action='store_true')
    mode.add_argument('--write', action='store_true')
    args = parser.parse_args()
    owners = json.loads((ROOT / 'pdf-render/contracts/accepted-release.json').read_bytes())['owners']
    changes = {}
    saved = 0
    for unit in owners:
        path = ROOT / 'astraJLPT/reviews' / (unit + '.html')
        before = path.read_bytes()
        try:
            after = normalize_review(before.decode('utf-8')).encode('utf-8')
        except ValueError as error:
            raise ValueError(f'{unit}: {error}') from error
        if before != after:
            changes[path] = after
            saved += len(before) - len(after)
    if args.write:
        sys.path.insert(0, str(ROOT))
        from generated_files import write_changed_files
        write_changed_files(changes)
    print(f'{len(owners)} reviews, {len(changes)} {"updated" if args.write else "stale"}, '
          f'{saved} bytes saved by normalization')
    return bool(args.check and changes)


if __name__ == '__main__':
    raise SystemExit(main())
