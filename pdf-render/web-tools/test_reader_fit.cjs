/* Measurements use CSS pixels after paper magnification. Scrolling tables and
 * intentionally hidden answer text are separate from the visible paper edge. */
'use strict';
function inspectPaper(){
  const paper=document.querySelector('.paper'),frame=paper.closest('.paper-frame'),box=frame.getBoundingClientRect();
  const r=document.createRange(),skip='.sr-only,.visual-only,[hidden],rp,.slot-glyph,svg,[aria-hidden=true]',seen=new Set(),clipped=[];
  const onscreen=e=>{
    const c=getComputedStyle(e);
    if(c.visibility!=='visible'||c.color==='rgba(0, 0, 0, 0)'||parseFloat(c.fontSize)<2)return false;
    for(;e&&e!==frame;e=e.parentElement){
      const s=getComputedStyle(e);
      if(Number(s.opacity)===0||(e.clientWidth&&e.scrollWidth>e.clientWidth+1&&['auto','scroll'].includes(s.overflowX)))return false;
    }
    return true;
  };
  for(const block of paper.querySelectorAll('.source-block,.question')){
    if(block.scrollWidth<=block.clientWidth+1&&block.getBoundingClientRect().right<=box.right+1)continue;
    const w=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);let n,issue;
    while(n=w.nextNode()){
      if(seen.has(n)||n.parentElement.closest(skip)||!n.data.trim())continue;
      seen.add(n);r.selectNodeContents(n);
      if(![...r.getClientRects()].some(b=>b.width&&b.height&&(b.left<box.left-2||b.right>box.right+2))||!onscreen(n.parentElement))continue;
      for(const g of n.data.matchAll(/[\p{Letter}\p{Number}]/gu)){
        r.setStart(n,g.index);r.setEnd(n,g.index+g[0].length);
        const rs=[...r.getClientRects()].filter(b=>b.width>.5&&b.height>2);
        // The frame admits a two-pixel overhang. A small surviving slice of
        // a glyph is not sufficient, including for readings on wrapped ruby.
        if(!rs.length||rs.some(b=>b.left>=box.left-3&&b.right<=box.right+3))continue;
        const dist=Math.round(Math.min(...rs.map(b=>Math.max(box.left-b.left,b.right-box.right))));
        if(!issue||dist>issue[1])issue=[block.id,dist,n.data.slice(Math.max(0,g.index-9),g.index+9),n.parentElement.className||n.parentElement.tagName];
      }
    }
    if(issue)clipped.push(issue);
  }
  for(const img of paper.querySelectorAll('.options-grid .source-image-glyph')){
    const item=img.closest('.option-item'),a=item.getBoundingClientRect();
    const b=(img.closest('.source-pixel-window')||img).getBoundingClientRect();
    if(!b.width||!b.height||b.right>Math.min(a.right,box.right)+1||b.left<Math.max(a.left,box.left)-1)
      clipped.push([item.closest('.question').id,'spelling outside its own choice']);
  }
  for(const blank of paper.querySelectorAll('.answer-slot,.cloze-slot>.visual-only,.example-options img')){
    if(blank.closest('.sr-only,.table-scroll,.vertical-scroll,[hidden]'))continue;
    const b=blank.getBoundingClientRect();
    if(b.width&&b.height&&(b.right>box.right+3||b.left<box.left-3))
      clipped.push([blank.closest('.source-block,.question,.section-heading')?.id,'blank or illustration cut off']);
  }
  for(const row of paper.querySelectorAll('.option-text[style*="grid-template-columns"]')){
    const runs=[];
    for(const cell of row.children){
      const chars=[],walk=document.createTreeWalker(cell,NodeFilter.SHOW_TEXT);
      while(walk.nextNode()){
        const n=walk.currentNode;if(n.parentElement.closest(skip+',rt'))continue;
        r.selectNodeContents(n);
        for(const b of r.getClientRects())if(b.width>1&&b.height>1)chars.push(b);
      }
      if(chars.some(b=>runs.some(a=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>3&&
         Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>.5*Math.min(a.height,b.height))))
        clipped.push([row.closest('.question').id,'paired answer columns overlap']);
      runs.push(...chars);
    }
  }
  for(const row of paper.querySelectorAll('[data-historical-text-role="embedded_query"].reflow-printed-row')){
    const content=row.closest('.question-content');if(!content)continue;
    const stem=content.getBoundingClientRect(),b=row.getBoundingClientRect();
    if(Math.abs(stem.left-b.left)>1||b.right>box.right+1)clipped.push([row.closest('.question').id,'printed query gutter']);
  }
  const panels=[];
  for(const row of paper.querySelectorAll('.notice-panels tr')){
    for(const cell of row.cells){
      const panel=cell.querySelector('.notice-panel'),bound=panel.getBoundingClientRect();
      const w=document.createTreeWalker(panel,NodeFilter.SHOW_TEXT);let n;
      while(n=w.nextNode()){
        if(!n.data.trim()||n.parentElement.closest(skip))continue;
        r.selectNodeContents(n);
        if([...r.getClientRects()].some(b=>b.width&&b.height&&(b.left<bound.left-1||b.right>bound.right+1))){panels.push(n.data);break;}
      }
    }
  }
  return {clipped,panels,pan:Math.max(0,document.documentElement.scrollWidth-innerWidth)};
}
module.exports={inspectPaper};
// The printed boundaries come from physical PDF pages 13, 26, 20, and 18.
function inspectOriginalNotes(){
  const expected={N1_sample_2009:[['ドックフード（注1）','を入れ'],['脚環（注2）な','どの目印']],
    N2_07_2010:[['ことである。（注2）','漫然']],N2_07_2019:[['幹（注1）の部','分を原料'],['劣化し（注2）にく','いので']],
    N2_sample_2009:[['一切（注1）を評','価するの'],['打ち込め（注','4）ば']]};
  const key=location.pathname.split('/').pop().replace('.html','');
  if(!expected[key])return [];
  const issues=[],paras=[];
  for(const p of document.querySelectorAll('p[data-original-note-lines]')){
    const r=document.createRange(),w=document.createTreeWalker(p,NodeFilter.SHOW_TEXT),chars=[];
    let n;while(n=w.nextNode()){
      if(n.parentElement.closest('rt,rp,.sr-only,.visual-only,[aria-hidden=true]'))continue;
      for(const m of n.data.matchAll(/\S/gu)){
        r.setStart(n,m.index);r.setEnd(n,m.index+m[0].length);const b=r.getBoundingClientRect();
        chars.push([m[0],(b.top+b.bottom)/2,b.right]);
      }
    }
    paras.push({p,chars,text:chars.map(v=>v[0]).join('')});
  }
  const original=document.body.dataset.spacing==='original'&&document.querySelector('#source-text').getAttribute('aria-pressed')==='true'&&document.querySelector('[data-zoom=reference]').getAttribute('aria-pressed')==='true'&&innerWidth>650;
  for(const [end,start] of expected[key]){
    const para=paras.find(v=>v.text.includes(end+start));
    if(!para){issues.push('missing PDF note context '+end);continue;}
    const {p,chars,text}=para;
    if(!original){if(p.querySelector('.original-note-line'))issues.push('PDF break survived reflow');continue;}
    const i=text.indexOf(end+start),line=chars.slice(i,i+end.length),next=chars[i+end.length];
    const em=parseFloat(getComputedStyle(p).fontSize);
    if(line.some(v=>Math.abs(v[1]-line[0][1])>.6*em)||next[1]<line[0][1]+.7*em)issues.push('wrong printed boundary '+end+' / '+start);
    if(line.at(-1)[2]>p.getBoundingClientRect().right+1)issues.push('printed line outside paragraph');
  }
  return issues;
}
module.exports.inspectOriginalNotes=inspectOriginalNotes;
// Read painted base glyphs, excluding readings and the alternate accessible
// spelling of the memo colon. Checking outer boxes misses wrapped labels.
function inspectNarrowRows(){
  const unit=location.pathname.split('/').pop().replace('.html',''),issues=[],r=document.createRange();
  const columns='.dialogue-utterance,.old-question .question-content,.option-text,.native-folded-memo p,.notice-frame p,.notice-label-row>:last-child,.document-metadata-row>:nth-child(3n),.section-pinned_corners p';
  for(const el of document.querySelectorAll(columns)){
    if(el.closest('.sr-only,.table-scroll,.vertical-frame')||!el.clientHeight)continue;
    const s=getComputedStyle(el),width=el.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight);
    if(width<3*parseFloat(s.fontSize)&&el.clientHeight>4*parseFloat(s.lineHeight)&&el.textContent.trim().length>=6)
      issues.push('cramped column '+el.closest('.source-block,.question')?.id+' '+el.textContent.trim().slice(0,12));
  }
  function glyphs(el){
    const w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),out=[];
    while(w.nextNode()){
      const n=w.currentNode;
      if(n.parentElement.closest('rt,rp,.sr-only,[hidden],[aria-hidden=true]')&&!n.parentElement.closest('[data-memo-label-colon]'))continue;
      for(const m of n.data.matchAll(/\S/gu)){
        r.setStart(n,m.index);r.setEnd(n,m.index+m[0].length);
        const b=[...r.getClientRects()].filter(v=>v.width>1&&v.height).at(-1);
        if(b)out.push({ch:m[0],y:b.top+b.height/2,height:b.height});
      }
    }return out;
  }
  const together=(a,b)=>Math.abs(a.y-b.y)<.5*Math.min(a.height,b.height);
  if(unit==='N3_07_2010'){
    const frames=document.querySelectorAll('#reading-q039 .option-text>.source-native-frame');
    if(frames.length!==4)issues.push('missing application forms');
    for(const frame of frames){
      const phone=[...frame.querySelectorAll('.tex-latin')].find(el=>/^\d+-\d+-\d+$/.test(el.textContent));
      if(!phone){issues.push('missing phone number');continue;}
      const digits=glyphs(phone);
      if(!digits.length||!digits.every(d=>together(d,digits[0])))issues.push('split phone number '+phone.textContent);
    }
  }
  for(const term of document.querySelectorAll('.historical-definition-body>:first-child')){
    const chars=glyphs(term);
    if(chars.length>1&&chars.at(-1).ch==='：'&&!together(chars.at(-2),chars.at(-1)))
      issues.push('detached glossary colon '+term.textContent);
  }
  const cases={N1_07_2013:['#reading-b011',['⑤視力検査','⑦血液検査','⑧胸','⑨心電図検査']],
    N3_sample_2009:['#reading-q001 label[for="reading-q001-4"] .option-text',['社」']],
    N5_07_2023:['#reading-q020 label[for="reading-q020-4"] .option-text',['「私」','りょうしんの']]};
  if(cases[unit]){
    const [sel,words]=cases[unit],row=document.querySelector(sel),body=glyphs(row),text=body.map(v=>v.ch).join('');
    for(const word of words){
      if(!text.includes(word))issues.push('missing '+word);
      for(let i=text.indexOf(word);i>=0;i=text.indexOf(word,i+word.length))
        if(!body.slice(i,i+word.length).every(v=>together(v,body[i])))issues.push('split '+word);
    }
    // Chromium and WebKit already wrap ら alone without any supplied break.
    // The Firefox regression was an added wbr before the second 株式会社.
    if(unit==='N3_sample_2009'&&row.querySelectorAll('ruby')[1].previousSibling?.nodeName==='WBR'&&
       body.some((v,i)=>v.ch==='ら'&&!together(body[i-1],v)&&!together(v,body[i+1])))
      issues.push('added break isolated the kana beside a fitting ruby');
  }
  if(unit==='N1_07_2013'){
    const word=[...document.querySelectorAll('#reading-b011 [data-bounded-word]')].find(e=>e.textContent.startsWith('⑧'));
    r.selectNodeContents(word);const lines=[...r.getClientRects()].filter(b=>b.width>1),box=word.parentElement.getBoundingClientRect();
    const enlarged=Number(document.getElementById('text-size').value)===200;
    if(lines.some(b=>b.left<box.left-1||b.right>box.right+1)||(enlarged&&!lines.some(b=>b.top>lines[0].bottom)))
      issues.push('oversized numbered entry must wrap inside its column');
  }
  if(unit==='N1_12_2024'){
    const rows=document.querySelector('#reading-q021 .embedded-memo-rows');
    for(let i=0;i<rows.children.length;i+=3){
      const label=glyphs(rows.children[i]),colon=glyphs(rows.children[i+1]),num=glyphs(rows.children[i+2].querySelector('.tex-latin'));
      if(!label.length||colon.length!==1||!together(label.at(-1),colon[0]))issues.push('separated memo colon');
      if(!num.length||num.some(v=>!together(v,num[0])))issues.push('wrapped memo amount');
    }
  }
  return issues;
}
module.exports.inspectNarrowRows=inspectNarrowRows;
async function checkDesktopFit(browser,{origin,route,passageLayout,setRubi,checkPrintedInk}){
  const assert=require('node:assert/strict'),pages=await Promise.all([browser.newPage(),browser.newPage()]);
  const errors=await Promise.all([route(pages[0],'326b0f72'),route(pages[1])]);
  function protectedLines(){
    const p=document.querySelector('#reading-b006'),r=document.createRange(),numbers=[];
    for(const [selector,char] of [['.reference-label[data-label="②"]','こ'],['[data-note-label="（注2）"] .annotation-label','気']]){
      const m=p.querySelector(selector),first=m.parentElement.nextSibling;
      if(first.data!==char)throw Error('Moved marker at '+char);
      r.selectNodeContents(first);const anchor=r.getBoundingClientRect();
      function save(b){numbers.push(b.left-anchor.left,b.top-anchor.top,b.right-anchor.left,b.bottom-anchor.top);}
      save(m.getBoundingClientRect());save(m.parentElement.getBoundingClientRect());
      const w=document.createTreeWalker(m.closest('p'),NodeFilter.SHOW_TEXT);let n;
      while(n=w.nextNode()){
        if(n.parentElement.closest('.sr-only,[aria-hidden=true]'))continue;
        r.selectNodeContents(n);for(const b of r.getClientRects())if(b.width&&b.height)save(b);
      }
    }
    return numbers;
  }
  let count=0,max=0;
  try{
    for(const p of pages)await p.goto(origin+'/papers/N1_workbook_2018.html');
    for(const width of [1024,1280,1440,1920]){
      for(const p of pages)await passageLayout(p,width,'standard','auto');
      for(const rubi of ['show','hide']){
        for(const p of pages)await setRubi(p,rubi);
        const [a,b]=await Promise.all(pages.map(p=>p.evaluate(protectedLines)));
        assert.equal(a.length,b.length,'Protected paragraph rewrapped at '+width);
        max=Math.max(max,...a.map((x,i)=>Math.abs(x-b[i])));count+=a.length;
      }
    }
    assert.ok(max<=.05,'Protected Auto/Auto geometry changed by '+max+' CSS px');
    const p=pages[1];
    // Simulate images arriving after the font and initial layout passes.
    let release;
    const gate=new Promise(resolve=>{release=resolve;});
    const delay=async route=>{await gate;await route.fallback();};
    await p.setViewportSize({width:1280,height:900});
    await p.route('**/illustrations/*.png',delay);
    try{
      await p.goto(origin+'/papers/N5_workbook_2012.html',{waitUntil:'domcontentloaded'});
      await passageLayout(p,1280,'standard','auto');
      // WebKit can defer animation frames until the pending images finish.
      await p.waitForFunction(()=>document.fonts.status==='loaded'&&!!document.querySelector('.paper-frame')?.style.height,
        undefined,{polling:50});
      assert.equal(await p.evaluate(()=>document.querySelector('#vocab-q012 img').complete),false);
    }finally{release();}
    await p.waitForLoadState('load');await p.unroute('**/illustrations/*.png',delay);
    await p.evaluate(async()=>{for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);});
    assert.deepEqual((await p.evaluate(inspectPaper)).clipped,[],'Late spelling images at Auto/Auto');
    for(const width of [1280,1024,1440,1920,320,1280]){
      await passageLayout(p,width,width===320?'compact':'standard',width===320?200:'auto');
      for(const rubi of ['show','hide']){
        await setRubi(p,rubi);
        assert.equal(await p.locator('#vocab-q012 .source-image-glyph').count(),4);
        assert.deepEqual((await p.evaluate(inspectPaper)).clipped,[],'Scanned choices at '+width+' '+rubi);
      }
    }
    for(const u of ['N1_07_2009','N1_1993','N1_1998','N1_2007']){
      await p.goto(origin+'/papers/'+u+'.html');
      for(const width of [1024,1440]){
        await passageLayout(p,width,'standard','auto');
        for(const r of ['show','hide']){await setRubi(p,r);await checkPrintedInk(p,u);}
      }
    }
    for(const [u,width,marks] of [
      ['N2_07_2009',1280,[['reading-b001','③']]],['N2_07_2009',375,[['reading-b002','①']]],
      ['N2_1992',1280,[['reading-b002','⑤']]],['N1_2005',1280,[['reading-b002','②']]],
      ['N1_07_2009',1280,[['reading-b001','②']]],['N2_1995',1280,[['reading-b002','①']]]
    ]){
      await p.goto(origin+'/papers/'+u+'.html');await passageLayout(p,width,'standard','auto');
      for(const r of ['show','hide']){await setRubi(p,r);await checkPrintedInk(p,u,marks);}
    }
    console.log('Protected desktop Auto/Auto:',count,'coordinates, maximum movement',max,'CSS px; historical circle ink checked at 375, 1024, 1280 and 1440');
    assert.deepEqual(errors,[[],[]]);
  }finally{await Promise.all(pages.map(p=>p.close()));}
}
module.exports.checkDesktopFit=checkDesktopFit;
async function checkVerticalNotes(browser,units,{origin,route,passageLayout,setRubi,checkPrintedInk}){
  const assert=require('node:assert/strict'),pages=await Promise.all([browser.newPage(),browser.newPage()]);
  const errors=await Promise.all([route(pages[0],'f18ed014'),route(pages[1])]);
  function noteGeometry(){
    const data=[];
    for(const term of document.querySelectorAll('.vertical-frame [data-note-label]')){
      const origin=term.closest('p,.vertical-frame').getBoundingClientRect();
      for(const el of [term,term.querySelector('.annotation-base'),term.querySelector('.annotation-label')]){
        const r=el.getBoundingClientRect();data.push(r.left-origin.left,r.top-origin.top,r.right-origin.left,r.bottom-origin.top);
      }
    }
    return data;
  }
  let noteCount=0,configs=0,max=0;
  try{
    for(const u of units){
      const url=origin+'/papers/'+u+'.html';await pages[1].goto(url);
      const count=await pages[1].locator('.vertical-frame [data-note-label]').count();
      if(!count&&u!=='N1_1999')continue;
      noteCount+=count;await pages[0].goto(url);
      for(const [w,s,t] of [[1280,'original',100],[1024,'standard','auto'],[375,'standard','auto'],[320,'compact',200]]){
        for(const p of pages)await passageLayout(p,w,s,t);
        for(const rubi of ['show','hide']){
          for(const p of pages)await setRubi(p,rubi);
          const [a,b]=await Promise.all(pages.map(p=>p.evaluate(noteGeometry)));assert.equal(a.length,b.length);
          for(let i=0;i<a.length;i++)max=Math.max(max,Math.abs(a[i]-b[i]));
          if(u==='N1_1999'){
            assert.equal(await pages[1].locator('#reading-b008 .vertical-frame u .old-reference-label').count(),2);
            await checkPrintedInk(pages[1],u);
          }
          configs++;
        }
      }
    }
    assert.equal(noteCount,15);assert.ok(max<.05,'Vertical note geometry changed by '+max+' CSS px');
    assert.deepEqual(errors,[[],[]]);
    console.log(configs,'vertical-note configurations,',noteCount,'ordinary notes, maximum change',max,'CSS px');
    const staticPage=await browser.newPage({javaScriptEnabled:false,viewport:{width:320,height:900}});
    try{
      await route(staticPage);await staticPage.goto(origin+'/papers/N1_1999.html',{waitUntil:'networkidle'});
      // Disabled page scripts cannot schedule a paint callback in Firefox.
      const deadline=Date.now()+10000;
      while(await staticPage.evaluate(()=>document.fonts.status)!=='loaded'&&Date.now()<deadline)
        await new Promise(resolve=>setTimeout(resolve,50));
      const attached=await staticPage.locator('#reading-b008 .vertical-frame u>.old-reference-label').evaluateAll(marks=>
        marks.map(m=>{
          const r=document.createRange();r.selectNodeContents(m);const b=r.getBoundingClientRect();
          r.setStart(m.nextSibling,0);r.setEnd(m.nextSibling,1);const g=r.getBoundingClientRect();
          const side=((b.left+b.right)-(g.left+g.right))/2;
          return document.fonts.status==='loaded'&&Math.abs(b.top-g.top)<1.1&&side>.75*g.height&&side<1.13*g.height;
        }));
      assert.deepEqual(attached,[true,true],'Static vertical circles must stay beside their opening glyphs');
    }finally{await staticPage.close();}
  }finally{await Promise.all(pages.map(p=>p.close()));}
}
module.exports.checkVerticalNotes=checkVerticalNotes;
