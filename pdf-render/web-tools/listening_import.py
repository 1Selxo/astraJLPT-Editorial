"""Read the pinned Choukai EPUB/SRT pairs. The audio URLs are data, never build inputs."""
import io
import json
import re
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen
from zipfile import ZipFile

REV = 'a9f40fd13b6c19327e83c3647c5aa238764465e3'
REPO = 'astraJLPT/JLPT-Choukai-audiobook'
RAW = f'https://raw.githubusercontent.com/{REPO}/{REV}/'
MEDIA = f'https://media.githubusercontent.com/media/{REPO}/'
NUMBERS = '〇 一 二 三 四 五 六 七 八 九 十 十一 十二 十三 十四'.split()
# Missing from the EPUBs. The 2013 archive HTML reuses the 2015 options,
# so use the December 2013 N1 paper (printed p. 14) for the farm question.
RESTORED = {
    # Both sets of paired labels are below the pictures on printed p. 10.
    ('N3_12_2012', 1, 1): ['アウ', 'アエ', 'イウ', 'イエ'],
    ('N3_12_2012', 1, 5): ['アウ', 'アエ', 'イウ', 'イエ'],
    ('N1_12_2013', 2, 7): ['安定的に収穫できるようにすること', '野菜の安全性を確保すること',
                           '施設の維持費用を削減すること', '野菜の種類を増やすこと'],
    # December 2015 N1 archive, AS12 (advance ticket and toy).
    ('N1_12_2015', 2, 6): ['おまけのついていない映画の券', 'おまけのついている映画の券',
                           '映画の券とおもちゃ', '映画のキャラクターのおもちゃ'],
}
# These printed options include a stray page number. Match the entire
# affected string so genuine quantities and numbering remain intact.
PAGE_NUMBERS = {
    ('N2_07_2010', 5): 'かぜをひいたから4',
    ('N2_12_2010', 3): '会議に遅刻したこと3',
    ('N2_12_2012', 6): 'パソコンを国内で生産して海外で売ること3',
    ('N2_12_2013', 4): '今週の土日に出勤すること4',
    ('N2_07_2017', 4): '女の社員が商品を思いついたから2',
    ('N2_07_2024', 1): '母にたのまれたから4',
}
REPRINT = {
    ('N2_12_2018', 2, 5): ['金曜日の5000円のツアー', '金曜日の8000円のツアー', '土曜日の5000円のツアー', '土曜日の8000円のツアー'],
    ('N3_12_2020', 1, 6): ['うつぶせで、両手を頭の先に伸ばし、両足を上げる', 'うつぶせで、両手を体の横に置き、両足を上げる', '仰向けで、両手を頭の先に伸ばし、ひざを曲げて両足を上げる', '仰向けで、両手を体の横に置き、両足を伸ばしたまま上げる'],
    ('N2_12_2022', 2, 6): ['はんばい価格を下げる', 'そうざいの種類を増やす', '宅配サービスを行う', '店に置く魚の種類を増やす'],
    ('N3_12_2023', 1, 4): ['店のゆかをふく', 'かさを入れる物を外に出す', '店長と話す', '外のテーブルをふく'],
    # The December 2024 booklet contains several rows repeated from 2023.
    # Use the visual key on p. 18 and the food, bakery and table choices
    # matching this sitting's audio (pp. 19–21).
    ('N3_12_2024', 1, 3): ['アイ', 'アイウ', 'アエ', 'イウエ'],
    ('N3_12_2024', 1, 5): ['ねる前にけいたいを見るしゅうかん', '夜、ふとんに入る時間', 'ばんごはんの時間', '夜、食べる物'],
    ('N3_12_2024', 2, 3): ['てんちょうの話を聞くため', 'てんちょうとおくさんの写真をとるため', '新しいパンを試食するため', 'パンを買うため'],
    ('N3_12_2024', 2, 6): ['自分でくみたてるのが楽しいから', 'ぶつかってもけがをしにくいから', '軽くて動かしやすいから', 'ねだんが高くないから'],
    # The July 2025 N3 EPUB has OCR errors including page numbers in option 2.
    # Transcribed from the listening booklet, printed pp. 2–4 and 6–8.
    ('N3_07_2025', 1, 1): ['しんしつのたなに入れる', '花子にわたす', 'はこを開けてみる', 'げんかんにおいておく'],
    ('N3_07_2025', 1, 2): ['しりょうをいんさつする', 'しりょうをもう一度チェックする', 'パソコンをじゅんびする', 'マイクのテストをする'],
    ('N3_07_2025', 1, 3): ['かいぎに出る', 'エアコンのしゅうりをたのむ', '銀行に行く', 'はこをそうこに運ぶ'],
    ('N3_07_2025', 1, 4): ['ことばのまちがいをなおす', 'クラスで習った文法を使う', '文と文をむすぶことばを足す', 'ないようをふやす'],
    ('N3_07_2025', 1, 6): ['ゴミに出す', '友だちにあげる', 'こうりゅうセンターに持っていく', 'インターネットで売る'],
    ('N3_07_2025', 2, 1): ['海へあそびに行く', 'やまのぼりをする', 'おまつりを見に行く', 'お寺を見に行く'],
    ('N3_07_2025', 2, 2): ['水曜のグループレッスン', '水曜のこじんレッスン', '金曜のグループレッスン', '金曜のこじんレッスン'],
    ('N3_07_2025', 2, 3): ['作家が言いたいこと', '本をえらんだりゆう', '本に出てくる人と自分とのきょうつう点', '自分の考えのへんか'],
    ('N3_07_2025', 2, 4): ['けいごが正しく使えるかどうか', 'しょうひんがおぼえられるかどうか', 'クラブ活動の時間がとれるかどうか', '店の人といいかんけいが作れるかどうか'],
    ('N3_07_2025', 2, 6): ['よごれをきれいにおとすこと', 'やぶれた所を分からなくすること', '買ったときのじょうたいにもどすこと', 'いんしょうがかわらないようにすること'],
}
# These words were checked against the recording. Only change the displayed
# subtitle after validating the original EPUB/SRT agreement and cue identity.
CORRECTIONS = {
    'N3_12_2012': [(274, '2本、読んでみたら。', '本、読んでみたら。')],
    'N1_12_2019': [(412, '日本の漁獲量の現象問題ぐらいは把握しときたくて。', '日本の漁獲量の減少問題ぐらいは把握しときたくて。'),
                    (421, '漁獲量の現象とかいろんなデータが図表でわかりやすく出てるし、国内の漁業についてコンパクトにまとめられてて読みやすいよ。', '漁獲量の減少とかいろんなデータが図表でわかりやすく出てるし、国内の漁業についてコンパクトにまとめられてて読みやすいよ。'),
                    (429, '漁獲量現象とそれに対する国内各地でのここ数年の対策が中心に扱われてて、データが多くて、報告書の形で書かれてるんだ。', '漁獲量減少とそれに対する国内各地でのここ数年の対策が中心に扱われてて、データが多くて、報告書の形で書かれてるんだ。'),
                    (434, '資源保護に向けた世界各国の新らしい漁業の形が紹介されてて、日本も取り上げられてる。', '資源保護に向けた世界各国の新しい漁業の形が紹介されてて、日本も取り上げられてる。'),
                    (438, 'やっぱり、取り組みは新らしいものがいいから、分厚いのをちゃんと読めるか分からないけど、図書館で借りてみる。', 'やっぱり、取り組みは新しいものがいいから、分厚いのをちゃんと読めるか分からないけど、図書館で借りてみる。')],
    'N3_12_2023': [(89, '5番、6番。', '観光バスの中で、旅行会社の女の人が'),
                    (90, '海外の人は、-1000人に入手に入手に入手に入手に入手に入手を入手に入手を入手に入手してもらう予定されてもらう予定されて。', '話しています。客はバスを降りて、'),
                    (91, 'もらう予定されてもらないですが、多数の人が出席者に入手に入手を入手に入手に入手してもらう予定されてもらう予定されてもらう。', 'まず何をしますか。'),
                    (94, 'お配りします。', '今から'),
                    (95, '今からチケットを配りします。', 'チケットをお配りします。')],
    'N1_07_2026': [(61, '議連室から必要な枚数を外に', 'リネン室から必要な枚数をロビーに')],
    'N2_07_2026': [(297, 'クラクラ笑ってる', 'ゲラゲラ笑ってる')],
    'N2_12_2025': [(366, '案を小さく', 'パンを小さく')],
    'N3_07_2025': [(265, '後半がコピー', '後輩がコピー')],
    'N3_12_2024': [(3, 'どこをさなければ', 'どこを直さなければ'),
                   (359, '1', '2'), (361, '2', '3'), (363, '3　家に', '家に')],
}
LEGENDS = {
    ('N3_07_2026', 1, 1): '図がないため、採点の対象外です。',
    ('N3_12_2023', 1, 1): 'ア：セーター\u3000イ：薬\u3000ウ：切手',
    ('N3_12_2024', 1, 3): 'ア：椅子を並べる　イ：受付にプログラムを置く　ウ：楽器を運ぶ　エ：先生に相談する',
}
# The previous XHTML section ends with the following section's recorded example.
INTRO = {('N1_12_2012', 3): 232, ('N1_12_2024', 2): 80}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read(path, cache):
    require(path == 'map.json' or path.endswith(('.epub', '.srt')), 'Unexpected input type')
    if cache:
        return (cache / path.split('/')[-1]).read_bytes()
    with urlopen(RAW + path, timeout=45) as response:
        return response.read()


