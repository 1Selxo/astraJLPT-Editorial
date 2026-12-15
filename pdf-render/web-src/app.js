/* Local progressive enhancement. No network, account, or model dependency. */
(() => {
  'use strict';
  document.documentElement.classList.add('js');
  const $ = (s, root=document) => root.querySelector(s);
  const $$ = (s, root=document) => [...root.querySelectorAll(s)];
  // Retain text nodes: replacing them invalidates ancestor :has() selectors in
  // Chromium, even when a settings readout has no effect on the paper.
  function setText(node,value){
    if(!node||node.textContent===value)return;
    if(node.childNodes.length===1&&node.firstChild.nodeType===Node.TEXT_NODE)node.firstChild.data=value;
    else node.textContent=value;
  }
  const data = JSON.parse($('#page-data').textContent);
  const themeData = globalThis.AstraThemes;
  const themes = [...themeData.originals, ...themeData.monkeytype];
  if(data.paper&&!data.questions){
    const shared=globalThis.AstraQuestions;
    if(!matchingReaderQuestions(shared))return;
    if(shared?.unit!==data.paper.unit||!Array.isArray(shared.questions))throw new Error('Missing question data for '+data.paper.unit);
    data.questions=shared.questions;
  }
  // Shared controls must exist before saved preferences and event handlers bind.
  const editor=$('#theme-editor-template');
  if(editor){editor.innerHTML=themeData.editorMarkup;editor.replaceWith(editor.content);}
  // Normalize cached shells before grading restores answers or updates labels.
  const progressRoot=$('#progress'),progressCount=$('#progress-count'),progressDetail=$('#progress-detail');
  let progressCorrect=progressRoot?.querySelector('.progress-correct');
  if(progressRoot&&!progressCorrect){
    progressCorrect=document.createElement('span');
    progressCorrect.className='progress-correct';progressCorrect.textContent='correct';
    progressRoot.replaceChildren(progressCount,progressCorrect,progressDetail);
  }
  const catalog=$('.theme-catalog');
  const catalogInputs=catalog?$$('input[name=theme]',catalog):[];
  // Keep parser-created radios: inserting 187 of them into a finished reader
  // is expensive in Firefox. Rebuild only empty/outdated cached shells.
  if(catalog&&(catalogInputs.length!==themeData.monkeytype.length||catalogInputs.some((input,i)=>input.value!==themeData.monkeytype[i].id))){
    const cards=document.createDocumentFragment();
    for(const theme of themeData.monkeytype){
      const card=document.createElement('label'),input=document.createElement('input'),name=document.createElement('span');
      card.className='theme-card';
      card.style.setProperty('--preview-bg',theme.colors.bg);
      card.style.setProperty('--preview-text',theme.colors.main);
      input.type='radio';input.name='theme';input.id='theme-'+theme.id;input.value=theme.id;
      name.textContent=theme.name;card.append(input,name);cards.append(card);
    }
    catalog.replaceChildren(cards);
  }
  const prefix = 'astraJLPT:web:v1:';
  const colorMath=AstraThemeColors, sizingPolicy=AstraReaderSizing, colorRoles=themeData.colorRoles, fillControls=themeData.fillControls;
  const editableColors=colorRoles.filter(r=>r.editable).map(role=>{
    const row=$('[data-color-row="'+role.id+'"]');
    return {role,row,field:$('[data-color-hex]',row),swatch:$('[data-color-swatch]',row),alpha:$('[data-color-alpha]',row),reset:$('[data-color-reset]',row)};
  });
  let effectiveColors={};
  const spacingPresets={original:{line:100,block:100},standard:{line:90,block:75},compact:{line:80,block:50}};
  const questionMarkControls=[['circle-correct','circleCorrect','circle'],['cross-wrong','crossWrong','cross']];
  const defaults = {theme:'astraJLPT_dark', rubi:'show', spacing:'standard', marking:'cell', circleCorrect:false, crossWrong:true, star:true, border:false, text:'auto', textSource:'auto', zoom:'auto', line:90, block:75, spacingVersion:2,autoGrade:true,allowUnclick:true,timerEnabled:true,timerDirection:'down',catalogSort:'recommended',
    llmEnabled:true,llmScope:'wrong',llmPosition:'beginning'};
  let practiceUI=null,exportUI=null;
  const storage = new AstraBrowserMemory(()=>localStorage,prefix);
  // Earlier readers saved a prompt for each unit, including units a user might never reopen.
  storage.removeKeys(key=>key.startsWith('llm-prompt:'));
  function normalizePreferences(values={}) {
    const next={...defaults,...values};
    if(next.rubi!=='hide')next.rubi='show';
    for(const key of ['autoGrade','allowUnclick','timerEnabled','llmEnabled','circleCorrect','crossWrong'])if(typeof next[key]!=='boolean')next[key]=defaults[key];
    if(next.llmScope!=='full')next.llmScope='wrong';
    if(next.llmPosition!=='end')next.llmPosition='beginning';
    if(typeof next.llmPrompt!=='string')delete next.llmPrompt;
    // Old saves wrote timerControls=false even when untouched. Both controls
    // now default to show. Only an explicit hide needs space in the record.
    delete next.timerControls;
    for(const key of ['bannerTimerControls','timerResetWarning','clearSpoilWarning'])if(next[key]!==false)delete next[key];
    for(const key of ['autoSpoil','spoilAll'])if(next[key]!==true)delete next[key];
    if(!['down','up'].includes(next.timerDirection))next.timerDirection='down';
    if(!['recommended','newest','oldest'].includes(next.catalogSort))next.catalogSort='recommended';
    // Older timer records used a clock offset shared by all papers. Preserve
    // that offset for unopened saves; new timers use wall-clock timestamps.
    if(!(Number.isFinite(next.timerDisabledTotal)&&next.timerDisabledTotal>0))delete next.timerDisabledTotal;
    if(!next.timerEnabled&&Number.isFinite(next.timerDisabledAt)&&next.timerDisabledAt>0)
      next.timerDisabledTotal=(next.timerDisabledTotal||0)+Math.max(0,Date.now()-next.timerDisabledAt);
    delete next.timerDisabledAt;
    if(values.spacingVersion!==2){
      const preset=spacingPresets[next.spacing]||spacingPresets.standard;
      next.line=Math.round(preset.line*(Number(values.line)||100)/100);
      next.block=Math.round(preset.block*(Number(values.block)||100)/100);
      next.spacingVersion=2;
    }
    next.customColors=colorMath.sanitize(next.customColors,themes,colorRoles);
    next.fillOpacity=colorMath.sanitizeFills(next.fillOpacity,themes,fillControls);
    return next;
  }
  const saved = storage.preferences();
  let preferences=normalizePreferences(saved.values),remember=saved.remember,answers={},restoring=false;
  let previousPreferences=null,observedPreferences=JSON.stringify(saved),sessionEpoch=saved.epoch;
  const rubiControls=$$('[name=rubi]'),readerTitle=document.title;
  // The native reader uses sibling selectors. In the enhanced reader keep
  // the radios in the settings panel's normal tab order and focus trap.
  for(const input of rubiControls){
    if(input.parentElement===document.body&&input.labels[0]){
      input.labels[0].prepend(input);
      input.removeAttribute('tabindex');
    }
  }
  function displayRubi(mode){
    document.body.dataset.rubi=mode;
    if(!data.paper)return;
    const title=mode==='hide'?readerTitle.replace(/ · astraJLPT$/,' · no rubi · astraJLPT'):readerTitle;
    if(document.title!==title)document.title=title;
  }
  if(rubiControls.length)displayRubi(preferences.rubi);
  function status() {
    setText($('#save-status'),remember&&paperRecord?.unsaved?"Current paper progress couldn't be saved. Free up some browser storage and try again.":!storage.available?'Browser storage is unavailable. You can still read and answer though.':remember?'Saved on this browser. Settings are shared across pages. Your answers and position are saved in each paper.':'Saving is off. This visit stays in memory and your progress will reset when you reload the page.');
  }
  function persist(enable=false) {
    if(!remember&&!enable)return true;
    const record=storage.savePreferences(preferences,enable?null:previousPreferences,enable);
    if(record){
      const next=normalizePreferences(record.values),changed=JSON.stringify(next)!==JSON.stringify(preferences);
      preferences=next;previousPreferences=JSON.parse(JSON.stringify(next));observedPreferences=JSON.stringify(record);
      if(changed)apply();
    } else if(storage.available){remember=false;$('#remember').checked=false;}
    status();
    return Boolean(record)||!remember;
  }
  function syncPreferences(record=storage.preferences()) {
    const serialized=JSON.stringify(record);
    if(!storage.readable){status();return;}
    const newSession=record.remember&&(!remember||record.epoch!==sessionEpoch);
    if(serialized===observedPreferences&&!newSession)return;
    observedPreferences=serialized;remember=record.remember;
    if(remember){
      preferences=normalizePreferences(record.values);
      previousPreferences=JSON.parse(JSON.stringify(preferences));
      if(newSession){
        sessionEpoch=record.epoch;
        pendingBookmark=null;
        observedAnswers='';
        if(paperRecord)restoreSelections(paperRecord.read());
        practiceUI?.restoreTimer();
      }
      apply();
    }else{$('#remember').checked=false;status();}
  }
  function toast(message,host) {
    const t=$('#toast'),parent=host||document.body;
    if(t.parentElement!==parent)parent.append(t);
    t.textContent=message;t.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.hidden=true,4200);
  }
  function select(name,value) {const input=$$('input[name="'+name+'"]').find(i=>i.value===String(value));if(input)input.checked=true;}
  function wcagLuminance(rgb) {
    const f=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
    return .2126*f(rgb[0])+.7152*f(rgb[1])+.0722*f(rgb[2]);
  }
  // User color overrides take precedence over the palette’s selected text-source mode.
  function updateThemeTextColor(theme) {
    const control=$('#monkeytype-text-source'),label=$('#monkeytype-text-status');
    const isMonkeytype=Boolean(theme?.adaptedColors);
    if(control)control.hidden=!isMonkeytype;
    if(!theme)return;
    const mode=['auto','sub','text'].includes(preferences.textSource)?preferences.textSource:'auto';
    const custom=preferences.customColors?.[theme.id]||{};
    const fills=preferences.fillOpacity?.[theme.id]||{};
    effectiveColors=colorMath.resolve(theme,mode,custom,colorRoles,fills);
    for(const role of colorRoles)document.body.style.setProperty('--'+role.id,colorMath.css(effectiveColors[role.id]));
    const bg=effectiveColors.bg;
    document.body.dataset.brightness=wcagLuminance(bg.slice(0,3).map(v=>v/255))>.179?'light':'dark';
    document.body.style.colorScheme=document.body.dataset.brightness;
    if(label)label.textContent='Custom colors override the selected text color source.';
    const count=Object.keys(custom).length+Object.keys(fills).length;
    $('#color-edit-status').textContent=theme.name+(count?' · '+count+' custom setting'+(count===1?'':'s'):' · Original colors');
    $('#reset-theme-colors').disabled=!count;
    for(const {role,field,swatch,alpha,reset} of editableColors){
      const color=effectiveColors[role.id];
      if(document.activeElement!==field){field.value=colorMath.hex(color);field.removeAttribute('aria-invalid');}
      swatch.value=colorMath.hex([...color.slice(0,3),1]);
      swatch.style.setProperty('--swatch-color',colorMath.css(color));
      if(alpha){alpha.value=Math.round(color[3]*1000)/10;alpha.nextElementSibling.textContent=Math.round(color[3]*1000)/10+'%';}
      reset.disabled=!custom[role.id];
    }
    for(const control of fillControls){
      const opacity=fills[control.id]??control.default;
      $('[data-fill-opacity="'+control.id+'"]').value=opacity;
      $('#opacity-'+control.id+'-output').textContent=opacity+'%';
      $('[data-fill-reset="'+control.id+'"]').disabled=!Object.hasOwn(fills,control.id);
    }
  }
  function brightness() {
    const id=$('input[name="theme"]:checked')?.value;
    if(id)document.body.dataset.theme=id;
    for(const button of $$('#quick-picks button'))button.setAttribute('aria-pressed',String(button.dataset.theme===id));
    updateThemeTextColor(themes.find(t=>t.id===id));
  }
  function setCustomColor(key,value){
    const role=colorRoles.find(r=>r.id===key),valid=colorMath.normalize(value,role.alpha);
    if(!valid)return false;
    preferences.customColors??={};
    preferences.customColors[preferences.theme]??={};
    preferences.customColors[preferences.theme][key]=valid;
    brightness();persist();return true;
  }
  for(const field of $$('[data-color-hex]')){
    field.addEventListener('input',()=>{field.setAttribute('aria-invalid',String(!setCustomColor(field.dataset.colorHex,field.value)));});
    field.addEventListener('blur',()=>{
      // Incomplete/invalid input never reaches CSS or storage; restore the last valid value.
      field.value=colorMath.hex(effectiveColors[field.dataset.colorHex]);field.removeAttribute('aria-invalid');
    });
    field.addEventListener('keydown',e=>{if(e.key==='Enter')field.blur();});
  }
  for(const field of $$('[data-color-swatch]'))field.addEventListener('input',()=>{
    const key=field.dataset.colorSwatch,c=colorMath.rgba(field.value);c[3]=effectiveColors[key][3];setCustomColor(key,colorMath.hex(c));
  });
  for(const field of $$('[data-color-alpha]'))field.addEventListener('input',()=>{
    const key=field.dataset.colorAlpha,c=[...effectiveColors[key]];c[3]=Number(field.value)/100;setCustomColor(key,colorMath.hex(c));
  });
  for(const button of $$('[data-color-reset]'))button.addEventListener('click',()=>{
    delete preferences.customColors?.[preferences.theme]?.[button.dataset.colorReset];brightness();persist();
  });
  for(const field of $$('[data-fill-opacity]'))field.addEventListener('input',()=>{
    const key=field.dataset.fillOpacity,value=Number(field.value),control=fillControls.find(c=>c.id===key);
    preferences.fillOpacity??={};preferences.fillOpacity[preferences.theme]??={};
    if(value===control.default)delete preferences.fillOpacity[preferences.theme][key];
    else preferences.fillOpacity[preferences.theme][key]=value;
    brightness();persist();
  });
  for(const button of $$('[data-fill-reset]'))button.addEventListener('click',()=>{
    delete preferences.fillOpacity?.[preferences.theme]?.[button.dataset.fillReset];brightness();persist();
  });
  $('#reset-theme-colors')?.addEventListener('click',()=>{
    delete preferences.customColors?.[preferences.theme];delete preferences.fillOpacity?.[preferences.theme];brightness();persist();
  });
  const settings=$('#settings'), panel=$('.settings-panel');
  let readingAnchor=null,settingsGeneration=0;
  function captureReading(){
    const nodes=$$('.paper .question,.paper .source-block,.paper .section-heading');
    const edge=($('.reader-subbar')?.getBoundingClientRect().bottom||0)+8;
    const node=nodes.find(n=>n.getBoundingClientRect().bottom>edge);
    return node?{node,top:node.getBoundingClientRect().top}:null;
  }
  function alignReading(anchor){
    if(anchor.node?.isConnected)window.scrollBy(0,anchor.node.getBoundingClientRect().top-anchor.top);
    // Automatic scrolling must not claim a newer bookmark from another tab.
    lastScrollY=window.scrollY;
  }
  function startSettingsVisit(){settingsGeneration++;readingAnchor=captureReading();}
  settings.querySelector('summary').addEventListener('pointerdown',()=>{if(!settings.open)startSettingsVisit();});
  settings.querySelector('summary').addEventListener('keydown',e=>{if(!settings.open&&(e.key==='Enter'||e.key===' '))startSettingsVisit();});
  settings.addEventListener('toggle',()=>{
    if(settings.open){if(!readingAnchor)startSettingsVisit();sizing();return;}
    const anchor=readingAnchor,generation=settingsGeneration;readingAnchor=null;
    requestAnimationFrame(()=>requestAnimationFrame(()=>{if(!settings.open&&generation===settingsGeneration&&anchor)alignReading(anchor);}));
  });
  const closeSettings=()=>exportUI.leave(()=>{settings.open=false;settings.querySelector('summary').focus({preventScroll:true});});
  $('#close-settings')?.addEventListener('click',closeSettings);
  settings.querySelector('summary').addEventListener('click',event=>{
    if(settings.open&&exportUI.dirty()){event.preventDefault();closeSettings();}
  });
  document.addEventListener('click',event=>{
    if(!settings.open||settings.contains(event.target)||event.target.closest('dialog')||!exportUI.dirty())return;
    event.preventDefault();event.stopPropagation();closeSettings();
  },true);
  document.addEventListener('click',e=>{if(settings.open&&!settings.contains(e.target)&&!e.target.closest?.('dialog'))settings.open=false;});
  document.addEventListener('keydown',e=>{
    if(e.target.closest?.('dialog'))return;
    if(e.key==='Escape'&&settings.open){e.preventDefault();closeSettings();}
    if((e.altKey||e.ctrlKey)&&e.shiftKey&&e.key.toLowerCase()==='d'){e.preventDefault();setDev(!document.body.classList.contains('developer'));}
    if(e.key==='Tab'&&settings.open){const focus=$$('a,button,input,textarea,summary,[tabindex="0"]',settings).filter(x=>!x.disabled&&x.getClientRects().length);if(e.shiftKey&&document.activeElement===focus[0]){e.preventDefault();focus.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===focus.at(-1)){e.preventDefault();focus[0].focus();}}
  });
  let dev=false;
  try{dev=sessionStorage.getItem(prefix+'developer')==='true';}catch(_){}
  function setDev(value,announce=true){
    document.body.classList.toggle('developer',value);
    if($('#historical'))$('#historical').hidden=!value;
    $('#boar')?.setAttribute('aria-pressed',String(value));
    try{sessionStorage.setItem(prefix+'developer',String(value));sessionStorage.removeItem(prefix+'historical');}catch(_){}
    if(announce)toast(value?'Developer mode and older chapters enabled.\nSHIFT+CLICK the top-left astraJLPT logo or\nALT+SHIFT+D to toggle Developer mode.':'Developer mode and older chapters hidden.');
  }
  setDev(Boolean(data.review)||dev,false);
  $('#disable-dev')?.addEventListener('click',()=>setDev(false));
  // Long press the wordmark for a touch-friendly hidden developer activation.
  let hold=0,held=false;
  $('#brand')?.addEventListener('pointerdown',()=>{held=false;hold=setTimeout(()=>{held=true;setDev(!document.body.classList.contains('developer'));},1800);});
  for(const ev of ['pointerup','pointercancel','pointerleave'])$('#brand')?.addEventListener(ev,()=>clearTimeout(hold));
  $('#brand')?.addEventListener('click',e=>{clearTimeout(hold);if(held){e.preventDefault();held=false;}else if(e.shiftKey){e.preventDefault();setDev(!document.body.classList.contains('developer'));}});
  $('#boar')?.addEventListener('click',()=>{setDev(!document.body.classList.contains('developer'));const target=$('#historical');if(target&&!target.hidden)target.scrollIntoView({behavior:'instant',block:'nearest'});});
  // Suggestions vary, selected theme does not. Never shuffle paper or option order.
  const quick=$('#quick-picks');
  if(quick){
    const pool=[...themeData.monkeytype];
    for(let n=0;n<3;n++){
      const random=crypto.getRandomValues(new Uint32Array(1))[0];
      const theme=pool.splice(random%pool.length,1)[0];
      const input=$('input[name="theme"][value="'+CSS.escape(theme.id)+'"]');
      const button=document.createElement('button');
      button.type='button';button.className='theme-card';button.textContent=theme.name;button.dataset.theme=theme.id;
      button.style.setProperty('--preview-bg',theme.colors.bg);button.style.setProperty('--preview-text',theme.colors.main);
      button.addEventListener('click',()=>input.click());quick.append(button);
    }
  }
  $('#theme-search')?.addEventListener('input',e=>{const term=e.target.value.trim().toLowerCase();for(const card of $$('.theme-catalog .theme-card'))card.hidden=!card.textContent.toLowerCase().includes(term);});
  function filterReview(){const kind=$('#review-filter')?.value||'all',term=($('#review-search')?.value||'').trim().toLowerCase();const groups=$$('.review-group');let shown=0;for(const group of groups){group.hidden=!(kind==='all'||group.dataset.kinds.split(' ').includes(kind))||!group.textContent.toLowerCase().includes(term);if(!group.hidden)shown++;}if($('#review-count'))$('#review-count').textContent=shown+' / '+groups.length+' item groups';}
  $('#review-filter')?.addEventListener('change',filterReview);$('#review-search')?.addEventListener('input',filterReview);filterReview();
  const paper=$('.paper'), stage=$('.paper-stage');
  // Cached readers put the gutter before the stem. Its native grid alignment
  // and the printed anchors both use the mark after the four choices.
  for(const mark of paper?$$('.question > .margin-answer',paper):[]){
    const question=mark.parentElement;
    $('.options-grid',question).append(mark);
    const hiddenLabel=$('.question-no.sr-only',question);
    if(hiddenLabel){
      const number=$$('.dialogue-utterance u > .tex-latin',question).find(n=>n.textContent===hiddenLabel.textContent);
      number?.classList.add('inline-question-no');
    }
  }
  // One seed per document. An answer ID reproduces the same mark after a restore,
  // a theme switch or a reselect, independent of the order in which answers appear.
  const numberMarkSeed=Math.floor(Math.random()*0x100000000);
  const drawnMarks=new WeakMap();
  function setNumberMark(target,key,correct){
    if(drawnMarks.get(target)===correct)return;
    drawnMarks.set(target,correct);
    let state=numberMarkSeed;
    for(const ch of key)state=Math.imul(state^ch.charCodeAt(0),16777619);
    function random(){
      state=(Math.imul(state,1664525)+1013904223)>>>0;
      return state/0x100000000;
    }
    const column=Math.floor(random()*16);
    const angle=correct?360*random():10*random()-5;
    // Percent translations use the square's width and height, in 48 viewBox units.
    const offset=()=>((2*random()-1)*(correct?2:1.5)*100/48).toFixed(4)+'%';
    target.style.setProperty('--number-column',String(column));
    target.style.setProperty('--number-jitter',`translate(${offset()}, ${offset()}) rotate(${angle.toFixed(3)}deg)`);
  }
  function prepareAnswerMarks(scope,marking){
    const choices=marking==='number'?'.answer-radio:is(:checked,[data-spoiled])':'.answer-radio:checked';
    for(const input of $$(choices,scope)){
      const correct=input.dataset.correct==='true';
      if(input.checked)setNumberMark(input.closest('.question'),input.name,correct);
      if(marking==='number')setNumberMark(input.nextElementSibling,input.id,correct);
    }
  }
  for(const sample of $$('.mark-preview[data-style=number] .sample-option')){
    setNumberMark(sample,'preview-'+sample.dataset.correct,sample.dataset.correct==='true');
  }
  let rubiAnchor=null;
  const sizingContainers=paper?[$('.exam-section',paper),...$$('.cloze-frame',paper)].filter(Boolean):[];
  let paperZoom=1, sizingFrame=0, paperFrame, currentLayout,lastSizingKey='',fittedLayoutKey='',fittedRubi,metricGeneration=0;
  const nativeMarginAnchors=CSS.supports('anchor-scope: all')&&CSS.supports('top: anchor(--choice-1 center)');
  function alignMarginAnswers(){
    if(nativeMarginAnchors||document.body.dataset.marking!=='margin')return;
    const offsets=[];
    for(const grid of $$('.options-grid',paper)){
      const numbers=$$('.option-number:not(.sr-only), .printed-choice',grid);
      if(!numbers.length)continue;
      const row=grid.getBoundingClientRect();
      let sum=0;
      for(const number of numbers){
        const rect=number.getBoundingClientRect();
        const fraction=number.classList.contains('printed-choice')
          ?parseFloat(getComputedStyle(number).getPropertyValue('--printed-y'))/100:.5;
        sum+=rect.top+rect.height*fraction;
      }
      offsets.push([$('.margin-answer',grid),(sum/numbers.length-row.top-row.height/2)/paperZoom]);
    }
    for(const [mark,offset] of offsets)mark.style.setProperty('--margin-adjust-y',offset+'px');
  }
  // Keep one set of intrinsic widths per mode. Typography changes still
  // invalidate measurements through metricsKey, and each element has at most two entries.
  const rubiMetrics={
    show:{tables:new WeakMap(),options:new WeakMap()},
    hide:{tables:new WeakMap(),options:new WeakMap()}
  };
  // Keep a circled reference on the same line as the start of its underline.
  // Move ruby and other inline elements intact so their readings stay attached.
  for(const label of paper?$$('u[data-reference-label]>.old-reference-label',paper):[]){
    if(!/^[①-⑳]$/.test(label.textContent))continue;
    const start=document.createElement('span');start.className='old-reference-start';
    label.before(start);start.append(label);
    while(start.nextSibling){
      const next=start.nextSibling;
      if(next.nodeType===Node.TEXT_NODE){
        const first=next.data.match(/^\s*\S\p{M}*/u);
        if(first&&first[0].length<next.length)next.splitText(first[0].length);
      }
      start.append(next);
      if(next.textContent.trim())break;
    }
  }
  // Keep the out-of-flow paint layer in place across fits. Inserting an
  // inline child during measurement can leave Chromium's neighboring ruby
  // lines at a different pitch until the paragraph is laid out again.
  for(const rule of paper?$$('u[data-reference-label]:not([data-reference-clearance])',paper):[]){
    const label=rule.querySelector('.old-reference-label');
    if(!label||rule.closest('.vertical-frame')||rule.querySelector('.shared-reference-note'))continue;
    const art=document.createElementNS('http://www.w3.org/2000/svg','svg');
    art.setAttribute('class','circle-art');art.setAttribute('aria-hidden','true');art.setAttribute('focusable','false');
    label.append(art);
  }
  const spacedClozes=new Set();
  const wordColumns=new Map();
  const stemBlanks=paper?$$(':is(.dialogue-utterance,.question-content) :is(.cloze-punctuation,.context-blank)',paper):[];
  for(const word of paper?$$('.wakachi',paper):[]){
    const column=word.closest('.option-text,.example-options>span,.example-native-options>span,.example-source-options>span,p,h2,h3,h4,li,td,th,div');
    if(!column)continue;
    if(!wordColumns.has(column))wordColumns.set(column,[]);
    wordColumns.get(column).push(word);
  }
  const wrappedWords=[],wordBreaks=[],tightColumns=new Set();
  const originalHeadingRuby=new Map();
  const percentageControls=new Map();
  // Enhance the existing shell, including pages cached before these fields
  // existed. Each slider keeps its own label; the textbox has a separate name.
  for(const [id,key,outputId,label]of[['text-size','text','text-output','Text size'],['paper-zoom','zoom','zoom-output','Paper zoom']]){
    const slider=$('#'+id);if(!slider)continue;
    const wrapper=document.createElement('div'),caption=document.createElement('label'),readout=document.createElement('span');
    const mode=document.createElement('span'),field=document.createElement('input');
    wrapper.className='range-label sizing-control';caption.htmlFor=id;caption.textContent=label.toLowerCase();
    readout.id=outputId;readout.className='percentage-readout';mode.append(document.createTextNode(''));
    field.id=key+'-percent';field.type='text';field.inputMode='decimal';field.autocomplete='off';field.spellcheck=false;
    field.setAttribute('aria-label',label+' percentage');field.title='Enter a percentage; press Enter or leave the field to apply.';
    const control={slider,mode,field,value:'100',dirty:false};percentageControls.set(key,control);
    readout.append(mode,field,document.createTextNode('%'));
    slider.closest('.range-label').replaceWith(wrapper);wrapper.append(caption,readout,slider);
    field.addEventListener('input',()=>{control.dirty=true;});
    field.addEventListener('blur',()=>{
      if(!control.dirty)return;control.dirty=false;
      const raw=field.value.trim(),number=Number(raw.replace(/%$/,'').trim());
      if(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)\s*%?$/.test(raw)&&Number.isFinite(number)){
        const value=Math.max(Number(slider.min),Math.min(Number(slider.max),Math.round(number)));
        field.value=String(value);changeSizing(key,value);
      }else field.value=control.value;
    });
    field.addEventListener('keydown',event=>{
      if(event.key==='Enter'){event.preventDefault();field.blur();}
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();control.dirty=false;field.value=control.value;field.blur();}
    });
  }
  function percentage(key,value,mode){
    const control=percentageControls.get(key);if(!control)return;
    control.value=String(value);if(!control.dirty)control.field.value=control.value;
    if(!paper)control.field.placeholder=value===''?'—':'';
    setText(control.mode,mode);
  }
  function sizing(){
    if(!sizingFrame)sizingFrame=requestAnimationFrame(()=>applySizing());
  }
  let headingMetricsKey='';
  if(paper){
    paperFrame=document.createElement('div');paperFrame.className='paper-frame';
    paper.before(paperFrame);paperFrame.append(paper);
  }
  function sizePaperFrame(){
    // A transform scales text and hitboxes together without CSS zoom's
    // browser-dependent font sizing. Reserve exactly the painted page size.
    const rect=paper.getBoundingClientRect();
    const width=rect.width+'px',height=rect.height+'px';
    if(paperFrame.style.width!==width)paperFrame.style.width=width;
    if(paperFrame.style.height!==height)paperFrame.style.height=height;
  }
  function fitTables(metricsKey,tableMetrics){
    // TeX weights divide the measure after padding and rules. Native table
    // columns ignore mixed percent/length calc values, so resolve those source
    // weights against the current untransformed CSS measure. Percent widths
    // remain the readable no-JavaScript fallback.
    const rows=$$('table[data-column-weights]').map(table=>({table,cols:$$('colgroup>col',table).filter(col=>col.closest('table')===table),weights:table.dataset.columnWeights.split(',').map(Number),samples:[],scrollLeft:table.parentElement.scrollLeft})).filter(row=>row.cols.length===row.weights.length&&getComputedStyle(row.table).display==='table');
    const byTable=new Map(rows.map(row=>[row.table,row]));
    for(const row of rows){
      row.total=row.weights.reduce((a,b)=>a+b,0);row.table.style.minWidth='';
      row.cols.forEach((col,i)=>col.style.width=(100*row.weights[i]/row.total)+'%');
      row.depth=0;for(let p=row.table.parentElement.closest('table');p;p=p.parentElement.closest('table'))row.depth++;
    }
    // Resolve descendants first. A parent's minimum must depend on a nested
    // table's intrinsic minimum, never its width from the preceding resize.
    for(const row of [...rows].sort((a,b)=>b.depth-a.depth)){
      const cached=tableMetrics.get(row.table);
      if(cached?.key===metricsKey){
        Object.assign(row,cached);row.table.style.minWidth=row.minimum+'px';continue;
      }
      const occupied=[];
      for(const [r,tr] of [...row.table.rows].entries()){
        let c=0;
        for(const cell of [...tr.cells]){
          while(occupied[r]?.[c])c++;
          const span=cell.colSpan,clone=cell.cloneNode(true);
          // Measure the actual unbreakable content, including whole ruby and
          // bound dates, with the cell's inherited fonts and padding intact.
          // Absolute probes never take part in table layout or accessibility.
          clone.style.cssText+=';position:absolute;visibility:hidden;display:block;width:min-content;min-width:0;max-width:none;height:auto;box-sizing:content-box';
          const originals=$$('table',cell),copies=$$('table',clone);
          originals.forEach((table,i)=>{
            const child=byTable.get(table);if(!child)return;
            const copy=copies[i];copy.style.width=child.minimum+'px';copy.style.minWidth=child.minimum+'px';
            const wrapper=copy.parentElement;
            if(wrapper.classList.contains('table-scroll'))wrapper.style.cssText+=';width:'+child.minimum+'px;min-width:'+child.minimum+'px;max-width:none;overflow:visible';
          });
          clone.setAttribute('aria-hidden','true');tr.append(clone);
          row.samples.push({clone,column:c,span});
          for(let y=r;y<r+cell.rowSpan;y++){occupied[y]??=[];for(let x=c;x<c+span;x++)occupied[y][x]=true;}
          c+=span;
        }
      }
      const cell=$('td,th',row.table),cs=getComputedStyle(cell),px=x=>parseFloat(x)||0;
      const rule=(px(cs.borderLeftWidth)+px(cs.borderRightWidth))/2;
      row.cellSpace=px(cs.paddingLeft)+px(cs.paddingRight)+rule;
      row.rule=rule;
      let minTextWidth=0;
      for(const {clone,column,span} of row.samples){
        const weight=row.weights.slice(column,column+span).reduce((a,b)=>a+b,0);
        const needed=Math.max(0,clone.getBoundingClientRect().width/paperZoom-span*row.cellSpace);
        if(weight)minTextWidth=Math.max(minTextWidth,needed*row.total/weight);
      }
      // Retain source column proportions. If a cell cannot fit, the existing
      // scroll wrapper exposes the wider table instead of overlapping cells.
      row.minimum=Math.ceil(minTextWidth+row.cols.length*row.cellSpace+rule);
      tableMetrics.set(row.table,{key:metricsKey,minimum:row.minimum,cellSpace:row.cellSpace,rule:row.rule});
      row.samples.forEach(({clone})=>clone.remove());row.table.style.minWidth=row.minimum+'px';
    }
    for(const row of rows){
      const width=parseFloat(getComputedStyle(row.table).width)||row.minimum;
      row.textWidth=Math.max(1,width-row.rule-row.cols.length*row.cellSpace);
      row.cols.forEach((col,i)=>col.style.width=(row.textWidth*row.weights[i]/row.total+row.cellSpace)+'px');
      // Resetting provisional widths can momentarily clamp an existing pan.
      // Restore it only after the final minimum and column widths are set.
      row.table.parentElement.scrollLeft=row.scrollLeft;
    }
  }
  function fitOptions(metricsKey,optionMetrics){
    const px=value=>parseFloat(value)||0;
    // A printed single column keeps its layout at every width and text size.
    const flexible=':not([data-native-cols="1"],[data-image-panels])';
    const rows=$$('.question'+flexible,paper).map(q=>({
      q,grid:$('.options-grid',q),wanted:Number(q.dataset.nativeCols)||1,samples:[]
    }));
    for(const row of rows){
      const cached=optionMetrics.get(row.grid);
      if(cached?.key===metricsKey){row.requirements=cached.requirements;continue;}
      for(const el of $$('.option-text',row.q)){
      const clone=el.cloneNode(true);clone.style.cssText='position:absolute;visibility:hidden;white-space:nowrap;width:max-content;max-width:none';
      clone.setAttribute('aria-hidden','true');el.parentNode.append(clone);row.samples.push({el,clone});
      }
    }
    for(const row of rows){
      row.width=row.grid.getBoundingClientRect().width/paperZoom;
      row.gap=px(getComputedStyle(row.grid).columnGap);
      row.requirements??=row.samples.map(({el,clone})=>{
        const cell=getComputedStyle(el.parentElement),text=getComputedStyle(el);
        const tracks=cell.gridTemplateColumns.split(/\s+/).map(px);
        // The middle track holds the answer. Account for the real number and
        // feedback tracks, gaps, text margins and cell edges at every text size.
        const fixed=tracks[0]+tracks[2]+2*px(cell.columnGap)
          +['paddingLeft','paddingRight','borderLeftWidth','borderRightWidth','marginLeft','marginRight'].reduce((sum,key)=>sum+px(cell[key]),0)
          +px(text.marginLeft)+px(text.marginRight);
        return clone.getBoundingClientRect().width/paperZoom+fixed;
      });
      optionMetrics.set(row.grid,{key:metricsKey,requirements:row.requirements});
      row.required=Math.max(...row.requirements);
      row.weights=row.grid.dataset.columnWeights?.split(',').map(Number);
    }
    for(const row of rows){
      row.samples.forEach(({clone})=>clone.remove());let cols=row.wanted;
      // Round down to the browser's layout precision so boundary cases do not
      // choose four columns when the last fraction of a glyph cannot fit.
      const fits=count=>row.weights&&count===row.wanted
        ?row.requirements.every((required,i)=>Math.floor(row.width*row.weights[i%count]*64)/64>=required)
        :Math.floor((row.width-(count-1)*(row.weights?0:row.gap))/count*64)/64>=row.required;
      while(cols>1&&!fits(cols))cols=cols>2?2:1;
      row.grid.style.setProperty('--option-columns',String(cols));
      if(row.weights){
        row.grid.style.gridTemplateColumns=cols===row.wanted?row.weights.map(w=>(w*100)+'%').join(' '):'repeat('+cols+',minmax(0,1fr))';
        row.grid.style.columnGap=cols===row.wanted?((1-row.weights.reduce((a,b)=>a+b,0))/(cols-1)*100)+'%':'0';
      }
    }
    // Worked examples also use their printed column count as the upper bound.
    const examples=$$(':is(.example-options,.example-native-options,.example-source-options)'+flexible,paper)
      .map(grid=>({grid,wanted:Number(grid.dataset.nativeCols)||4,samples:[]}));
    for(const row of examples){
      const cached=optionMetrics.get(row.grid);
      if(cached?.key===metricsKey){row.required=cached.required;continue;}
      for(const el of [...row.grid.children]){
      const clone=el.cloneNode(true);clone.style.cssText='position:absolute;visibility:hidden;white-space:nowrap;width:max-content;max-width:none';
      clone.setAttribute('aria-hidden','true');row.grid.append(clone);row.samples.push(clone);
      }
    }
    for(const row of examples){
      row.width=row.grid.getBoundingClientRect().width/paperZoom;
      row.gap=px(getComputedStyle(row.grid).columnGap);
      row.required??=Math.max(...row.samples.map(el=>el.getBoundingClientRect().width/paperZoom));
      optionMetrics.set(row.grid,{key:metricsKey,required:row.required});
    }
    for(const row of examples){
      row.samples.forEach(el=>el.remove());let cols=row.wanted;
      while(cols>1&&Math.floor((row.width-(cols-1)*row.gap)/cols*64)/64<row.required)cols=cols>2?2:1;
      row.grid.style.setProperty('--example-columns',String(cols));
    }
  }
  function fitHeadings(metricsKey){
    if(!paper||headingMetricsKey===metricsKey)return;
    const zoom=paperZoom;
    const rows=[];
    for(const heading of $$('.section-heading')){
      const label=$('.heading-label',heading);if(!label)continue;
      const cs=getComputedStyle(heading),ls=getComputedStyle(label);
      const em=parseFloat(cs.fontSize)/(parseFloat(cs.getPropertyValue('--glyph-scale'))||1);
      const horizontal=parseFloat(cs.getPropertyValue('--heading-horizontal-scale'))||1;
      const visual=$('.heading-label-visual',label);
      const pullback=parseFloat(cs.getPropertyValue('--heading-continuation-pullback-em'));
      rows.push({heading,label,horizontal,em,pullback,margin:parseFloat(ls.marginRight),width:visual?visual.getBoundingClientRect().width/zoom/horizontal:null});
    }
    // Two measurement phases keep each heading from forcing a document layout.
    for(const row of rows)if(row.width!==null)row.label.style.setProperty('--heading-label-width',row.width+'px');
    for(const row of rows)row.hang=Math.max(0,row.label.getBoundingClientRect().width/zoom/row.horizontal+row.margin-row.em*(Number.isFinite(row.pullback)?row.pullback:1));
    for(const row of rows)row.heading.style.setProperty('--heading-hang',row.hang+'px');
    headingMetricsKey=metricsKey;
  }
  // A scanned spelling has no text runs. Measure the installed image in its
  // actual answer cell. An image can extend into the next choice even when
  // every number fits. Respect the viewing window of a cropped source image.
  function fitSpellingChoices(){
    const changes=[];
    // Unscored examples have neither an option-text track nor a feedback
    // column. Measure the number and its authored gap up to the decoded scan.
    for(const grid of $$('.example-options:not([data-image-panels]):has(img.source-image-glyph)',paper)){
      const scans=$$('img.source-image-glyph',grid);
      let required=0,escaped=false;
      for(const img of scans){
        const cell=img.closest('.example-options>span');
        if(!cell)continue;
        const r=document.createRange();r.setStart(cell,0);r.setEndBefore(img.closest('.source-pixel-window')||img);
        const label=[...r.getClientRects()].reduce((sum,b)=>Math.max(sum,b.width),0);
        const box=(img.closest('.source-pixel-window')||img).getBoundingClientRect();
        const track=cell.getBoundingClientRect();
        if(box.left<track.left-.5||box.right>track.right+.5)escaped=true;
        required=Math.max(required,(box.width+label)/paperZoom+parseFloat(getComputedStyle(cell).fontSize));
      }
      const wanted=Number(grid.dataset.nativeCols)||scans.length;
      // Some printed examples put the number above a full-size scan. Those
      // tracks already fit, even if the two would not fit side by side.
      if(!required||!escaped&&grid.scrollWidth<=grid.clientWidth+1)continue;
      let columns=wanted;
      const gap=parseFloat(getComputedStyle(grid).columnGap)||0;
      while(columns>1&&(grid.parentElement.clientWidth-(columns-1)*gap)/columns<required)columns=columns>2?2:1;
      changes.push([grid,columns]);
    }
    for(const grid of $$('.options-grid:has(img.source-image-glyph)',paper)){
      let width=0,short=false;
      for(const img of $$('img.source-image-glyph',grid)){
        const cell=img.closest('.option-item'),box=(img.closest('.source-pixel-window')||img).getBoundingClientRect();
        if(!cell||!box.width)continue;
        const text=cell.getBoundingClientRect();
        if(box.right>text.right+.5||box.left<text.left-.5)short=true;
        width=Math.max(width,box.width/paperZoom);
      }
      if(!short)continue;
      const em=parseFloat(getComputedStyle(grid).fontSize);
      const question=grid.closest('.question'),available=question.clientWidth;
      let columns=Number(question.dataset.nativeCols)||1;
      // Numeral, feedback, gaps and inset use 2.6 em in the fallback grid.
      while(columns>1&&available/columns<width+2.6*em)columns=columns>2?2:1;
      changes.push([grid,columns]);
    }
    for(const [grid,columns] of changes){
      grid.style.setProperty('--spelling-columns',columns);
      grid.classList.add('fit-spellings');fittedRows.add(grid);
      const row=grid.closest('.old-target-row');if(row)tightColumns.add(row);
    }
  }
  function fitNoticeTitles(){
    const titles=$$('.notice-arch',paper);
    for(const title of titles)title.classList.remove('flat-arch');
    const flat=titles.filter(title=>{
      const letters=[...title.children];
      return letters.some(glyph=>glyph.offsetTop!==letters[0].offsetTop)||title.scrollWidth>title.clientWidth+1;
    });
    for(const title of flat)title.classList.add('flat-arch');
  }
  function fitAnswerExamples(){
    const lines=$$('.example-answer-line:has(.answer-example-label)',paper);
    if(!lines.length)return;
    for(const line of lines){
      line.classList.remove('fit-answers');
      line.style.removeProperty('--label-center');line.style.removeProperty('--row-center');
    }
    const short=lines.filter(line=>line.scrollWidth>line.clientWidth+1);
    for(const line of short)line.classList.add('fit-answers');
    // Measure the visible reading and base together. In no-rubi mode an
    // empty ruby box can remain, so use the actual rendered text fragments.
    const r=document.createRange(),ctx=document.createElement('canvas').getContext('2d'),writes=[];
    for(const line of lines){
      const label=$('.answer-example-label',line);
      if(!label)continue;
      const kana=label.dataset.labelScript==='kana';
      if(kana?parseFloat(getComputedStyle(label).getPropertyValue('--example-answer-baseline-pt'))<26:!$('ruby',label))continue;
      const cell=label.closest('td,th').getBoundingClientRect();
      let top=Infinity,bottom=-Infinity;
      const walker=document.createTreeWalker(label,NodeFilter.SHOW_TEXT);
      while(walker.nextNode()){
        const n=walker.currentNode;
        if(!n.data.trim()||n.parentElement.closest('rp,.sr-only'))continue;
        r.selectNodeContents(n);const b=r.getBoundingClientRect();if(!b.height)continue;
        const cs=getComputedStyle(n.parentElement);
        ctx.font=cs.fontWeight+' '+cs.fontSize+' '+cs.fontFamily;
        const m=ctx.measureText(n.data);
        top=Math.min(top,b.top+((m.fontBoundingBoxAscent-m.actualBoundingBoxAscent)||0)*paperZoom);
        bottom=Math.max(bottom,b.bottom-((m.fontBoundingBoxDescent-m.actualBoundingBoxDescent)||0)*paperZoom);
      }
      if(!Number.isFinite(top))continue;
      const center=(cell.top+cell.bottom)/2;
      let shift=center-(top+bottom)/2;
      if(kana){
        // Tall historical kana rows already include a label-only optical
        // offset. Balance the group without changing its internal placement.
        const bubble=$('.answer-bubble',line).getBoundingClientRect();
        shift=(shift+center-(bubble.top+bubble.bottom)/2)/2;
      }
      if(Math.abs(shift)>.5)writes.push({line,kana,shift:shift/paperZoom+'px'});
    }
    for(const {line,kana,shift} of writes){
      line.style.setProperty('--label-center',shift);
      if(kana)line.style.setProperty('--row-center',shift);
    }
  }
  // Some historical measures fit their box but leave almost no room for
  // speech, an explanation or an answer. Release just that indent or column.
  function fitReadingColumns(){
    const compact=new Set();
    function measure(el){
      const s=getComputedStyle(el),em=parseFloat(s.fontSize);
      return (el.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight))/em;
    }
    for(const el of $$('.dialogue-utterance,.notice-label-row>:last-child,.document-metadata-row>:nth-child(3n)',paper)){
      if(measure(el)<4&&el.getBoundingClientRect().height)
        tightColumns.add(el.closest('.dialogue,.notice-label-row,.document-metadata-row'));
    }
    for(const el of $$('.notice-art-row>:not(img),.label-value-list>:last-child',paper)){
      if(measure(el)<4&&el.textContent.trim())compact.add(el.parentElement);
    }
    for(const el of $$('.old-question .question-content:not(.sr-only),.example-options,.worked-example>p,.notice-frame p,.document-section p',paper)){
      if(!el.clientHeight||el.closest('.table-scroll,.vertical-frame,.old-note-definition'))continue;
      if(el.matches('.example-options[data-image-panels]')){
        const bounds=el.closest('.worked-example,.source-block').getBoundingClientRect();
        if($$('img',el).some(img=>img.getBoundingClientRect().right>bounds.right+1))compact.add(el);
        continue;
      }
      if(measure(el)>=3.5)continue;
      if(el.matches('.question-content'))tightColumns.add(el);
      else if(el.matches('.example-options')||parseFloat(getComputedStyle(el).paddingLeft)>0)compact.add(el);
    }
    for(const el of $$('.native-folded-memo,.notice-frame,.old-picture-dialogue',paper)){
      if(measure(el)>=5.5)continue;
      if(el.matches('.old-picture-dialogue'))compact.add(el);
      else tightColumns.add(el);
    }
    for(const el of $$('.option-text',paper)){
      if(!el.clientHeight||el.closest('.chronology-scroll,.fit-spellings')||el.querySelector('img'))continue;
      const s=getComputedStyle(el),grid=el.closest('.options-grid');
      const split=s.display==='grid'&&el.children.length>1;
      const framed=el.querySelector(':scope>.source-native-frame');
      // Reclaim a printed answer indent before splitting a word that
      // fits on a complete line. Leave the number and feedback in place.
      if(grid&&wordColumns.has(el)&&el.scrollWidth>el.clientWidth+1){
        const width=el.getBoundingClientRect().width,indent=parseFloat(getComputedStyle(grid).marginLeft)*paperZoom;
        // A wider sibling may need the full row, with the number above.
        // Leave that decision to fitLongWords while its original indent remains.
        if(indent>0&&wordColumns.get(el).some(word=>word.getBoundingClientRect().width>width+.5)&&
           $$('.wakachi',grid).every(word=>word.getBoundingClientRect().width<=width+indent+.5))compact.add(grid);
      }
      if(split&&measure(el)/el.children.length<3.5)compact.add(el);
      // Give a framed form the entire row if an identifier crosses its rule.
      else if(framed&&(measure(framed)<5||framed.scrollWidth>framed.clientWidth))tightColumns.add(grid);
      else if(measure(el)>=3.1||el.clientHeight<=3.5*parseFloat(s.lineHeight))continue;
      compact.add(grid);
      const row=grid.closest('.old-label-answer,.old-target-row');
      if(row)tightColumns.add(row);
    }
    for(const el of compact){el.classList.add('reflow-printed-row');fittedRows.add(el);}
  }
  function fitLongWords(){
    // Keep ordinary Japanese groups intact. Only measure individual words
    // when their column actually overflows, then apply all breaks together.
    const overflowing=[],breakBefore=[],splitRuby=[];
    // Reflow a printed row only when it overflows. Two timetable columns can
    // also overlap inside the row, even when their outer edges still fit.
    for(const row of $$('.section-heading,.notice-label-row,.old-target-row,.old-example-target,.old-note-definition,.document-metadata-row,.notice-time-grid',paper)){
      if(row.scrollWidth>row.clientWidth+1||(row.matches('.notice-time-grid')&&[...row.children].some(cell=>cell.scrollWidth>cell.clientWidth+1)))tightColumns.add(row);
    }
    for(const group of stemBlanks){
      const line=group.closest('.dialogue-utterance,.question-content');
      if(group.getBoundingClientRect().right>line.getBoundingClientRect().right+1)tightColumns.add(line.closest('.dialogue')||line);
    }
    for(const entry of wordColumns){
      const [column,words]=entry;
      if(column.scrollWidth<=column.clientWidth+1)continue;
      overflowing.push(entry);
      // A glyph or a whole ruby needs a wider line when it cannot break.
      const style=getComputedStyle(column);
      const line=column.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
      const box=column.getBoundingClientRect(),scale=box.width/(column.offsetWidth||1);
      const indented=parseFloat(style.textIndent)>0&&words[0].getBoundingClientRect().right>box.right+.5;
      if(indented&&column.matches('p,li'))tightColumns.add(column);
      const container=column.closest('.section-heading,.options-grid,.dialogue,.question-content,.reading-passage,.notice-frame');
      if(container&&(indented||line+.5<parseFloat(style.fontSize)||(preferences.rubi==='show'&&$$('ruby',column).some(ruby=>ruby.getBoundingClientRect().width>line*scale+.5)))){
        tightColumns.add(container);
      }
    }
    for(const column of tightColumns)column.classList.add('wide-word-column');
    if(preferences.rubi==='show'){
      for(const heading of tightColumns){
        if(!heading.matches('.section-heading')||heading.scrollWidth<=heading.clientWidth+1)continue;
        const line=heading.getBoundingClientRect();
        for(const ruby of $$('ruby',heading)){
          if(ruby.textContent==='文章全体ぶんしょうぜんたい'&&ruby.getBoundingClientRect().width>line.width+.5)splitRuby.push(ruby);
          const next=ruby.nextSibling;
          if(next?.nodeName!=='RUBY')continue;
          const end=next.getBoundingClientRect();
          if(end.right>line.right+.5&&ruby.getBoundingClientRect().width+end.width>line.width+.5)breakBefore.push(next);
        }
      }
    }
    // Changing a grid can also resize children that originally fit their tracks.
    for(const [column,words] of tightColumns.size?wordColumns:overflowing){
      const width=column.clientWidth;
      if(!width||column.scrollWidth<=width+1)continue;
      const box=column.getBoundingClientRect(),style=getComputedStyle(column);
      const scale=box.width/column.offsetWidth;
      const line=(width-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight))*scale;
      const right=box.right-(parseFloat(style.borderRightWidth)+parseFloat(style.paddingRight))*scale;
      for(const word of words){
        const rect=word.getBoundingClientRect();
        if(rect.right<=right+.5)continue;
        if(rect.width>line+.5)wrappedWords.push(word);
        else if(word.previousSibling?.matches?.('.wakachi'))breakBefore.push(word);
      }
    }
    for(const word of wrappedWords)word.classList.add('wakachi-wrap');
    for(const word of breakBefore){
      const br=document.createElement('wbr');word.before(br);wordBreaks.push(br);
    }
    // The workbooks supply the reading for each half of this compound.
    for(const ruby of splitRuby){
      const parts=document.createElement('span');
      parts.innerHTML='<ruby>文章<rt>ぶんしょう</rt></ruby><wbr><ruby>全体<rt>ぜんたい</rt></ruby>';
      originalHeadingRuby.set(parts,ruby);
      ruby.replaceWith(parts);
    }
  }
  const printParagraphs=paper?$$('[data-original-note-lines]',paper):[],originalChildren=new Map();
  function fitOriginalNoteLines(enabled){
    for(const p of printParagraphs){
      if(originalChildren.has(p)){
        p.replaceChildren(...originalChildren.get(p));originalChildren.delete(p);
      }
      if(!enabled)continue;
      // Offsets count visible body characters. Keep ruby readings with their
      // bases, and leave the original nodes untouched for a return to Auto.
      const ends=p.dataset.originalNoteLines.split(' ').map(Number);
      const w=document.createTreeWalker(p,NodeFilter.SHOW_TEXT),points=[];
      let n,index=0,remaining=ends[0];
      while(index<ends.length&&(n=w.nextNode())){
        if(n.parentElement.closest('rt,rp,.sr-only,.visual-only,[aria-hidden=true]'))continue;
        for(const m of n.data.matchAll(/\S/gu)){
          if(--remaining)continue;
          let end=n,offset=m.index+m[0].length;
          if(offset===n.length){
            while(end.parentNode!==p&&(!end.nextSibling||end.nextSibling.nodeName==='RT'))end=end.parentNode;
            points.push([end.parentNode,[...end.parentNode.childNodes].indexOf(end)+1]);
          }else points.push([n,offset]);
          remaining=ends[++index];if(index===ends.length)break;
        }
      }
      if(points.length!==ends.length)continue;
      const original=[...p.childNodes],fragment=document.createDocumentFragment(),r=document.createRange(),lines=[];
      r.setStart(p,0);
      for(const [node,offset] of points){
        r.setEnd(node,offset);const line=document.createElement('span');
        line.className='original-note-line';line.append(r.cloneContents());
        fragment.append(line);lines.push(line);r.collapse(false);
      }
      r.setEnd(p,p.childNodes.length);fragment.append(r.cloneContents());
      originalChildren.set(p,original);p.replaceChildren(fragment);
      const indent=parseFloat(getComputedStyle(p).textIndent)||0;
      for(const [i,line] of lines.entries()){
        const inset=i===0?indent:0,available=p.clientWidth-inset;
        line.style.marginLeft=inset+'px';
        const natural=line.getBoundingClientRect().width/paperZoom;
        // Align a full printed line to its measure, including its last note.
        if(natural>0&&available>0)line.style.transform='scaleX('+available/natural+')';
      }
    }
  }
  const fittedRows=new Set();
  function fitDefinitions(){
    const range=document.createRange();
    for(const colon of $$('.historical-definition-body [data-japanese-label-colon]',paper)){
      const term=colon.parentElement,box=colon.getBoundingClientRect();
      if(!box.width||box.left>term.getBoundingClientRect().left+box.width*.6)continue;
      // A colon at the start of its own line needs the label's space too.
      range.setStart(term,0);range.setEndBefore(colon);
      if(![...range.getClientRects()].some(b=>b.width>1&&b.height&&Math.abs(b.top-box.top)<box.height*.45))
        tightColumns.add(colon.closest('.old-note-definition'));
    }
  }
  function fitClozeBreaks(){
    // A nonbreaking word before a punctuated box can carry the box outside
    // the frame. Keep its punctuation and the word intact on separate lines.
    const pending=new Set($$('.source-block .cloze-slot',paper));
    while(pending.size){
      const changes=[];
      for(const slot of pending){
        const line=slot.closest('p,.cloze-frame,.source-block');
        const group=slot.closest('.cloze-punctuation')||slot;
        if(group.getBoundingClientRect().right>line.getBoundingClientRect().right+1){
          pending.delete(slot);changes.push(group);
        }
      }
      if(!changes.length)break;
      for(const group of changes){
        const br=document.createElement('wbr');group.before(br);wordBreaks.push(br);
      }
    }
  }
  // A printed indent or grid can leave the final column outside the paper.
  // Release only the row whose visible text crosses its edge. In particular,
  // a scrollable source table and an intentionally positioned SR label do not
  // indicate that its surrounding passage needs different line breaks.
  function fitPrintedRows(){
    const bounds=paper.getBoundingClientRect(),r=document.createRange();
    const skip='.sr-only,.visual-only,rp,rt,.slot-glyph,svg,[hidden],[aria-hidden=true]';
    const fitted=el=>{if(el){el.classList.add('reflow-printed-row');fittedRows.add(el);}};
    function escaped(el,box,visit){
      const w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let n;
      while(n=w.nextNode()){
        if(!n.data.trim()||n.parentElement.closest(skip))continue;
        r.selectNodeContents(n);
        const outside=[...r.getClientRects()].filter(b=>b.width&&b.height&&(b.right>box.right+1||b.left<box.left-1));
        if(!outside.length)continue;
        let visible=true;
        for(let e=n.parentElement;e&&e!==el.parentElement;e=e.parentElement){
          const s=getComputedStyle(e);
          if(s.visibility==='hidden'||s.opacity==='0'||(e.clientWidth&&e.scrollWidth>e.clientWidth+1&&['auto','scroll'].includes(s.overflowX))){visible=false;break;}
        }
        if(visible)visit(n.parentElement,outside);
      }
    }
    // All notices in one table use the same column arrangement.
    for(const grid of $$('.notice-panels',paper)){
      let narrow=false;
      for(const panel of $$('.notice-panel',grid))escaped(panel,panel.getBoundingClientRect(),()=>{narrow=true;});
      if(narrow)fitted(grid);
    }
    const blocks=$$('.source-block,.question',paper).filter(b=>b.scrollWidth>b.clientWidth+1||b.getBoundingClientRect().right>bounds.right+1);
    const structures=new Set(),selectors=[
      '.embedded-document','.label-value-list','.notice-art-row','.notice-contact','.old-picture-dialogue',
      '[data-image-panels]','[data-historical-text-role="embedded_query"]','p:has(>.indent-measure)',
      '.option-text:has(>span+span)', '.q-stem:has(>.question-no)'
    ];
    // A narrow amount column can split a number digit by digit inside the
    // frame, even when none of the digits escapes the paper.
    for(const number of $$('.embedded-memo-rows>:nth-child(3n) .tex-latin',paper)){
      r.selectNodeContents(number);
      const fragments=[...r.getClientRects()].filter(b=>b.width);
      if(fragments.some(b=>Math.abs(b.top-fragments[0].top)>1))structures.add(number.closest('.embedded-document'));
    }
    // The visible stroke of a blank has no text range. Include it when
    // checking a hanging question label or an indented dialogue prompt.
    for(const block of blocks)for(const blank of $$('.answer-slot',block)){
      if(blank.closest('.sr-only,.table-scroll,.vertical-scroll,[hidden]'))continue;
      const b=blank.getBoundingClientRect();
      if(!b.width||b.right<=bounds.right+1&&b.left>=bounds.left-1)continue;
      const row=blank.closest('[data-historical-text-role="embedded_query"],.q-stem:has(>.question-no)');
      if(row)structures.add(row);
    }
    for(const block of blocks)escaped(block,bounds,el=>{
      const frame=el.closest('.notice-frame');
      if(frame){
        const b=frame.getBoundingClientRect();
        if(b.left<bounds.left-1||b.right>bounds.right+1)structures.add(frame);
      }
      for(const sel of selectors){
        const row=el.closest(sel);if(!row)continue;
        if(row.matches('.option-text')&&getComputedStyle(row).display!=='grid')continue;
        if(row.matches('.q-stem')&&!row.firstElementChild.textContent.includes('【'))continue;
        structures.add(row);
      }
    });
    for(const row of structures){
      if(row.matches('[data-historical-text-role="embedded_query"]')){
        const stem=row.closest('.question-content');
        if(stem)row.style.setProperty('--query-outdent',getComputedStyle(stem).paddingLeft);
      }
      fitted(row);
    }
    // Gecko sometimes carries adjacent ruby and word spans past the edge.
    // Keep a group intact if it fits on a fresh line. A wbr overrides the
    // browser's Japanese punctuation rules, so inspect both sides first.
    const lines=new Set();
    const collect=el=>lines.add(el.closest('.option-text,.dialogue-utterance,.question-content>p,.question-content,p,li,td')||el);
    for(const block of blocks)escaped(block,bounds,collect);
    for(const panel of $$('.notice-panels.reflow-printed-row .notice-panel,.notice-frame:has([data-bounded-word])',paper))escaped(panel,panel.getBoundingClientRect(),collect);
    const group='.wakachi,[data-bounded-word]',protectedText=skip+',.passage-marker-start,.old-reference-start,.inline-literal-note';
    const open=/[\p{Ps}\p{Pi}‘“]$/u,close=/^[\p{Pe}\p{Pf}、。，．：；？！・ー々ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ]/u;
    for(const line of lines){
      fitted(line);
      const words=$$(group+',ruby',line).filter(el=>!el.closest(protectedText)&&!el.parentElement.closest(group+',ruby'));
      // Measure inside the word's own cell, including rows nested in a stem.
      const measures=new Map();
      for(const word of words){
        if(!word.matches(group))continue;
        let c=word.parentElement;
        while(c!==paper&&['inline','contents'].includes(getComputedStyle(c).display))c=c.parentElement;
        if(!measures.has(c)){
          const cs=getComputedStyle(c);
          measures.set(c,(c.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight))*paperZoom);
        }
        if(word.getBoundingClientRect().width>measures.get(c)+.5){
          word.classList.add('wakachi-wrap');wrappedWords.push(word);
          if(word.matches('[data-bounded-word]')&&/^[①-⑳]/u.test(word.textContent))word.classList.add('wrapped-list-entry');
        }
      }
      const walker=document.createTreeWalker(line,NodeFilter.SHOW_TEXT),nodes=[],indices=new Map();
      while(walker.nextNode()){
        const n=walker.currentNode;if(!n.data.trim()||n.parentElement.closest(skip))continue;
        indices.set(n,nodes.length);nodes.push(n);
      }
      const rubyBreaks=new Map();
      function addBreak(word,before){
        if((before?word.previousSibling:word.nextSibling)?.nodeName==='WBR')return;
        const br=document.createElement('wbr');if(before)word.before(br);else word.after(br);
        wordBreaks.push(br);
      }
      for(const word of words){
        const inner=document.createTreeWalker(word,NodeFilter.SHOW_TEXT);
        let first,last;while(inner.nextNode())if(indices.has(inner.currentNode)){first??=inner.currentNode;last=inner.currentNode;}
        if(!first)continue;
        for(const before of [true,false]){
          const sibling=before?word.previousSibling:word.nextSibling;
          if(!sibling||sibling.nodeName==='WBR')continue;
          const i=indices.get(before?first:last)+(before?0:1);
          if(!i||i===nodes.length||open.test(nodes[i-1].data.trimEnd())||close.test(nodes[i].data.trimStart()))continue;
          if(word.matches('ruby')){
            if(!rubyBreaks.has(word))rubyBreaks.set(word,[]);
            rubyBreaks.get(word).push(before);
          }else addBreak(word,before);
        }
      }
      // A break beside an otherwise fitting ruby can leave a lone kana on
      // another line. Add ruby breaks only on lines that still cross the
      // edge. Each pass consumes candidates, including after a rewrap.
      const limit=line.closest('.notice-panel,.notice-frame')?.getBoundingClientRect()||bounds;
      while(rubyBreaks.size){
        const outside=[],fix=[];
        escaped(line,limit,(_,rects)=>outside.push(...rects));
        if(!outside.length)break;
        for(const word of rubyBreaks.keys()){
          if([...word.getClientRects()].some(b=>outside.some(o=>Math.min(b.bottom,o.bottom)-Math.max(b.top,o.top)>.5*Math.min(b.height,o.height))))fix.push(word);
        }
        if(!fix.length)break;
        for(const word of fix){
          for(const before of rubyBreaks.get(word))addBreak(word,before);
          rubyBreaks.delete(word);
        }
      }
    }
  }
  function fitAnnotations(){
    const probes=[];
    for(const term of $$('.inline-note',paper)){
      term.classList.remove('annotation-breakable');
      const probe=$(':scope>.annotation-base',term).cloneNode(true);
      probe.style.cssText='position:absolute;visibility:hidden;display:block;white-space:nowrap;width:max-content;max-width:none';
      probe.setAttribute('aria-hidden','true');term.append(probe);
      probes.push({term,probe});
    }
    // A long term may wrap after its anchored first glyph. Measure all terms
    // before changing their layout, including when the rubi setting changes.
    for(const row of probes){
      const container=row.term.closest('p,td,.source-block');
      row.long=row.probe.getBoundingClientRect().width>(container?.getBoundingClientRect().width||paper.clientWidth)/4;
    }
    for(const {term,probe,long} of probes){
      probe.remove();
      if(long)term.classList.add('annotation-breakable');
    }
  }
  // Some engines add ruby ascent at the start of a new formatting context
  // even where the ordinary leading on the previous line already admits it.
  // Only join the printed, contiguous paragraph boundaries. An annotation
  // crossing one of them is measured afterwards, at its actual position.
  const joinedParagraphs=new Map();
  function fitPrintedParagraphs(){
    for(const [el,margin] of joinedParagraphs)el.style.marginTop=margin;
    joinedParagraphs.clear();
    if(preferences.spacing!=='original'||preferences.rubi!=='show'||Number(preferences.text)!==100||
       paper.dataset.layout!=='fixed')return;
    const range=document.createRange(),changes=[];
    for(const el of $$('[data-historical-bracket-label]+:is(p,[data-historical-bracket-label]),'+
      '[data-historical-margin-bracket]+[data-historical-margin-bracket],'+
      'p[data-historical-inline-body]+[data-historical-continuation-slot]:not([data-historical-slot-geometry])',paper)){
      const p=el.matches('p')?el:el.querySelector('p');
      if(!p?.querySelector('rt')||el.closest('.reading-notes'))continue;
      const walker=document.createTreeWalker(p,NodeFilter.SHOW_TEXT);
      let first;
      while(walker.nextNode()){
        const n=walker.currentNode;
        if(!n.data.trim()||n.parentElement.closest('.sr-only,.visual-only,rt,rp,[data-historical-margin-label=true],.tex-latin'))continue;
        range.selectNodeContents(n);first=range.getClientRects()[0];if(first)break;
      }
      if(!first)continue;
      const cs=getComputedStyle(p),pitch=parseFloat(cs.lineHeight);
      const start=p.getBoundingClientRect().top+(parseFloat(cs.paddingTop)+parseFloat(cs.borderTopWidth))*paperZoom;
      const excess=(first.top+first.height/2-start)/paperZoom-pitch/2;
      if(excess>.5&&excess<parseFloat(cs.fontSize)/2)changes.push([el,parseFloat(getComputedStyle(el).marginTop)-excess]);
    }
    for(const [el,margin] of changes){
      joinedParagraphs.set(el,el.style.marginTop);el.style.marginTop=margin+'px';
    }
  }
  function fitNoteEdges(labelsOverlap){
    const pageBox=paper.getBoundingClientRect();
    const rows=[];
    const labels=$$('.passage-marker>.passage-marker-text',paper);
    for(const label of labels){
      label.style.removeProperty('--note-shift');
      label.style.removeProperty('--reference-note-drop');
    }
    // Only the readable edge can move an independent label sideways.
    for(const label of labels){
      const container=label.closest('p,td,.source-block')||paper;
      const box=label.getBoundingClientRect();
      if(!box.width)continue;
      const bounds=container.getBoundingClientRect(),minLeft=Math.max(bounds.left,pageBox.left);
      let circles=[];
      if(label.classList.contains('shared-reference-note')){
        const range=document.createRange(),underline=label.closest('u');
        // Historical references have zero advance. Measure their printed glyphs.
        const referenceBox=mark=>{range.selectNodeContents(mark);return range.getBoundingClientRect();};
        const shared=underline.querySelector('.old-reference-label');
        const own=referenceBox(shared);
        circles=[own,...$$('.old-reference-label',container).filter(mark=>mark!==shared).map(referenceBox)
          .filter(r=>r.width&&r.top<own.bottom&&r.bottom>own.top)];
      }
      rows.push({label,container,box,minLeft,maxRight:Math.min(bounds.right,pageBox.right),circles});
    }
    const placed=new Map();
    for(const {label,container,box,minLeft,maxRight,circles} of rows.reverse()){
      if(!placed.has(container))placed.set(container,[]);
      const neighbors=placed.get(container);
      let left=Math.max(minLeft,Math.min(box.right,maxRight)-box.width),top=box.top;
      const overlaps=(r,x,y)=>r.left<x+box.width&&r.right>x&&r.top<y+box.height&&r.bottom>y&&
        (!r.label||labelsOverlap(label,box.width,x,r));
      if(circles.length){
        const [own,...others]=circles,beside=Math.max(left,own.right);
        top=own.top+(own.height-box.height)/2;
        if(beside+box.width<=maxRight+.01&&![...others,...neighbors].some(r=>overlaps(r,beside,top))){
          left=beside;
        }else{
          // Keep the note on its word when another reference or the line edge
          // occupies the adjacent space. The per-line clearance pass runs next.
          top=Math.max(...circles.filter(r=>r.left<left+box.width&&r.right>left).map(r=>r.bottom),own.bottom)+paperZoom;
        }
      }
      for(const r of neighbors)if(overlaps(r,left,top))top=r.bottom+paperZoom;
      if(Math.abs(top-box.top)>.01)label.style.setProperty('--reference-note-drop',(top-box.top)/paperZoom+'px');
      if(Math.abs(left-box.left)>.01)label.style.setProperty('--note-shift',(left-box.left)/paperZoom+'px');
      neighbors.push({label,top,bottom:top+box.height,left,right:left+box.width});
    }
  }
  // Resolve the two facing outlines in device pixels. CSS lengths and DOM
  // rectangles are converted once, on opposite sides of the paper transform.
  const spacedChoices=new Set();
  // Release the previous measurements before any inline text is fitted.
  // Otherwise a line formed with fallback fonts can retain their descent
  // when a long annotated term changes from unbroken to breakable.
  function resetAnnotationClearance(){
    for(const cell of spacedChoices)cell.style.removeProperty('padding-block-start');
    spacedChoices.clear();
    const marks=$$('.passage-marker-text,u[data-reference-label] .old-reference-label',paper)
      .filter(m=>!m.closest('.vertical-frame')&&(m.dataset.label||/^[①-⑳]$/u.test(m.textContent)));
    for(const mark of marks){
      const slot=mark.parentElement,rule=mark.closest('.fitted-circle-rule');
      if(rule){
        rule.classList.remove('fitted-circle-rule');
        mark.querySelector(':scope>.circle-art')?.replaceChildren();
      }
      mark.style.removeProperty('--circle-lift');mark.style.removeProperty('--note-drop');
      mark.style.removeProperty('--reference-note-drop');
      slot.style.removeProperty('--marker-depth');slot.style.removeProperty('--circle-depth');
      slot.style.removeProperty('--circle-extra');slot.classList.remove('circle-clearance');
    }
    return marks;
  }
  function fitAnnotationClearance(marks){
    const grids=preferences.rubi==='show'?$$('.options-grid:has(.option-text rt)',paper):[];
    if(!marks.length&&!grids.length)return;
    const range=document.createRange(),canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d',{willReadFrequently:true}),faces=new Map(),styles=new WeakMap(),regions=new Map();
    const dpr=window.devicePixelRatio||1,scale=dpr*paperZoom;
    const ruler=document.createElement('span');
    ruler.style.cssText='position:absolute;visibility:hidden;width:var(--point);height:0';
    paper.append(ruler);
    const minimum=parseFloat(getComputedStyle(ruler).width)*scale/2;
    ruler.remove();
    for(const mark of marks){
      const block=mark.closest('.source-block,.question');
      if(!block)continue;
      if(!regions.has(block))regions.set(block,[]);
      regions.get(block).push(mark);
    }
    function face(el){
      if(styles.has(el))return styles.get(el);
      const cs=getComputedStyle(el),size=parseFloat(cs.fontSize),key=cs.fontWeight+' '+size+'px '+cs.fontFamily;
      if(!faces.has(key)){
        ctx.font=key;const m=ctx.measureText('国');
        faces.set(key,{layoutFont:key,font:cs.fontWeight+' '+size*scale+'px '+cs.fontFamily,
          ascent:m.fontBoundingBoxAscent,descent:m.fontBoundingBoxDescent,size,glyphs:new Map()});
      }
      const f=faces.get(key);styles.set(el,f);return f;
    }
    function outline(f,ch){
      if(f.glyphs.has(ch))return f.glyphs.get(ch);
      ctx.font=f.font;const m=ctx.measureText(ch);
      const x=-Math.ceil(m.actualBoundingBoxLeft)-2,y=-Math.ceil(m.actualBoundingBoxAscent)-2;
      const w=Math.max(1,Math.ceil(m.actualBoundingBoxRight)-x+3),h=Math.max(1,Math.ceil(m.actualBoundingBoxDescent)-y+3);
      if(canvas.width<w)canvas.width=w;if(canvas.height<h)canvas.height=h;
      ctx.clearRect(0,0,w,h);ctx.font=f.font;ctx.fillText(ch,-x,-y);
      const data=ctx.getImageData(0,0,w,h).data,top=new Float32Array(w).fill(Infinity),bottom=new Float32Array(w).fill(-Infinity);
      let highest=Infinity,lowest=-Infinity,first=w,last=-1;
      for(let j=0;j<h;j++)for(let i=0;i<w;i++)if(data[4*(j*w+i)+3]>24){
        top[i]=Math.min(top[i],y+j);bottom[i]=y+j+1;
        highest=Math.min(highest,y+j);lowest=Math.max(lowest,y+j+1);
        first=Math.min(first,i);last=Math.max(last,i);
      }
      const topEdge=new Float32Array(w),bottomEdge=new Float32Array(w);
      for(let i=0;i<w;i++)if(Number.isFinite(top[i])){
        topEdge[i]=1-data[4*((top[i]-y)*w+i)+3]/255;
        bottomEdge[i]=1-data[4*((bottom[i]-1-y)*w+i)+3]/255;
      }
      const g={x,top,bottom,topEdge,bottomEdge,highest,lowest,first,last,width:m.width};
      f.glyphs.set(ch,g);return g;
    }
    // The historical font has a zero-advance label. At fractional zoom its
    // transformed text and the browser's underline can snap independently.
    // For a plain circled reference, paint the same loaded glyph at the
    // actual output scale and keep the rule and its ink on a common grid.
    const circles=new Map();
    function rangeAscent(f){
      if(f.rangeAscent!==undefined)return f.rangeAscent;
      const probe=document.createElement('span'),base=document.createElement('span');
      probe.style.cssText='position:absolute;visibility:hidden;white-space:pre;text-indent:0;font:'+f.layoutFont;
      base.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';
      probe.append('国',base);paper.append(probe);range.selectNodeContents(probe.firstChild);
      f.rangeAscent=(base.getBoundingClientRect().bottom-range.getBoundingClientRect().top)*dpr;
      probe.remove();return f.rangeAscent;
    }
    function placeCircle(c,lift){
      const box=c.mark.getBoundingClientRect(),rects=c.rule.getClientRects(),pen=c.svg.getBoundingClientRect();
      const origin=(box.top+scrollY)*dpr,baseline=origin+c.base;
      const top=baseline+c.offset-lift,height=Math.max(1,Math.round(c.thickness));
      const first=top-(rects[0].top+scrollY)*dpr;
      const strokes=[];
      for(const r of rects)if(r.width){
        const x=(r.left-pen.left)/paperZoom,y=((r.top-pen.top)*dpr+first)/scale;
        strokes.push('M'+x+' '+y+'h'+r.width/paperZoom+'v'+height/scale+'H'+x+'z');
      }
      c.stroke.setAttribute('d',strokes.join(' '));
      c.dy=top+height+Math.ceil(minimum)-origin;
      c.glyph.setAttribute('y',c.dy/scale);
    }
    for(const mark of marks){
      const svg=mark.querySelector(':scope>.circle-art');
      if(!svg||matchMedia('print, (forced-colors: active)').matches)continue;
      const rule=mark.closest('u[data-reference-label]');
      const f=face(mark),g=outline(f,mark.textContent),css=getComputedStyle(rule);
      const offset=parseFloat(css.textUnderlineOffset)*scale,thickness=parseFloat(css.textDecorationThickness)*scale;
      if(!Number.isFinite(offset)||!Number.isFinite(thickness)||!Number.isFinite(g.highest)||!rule.getClientRects().length)continue;
      const walker=document.createTreeWalker(rule,NodeFilter.SHOW_TEXT);let base,descent=-Infinity;
      while(walker.nextNode()){
        const n=walker.currentNode;
        if(!n.data.trim()||n.parentElement.closest('.visual-only,.sr-only,rt,rp'))continue;
        const body=face(n.parentElement);
        if(base===undefined&&mark.parentElement.contains(n)){
          // Use the anchored text's baseline without adding a strut to its line.
          range.selectNodeContents(n);
          const first=Array.from(range.getClientRects()).find(r=>r.width);
          if(first)base=(first.top-mark.getBoundingClientRect().top)*dpr+rangeAscent(body);
        }
        ctx.font=body.font;descent=Math.max(descent,ctx.measureText(n.data).actualBoundingBoxDescent);
      }
      if(base===undefined||!Number.isFinite(descent))continue;
      if(!g.mask){
        const bitmap=document.createElement('canvas');bitmap.width=g.top.length;bitmap.height=g.lowest-g.highest;
        const paint=bitmap.getContext('2d');paint.font=f.font;paint.fillStyle='white';paint.fillText(mark.textContent,-g.x,-g.highest);
        g.mask=bitmap.toDataURL();
      }
      const slack=Math.max(0,offset-descent-minimum);
      const node=(name,attrs={})=>{
        const el=document.createElementNS('http://www.w3.org/2000/svg',name);
        for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
        return el;
      };
      const id='astra-circle-mask-'+circles.size;
      const mask=node('mask',{id,maskContentUnits:'objectBoundingBox',x:0,y:0,width:1,height:1});
      mask.append(node('image',{href:g.mask,width:1,height:1,preserveAspectRatio:'none'}));
      const stroke=node('path');
      const glyph=node('rect',{class:'circle-glyph',x:g.x/scale,width:g.top.length/scale,
        height:(g.lowest-g.highest)/scale,mask:'url(#'+id+')'});
      svg.replaceChildren(mask,stroke,glyph);
      const circle={mark,rule,svg,stroke,glyph,base,offset,thickness,slack,lift:0,
        rubyStart:!!mark.parentElement.querySelector(':scope>ruby')};
      circles.set(mark,circle);rule.classList.add('fitted-circle-rule');
      placeCircle(circle,0);
    }
    function annotation(mark){
      const slot=mark.parentElement,historical=mark.classList.contains('old-reference-label');
      const cs=getComputedStyle(mark),f=face(mark),ink=outline(f,mark.dataset.label||mark.textContent);
      let b,baseline,origin;
      const c=circles.get(mark);
      if(c){
        const box=mark.getBoundingClientRect(),paint=c.glyph.getBoundingClientRect();
        origin=paint.top*dpr-ink.highest;baseline=box.top*dpr+c.base;
        return {mark,slot,historical,b:{top:(origin+ink.highest)/dpr,bottom:(origin+ink.lowest)/dpr,
          left:box.left,right:box.left+ink.width/dpr,width:ink.width/dpr},baseline,origin,ink,stretch:1,
          left:paint.left*dpr,bottom:origin+ink.lowest,circle:true,paint:c};
      }
      if(historical){
        range.selectNodeContents(mark);b=range.getBoundingClientRect();
        origin=b.top*dpr+f.ascent*scale;
        const lift=parseFloat(mark.style.getPropertyValue('--circle-lift'))||0;
        baseline=origin-(new DOMMatrixReadOnly(cs.transform).m42-lift)*scale;
      }else{
        b=mark.getBoundingClientRect();baseline=slot.getBoundingClientRect().top*dpr;
        origin=b.top*dpr+(f.ascent+(parseFloat(cs.lineHeight)-f.ascent-f.descent)/2)*scale;
      }
      const stretch=b.width*dpr/ink.width;
      return {mark,slot,historical,b,baseline,origin,ink,stretch,
        left:b.left*dpr+ink.x*stretch,bottom:origin+ink.lowest,
        circle:historical||mark.classList.contains('reference-label')};
    }
    // Correct the ink's distance from its own stroke first. A modern label
    // is generated by ::before, whereas a historical label has zero advance.
    const drops=[];
    for(const mark of marks){
      const u=mark.closest('u');
      if(!u||circles.has(mark)||mark.matches('.shared-reference-note'))continue;
      const a=annotation(mark),cs=getComputedStyle(u);
      const stroke=(parseFloat(cs.textUnderlineOffset)||0)+(parseFloat(cs.textDecorationThickness)||1);
      // A transformed zero-width circle and the underline are rasterized
      // separately. Their hinted edges can each round inward by half a pixel.
      const printed=a.historical||!a.circle||u.previousElementSibling?.matches('.source-literal');
      const room=a.origin+a.ink.highest-a.baseline-stroke*scale-(printed?1:0);
      if(room<minimum&&(printed||Math.round(room)<minimum))
        drops.push([mark,a.historical?'--circle-lift':'--note-drop',(a.historical?-1:1)*(minimum-room)/scale]);
    }
    for(const [el,prop,value] of drops)el.style.setProperty(prop,value+'px');
    // A full-width parenthesis can have a large blank side bearing. Only
    // stack neighboring labels if the facing columns of ink need clearance.
    function span(mark,width,x){
      const ink=outline(face(mark),mark.dataset.label||mark.textContent);
      const {first,last}=ink;
      if(first>last||!ink.width)return [x,x+width];
      return [x+(ink.x+first)*width/ink.width,x+(ink.x+last+1)*width/ink.width];
    }
    fitNoteEdges((mark,width,x,other)=>{
      const [l,r]=span(mark,width,x),[left,right]=span(other.label,other.right-other.left,other.left);
      return Math.min(r,right)-Math.max(l,left)>-minimum/dpr;
    });

    function opposing(a,n,line,gap,above=false){
      const f=face(n.parentElement),by=line.top*dpr+(a.paint||(above&&circles.size)?rangeAscent(f):f.ascent*scale);
      if(above?Math.abs(by-a.baseline)>f.size*scale*.3:
         by<=a.baseline+minimum||by-f.size*scale*1.3>a.bottom+gap)return 0;
      let need=0;
      for(const ch of n.data.matchAll(/\S/gu)){
        range.setStart(n,ch.index);range.setEnd(n,ch.index+ch[0].length);
        for(const rect of range.getClientRects()){
          if(!rect.width||Math.abs(rect.top-line.top)>.5||rect.left>a.b.right+1||rect.right<a.b.left-1)continue;
          const glyph=outline(f,ch[0]);
          if(!above&&by+glyph.highest>=a.bottom+gap)continue;
          const advance=rect.width*dpr-glyph.width;
          // Ruby distributes kana across the base. Engines may include
          // both side bearings of each distributed kana in its Range.
          const reading=n.parentElement.closest('rt');
          if(reading&&a.paint){
            // Distributed kana occupy their own run. Column rounding may
            // include an adjacent pixel, but cannot extend the run across
            // the empty side bearing of a circle beside it.
            const left=line.left*dpr+Math.min(0,glyph.x+glyph.first);
            const right=line.right*dpr+Math.max(0,glyph.x+glyph.last+1-glyph.width);
            if(right<=a.left+a.ink.first*a.stretch||left>=a.left+(a.ink.last+1)*a.stretch)continue;
          }
          const extra=Math.max(0,reading?advance:Math.min(f.size*scale/2,advance))/2;
          const trimmed=/^[\p{Ps}\p{Pi}]$/u.test(ch[0])?Math.max(0,-advance):0;
          for(let i=0;i<a.ink.bottom.length;i++){
            if(!Number.isFinite(a.ink.bottom[i]))continue;
            // Justification contributes half of an inter-glyph space. Include
            // both possible pixel columns when either origin is fractional.
            const j=a.left+i*a.stretch-rect.left*dpr-glyph.x;
            // A multi-kana run can apportion the excess between characters
            // rather than around them. Include the edge of the first kana.
            const centered=reading&&ch[0]===n.data;
            const plain=a.paint&&!reading&&!a.paint.rubyStart;
            const lo=Math.max(0,plain?Math.floor(j-extra):Math.floor(j-extra-.5));
            const hi=Math.min(glyph.top.length-1,plain?Math.ceil(j+trimmed):Math.ceil(j+trimmed-(centered?extra:0)+.5));
            for(let k=lo;k<=hi;k++){
              const space=above&&a.facingReading?Math.floor(a.origin+a.ink.top[i])-Math.ceil(by+glyph.bottom[k]):
                above?a.origin+a.ink.top[i]-by-glyph.bottom[k]:
                by+glyph.top[k]-a.origin-a.ink.bottom[i];
              // A fractional sliver between independently hinted faces need
              // not contain a single clear device pixel. Count complete rows.
              // A ruby-start cluster is an independent inline block. Its
              // baseline and the following text can snap to different rows.
              const deficit=a.paint?.rubyStart&&!reading?Math.ceil(gap)-Math.floor(space):
                a.paint&&!reading?gap-space-a.ink.bottomEdge[i]-glyph.topEdge[k]:
                above?Math.ceil(gap)-Math.floor(space):gap-space;
              need=Math.max(need,deficit);
              // Once the ink edges prove a shortfall at ordinary pitch,
              // cover both independently hinted boundary pixels in the fit.
              if(plain&&minimum-space-a.ink.bottomEdge[i]-glyph.topEdge[k]>.03)
                a.bodyReserve=Math.max(a.bodyReserve||0,Math.ceil(minimum)-Math.floor(space));
            }
          }
        }
      }
      return need;
    }
    // Native ruby can rise above the answer track, particularly after a
    // wrapped choice. Compare its ink with the preceding row at that x only.
    // All choices sharing a row get the same single adjustment.
    const choiceWrites=[];
    for(const grid of grids){
      const items=$$('.option-item',grid).map(cell=>({cell,box:cell.getBoundingClientRect()}));
      const needs=new Map();
      for(const {cell,box} of items){
        const text=$('.option-text',cell);
        if(!text||text.getBoundingClientRect().top>=box.top)continue;
        const previous=items.filter(c=>c.box.bottom<=box.top+.5&&c.box.right>box.left&&c.box.left<box.right);
        if(!previous.length)continue;
        for(const rt of $$('rt',text)){
          const reading=rt.firstChild;
          if(reading?.nodeType!==Node.TEXT_NODE)continue;
          range.selectNodeContents(reading);
          const line=range.getBoundingClientRect();
          if(!line.width||line.top>=box.top)continue;
          for(const prev of previous){
            if(line.top>prev.box.bottom+minimum/dpr)continue;
            const w=document.createTreeWalker($('.option',prev.cell),NodeFilter.SHOW_TEXT);
            while(w.nextNode()){
              const n=w.currentNode;
              if(!n.data.trim()||n.parentElement.closest('rt,rp,.sr-only,.option-feedback'))continue;
              range.selectNodeContents(n);
              const run=range.getBoundingClientRect();
              if(run.bottom+minimum/dpr<line.top||run.right<line.left||run.left>line.right)continue;
              const f=face(n.parentElement);
              for(const ch of n.data.matchAll(/\S/gu)){
                range.setStart(n,ch.index);range.setEnd(n,ch.index+ch[0].length);
                const b=range.getBoundingClientRect();
                if(!b.width||b.bottom+minimum/dpr<line.top||b.right<line.left||b.left>line.right)continue;
                const ink=outline(f,ch[0]),origin=b.top*dpr+f.ascent*scale;
                const a={b,origin,ink,stretch:1,left:b.left*dpr+ink.x,bottom:origin+ink.lowest,baseline:origin};
                const need=opposing(a,reading,line,minimum);
                if(need>.03)needs.set(box.top,Math.max(needs.get(box.top)||0,need));
              }
            }
          }
        }
      }
      // Two independently hinted rows can lose a fraction of a pixel.
      // Count the complete rows already clear before rounding the target.
      for(const {cell,box} of items)if(needs.has(box.top)){
        const clear=minimum-needs.get(box.top);
        choiceWrites.push([cell,(Math.ceil(minimum)-Math.floor(clear))/scale]);
      }
    }
    for(const [cell,px] of choiceWrites){
      cell.style.paddingBlockStart=px+'px';spacedChoices.add(cell);
    }
    function reserve(a,extra,following){
      const {historical,slot}=a,ruby=historical&&slot.querySelector(':scope>ruby');
      const prop=ruby?'--circle-extra':historical?'--circle-depth':'--marker-depth';
      const used=parseFloat(slot.style.getPropertyValue(prop))||0;
      const body=face(slot.parentElement),pitch=parseFloat(getComputedStyle(slot.parentElement).lineHeight);
      let descent=ruby?0:body.descent+(pitch-body.ascent-body.descent)/2;
      if(a.paint&&extra>0&&following){
        // Measure the descent the real line already uses. A zero-width
        // strut only moves the following baseline once it exceeds that
        // descent, which may include other inline boxes or a nearby label.
        const [node,index]=following;
        range.selectNodeContents(node);
        const at=()=>range.getClientRects()[index].top-a.mark.getBoundingClientRect().top;
        const before=at(),probe=Math.max(used,pitch*2)+extra/scale;
        const previous=slot.style.getPropertyValue(prop),classed=slot.classList.contains('circle-clearance');
        slot.classList.add('circle-clearance');slot.style.setProperty(prop,probe+'px');
        descent=probe-(at()-before)/paperZoom;
        slot.classList.toggle('circle-clearance',classed);
        if(previous)slot.style.setProperty(prop,previous);else slot.style.removeProperty(prop);
      }
      const explicit=!historical&&parseFloat(getComputedStyle(a.mark).paddingBottom)>0?
        (a.b.bottom*dpr-a.baseline)/scale:0;
      const value=Math.max(explicit,extra>0?Math.max(used,descent)+extra/scale:0);
      return value>used+.03?{slot,prop,value}:null;
    }
    for(const [block,labels] of regions){
      const runs=[],walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);
      const brackets=$$('[data-historical-bracket-label],.old-paragraph-bracket',block);
      while(walker.nextNode()){
        const n=walker.currentNode;
        if(n.data.trim()&&!n.parentElement.closest('.sr-only,.visual-only,.annotation-label,rp,[aria-hidden=true]'))runs.push(n);
      }
      // Ordinary notes can be below a glyph with a deep descender, with no
      // underline at all. Check the facing ink of that same line first.
      function fragments(){
        const lines=[];
        for(const n of runs){
          range.selectNodeContents(n);
          const rects=range.getClientRects();
          for(let i=0;i<rects.length;i++)if(rects[i].width&&rects[i].height)lines.push([n,rects[i],i]);
        }
        return lines;
      }
      const below=[],initial=fragments();
      for(const mark of labels){
        if(!mark.matches('.annotation-label:not(.shared-reference-note)'))continue;
        const a=annotation(mark);
        // A fitted historical circle can shift the rows of a later note by
        // a fractional pixel. Measure its own inline baseline for that case.
        const f=face(mark);
        if(circles.size&&f.labelAscent===undefined){
          const probe=document.createElement('span');
          probe.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';
          mark.append(probe);f.labelAscent=(probe.getBoundingClientRect().bottom-a.b.top)*dpr;probe.remove();
        }
        // Between a base and a facing reading the two lines can snap to
        // different pixel rows as the ruby clears. Only count whole pixels
        // of the generated label's leading in this tight fit.
        const facing=initial.some(([n,line])=>line.top*dpr>a.baseline&&line.top*dpr<a.bottom+minimum+1&&
          line.left<a.b.right&&line.right>a.b.left&&n.parentElement.closest('rt')&&opposing(a,n,line,minimum+1)>.03);
        if(facing){
          a.facingReading=circles.size>0;
          a.origin=a.b.top*dpr+Math.floor(a.origin-a.b.top*dpr+.0001);
        }else if(circles.size)a.origin=a.b.top*dpr+f.labelAscent;
        let need=0;
        for(const [n,line] of initial){
          if(line.bottom*dpr<a.origin+a.ink.highest-minimum||line.top*dpr>a.baseline||
             line.left>a.b.right+1||line.right<a.b.left-1||n.parentElement.closest('rt'))continue;
          need=Math.max(need,opposing(a,n,line,minimum,true));
        }
        if(need>.03)below.push([mark,need/scale+(parseFloat(mark.style.getPropertyValue('--note-drop'))||0)]);
      }
      for(const [mark,drop] of below)mark.style.setProperty('--note-drop',drop+'px');
      // Explicit depth is a minimum. First let it participate in real layout.
      const authored=labels.map(mark=>reserve(annotation(mark),0)).filter(Boolean);
      for(const {slot,prop,value} of authored)slot.style.setProperty(prop,value+'px');
      for(let pass=0;pass<5;pass++){
        const lines=circles.size||pass||authored.length?fragments():initial;
        const pairs=[];let adjustedRule=false;
        for(const mark of labels){
          const a=annotation(mark);if(!a.b.width)continue;
          const gap=minimum;
          const pitch=parseFloat(getComputedStyle(a.slot.parentElement).lineHeight)*scale;
          let need=0,next=Infinity,readingConflict=false,near=0,following;
          const margin=a.paint?Math.ceil(scale):0;
          for(const bracket of brackets){
            if(bracket.contains(mark)||!(mark.compareDocumentPosition(bracket)&Node.DOCUMENT_POSITION_FOLLOWING))continue;
            const b=bracket.getBoundingClientRect(),y=b.top*dpr;
            if(y<a.baseline||y>=a.bottom+gap||b.left>a.b.right)continue;
            const left=b.left*dpr,right=left+parseFloat(getComputedStyle(bracket).borderLeftWidth)*scale;
            for(let i=0;i<a.ink.bottom.length;i++){
              const x=a.left+i*a.stretch;
              if(x>=left-1&&x<=right)need=Math.max(need,a.origin+a.ink.bottom[i]+gap-y);
            }
          }
          for(const [n,line,index] of lines){
            if(a.slot.contains(n)||line.bottom*dpr<a.baseline)continue;
            // The actual following baseline already includes ruby ascent,
            // paragraph boundaries, and any reserve by this or another mark.
            if(line.top*dpr<a.baseline+pitch*1.5&&!n.parentElement.closest('rt')){
              const body=face(n.parentElement),dy=line.top*dpr+body.ascent*scale-a.baseline;
              if(dy>pitch*.55&&dy<next&&body.size>=face(a.slot.parentElement).size*.85){
                next=dy;following=[n,index];
              }
            }
            if(line.left>a.b.right+1||line.right<a.b.left-1||line.top*dpr>=a.bottom+gap+margin)continue;
            // The ruby run is a separate hinted line. Ordinary body text
            // already shares the measured baseline of this line box.
            const reading=n.parentElement.closest('rt');
            const measure=opposing(a,n,line,gap+(reading&&!a.historical?1:reading?0:margin));
            if(!reading&&a.paint)near=Math.max(near,measure);
            const deficit=measure-(!reading?margin:0);
            if(reading&&a.circle&&deficit>.03)readingConflict=true;
            need=Math.max(need,deficit);
          }
          if(a.paint&&!readingConflict&&near>.03){
            const c=a.paint,lift=Math.min(Math.max(0,c.slack-c.lift),Math.ceil(near));
            if(lift>.03){
              c.lift+=lift;placeCircle(c,c.lift);adjustedRule=true;
              continue;
            }
          }
          if(need<=.03)continue;
          if(readingConflict)need=Math.max(need,pitch*27/23.11-next);
          else if(a.paint)need=Math.max(Math.ceil(need),a.bodyReserve||0);
          // One descent per visual line. Inline boxes on the same baseline
          // share that descent, even if their anchors are in different words.
          const pair=pairs.find(v=>Math.abs(v.baseline-a.baseline)<scale*1.5);
          if(!pair)pairs.push({a,baseline:a.baseline,need,following});
          else if(need>pair.need){pair.a=a;pair.need=need;pair.following=following;}
        }
        const writes=pairs.map(({a,need,following})=>reserve(a,need,following)).filter(Boolean);
        if(!writes.length&&!adjustedRule)break;
        for(const {slot,prop,value} of writes){
          if(prop==='--circle-depth')slot.classList.add('circle-clearance');
          slot.style.setProperty(prop,value+'px');
        }
      }
    }
    // A reserve can move the second fragment of a wrapped underline.
    for(const c of circles.values())placeCircle(c,c.lift);
    // A blank can project into the empty side bearing of a parenthesis.
    // Compare only the ink columns facing its independently snapped top rule.
    return (mark,frame)=>{
      const a=annotation(mark);
      let bottom=-Infinity;
      for(let i=0;i<a.ink.bottom.length;i++){
        const x=a.left+i*a.stretch;
        if(x+a.stretch<=frame.left*dpr||x>=frame.right*dpr)continue;
        bottom=Math.max(bottom,a.origin+a.ink.bottom[i]);
      }
      return (Math.ceil(minimum)-Math.floor(frame.top*dpr-bottom))/scale;
    };
  }
  function fitClozeClearance(reflow,frameClearance){
    for(const slot of spacedClozes){
      slot.style.removeProperty('--cloze-above');slot.style.removeProperty('--cloze-below');
    }
    spacedClozes.clear();
    if(!reflow)return;
    const groups=new Map();
    for(const slot of $$('.cloze-slot[data-cloze-label]',paper)){
      const block=slot.closest('.source-block,.section-heading,.question');
      if(!block||slot.closest('.sr-only,.vertical-frame'))continue;
      if(!groups.has(block))groups.set(block,{slots:[],labels:$$('rt,.annotation-label,.passage-marker>.reference-label',block).filter(n=>!n.closest('.sr-only'))});
      groups.get(block).slots.push(slot);
    }
    if(!groups.size)return;
    const range=document.createRange(),canvas=document.createElement('canvas').getContext('2d');
    // Font rectangles include unused ascent and descent. Only the visible
    // ink of a reading below, or a note above, can touch the printed edge.
    function ink(node){
      if(node.classList.contains('passage-marker-text'))return node.getBoundingClientRect();
      range.selectNodeContents(node);
      const r=range.getBoundingClientRect(),style=getComputedStyle(node);
      canvas.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
      const m=canvas.measureText(node.textContent);
      return {top:r.top+((m.fontBoundingBoxAscent-m.actualBoundingBoxAscent)||0)*paperZoom,
        bottom:r.bottom+((m.actualBoundingBoxDescent-m.fontBoundingBoxDescent)||0)*paperZoom};
    }
    // A different inline element can already own part of a line's ascent or
    // descent. Remeasure after each batched write so that space is paid once.
    for(let pass=0;pass<5;pass++){
      const changes=[];
      for(const {slots,labels} of groups.values()){
        const visible=labels.map(node=>({node,rect:node.getBoundingClientRect()})).filter(v=>v.rect.width>0);
        for(const slot of slots){
          const frame=$(':scope>.visual-only',slot).getBoundingClientRect(),need={above:0,below:0};
          const above=parseFloat(slot.style.getPropertyValue('--cloze-above'))||0;
          let upper=-Infinity;
          for(const v of visible){
            const {rect,node}=v;
            if(rect.right<=frame.left||rect.left>=frame.right||
               rect.bottom<frame.top-(above+3)*paperZoom||rect.top>frame.bottom+paperZoom)continue;
            const below=node.tagName==='RT';
            const follows=Boolean(slot.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING);
            if(below!==follows||(rect.top+rect.bottom>frame.top+frame.bottom)!==below)continue;
            if(!below&&frameClearance&&node.classList.contains('passage-marker-text')){
              upper=Math.max(upper,frameClearance(node,frame));continue;
            }
            const bounds=v.ink||(v.ink=ink(node)),side=below?'below':'above';
            const overlap=below?frame.bottom-bounds.top:bounds.bottom-frame.top;
            const reserved=slot.style.getPropertyValue('--cloze-'+side);
            // Account for pixel snapping at contact. Once a row needs space,
            // finish clearing it even when its existing leading absorbs some.
            const threshold=reserved ? .95*paperZoom : .5/window.devicePixelRatio;
            if(overlap>=-threshold)need[side]=Math.max(need[side],1+overlap/paperZoom);
          }
          // A taller strut first consumes any unused ascent. After the
          // frame actually moves, return every surplus whole pixel.
          if(upper>0)need.above=Math.max(need.above,upper);
          else if(above&&!need.above&&Number.isFinite(upper)&&upper<0)
            changes.push([slot,'--cloze-above',Math.max(0,above+upper)]);
          for(const side of ['above','below'])if(need[side]){
            const name='--cloze-'+side,used=parseFloat(slot.style.getPropertyValue(name))||0;
            changes.push([slot,name,used+Math.max(need[side],used)]);
          }
        }
      }
      if(!changes.length)break;
      for(const [slot,name,value] of changes){slot.style.setProperty(name,value+'px');spacedClozes.add(slot);}
    }
  }
  // Auto and fit resolve against an actual paper. Outside the reader leave
  // their percentage blank, while keeping manual inputs and presets live.
  function reflectSizing(available=sizingPolicy.A4,scale,metrics){
    const zoomControl=$('#paper-zoom');
    if(!zoomControl)return; // Older cached catalogs have no paper controls.
    const {width:layout,zoom,responsive}=metrics||{};
    const width=sizingPolicy.A4,auto=preferences.text==='auto';
    const text=auto?(metrics?Math.round(scale*100):''):preferences.text;
    percentage('text',text,auto?'auto · ':'');
    $('#text-size').value=text||100;
    const percent=metrics?Math.round(zoom*100):preferences.zoom==='reference'?100:Number(preferences.zoom)||'';
    // Fit width is a shortcut, not a lower bound on manual magnification.
    zoomControl.min=Math.max(1,Math.min(25,Math.floor(available/width*100),percent||100));
    zoomControl.max=Math.max(500,Math.ceil(available/width*100),percent);
    zoomControl.value=percent||100;
    const mode=metrics?(responsive?'screen · ':'A4 · '):'';
    percentage('zoom',percent,(preferences.zoom==='auto'?'auto · ':preferences.zoom==='fit'?'fit · ':'')+mode);
    if(!metrics){
      $('#text-size').setAttribute('aria-valuetext',auto?'Auto':text+'%');
      zoomControl.setAttribute('aria-valuetext',percent?percent+'%':preferences.zoom==='fit'?'Fit width':'Auto');
    }else zoomControl.setAttribute('aria-valuetext',(preferences.zoom==='auto'?'Auto, ':'')+percent+'% of '+(responsive?'screen layout':'A4')+(preferences.zoom==='fit'?', fit to screen width':''));
    for(const button of $$('[data-zoom]'))button.setAttribute('aria-pressed',String(button.dataset.zoom===preferences.zoom||(button.dataset.zoom==='reference'&&(!metrics||!responsive&&Math.abs(layout-width)<.01)&&Number(preferences.zoom)===100)));
    $('#auto-text').setAttribute('aria-pressed',String(preferences.text==='auto'));
    $('#source-text').setAttribute('aria-pressed',String(Number(preferences.text)===100));
    $('#line-adjust').value=preferences.line;$('#block-adjust').value=preferences.block;
    setText($('#line-output'),preferences.line+'%');setText($('#block-output'),preferences.block+'%');
  }
  function applySizing(layoutOnly=false){
    cancelAnimationFrame(sizingFrame);sizingFrame=0;
    if(!paper)return reflectSizing();
    const width=sizingPolicy.A4,available=Math.max(1,stage.clientWidth-parseFloat(getComputedStyle(stage).paddingLeft)-parseFloat(getComputedStyle(stage).paddingRight));
    const mobile=window.innerWidth<=650;
    const marginLayout=preferences.marking==='margin'?(preferences.autoSpoil?'pair':'single'):null;
    const key=JSON.stringify([available,mobile,window.devicePixelRatio,preferences.rubi,marginLayout,preferences.text,preferences.zoom,preferences.zoomWidth,preferences.zoomMargins,preferences.line,preferences.block,metricGeneration]);
    if(key===lastSizingKey){rubiAnchor=null;return;}
    lastSizingKey=key;
    const cs=getComputedStyle(paper),bodyPt=parseFloat(cs.getPropertyValue('--body-pt'))||11.3,glyphScale=parseFloat(cs.getPropertyValue('--glyph-scale'))||1;
    const sourceMargins=['top','right','bottom','left'].map(side=>parseFloat(cs.getPropertyValue('--margin-'+side))||0);
    const sourcePx=bodyPt*96/72.27*glyphScale;
    const scale=preferences.text==='auto'?sizingPolicy.autoText(available,sourcePx):Number(preferences.text)/100;
    document.body.style.setProperty('--text-scale',String(scale));
    document.body.style.setProperty('--line-preset','1');document.body.style.setProperty('--block-preset','1');
    document.body.style.setProperty('--line-adjust',String(Number(preferences.line)/100));document.body.style.setProperty('--block-adjust',String(Number(preferences.block)/100));
    // Let the same CSS rhythm as section transitions own the top inset, also
    // without JS. Do not restore a fixed top padding from a saved zoom state.
    paper.style.removeProperty('padding-top');
    currentLayout=sizingPolicy.layout(preferences,available,sourceMargins,parseFloat(getComputedStyle(paper).paddingTop));
    const {zoom,responsive}=currentLayout,layout=currentLayout.width;
    paperZoom=zoom;
    paper.dataset.layout=responsive?'responsive':'fixed';
    paper.toggleAttribute('data-enlarged-text',scale>1);
    paper.dataset.narrow=String(responsive&&currentLayout.baseWidth<=650);
    // Intrinsic text widths survive a container resize or magnification change.
    // Font completion, text size, spacing and responsive CSS invalidate them.
    const metricsKey=JSON.stringify([scale,preferences.line,preferences.block,mobile,paper.dataset.narrow,metricGeneration]);
    paper.style.width=layout+'px';paper.style.maxWidth='none';paper.style.transform=zoom===1?'none':'scale('+zoom+')';
    const margins=currentLayout.margins;
    ['Right','Bottom','Left'].forEach((side,i)=>{paper.style['padding'+side]=margins[i+1]+'px';});
    paper.style.setProperty('--reader-left',margins[3]+'px');paper.style.setProperty('--reader-right',margins[1]+'px');
    reflectSizing(available,scale,currentLayout);
    if(layoutOnly)return;
    const marks=resetAnnotationClearance();
    // Magnification trims spare margins without changing the text measure.
    // Refit only after typography, responsive rules or that measure change.
    // Cloze frames can extend into trimmed margins. Include their resolved
    // widths, and the browser's rounded column width, before reusing a fit.
    const layoutKey=JSON.stringify([metricsKey,responsive,marginLayout,Math.round((layout-margins[1]-margins[3])*64),...sizingContainers.map(node=>getComputedStyle(node).width)]);
    fitOriginalNoteLines(!mobile&&!responsive&&preferences.spacing==='original'&&Number(preferences.text)===100&&
      (preferences.zoom==='reference'||Number(preferences.zoom)===100));
    if(layoutKey!==fittedLayoutKey||preferences.rubi!==fittedRubi){
      for(const row of fittedRows){
        row.classList.remove('reflow-printed-row','fit-spellings');
        row.style.removeProperty('--query-outdent');row.style.removeProperty('--spelling-columns');
      }
      fittedRows.clear();
      for(const word of wrappedWords)word.classList.remove('wakachi-wrap','wrapped-list-entry');
      for(const br of wordBreaks)br.remove();
      for(const [parts,ruby] of originalHeadingRuby)parts.replaceWith(ruby);
      originalHeadingRuby.clear();
      for(const column of tightColumns)column.classList.remove('wide-word-column');
      wrappedWords.length=0;wordBreaks.length=0;tightColumns.clear();
      const metrics=rubiMetrics[preferences.rubi];
      fitHeadings(metricsKey+preferences.rubi);fitTables(metricsKey,metrics.tables);fitOptions(metricsKey,metrics.options);
      fitSpellingChoices();
      if(responsive||scale>1){fitReadingColumns();fitDefinitions();}
      fitAnnotations();fitLongWords();fitNoticeTitles();
      if(responsive||scale>1){fitPrintedRows();fitClozeBreaks();}
      fitAnswerExamples();fitPrintedParagraphs();
      fittedLayoutKey=layoutKey;fittedRubi=preferences.rubi;
    }
    // A zoom-only change can move painted edges onto different device pixels
    // even when the column width and line breaks are identical.
    const frameClearance=fitAnnotationClearance(marks);
    fitClozeClearance(responsive||Math.abs(scale-1)>.001||Number(preferences.line)!==100,frameClearance);
    sizePaperFrame();
    alignMarginAnswers();
    if(rubiAnchor){
      alignReading(rubiAnchor);
      rubiAnchor=null;
    }
  }
  function reflectReaderOptions(){
    const body=document.body;
    for(const [name,key] of questionMarkControls)body.toggleAttribute('data-'+name,preferences[key]);
    if(!paper){
      if(rubiControls.length)displayRubi(preferences.rubi);
      return;
    }
    const mode=rubiControls.length?preferences.rubi:'show';
    if(body.dataset.rubi!==mode){
      if(body.dataset.rubi&&window.scrollY>0&&!rubiAnchor){
        const node=readingNode(readerEdge());
        rubiAnchor={node,top:node?.getBoundingClientRect().top};
      }
      displayRubi(mode);
    }
    const marking=$('[name=marking]:checked')?.value||'cell';
    if(body.dataset.marking!==marking){
      body.dataset.marking=marking;
      prepareAnswerMarks(paper,marking);
    }
    body.dataset.spacing=preferences.spacing;
    body.toggleAttribute('data-show-star-order',Boolean(preferences.star));
    body.toggleAttribute('data-visible-paper',Boolean(preferences.border));
  }
  function apply(){
    for(const input of rubiControls)input.checked=input.value===preferences.rubi;
    for(const name of ['theme','marking'])select(name,preferences[name]);
    for(const [name,key,mark] of questionMarkControls)select(name,preferences[key]?mark:'hide');
    select('text-source',preferences.textSource||'auto');
    select('star-behavior',preferences.star?'show':'hide');
    for(const i of $$('[name=spacing]'))i.checked=i.value===preferences.spacing;
    if($('#visible-paper'))$('#visible-paper').checked=preferences.border;
    $('#remember').checked=remember;
    for(const [id,key] of [['line-adjust','line'],['block-adjust','block']])if($('#'+id))$('#'+id).value=preferences[key];
    reflectReaderOptions();brightness();sizing();status();practiceUI?.apply();
  }
  for(const name of ['theme','spacing','marking','rubi'])for(const input of $$('input[name="'+name+'"]'))input.addEventListener('change',()=>{
    preferences[name]=input.value;
    if(name==='theme')brightness();
    else{
      if(name==='spacing')Object.assign(preferences,spacingPresets[input.value]);
      reflectReaderOptions();sizing();
    }
    persist();
  });
  for(const i of $$('input[name="text-source"]'))i.addEventListener('change',()=>{preferences.textSource=i.value;brightness();persist();});
  for(const i of $$('[name=star-behavior]'))i.addEventListener('change',()=>{preferences.star=i.value==='show';reflectReaderOptions();persist();});
  for(const [name,key,mark] of questionMarkControls){
    for(const input of $$('[name='+name+']'))input.addEventListener('change',()=>{
      preferences[key]=input.value===mark;
      reflectReaderOptions();persist();
    });
  }
  $('#visible-paper')?.addEventListener('change',e=>{preferences.border=e.target.checked;reflectReaderOptions();persist();});
  function changeSizing(key,value){
    // Detach Auto from the layout already on screen. Never make the first
    // slider movement replace a narrow page with a full A4 sheet.
    if(paper&&key==='zoom'&&preferences.zoom==='auto'){
      // Resolve a pending Auto layout before detaching, but measure text only
      // once, at the final magnification, to retain identical glyph placement.
      if(!currentLayout||sizingFrame)applySizing(true);
      preferences.zoomWidth=currentLayout.baseWidth;
      preferences.zoomMargins=[...currentLayout.baseMargins];
    }
    preferences[key]=value;
    if(key==='line'||key==='block'){preferences.spacing=Object.keys(spacingPresets).find(k=>spacingPresets[k].line===preferences.line&&spacingPresets[k].block===preferences.block)||'custom';for(const i of $$('[name=spacing]'))i.checked=i.value===preferences.spacing;reflectReaderOptions();}
    sizing();persist();
  }
  for(const [id,key]of[['text-size','text'],['paper-zoom','zoom'],['line-adjust','line'],['block-adjust','block']])$('#'+id)?.addEventListener('input',e=>changeSizing(key,Number(e.target.value)));
  $('#auto-text')?.addEventListener('click',()=>{preferences.text='auto';apply();persist();});
  $('#source-text')?.addEventListener('click',()=>{preferences.text=100;apply();persist();});
  for(const b of $$('[data-zoom]'))b.addEventListener('click',()=>{preferences.zoom=b.dataset.zoom;delete preferences.zoomWidth;delete preferences.zoomMargins;apply();persist();});
  let lastScrollY=window.scrollY,pendingBookmark=null,scrollSaveTimer;
  const paperRecord=storage.openPractice('paper',data.paper,remember,()=>sessionEpoch);
  const questions=data.questions||[];
  const questionById=new Map(questions.map(q=>[q.id,q]));
  const bindings=Object.fromEntries(questions.map(q=>[q.id,q.binding]));
  let observedAnswers='';
  let autoSpoil=preferences.autoSpoil===true;
  function markSpoiledChoice(question,selected){
    const key=questionById.get(question.id).key;
    const correct=document.getElementById(question.id+'-'+key);
    const show=autoSpoil&&selected!==undefined&&selected!==key;
    if(correct&&correct.hasAttribute('data-spoiled')!==show){
      correct.toggleAttribute('data-spoiled',show);
      if(show){
        const mark=document.createElement('span');
        mark.className='spoiled-margin';
        mark.textContent=String(key);
        $('.margin-answer',question).append(mark);
      }else $('.spoiled-margin',question)?.remove();
    }
    if(selected!==undefined)prepareAnswerMarks(question,document.body.dataset.marking);
  }
  function applyAutoSpoil(){
    const enabled=preferences.autoSpoil===true;
    if(autoSpoil===enabled)return;
    autoSpoil=enabled;
    for(const [id,record] of Object.entries(answers))markSpoiledChoice(document.getElementById(id),record.selected);
    if(document.body.dataset.marking==='margin')sizing();
  }
  function replaceSelections(next){
    for(const id of new Set([...Object.keys(answers),...Object.keys(next)])){
      const selected=next[id]?.selected,previous=answers[id]?.selected;
      if(selected===previous)continue;
      const input=document.getElementById(id+'-'+(selected??previous));
      input.checked=selected!==undefined;
      const question=input.closest('.question');
      markSpoiledChoice(question,selected);
      $('.answer-announcement',question).textContent='';
    }
    answers=next;
  }
  function restoreSelections(session){
    const saved=session?.answers||{},signature=JSON.stringify([saved,session?.bindings||{}]);
    if(signature===observedAnswers)return false;
    observedAnswers=signature;
    const restored={};
    let repaired;
    for(const [id,record] of Object.entries(saved)){
      const binding=session.bindings?.[id],question=questionById.get(id);
      const answer=AstraPractice.restoreBoundAnswer(record,binding,question);
      if(!answer)continue;
      const input=document.getElementById(id+'-'+record.selected);
      if(!input||input.disabled)continue;
      restored[id]=answer;
      if(binding!==question.binding||record.firstCorrect!==answer.firstCorrect){
        // Repair only this answer. Keep other bindings and the saved bookmark.
        repaired??={...session,answers:{...saved},bindings:{...session.bindings}};
        repaired.answers[id]=answer;
        repaired.bindings[id]=question.binding;
      }
    }
    if(repaired&&paperRecord.save(repaired,sessionEpoch))observedAnswers=JSON.stringify([repaired.answers,repaired.bindings]);
    replaceSelections(restored);
    return true;
  }
  function syncPaper(){
    if(!paperRecord)return;
    const current=storage.preferences();
    if(current.epoch!==sessionEpoch||current.remember!==remember)syncPreferences(current);
    if(!remember||!storage.readable)return;
    const record=paperRecord.read();
    if(record&&restoreSelections(record)){
      if(practiceUI?.feedbackVisible&&AstraPractice.recordFirstFeedback(questions,answers))saveAnswers();
      progress();
    }
  }
  function saveAnswers(){
    if(!remember||!paperRecord)return;
    const saved=paperRecord.read();
    const record={answers,position:saved?.position??0,bindings:Object.fromEntries(Object.keys(answers).map(id=>[id,bindings[id]]))};
    if(Number.isFinite(saved?.positionUpdatedAt))record.positionUpdatedAt=saved.positionUpdatedAt;
    if(saved?.anchor)record.anchor=saved.anchor;
    if(paperRecord.save(record,sessionEpoch))observedAnswers=JSON.stringify([answers,record.bindings]);
    status();
  }
  function progress(now=Date.now()){
    if(!data.paper)return;
    const counts=AstraPractice.progress(questions,answers),visible=practiceUI?.feedbackVisible??preferences.autoGrade;
    const count=(visible?counts.correct:'?')+' / '+counts.total;
    const detail=preferences.autoGrade?(counts.firstTotal?'First try '+counts.firstCorrect+'/'+counts.firstTotal:''):'Answered '+counts.answered+'/'+counts.total;
    setText(progressCount,count);setText(progressDetail,detail);
    progressCorrect.toggleAttribute('hidden',!visible);
    const label=count+(visible?' correct':' grade hidden')+(detail?' · '+detail:'');
    if(progressRoot.getAttribute('aria-label')!==label)progressRoot.setAttribute('aria-label',label);
    if(progressRoot.title!==label)progressRoot.title=label;
    practiceUI?.setComplete(counts.total>0&&counts.answered===counts.total,now);
    if($('#score-dialog')?.open)practiceUI?.refreshScore();
  }
  function clearSelected(input){
    if(!preferences.allowUnclick||!input.matches('.answer-radio:enabled:checked'))return;
    const now=Date.now();
    const id=input.name;
    if(answers[id]?.selected!==Number(input.value))return;
    syncPaper();
    if(answers[id]?.selected!==Number(input.value))return;
    delete answers[id];input.checked=false;
    const question=input.closest('.question');
    markSpoiledChoice(question);
    $('.answer-announcement',question).textContent='Answer cleared.';
    saveAnswers();progress(now);
  }
  paper?.addEventListener('click',event=>clearSelected(event.target));
  // Browsers differ on whether Space clicks an already-checked radio.
  // Own that activation only; new choices and arrow keys stay native.
  let spaceSelection=null;
  paper?.addEventListener('keydown',event=>{
    if(event.key!==' ')return;
    if(!event.repeat)spaceSelection=preferences.allowUnclick&&event.target.matches('.answer-radio:enabled:checked')?event.target:null;
    if(spaceSelection===event.target)event.preventDefault();
  });
  paper?.addEventListener('keyup',event=>{
    if(event.key!==' '||spaceSelection!==event.target)return;
    event.preventDefault();spaceSelection=null;clearSelected(event.target);
  });
  paper?.addEventListener('change',event=>{
    const input=event.target;
    if(!input.matches('.answer-radio:enabled:checked'))return;
    const now=Date.now();
    syncPaper();
    const q=input.closest('.question'),id=q.id,key=questionById.get(id).key;
    const selected=Number(input.value),correct=selected===key;
    const visible=practiceUI.feedbackVisible;
    input.checked=true;
    answers[id]=AstraPractice.answer(answers[id],selected,key,visible);
    markSpoiledChoice(q,selected);
    let announcement=visible?(correct?'Correct.':'Incorrect. Try again.'):'Answer selected.';
    if(autoSpoil&&!correct){
      const pair=[selected,key];
      if(document.body.dataset.marking!=='margin')pair.sort();
      announcement=visible?'Incorrect. The correct answer is '+key+'.':'Answer selected. Options '+pair.join(' and ')+' are marked.';
    }
    $('.answer-announcement',q).textContent=announcement;
    saveAnswers();progress(now);
  });
  if(remember&&paperRecord){
    const session=paperRecord.read();restoreSelections(session);
    const savedPosition=Number(session?.position);
    if(Number.isFinite(savedPosition)&&savedPosition>0&&!location.hash){
      restoring=true;
      document.fonts.ready.then(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
        window.scrollTo(0,savedPosition);
        const anchor=session.anchor,node=anchor&&document.getElementById(anchor.id);
        if(node&&paper.contains(node)&&Number.isFinite(anchor.offset)){
          window.scrollBy(0,node.getBoundingClientRect().top-readerEdge()-anchor.offset);
        }
        lastScrollY=window.scrollY;restoring=false;
      })));
    }
  }
  function readerEdge(){return Math.max(0,$('.reader-subbar').getBoundingClientRect().bottom);}
  function readingNode(edge){
    const hit=document.elementsFromPoint(document.documentElement.clientWidth/2,edge+12).find(el=>paper.contains(el));
    if(!hit)return settings.open?readingAnchor?.node.closest('[id]'):null;
    return hit.closest('.question[id],.source-block[id],.source-heading[id]')||captureReading()?.node.closest('[id]');
  }
  function savePosition(){
    const bookmark=pendingBookmark;pendingBookmark=null;
    if(!bookmark||!remember||!paperRecord)return;
    const saved=paperRecord.read()||{answers:{},bindings:{}};
    if(saved.positionUpdatedAt>bookmark.positionUpdatedAt)return;
    const edge=readerEdge(),node=bookmark.position>0&&readingNode(edge);
    bookmark.anchor=node?{id:node.id,offset:node.getBoundingClientRect().top-edge}:null;
    paperRecord.save({...saved,...bookmark},sessionEpoch);
    status();
  }
  window.addEventListener('scroll',()=>{
    if(restoring||rubiAnchor||lastScrollY===window.scrollY)return;
    lastScrollY=window.scrollY;
    if(!remember||!paperRecord)return;
    pendingBookmark={position:lastScrollY,positionUpdatedAt:Date.now()};
    clearTimeout(scrollSaveTimer);scrollSaveTimer=setTimeout(savePosition,250);
  },{passive:true});
  window.addEventListener('pagehide',savePosition);
  window.addEventListener('storage',e=>{if(e.key===null||e.key===prefix+'preferences')syncPreferences();else if(paperRecord&&e.key===prefix+paperRecord.key)syncPaper();});
  window.addEventListener('focus',()=>syncPreferences());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncPreferences();});
  function forget(){remember=false;pendingBookmark=null;storage.forget();observedPreferences=JSON.stringify(storage.preferences());$('#remember').checked=false;status();}
  $('#remember').addEventListener('change',e=>{
    if(!e.target.checked){forget();return;}
    const current=storage.preferences();
    if(current.remember&&storage.available){syncPreferences(current);return;}
    // Re-enabling in this tab explicitly saves the visit that is on screen.
    sessionEpoch=current.epoch;remember=true;persist(true);
    saveAnswers();
    if(paperRecord){
      pendingBookmark={position:window.scrollY,positionUpdatedAt:Date.now()};savePosition();
      practiceUI?.save();
    }
    status();
  });
  function confirmBrowserAction(trigger,description,action){
    const id=trigger.id+'-dialog';
    document.body.insertAdjacentHTML('beforeend',`<dialog id="${id}" class="practice-dialog practice-confirm" aria-labelledby="${id}-title" aria-describedby="${id}-description">
      <h2 id="${id}-title">are you sure?</h2><p id="${id}-description"></p>
      <div class="button-row"><button type="button" class="warning-cancel" data-dialog-close autofocus>cancel</button>
      <button type="button" class="warning-confirm"></button></div></dialog>`);
    const dialog=document.getElementById(id);
    $('p',dialog).textContent=description;
    const confirm=$('.warning-confirm',dialog);
    confirm.textContent=trigger.textContent;
    trigger.addEventListener('click',()=>{
      trigger.focus({preventScroll:true});
      dialog.showModal();
    });
    confirm.addEventListener('click',()=>{
      if(!dialog.open)return;
      action();
      dialog.close();
    });
  }
  confirmBrowserAction($('#reset-preferences'),'This will restore your settings for this site to their defaults on this browser. This action cannot be undone.',()=>{
    const current=preferences,baseline=previousPreferences;
    preferences=normalizePreferences({timerDisabledTotal:current.timerDisabledTotal});
    previousPreferences=null;
    if(persist())apply();
    else{preferences=current;previousPreferences=baseline;}
  });
  confirmBrowserAction($('#forget'),'This will turn off saving and delete all saved data for this site on this browser, including your settings, answers, practice counts, timers, and reading positions. This action cannot be undone.',()=>{
    forget();
    toast('Saved data removed from this browser and turned off "remember this browser".');
  });
  function applyPaperAction(action){
    if(action!=='clear'&&!(action==='spoil'&&preferences.spoilAll))return;
    syncPaper();
    const now=Date.now();
    const next={};
    if(action==='spoil'){
      for(const q of questions)next[q.id]=AstraPractice.answer(answers[q.id],q.key,q.key,practiceUI.feedbackVisible);
    }
    replaceSelections(next);
    saveAnswers();
    progress(now);
  }
  const practiceContext={$,$$,data,storage,prefix,prefs:()=>preferences,persist,answers:()=>answers,remember:()=>remember,epoch:()=>sessionEpoch,syncPaper};
  exportUI=AstraLlmExport({...practiceContext,syncPreferences,toast,reportAnswers:()=>practiceUI.reportAnswers});
  practiceUI=AstraPracticeUI({...practiceContext,exportUI,progress,saveAnswers,applyAutoSpoil,applyPaperAction});
  apply();progress();persist();
  if(paper){
    // A scan sized by height has no reliable width until its image arrives.
    // Only observe the installed choices, never the temporary measuring clones.
    const metricsReady=()=>{metricGeneration++;sizing();};
    document.fonts.ready.then(metricsReady);
    document.fonts.addEventListener('loadingdone',metricsReady);
    for(const img of $$('.options-grid img.source-image-glyph,.example-options img',paper))
      if(!img.complete)img.addEventListener('load',metricsReady,{once:true});
    new ResizeObserver(()=>{sizePaperFrame();alignMarginAnswers();}).observe(paper);
    window.addEventListener('resize',sizing);
  }
})();
