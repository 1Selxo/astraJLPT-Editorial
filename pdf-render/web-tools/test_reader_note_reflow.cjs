/* Per-line reader geometry. Run through test_reader_runtime.cjs --note-reflow-corpus. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {checkComponentInk}=require('./test_reader_components.cjs');
const families=['N5_07_2023','N4_1998','N5_workbook_2012','N5_12_2025','N3_1994',
  'N3_1991','N4_1991','N4_07_2024','N1_07_2010','N3_12_2025','N3_07_2025',
  'N1_1998','N1_07_2012','N1_2004','N1_12_2009','N1_1992','N2_1999',
  'N1_1999','N2_1994','N2_1996','N3_2001','N1_1995','N2_1995','N1_07_2017','N3_07_2017'];
const {inspectPaper,inspectOriginalNotes,inspectNarrowRows}=require('./test_reader_fit.cjs');
const focus=['N1_07_2013','N1_12_2024','N3_sample_2009','N5_07_2023','N1_1998','N1_2007','N4_1991','N4_2001','N4_12_2024','N3_12_2024','N5_12_2012','N1_07_2009','N1_1993','N1_1995','N1_1996','N1_1999','N1_sample_2009',
  'N2_07_2010','N2_07_2018','N2_07_2019','N2_07_2022','N2_12_2009','N2_12_2017',
  'N2_1994','N2_1996','N2_2003','N2_sample_2009','N2_workbook_2012',
  'N1_1994','N1_2004','N1_12_2018','N2_07_2012','N2_12_2024','N3_07_2010','N3_2008',
  'N3_12_2014','N4_1990','N4_1993','N4_2008','N4_workbook_2018','N5_12_2021','N5_workbook_2012'];

function measureReaderNotes(){
  const transform=getComputedStyle(document.querySelector('.paper')).transform;
  const zoom=transform==='none'?1:new DOMMatrixReadOnly(transform).a;
  const failures=[],counts={circles:0,headwords:0,definitions:0,literals:0,illustrations:0};
  const range=document.createRange(),unit=location.pathname.split('/').pop().replace('.html','');
  const skip='rt,rp,.sr-only,.visual-only,[aria-hidden=true]';
  const where=e=>e.closest('.source-block,.question')?.id;
  function textNodes(root,after){
    const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),out=[];
    if(after)w.currentNode=after;
    while(w.nextNode()){
      const n=w.currentNode;
      if(!n.data.trim()||n.parentElement.closest(skip))continue;
      out.push(n);if(after)break;
    }
    return out;
  }
  for(const port of document.querySelectorAll('.vertical-scroll')){
    const first=textNodes(port)[0];
    if(!first||port.scrollWidth<=port.clientWidth+1)continue;
    const glyph=firstGlyph(first),box=port.getBoundingClientRect();
    if(glyph.right>box.right+1||glyph.left<box.left-1)
      failures.push('vertical opening off screen '+where(port));
  }
  function firstGlyph(n){
    const i=n.data.search(/\S/u);
    range.setStart(n,i);range.setEnd(n,i+String.fromCodePoint(n.data.codePointAt(i)).length);
    return range.getBoundingClientRect();
  }
  for(const m of document.querySelectorAll('u .old-reference-label,u .passage-marker-text.reference-label')){
    const label=m.dataset.label||m.textContent;
    if(!/^[①-⑳]$/u.test(label))continue;
    counts.circles++;
    const u=m.closest('u'),n=textNodes(u)[0],g=firstGlyph(n);
    range.selectNodeContents(m);
    const b=m.classList.contains('old-reference-label')?range.getBoundingClientRect():m.getBoundingClientRect();
    // A longer reading can center the base inside the ruby. A marker on a
    // different line must never pass just because its x coordinate coincides.
    const em=parseFloat(getComputedStyle(n.parentElement).fontSize)*zoom;
    if(m.closest('.vertical-frame')&&m.classList.contains('old-reference-label')){
      // PDF page 26 places both ② marks beside 図, at its top. Use the
      // upright glyph's advance so paper zoom is included in the comparison.
      const side=((b.left+b.right)-(g.left+g.right))/2;
      if(Math.abs(b.top-g.top)>1.1||side<.75*g.height||side>1.13*g.height)
        failures.push(where(u)+' displaced vertical '+label);
    }else if(Math.abs(b.left-g.left)>.72*em||b.top<g.top||b.top>g.bottom+.65*em)
      failures.push(where(u)+' displaced '+label+' at '+n.data.trim().slice(0,8));
  }
  for(const l of document.querySelectorAll('.reading-notes .glossary-label')){
    const notes=l.closest('.reading-notes'),n=textNodes(notes,l)[0];
    if(!n){failures.push(where(l)+' missing headword');continue;}
    const b=l.getBoundingClientRect(),g=firstGlyph(n);
    const ruby=n.parentElement.closest('ruby')?.getBoundingClientRect(),left=ruby?.width?ruby.left:g.left;
    counts.headwords++;
    if(g.top>=b.bottom-1||g.bottom<=b.top+1)failures.push(where(l)+' isolated label '+l.dataset.number);
    else if(left-b.right>1.25&&n.data.trim()[0]!=='：')failures.push(where(l)+' extra space before '+n.data.slice(0,6));
  }
  function lines(el,em){
    const out=[];
    for(const n of textNodes(el)){
      range.selectNodeContents(n);
      for(const b of range.getClientRects()){
        if(!b.width||!b.height)continue;
        const y=(b.top+b.bottom)/2,line=out.find(v=>Math.abs(v.y-y)<em*.5);
        if(line){line.left=Math.min(b.left,line.left);line.right=Math.max(b.right,line.right);}
        else out.push({left:b.left,right:b.right,y});
      }
    }
    return out;
  }
  for(const row of document.querySelectorAll('.old-note-definition')){
    counts.definitions++;
    const parts=row.children.length===3?[...row.children].slice(1):row.children[1].children;
    const em=parseFloat(getComputedStyle(row).fontSize)*zoom;
    for(const part of parts){
      const ls=lines(part,em);
      if(ls.length>=3&&Math.max(...ls.map(v=>v.right-v.left))<1.65*em)
        failures.push(where(row)+' one-character definition column '+part.textContent.slice(0,12));
    }
    if(unit==='N1_1996'&&row.closest('.old-glossary-triplet')){
      const meaning=lines(parts[1],em),max=parts[1].textContent.includes('動物')?2:3;
      if(meaning.length>max)failures.push('illustrated definition uses '+meaning.length+' lines');
    }
  }
  for(const label of document.querySelectorAll('.literal-note-label')){
    counts.literals++;
    const nodes=textNodes(label),a=firstGlyph(nodes[0]);
    for(const n of nodes){
      range.selectNodeContents(n);
      if([...range.getClientRects()].some(r=>r.width&&Math.abs(r.top-a.top)>a.height*.6)){
        failures.push(where(label)+' split '+label.textContent);break;
      }
    }
  }
  // These are literal printed parentheticals, including one superscript.
  // Require the wrappers as well as checking their ink to catch a missing transformation.
  const samples={N2_12_2009:['reading-b008','（注1）'],N2_2003:['reading-b006','（注1）'],
    N2_1994:['reading-q012','（注5）'],N1_sample_2009:['reading-b003','（注2）'],
    N2_07_2010:['reading-b009','（注2）'],N2_07_2019:['reading-b007','（注1）'],
    N2_sample_2009:['reading-b001','（注2）'],N1_1999:['reading-b005','（注2）']};
  if(samples[unit]){
    const [id,literal]=samples[unit];
    if(![...document.querySelectorAll('#'+id+' .literal-note-label')].some(l=>l.textContent===literal))
      failures.push(id+' missing literal '+literal);
  }
  for(const group of document.querySelectorAll('.old-glossary-triplet,[data-historical-illustrated-notes],[data-historical-note-group],[data-historical-after-label-illustration]')){
    const box=group.getBoundingClientRect();
    for(const image of group.querySelectorAll('.source-image')){
      const b=image.getBoundingClientRect();counts.illustrations++;
      if(b.width<2||b.height<2||b.right>box.right+1||b.left<box.left-1)
        failures.push(where(group)+' illustration outside glossary or collapsed');
      for(const n of textNodes(group)){
        range.selectNodeContents(n);
        if([...range.getClientRects()].some(r=>Math.min(b.right,r.right)-Math.max(b.left,r.left)>6&&
            Math.min(b.bottom,r.bottom)-Math.max(b.top,r.top)>7)){
          failures.push(where(group)+' illustration overlaps '+n.data.slice(0,8));break;
        }
      }
    }
    if(group.matches('.old-glossary-triplet')&&document.body.dataset.spacing==='original'){
      const [third,fourth,fifth]=[...group.children].map(e=>e.getBoundingClientRect());
      if(Math.abs(third.left-fifth.left)>1||fourth.left<third.right-1||Math.abs(third.top-fourth.top)>1)
        failures.push('printed triplet columns or order changed');
    }
  }
  return {failures,counts};
}

// A circle can be on the correct line yet touch the next glyph by a few
// pixels. Isolate both layers without changing their layout or their fonts.
async function checkPrintedInk(page,unit,selected){
  // A same-anchor pair shares a word but has two independently painted
  // outlines. Test each against the other label and the following body.
  if(!selected){
    for(const mark of await page.locator('u:has(.shared-reference-note) :is(.old-reference-label,.shared-reference-note)').all()){
      const name=await mark.evaluate(el=>el.dataset.label||el.textContent);
      await checkLabelInk(page,unit,mark,name);
    }
  }
  const targets={N1_07_2009:[['reading-b003','①'],['reading-b004','③']],N1_1993:[['reading-b002','⑤'],['reading-b006','①']],
    N1_1995:[['reading-b001','③']],N2_1994:[['reading-b002','②'],['reading-b002','③']],
    N1_1998:[['reading-b001','⑥']],N1_2007:[['reading-b001','④']],N1_1999:[['reading-b008','②',0],['reading-b008','②',1]]};
  for(const [id,label,occurrence] of selected||targets[unit]||[]){
    const matches=page.locator('#'+id+' u[data-reference-label="'+label+'"] .old-reference-label');
    const mark=occurrence===undefined?matches:matches.nth(occurrence);
    await checkLabelInk(page,unit,mark,label);
  }
}
async function checkLabelInk(page,unit,mark,label,expectContact=false){
    const scroll=await mark.evaluate(async el=>{
      const port=el.closest('.vertical-scroll'),old=[scrollX,scrollY,port?.scrollLeft],r=document.createRange();
      if(port)el.scrollIntoView({block:'center',inline:'center',behavior:'instant'});
      r.selectNodeContents(el);
      const b=el.dataset.label?el.getBoundingClientRect():r.getBoundingClientRect();
      scrollTo({top:scrollY+b.top-156,behavior:'instant'});
      (el.querySelector('.circle-glyph')||el).setAttribute('data-ink-probe','');await new Promise(requestAnimationFrame);return old;
    });
    let style;
    try{
      const clip=await mark.evaluate(el=>{
        const r=document.createRange();r.selectNodeContents(el);const b=el.dataset.label?el.getBoundingClientRect():r.getBoundingClientRect();
        const x=Math.max(0,Math.floor(b.left)-1),y=Math.floor(b.top)-1;
        return {x,y,width:Math.min(innerWidth-x,Math.ceil(b.width)+2),height:Math.ceil(b.height)+2};
      });
      const shots=[];
      style=await page.addStyleTag({content:'[data-ink-probe]{visibility:hidden!important}'});
      for(const css of ['[data-ink-probe]{visibility:hidden!important}',
        '.paper *{visibility:hidden!important}.paper [data-ink-probe],.paper .old-reference-label:has([data-ink-probe]),.paper .circle-art:has([data-ink-probe]),.paper .circle-art :is(mask,mask image){visibility:visible!important}',
        '.paper *{visibility:hidden!important}']){
        await style.evaluate((el,value)=>{el.textContent=value;},css);
        shots.push((await page.screenshot({clip})).toString('base64'));
      }
      const shared=await page.evaluate(async shots=>{
        const [other,circle,blank]=await Promise.all(shots.map(async s=>{
          const img=new Image();img.src='data:image/png;base64,'+s;await img.decode();
          const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
          const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
          return ctx.getImageData(0,0,img.width,img.height).data;
        }));
        let count=0,painted=0,first=-1;
        for(let i=0;i<blank.length;i+=4){
          const visible=data=>[0,1,2].some(c=>Math.abs(data[i+c]-blank[i+c])>35);
          if(visible(circle)){painted++;if(visible(other)){count++;if(first<0)first=i/4;}}
        }
        return {count,painted,first};
      },shots);
      assert.ok(shared.painted>=8,unit+' missing label ink '+label);
      if(expectContact){
        assert.ok(shared.count>0,unit+' '+label+' unnecessary reserve at ordinary pitch');
        return;
      }
      if(shared.count&&process.env.ASTRA_INK_DIR){
        const key=await mark.evaluate(el=>[el.closest('.source-block,.question')?.id,innerWidth,document.body.dataset.spacing,
          document.querySelector('#text-size').value,document.body.dataset.rubi,el.dataset.label||el.textContent].join('-'));
        const file=process.env.ASTRA_INK_DIR+'/'+unit+'-'+key;
        shots.forEach((s,i)=>fs.writeFileSync(file+'-'+i+'.png',Buffer.from(s,'base64')));
        await style.evaluate(el=>{el.textContent='';});
        await page.screenshot({path:file+'.png',clip:{x:0,y:60,width:page.viewportSize().width,height:240}});
      }
      assert.equal(shared.count,0,unit+' '+label+' shared ink, first pixel at row '+Math.floor(shared.first/clip.width)+' of '+clip.height);
    }finally{
      if(style)await style.evaluate(el=>el.remove());
      await mark.evaluate((e,[x,y,left])=>{(e.querySelector('.circle-glyph')||e).removeAttribute('data-ink-probe');if(left!==undefined)e.closest('.vertical-scroll').scrollLeft=left;scrollTo(x,y);},scroll);
    }
}

// A full-width parenthesis has large side bearings. A rectangle intersection
// must trigger the isolated ink test, including the CSS-generated label.
async function checkPassageInk(page,unit,measure){
  const result=await page.evaluate(measure);
  for(const {id,index,name,proveReserve} of result.candidates){
    const mark=page.locator('#'+id+' .passage-marker>.passage-marker-text').nth(index);
    try{
      await checkLabelInk(page,unit,mark,name);
      if(proveReserve){
        const depth=await mark.evaluate(el=>{
          const slot=el.parentElement,old=slot.style.getPropertyValue('--marker-depth');
          slot.style.setProperty('--marker-depth','0px');return old;
        });
        try{await checkLabelInk(page,unit,mark,name,true);}
        finally{await mark.evaluate((el,depth)=>el.parentElement.style.setProperty('--marker-depth',depth),depth);}
      }
    }
    catch(e){result.failures.push(e.message);}
  }
  return result;
}

async function captureDesktop(page,unit,active){
  const dir=process.env.ASTRA_DESKTOP_DIR;
  if(!dir)return;
  fs.mkdirSync(dir,{recursive:true});
  const data=await page.evaluate(()=>{
    const blocks={};
    for(const block of document.querySelectorAll('.paper .source-block[id],.paper .question[id]')){
      const b=block.getBoundingClientRect();blocks[block.id]=[b.left,b.top+scrollY,b.width,b.height];
    }
    return {blocks,style:document.querySelector('.paper').style.cssText,scrollY,height:innerHeight};
  });
  assert.equal(data.scrollY,0,unit+' initial bookmark');
  assert.equal(data.height,1080);
  const mode=[active.spacing,active.rubi,String(active.automatic),String(active.autoZoom),String(active.text),active.zoom,data.style];
  await page.screenshot({path:dir+'/'+unit+'.png'});
  fs.writeFileSync(dir+'/'+unit+'.json',JSON.stringify({mode,data:data.blocks}));
}
async function checkReaderReflow(browser,units,{origin,route,passageLayout,setRubi,measurePassageNotes}){
  const failures=[],totals={};let configs=0,next=0,done=0;
  const report=process.env.ASTRA_AUDIT_FILE,engine=browser.browserType().name();
  if(report)fs.writeFileSync(report,'');
  const standard=[[1920,'standard','auto'],[1280,'original',100],[375,'standard','auto'],
    [320,'standard','auto'],[320,'compact','auto'],[320,'standard',200],[320,'compact',200]];
  const enlarged=[100,125,150,175,200].flatMap(text=>
    [[1280,'standard',text],[375,'standard',text],[320,'compact',text]]);
  for(const width of [650,651])enlarged.push([width,'standard',150],[width,'compact',200]);
  // Renew pages periodically to bound decoded artwork and font memory.
  async function worker(){
    let page,errors;
    try{
      for(let i=0;next<units.length;i++){
        const unit=units[next++];
        if(i%20===0){
          if(page){await page.close();assert.deepEqual(errors,[]);}
          page=await browser.newPage();errors=await route(page);
        }
        await page.goto(origin+'/papers/'+unit+'.html');
        await page.evaluate(async()=>{await Promise.all([document.fonts.ready,...[...document.querySelectorAll('.paper img')].map(i=>i.decode())]);});
        const sizes=[...(units===families?enlarged:standard)];
        if(unit==='N3_12_2024')sizes.push([768,'standard',200]);
        for(const [width,mode,text] of sizes){
          await passageLayout(page,width,mode,text,width===1920?1080:900);
          for(const rubi of ['show','hide']){
            await setRubi(page,rubi);
            const active=await page.evaluate(()=>{
              const value=s=>Number(document.querySelector(s).value);
              const pressed=s=>document.querySelector(s).getAttribute('aria-pressed')==='true';
              return {width:innerWidth,spacing:document.body.dataset.spacing,rubi:document.body.dataset.rubi,
                automatic:pressed('#auto-text'),text:value('#text-size'),zoom:value('#paper-zoom'),
                autoZoom:pressed('[data-zoom=auto]'),reference:pressed('[data-zoom=reference]'),
                line:value('#line-adjust'),block:value('#block-adjust')};
            });
            if(width===1920&&rubi==='show')await captureDesktop(page,unit,active);
            const result=await page.evaluate(measureReaderNotes),notes=await checkPassageInk(page,unit,measurePassageNotes);
            const [line,block]={standard:[90,75],compact:[80,50],original:[100,100]}[mode];
            if(active.width!==width||active.spacing!==mode||active.rubi!==rubi||active.line!==line||active.block!==block||
               active.automatic!==(text==='auto')||(text!=='auto'&&active.text!==text)||
               !(mode==='original'?active.reference:active.autoZoom))result.failures.push('controls '+JSON.stringify(active));
            const components=await checkComponentInk(page);
            result.failures.push(...components.failures);
            const edges=await page.evaluate(inspectPaper);
            result.failures.push(...edges.clipped.map(v=>'clipped '+JSON.stringify(v)),...edges.panels.map(v=>'outside notice '+v),...await page.evaluate(inspectOriginalNotes));
            if(edges.pan)result.failures.push('root overflow '+edges.pan+'px');
            if(width===320)result.failures.push(...await page.evaluate(inspectNarrowRows));
            if(width===320&&rubi==='show'){
              try{await checkPrintedInk(page,unit);}catch(e){result.failures.push(e.message);}
            }
            if(width===1280&&rubi==='show')
              for(const [k,v] of Object.entries(result.counts))totals[k]=(totals[k]||0)+v;
            const issues=[...new Set([...result.failures,...notes.failures])];
            if(report)fs.appendFileSync(report,JSON.stringify({engine,unit,width,mode,text,rubi,active,
              counts:{...result.counts,...notes.counts,...components.counts,ink:notes.candidates.length},issues})+'\n');
            for(const issue of issues){
              const message=[unit,width,mode,text,rubi,issue].join(' ');
              console.error(message);failures.push(message);
            }
            configs++;
          }
        }
        if(++done%25===0)console.log(done+' / '+units.length+' readers');
      }
      assert.deepEqual(errors,[]);
    }finally{if(page)await page.close();}
  }
  const workers=Number(process.env.ASTRA_REFLOW_WORKERS||2);
  assert.ok(Number.isInteger(workers)&&workers>=1&&workers<=8);
  await Promise.all(Array.from({length:Math.min(workers,units.length)},worker));
  console.log('Reader reflow:',units.length,'readers,',configs,'configurations',JSON.stringify(totals));
  assert.deepEqual(failures,[]);
}
module.exports={focus,families,checkReaderReflow,checkPrintedInk,checkPassageInk,checkLabelInk};