def milliseconds(stamp):
    h, m, s, ms = map(int, re.split('[:,]', stamp))
    return ((h * 60 + m) * 60 + s) * 1000 + ms


def text(node):
    return ''.join(node.itertext()).strip()


def subtitles(payload, pages):
    nodes = [n for page in pages for n in page.findall('.//*[@data-cue]')]
    cues = []
    blocks = payload.decode('utf-8-sig').replace('\r\n', '\n').strip().split('\n\n')
    for i, (node, block) in enumerate(zip(nodes, blocks, strict=True), 1):
        number, timing, words = block.split('\n', 2)
        start, end = map(milliseconds, timing.split(' --> '))
        require(str(i) == number == node.get('data-cue'), f'Wrong cue at {i}')
        require((cues[-1][1] if cues else 0) <= start < end, f'Bad timing at {i}')
        require(''.join(text(node).split()) == ''.join(words.split()), f'Text differs at {i}')
        cues.append((start, end, words))
    return cues


def picture(book, node, css):
    if node.get('src'):
        name, label = node.get('src'), node.get('alt')
    else:
        figure = node.find('{*}figure')
        name = css[figure.get('class').split()[-1]]
        label = figure.get('aria-label')
    require(name.endswith(('.png', '.jpg')) and label, f'Invalid illustration: {name}')
    return name, label, book.read('EPUB/' + name)


