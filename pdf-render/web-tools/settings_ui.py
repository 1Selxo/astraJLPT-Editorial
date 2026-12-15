"""Settings markup; preview samples use the reader's marking rules."""
from html import escape
import re

MARKS=[('cell','Cell'),('rounded-cell','Rounded Cell'),('hollow-cell','Hollow Cell'),
       ('fill','Fill'),('rounded-fill','Rounded Fill'),('hollow-rounded-cell','Hollow Rounded Cell'),
       ('neon','Neon'),('flame','Flame'),('great-flame','Great Flame'),
       ('bold','Bold'),('number','Number'),('margin','Margin')]

QUESTION_FRAME=('<svg aria-hidden="true" class="question-frame" display="none" focusable="false">'
                '<rect fill="none" height="100%" stroke="currentColor" width="100%"></rect></svg>')

RUBI_INPUTS=('<input class="sr-only" id="rubi-show" type="radio" name="rubi" value="show" aria-label="Show furigana" tabindex="-1" checked>'
             '<input class="sr-only" id="rubi-hide" type="radio" name="rubi" value="hide" aria-label="Hide furigana" tabindex="-1">')

# Run before the reader header and paper can paint, including in standalone HTML.
RUBI_STARTUP = """<script id="rubi-startup">try{
const p=JSON.parse(localStorage.getItem('astraJLPT:web:v1:preferences')),prefs=p?.remember===true?p.values:null;
if(prefs?.rubi==='hide'){document.body.dataset.rubi='hide';document.getElementById('rubi-hide').checked=true}
const source=document.currentScript;
if(source.dataset.src && prefs?.llmEnabled!==false){
  const script=document.createElement('script');
  source.loading=new Promise(done=>{script.onload=script.onerror=done});
  script.src=source.dataset.src;document.head.append(script);
}
}catch{}</script>"""


def install_rubi_controls(markup):
    before, header, after = markup.partition('<header')
    if not header:
        return markup
    before = re.sub(r'<input\b[^>]*\bid="rubi-(?:show|hide)"[^>]*>', '', before)
    before = re.sub(r'<script\b[^>]*\bid="rubi-startup"[^>]*>.*?</script>', '', before, flags=re.S)
    return before + RUBI_INPUTS + RUBI_STARTUP + header + after


RUBI_ROW='''<div class="setting-row rubi-setting"><div><h3 id="rubi-heading">rubi</h3><p>display furigana</p><noscript><a class="skip-link" href="#rubi-show">Set furigana with the arrow keys</a></noscript></div>
<div class="segmented" role="group" aria-labelledby="rubi-heading">
<label for="rubi-show"><span>show<small lang="ja" aria-hidden="true"><ruby>見<rt>み</rt></ruby>せる</small></span></label>
<label for="rubi-hide"><span>hide<small lang="ja" aria-hidden="true">見せない</small></span></label></div></div>'''

ANSWER_MODE_ROW='''<div class="setting-row"><div><h3>answer mode</h3><p>auto-grade immediately shows whether your answer is correct or wrong. exam mode hides them and you can check your answers with “Grade now”.</p></div>
<div class="segmented grade-behavior" role="group" aria-label="answer mode">
<label><input type="radio" name="auto-grade" value="show" checked><span>auto-grade<small aria-hidden="true"><b>✓</b> <b class="wrong-badge">✕</b></small></span></label>
<label><input type="radio" name="auto-grade" value="hide"><span>exam mode<small aria-hidden="true"><i class="grade-button sample-button">Grade now</i> ⟶ <b>✓</b> <b class="wrong-badge">✕</b></small></span></label></div></div>'''

def sample_question_box(number):
    return f'<span class="question-no">{number}{QUESTION_FRAME}</span>'

def question_mark_row(mark, result, number, default):
    title=f'{mark} {result} questions'
    name=f'{mark}-{result}'
    choices=[]
    for value in (mark,'hide'):
        control_id=f' id="{name}"' if value==mark else ''
        checked=' checked' if value==default else ''
        choices.append(f'<label><input type="radio" name="{name}" value="{value}"{control_id}{checked}>'
                       f'<span>{value}<small class="question-mark-sample" data-mark="{value}" aria-hidden="true">'
                       f'{sample_question_box(number)}</small></span></label>')
    return (f'<div class="setting-row"><div><h3>{title}</h3>'
            f'<p>Put a {mark} on the question number boxes for questions with a {result} answer.</p></div>'
            f'<div class="segmented" role="group" aria-label="{title}">{"".join(choices)}</div></div>')

def site_footer(prefix):
    return ('<footer class="site-footer"><button class="boar-unlock js-only" id="boar" '
            'aria-label="Toggle developer mode and older chapters" aria-pressed="false">'
            f'<img src="{prefix}assets/boar.png" alt="" width="66" height="44"></button>'
            '<span class="developer-only">Developer mode</span></footer>')


