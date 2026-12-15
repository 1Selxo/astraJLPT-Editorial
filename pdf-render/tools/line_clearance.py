"""Measure opposing ink after line breaking. All policy distances are PDF points."""
from dataclasses import dataclass
from functools import lru_cache
from hashlib import sha256
from math import ceil, sqrt

from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont

SP = 65536 * 72.27 / 72
CLEARANCE = .5
GRID = 64   # columns per point for the two facing contours
RADIUS = round(CLEARANCE * GRID)
DISK = [(dx, sqrt(RADIUS**2 - dx**2) / GRID) for dx in range(-RADIUS, RADIUS + 1)]


@dataclass(frozen=True)
class Glyph:
    role: int
    code: int
    x: int
    y: int
    size: int
    gid: int
    path: str


class Outline(BasePen):
    """Sample Béziers before projecting edges onto the line's horizontal axis."""
    def __init__(self, glyphs):
        super().__init__(glyphs)
        self.paths = []

    def _moveTo(self, p):
        self.paths.append([p])

    def _lineTo(self, p):
        self.paths[-1].append(p)

    def _curveToOne(self, a, b, c):
        start = self.paths[-1][-1]
        for i in range(1, 17):
            t = i / 16
            s = 1 - t
            self._lineTo(tuple(s**3*u + 3*s*s*t*v + 3*s*t*t*w + t**3*z
                               for u, v, w, z in zip(start, a, b, c)))

    def _closePath(self):
        self._lineTo(self.paths[-1][0])


@lru_cache(maxsize=12)
def _font(path):
    font = TTFont(path, lazy=True)
    return font, font.getGlyphSet()


@lru_cache(maxsize=1024)
def _paths(path, gid):
    font, glyphs = _font(path)
    pen = Outline(glyphs)
    glyphs[font.getGlyphName(gid)].draw(pen)
    return pen.paths, font['head'].unitsPerEm


def edge(g, bottom):
    paths, units = _paths(g.path, g.gid)
    scale = g.size / (units * SP)
    choose = max if bottom else min
    result = {}
    for path in paths:
        points = [((g.x / SP + x * scale) * GRID, g.y / SP - y * scale) for x, y in path]
        for (x0, y0), (x1, y1) in zip(points, points[1:]):
            # Include both extrema on near-vertical strokes.
            n = max(1, ceil(abs(x1-x0)))
            for i in range(n+1):
                x = round(x0 + (x1-x0)*i/n)
                y = y0 + (y1-y0)*i/n
                result[x] = choose(y, result.get(x, y))
    return result


def required_pitch(upper, lower):
    """Smallest baseline distance separating both outlines by a 0.5 pt disk."""
    if abs(upper.x - lower.x) > 1.5 * max(upper.size, lower.size) + CLEARANCE * SP:
        return 0
    a, b = edge(upper, True), edge(lower, False)
    return max((y + dy - b[x+dx] for x,y in a.items() for dx,dy in DISK
                if x+dx in b), default=0)


def target_pitch(metrics, upper, lower):
    normal, original, depth, _height, glue, note_depth = metrics
    # Only suppress TeX's fallback lineskip when a glossary label owns the
    # depth. Preserve authored struts and non-annotation layout dimensions.
    automatic = (glue == 1 and note_depth and depth <= note_depth + 1
                 and not any(g.role == 3 for g in upper))
    target = normal if automatic else original
    for g in upper:
        required = max((required_pitch(g, r) for r in lower), default=0)
        if required <= normal / SP:
            continue
        # Match the 2025 printed examples for circled references. For notes
        # reuse the native note/ruby reserve. Never stack adjustments.
        if 0x2460 <= g.code <= 0x2473:
            preset = 27 if abs(normal / SP - 23.11) < .1 else normal / SP * 1.17
        else:
            preset = original / SP
        target = max(target, round(preset * SP), round(ceil(required * 4) * SP / 4))
    return target


def measurements(work):
    pairs = {}
    for block in (work / 'clearance.tsv').read_text('utf-8').split('PAIR\t')[1:]:
        header, *rows = block.splitlines()
        key, *metrics = header.split('\t')
        if key in pairs:
            continue
        groups = {'A': [], 'B': []}
        for row in rows:
            side, *values, filename = row.split('\t')
            groups[side].append(Glyph(*map(int, values), filename))
        pairs[key] = tuple(map(int, metrics)), groups['A'], groups['B']
    return pairs


def plan(work):
    targets = {}
    for key, (metrics, upper, lower) in measurements(work).items():
        target = target_pitch(metrics, upper, lower)
        if target != metrics[1]:
            targets[key] = target
    return targets


def write_plan(work, targets):
    (work / 'clearance-targets.tsv').write_text(
        ''.join(f'{k}\t{v}\n' for k,v in sorted(targets.items())), encoding='ascii')


def check_body_streams(pages, expected):
    """Bind the ordered, uncompressed drawing and text commands, excluding PDF container IDs."""
    digest = sha256()
    for page in pages:
        digest.update(sha256(page.read_contents()).digest())
    if digest.hexdigest() != expected:
        raise ValueError('Adjusted body differs from its approved page streams')


def boundaries(work):
    """The same page count alone does not preserve the printed questions."""
    import fitz
    with fitz.open(work / 'paper.pdf') as doc:
        return [tuple(code for span in page.get_texttrace()
                      for code, *_ in span['chars'] if code != 32) for page in doc]


def reserves(work, targets):
    """Index automatic reductions by the page where both lines were printed."""
    pairs = measurements(work)
    result = {}
    for row in (work / 'clearance-pages.tsv').read_text('ascii').splitlines():
        key, page = row.split('\t')
        if key in targets and targets[key] < pairs[key][0][1]:
            result.setdefault(int(page), []).append(key)
    return result


def preserve_page(before, after, reductions, printed, held):
    """Restore one reserve on the first page that pulled text forward, then retry."""
    for page, (old, new) in enumerate(zip(before, after), 1):
        if old == new:
            continue
        if len(new) > len(old):
            # A pair can straddle the original page break. The lower line
            # carries the probe, so restore that pair before any interior one.
            moved = [k for k in printed.get(page, ()) if k in reductions.get(page+1, ())]
            for key in moved + list(reversed(reductions.get(page, ()))):
                if key not in held:
                    held.add(key)
                    return True
        break
    return False