def question_groups(unit, index, page, book, css):
    groups = []
    intro = []
    current = None
    for node in page:
        cls = node.get('class')
        if node.tag.endswith('}h2'):
            label = text(node)
            if label == '例':
                current = None
            else:
                num = label.partition('番')[0]
                num = int(num) if num.isdecimal() else NUMBERS.index(num)
                if '続き' in label:
                    require(num == len(groups), 'Unexpected continuation')
                else:
                    require(num == len(groups) + 1, f'Unexpected question: {label}')
                    current = dict(number=num, printed=[], pictures=[], notes=[], ids=[], spoken=0)
                    groups.append(current)
        ids = [int(n.get('data-cue')) for n in node.iter() if n.get('data-cue')]
        if current is None:
            intro.extend(ids)
            continue
        current['ids'].extend(ids)
        if cls in ('jlpt-options', 'printed-options', 'printed'):
            options = [text(n) for n in node if n.get('class') != 'jlpt-local-note']
            require(len(options) == 4 and all(options), 'Incomplete printed choice group')
            current['printed'].append(options)
        elif cls in ('figure', 'jlpt-original-diagram'):
            current['pictures'].append(picture(book, node, css))
        elif cls == 'jlpt-paper-reference':
            current['notes'].append(text(node))
        elif cls in ('choice', 'jlpt-option-line') and ids:
            current['spoken'] += 1
    for group in groups:
        number = group['number']
        legend = LEGENDS.get((unit, index, number))
        if legend and not group['pictures']:
            group['notes'].append(legend)
        # She uses two entry cards in the recording. A single prize number
        # cannot represent her answer in the original second row.
        if (unit, index, number) == ('N1_12_2017', 5, 3):
            require(group['printed'] == [['1番', '2番', '3番', '4番']] * 2,
                    'Review the original prize choices')
            group['printed'][1] = ['1番と2番', '1番と3番', '2番と3番', '3番と4番']
            group['notes'].append('質問2は音声に合わせて選択肢を編集しました。景品の組み合わせを選んでください。')
        if index == 2 and (unit, number) in PAGE_NUMBERS:
            original = PAGE_NUMBERS[unit, number]
            row, = group['printed']
            require(row.count(original) == 1, 'Review page number correction')
            row[row.index(original)] = original[:-1]
        reprint = REPRINT.get((unit, index, number))
        if reprint:
            require(len(group['printed']) == 1 and not group['spoken'], 'Unexpected reprint')
            group['printed'] = [reprint]
        restored = RESTORED.get((unit, index, number))
        if restored:
            require(not group['printed'] and not group['spoken'], 'Source now supplies restored choices')
            group['printed'].append(restored)
        double = unit[:2] != 'N3' and index == 5 and number == len(groups)
        if group['printed']:
            require(len(group['printed']) == (2 if double else 1), 'Unexpected subquestions')
        elif group['spoken']:
            require(group['spoken'] in (3, 4) and not double, 'Unexpected spoken choices')
        else:
            require(unit.startswith('N3') and index == 1 and group['pictures'],
                    f'Missing options in section {index}, question {number}')
    return intro, groups


