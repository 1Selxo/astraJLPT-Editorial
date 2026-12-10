"""Keep grading with its reader and publish export text as an optional local asset."""
from pathlib import Path
import hashlib,json,re

SITE=Path(__file__).resolve().parents[2]/'astraJLPT'
PAGE_DATA=re.compile(r'(<script\b[^>]*\bid="page-data"[^>]*>)(.*?)(</script>)',re.S)
QUESTION_SCRIPT=re.compile(r'<script\b[^>]*\bid="question-data"[^>]*>.*?</script>',re.S)
VERSION_SCRIPT=re.compile(r'<script\b[^>]*\bid="question-version"[^>]*>.*?</script>',re.S)
STARTUP_SCRIPT=re.compile(r'<script\b[^>]*\bid="rubi-startup"[^>]*>.*?</script>',re.S)
PREFIX='globalThis.AstraQuestions = '
EXPORT_PREFIX='globalThis.AstraPaperExport = '
VERSION_CHECK=Path(__file__).resolve().parents[1]/'web-src/question-version.js'


def asset_path(unit):
    if not re.fullmatch(r'[A-Za-z0-9_.-]+',unit):
        raise ValueError('Invalid question asset unit: '+unit)
    return 'assets/questions/'+unit+'.js'


def encode(value):
    return json.dumps(value,ensure_ascii=False,separators=(',',':')).replace('</','<\\/')


def answer_key(unit, question, option_count=4):
    key = question.get('key')
    if type(key) is not int or not 1 <= key <= min(4, option_count):
        raise ValueError(f"{unit}/{question['id']}: invalid answer key {key!r} (expected an integer from 1 to 4 selecting an available option)")
    return key


def validate_answer_keys(unit, document):
    for section in document['sections']:
        for item in section['items']:
            if 'stem' in item or 'key' in item:
                options = item.get('options')
                answer_key(unit, item, len(options) if isinstance(options, list) else 0)


def read_playable_editorial(unit):
    from current_editorial import editorial_path
    from unit_identity import canonical_unit
    document = json.loads(editorial_path(canonical_unit(unit)).read_bytes())
    validate_answer_keys(unit, document)
    return document


def export_asset(unit,questions):
    from llm_paper import export_sections
    sections=export_sections(unit,questions)
    version=hashlib.sha256(encode([unit,sections]).encode('utf-8')).hexdigest()[:20]
    payload=encode({'unit':unit,'version':version,'sections':sections})
    # An older cached shell may still request this URL for grading. Its guard
    # must offer a reload before the old application can accept any answers.
    return version, EXPORT_PREFIX+payload+';\n'+VERSION_CHECK.read_text('utf-8')


def embedded_export(script):
    line=script.partition('\n')[0]
    if not line.startswith(EXPORT_PREFIX) or not line.endswith(';'):
        raise ValueError('Invalid paper export asset')
    return line[len(EXPORT_PREFIX):-1]


def read_page_data(markup,site=SITE):
    data=json.loads(PAGE_DATA.search(markup)[2])
    if 'paper' in data and 'questions' not in data:
        unit=data['paper']['unit']
        text=(site/asset_path(unit)).read_text('utf8').partition('\n')[0]
        if not text.startswith(PREFIX) or not text.endswith(';'):
            raise ValueError('Invalid shared question data: '+unit)
        shared=json.loads(text[len(PREFIX):-1])
        if shared['unit']!=unit or not isinstance(shared['questions'],list):
            raise ValueError('Shared question identity differs: '+unit)
        data['questions']=shared['questions']
    if 'paper' in data:
        for question in data['questions']:
            answer_key(data['paper']['unit'], question)
    return data


def reader_page_data(markup,data,export_version):
    from settings_ui import RUBI_STARTUP
    path=asset_path(data['paper']['unit'])
    startup=RUBI_STARTUP.replace('id="rubi-startup"',f'id="rubi-startup" data-version="{export_version}" data-src="../{path}"',1)
    for element in (QUESTION_SCRIPT,VERSION_SCRIPT):
        markup=element.sub('',markup)
    markup,count=STARTUP_SCRIPT.subn(lambda _:startup,markup)
    if count!=1:raise ValueError('Expected one reader startup script: '+path)
    return PAGE_DATA.sub(lambda m:m[1]+encode(data)+m[3],markup,count=1)