def settings(themes,reader=False,labelled=True,*,initial=None):
    # The release-pinned first_reader still passes labelled=True.
    initial = initial or ('reading' if reader else 'appearance')
    def cards(ts):
        result=[]
        for t in ts:
            c=t['colors']; accent=c.get('main',c.get('accent'))
            result.append(f'<label class="theme-card" style="--preview-bg:{c["bg"]};--preview-text:{accent}"><input type="radio" name="theme" id="theme-{t["id"]}" value="{t["id"]}"'+(' checked'if t['id']=='astraJLPT_dark'else '')+f'><span>{escape(t["name"])}</span></label>')
        return ''.join(result)
    # Parse palette radios with the page; late insertion is costly in Firefox.
    tabs=[('reading','paper'),('behavior','behavior'),('marking','marking'),
          ('appearance','theme'),('timer','timer'),('browser','browser')]
    content='<div class="settings-tabs" role="group" aria-label="Settings categories">'+''.join(f'<label><input type="radio" name="settings-view" value="{v}"'+(' checked'if v==initial else '')+f'><span>{label}</span></label>' for v,label in tabs)+'</div>'
    content+='<section data-settings="appearance"><div class="setting-heading"><h3>theme</h3></div><div class="theme-grid originals">'+cards(themes['originals'])+'</div><div class="js-only"><p class="settings-label">three random picks</p><div class="theme-grid" id="quick-picks"></div></div><details class="js-only"><summary>all 187 Monkeytype palettes</summary><label class="theme-search">find a palette<input id="theme-search" type="search" placeholder="search themes" autocomplete="off"></label><div class="theme-grid theme-catalog">'+cards(themes['monkeytype'])+'</div></details></section>'
    # Palette text source is separate from paper text sizing.
    content=content[:-len('</section>')]+'<div class="js-only" id="monkeytype-text-source">\n<h3>reading text color</h3>\n<p class="control-help">Auto chooses the more readable palette color. Choose sub or text to set it yourself; answer colors adapt.</p>\n<div aria-label="Monkeytype reading text color" class="segmented" role="group">\n<label><input checked="" name="text-source" type="radio" value="auto"/><span>auto</span></label>\n<label><input name="text-source" type="radio" value="sub"/><span>sub</span></label>\n<label><input name="text-source" type="radio" value="text"/><span>text</span></label>\n</div>\n<p aria-live="polite" class="control-help" id="monkeytype-text-status" role="status" style="margin-top:8px"></p>\n</div></section>'
    content=content.replace('<section data-settings="appearance">', '<section data-settings="appearance"><div class="theme-workspace"><div class="theme-picker">', 1)
    content=content[:-len('</section>')]+'</div><template id="theme-editor-template"></template></div></section>'
    spacing='''<div class="setting-row spacing-setting"><div><h3>spacing</h3><p>Adjust line spacing and gaps between blocks.</p></div><div class="segmented">'''
    for value,label,ratio in [('original','original PDF','100% line · 100% gap'),('standard','standard','90% line · 75% gap'),('compact','compact','80% line · 50% gap')]:
        spacing+=f'<label><input type="radio" name="spacing" value="{value}"'+(' checked'if value=='standard'else '')+f'><span>{label}<small>{ratio}</small></span></label>'
    spacing+='''</div></div>
'''
    content+='<section data-settings="reading">'+RUBI_ROW+'''<div class="setting-row"><div><h3>text size</h3><p>100% uses the PDF’s type size. Auto uses larger text on narrow screens and returns to 100% as space allows. Changing text size reflows words, independently of paper zoom.</p></div><div><label class="range-label">text size <output id="text-output">auto</output><input id="text-size" type="range" min="25" max="500" value="100"></label><div class="button-row"><button type="button" id="auto-text">auto</button><button type="button" id="source-text">100%</button></div></div></div>
<div class="setting-row"><div><h3>paper zoom</h3><p>Auto adapts to your screen, enlarging up to 140%. Adjusting its slider uses spare side margins before scrolling becomes necessary. Choose 100% for the PDF’s fixed A4 size, or fit width to fit A4 to your screen.</p></div><div><label class="range-label">paper zoom <output id="zoom-output">auto</output><input id="paper-zoom" type="range" min="25" max="500" value="100"></label><div class="button-row"><button type="button" data-zoom="auto">auto</button><button type="button" data-zoom="fit">fit width</button><button type="button" data-zoom="reference">100%</button></div></div></div>
<div class="setting-row"><div><h3>paper border</h3><p>Show an outline around the paper.</p></div><label class="switch"><input id="visible-paper" type="checkbox">show paper border</label></div>
'''+spacing+'''<details class="fine-adjustment"><summary>fine spacing adjustments</summary><p class="control-help">100% matches the PDF spacing. Adjusting either slider creates custom spacing.</p><label class="range-label">line spacing <output id="line-output">90%</output><input id="line-adjust" type="range" min="10" max="200" value="90"></label><label class="range-label">block gaps <output id="block-output">75%</output><input id="block-adjust" type="range" min="10" max="200" value="75"></label></details></section>
<section data-settings="behavior">'''+ANSWER_MODE_ROW+'''<div class="setting-row"><div><h3>STAR behavior</h3><p>Show the full order when you choose the correct answer or auto-spoil reveals it.</p></div><div class="segmented star-behavior"><label><input id="show-star-order" type="radio" name="star-behavior" value="show" checked><span>show<small class="star-sample">4 → 3 → 2 → 1</small></span></label><label><input type="radio" name="star-behavior" value="hide"><span>hide<small>keep the order hidden</small></span></label></div></div></section>'''
    content+='<section data-settings="marking">'
    content+=question_mark_row('circle','correct',1,'hide')+question_mark_row('cross','wrong',3,'cross')
    content+='<div class="setting-heading marking-heading"><h3>answer marking</h3></div><div class="marking-grid">'
    for key,label in MARKS:
        samples=''
        for correct,number,word in [('true','1','正しい'),('false','2','まちがい')]:
            symbol='✓' if correct=='true' else '✕'
            box=sample_question_box(number) if key=='margin' else f'<span class="option-number">{number}</span>'
            samples+=f'<span class="sample-question" data-correct="{correct}"><span class="sample-margin">{number}</span><span class="sample-option" data-correct="{correct}">{box}<span class="option-text">{word}</span><span class="option-feedback">{symbol}</span></span></span>'
        content+=f'<label class="mark-choice" data-marking="{key}"><input type="radio" name="marking" value="{key}"'+(' checked'if key=='cell'else '')+f'><span class="mark-name">{label.lower()}</span><span class="mark-preview" data-style="{key}" lang="ja" aria-hidden="true">{samples}</span></label>'
    content+='</div></section>'
    content+=timer_settings(reader)
    content+='''<section data-settings="browser"><div class="setting-row js-only"><div><h3>(danger zone) remember this browser</h3><p id="save-status">Saving is on by default. No account required.</p></div><label class="switch"><input id="remember" type="checkbox" checked>save settings, answers, timers and position</label></div><div class="button-row browser-actions js-only"><button id="reset-preferences" type="button">reset settings</button><button id="forget" type="button">forget all saved data</button></div><div class="developer-only developer-settings"><h3>developer mode</h3><p>Principal differences and editorial cases are visible. This local switch is not authentication.</p><button id="disable-dev" type="button">hide developer tools</button></div></section>'''
    label='<span class="settings-label-text">settings</span>'
    return '<details id="settings" class="settings"><summary aria-label="Open settings" title="Settings"><span aria-hidden="true">⚙</span>'+label+'</summary><div class="settings-panel"><div class="settings-title"><h2>settings</h2><button type="button" id="close-settings" class="js-only" aria-label="Close settings">×</button></div>'+content+'</div></details>'