def parse(level, date, track, cache):
    year, month = date.split('-')
    unit = f'{level}_{month}_{year}'
    base = f'exams/{level}/{date}/JLPT-{level}-{date}'
    sections = []
    with ZipFile(io.BytesIO(read(base + '.epub', cache))) as book:
        pages = [ET.fromstring(book.read(f'EPUB/{date}-p{i}.xhtml')).find('{*}body')
                 for i in range(1, 6)]
        require(text(pages[0].find('{*}h1')) == f'{year}年{int(month)}月', 'Wrong session')
        css = dict(re.findall(r'\.(jlpt-image-\d+) .*?url\("([^"]+)"\)',
                              book.read('EPUB/style.css').decode()))
        cues = subtitles(read(base + '.srt', cache), pages)
        for number, old, new in CORRECTIONS.get(unit, []):
            start, end, line = cues[number-1]
            require(line.count(old) == 1, f'Review corrected subtitle {unit} cue {number}')
            cues[number-1] = (start, end, line.replace(old, new))
        # The source subtitles skip the entire prompt between 八番 and choice 1.
        if unit == 'N3_07_2013':
            start, _, label = cues[338]
            end, _, first = cues[339]
            require((label, first) == ('八番', '1'), 'Review the missing moving-day prompt')
            cues[338] = (start, end, '八番　週末、田中君の引っ越し、手伝わされちゃった。')
        for i, page in enumerate(pages, 1):
            heading = text(page.find(".//*[@id='section']"))
            title = re.sub(f'^問題[{i}{NUMBERS[i]}]\\s*', '', heading)
            require(title != heading, f'Wrong section: {heading}')
            intro, groups = question_groups(unit, i, page, book, css)
            if (unit, i) in INTRO:
                previous = sections[-1]['groups'][-1]['ids']
                cut = previous.index(INTRO[unit, i])
                intro = previous[cut:] + intro
                del previous[cut:]
            # Some N1 books place the announcement of the final pair before its heading.
            if level == 'N1' and i == 5:
                previous = groups[-2]['ids']
                for j, cue in enumerate(previous):
                    if re.match(r'^[二三23][番.]?[。、]?まず、?話を聞いて', cues[cue-1][2]):
                        groups[-1]['ids'][:0] = previous[j:]
                        del previous[j:]
                        break
            sections.append(dict(title=title, intro=intro, groups=groups))
        used = {name for s in sections for g in s['groups'] for name, _, _ in g['pictures']}
        require(used == {f[5:] for f in book.namelist() if f.endswith(('.jpg', '.png'))},
                'Unmapped figure')
    ids = []
    for section in sections:
        ids.extend(section['intro'])
        for group in section['groups']:
            require(group['ids'], 'Question without audio')
            ids.extend(group['ids'])
    require(ids == list(range(1, len(cues)+1)), 'Incomplete or duplicated cues')
    return dict(unit=unit, date=date, audio=track, sections=sections, cues=cues)


def sessions(cache=None):
    files = json.loads(read('map.json', cache))['files']
    def load(path):
        _, level, date, name = path.split('/')
        require(level in ('N1', 'N2', 'N3') and re.fullmatch(r'20\d\d-(07|12)', date)
                and name == f'JLPT-{level}-{date}.m4b', f'Invalid track: {path}')
        require(files[path] == MEDIA + 'main/' + path, f'Wrong media URL: {path}')
        for extension in ('epub', 'srt'):
            require(path[:-3] + extension in files, f'Missing {extension}: {path}')
        try:
            return parse(level, date, MEDIA + REV + '/' + path, cache)
        except Exception as error:
            raise ValueError(f'{path}: {error}') from error
    with ThreadPoolExecutor(6) as pool:
        return list(pool.map(load, sorted(p for p in files if p.endswith('.m4b'))))
