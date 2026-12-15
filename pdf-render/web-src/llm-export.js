/* Clipboard export is built from the current paper. All prompt editing stays in the reader. */
globalThis.AstraLlmExport = function(context) {
  'use strict';
  const {$,$$,data,prefs,persist,syncPreferences,storage,answers,syncPaper,reportAnswers,toast}=context;
  const defaultPrompt='I’ve finished {unit_name}. For each question marked wrong, give the question number, my choice, and the correct answer. In one or two sentences, point to the Japanese word, grammar pattern, or passage detail that explains why the correct answer fits and what rules out my choice.';
  const paper=data.paper, title=$('#score-title')?.textContent || '';
  const source=paper && ($('#rubi-startup[data-src]') || $('#llm-data'));
  let sections,loading;
  async function readPayload() {
    if(source.loading){
      await source.loading;
      delete source.loading;
      return globalThis.AstraPaperExport;
    }
    if(!source.dataset.src)return JSON.parse(source.textContent);
    return new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src=source.dataset.src;
      script.onload=()=>{script.remove();resolve(globalThis.AstraPaperExport);};
      script.onerror=()=>{script.remove();reject();};
      document.head.append(script);
    });
  }
  function loadSections() {
    // Cached readers already have their original export in the grading script.
    if(!source)return globalThis.AstraQuestions?.sections;
    if(sections || loading)return sections || loading;
    loading=readPayload().then(value=>{
      if(value?.unit===paper.unit && value.version===source.dataset.version && Array.isArray(value.sections)){
        sections=value.sections;
      }
      return sections;
    }).catch(()=>null).finally(()=>{loading=null;});
    return loading;
  }
  const template=()=>prefs().llmPrompt ?? defaultPrompt;
  const expand=text=>text.replaceAll('{unit_name}',()=>title);
  const warnOnUnload=event=>{event.preventDefault();event.returnValue='';};
  let paperDraft=null, loadedTemplate=template(), confirmedAction=null;

  function choices(name, label, help, options) {
    const cards=options.map(([value,text,preview])=>
      `<label><input type="radio" name="${name}" value="${value}"><span>${text}${preview?'<small aria-hidden="true">'+preview+'</small>':''}</span></label>`
    ).join('');
    return `<div class="setting-row"><div><h3>${label}</h3><p>${help}</p></div>
      <div class="segmented" role="group" aria-label="${label}">${cards}</div></div>`;
  }
  $('[name=settings-view][value=browser]').closest('label').insertAdjacentHTML('beforebegin',
    '<label><input type="radio" name="settings-view" value="llm"><span>LLM</span></label>');
  const wrong='<span class="score-wrong">✕</span>',correct='<span class="score-correct">✓</span>';
  $('[data-settings=browser]').insertAdjacentHTML('beforebegin',`<section data-settings="llm">
    ${choices('llm-enabled','LLM','Show an “Export to LLM” button at the bottom of the paper, or in the "Grade now" screen if you use exam mode.',[
      ['yes','enabled','<i class="grade-button sample-button llm-export-button">Export to LLM</i>'],['no','disabled','']])}
    <div id="llm-settings">
    ${choices('llm-scope','export behavior','use <span class="score-wrong">wrong</span> only to save your tokens. full includes <span class="score-correct">correct</span> and <span class="score-unanswered">unanswered</span> questions.',[
      ['wrong','wrong only','Q3 '+wrong],['full','full','Q1 '+correct+' · Q2 <span class="score-unanswered" title="unanswered">—</span> · Q3 '+wrong]])}
    ${choices('llm-position','insert location','Choose where the prompt appears in the copied text.',[
      ['beginning','beginning','Prompt → { … }'],['end','end','{ … } → Prompt']])}
    <div class="llm-settings-editor"><h3><label for="llm-default-prompt">prompt</label></h3>
    <p class="control-help">Save a starting prompt for all papers. {unit_name} inserts the paper title. Leave the prompt blank to copy JSON only.</p>
    <textarea id="llm-default-prompt" class="llm-prompt" rows="6" autocomplete="off"></textarea>
    <div class="button-row"><button type="button" id="llm-save">save settings prompt</button><button type="button" id="llm-reset-default">reset website prompt</button><span id="llm-save-error" role="alert" hidden>Could not save this prompt. Check browser storage and try again.</span></div></div></div></section>`);
  document.body.insertAdjacentHTML('beforeend',`<dialog id="llm-confirm" class="practice-dialog practice-confirm" aria-labelledby="llm-confirm-title" aria-describedby="llm-confirm-text">
    <h2 id="llm-confirm-title">are you sure?</h2><p id="llm-confirm-text"></p>
    <div class="button-row"><button type="button" class="warning-cancel" autofocus>cancel</button>
    <button type="button" class="warning-confirm"></button></div></dialog>`);
  const confirmDialog=$('#llm-confirm'),confirmButton=$('.warning-confirm',confirmDialog);
  const field=$('#llm-default-prompt'),save=$('#llm-save');
  field.value=loadedTemplate;
  const dirty=()=>field.value!==loadedTemplate;
  function updateDirty() {
    save.disabled=!dirty();
    if(save.disabled)$('#llm-save-error').hidden=true;
    if(dirty())window.addEventListener('beforeunload',warnOnUnload);
    else window.removeEventListener('beforeunload',warnOnUnload);
  }
  function confirm(message, label, action) {
    if(confirmDialog.open)return;
    $('#llm-confirm-text').textContent=message;
    confirmButton.textContent=label;
    confirmedAction=action;
    confirmDialog.showModal();
  }
  $('.warning-cancel',confirmDialog).addEventListener('click',()=>confirmDialog.close());
  confirmButton.addEventListener('click',()=>{
    const action=confirmedAction;
    confirmDialog.close();
    action?.();
  });
  confirmDialog.addEventListener('close',()=>{if(!confirmDialog.open)confirmedAction=null;});
  function discardDraft() {
    loadedTemplate=template();
    field.value=loadedTemplate;
    updateDirty();
  }
  function leave(action) {
    if(!dirty()){action();return;}
    confirm('Your prompt has unsaved changes. Close without saving them?', 'close without saving', ()=>{
      discardDraft();
      action();
    });
  }
  $('#settings').addEventListener('change',event=>{
    const tab=event.target;
    if(tab.name!=='settings-view'||tab.value==='llm'||!dirty())return;
    const current=$('[name=settings-view][value=llm]');
    current.checked=true;
    current.focus({preventScroll:true});
    leave(()=>{tab.checked=true;tab.focus({preventScroll:true});});
  });
  field.addEventListener('input',updateDirty);
  function setTemplate(value) {
    if(typeof value!=='string'||value===defaultPrompt)delete prefs().llmPrompt;
    else prefs().llmPrompt=value;
  }
  function saveTemplate(value, fromPaper=false) {
    syncPreferences();
    const previous=template();
    setTemplate(value);
    if(value!==previous&&!persist()){
      setTemplate(previous);
      if(fromPaper)paperResetError.hidden=false;
      else{
        field.value=value;
        updateDirty();
        $('#llm-save-error').hidden=false;
      }
      return false;
    }
    if(paperResetError)paperResetError.hidden=true;
    discardDraft();
    apply();
    return true;
  }
  save.addEventListener('click',()=>saveTemplate(field.value));
  function confirmWebsiteReset(event) {
    const fromPaper=event.currentTarget.id==='llm-reset-paper-website';
    const affected=paper?'your settings prompt and the prompt in this paper':'your settings prompt';
    confirm('Restore the recommended prompt for all papers? This will replace '+affected+' with the website prompt. This action cannot be undone.',
      'reset website prompt',()=>{
        if(saveTemplate(defaultPrompt,fromPaper)){paperDraft=null;displayPrompt();}
      });
  }
  $('#llm-reset-default').addEventListener('click',confirmWebsiteReset);
  for(const [name,key] of [['llm-enabled','llmEnabled'],['llm-scope','llmScope'],['llm-position','llmPosition']]){
    for(const radio of $$('[name='+name+']'))radio.addEventListener('change',()=>{
      prefs()[key]=name==='llm-enabled'?radio.value==='yes':radio.value;
      persist();
      apply();
    });
  }

  let editor,paperField,paperResetError,exportButton,bottom,disclosure,reportButtons;
  let exportEnabled=false;
  function displayPrompt() {
    const value=paperDraft ?? expand(template());
    if(paperField && paperField.value!==value)paperField.value=value;
  }
  function apply() {
    const editing=dirty();
    loadedTemplate=template();
    if(!editing)field.value=loadedTemplate;
    updateDirty();
    for(const [name,value] of [['llm-enabled',prefs().llmEnabled?'yes':'no'],
                              ['llm-scope',prefs().llmScope],['llm-position',prefs().llmPosition]]){
      $('[name='+name+'][value='+value+']').checked=true;
    }
    $('#llm-settings').hidden=!prefs().llmEnabled;
    if(!paper)return;
    if(prefs().llmEnabled && !exportEnabled)loadSections();
    exportEnabled=prefs().llmEnabled;
    const auto=prefs().autoGrade;
    const host=auto?bottom:reportButtons;
    if(exportButton.parentElement!==host)host.prepend(exportButton);
    if(auto && editor.previousElementSibling!==bottom)bottom.after(editor);
    if(!auto && editor.parentElement!==disclosure)disclosure.append(editor);
    exportButton.hidden=!prefs().llmEnabled;
    editor.hidden=!prefs().llmEnabled;
    disclosure.hidden=auto||!prefs().llmEnabled;
    if(disclosure.hidden)disclosure.open=false;
    displayPrompt();
  }
  if(paper){
    bottom=$('[data-practice=bottom]');
    bottom.insertAdjacentHTML('afterend',`<div class="llm-paper-editor">
      <label for="llm-paper-prompt">Prompt</label><textarea id="llm-paper-prompt" class="llm-prompt" rows="6" autocomplete="off" aria-describedby="llm-paper-help"></textarea>
      <p id="llm-paper-help" class="control-help">Edits last until you reload or leave this paper. To change the starting prompt for future visits, use Settings → LLM.</p>
      <div class="button-row"><button type="button" id="llm-reset-paper">reset settings prompt</button>
      <button type="button" id="llm-reset-paper-website">reset website prompt</button>
      <span id="llm-paper-reset-error" role="alert" hidden>Could not reset the website prompt. Check browser storage and try again.</span></div></div>`);
    editor=bottom.nextElementSibling;
    paperField=$('#llm-paper-prompt');
    paperResetError=$('#llm-paper-reset-error');
    $('#score-explanation').insertAdjacentHTML('afterend','<details id="llm-disclosure"><summary>Show Export to LLM prompt</summary></details>');
    disclosure=$('#llm-disclosure');
    $('#score-dialog').addEventListener('close',()=>{disclosure.open=false;});
    const close=$('#score-dialog [data-dialog-close]');
    reportButtons=document.createElement('div');
    reportButtons.className='llm-report-buttons';
    close.before(reportButtons);reportButtons.append(close);
    exportButton=document.createElement('button');
    exportButton.type='button';exportButton.className='grade-button llm-export-button';
    exportButton.id='llm-export';exportButton.textContent='Export to LLM';
    exportButton.addEventListener('click',copy);
    paperField.addEventListener('input',()=>{
      paperDraft=paperField.value===expand(template())?null:paperField.value;
    });
    $('#llm-reset-paper').addEventListener('click',()=>confirm(
      "Replace this paper’s prompt with the one saved in Settings? Your saved prompt stays the same.",
      'reset settings prompt',()=>{syncPreferences();paperDraft=null;paperResetError.hidden=true;displayPrompt();}));
    $('#llm-reset-paper-website').addEventListener('click',confirmWebsiteReset);
  }
  window.addEventListener('pageshow',event=>{
    if(!event.persisted)return;
    // Back/Forward can resume this same document. Use the settings that a new visit would load.
    confirmDialog.close();
    $('#llm-manual-copy')?.remove();
    const saved=storage.preferences();
    syncPreferences(saved);
    setTemplate(saved.values.llmPrompt);
    if(paperResetError)paperResetError.hidden=true;
    paperDraft=null;
    discardDraft();
    displayPrompt();
  });

  async function copy() {
    if(!prefs().llmEnabled)return;
    syncPaper();
    // A slow export download can finish after the learner edits the prompt or answers.
    const {autoGrade:auto,llmScope:scope,llmPosition:position}=prefs();
    const prompt=expand(paperField.value);
    const records=auto?answers():reportAnswers();
    const snapshot=sections?records:Object.fromEntries(
      Object.entries(records).map(([id,record])=>[id,{...record}])
    );
    const material=sections || await loadSections();
    if(!prefs().llmEnabled)return;
    if(!material){toast('Could not load this paper’s export text. Try Export to LLM again.',exportButton.closest('dialog'));return;}
    const payload=AstraPractice.exportPaper(paper.unit,title,material,snapshot,auto,scope);
    const json=JSON.stringify(payload,null,2);
    let text=json;
    if(prompt.trim()){
      const fenced='```json\n'+json+'\n```';
      text=(position==='end'?[fenced,prompt]:[prompt,fenced]).join('\n\n');
    }
    const host=exportButton.closest('dialog')||document.body;
    try{
      await navigator.clipboard.writeText(text);
    }catch{
      // Local files and browsers without clipboard permission may still allow a user-initiated copy.
      const temporary=document.createElement('textarea');
      temporary.className='llm-copy-buffer';temporary.value=text;host.append(temporary);
      temporary.focus({preventScroll:true});temporary.select();
      let copied=false;
      try{copied=document.execCommand('copy');}catch{}
      temporary.remove();exportButton.focus({preventScroll:true});
      if(!copied){
        let manual=$('#llm-manual-copy');
        if(!manual){
          document.body.insertAdjacentHTML('beforeend',`<dialog id="llm-manual-copy" class="practice-dialog" aria-labelledby="llm-copy-label">
            <h2 id="llm-copy-label">Copy your export</h2><p>Clipboard access is unavailable. Copy the selected text.</p>
            <textarea class="llm-prompt" aria-label="Export text" rows="8" readonly></textarea>
            <button type="button" data-dialog-close>Close</button></dialog>`);
          manual=$('#llm-manual-copy');
          $('button',manual).addEventListener('click',()=>manual.close());
        }
        const output=$('textarea',manual);output.value=text;manual.showModal();output.focus();output.select();
        return;
      }
    }
    toast('Copied to clipboard',host);
  }
  return {apply, dirty, leave};
};