def timer_settings(reader):
    content='''<section data-settings="timer" class="js-only"><div class="setting-row"><div><h3>timer</h3><p>Show the paper timer. Time used is recorded even when the timer is hidden.</p></div><div class="segmented"><label><input type="radio" name="timer-enabled" value="yes" checked><span>enabled</span></label><label><input type="radio" name="timer-enabled" value="no"><span>disabled</span></label></div></div>
<div id="timer-settings"><div class="setting-row"><div><h3>banner controls</h3><p>Show pause/resume and reset beside the timer.</p></div><div class="segmented"><label><input type="radio" name="timer-controls" value="show" checked><span>show</span></label><label><input type="radio" name="timer-controls" value="hide"><span>hide</span></label></div></div>
<div class="setting-row"><div><h3>timer behavior</h3><p>Count down from the time limit or count up from zero. Switching preserves your elapsed time.</p></div><div class="segmented"><label><input type="radio" name="timer-direction" value="down" checked><span>count down</span></label><label><input type="radio" name="timer-direction" value="up"><span>count up</span></label></div></div>'''
    if reader:
        content+='''<div class="setting-row timer-adjust"><div><h3>adjust timer</h3><p>Set a shorter challenge or adjust your current time.</p></div><div class="timer-adjust-controls"><span class="sr-only" id="timer-format-help">Enter hours:minutes:seconds.</span>
<form class="timer-field" id="timer-limit-form"><label for="timer-limit">time limit</label><input id="timer-limit" aria-describedby="timer-format-help" type="text" inputmode="text" autocomplete="off" spellcheck="false" placeholder="1:50:00" required pattern="[0-9]{1,6}:[0-5][0-9]:[0-5][0-9]"><button type="submit">apply limit</button></form>
<form class="timer-field" id="timer-current-form"><label for="timer-current">current time</label><input id="timer-current" aria-describedby="timer-format-help" type="text" inputmode="text" autocomplete="off" spellcheck="false" placeholder="1:50:00" required pattern="[0-9]{1,6}:[0-5][0-9]:[0-5][0-9]"><button type="submit">apply time</button></form>
<p id="timer-edit-status" class="control-help" role="status"></p><div class="button-row"><button type="button" data-timer-action="pause"><span class="timer-action-icon" aria-hidden="true">Ⅱ</span><span class="timer-action-label">pause</span></button><button type="button" data-timer-action="reset"><span class="timer-action-icon" aria-hidden="true">↺</span><span class="timer-action-label">reset timer</span></button><button type="button" data-timer-action="exam">use exam limit</button></div></div></div>'''
    return content+'</div></section>'
