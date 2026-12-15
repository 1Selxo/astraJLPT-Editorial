/* Real-browser checks for resizing, saved progress and timed practice.
 * Optional ASTRA_LAYOUT_BASELINE compares geometry with a local Git checkpoint.
 * Resources and browser storage are isolated from the user's browsing profile.
 */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const browsers=require('playwright'),engine=process.env.ASTRA_ENGINE||'chromium';
const root=path.resolve(__dirname,'../..'),site=path.join(root,'astraJLPT'),origin='http://runtime.test',prefix='astraJLPT:web:v1:';
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml'};
const cache=new Map(),baseline=process.env.ASTRA_LAYOUT_BASELINE;
function asset(name,reference){
  const revision=reference===true?baseline:reference;
  const key=String(revision)+':'+name;if(cache.has(key))return cache.get(key);
  const body=revision
    ?cp.execFileSync('git',['-c','safe.directory='+root.replaceAll('\\','/'),'show',revision+':astraJLPT/'+name],{cwd:root,maxBuffer:8e6,windowsHide:true})
    :fs.readFileSync(path.join(site,name));cache.set(key,body);return body;
}
async function route(page,reference=false){
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();const name=decodeURIComponent(u.pathname.slice(1));assert.ok(!name.includes('..'));await r.fulfill({body:asset(name,typeof reference==='function'?reference(name):reference),contentType:types[path.extname(name)]||'application/octet-stream'});});
  return errors;
}
async function settle(page){
  await page.evaluate(async()=>{await document.fonts.ready;for(let i=0;i<4;i++)await new Promise(r=>requestAnimationFrame(r));});
}
async function setRubi(page,mode){
  await page.locator('[name=rubi][value='+mode+']').evaluate(input=>input.click());
  await settle(page);
}
async function checkNumberedPassageHeadings(browser){
  const page=await browser.newPage(),errors=await route(page);
  try{
    await page.goto(origin+'/papers/N1_07_2013.html');
    for(const [width,mode] of [[1280,'original'],[390,'standard'],[390,'compact']]){
      await page.setViewportSize({width,height:844});
      await page.evaluate(mode=>{
        document.querySelector(mode==='original'?'#source-text':'#auto-text').click();
        document.querySelector('[data-zoom='+(mode==='original'?'reference':'auto')+']').click();
        document.querySelector('[name=spacing][value='+mode+']').click();
      },mode);
      await settle(page);
      for(const id of ['reading-b002','reading-b003']){
        const geometry=await page.locator('#'+id).evaluate(block=>{
          const heading=block.querySelector(':scope > .passage-label'),opening=heading.nextElementSibling;
          function firstGlyph(p){
            const range=document.createRange();range.setStart(p.firstChild,0);range.setEnd(p.firstChild,1);
            return range.getBoundingClientRect();
          }
          const number=firstGlyph(heading),body=firstGlyph(opening),style=getComputedStyle(opening);
          return {pitch:body.top-number.top,line:parseFloat(style.lineHeight),
            inset:body.left-block.getBoundingClientRect().left,indent:parseFloat(style.textIndent)};
        });
        assert.ok(Math.abs(geometry.pitch-geometry.line)<1,mode+' line after '+id);
        assert.ok(geometry.indent>0&&Math.abs(geometry.inset-geometry.indent)<1,mode+' opening indent '+id);
      }
    }
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
}
async function checkReaderLineEnds(browser){
  const page=await browser.newPage({viewport:{width:390,height:844}}),errors=await route(page);
  async function textSize(percent){
    await page.locator('#text-size').evaluate((input,value)=>{
      input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));
    },percent);
    await settle(page);
  }
  try{
    await page.goto(origin+'/papers/N3_07_2022.html');await settle(page);
    for(const width of [390,1280]){
      await page.setViewportSize({width,height:844});await settle(page);
      const gaps=await page.locator('#reading-q037 .money-option').evaluateAll(choices=>choices.map(choice=>{
        const amount=choice.children[3],yen=amount.nextElementSibling.firstChild,range=document.createRange();
        range.selectNodeContents(amount.firstElementChild);const end=range.getBoundingClientRect().right;
        range.setStart(yen,0);range.setEnd(yen,1);return range.getBoundingClientRect().left-end;
      }));
      assert.equal(gaps.length,4);assert.ok(gaps.every(gap=>gap>=-1),'Discount amounts must clear the yen glyph');
    }
    for(const [unit,block,mark,width,size] of [['N2_2004','reading-b003','②',390,null],['N2_2001','reading-b001','④',320,200]]){
      await page.setViewportSize({width,height:844});await page.goto(origin+'/papers/'+unit+'.html');
      if(size)await textSize(size);else await settle(page);
      const attached=await page.locator('#'+block+' u[data-reference-label="'+mark+'"]').evaluate(underline=>{
        const label=underline.querySelector('.old-reference-label'),walker=document.createTreeWalker(underline,NodeFilter.SHOW_TEXT);
        while(walker.nextNode()){
          const text=walker.currentNode;if(text.parentElement.closest('.visual-only')||!text.data.trim())continue;
          const range=document.createRange();range.setStart(text,0);range.setEnd(text,1);
          return Math.abs(range.getBoundingClientRect().left-label.getBoundingClientRect().left)<1;
        }
      });
      assert.ok(attached,'The reference must stay under the first character in '+unit);
    }
    await page.setViewportSize({width:390,height:844});
    await page.goto(origin+'/papers/N1_07_2010.html');await page.locator('#auto-text').evaluate(b=>b.click());await settle(page);
    for(const width of [390,1024]){
      await page.setViewportSize({width,height:844});
      if(width===1024)await textSize(275);
      for(const mode of ['show','hide']){
        await setRubi(page,mode);
        const gap=await page.locator('#vocab-b002 .star-worked-table').evaluate(table=>{
          const cells=table.rows[1].cells,range=document.createRange();
          range.selectNodeContents(cells[3]);const end=range.getBoundingClientRect().right;
          range.selectNodeContents(cells[4]);return range.getBoundingClientRect().left-end;
        });
        assert.ok(gap>=0,'Worked STAR choices 2 and 4 overlap at '+width+'px with rubi '+mode);
      }
    }
    await page.setViewportSize({width:320,height:844});
    await page.goto(origin+'/papers/N4_2000.html');await textSize(275);
    for(const mode of ['show','hide']){
      await setRubi(page,mode);
      const result=await page.evaluate(blankPunctuation,false);
      assert.ok(result.counts.underlined>0);assert.deepEqual(result.failures,[],'Enlarged question stems with rubi '+mode);
    }
    await page.goto(origin+'/papers/N2_12_2020.html');await textSize(200);
    for(const width of [390,768,390]){
      await page.setViewportSize({width,height:844});await settle(page);
      const note=page.locator('#reading-b006 [data-note-label="（注 4）"]');
      const fits=await note.evaluate(term=>{
        const label=term.querySelector('.annotation-label'),ink=label.getBoundingClientRect();
        const range=document.createRange(),line=term.closest('p').getBoundingClientRect();
        range.selectNodeContents(term.querySelector('.passage-marker-start').lastChild);const word=range.getBoundingClientRect();
        return ink.left>=line.left-1&&ink.right<=line.right+1&&ink.left<word.right&&ink.right>word.left;
      });
      assert.ok(fits,'Glossary note 4 must fit under its word at '+width+'px');
    }
    await page.goto(origin+'/papers/N2_07_2022.html');await textSize(150);await setRubi(page,'hide');
    const separate=await page.locator('#reading-b005 .annotation-label').evaluateAll(labels=>{
      const [first,second]=labels.slice(0,2).map(label=>label.getBoundingClientRect());
      return first.width>0&&second.width>0&&(first.bottom<=second.top||first.right<=second.left+.1);
    });
    assert.ok(separate,'Adjacent glossary notes must remain distinct near a line end');
    await page.goto(origin+'/papers/N2_07_2012.html');
    for(const [width,size,stacked] of [[320,275,true],[390,125,false],[320,300,true],[1280,100,false],[320,275,true]]){
      await page.setViewportSize({width,height:844});await textSize(size);
      for(const mode of ['show','hide']){
        await setRubi(page,mode);
        const notice=await page.locator('#reading-b012 .notice-label-row').evaluateAll(rows=>{
          const columns=rows.map(row=>{
            const [label,body]=[...row.children].map(e=>e.getBoundingClientRect());
            const box=row.getBoundingClientRect();
            return {stacked:body.top>=label.bottom-1,fits:body.width>0&&body.left>=box.left-1&&body.right<=box.right+1};
          });
          const term=rows[0].querySelector('.annotated-term'),range=document.createRange(),line=rows[0].getBoundingClientRect();
          const note=term.querySelector('.annotation-label').getBoundingClientRect();
          const fits=r=>r.width>0&&r.left>=line.left-1&&r.right<=line.right+1;
          const walker=document.createTreeWalker(term.querySelector('.annotation-base'),NodeFilter.SHOW_TEXT),letters=[];
          while(walker.nextNode())if(walker.currentNode.length&&!walker.currentNode.parentElement.closest('.annotation-label'))letters.push(walker.currentNode);
          const wordFits=letters.map(n=>n.data).join('')==='JR'&&letters.every(n=>{range.selectNodeContents(n);return fits(range.getBoundingClientRect());});
          return {columns,wordFits,noteFits:fits(note)};
        });
        const reason='July 2012 N2 travel-pass notice at '+width+'px, '+size+'% text, rubi '+mode;
        assert.equal(notice.columns.length,4);assert.ok(notice.columns.every(c=>c.fits&&c.stacked===stacked),reason);
        assert.ok(notice.wordFits&&notice.noteFits,reason+' JR and its note');
      }
    }
    await page.setViewportSize({width:1280,height:844});
    await page.goto(origin+'/papers/N3_07_2010.html');await textSize(100);
    await page.locator('[data-zoom=reference]').evaluate(button=>button.click());await settle(page);
    const printedWidths=await page.locator('.star-worked-table').evaluate(table=>{
      const cells=[...table.rows[0].cells].map(cell=>cell.getBoundingClientRect().width);
      const total=cells.reduce((sum,width)=>sum+width,0);
      return [...table.querySelectorAll('col')].every((col,i)=>Math.abs(cells[i]-total*parseFloat(col.style.width)/100)<.5);
    });
    assert.ok(printedWidths,'Reference-size A4 must keep the printed STAR column proportions');
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
}
async function checkPassageMarkersAndCredits(browser){
  const page=await browser.newPage({viewport:{width:430,height:844}}),errors=await route(page);
  const click=async selector=>{await page.locator(selector).evaluate(node=>node.click());await settle(page);};
  try{
    await page.goto(origin+'/papers/N1_workbook_2018.html');await settle(page);
    // Printed p. 20 uses one normal baseline after 要, even with its reading
    // above and （注2） below. The credit separates title, URL and attribution.
    for(const mode of ['standard','compact','original']){
      if(mode==='original'){
        await page.setViewportSize({width:1280,height:900});await click('#source-text');await click('[data-zoom=reference]');
      }
      await click('[name=spacing][value='+mode+']');
      const geometry=await page.evaluate(()=>{
        const range=document.createRange();
        function glyph(text,offset){
          range.setStart(text,offset);range.setEnd(text,offset+1);return range.getBoundingClientRect();
        }
        const note=document.querySelector('#reading-b007 [data-note-label="（注2）"]');
        const base=note.querySelector('.passage-marker-start').lastChild,first=glyph(base,0);
        const style=getComputedStyle(note.closest('p')),nextText=note.nextSibling;
        let next;
        for(let i=0;i<nextText.length;i++){
          const box=glyph(nextText,i);
          if(box.bottom>first.bottom+8){next=box;break;}
        }
        const ref=document.querySelector('#reading-b006 .reference-label[data-label="②"]');
        const underline=ref.closest('u'),preceding=underline.previousSibling;
        const end=glyph(preceding,preceding.length-1),start=glyph(ref.parentElement.nextSibling,0);
        const tail=glyph(underline.lastChild,underline.lastChild.length-1);
        const credit=document.querySelector('#reading-b007 [data-paragraph-role=citation]');
        const [title,online]=credit.querySelectorAll('.tex-latin'),url=credit.querySelector('[data-citation-url]');
        range.selectNodeContents(url.querySelector('.tex-latin'));
        const urlRects=[...range.getClientRects()].filter(box=>box.width>.1);
        const selection=window.getSelection();
        function copied(node){
          range.selectNodeContents(node);selection.removeAllRanges();selection.addRange(range);
          const text=selection.toString().replace(/\s/g,'');selection.removeAllRanges();return text;
        }
        return {pitch:parseFloat(style.lineHeight),measured:next.bottom-first.bottom,
          literal:note.textContent,copy:copied(note),rubyCopy:copied(note.querySelector('ruby')),
          bodyAlign:style.textAlign,attached:Math.abs(ref.getBoundingClientRect().left-start.left)<1,
          wraps:tail.top>start.top+8,joins:Math.abs(start.left-end.right)<1&&Math.abs(start.top-end.top)<1,
          wordSpace:online.getBoundingClientRect().left-title.getBoundingClientRect().right,
          em:parseFloat(style.fontSize),titleRight:credit.getBoundingClientRect().right-online.getBoundingClientRect().right,
          url:url.textContent,urlLines:new Set(urlRects.map(box=>Math.round(box.top))).size};
      });
      assert.equal(geometry.bodyAlign,'justify');assert.ok(geometry.attached);
      assert.ok(Math.abs(geometry.measured-geometry.pitch)<1,mode+' note pitch '+JSON.stringify(geometry));
      assert.equal(geometry.literal,'要かなめ（注2）');assert.equal(geometry.copy,geometry.rubyCopy+'（注2）');
      assert.equal(geometry.url,'<http://www.yomiuri.co.jp/column/science/20090513-OYT8T00319.htm>');
      assert.ok(geometry.wordSpace>0&&geometry.wordSpace<geometry.em*.65);
      assert.ok(Math.abs(geometry.titleRight)<1);
      if(mode==='original'){
        assert.ok(Math.abs(geometry.pitch-23.11*96/72)<.2);assert.equal(geometry.urlLines,1);
      }else{
        assert.ok(geometry.wraps&&geometry.joins,'The underlined sentence shares the preceding line on a phone');
        assert.ok(geometry.urlLines>1);
      }
    }
    await page.setViewportSize({width:320,height:844});await click('[data-zoom=auto]');
    await page.locator('#text-size').evaluate(node=>{node.value=200;node.dispatchEvent(new Event('input',{bubbles:true}));});
    await click('[name=spacing][value=compact]');
    for(const rubi of ['hide','show']){
      await setRubi(page,rubi);
      const fits=await page.locator('#reading-b007 [data-citation-url]').evaluate(url=>{
        const line=url.closest('[data-paragraph-role]').getBoundingClientRect(),range=document.createRange();
        range.selectNodeContents(url);return [...range.getClientRects()].every(box=>box.left>=line.left-1&&box.right<=line.right+1);
      });
      assert.ok(fits,'Enlarged source URL fits the column with rubi '+rubi);
      const pitch=await page.locator('#reading-b006 .reference-label[data-label="②"]').evaluate(mark=>{
        const range=document.createRange();range.selectNodeContents(mark.parentElement.nextSibling);
        const first=range.getBoundingClientRect();
        range.selectNodeContents(mark.closest('u').lastChild);
        const next=[...range.getClientRects()].find(r=>r.width&&r.top>first.top+5);
        return {actual:next.bottom-first.bottom,normal:parseFloat(getComputedStyle(mark.closest('p')).lineHeight)};
      });
      assert.ok(Math.abs(pitch.actual-pitch.normal)<1,'Enlarged ② above small っ with rubi '+rubi);
    }
    await page.setViewportSize({width:375,height:844});
    await page.goto(origin+'/papers/N3_set_2011_2012.html');await setRubi(page,'hide');
    const descent=await page.locator('#reading-b006 .reference-label[data-label="①"]').evaluate(mark=>
      parseFloat(mark.parentElement.style.getPropertyValue('--marker-depth'))||0);
    assert.ok(descent>0,'Enlarged ① clears the dakuten on が in 広い庭がある');
    await page.setViewportSize({width:430,height:844});
    await page.goto(origin+'/papers/N1_set_2011_2012.html');await click('#auto-text');
    for(const mode of ['standard','compact']){
      await click('[name=spacing][value='+mode+']');
      for(const rubi of ['show','hide','show']){
        await setRubi(page,rubi);
        const geometry=await page.locator('#reading-b007 [data-note-label="（注2）"]').evaluate(term=>{
          const label=term.querySelector('.annotation-label').getBoundingClientRect();
          const reading=term.nextElementSibling.querySelector('rt'),r=document.createRange();
          r.selectNodeContents(reading);const box=r.getBoundingClientRect(),font=getComputedStyle(reading);
          const canvas=document.createElement('canvas').getContext('2d');
          canvas.font=font.fontWeight+' '+font.fontSize+' '+font.fontFamily;
          const m=canvas.measureText(reading.textContent);
          return {visible:label.width>0,rubyVisible:box.width>0,reading:reading.textContent,
            intersects:box.left<label.right&&label.left<box.right,
            gap:box.top+(m.fontBoundingBoxAscent-m.actualBoundingBoxAscent)-label.bottom};
        });
        assert.ok(geometry.visible);assert.equal(geometry.rubyVisible,rubi==='show');
        assert.equal(geometry.reading,'いがた');
        if(rubi==='show'&&geometry.intersects)assert.ok(geometry.gap>=-.25,mode+' ruby clearance '+geometry.gap);
      }
    }
    await page.goto(origin+'/papers/N1_12_2013.html');await settle(page);
    const signature=await page.locator('#vocab-b001 [data-paragraph-role=signature]').evaluate(node=>{
      const r=document.createRange();r.selectNodeContents(node.previousSibling);
      const last=[...r.getClientRects()].at(-1);r.selectNodeContents(node);
      const text=r.getBoundingClientRect(),box=node.parentElement.getBoundingClientRect();
      return {ownLine:text.top>last.top+5,end:box.right-text.right,parent:getComputedStyle(node.parentElement).textAlign};
    });
    assert.ok(signature.ownLine&&Math.abs(signature.end)<1);assert.equal(signature.parent,'justify');
    await page.goto(origin+'/papers/N2_07_2018.html');
    for(const mode of ['standard','compact']){
      await click('[name=spacing][value='+mode+']');
      const {positions,pitch}=await page.locator('#reading-b002 .reading-notes').evaluate(notes=>{
        const positions=[...notes.querySelectorAll('.glossary-label')].map(label=>label.getBoundingClientRect().top);
        return {positions,pitch:parseFloat(getComputedStyle(notes).lineHeight)};
      });
      assert.equal(positions.length,4);
      for(let i=1;i<positions.length;i++){
        const gap=positions[i]-positions[i-1];
        assert.ok(gap>=pitch-1&&gap<pitch*1.5,mode+' glossary row '+(i+1)+' pitch '+gap);
      }
    }
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
  const staticPage=await browser.newPage({javaScriptEnabled:false,viewport:{width:430,height:844}});
  try{
    const errors=await route(staticPage);
    await staticPage.goto(origin+'/papers/N1_workbook_2018.html',{waitUntil:'networkidle'});
    // With scripting disabled Firefox exposes the loaded fonts but never
    // delivers a page-side promise callback. Poll the synchronous font state.
    const deadline=Date.now()+10000;
    while(await staticPage.evaluate(()=>document.fonts.status)!=='loaded'&&Date.now()<deadline){
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    const fit=await staticPage.locator('#reading-b007 .inline-note').evaluateAll(terms=>{
      return document.fonts.status==='loaded'&&terms.length===4&&terms.every(term=>{
        const label=term.querySelector('.annotation-label').getBoundingClientRect();
        const line=term.closest('p').getBoundingClientRect();
        return label.width>0&&label.left>=line.left-1&&label.right<=line.right+1;
      });
    });
    assert.ok(fit,'Printed notes must fit the column when JavaScript is disabled');
    for(const unit of ['N1_2000','N2_2000']){
      await staticPage.goto(origin+'/papers/'+unit+'.html',{waitUntil:'networkidle'});
      const sample=unit==='N1_2000'?['reading-b001','②']:['reading-b002','①'];
      const clear=await staticPage.locator('#'+sample[0]+' u[data-reference-label="'+sample[1]+'"] .annotation-label').evaluate(mark=>{
        const range=document.createRange(),box=mark.getBoundingClientRect();
        range.selectNodeContents(mark.closest('u').querySelector('.old-reference-label'));
        const circle=range.getBoundingClientRect();
        return box.top>=circle.bottom-.5||box.left>=circle.right-.5||box.right<=circle.left+.5;
      });
      assert.ok(clear,unit+' glossary note clears its circled reference without scripting');
    }
    assert.deepEqual(errors,[]);
  }finally{await staticPage.close();}
}
const {checkPassageInk}=require('./test_reader_note_reflow.cjs');
function measurePassageNotes(){
  const range=document.createRange(),canvas=document.createElement('canvas').getContext('2d');
  const transform=getComputedStyle(document.querySelector('.paper')).transform;
  const zoom=transform==='none'?1:new DOMMatrixReadOnly(transform).a;
  const failures=[],candidates=[],counts={notes:0,references:0,vertical:0,clearance:0};
  for(const term of document.querySelectorAll('[data-note-label]')){
    const vertical=Boolean(term.closest('.vertical-frame'));
    if(vertical)counts.vertical++;
    const label=term.querySelector('.annotation-label');
    if(!label||label.classList.contains('passage-marker-text')===vertical)failures.push('placement '+term.dataset.noteLabel);
  }
  for(const block of document.querySelectorAll('.source-block:has(.passage-marker)')){
    const markers=[...block.querySelectorAll('.passage-marker>.passage-marker-text')];
    const frames=[...block.querySelectorAll('.cloze-slot[data-cloze-label]>.visual-only')].map(el=>{
      const {top,bottom,left,right}=el.getBoundingClientRect();
      return {top,bottom,left,right,name:'blank '+el.parentElement.dataset.clozeLabel,frame:true};
    });
    if(frames.length)counts.noteFrames=(counts.noteFrames||0)+frames.length;
    const readings=[...block.querySelectorAll('rt')].filter(rt=>!rt.closest('.sr-only')).flatMap(rt=>{
      const font=getComputedStyle(rt);
      canvas.font=font.fontWeight+' '+font.fontSize+' '+font.fontFamily;
      const ink=canvas.measureText(rt.textContent);
      range.selectNodeContents(rt);
      return [...range.getClientRects()].filter(r=>r.width>0&&r.height>0).map(r=>({
        left:r.left,right:r.right,top:r.top+(ink.fontBoundingBoxAscent-ink.actualBoundingBoxAscent)*zoom,
        bottom:r.bottom-(ink.fontBoundingBoxDescent-ink.actualBoundingBoxDescent)*zoom,name:rt.textContent
      }));
    });
    const boxes=[];
    for(const label of markers){
      const slot=label.parentElement,box=label.getBoundingClientRect(),name=block.id+' '+label.dataset.label;
      if(label.matches('.annotation-label'))counts.notes++;else counts.references++;
      if(!box.width||!box.height){failures.push(name+' empty');continue;}
      const clearance=parseFloat(getComputedStyle(label).paddingBottom);
      if(clearance){
        counts.clearance++;
        if(box.bottom>slot.getBoundingClientRect().bottom+.5)failures.push(name+' lost explicit clearance');
      }
      for(const other of [...readings,...boxes,...frames]){
        const x=Math.min(box.right,other.right)-Math.max(box.left,other.left);
        const y=Math.min(box.bottom,other.bottom)-Math.max(box.top,other.top);
        if(other.frame?x>0&&y>-zoom:x>.35&&y>.35){
          candidates.push({id:block.id,index:markers.indexOf(label),name:name+' near '+other.name});
          break;
        }
      }
      boxes.push({left:box.left,top:box.top,right:box.right,bottom:box.bottom,name});
    }
  }
  function checkPitch(mark,wordStart){
    const anchor=mark.parentElement.nextSibling,paragraph=mark.closest('p');
    if(wordStart&&anchor.textContent!==wordStart)failures.push(mark.dataset.label+' wrong first character');
    range.selectNodeContents(anchor);
    const first=range.getBoundingClientRect(),pitch=parseFloat(getComputedStyle(paragraph).lineHeight)*zoom;
    if(Math.abs(mark.getBoundingClientRect().left-first.left)>1)failures.push(mark.dataset.label+' first glyph anchor');
    const walker=document.createTreeWalker(paragraph.parentElement,NodeFilter.SHOW_TEXT);
    walker.currentNode=anchor;
    while(walker.nextNode()){
      const node=walker.currentNode;
      if(node.parentElement.closest('.sr-only,rt,rp')||!node.data.trim())continue;
      range.selectNodeContents(node);
      const next=[...range.getClientRects()].find(r=>r.width&&r.bottom>first.bottom+pitch*.6);
      if(!next)continue;
      const distance=next.bottom-first.bottom;
      if(Math.abs(distance-pitch)>1){
        // A narrow wrap can put a reference directly over the next body
        // glyph. Prove the collision at ordinary pitch in a separate mask.
        const block=mark.closest('.source-block');
        if(innerWidth<=650&&distance>pitch&&mark.parentElement.style.getPropertyValue('--marker-depth')&&
           !parseFloat(getComputedStyle(mark).paddingBottom)){
          candidates.push({id:block.id,index:[...block.querySelectorAll('.passage-marker>.passage-marker-text')].indexOf(mark),
            name:mark.dataset.label,proveReserve:true});
        }else failures.push(mark.dataset.label+' changed line pitch');
      }
      return;
    }
    failures.push(mark.dataset.label+' missing next line');
  }
  const unit=location.pathname.split('/').pop();
  if(unit==='N1_2000.html'||unit==='N2_2000.html'){
    // Physical pp. 12 and 14 print one circle per underline. In N2 the
    // glossary anchor is three characters after the reference anchor.
    const [id,circles,ref,first,n,word]=unit==='N1_2000.html'?
      ['reading-b001','①②③④⑤','②','ラ','（注1）','ラ']:['reading-b002','①②','①','こ','（注3）','正'];
    const block=document.getElementById(id),marks=[...block.querySelectorAll('u .old-reference-label')];
    if(marks.map(m=>m.textContent).join('')!==circles)failures.push(id+' printed reference count or order');
    const circle=marks.find(m=>m.textContent===ref),u=circle.closest('u');
    const note=u.querySelector('.annotation-label[data-label="'+n+'"]');
    if(note?.parentElement.nextSibling?.textContent!==word)failures.push(id+' glossary note lost its first glyph');
    const walker=document.createTreeWalker(u,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){
      const node=walker.currentNode;
      if(!node.data.trim()||node.parentElement.closest('.visual-only,.sr-only,rt,rp'))continue;
      range.setStart(node,0);range.setEnd(node,1);const glyph=range.getBoundingClientRect();
      range.selectNodeContents(circle);const ink=range.getBoundingClientRect();
      if(node.data[0]!==first||Math.abs(glyph.left-ink.left)>1||ink.top<=glyph.top||ink.top>glyph.bottom+1)
        failures.push(id+' circled reference lost its first glyph');
      break;
    }
  }
  for(const note of document.querySelectorAll('u[data-reference-label] .inline-note .annotation-label,.shared-reference-note')){
    const slot=note.parentElement,anchor=slot.nextSibling,box=note.getBoundingClientRect();
    if(note.closest('[aria-hidden=true].old-reference-label')||anchor?.nodeType!==Node.TEXT_NODE||
      !anchor.textContent.trim())failures.push('glossary note on a decorative reference');
    for(const circle of note.closest('p').querySelectorAll('.old-reference-label')){
      range.selectNodeContents(circle);
      const c=range.getBoundingClientRect();
      if(Math.min(c.right,box.right)-Math.max(c.left,box.left)>.5&&
        Math.min(c.bottom,box.bottom)-Math.max(c.top,box.top)>.5)failures.push('glossary note over a circled reference');
    }
  }
  if(unit==='N3_07_2012.html'){
    const rows=document.querySelector('#reading-q033 .embedded-document-frame').children;
    if(rows.length!==7||!rows[0].textContent.endsWith('欠席の人'))failures.push('authored email lines');
    const [phone,fax]=[...rows].slice(-2);
    for(const column of [1,2]){
      const left=row=>{range.selectNodeContents(row.children[column]);return range.getBoundingClientRect().left;};
      if(Math.abs(left(phone)-left(fax))>.5)failures.push('unaligned email metadata column '+column);
    }
    if(document.body.dataset.spacing==='original'){
      const width=phone.children[2].getBoundingClientRect().left-phone.getBoundingClientRect().left;
      if(Math.abs(width-30.88*96/72)>1)failures.push('printed email metadata width '+width);
    }
  }
  if(unit==='N1_workbook_2018.html'){
    checkPitch(document.querySelector('#reading-b006 .reference-label[data-label="②"]'),'こ');
    checkPitch(document.querySelector('#reading-b006 [data-note-label="（注2）"] .annotation-label'),'気');
  }
  if(unit==='N1_2003.html'||unit==='N2_2003.html'){
    let first;
    for(const id of ['reading-b001','reading-b002','reading-b004']){
      const row=document.querySelector('#'+id+' .old-note-definition');
      if(!row){failures.push(id+' missing historical definition');continue;}
      const term=row.children[1].getBoundingClientRect(),label=row.children[0];
      range.selectNodeContents(label.querySelector('.old-note-parenthesis span'));
      const offset=term.left-range.getBoundingClientRect().left;
      first??=offset;
      if(Math.abs(offset-first)>.5)failures.push(id+' historical headword column');
      if(document.body.dataset.spacing==='original'&&Math.abs(offset-45.94*96/72)>1)
        failures.push(id+' printed historical headword offset '+offset);
    }
  }
  if(unit==='N1_12_2019.html'){
    for(const n of [4,5,6])checkPitch(document.querySelector('#reading-b008 [data-note-label="（注'+n+'）"] .annotation-label'));
  }
  return {counts,failures,candidates};
}
function measureWorkbookColumns(){
  const failures=[],range=document.createRange();
  // On printed pp. 12 and 29 the final entry starts one word space earlier.
  for(const [id,count] of [['vocab-b001',4],['reading-b011',5]]){
    const labels=[...document.querySelectorAll('#'+id+' .glossary-label')];
    assertColumns(labels,count,id);
  }
  for(const id of ['reading-b007','reading-b008']){
    const rows=[...document.querySelectorAll('#'+id+' .glossary-label')];
    if(rows.length!==(id==='reading-b007'?4:2))failures.push(id+' missing definition labels');
    const first=rows[0].getBoundingClientRect();
    let headColumn;
    for(const label of rows){
      const box=label.getBoundingClientRect(),head=label.nextElementSibling.nextSibling;
      if(head.nodeType===Node.TEXT_NODE){range.setStart(head,0);range.setEnd(head,1);}
      else range.selectNode(head); // Hidden rubi can leave a display:contents wrapper.
      const left=range.getBoundingClientRect().left;
      headColumn??=left;
      // Some engines round the first glyph's range to a device pixel.
      if(Math.abs(box.left-first.left)>.5||Math.abs(left-headColumn)>.5||Math.abs(left-box.right)>1)
        failures.push(id+' misaligned headword '+label.dataset.number);
    }
    // The published workbook has a 39.57 pt column on physical p. 21
    // and a 43.31 pt column (with its printed word space) on p. 24.
    const printedWidth=id==='reading-b007'?39.57:43.31;
    if(document.body.dataset.spacing==='original'&&Math.abs(first.width-printedWidth*96/72)>1)
      failures.push(id+' printed definition column '+first.width);
  }
  function assertColumns(labels,count,id){
    if(labels.length!==count){failures.push(id+' missing glossary rows');return;}
    const last=labels.at(-1).getBoundingClientRect();
    for(const [index,label] of labels.entries()){
      const box=label.getBoundingClientRect(),hasSpace=index<count-1;
      const padding=parseFloat(getComputedStyle(label).paddingInlineEnd);
      if(label.hasAttribute('data-word-gap')!==hasSpace||Math.abs(box.left-last.left)>.5||
        (hasSpace&&padding<=0)||Math.abs(box.width-last.width-padding)>.5)
        failures.push(id+' printed word space on row '+(index+1));
      if(document.body.dataset.spacing==='original'&&Math.abs(box.width-(hasSpace?43.32:39.58)*96/72)>1)
        failures.push(id+' printed glossary width '+box.width);
    }
  }
  return failures;
}
async function passageLayout(page,width,mode,text,height=900){
  await page.setViewportSize({width,height});
  await page.evaluate(({mode,text})=>{
    document.querySelector('[data-zoom='+(mode==='original'?'reference':'auto')+']').click();
    if(typeof text==='number'&&text!==100){const el=document.querySelector('#text-size');el.value=text;el.dispatchEvent(new Event('input',{bubbles:true}));}
    else document.querySelector(text==='auto'?'#auto-text':'#source-text').click();
    document.querySelector('[name=spacing][value='+mode+']').click();
  },{mode,text});
}
function measureDefinition(row){
  const label=row.firstElementChild;
  const [head,meaning]=row.children.length===3?[...row.children].slice(1):[...label.nextElementSibling.children];
  const range=document.createRange(),cs=getComputedStyle(row);
  function lines(element){
    const walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT),result=[];
    while(walker.nextNode()){
      const node=walker.currentNode;
      if(!node.data.trim()||node.parentElement.closest('rt,rp,.sr-only'))continue;
      range.selectNodeContents(node);
      for(const r of range.getClientRects()){
        if(!r.width||!r.height)continue;
        const prior=result.at(-1);
        const left=r.left-(node.parentElement.matches('.mixed-before')?parseFloat(getComputedStyle(node.parentElement).marginLeft):0);
        if(prior&&Math.abs(r.bottom-prior.bottom)<parseFloat(cs.lineHeight)/2)prior.left=Math.min(prior.left,left);
        else result.push({left,bottom:r.bottom});
      }
    }
    return result;
  }
  const probe=document.createElement('span');
  probe.style.lineHeight='max(1.5em,calc(var(--point) * var(--note-baseline-pt) * var(--line-preset) * var(--line-adjust)))';
  row.append(probe);const expected=parseFloat(getComputedStyle(probe).lineHeight);probe.remove();
  return {head:lines(head),meaning:lines(meaning),pitch:parseFloat(cs.lineHeight),expected};
}
async function checkGlossaryLayouts(browser){
  const page=await browser.newPage(),errors=await route(page);
  try{
    const references=['N1_2000','N2_2000','N2_1994','N2_2004','N2_2005'];
    for(const unit of [...references,'N1_2004','N2_2001','N1_1999','N2_1995','N1_workbook_2018']){
      await page.goto(origin+'/papers/'+unit+'.html');
      for(const [width,mode,text] of [[1280,'original',100],[375,'standard','auto'],[320,'compact',200],[1280,'original',100]]){
        await passageLayout(page,width,mode,text);
        for(const rubi of ['show','hide']){
          await setRubi(page,rubi);
          const context=[unit,width,mode,rubi].join(' ');
          if(references.includes(unit)){
            assert.deepEqual((await checkPassageInk(page,unit,measurePassageNotes)).failures,[],context);continue;
          }
          if(unit==='N1_workbook_2018'){
            assert.deepEqual(await page.evaluate(measureWorkbookColumns),[],context);continue;
          }
          const continuation=unit==='N1_1999',nextLine=unit==='N2_1995';
          const rows=continuation||nextLine?page.locator('[data-historical-definition-arrangement]'):
            page.locator(unit==='N1_2004'?'#reading-b001 .old-note-definition':'#reading-b008 .old-note-definition')
              .filter({hasText:unit==='N1_2004'?'外部から':'検証する'});
          assert.equal(await rows.count(),continuation?2:1,context);
          for(const row of await rows.all()){
            const {pitch,expected,head,meaning}=await row.evaluate(measureDefinition);
            assert.ok(Math.abs(pitch-expected)<.1,context+' line spacing');
            const below=meaning[0].bottom-head.at(-1).bottom>pitch/2;
            if(continuation){
              if(width===1280)assert.ok(!below&&meaning[0].left>head[0].left&&meaning.length>1,context+' first line');
              const wrapped=meaning.slice(below?0:1);
              assert.ok(wrapped.length&&wrapped.every(line=>Math.abs(line.left-head[0].left)<1),context+' continuation at term');
            }else if(nextLine||width===320||(unit==='N2_2001'&&width===375)){
              assert.ok(below&&Math.abs(meaning[0].left-head[0].left)<1,context+' meaning below headword');
              if(!nextLine)assert.ok(meaning.length<=(unit==='N1_2004'?4:3),context+' narrow definition');
            }else{
              assert.ok(!below&&meaning[0].left>head[0].left,context+' hanging columns');
              if(width===1280)assert.equal(meaning.length,1,context);
            }
          }
        }
        if(unit==='N1_2004'&&width===320){
          const row=page.locator('#reading-b001 .old-note-definition').filter({hasText:'外部から'});
          const compact=await row.evaluate(measureDefinition);
          await page.locator('#line-adjust').evaluate(el=>{el.value=150;el.dispatchEvent(new Event('input',{bubbles:true}));});
          await settle(page);
          const wide=await row.evaluate(measureDefinition);
          assert.ok(wide.pitch>compact.pitch&&Math.abs(wide.meaning[1].bottom-wide.meaning[0].bottom-wide.expected)<1,
            'Changing line spacing must change the actual baseline pitch in a standalone glossary');
        }
      }
    }
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
}
async function checkPassageNoteCorpus(browser,units){
  const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=await route(page);
  const totals={notes:0,references:0,vertical:0,clearance:0},failures=[];
  try{
    for(const unit of units){
      await page.goto(origin+'/papers/'+unit+'.html');
      for(const preset of ['original','standard','compact']){
        const desktop=preset==='original';
        await passageLayout(page,desktop?1280:430,preset,desktop?100:'auto',desktop?900:844);
        for(const rubi of ['show','hide']){
          await setRubi(page,rubi);
          const {counts,failures:found}=await checkPassageInk(page,unit,measurePassageNotes);
          if(unit==='N1_workbook_2018')found.push(...await page.evaluate(measureWorkbookColumns));
          if(preset==='original'&&rubi==='show'){
            for(const key of Object.keys(totals))totals[key]+=counts[key];
          }
          for(const issue of found)failures.push(unit+' '+preset+' '+rubi+' '+issue);
        }
      }
    }
    console.log('Passage corpus',units.length,'readers in six configurations',totals);
    assert.deepEqual(errors,[]);assert.deepEqual(failures,[]);
    return totals;
  }finally{await page.close();}
}
async function checkPrintedColumns(browser){
  const page=await browser.newPage({viewport:{width:320,height:844}}),errors=await route(page);
  try{
    // Measure the printed characters themselves. A grid can fit its frame while its text is clipped.
    const samples=[
      ['N3_07_2022','#reading-q037 .money-option',4],
      ['N3_12_2023','#reading-b003 .document-metadata-row .literal-identifier',1],
      ['N2_2008','#reading-b002 .old-note-definition:last-of-type',1],
      ['N1_07_2014','#reading-b012 .notice-inline-list>span',4],
      ['N1_1991','#vocab-q002 .option-text',4],
      ['N4_2003','#vocab-b001 .old-example-target .example-options>span',4],
      ['N1_07_2017','#vocab-q030 .context-blank',1],
      ['N1_07_2009','#reading-q003 .sequence-arrow',8]
    ];
    for(const [unit,selector,count] of samples){
      await page.goto(origin+'/papers/'+unit+'.html');
      for(const auto of [true,false]){
        if(auto)await page.locator('#auto-text').evaluate(b=>b.click());
        else await page.locator('#text-size').evaluate(el=>{el.value=200;el.dispatchEvent(new Event('input',{bubbles:true}));});
        await settle(page);
        const visible=await page.locator(selector).evaluateAll(nodes=>nodes.map(node=>{
          const frame=node.closest('.paper').getBoundingClientRect(),range=document.createRange();
          const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
          while(walker.nextNode()){
            const text=walker.currentNode;if(!text.data.trim()||text.parentElement.closest('.sr-only'))continue;
            range.selectNodeContents(text);
            if([...range.getClientRects()].some(r=>r.width&&(r.left<frame.left-1||r.right>frame.right+1)))return false;
          }
          return true;
        }));
        assert.equal(visible.length,count,unit);assert.ok(visible.every(Boolean),unit+' clipped at '+(auto?'Auto':'200%'));
      }
    }
    await page.setViewportSize({width:1280,height:844});
    for(const [unit,selector] of [['N2_2008','.old-note-definition'],['N3_12_2021','.document-metadata-row']]){
      await page.goto(origin+'/papers/'+unit+'.html');await page.locator('#auto-text').evaluate(b=>b.click());await settle(page);
      assert.ok(await page.locator(selector).count());
      assert.equal(await page.locator(selector+'.wide-word-column').count(),0,'Fitting desktop columns in '+unit);
    }
    await page.goto(origin+'/papers/N2_07_2018.html');await page.locator('#auto-text').evaluate(b=>b.click());
    const timetable=page.locator('#reading-b011 .notice-time-grid');
    const times=['①11:40～12:30','②14:00～14:50','③15:00～15:50','④16:00～16:50','⑤17:00～17:50','⑥18:00～18:50'];
    for(const width of [390,1280,320]){
      await page.setViewportSize({width,height:844});await settle(page);
      const {slots,copied}=await timetable.evaluate(grid=>{
        const range=document.createRange(),selection=window.getSelection();
        range.selectNodeContents(grid);selection.removeAllRanges();selection.addRange(range);
        const copied=selection.toString().replace(/\s/g,'');selection.removeAllRanges();
        const slots=[...grid.children].map(cell=>{
          range.selectNodeContents(cell);
          return {text:cell.textContent,...range.getBoundingClientRect().toJSON()};
        });
        return {slots,copied};
      });
      assert.deepEqual(slots.map(slot=>slot.text),times);
      assert.equal(copied,times.join(''),'Copied timetable at '+width);
      assert.deepEqual((await timetable.ariaSnapshot()).match(/[①-⑥]/g),times.map(time=>time[0]),'Spoken timetable at '+width);
      if(width===1280){
        for(let row=0;row<3;row++){
          const left=slots[row],right=slots[row+3];
          assert.ok(right.left>=left.right&&Math.abs(right.top-left.top)<1,'Printed timetable row '+(row+1));
          if(row)assert.ok(slots[row-1].top<left.top);
        }
      }else assert.ok(slots.slice(1).every((slot,i)=>slots[i].top<slot.top),'Phone timetable reading order');
    }
    const edges=[
      ['N2_12_2015','#reading-b011 td div>span:has(>[data-japanese-label-colon])',4],
      ['N3_07_2010','#reading-b009 th>span',11],
      ['N1_1995','#reading-q016 .old-option-header>span:last-child,#reading-q016 .old-table-values>span:last-child',5],
      ['N1_1996','#reading-q020 .old-option-header>span:last-child,#reading-q020 .old-table-values>span:last-child',5],
      ['N2_1996','#reading-q010 .option-text>.visual-only>span:last-child',4]
    ];
    for(const [unit,selector,count] of edges){
      await page.goto(origin+'/papers/'+unit+'.html');
      await page.locator('#auto-text').evaluate(b=>b.click());
      for(const width of [320,768]){
        await page.setViewportSize({width,height:844});await settle(page);
        const fits=await page.locator(selector).evaluateAll(nodes=>nodes.map(node=>{
          const cell=node.closest('td,th'),bounds=(cell||node.closest('.paper-frame')).getBoundingClientRect();
          const inside=r=>r.left>=bounds.left-1&&r.right<=bounds.right+1;
          if(!cell)return inside(node.getBoundingClientRect());
          const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT),range=document.createRange();
          let firstTop;
          while(walker.nextNode()){
            const text=walker.currentNode;if(!text.data.trim()||text.parentElement.closest('.sr-only'))continue;
            range.selectNodeContents(text);
            for(const rect of range.getClientRects()){
              firstTop??=rect.top;
              if(!inside(rect)||Math.abs(rect.top-firstTop)>1)return false;
            }
          }
          return true;
        }));
        assert.equal(fits.length,count,unit);assert.ok(fits.every(Boolean),unit+' table edge at '+width);
      }
    }
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
}
async function checkExampleBubbles(browser){
  const page=await browser.newPage({viewport:{width:390,height:844}});
  try{
    await route(page);
    for(const rubi of ['show','hide']){
      for(const unit of ['N4_workbook_2012','N5_workbook_2012','N3_1996','N4_1996']){
        await page.goto(origin+'/papers/'+unit+'.html');await setRubi(page,rubi);
        const offsets=await page.locator('.example-answer-table:has(.answer-example-label)').evaluateAll(tables=>
          tables.map(table=>{
            const row=table.getBoundingClientRect(),line=table.closest('.example-answer-line');
            const label=table.querySelector('.answer-example-label');
            const tall=label.dataset.labelScript==='kana'&&parseFloat(getComputedStyle(label).getPropertyValue('--example-answer-baseline-pt'))>=26;
            const groupShift=tall?parseFloat(line.style.getPropertyValue('--row-center'))||0:0;
            return [...table.querySelectorAll('.answer-bubble')].map(bubble=>{
              const rect=bubble.getBoundingClientRect();
              if(rect.top<row.top||rect.bottom>row.bottom||Math.abs(groupShift)>rect.height*.15)return Infinity;
              return rect.y+rect.height/2-(row.y+row.height/2)-groupShift;
            });
          }));
        assert.ok(offsets.length>0&&offsets.every(row=>row.length===4&&row.every(d=>Math.abs(d)<0.1)),
          'Four vertically centered example bubbles in '+rubi+'/'+unit);
      }
    }
  }finally{await page.close();}
}
async function checkMobileExamples(browser){
  const page=await browser.newPage({viewport:{width:390,height:844}});
  try{
    await route(page);
    await page.goto(origin+'/papers/N1_1996.html');await settle(page);
    const list=page.getByRole('list').filter({hasText:'飽和'});
    assert.equal(await list.getByRole('listitem').count(),4);
    const markers=await list.locator('li').first().evaluate(li=>[
      getComputedStyle(li).listStyleType,getComputedStyle(li,'::before').content
    ]);
    assert.deepEqual(markers,['none','counter(list-item)']);
    for(const [unit,first,vertical,short] of [['N4_workbook_2012','vocab-b060','vocab-b063','vocab-b065'],['N4_2000','vocab-b013','vocab-b014','reading-b005']]){
      await page.goto(origin+'/papers/'+unit+'.html');
      for(const width of [320,390,1280]){
        await page.setViewportSize({width,height:844});await settle(page);
        const columns=id=>page.locator('#'+id+' ol').evaluate(grid=>getComputedStyle(grid).gridTemplateColumns.split(/\s+/).length);
        assert.equal(await columns(vertical),1);
        if(width===1280)assert.equal(await columns(short),4);
        else assert.ok(await columns(first)<=2,unit+' example must fit at '+width);
      }
    }
    await page.setViewportSize({width:390,height:844});
    await page.goto(origin+'/papers/N4_07_2023.html');await settle(page);
    const gap=await page.locator('#reading-q012 .context-blank').evaluate(blank=>{
      const marks=blank.lastChild;
      if(marks.nodeType!==Node.TEXT_NODE||marks.data!=='。｣')return Infinity;
      const range=document.createRange();
      range.selectNodeContents(blank.querySelector('.blank-close').firstChild);
      const close=range.getBoundingClientRect();
      range.selectNodeContents(marks);
      return Math.abs(range.getBoundingClientRect().top-close.top)/close.height;
    });
    assert.ok(gap<.5,'The closing punctuation must share the line with the answer blank');
  }finally{await page.close();}
}
function blankPunctuation(bindReference){
  const marks=/^[、。，．,.！？!?：:；;）)\]］｝」』｣】〉》〕〗〙〛]+/,range=document.createRange();
  const failures=[],counts={numbered:0,underlined:0,heading:0};
  const paperFrame=document.querySelector('.paper-frame')?.getBoundingClientRect();
  for(const slot of document.querySelectorAll('.cloze-slot,.answer-slot,.star-slot,.old-bound-answer-line')){
    let end=slot,lastSlot;
    while(!end.nextSibling&&end.parentElement.matches('b,strong,u,em,i,span')&&
        (end.parentElement.childNodes.length===1||end.parentElement.hasAttribute('data-kept-star-cluster'))){
      if(end.parentElement.hasAttribute('data-kept-star-cluster'))lastSlot=end;
      end=end.parentElement;
    }
    let tail=end.nextSibling;
    while(tail?.matches?.('[data-blank-padding="ascii"],.sr-only')&&!tail.textContent.trim())tail=tail.nextSibling;
    const mark=tail?.nodeValue?.match(marks);
    if(!mark)continue;
    const group=end.closest('.cloze-punctuation');
    if(bindReference){
      if(group)continue;
      const after=tail.splitText(mark[0].length),wrapper=document.createElement('span');
      const anchor=lastSlot||end;
      wrapper.className='cloze-punctuation';anchor.before(wrapper);wrapper.append(anchor);
      const boundary=lastSlot?end:wrapper;
      while(boundary.nextSibling!==after)wrapper.append(boundary.nextSibling);
      continue;
    }
    const kind=slot.hasAttribute('data-cloze-label')?'numbered':slot.matches('.old-heading-range')?'heading':'underlined';
    counts[kind]++;
    range.setStart(tail,0);range.setEnd(tail,mark[0].length);
    const punctuation=range.getBoundingClientRect();
    const frame=(slot.querySelector(':scope.cloze-slot > .visual-only')||slot).getBoundingClientRect();
    if(!group?.contains(tail)||group.querySelectorAll('.answer-slot,.star-slot').length>1||
        (paperFrame&&slot.closest('.dialogue-utterance,.question-content')&&punctuation.right>paperFrame.right+1)||
        Math.min(punctuation.bottom,frame.bottom)<=Math.max(punctuation.top,frame.top))
      failures.push([slot.closest('[id]')?.id,slot.dataset.clozeLabel||kind,mark[0]]);
  }
  return {counts,failures};
}
async function checkClozePunctuation(browser, units){
  const page=await browser.newPage(),errors=await route(page);
  const totals={numbered:0,underlined:0,heading:0};let papers=0;
  try{
    for(const unit of units){
      await page.goto(origin+'/papers/'+unit+'.html');
      const hasDialogue=await page.locator('.dialogue-utterance .cloze-punctuation').count()>0;
      for(const width of (hasDialogue?[320,390,1280]:[390,1280])){
        await page.setViewportSize({width,height:900});
        if(width===320)await page.locator('#text-size').evaluate(input=>{
          input.value=175;input.dispatchEvent(new Event('input',{bubbles:true}));
        });
        if(hasDialogue&&width===390)await page.locator('#auto-text').evaluate(button=>button.click());
        for(const rubi of ['show','hide']){
          await setRubi(page,rubi);
          const result=await page.evaluate(blankPunctuation,false);
          assert.deepEqual(result.failures,[],unit+' at '+width+'px with rubi '+rubi);
          if(width===390&&rubi==='show'){
            for(const kind in totals)totals[kind]+=result.counts[kind];
            if(Object.values(result.counts).some(Boolean))papers++;
          }
        }
      }
    }
    assert.ok(totals.numbered>0&&totals.underlined>0);assert.deepEqual(errors,[]);
    console.log('PASS punctuation '+JSON.stringify(totals)+' in '+papers+' papers with rubi shown and hidden, including enlarged dialogue at 320px');
  }finally{await page.close();}
}
async function checkStarPunctuation(browser){
  const page=await browser.newPage({viewport:{width:320,height:844}}),errors=await route(page);
  let groups=0;
  try{
    for(const unit of ['N2_07_2016','N2_12_2013','N2_12_2014','N3_07_2012','N3_07_2015','N3_07_2017','N3_12_2011','N3_12_2015']){
      await page.goto(origin+'/papers/'+unit+'.html');
      for(const rubi of ['show','hide']){
        await setRubi(page,rubi);
        const checked=await page.locator('[data-kept-star-cluster] > .cloze-punctuation').evaluateAll(wrappers=>
          wrappers.map(wrapper=>{
            const cluster=wrapper.parentElement,slots=[...cluster.querySelectorAll('.answer-slot,.star-slot')];
            const parent=cluster.closest('.question-content').getBoundingClientRect(),last=slots.at(-1).getBoundingClientRect();
            const range=document.createRange();range.selectNodeContents(wrapper.lastChild);
            const mark=range.getBoundingClientRect();
            return slots.length===4&&wrapper.contains(slots.at(-1))&&wrapper.querySelectorAll('.answer-slot,.star-slot').length===1
              &&slots.every(slot=>{const box=slot.getBoundingClientRect();return box.left>=parent.left-1&&box.right<=parent.right+1;})
              &&mark.right<=parent.right+1&&Math.min(last.bottom,mark.bottom)>Math.max(last.top,mark.top);
          }));
        assert.ok(checked.length&&checked.every(Boolean),unit+' STAR groups at 320px with rubi '+rubi);
        if(rubi==='show')groups+=checked.length;
      }
    }
    assert.equal(groups,9);assert.deepEqual(errors,[]);
  }finally{await page.close();}
}
async function checkReviewPunctuation(browser){
  const page=await browser.newPage(),errors=await route(page);
  let count=0;
  try{
    for(const name of fs.readdirSync(path.join(site,'reviews'))){
      if(!name.endsWith('.html')||!asset('reviews/'+name,false).includes('cloze-punctuation'))continue;
      await page.goto(origin+'/reviews/'+name);
      await page.locator('details.review-context').evaluateAll(rows=>rows.forEach(row=>row.open=true));
      for(const width of [390,1280]){
        await page.setViewportSize({width,height:900});await settle(page);
        const result=await page.evaluate(blankPunctuation,false);
        assert.deepEqual(result.failures,[],name+' review at '+width+'px');
        if(width===390)count+=Object.values(result.counts).reduce((sum,n)=>sum+n,0);
      }
    }
    assert.ok(count>0);assert.deepEqual(errors,[]);console.log('PASS '+count+' review-preview blanks at both widths');
  }finally{await page.close();}
}
async function checkWidePassageFrame(browser){
  for(const javaScriptEnabled of [true,false]){
    const context=await browser.newContext({javaScriptEnabled});
    try{
      const page=await context.newPage(),errors=await route(page);
      await page.goto(origin+'/papers/N3_12_2023.html');
      for(const width of [430,700,850,1280]){
        await page.setViewportSize({width,height:850});
        if(javaScriptEnabled)await settle(page);
        const {left,right,expected}=await page.locator('#reading-b002 .section-box').evaluate(frame=>{
          const paper=frame.closest('.paper'),sheet=paper.getBoundingClientRect();
          const column=frame.parentElement.getBoundingClientRect(),box=frame.getBoundingClientRect();
          const scale=sheet.width/parseFloat(getComputedStyle(paper).width);
          const gutter=Math.min(column.left-sheet.left,sheet.right-column.right);
          return {left:column.left-box.left,right:box.right-column.right,
            expected:Math.min(column.width*.025,Math.max(0,gutter-2*scale))};
        });
        assert.ok(Math.abs(left-expected)<.15&&Math.abs(right-expected)<.15,
          'Centered 105% passage fits the paper at '+width+'px, scripting '+javaScriptEnabled);
      }
      assert.deepEqual(errors,[]);
    }finally{await context.close();}
  }
}
async function checkClozeAlignment(browser){
  const page=await browser.newPage({viewport:{width:390,height:844}}),errors=await route(page);
  const slot=page.locator('#reading-b001 [data-cloze-display="20"]');
  const state=()=>slot.evaluate(el=>{
    const frame=el.querySelector('.visual-only').getBoundingClientRect(),outer=el.getBoundingClientRect();
    const rt=[...el.closest('p').querySelectorAll('ruby')].find(r=>r.firstChild.textContent==='屋').querySelector('rt');
    const range=document.createRange();range.selectNodeContents(rt);const r=range.getBoundingClientRect();
    const canvas=document.createElement('canvas').getContext('2d'),style=getComputedStyle(rt);
    canvas.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
    const ink=canvas.measureText(rt.textContent),paper=el.closest('.paper');
    const zoom=paper.getBoundingClientRect().width/parseFloat(getComputedStyle(paper).width);
    return {touchesX:r.left<frame.right&&r.right>frame.left,followingLine:r.bottom>frame.bottom,
      gap:(r.top-frame.bottom)/zoom+ink.fontBoundingBoxAscent-ink.actualBoundingBoxAscent,
      adjusted:el.style.getPropertyValue('--cloze-below'),heightRatio:frame.height/outer.height,
      bottomInset:(outer.bottom-frame.bottom)/outer.height};
  });
  try{
    await page.goto(origin+'/papers/N4_12_2024.html');
    for(const width of [390,430]){
      await page.setViewportSize({width,height:844});await settle(page);
      for(const spacing of ['standard','compact','original']){
        await page.locator('[name=spacing][value='+spacing+']').evaluate(el=>el.click());await settle(page);
        const a=await state();
        if(a.touchesX&&a.followingLine)assert.ok(a.gap>=-.1,'Box 20 clears the reading over 屋 at '+width+' / '+spacing);
      }
      const shown=await state();await setRubi(page,'hide');
      assert.equal((await state()).adjusted,'','Hiding the reading releases its clearance');
      await setRubi(page,'show');
      assert.equal((await state()).adjusted,shown.adjusted,'Repeated reflow must not accumulate clearance');
    }
    await page.locator('#source-text').evaluate(el=>el.click());
    await page.locator('[data-zoom=reference]').evaluate(el=>el.click());await settle(page);
    const fixed=await state();
    assert.equal(fixed.adjusted,'','Fixed-size Original PDF spacing keeps the native strut');
    assert.ok(Math.abs(fixed.heightRatio-19.12/18.5)<.003);
    assert.ok(Math.abs(fixed.bottomInset-(5.675-4.69)/18.5)<.003);
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
}
// These blocks changed geometry in the published indentation, example, and
// printed-document fixes through 339151ac. Every other node uses the stable sheet.
const approvedSpacing={
  N1_1999:[
    'vocab-b010','vocab-b011','vocab-b012', // worked answer rows
    'vocab-q057','vocab-q059','vocab-q060','reading-q007','reading-q009','reading-q019', // hanging options
    'reading-b001','reading-b003','reading-b004','reading-b007' // passage indents, notes and table
  ],
  N3_07_2012:[
    'vocab-q031','vocab-q035','reading-q025', // wrapped choices
    'reading-b001','reading-b010' // cloze passage and worked STAR example
  ],
  N5_sample_2009:[
    'vocab-q006','vocab-b002','vocab-b004', // illustrated stem, STAR example and cloze passage
    'reading-b004','reading-b005','reading-b006' // travel notice and train/bus schedules
  ]
};
async function geometry(page, beforeClozeCalibration=false, spacingBlocks=[]){return page.evaluate(({legacy,spacingBlocks})=>{
  const paper=document.querySelector('.paper');
  const fixed=paper.dataset.layout==='fixed'&&document.querySelector('#text-size').value==='100'&&document.querySelector('#line-adjust').value==='100';
  let override;
  if(legacy&&!fixed&&paper.querySelector('.cloze-slot[style*="--cloze-"]')){
    // A pre-calibration reference has no collision clearance. Compare the same
    // paragraph struts, leaving the normal tolerance on every coordinate.
    override=document.createElement('style');
    override.textContent='.cloze-slot[style*="--cloze-"]{--cloze-above:0px!important;--cloze-below:0px!important}';
    document.head.append(override);
  }
  try{
    const p=paper.getBoundingClientRect();
    const rect=e=>{const r=e.getBoundingClientRect();return [r.left-p.left,r.top-p.top,r.width,r.height];};
    let selector='.question,.section-heading,table[data-column-weights],.options-grid,.annotated-term,.example-options,.example-native-options,.example-source-options';
    // The recycling rates and the two sample schedules predate their column
    // weights. Identify the same tables on both sheets, including their cells.
    const unit=location.pathname.split('/').pop().replace(/\.html$/,'');
    const tableBlocks={N1_1999:['reading-b007'],N5_sample_2009:['reading-b005','reading-b006']}[unit]||[];
    const tables=tableBlocks.map(id=>{
      const target='#'+id+' table.source-table',matches=paper.querySelectorAll(target);
      if(matches.length!==1)throw new Error('Expected one source table in '+unit+'/'+id);
      selector+=','+target;
      return [id,[...matches[0].rows].map(row=>[...row.cells].map(cell=>cell.textContent.trim()))];
    });
    const nodes=[...paper.querySelectorAll(selector)];
    const blocks=[...paper.querySelectorAll('.exam-section > [id]')].filter(n=>spacingBlocks.includes(n.id));
    if(blocks.length!==spacingBlocks.length)throw new Error('Missing spacing reference in '+unit);
    const regions=nodes.map(n=>{
      const block=blocks.findLast(b=>b===n||(b.compareDocumentPosition(n)&Node.DOCUMENT_POSITION_FOLLOWING));
      return block?{id:block.id,inside:block.contains(n)}:null;
    });
    const labels=nodes.map(n=>n.closest('.question,.source-block,.exam-section').id+'/'+n.tagName+'.'+n.classList[0]);
    return {paper:[p.width,p.height],nodes:nodes.map(rect),labels,tables,regions,blocks:blocks.map(b=>[b.id,rect(b)])};
  }finally{override?.remove();}
},{legacy:beforeClozeCalibration,spacingBlocks});}
async function checkClozeZoomReload(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3}),errors=await route(page);
  const frames=()=>page.locator('.cloze-slot[data-cloze-label]').evaluateAll(slots=>{
    const paper=document.querySelector('.paper').getBoundingClientRect();
    return slots.map(slot=>{
      const box=slot.querySelector('.visual-only').getBoundingClientRect();
      return [slot.dataset.clozeLabel,box.left-paper.left,box.top-paper.top,box.width,box.height,
        slot.style.getPropertyValue('--cloze-above'),slot.style.getPropertyValue('--cloze-below')];
    });
  });
  try{
    await page.goto(origin+'/papers/N3_12_2023.html');await settle(page);
    for(const zoom of [25,71,25]){
      await page.locator('#paper-zoom').evaluate((input,value)=>{
        input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));
      },zoom);
      await settle(page);
      const interactive=await geometry(page),liveFrames=await frames();
      await page.reload();await settle(page);
      assert.equal(await page.locator('#paper-zoom').inputValue(),String(zoom));
      assert.ok(liveFrames.length>0,'The zoom sample contains cloze frames');
      assert.deepEqual(await frames(),liveFrames,'Cloze frame coordinates and clearance at '+zoom+'%');
      compare(interactive,await geometry(page),'Cloze spacing before and after reloading at '+zoom+'%');
    }
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
}
async function bindReferencePunctuation(page){
  // Compare the archived sheet with the released punctuation rule, keeping its own text and sizes.
  await page.addStyleTag({content:'.cloze-punctuation{white-space:nowrap}'});
  await page.evaluate(blankPunctuation,true);
}
async function checkOriginalClozeSpacing(browser){
  const units=['N1_workbook_2018','N2_workbook_2018','N3_workbook_2018','N4_workbook_2018','N5_workbook_2018','N4_12_2024'];
  const current=await browser.newPage({viewport:{width:1280,height:900}});
  const reference=await browser.newPage({viewport:{width:1280,height:900}});
  async function surroundingText(page){
    return page.evaluate(()=>{
      const paper=document.querySelector('.paper'),sheet=paper.getBoundingClientRect(),range=document.createRange();
      const slots=[...document.querySelectorAll('.cloze-slot[data-cloze-label]')];
      const groups=new Map();
      for(const slot of slots){
        const block=slot.closest('.source-block,.section-heading,.question');
        if(!block)throw new Error('Missing block for cloze '+slot.dataset.clozeLabel);
        if(!groups.has(block))groups.set(block,[]);
        groups.get(block).push(slot);
      }
      const settings=[paper.dataset.layout,...['text-size','paper-zoom','line-adjust','block-adjust'].map(id=>document.getElementById(id).value)];
      const blocks=[];
      for(const [block,blockSlots] of groups){
        // A worked example earlier in the paper can change height independently.
        const bounds=block.getBoundingClientRect();
        const rect=r=>[r.left-bounds.left,r.top-bounds.top,r.width,r.height];
        const struts=blockSlots.map(slot=>[slot.dataset.clozeLabel,rect(slot.getBoundingClientRect())]);
        const text=[];
        const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);
        while(walker.nextNode()){
          const node=walker.currentNode;
          if(!node.data.trim()||node.parentElement.closest('.cloze-slot,.sr-only'))continue;
          range.selectNodeContents(node);
          const rects=[...range.getClientRects()].map(rect);
          if(rects.length)text.push([node.data,rects]);
        }
        blocks.push({id:block.closest('[id]').id,left:bounds.left-sheet.left,width:bounds.width,height:bounds.height,struts,text});
      }
      return {settings,paperWidth:sheet.width,blocks};
    });
  }
  async function fixedPaper(page,afterReflow){
    if(afterReflow){
      await page.setViewportSize({width:390,height:844});
      await page.evaluate(()=>{
        document.querySelector('#auto-text').click();
        document.querySelector('[data-zoom=auto]').click();
        document.querySelector('[name=rubi][value=show]').click();
        document.querySelector('[name=spacing][value=compact]').click();
      });
      await settle(page);await page.setViewportSize({width:1280,height:900});
    }
    await page.evaluate(()=>{
      document.querySelector('#source-text').click();
      document.querySelector('[name=spacing][value=original]').click();
      document.querySelector('[data-zoom=reference]').click();
    });
    await settle(page);
  }
  try{
    const errors=await route(current),referenceErrors=await route(reference,true);
    for(const unit of units){
      for(const page of [current,reference]){
        await page.goto(origin+'/papers/'+unit+'.html');await settle(page);
      }
      if(baseline)await bindReferencePunctuation(reference);
      // Without a Git reference, use the printed paragraph strut as an
      // independent reference for the calibrated frame's fixed spacing.
      if(!baseline)await reference.addStyleTag({content:
        '.paper[data-layout=fixed] .cloze-slot[data-cloze-label]{height:calc(var(--point) * var(--cloze-box-height-pt))!important;vertical-align:calc(-1 * var(--point) * var(--cloze-box-depth-pt))!important}'});
      for(const afterReflow of [false,true]){
        await fixedPaper(current,afterReflow);await fixedPaper(reference,afterReflow);
        for(const mode of ['show','hide']){
          await setRubi(current,mode);await setRubi(reference,mode);
          const actual=await surroundingText(current),expected=await surroundingText(reference);
          const description=unit+' fixed Original PDF '+(afterReflow?'after reflow':'on load')+', rubi '+mode;
          assert.deepEqual(actual.settings,['fixed','100','100','100','100'],description);
          assert.ok(actual.blocks.some(block=>block.text.length>0),unit+' has measurable cloze passages');
          assert.deepEqual(actual,expected,description);
          assert.equal(await current.locator('.cloze-slot[style*="--cloze-below"],.cloze-slot[style*="--cloze-above"]').count(),0);
        }
      }
    }
    assert.deepEqual([...errors,...referenceErrors],[]);
  }finally{await current.close();await reference.close();}
}
function compare(actual,expected,label){
  assert.equal(actual.nodes.length,expected.nodes.length,label+' nodes');let delta=0;
  assert.deepEqual(actual.labels,expected.labels,label+' node identities');
  assert.deepEqual(actual.tables,expected.tables,label+' corresponding source tables');
  const a=[...actual.paper,...actual.nodes.flat()],b=[...expected.paper,...expected.nodes.flat()];
  for(let i=0;i<a.length;i++)delta=Math.max(delta,Math.abs(a[i]-b[i]));
  const differences=actual.nodes.map((r,i)=>({node:actual.labels[i],actual:r,expected:expected.nodes[i],delta:Math.max(...r.map((v,j)=>Math.abs(v-expected.nodes[i][j])))})).filter(r=>r.delta>=.15).sort((a,b)=>b.delta-a.delta).slice(0,5);
  assert.ok(delta<.15,label+' geometry delta '+delta+' '+JSON.stringify(differences));return delta;
}
function spacingReference(stable,printed,actual,label){
  assert.deepEqual(printed.labels,stable.labels,label+' published nodes');
  assert.deepEqual(printed.regions,stable.regions,label+' published block order');
  assert.deepEqual(actual.regions,stable.regions,label+' reader block order');
  const shifts=new Map();let shift=0;
  stable.blocks.forEach(([id,old],i)=>{
    const [printedId,box]=printed.blocks[i],[actualId,now]=actual.blocks[i];
    assert.equal(printedId,id);assert.equal(actualId,id);
    assert.ok(Math.abs(box[1]-old[1]-shift)<.15,label+' stable flow before '+id);
    assert.ok(now.every((v,j)=>Math.abs(v-box[j])<.15),label+' published bounds of '+id);
    shift=(box[1]+box[3])-(old[1]+old[3]);
    shifts.set(id,shift);
  });
  // Keep all four stable coordinates outside the named changes. Only carry
  // forward vertical displacement measured on the two frozen releases.
  const nodes=stable.nodes.map(([x,y,w,h],i)=>{
    const region=stable.regions[i];
    return region?.inside?printed.nodes[i]:[x,y+(shifts.get(region?.id)||0),w,h];
  });
  return {...stable,paper:[stable.paper[0],stable.paper[1]+shift],nodes};
}
function questions(unit){
  const html=asset('papers/'+unit+'.html',false).toString();
  return JSON.parse(/<script[^>]*id="page-data"[^>]*>(.*?)<\/script>/s.exec(html)[1]).questions;
}
async function checkCachedGrading(browser){
  const stable='4d31c8bd', unit='N1_07_2014', id='vocab-q022', path='assets/questions/'+unit+'.js';
  const url=origin+'/papers/'+unit+'.html';
  const oldVersion=require('node:crypto').createHash('sha256').update(asset(path,stable)).digest('hex').slice(0,12);
  const currentBinding=questions(unit).find(q=>q.id===id).binding;
  async function visit(reader,payload,check,runtime=reader){
    const context=await browser.newContext(),page=await context.newPage();
    try{
      const errors=await route(page,name=>name===path?payload:name==='assets/app.js'?runtime:reader);
      await page.goto(url);
      if(reader===stable)assert.ok((await page.locator('#question-data').getAttribute('src')).endsWith('?v='+oldVersion));
      const choose=n=>page.locator('#'+id+'-'+n).evaluate(input=>input.click());
      const record=()=>page.evaluate(({key,id})=>{
        const paper=JSON.parse(localStorage.getItem(key));
        return paper?.answers?.[id]?{...paper.answers[id],binding:paper.bindings[id]}:null;
      },{key:prefix+(runtime?'paper2:':'paper3:')+unit,id});
      const score=async(total,first)=>{
        assert.equal(await page.locator('#progress-count').textContent(),total+' / 70');
        assert.equal(await page.locator('#progress-detail').textContent(),first?'First try '+first:'');
      };
      const fresh=async()=>{reader=payload=runtime=false;await page.reload();};
      await check({page,choose,record,score,fresh,errors});
      assert.deepEqual(errors,[]);
    }finally{await context.close();}
  }
  // These shells grade from an external script and must reject a mismatched response.
  for(const [reader,payload,runtime] of [[stable,false,stable],['a90c3d9d',stable,false],['a90c3d9d',stable,stable]]){
    await visit(reader,payload,async({page,choose,record,score,fresh,errors})=>{
      assert.equal(await page.getByRole('button',{name:'Reload paper'}).isVisible(),true);
      assert.equal(await page.locator('#'+id+'-2').isDisabled(),true);
      await choose(2);await page.locator('[data-grade]').first().evaluate(button=>button.click());
      assert.equal(await record(),null);
      // This is the released runtime's own early exit when data is withheld.
      if(runtime===stable)assert.deepEqual(errors.splice(0),['Missing question data for '+unit]);
      await fresh();await score(0,'');assert.equal(await record(),null);
      await choose(2);await score(0,'0/1');
      assert.match(await page.locator('#'+id+' .answer-announcement').textContent(),/^Incorrect\./);
      await choose(1);await score(1,'0/1');
      assert.equal(await page.locator('#'+id+' .answer-announcement').textContent(),'Correct.');
      await fresh();await score(1,'0/1');
      assert.deepEqual(await record(),{selected:1,firstSelected:2,firstCorrect:false,binding:currentBinding});
    },runtime);
  }
  // Current shells own their keys, even if a stale export asset is returned.
  for(const payload of [false,stable])await visit(false,payload,async({choose,score,record})=>{
    await choose(1);await score(1,'1/1');
    assert.deepEqual(await record(),{selected:1,firstSelected:1,firstCorrect:true,binding:currentBinding});
  });
  // Reproduce the durable bad save with the two unmodified released artifacts.
  await visit(stable,'c428f1df',async({page,choose,score,record,fresh})=>{
    await choose(2);await score(0,'1/1');
    assert.equal(await page.locator('#'+id+' .answer-announcement').textContent(),'Correct.');
    assert.deepEqual(await record(),{selected:2,firstCorrect:true,binding:currentBinding});
    await fresh();await score(0,'');
    assert.deepEqual(await record(),{selected:2,firstUnknown:true,binding:currentBinding});
    await choose(1);await fresh();await score(1,'');
  });
  // Generate real saves on either side of the introduction of firstSelected.
  for(const [release,first,last,history,detail] of [
    [stable,2,1,{firstSelected:2,firstCorrect:false},'0/1'],
    [stable,1,2,{firstUnknown:true},''],
    ['60f236ad',1,2,{firstSelected:1,firstCorrect:true},'1/1']
  ]){
    await visit(release,release,async({choose,record,score,fresh})=>{
      await choose(first);await choose(last);
      assert.notEqual((await record()).binding,currentBinding);
      await fresh();await score(last===1?1:0,detail);
      assert.deepEqual(await record(),{selected:last,...history,binding:currentBinding});
      await fresh();await score(last===1?1:0,detail);
    });
  }
  for(const [paper,question,other] of [[unit,id,'vocab-q001'],['N5_sample_2009','vocab-q001','vocab-q002']]){
    const context=await browser.newContext(),old=await context.newPage(),updated=await context.newPage();
    try{
      await route(old,stable);await route(updated);
      const path=origin+'/papers/'+paper+'.html';
      const choose=(tab,id,n)=>tab.locator('#'+id+'-'+n).evaluate(input=>input.click());
      await old.goto(path);
      if(paper===unit)await choose(old,question,2);
      await updated.goto(path);
      if(paper!==unit){await choose(updated,question,2);await choose(updated,question,1);}
      await choose(old,other,1);await updated.reload();
      const saved=await updated.evaluate(key=>JSON.parse(localStorage.getItem(key)),prefix+'paper3:'+paper);
      assert.deepEqual(saved.answers[question],{selected:paper===unit?2:1,firstCorrect:false,firstSelected:2});
      assert.equal(saved.answers[other],undefined);
      assert.equal(await updated.locator('#'+question+'-'+saved.answers[question].selected).isChecked(),true);
    }finally{await context.close();}
  }
}
async function checkLocalUpgrade(browser){
  // Use the same origin, real saved records and a fixed wall clock across the update.
  const previous='c9e92944',start=Date.UTC(2026,11,15),away=73000;
  const scenarios=[
    ['N1_sample_2009','paused'],['N2_sample_2009','running'],['N2_sample_2009','custom'],['N3_sample_2009','custom'],
    ['N4_sample_2009','completed'],['N5_sample_2009','hidden'],
    ['N1_set_2011_2012','running'],['N3_set_2011_2012','paused'],['N1_12_2026','corrected']
  ];
  for(const [unit,mode] of scenarios){
    const context=await browser.newContext();
    try{
      const url=origin+'/papers/'+unit+'.html',page=await context.newPage();
      const errors=await route(page,previous);
      await page.clock.setFixedTime(new Date(start));
      await page.goto(url);await settle(page);
      const data=p=>p.evaluate(()=>JSON.parse(document.querySelector('#page-data').textContent));
      const {paper,questions}=await data(page);
      const key=paper.storage_unit||unit;
      const read=p=>p.evaluate(({key,prefix})=>{
        const get=name=>JSON.parse(localStorage.getItem(prefix+name));
        return {paper:get('paper3:'+key),timer:get('timer3:'+key),prefs:get('preferences')};
      },{key,prefix});
      const click=selector=>page.locator(selector).first().evaluate(e=>e.click());
      await setRubi(page,'hide');
      if(mode==='hidden')await click('[name=timer-enabled][value=no]');
      if(mode==='custom'){
        await page.evaluate(()=>{
          const field=document.querySelector('#timer-limit');
          field.value='0:47:32';field.dispatchEvent(new Event('input',{bubbles:true}));
          field.form.requestSubmit();
        });
      }
      await page.clock.setFixedTime(new Date(start+17000));
      if(mode==='paused'||mode==='custom')await click('[data-timer-action=pause]');
      const chosen=['completed','corrected'].includes(mode)?questions:questions.slice(0,2);
      await page.evaluate(rows=>{
        for(const q of rows)document.getElementById(q.id+'-'+q.key).click();
      },chosen);
      await page.evaluate(()=>window.scrollTo(0,1300));
      await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k))?.position>0,prefix+'paper3:'+key);
      // Navigate out to let the previous reader flush its timer on pagehide.
      await page.goto(origin+'/levels/'+unit.slice(0,2)+'.html');
      const before=await read(page);
      assert.equal(before.timer.limit,mode==='custom'?2852000:paper.timer.seconds*1000);
      assert.equal(before.timer.running,!['paused','custom'].includes(mode));
      assert.equal(before.timer.frozen,chosen.length===questions.length);
      assert.equal(Object.keys(before.paper.answers).length,chosen.length);
      await page.close();
      const next=await context.newPage(),newErrors=await route(next);
      await next.clock.setFixedTime(new Date(start+17000+away));
      await next.goto(url);await settle(next);
      const updated=await data(next);
      const revisedMinutes={N1_sample_2009:63,N2_sample_2009:56}[unit];
      if(revisedMinutes){
        assert.equal(paper.timer.seconds,(revisedMinutes-1)*60);
        const {ratios}=updated.paper.timer;
        assert.equal(Math.round(ratios[0]*paper.timer.written_minutes[0]),revisedMinutes);
        assert.deepEqual(updated.paper.timer,{...paper.timer,seconds:revisedMinutes*60,ratios});
      }else assert.deepEqual(updated.paper.timer,paper.timer);
      assert.equal(updated.paper.storage_unit||unit,key);
      const checked=await next.evaluate(()=>Array.from(document.querySelectorAll('input.answer-radio:checked'),e=>e.id));
      assert.deepEqual(checked.sort(),chosen.map(q=>q.id+'-'+q.key).sort());
      assert.equal(await next.locator('[name=rubi][value=hide]').first().isChecked(),true);
      assert.equal(await next.locator('#timer-banner').isVisible(),mode!=='hidden');
      await next.waitForFunction(()=>window.scrollY>0);
      await next.goto(origin+'/levels/'+unit.slice(0,2)+'.html');
      const after=await read(next);
      assert.deepEqual(after.paper.answers,before.paper.answers);
      for(const q of updated.questions){
        if(before.paper.answers[q.id])assert.equal(after.paper.bindings[q.id],q.binding);
      }
      assert.equal(after.paper.position,before.paper.position);
      assert.deepEqual(after.paper.anchor,before.paper.anchor);
      for(const field of ['limit','running','frozen','direction','notified'])assert.equal(after.timer[field],before.timer[field],field);
      assert.equal(after.timer.elapsed,before.timer.elapsed+(before.timer.running&&!before.timer.frozen?away:0));
      assert.equal(after.timer.realElapsed,before.timer.realElapsed+(before.timer.running?away:0));
      if(revisedMinutes){
        const limit=revisedMinutes*60000;
        const display=ms=>new Date(ms).toISOString().slice(11,19).replace(/^0/,'');
        await next.goto(url);await settle(next);
        assert.equal(await next.locator('#timer-display').textContent(),display(after.timer.limit-after.timer.elapsed));
        await next.locator('#settings>summary').click();
        await next.locator('[name=settings-view][value=timer]').evaluate(e=>e.click());
        await next.locator('#timer-settings [data-timer-action=exam]').click();
        const restored=await read(next);
        assert.equal(restored.timer.limit,limit);
        for(const field of ['elapsed','realElapsed','running','frozen'])assert.equal(restored.timer[field],after.timer[field],field);
        assert.deepEqual(restored.paper.answers,after.paper.answers);
        assert.equal(await next.locator('#timer-display').textContent(),display(limit-after.timer.elapsed));
        await next.reload();await settle(next);
        assert.equal(await next.locator('#timer-display').textContent(),display(limit-after.timer.elapsed));
        if(mode!=='custom'){
          // A clean profile must start at the new limit without any timer edits.
          const fresh=await browser.newPage();
          try{
            const freshErrors=await route(fresh);
            await fresh.clock.setFixedTime(new Date(start));
            await fresh.goto(url);await settle(fresh);
            assert.equal((await read(fresh)).timer.limit,limit);
            assert.equal(await fresh.locator('#timer-display').textContent(),display(limit));
            assert.deepEqual(freshErrors,[]);
          }finally{await fresh.close();}
        }
      }
      assert.deepEqual([...errors,...newErrors],[]);
      console.log('PASS local upgrade',unit,mode);
    }finally{await context.close();}
  }
}
async function checkTimerPreferences(browser){
  const preferenceKey=prefix+'preferences',saved={remember:true,values:{timerControls:false,allowUnclick:false,spacingVersion:2}};
  const context=await browser.newContext({storageState:{cookies:[],origins:[{origin,localStorage:[{name:preferenceKey,value:JSON.stringify(saved)}]}]}});
  const page=await context.newPage(),errors=await route(page);
  const click=selector=>page.locator(selector).evaluate(el=>el.click());
  const choice=name=>page.locator('[name='+name+']:checked').inputValue();
  const record=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),preferenceKey);
  const bannerReset='#timer-banner [data-timer-action=reset]',settingsReset='#timer-settings [data-timer-action=reset]';
  const dialog=page.locator('#timer-reset-dialog'),box=dialog.getByRole('checkbox',{name:"Don't show warning again"});
  const confirm=dialog.getByRole('button',{name:'reset timer',exact:true});
  try{
    await context.addInitScript(()=>{Date.now=()=>Date.UTC(2026,10,23);});
    await page.goto(origin+'/papers/N1_12_2025.html');
    assert.equal(await choice('timer-controls'),'show');assert.equal(await choice('unclick-answer'),'disable');
    assert.equal(Object.hasOwn((await record()).values,'timerControls'),false);
    assert.equal(await choice('timer-reset-warning'),'show');assert.equal(await page.locator('#timer-banner-controls').isVisible(),true);
    const peer=await context.newPage(),peerErrors=await route(peer);
    await peer.goto(origin+'/index.html');
    assert.equal(await peer.locator('#timer-limit-preview').textContent(),'1:50:00');
    await click('[name=timer-controls][value=hide]');
    await peer.waitForFunction(()=>document.querySelector('[name=timer-controls][value=hide]').checked);
    await page.reload();assert.equal(await choice('timer-controls'),'hide');
    assert.equal(await page.locator('#timer-banner-controls').isVisible(),false);
    await click('[name=timer-controls][value=show]');
    await page.locator('#settings>summary').click();await click('[name=settings-view][value=timer]');
    await page.locator('#timer-limit').fill('0:00:00');await page.locator('#timer-limit-form button').click();
    assert.equal(await page.locator('#timer-limit').evaluate(el=>el.validity.customError),true);
    await page.locator('#timer-settings [data-timer-action=exam]').click();
    assert.equal(await page.locator('#timer-limit').inputValue(),'1:50:00');
    assert.equal(await page.locator('#timer-limit').evaluate(el=>el.checkValidity()),true);
    await page.locator('#timer-limit-form button').click();
    assert.equal(await page.locator('#timer-edit-status').textContent(),'Time limit updated.');
    await page.locator('#timer-limit').fill('0:00:30');await page.locator('#timer-limit-form button').click();
    assert.equal(await page.locator('#timer-limit-preview').textContent(),'0:00:30');
    await page.locator('#timer-current').fill('0:00:12');await page.locator('#timer-current-form button').click();
    await page.locator(settingsReset).click();
    assert.equal(await dialog.getByRole('heading').textContent(),'are you sure?');assert.equal(await box.isChecked(),false);
    assert.equal(await page.locator('#timer-reset-description').textContent(),'this will reset the timer back to the time limit for this paper. your elapsed time will reset to 0.');
    await box.check();await dialog.getByRole('button',{name:'cancel'}).click();
    assert.equal(await choice('timer-reset-warning'),'show');assert.equal(await page.locator('#timer-display').textContent(),'0:00:12');
    assert.equal(await page.locator('#settings').evaluate(el=>el.open),true);
    assert.equal(await page.locator(settingsReset).evaluate(el=>el===document.activeElement),true);
    await page.locator(settingsReset).click();assert.equal(await box.isChecked(),false);
    await box.check();await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
    assert.equal(await page.locator('#settings').evaluate(el=>el.open),true);
    assert.equal(await page.locator(settingsReset).evaluate(el=>el===document.activeElement),true);
    await page.locator(settingsReset).click();assert.equal(await box.isChecked(),false);
    await confirm.click();assert.equal(await page.locator('#timer-display').textContent(),'0:00:30');
    assert.equal(await choice('timer-reset-warning'),'show');assert.equal(Object.hasOwn((await record()).values,'timerResetWarning'),false);
    await page.locator('#close-settings').click();await page.locator(bannerReset).click();
    await box.check();await confirm.click();assert.equal(await choice('timer-reset-warning'),'hide');
    assert.equal(await page.locator(bannerReset).evaluate(el=>el===document.activeElement),true);
    await peer.waitForFunction(()=>document.querySelector('[name=timer-reset-warning][value=hide]').checked);
    await page.reload();await page.locator(bannerReset).click();assert.equal(await dialog.isVisible(),false);
    await peer.locator('[name=timer-reset-warning][value=show]').evaluate(el=>el.click());
    await page.waitForFunction(()=>document.querySelector('[name=timer-reset-warning][value=show]').checked);
    await click('[name=timer-direction][value=up]');await page.locator(bannerReset).click();
    assert.equal(await box.isChecked(),false);assert.equal(await page.locator('#timer-reset-description').textContent(),'this will reset your elapsed time to 0.');
    await confirm.click();assert.equal(await page.locator('#timer-display').textContent(),'0:00:00');
    assert.equal(await page.locator('#timer-limit-preview').textContent(),'0:00:30');
    await click('[name=timer-enabled][value=no]');assert.equal(await page.locator('#timer-limit-preview').textContent(),'0:00:30');
    await click('[name=timer-enabled][value=yes]');await click('#remember');
    await page.locator(bannerReset).click();await box.check();await confirm.click();
    assert.equal(await choice('timer-reset-warning'),'hide');assert.deepEqual(await record(),{remember:false,epoch:1});
    await page.reload();assert.equal(await choice('timer-reset-warning'),'show');assert.equal(await page.locator('#remember').isChecked(),false);
    assert.deepEqual(errors,[]);assert.deepEqual(peerErrors,[]);
  }finally{await context.close();}
}
async function checkBanner(browser,rubi){
  const context=await browser.newContext({viewport:{width:1280,height:850}});
  const page=await context.newPage(),errors=await route(page);
  try{
    await page.goto(origin+'/papers/N1_12_2025.html');await setRubi(page,rubi);
    const examMode=rubi==='show';
    await page.evaluate(examMode=>{
      if(examMode){document.querySelector('[name=auto-grade][value=hide]').click();document.querySelector('#timer-banner [data-timer-action=pause]').click();}
      for(const node of [...document.querySelectorAll('.question[data-question-id]')].slice(0,3))node.querySelector('input').click();
    },examMode);
    const layouts=new Set();
    let previous=[true,true,true,true],alreadyStacked=false;
    for(const width of [1280,910,830,700,665,651,650,640,590,560,545,530,510,450,420,400,390,385,380,375,370,360,357,345,335,320,315,300,290,280,270,265]){
      await page.setViewportSize({width,height:850});await settle(page);
      const state=await page.locator('.reader-subbar').evaluate(bar=>{
        const node=s=>bar.querySelector(s),rect=s=>node(s).getBoundingClientRect();
        const start=rect('.reader-start'),nav=rect('.section-nav'),actions=rect('.reader-actions');
        const controls=['.return-top','#timer-banner [data-timer-action=pause]','#timer-banner [data-timer-action=reset]','.settings summary'];
        const [top,pause,reset,settings]=controls.map(rect);
        const count=rect('#progress-count'),correct=rect('.progress-correct'),detail=rect('#progress-detail');
        return {layout:bar.dataset.layout,width:bar.clientWidth,height:bar.getBoundingClientRect().height,overflow:bar.scrollWidth-bar.clientWidth,
          labels:['.timer-action-label','.return-top-label','.settings-label-text','.progress-correct'].map(s=>rect(s).width>0),stacked:reset.top>pause.top,
          afterCount:correct.left>=count.right-.1&&Math.abs(correct.top-count.top)<1,secondLine:detail.top>count.top,
          gap:reset.left-pause.right,overlap:start.right>nav.left+.1||nav.right>actions.left+.1,
          heights:[top.height,pause.height,reset.height,settings.height],radii:controls.map(s=>getComputedStyle(node(s)).borderRadius),
          center:nav.left+nav.width/2,controlNames:controls.slice(1,3).map(s=>node(s).getAttribute('aria-label'))};
      });
      const label=rubi+' at '+width;layouts.add(state.layout);
      assert.equal(state.height,width>650&&!state.stacked?45:48,label);assert.ok(!state.overlap,label+' groups overlap');
      if(state.width>=265)assert.equal(state.overflow,0,label+' scrolls horizontally');
      assert.deepEqual(state.radii,['3px','3px','3px','3px'],label);
      assert.deepEqual(state.heights,state.stacked?[36,23,23,36]:[36,36,36,36],label);
      assert.ok(!state.labels[0]||state.labels[1],label+' timer words returned before top');
      assert.ok(!state.labels[1]||state.labels[2],label+' settings hidden before top');
      assert.ok(!state.labels[3]||state.labels[2],label+' settings takes priority when correct widens the score');
      if(examMode)assert.ok(!state.labels[3],label+' hidden grades must omit correct');
      else if(state.width>=357)assert.ok(state.labels[3],label+' both labels fit beside a short score');
      if(state.labels[3])assert.ok(state.afterCount,label+' correct must follow the count on the same line');
      if(state.layout!=='full')assert.ok(state.secondLine,label+' feedback detail must be on the second line');
      assert.ok(state.labels.every((visible,i)=>!visible||previous[i]),label+' a label reappeared');
      assert.ok(!alreadyStacked||state.stacked,label+' timer buttons unstacked');
      if(!state.stacked)assert.ok(Math.abs(state.gap)<.1,label+' separated timer hitboxes');
      assert.ok(state.controlNames.every(Boolean),label+' icon buttons need accessible names');
      if(width===1280)assert.ok(Math.abs(state.center-state.width/2)<1,label+' section links centered');
      if(width===650)assert.deepEqual(state.labels,[true,true,true,!examMode],label+' full labels fit');
      if(width===315)assert.equal(state.stacked,false,label+' timer buttons still fit side by side');
      previous=state.labels;alreadyStacked=state.stacked;
    }
    assert.ok(layouts.has('two-lines')&&layouts.has('timer-icons')&&layouts.has('stacked'),[...layouts].join(', '));
    await page.locator('[name=timer-enabled][value=no]').evaluate(el=>el.click());await settle(page);
    assert.equal(await page.locator('#timer-banner').isVisible(),false);assert.equal(await page.locator('.reader-subbar').evaluate(el=>el.scrollWidth-el.clientWidth),0);
    // A finished historical paper has three-digit totals in both feedback modes.
    await page.goto(origin+(examMode?'/papers/N2_1999.html':'/papers/N1_1996.html'));
    await page.evaluate(()=>{
      document.querySelector('[name=timer-enabled][value=yes]').click();
      document.querySelector('[name=spoil-all][value=yes]').click();
      document.querySelector('.paper-end [data-paper-action=spoil]').click();
      document.querySelector('#confirm-paper-action').click();
    });
    for(const mode of ['show','hide']){
      await page.locator('[name=auto-grade][value='+mode+']').evaluate(el=>el.click());await settle(page);
      assert.match(await page.locator('#progress-detail').textContent(),/121\/121/);
      assert.ok(await page.locator('.reader-subbar').evaluate(bar=>{
        const box=bar.getBoundingClientRect(),progress=bar.querySelector('#progress').getBoundingClientRect();
        return bar.scrollWidth===bar.clientWidth&&progress.top>=box.top&&progress.bottom<=box.bottom;
      }),rubi+' completed score must fit inside the toolbar at 265 px');
    }
    const correct=page.locator('.progress-correct'),settings=page.locator('.settings-label-text');
    const resize=async width=>{await page.setViewportSize({width,height:850});await settle(page);};
    if(examMode){
      // "Answered 121/121" already reserves enough width for "121 / 121 correct".
      const toggle=()=>page.locator('[data-practice=top] [data-grade]').evaluate(el=>el.click());
      const geometry=()=>page.locator('.reader-subbar').evaluate(bar=>{
        const rect=s=>bar.querySelector(s).getBoundingClientRect();
        return [rect('.section-nav').left,rect('#progress').width,rect('.settings summary').width];
      });
      for(const width of [362,320]){
        await resize(width);
        assert.equal(await page.locator('#progress-detail').textContent(),'Answered 121/121');
        assert.equal(await correct.isVisible(),false);
        const hidden=await geometry();
        await toggle();await page.locator('#score-dialog [data-dialog-close]').evaluate(el=>el.click());await settle(page);
        assert.equal(await page.locator('#progress-count').textContent(),'121 / 121');
        assert.ok(await correct.isVisible(),'keep correct when hiding it saves no space at '+width);
        assert.deepEqual(await geometry(),hidden,'revealing the grade should not move the controls');
        if(width===362&&engine!=='webkit')assert.ok(await settings.isVisible(),'both labels fit at 362 px');
        if(width===320)assert.equal(await settings.isVisible(),false,'exercise the gear-only fallback');
        await toggle();await settle(page);
        assert.equal(await page.locator('#progress-count').textContent(),'? / 121');
        assert.equal(await correct.isVisible(),false);
      }
    }else{
      await page.locator('[name=auto-grade][value=show]').evaluate(el=>el.click());
      // Find the last pixel before both labels fit, allowing for browser font metrics.
      let low=320,high=390;
      while(high-low>1){
        const width=Math.floor((low+high)/2);await resize(width);
        if(await correct.isVisible())high=width;else low=width;
      }
      await resize(low);
      assert.ok(!await correct.isVisible()&&await settings.isVisible(),'keep settings when the full score is too wide');
      // Reduce the count to two digits while the wider First try line stays fixed.
      await page.evaluate(()=>{
        const rows=JSON.parse(document.querySelector('#page-data').textContent).questions;
        for(const q of rows.slice(0,22))document.getElementById(q.id+'-'+(q.key%4+1)).click();
      });
      await settle(page);
      assert.equal(await page.locator('#progress-count').textContent(),'99 / 121');
      assert.equal(await page.locator('#progress-detail').textContent(),'First try 121/121');
      assert.ok(await correct.isVisible()&&await settings.isVisible(),'restore correct without a window resize');
    }
    assert.deepEqual(errors,[]);
  }finally{await context.close();}
}
async function fillStorage(page,headroom){
  return page.evaluate(headroom=>{
    const fill=size=>localStorage.setItem('quota-test-filler','x'.repeat(size));
    let low=0,high=16*1024*1024;
    while(high-low>1){
      const mid=Math.floor((high+low)/2);
      try{fill(mid);low=mid;}catch(error){if(error.name!=='QuotaExceededError')throw error;high=mid;}
    }
    const size=low-headroom;fill(size);return size;
  },headroom);
}
async function assertCopyExceedsQuota(page,source,target){
  const result=await page.evaluate(({source,target})=>{
    try{localStorage.setItem(target,localStorage.getItem(source));return 'copied';}
    catch(error){return error.name;}
  },{source,target});
  assert.equal(result,'QuotaExceededError','Fixture must exceed real browser quota when copying the record');
}
async function checkNearQuotaSave(browser){
  const unit='N1_1999',rows=questions(unit).slice(0,81);
  const legacyKey=prefix+'paper:'+unit,currentKey=prefix+'paper3:'+unit;
  const answers=Object.fromEntries(rows.slice(0,80).map(q=>[q.id,{selected:1,firstCorrect:false}]));
  const bindings=Object.fromEntries(rows.slice(0,80).map(q=>[q.id,q.binding]));
  const initial=JSON.stringify({answers,bindings,position:0});
  const entries=[
    {name:prefix+'preferences',value:JSON.stringify({remember:true,values:{timerEnabled:false,spacingVersion:2}})},
    {name:legacyKey,value:initial},{name:legacyKey+':norubi',value:'{"position":987}'}
  ];
  const context=await browser.newContext({storageState:{cookies:[],origins:[{origin,localStorage:entries}]}});
  try{
    const page=await context.newPage(),errors=await route(page),id=rows[0].id;
    await page.goto(origin+'/papers/'+unit+'.html');await settle(page);
    assert.equal(await page.locator('.answer-radio:checked').count(),80);
    const filler=await fillStorage(page,1600);
    await assertCopyExceedsQuota(page,legacyKey,currentKey);
    const choose=value=>page.locator('#'+id+'-'+value).evaluate(input=>input.click());
    await choose(2);await choose(3);
    await page.evaluate(()=>window.scrollTo(0,800));
    await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).position===800,legacyKey);
    await page.reload();await settle(page);
    assert.equal(await page.locator('#'+id+'-3').isChecked(),true);
    assert.equal(await page.locator('.answer-radio:checked').count(),80);
    assert.match(await page.locator('#save-status').textContent(),/Saved on this browser/);
    const recovered=await page.evaluate(({legacyKey,currentKey})=>({
      paper:JSON.parse(localStorage.getItem(currentKey)??localStorage.getItem(legacyKey)),
      filler:localStorage.getItem('quota-test-filler').length,retired:localStorage.getItem(legacyKey+':norubi')
    }),{legacyKey,currentKey});
    assert.deepEqual(recovered.paper.answers,{...answers,[id]:{selected:3,firstCorrect:false}});
    assert.deepEqual(recovered.paper.bindings,bindings);assert.equal(recovered.paper.position,800);
    assert.equal(recovered.filler,filler);assert.equal(recovered.retired,'{"position":987}');
    // Leave just enough space for the 80-answer migration, then reopen the
    // paper so the next save cannot depend on a migration snapshot in memory.
    const copySize=await page.evaluate(key=>localStorage.getItem(key).length,legacyKey);
    const remainingFiller=await fillStorage(page,currentKey.length+copySize+24);
    await choose(4);
    const migrated=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),currentKey);
    assert.equal(Object.keys(migrated.answers).length,80);assert.equal(migrated.answers[id].selected,4);
    await page.reload();await settle(page);
    assert.equal(await page.locator('#'+id+'-4').isChecked(),true);
    const extra=rows[80],extraRadio=page.locator('#'+extra.id+'-'+extra.key);
    await extraRadio.evaluate(input=>input.click());
    await page.reload();await settle(page);
    assert.equal(await extraRadio.isChecked(),true,'Answer 81 must survive reload after the migration fits');
    assert.equal(await page.locator('.answer-radio:checked').count(),81);
    const final=await page.evaluate(({legacyKey,currentKey})=>({
      paper:JSON.parse(localStorage.getItem(currentKey)),filler:localStorage.getItem('quota-test-filler').length,
      retired:localStorage.getItem(legacyKey+':norubi')
    }),{legacyKey,currentKey});
    assert.deepEqual(final.paper.answers,{...answers,[id]:{selected:4,firstCorrect:false},[extra.id]:{selected:extra.key,firstCorrect:true,firstSelected:extra.key}});
    assert.deepEqual(final.paper.bindings,{...bindings,[extra.id]:extra.binding});
    assert.equal(final.paper.position,800);
    assert.equal(final.filler,remainingFiller);assert.equal(final.retired,'{"position":987}');
    assert.deepEqual(errors,[]);
  }finally{await context.close();}
}
async function checkPendingBookmark(browser){
  const unit='N1_1999',key=prefix+'paper3:'+unit,url=origin+'/papers/'+unit+'.html';
  const context=await browser.newContext();
  try{
    const reader=await context.newPage(),peer=await context.newPage(),errors=[await route(reader),await route(peer)];
    await reader.goto(url);await settle(reader);
    const [first,second]=questions(unit);
    const select=q=>reader.locator('#'+q.id+'-'+q.key).evaluate(input=>input.click());
    await select(first);await peer.goto(url);await settle(peer);
    await fillStorage(reader,0);await select(second);
    assert.match(await reader.locator('#save-status').textContent(),/couldn't be saved/);
    const durable=()=>reader.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
    assert.equal((await durable()).answers[second.id],undefined);
    await reader.evaluate(()=>localStorage.removeItem('quota-test-filler'));
    await peer.evaluate(()=>scrollTo(0,700));
    await reader.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).position===700,key);
    assert.match(await reader.locator('#save-status').textContent(),/couldn't be saved/);
    assert.equal((await durable()).answers[second.id],undefined);
    await reader.evaluate(()=>scrollTo(0,1200));
    await reader.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).position===1200,key);
    assert.equal((await durable()).answers[second.id].selected,second.key);
    assert.match(await reader.locator('#save-status').textContent(),/Saved on this browser/);
    await reader.reload();await settle(reader);
    assert.ok(await reader.locator('#'+second.id+'-'+second.key).isChecked());
    assert.deepEqual(errors.flat(),[]);
  }finally{await context.close();}
}
async function checkNearQuotaTimer(browser,legacyOffset=0,headroom=64,version=1,reopened=false){
  const unit='N1_1999',legacyKey=prefix+(version===2?'timer2:':'timer:')+unit,currentKey=prefix+'timer3:'+unit;
  const now=Date.now(),timer={version,limit:8100000,elapsed:12000,startedAt:now-legacyOffset,
    running:true,direction:'down',expired:false,notified:false,revision:now};
  if(version===2)timer.frozen=false;
  const retired=JSON.stringify({...timer,running:false,elapsed:987});
  const entries=[{name:legacyKey,value:JSON.stringify(timer)},
    {name:legacyKey+':norubi',value:retired},
    {name:prefix+'preferences',value:JSON.stringify({remember:true,values:{timerEnabled:true,timerDisabledTotal:legacyOffset,spacingVersion:2}})}];
  if(reopened)entries.push({name:currentKey,value:JSON.stringify({...timer,elapsed:24000})});
  const context=await browser.newContext({storageState:{cookies:[],origins:[{origin,localStorage:entries}]}});
  try{
    const page=await context.newPage(),errors=await route(page);
    await page.goto(origin+'/levels/N1.html');await settle(page);
    const filler=await fillStorage(page,headroom);
    if(!reopened)await assertCopyExceedsQuota(page,legacyKey,currentKey);
    await page.goto(origin+'/papers/'+unit+'.html');await settle(page);
    const banner=page.locator('#timer-banner'),pause=banner.locator('[data-timer-action=pause]');
    assert.equal(await banner.getAttribute('data-paused'),'false');
    await pause.evaluate(button=>button.click());
    assert.equal(await banner.getAttribute('data-paused'),'true');
    const paused=await page.locator('#timer-display').textContent();
    await page.reload();await settle(page);
    assert.equal(await banner.getAttribute('data-paused'),'true','An imported timer must stay paused after reload');
    await page.waitForTimeout(1100);
    assert.equal(await page.locator('#timer-display').textContent(),paused);
    const saved=await page.evaluate(({legacyKey,currentKey})=>({
      timer:JSON.parse(localStorage.getItem(currentKey)??localStorage.getItem(legacyKey)),
      filler:localStorage.getItem('quota-test-filler').length,retired:localStorage.getItem(legacyKey+':norubi')
    }),{legacyKey,currentKey});
    assert.equal(saved.timer.running,false);assert.ok(saved.timer.elapsed>=timer.elapsed);
    assert.ok(saved.timer.elapsed<=(reopened?24000:timer.elapsed)+Date.now()-now+1000,'The historical clock offset must not count as study time');
    assert.equal(saved.timer.limit,timer.limit);
    if(reopened){
      assert.ok(saved.timer.elapsed>=24000);
      assert.equal(await page.evaluate(key=>localStorage.getItem(key),legacyKey),null);
    }
    assert.equal(saved.filler,filler);assert.equal(saved.retired,retired);
    assert.deepEqual(errors,[]);
  }finally{await context.close();}
}
async function checkSharedSession(browser,rubi){
  const context=await browser.newContext(),reader=await context.newPage(),peer=await context.newPage();
  const errors=[await route(reader),await route(peer)],unit='N1_12_2025';
  const url=origin+'/papers/'+unit+'.html',session=prefix+'paper3:'+unit;
  const qs=Array.from(questions(unit)).slice(0,3);
  const click=(page,selector)=>page.locator(selector).first().evaluate(el=>el.click());
  const answer=(page,index)=>click(page,'#'+qs[index].id+'-'+qs[index].key);
  const record=()=>reader.evaluate(key=>JSON.parse(localStorage.getItem(key)),session);
  try{
    await reader.goto(url);await setRubi(reader,rubi);await peer.goto(url);await settle(reader);await settle(peer);
    await reader.evaluate(()=>window.scrollTo(0,2400));
    await reader.waitForFunction(key=>JSON.parse(localStorage.getItem(key))?.position===2400,session);
    await answer(peer,0);assert.equal((await record()).position,2400);
    await peer.goto(origin+'/levels/N1.html');assert.equal((await record()).position,2400);
    // Native scroll restoration can reach this offset before the reader has finished aligning its bookmark.
    await reader.reload();await settle(reader);await reader.waitForFunction(()=>window.scrollY===2400);
    // A tab that has merely restored a bookmark must not claim it on unload.
    await peer.goto(url);await settle(peer);await peer.waitForFunction(()=>window.scrollY===2400);
    await reader.evaluate(()=>window.scrollTo(0,1000));
    await reader.waitForFunction(key=>JSON.parse(localStorage.getItem(key))?.position===1000,session);
    await peer.goto(origin+'/levels/N1.html');assert.equal((await record()).position,1000);
    // Saving is restarted on the catalog, which has no paper state of its own.
    await click(reader,'#timer-banner [data-timer-action=pause]');
    await click(peer,'#remember');await reader.waitForFunction(()=>!document.querySelector('#remember').checked);
    assert.equal(await record(),null);
    await click(peer,'#remember');await reader.waitForFunction(()=>document.querySelector('#remember').checked);
    assert.equal(await reader.locator('.answer-radio:checked').count(),0);
    assert.equal(await reader.locator('#timer-banner').getAttribute('data-paused'),'false');
    await peer.goto(url);await answer(peer,1);await answer(reader,2);
    await peer.waitForFunction(id=>document.getElementById(id).checked,qs[2].id+'-'+qs[2].key);
    const saved=await record();
    assert.deepEqual(Object.keys(saved.answers).sort(),qs.slice(1).map(q=>q.id).sort());
    for(const q of qs.slice(1))assert.deepEqual(saved.answers[q.id],{selected:q.key,firstCorrect:true,firstSelected:q.key});
    await reader.reload();assert.equal(await reader.locator('.answer-radio:checked').count(),2);
    // Suspend incoming events like a background tab. Its unrelated settings edit
    // can observe the new preferences before its first answer synchronizes.
    await reader.evaluate(()=>window.addEventListener('storage',e=>e.stopImmediatePropagation(),true));
    await click(peer,'#remember');await click(peer,'#remember');
    await click(peer,'#clear-answers');await click(peer,'#confirm-paper-action');await answer(peer,0);
    await click(reader,'[name=timer-controls][value=hide]');
    await answer(reader,2);
    assert.deepEqual(Object.keys((await record()).answers).sort(),[qs[0].id,qs[2].id].sort());
    for(const messages of errors)assert.deepEqual(messages,[]);
  }finally{await context.close();}
}
async function checkRubiBookmarks(browser){
  const context=await browser.newContext({viewport:{width:390,height:840}});
  try{
    const older=await context.newPage(),latest=await context.newPage();
    const errors=[await route(older),await route(latest)],url=origin+'/papers/N5_workbook_2012.html';
    const key=prefix+'paper3:N5_07_2010'; // The workbook's existing storage identity.
    const offset=node=>node.getBoundingClientRect().top-document.querySelector('.reader-subbar').getBoundingClientRect().bottom;
    async function mark(page,id){
      const target=page.locator('#'+id);
      await target.evaluate(node=>node.scrollIntoView());await settle(page);
      await page.evaluate(dy=>window.scrollBy(0,dy),(await target.evaluate(offset))+25);
      await page.waitForFunction(([key,id])=>JSON.parse(localStorage.getItem(key))?.anchor?.id===id,[key,id]);
    }
    await older.goto(url);await settle(older);await mark(older,'vocab-q047');
    await latest.goto(url);await settle(latest);await mark(latest,'reading-q001');
    const read=()=>older.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
    const saved=await read();
    await latest.locator('#reading-q001 .answer-radio').first().evaluate(el=>el.click());
    await latest.goto(origin+'/papers/N4_sample_2009.html');await setRubi(latest,'hide');
    await older.waitForFunction(()=>document.body.dataset.rubi==='hide');await settle(older);
    await older.goto(origin+'/levels/N5.html'); // Flush any pending bookmark from the passive tab.
    assert.equal((await read()).positionUpdatedAt,saved.positionUpdatedAt);
    await latest.goto(url);await settle(latest);
    assert.ok(Math.abs(await latest.locator('#reading-q001').evaluate(offset)-saved.anchor.offset)<2);
    assert.equal(await latest.locator('#reading-q001 .answer-radio:checked').count(),1);
    for(const messages of errors)assert.deepEqual(messages,[]);
  }finally{await context.close();}
}
async function checkSharedFirstTry(browser,rubi){
  const context=await browser.newContext(),shown=await context.newPage(),hidden=await context.newPage();
  const errors=[await route(shown),await route(hidden)],unit='N1_12_2025';
  const session=prefix+'paper3:'+unit;
  const click=(page,selector)=>page.locator(selector).first().evaluate(node=>node.click());
  try{
    const url=origin+'/papers/'+unit+'.html';
    await shown.goto(url);await setRubi(shown,rubi);await click(shown,'[name=auto-grade][value=hide]');await hidden.goto(url);
    const q=hidden.locator('.question[data-question-id]').first();
    const id=await q.getAttribute('id'),key=Number(await q.getAttribute('data-key')),wrong=key%4+1;
    await click(hidden,'#'+id+'-'+wrong);
    await shown.waitForFunction(id=>document.getElementById(id).checked,id+'-'+wrong);
    const saved=()=>hidden.evaluate(({session,id})=>JSON.parse(localStorage.getItem(session)).answers[id],{session,id});
    assert.deepEqual(await saved(),{selected:wrong});
    await click(hidden,'#'+id+'-'+wrong); // Unclick before feedback resets the pending try.
    await shown.waitForFunction(id=>!document.getElementById(id).checked,id+'-'+wrong);
    await hidden.evaluate(()=>window.scrollTo(0,240));
    await hidden.waitForFunction(session=>JSON.parse(localStorage.getItem(session)).position>=200,session);
    await click(shown,'[data-grade]');await click(shown,'#score-dialog [data-dialog-close]');
    assert.equal(await shown.locator('body').getAttribute('data-grades-hidden'),'false');
    assert.equal(await hidden.locator('body').getAttribute('data-grades-hidden'),'true');
    await click(hidden,'#'+id+'-'+wrong);
    await shown.waitForFunction(({session,id})=>JSON.parse(localStorage.getItem(session)).answers[id]?.firstCorrect===false,{session,id});
    assert.ok(await hidden.evaluate(session=>JSON.parse(localStorage.getItem(session)).position>=200,session));
    await click(hidden,'#'+id+'-'+key);await click(hidden,'[name=auto-grade][value=show]');
    await shown.waitForFunction(()=>document.querySelector('#progress-detail').textContent==='First try 0/1');
    assert.deepEqual(await saved(),{selected:key,firstCorrect:false,firstSelected:wrong});
    assert.match(await shown.locator('#progress-count').textContent(),/^1 \/ /);
    await hidden.reload();assert.equal(await hidden.locator('#progress-detail').textContent(),'First try 0/1');
    await click(hidden,'#'+id+'-'+key);await click(hidden,'#'+id+'-'+key);
    await shown.waitForFunction(()=>document.querySelector('#progress-detail').textContent==='First try 1/1');
    assert.deepEqual(errors,[[],[]]);
  }finally{await context.close();}
}
async function checkForcedColorMarks(page){
  const choose=(name,value)=>page.locator('[name='+name+'][value='+value+']').evaluate(input=>input.click());
  await choose('circle-correct','circle');
  for(const colorScheme of ['light','dark']){
    await page.emulateMedia({forcedColors:'active',colorScheme});
    if(!await page.evaluate(()=>matchMedia('(forced-colors: active)').matches))break;
    for(const hidden of [false,true]){
      await choose('auto-grade',hidden?'hide':'show');await settle(page);
      const paint=await page.evaluate(()=>{
        const sample=document.createElement('span');sample.style.cssText='forced-color-adjust:none;color:CanvasText';
        document.querySelector('.paper').append(sample);const ink=getComputedStyle(sample).color;
        sample.style.cssText='border:1px solid var(--neutral);background:transparent';
        const neutral=getComputedStyle(sample).borderTopColor,clear=getComputedStyle(sample).backgroundColor;sample.remove();
        const options=[...document.querySelectorAll('.paper .answer-radio:checked+.option')];
        const mark=(node,pseudo)=>{
          const s=getComputedStyle(node,pseudo);
          return {ink:s.backgroundColor,border:s.borderTopColor,ring:s.borderTopStyle,mask:s.maskImage,content:s.content};
        };
        return {ink,neutral,clear,answers:options.map(o=>mark(o.querySelector('.printed-choice,.option-number:not(.sr-only)'),'::before')),
          questions:options.map(o=>mark(o.closest('.question').querySelector('.question-no:not(.sr-only),.inline-question-no'),'::after')),
          previews:[...document.querySelectorAll('.mark-preview[data-style=number] .option-number')].map(n=>mark(n,'::before'))};
      });
      const visible=m=>m.content==='""'&&m.mask!=='none'&&m.ink===paint.ink;
      assert.equal(paint.answers.length,2);assert.equal(paint.previews.length,2);
      assert.ok(paint.previews.every(visible),colorScheme+' forced-color previews');
      if(hidden){
        assert.ok(paint.answers.every(m=>m.mask==='none'&&m.ink===paint.clear&&m.ring==='solid'&&m.border===paint.neutral),colorScheme+' neutral rings');
        assert.ok(paint.questions.every(m=>m.content==='none'));
      }else{
        assert.ok([...paint.answers,...paint.questions].every(visible),colorScheme+' forced-color answer and question marks');
      }
    }
  }
  await page.emulateMedia({forcedColors:null,colorScheme:null});
  await choose('auto-grade','show');await choose('circle-correct','hide');
}
async function checkNumberMarks(browser){
  const page=await browser.newPage(),errors=await route(page);
  const click=selector=>page.locator(selector).first().evaluate(el=>el.click());
  const marks=()=>page.evaluate(()=>[...document.querySelectorAll(
    '.answer-radio:checked + .option, .mark-preview[data-style=number] .sample-option'
  )].map(option=>{
    const number=option.querySelector('.printed-choice')||option.querySelector('.option-number');
    const style=getComputedStyle(number,'::before');
    return {column:option.style.getPropertyValue('--number-column'),pose:option.style.getPropertyValue('--number-jitter'),
      content:style.content,mask:style.maskImage,row:style.maskPosition.split(' ').at(-1),preview:option.matches('.sample-option'),
      correct:(option.dataset.correct||option.previousElementSibling.dataset.correct)==='true'};
  }));
  try{
    await page.goto(origin+'/papers/N2_1999.html');await settle(page);
    await click('[name=marking][value=number]');
    await click('.question .answer-radio[data-correct=true]');
    await click('#reading-q019 .answer-radio[data-correct=false]');
    const initial=await marks();
    assert.equal(initial.length,4);
    for(const mark of initial){
      assert.match(mark.mask,/data:image\/svg\+xml/);assert.equal(mark.content,'""');
      assert.equal(mark.row,mark.correct?'0%':'100%');assert.match(mark.column,/^(?:[0-9]|1[0-5])$/);
      const [,x,y,angle]=mark.pose.match(/^translate\(([-\d.]+)%, ([-\d.]+)%\) rotate\(([-\d.]+)deg\)$/);
      const limit=(mark.correct?2:1.5)*100/48+.00005;
      assert.ok(Math.abs(x)<=limit&&Math.abs(y)<=limit);
      assert.ok(mark.correct?angle>=0&&angle<=360:Math.abs(angle)<=5);
    }
    await checkForcedColorMarks(page);
    const number=page.locator('.answer-radio:checked+.option .option-number:not(.sr-only)').first();
    const centered=()=>number.evaluate(n=>{
      const digit=document.createRange();digit.selectNodeContents(n);
      const ink=digit.getBoundingClientRect(),anchor=n.getBoundingClientRect();
      return Math.abs((ink.left+ink.right-anchor.left-anchor.right)/2)<.1;
    });
    assert.ok(await centered());
    await page.evaluate(()=>{for(const [id,value] of [['text-size',160],['paper-zoom',75]]){
      const slider=document.getElementById(id);slider.value=value;slider.dispatchEvent(new Event('input',{bubbles:true}));
    }});
    await settle(page);assert.ok(await centered());
    await click('[name=marking][value=cell]');await click('[name=marking][value=number]');
    assert.deepEqual(await marks(),initial,'Sizing and theme switches preserve the page seed');
    await click('[name=auto-grade][value=hide]');
    const selections=(await marks()).filter(mark=>!mark.preview);
    assert.ok(selections.every(mark=>mark.mask==='none'),'Both paper selections use the neutral ring');
    await click('[name=auto-grade][value=show]');await page.reload();await settle(page);
    const restored=await marks();assert.equal(restored.length,4);
    assert.ok(restored.every(mark=>mark.pose&&mark.content==='""'));
    assert.notDeepEqual(restored.map(m=>m.pose),initial.map(m=>m.pose),'A new document gets fresh ink');
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
}

async function checkChronologyChoices(browser){
  const page=await browser.newPage(),errors=await route(page);
  const question=page.locator('#reading-q010');
  try{
    await page.goto(origin+'/papers/N2_1996.html');
    for(const [width,percent] of [[1280,0],[320,0],[320,225],[390,275],[320,275]]){
      await page.setViewportSize({width,height:844});
      if(percent)await page.locator('#text-size').evaluate((input,size)=>{
        input.value=size;input.dispatchEvent(new Event('input',{bubbles:true}));
      },percent);
      else await page.locator('#auto-text').evaluate(button=>button.click());
      await settle(page);
      const layout=await question.evaluate(q=>{
        const paper=q.closest('.paper-frame'),frame=paper.getBoundingClientRect();
        const viewport=q.querySelector('.chronology-scroll')||paper;
        viewport.scrollLeft=0;
        const bounds=viewport.getBoundingClientRect();
        const rows=[...q.querySelectorAll('.option-text>.visual-only')];
        const range=document.createRange();
        const glyph=cell=>{range.selectNodeContents(cell);return range.getBoundingClientRect();};
        const cells=rows.map(row=>[...row.children]);
        const separated=cells.every(row=>row.every((cell,i)=>{
          const ink=glyph(cell),box=cell.getBoundingClientRect();
          return ink.width>0&&ink.left>=box.left-1&&ink.right<=box.right+1&&(!i||ink.left>=glyph(row[i-1]).right);
        }));
        const aligned=cells.every(row=>Math.abs(row[4].getBoundingClientRect().left-cells[0][4].getBoundingClientRect().left)<1);
        const firstVisible=cells.every(row=>glyph(row[0]).left>=bounds.left-1&&glyph(row[0]).right<=bounds.right+1);
        viewport.scrollLeft=viewport.scrollWidth;
        const lastVisible=cells.every(row=>glyph(row[6]).left>=bounds.left-1&&glyph(row[6]).right<=bounds.right+1);
        viewport.scrollLeft=0;
        const style=getComputedStyle(rows[0]);
        return {sequences:rows.map(row=>row.textContent),separated,aligned,firstVisible,lastVisible,
          contained:bounds.left>=frame.left-1&&bounds.right<=frame.right+1,
          scrolls:viewport!==paper&&viewport.scrollWidth>viewport.clientWidth+1,
          printed:style.gridTemplateColumns.split(' ').every(track=>Math.abs(parseFloat(track)-2*parseFloat(style.fontSize))<.1)};
      });
      const setting=width+'px at '+(percent?percent+'%':'Auto');
      assert.deepEqual(layout.sequences,['d−c−a−b','d−b−a−c','b−d−a−c','b−c−a−d']);
      assert.ok(layout.separated&&layout.aligned,'Chronology glyphs and boxed a at '+setting);
      assert.ok(layout.contained&&layout.firstVisible&&layout.lastVisible,'Reachable chronology choices at '+setting);
      if(!percent)assert.equal(layout.scrolls,false,'Unnecessary scrolling at '+setting);
      if(width===1280)assert.ok(layout.printed,'Printed chronology column widths');
    }
    const viewport=question.locator('.chronology-scroll');
    if(await viewport.evaluate(view=>view.scrollWidth>view.clientWidth+1)){
      await viewport.press('ArrowRight');
      await page.waitForFunction(()=>document.querySelector('#reading-q010 .chronology-scroll').scrollLeft>0);
      await viewport.evaluate(view=>{view.scrollLeft=0;});
    }
    await question.locator('label[for=reading-q010-1] .option-number').click();
    await question.locator('input[value="1"]').focus();await page.keyboard.press('ArrowDown');
    assert.equal(await question.locator('input:checked').getAttribute('data-correct'),'true');
    assert.equal(await question.locator('input[value="2"]').isChecked(),true);
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
}

async function checkMarginPlacement(browser){
  const page=await browser.newPage(),errors=await route(page);
  const click=selector=>page.locator(selector).first().evaluate(el=>el.click());
  try{
    for(const [unit,ids] of [
      ['N1_07_2026',['vocab-q001']],
      ['N2_1996',['reading-q010']],
      ['N2_1999',['vocab-q001','vocab-q004','reading-q019']],
      ['N3_1991',['reading-q031','reading-q041']],
      ['N3_1993',['reading-q046']]
    ]){
      await page.goto(origin+'/papers/'+unit+'.html');
      await click('[name=marking][value=margin]');
      await click('[name=circle-correct][value=circle]');
      for(const [width,text,zoom] of [[1440,100,100],[390,165,85]]){
        await page.setViewportSize({width,height:900});
        await page.evaluate(([text,zoom])=>{
          for(const [id,value] of [['text-size',text],['paper-zoom',zoom]]){
            const input=document.getElementById(id);input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));
          }
        },[text,zoom]);
        await settle(page);
        for(const id of ids){
          const q=page.locator('#'+id);
          await click('#'+id+' .answer-radio[data-correct=false]');
          const state=await q.evaluate(q=>{
            const mark=q.querySelector('.margin-answer').getBoundingClientRect();
            const numbers=[...q.querySelectorAll('.option-number:not(.sr-only),.printed-choice')];
            const centers=numbers.map(n=>{
              const box=n.getBoundingClientRect(),printed=getComputedStyle(n).getPropertyValue('--printed-y');
              return box.top+box.height*(printed?parseFloat(printed)/100:.5);
            });
            const target=q.querySelector('.inline-question-no,.question-no:not(.sr-only)');
            const cross=getComputedStyle(target,'::after');
            return {error:mark.top+mark.height/2-centers.reduce((a,b)=>a+b,0)/centers.length,
              clear:mark.right<q.querySelector('.options-grid').getBoundingClientRect().left,
              content:cross.content,mask:cross.maskImage,row:cross.maskPosition.split(' ').at(-1)};
          });
          assert.ok(Math.abs(state.error)<1&&state.clear,unit+' '+id+' at '+width+'px: '+JSON.stringify(state));
          assert.equal(state.content,'""');assert.match(state.mask,/data:image\/svg\+xml/);assert.equal(state.row,'100%');
          await click('#'+id+' .answer-radio[data-correct=true]');
          const circle=await q.locator('.inline-question-no,.question-no:not(.sr-only)').evaluate(n=>{
            const ink=getComputedStyle(n,'::after');
            return [ink.content,ink.maskPosition.split(' ').at(-1)];
          });
          assert.deepEqual(circle,['""','0%'],unit+' '+id+' correct');
        }
      }
    }
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
}
async function checkSpoiling(browser,rubi){
  const unit='N1_workbook_2018',rows=questions(unit),mobile=rubi==='hide';
  const context=await browser.newContext({viewport:{width:mobile?390:1280,height:800},hasTouch:mobile,reducedMotion:'reduce'});
  const page=await context.newPage(),errors=await route(page);
  const click=selector=>page.locator(selector).first().evaluate(node=>node.click());
  const select=(name,value)=>click('[name="'+name+'"][value="'+value+'"]');
  const checked=()=>page.locator('.answer-radio:checked').count();
  const dialog=page.locator('#paper-action-dialog');
  const optional=page.locator('[data-paper-action]:visible');
  try{
    await page.goto(origin+'/papers/'+unit+'.html');await setRubi(page,rubi);
    await settle(page);
    assert.equal(await optional.count(),0);
    assert.equal(await page.locator('#clear-answers').isVisible(),true);
    const question=page.locator('.question:has(.star-solution)').first();
    const id=await question.getAttribute('id'),key=Number(await question.getAttribute('data-key')),wrong=key%4+1;
    const choose=value=>click('#'+id+'-'+value);
    const order=question.locator('.star-solution'),extra=question.locator('[data-spoiled]');
    const styles=()=>question.evaluate(q=>{
      const option=q.querySelector('[data-correct=true]+.option'),number=option.querySelector('.option-number'),word=option.querySelector('.option-text');
      const snapshot={};
      for(const input of document.querySelectorAll('[name=marking]')){
        input.click();
        const box=getComputedStyle(option),text=getComputedStyle(word),ring=getComputedStyle(number,'::before');
        snapshot[input.value]=[box.outlineColor,box.backgroundColor,box.borderRadius,text.color,text.textShadow,text.webkitTextStroke,ring.content,ring.borderTopColor,getComputedStyle(number,'::after').display];
      }
      return snapshot;
    });
    await choose(wrong);
    assert.equal(await extra.count(),0);
    await select('auto-spoil','yes');
    assert.equal(await extra.inputValue(),String(key));
    assert.equal(await extra.isChecked(),false);
    assert.equal(await checked(),1);
    assert.equal(await order.isVisible(),true);
    const graded=await styles();
    const gutter=()=>question.locator('.margin-answer').evaluate(mark=>{
      const selected=getComputedStyle(mark,'::before'),revealed=mark.querySelector('.spoiled-margin');
      const label=mark.closest('.question').querySelector('.question-no');
      const box=mark.getBoundingClientRect(),right=revealed?.getBoundingClientRect();
      return {selected:selected.content,revealed:revealed?.textContent??null,
        pairFits:right?right.left>box.left+box.width/3&&Math.abs((right.top+right.bottom-box.top-box.bottom)/2)<1:false,
        sameInk:revealed?selected.color===getComputedStyle(revealed).color:false,
        cross:getComputedStyle(label,'::after').content,symbol:getComputedStyle(mark,'::after').content};
    });
    const visiblePair={selected:'"'+wrong+'"',revealed:String(key),pairFits:true,sameInk:false,cross:'""',symbol:'none'};
    assert.deepEqual(await gutter(),visiblePair);
    await select('star-behavior','hide');assert.equal(await order.isVisible(),false);
    await select('star-behavior','show');await select('auto-grade','hide');
    const neutral=await styles();
    await select('marking','number');
    const number=question.locator('.answer-radio:checked + .option .option-number');
    assert.equal(await number.evaluate(n=>getComputedStyle(n,'::before').transform),'none','Hidden grades use the neutral number ring');
    await select('marking','margin');
    assert.equal(await order.isVisible(),true);
    assert.equal(await question.locator('.option-feedback:visible').count(),0);
    const neutralPair={...visiblePair,sameInk:true,cross:'none'};
    assert.deepEqual(await gutter(),neutralPair,'Exam mode keeps the selected and revealed digits in order');
    await click('[data-grade]');await click('#score-dialog [data-dialog-close]');
    assert.deepEqual(await gutter(),visiblePair);
    await click('[data-grade]');assert.deepEqual(await gutter(),neutralPair);
    await choose(key);assert.equal(await extra.count(),0);assert.equal(await checked(),1);
    assert.deepEqual(await styles(),neutral,'Neutral revealed and selected choices use the same twelve styles');
    await select('auto-grade','show');
    assert.deepEqual(await styles(),graded,'Revealed correct choices use the real markings');
    assert.equal((await gutter()).cross,'none','A corrected question has a plain label');
    await choose(key);assert.equal(await checked(),0);assert.equal(await order.isVisible(),false);
    await choose(wrong);await page.reload();await settle(page);
    assert.equal(await extra.count(),1);
    await select('unclick-answer','disable');await choose(wrong);assert.equal(await extra.count(),1);
    await select('unclick-answer','allow');await choose(wrong);assert.equal(await extra.count(),0);
    await select('spoil-all','yes');await select('auto-grade','hide');
    assert.equal(await optional.count(),3);
    const edges=await page.evaluate(()=>{
      const rect=selector=>document.querySelector(selector).getBoundingClientRect();
      const top=rect('[data-practice=top]'),grade=rect('[data-practice=top] [data-grade]');
      return [rect('[data-practice=top] [data-paper-action=spoil]').left-rect('.paper-end [data-paper-action=spoil]').left,
        rect('[data-practice=top] [data-paper-action=clear]').right-rect('#clear-answers').right,(grade.left+grade.right-top.left-top.right)/2];
    });
    assert.ok(edges.every(x=>Math.abs(x)<1),'Top and bottom actions share their insets and grading is centered');
    const topSpoil=page.locator('[data-practice=top] [data-paper-action=spoil]');
    await topSpoil.click();
    assert.equal(await dialog.locator('h2').textContent(),'are you sure?');
    assert.equal(await dialog.locator('.table-flip span').first().textContent(),'(╯°□°)╯︵ ┻━┻');
    const cancel=dialog.locator('#cancel-paper-action');
    await dialog.locator('input').check();
    if(!mobile){
      await cancel.hover();assert.equal(await dialog.locator('.table-flip span').last().isVisible(),true);
    }
    await cancel.evaluate(el=>el.addEventListener('click',()=>{window.cancelPreview=el.closest('dialog').open&&getComputedStyle(document.querySelector('.table-flip span+span')).display!=='none';},{once:true}));
    if(mobile)await cancel.tap();else await cancel.click();
    assert.equal(await page.evaluate(()=>window.cancelPreview),true);
    await dialog.waitFor({state:'hidden'});assert.equal(await checked(),0);
    assert.equal(await topSpoil.evaluate(el=>document.activeElement===el),true);
    assert.equal(await page.locator('[name=clear-spoil-warning]:checked').inputValue(),'show');
    // A neutral bulk fill stays pending until the first explicit grade.
    await click('.paper-end [data-paper-action=spoil]');await click('#confirm-paper-action');
    const paperKey=await page.evaluate(prefix=>Object.keys(localStorage).find(k=>k.startsWith(prefix+'paper3:')),prefix);
    const savedAnswers=()=>page.evaluate(k=>JSON.parse(localStorage[k]).answers,paperKey);
    assert.equal(Object.values(await savedAnswers()).filter(a=>'firstCorrect' in a).length,0);
    await click('[data-grade]');await click('#score-dialog [data-dialog-close]');
    assert.equal(Object.values(await savedAnswers()).filter(a=>a.firstCorrect).length,70);
    await click('#clear-answers');
    assert.equal(await cancel.textContent(),'Cancel');assert.equal(await dialog.locator('#confirm-paper-action').textContent(),'Clear');
    await click('#confirm-paper-action');await select('auto-grade','show');
    await page.evaluate(rows=>rows.slice(0,40).forEach((q,i)=>document.getElementById(q.id+'-'+(i<31?q.key:q.key%4+1)).click()),rows);
    assert.equal(await page.locator('#progress-detail').textContent(),'First try 31/40');
    await click('.paper-end [data-paper-action=spoil]');await dialog.locator('input').check();await click('#confirm-paper-action');
    assert.equal(await page.locator('#progress-detail').textContent(),'First try 61/70');
    assert.equal(await page.locator('#progress-count').textContent(),'70 / 70');
    assert.equal(await page.locator('#timer-banner').getAttribute('data-paused'),'true');
    const last=rows.at(-1);await click('#'+last.id+'-'+last.key);
    assert.equal(await page.locator('#progress-detail').textContent(),'First try 60/69');
    await click('[data-practice=top] [data-paper-action=spoil]');assert.equal(await dialog.isVisible(),false);
    await click('[data-paper-action=clear]');assert.equal(await checked(),0);
    assert.equal(await page.locator('#timer-banner').getAttribute('data-paused'),'false');
    assert.equal(await page.locator('[name=timer-reset-warning]:checked').inputValue(),'show');
    await select('spoil-all','no');await select('clear-spoil-warning','show');await choose(wrong);
    const clear=page.locator('#clear-answers');
    await clear.click();await cancel.click();assert.equal(await checked(),1);
    assert.equal(await clear.evaluate(el=>document.activeElement===el),true);
    await select('spoil-all','yes');
    // Reopen the shared dialog before the close event from Clear is delivered.
    await page.evaluate(()=>{
      const dialog=document.querySelector('#paper-action-dialog');
      document.querySelector('#clear-answers').click();
      const closed=new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
      document.querySelector('#confirm-paper-action').click();
      document.querySelector('.paper-end [data-paper-action=spoil]').click();
      return closed;
    });
    assert.equal(await dialog.isVisible(),true);
    await click('#confirm-paper-action');
    assert.equal(await checked(),rows.length);
    assert.equal(await dialog.isVisible(),false);
    assert.deepEqual(errors,[]);
  }finally{await context.close();}
}
async function checkTimedPaper(browser,rubi){
  const unit='N1_workbook_2018',rows=questions(unit),first=rows[0],second=rows[1];
  const context=await browser.newContext({viewport:{width:rubi==='show'?1280:390,height:900}});
  const page=await context.newPage(),errors=await route(page);
  await context.addInitScript(()=>{
    Date.now=()=>Number(localStorage.getItem('test-clock')??Date.UTC(2026,10,20));
    window.advancePracticeTime=seconds=>{
      localStorage.setItem('test-clock',String(Date.now()+seconds*1000));
      window.dispatchEvent(new Event('focus'));
    };
  });
  const click=selector=>page.locator(selector).first().evaluate(node=>node.click());
  const answer=(q,value)=>page.locator('label[for="'+q.id+'-'+value+'"]').click();
  const grade=()=>click('[data-grade]');
  const closeScore=()=>click('#score-dialog [data-dialog-close]');
  const advance=seconds=>page.evaluate(n=>window.advancePracticeTime(n),seconds);
  const setTime=(name,value)=>page.evaluate(([name,value])=>{
    document.querySelector('#timer-'+name).value=value;
    document.querySelector('#timer-'+name+'-form').requestSubmit();
  },[name,value]);
  try{
    await page.goto(origin+'/papers/'+unit+'.html');await setRubi(page,rubi);
    assert.equal(await page.locator('[name=unclick-answer]:checked').inputValue(),'allow');
    const settings=await page.locator('[data-settings=behavior]').evaluate(root=>({
      headings:[...root.querySelectorAll('h3')].map(h=>h.textContent),
      labels:[...root.querySelectorAll('[name=unclick-answer]+span')].map(el=>el.firstChild.textContent),
      descriptions:[...root.querySelectorAll('[name=unclick-answer]+span small')].map(el=>el.textContent),
      font:getComputedStyle(root.querySelector('.unclick-click')).font,
      reference:getComputedStyle(root.querySelector('[name=auto-grade][value=hide]+span small')).font
    }));
    assert.deepEqual(settings.headings,['answer mode','unclick answer','STAR behavior','auto-spoil','spoil all','clear/spoil warning']);
    assert.deepEqual(settings.labels,['allow','disable']);
    assert.deepEqual(settings.descriptions,['click again to unclick',"don't allow unclick"]);
    assert.equal(settings.font,settings.reference);
    const wrong=first.key%4+1,nextWrong=wrong%4+1;
    await answer(first,wrong);
    const writes=await page.evaluate(id=>{
      const observer=new MutationObserver(()=>{});
      observer.observe(document.querySelector('#progress'),{subtree:true,childList:true,characterData:true,attributes:true});
      document.getElementById(id).click();
      const count=observer.takeRecords().length;observer.disconnect();return count;
    },first.id+'-'+nextWrong);
    assert.equal(writes,0,'Switching between incorrect choices must reuse the progress display');
    assert.equal(await page.locator('#'+first.id+'-'+nextWrong).isChecked(),true);
    await answer(first,first.key);
    assert.match(await page.locator('#progress').getAttribute('aria-label'),/First try 0\/1/);
    await answer(first,first.key);
    assert.equal(await page.locator('.answer-radio:checked').count(),0);
    assert.doesNotMatch(await page.locator('#progress').getAttribute('aria-label'),/First try/);
    await answer(first,first.key);
    assert.match(await page.locator('#progress').getAttribute('aria-label'),/First try 1\/1/);
    await click('[name=unclick-answer][value=disable]');await page.reload();
    await answer(first,first.key);assert.equal(await page.locator('.answer-radio:checked').count(),1);
    await click('[name=unclick-answer][value=allow]');
    await page.locator('#'+first.id+'-'+first.key).focus();await page.keyboard.press('Space');
    assert.equal(await page.locator('.answer-radio:checked').count(),0,'Space clears the selected radio');
    await page.keyboard.press('Space');await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('.answer-radio:checked').count(),1);
    assert.equal(await page.locator('#'+first.id+'-'+first.key).isChecked(),false);
    await answer(first,first.key);await answer(second,second.key%4+1);
    await click('[name=auto-grade][value=hide]');
    await click('[name=timer-enabled][value=no]');
    await advance(5519);await grade();
    assert.equal(await page.locator('#score-total').textContent(),'Subtotal: 1 / 120  ( 語彙 C • 文法 C )');
    assert.equal(await page.locator('#score-time').textContent(),'1:31:59 / 1:50:00');
    assert.equal(await page.locator('#score-real-time').textContent(),'1:31:59 / 1:50:00');
    assert.equal(await page.locator('#score-sections tr').first().locator('td').last().textContent(),'Simple linear');
    assert.equal(await page.locator('#score-explanation').innerText(),[
      'Simple linear: correct answers ÷ scored questions × the section maximum.',
      'Time used: stops when you attempted the last question.','Real time: snapshots when you click Grade now.'
    ].join('\n'));
    const breakdown=await page.locator('#score-sections tr').first().locator('td').nth(1).evaluate(cell=>({
      text:cell.textContent,correct:cell.querySelector('.score-correct').textContent,wrong:cell.querySelector('.score-wrong').textContent,
      correctColor:getComputedStyle(cell.querySelector('.score-correct')).color,wrongColor:getComputedStyle(cell.querySelector('.score-wrong')).color,
      correctTheme:getComputedStyle(document.querySelector('.unclick-click')).color,wrongTheme:getComputedStyle(document.querySelector('.unclick-clear')).color
    }));
    assert.equal(breakdown.text,'1 correct · 1 wrong · 43 unanswered');
    assert.equal(breakdown.correct,'1 correct');assert.equal(breakdown.wrong,'1 wrong');
    assert.equal(breakdown.correctColor,breakdown.correctTheme);assert.equal(breakdown.wrongColor,breakdown.wrongTheme);
    assert.equal(await page.locator('#score-time').getAttribute('data-overtime'),'false');
    assert.equal(await page.locator('#score-warning').textContent(),'Warning: 68 unanswered questions. The timer is still running down.');
    await advance(1081);assert.equal(await page.locator('#score-time').textContent(),'1:50:00 / 1:50:00');
    assert.equal(await page.locator('#score-time').getAttribute('data-overtime'),'false');
    await advance(1264);assert.equal(await page.locator('#score-time').textContent(),'2:11:04 / 1:50:00');
    assert.equal(await page.locator('#score-real-time').textContent(),'1:31:59 / 1:50:00');
    assert.equal(await page.locator('#score-real-time').getAttribute('data-overtime'),'false');
    assert.equal(await page.locator('#score-time').getAttribute('data-overtime'),'true');
    assert.match(await page.locator('#score-warning').textContent(),/overtime/);
    assert.equal(await page.locator('#time-up-dialog').isVisible(),false);
    await closeScore();await grade(); // Hide grade before continuing.
    await click('[name=timer-enabled][value=yes]');
    if(await page.locator('#time-up-dialog').isVisible())await click('#time-up-dialog [data-dialog-close]');
    assert.equal(await page.locator('#timer-display').textContent(),'0:00:00');
    await click('[data-timer-action=reset]');await click('#confirm-timer-reset');await click('[name=timer-enabled][value=no]');
    await advance(600);await click('[name=timer-enabled][value=yes]');
    assert.equal(await page.locator('#timer-display').textContent(),'1:40:00');
    if(rubi==='show')await click('[name=auto-grade][value=show]');
    await advance(25*60);
    await page.evaluate(()=>{
      for(const q of document.querySelectorAll('.question[data-question-id]')){
        if(!q.querySelector(':checked'))q.querySelector('.answer-radio').click();
      }
    });
    await advance(4*60);assert.equal(await page.locator('#timer-display').textContent(),'1:15:00');
    const frozenMessage='You have attempted every question in the paper, your timer has been frozen.';
    for(const [mode,message] of [
      ['show',frozenMessage],
      ['hide',frozenMessage+' Real time is still running until the moment you click Grade now.']
    ]){
      await click('[name=auto-grade][value='+mode+']');
      for(const scope of ['#timer-banner','#timer-settings']){
        await click(scope+' [data-timer-action=pause]');
        assert.equal(await page.locator('#timer-frozen-dialog').isVisible(),true);
        assert.equal(await page.locator('#timer-frozen-description').textContent(),message);
        assert.equal(await page.locator('#timer-frozen-time').textContent(),'0:35:00 / 1:50:00');
        await click('#timer-frozen-dialog [data-dialog-close]');
      }
    }
    await answer(second,second.key);await grade();
    assert.equal(await page.locator('#score-time').textContent(),'0:35:00 / 1:50:00');
    assert.equal(await page.locator('#score-real-time').textContent(),'0:39:00 / 1:50:00');
    assert.equal(await page.locator('[data-grade]').first().textContent(),'Hide grade');
    await advance(60);await closeScore();await grade();await advance(3*60);await grade();
    assert.equal(await page.locator('#score-real-time').textContent(),'0:43:00 / 1:50:00');
    await page.goto(origin+'/levels/N1.html');await advance(24*3600);
    await page.goto(origin+'/papers/'+unit+'.html');await grade();
    assert.equal(await page.locator('#score-time').textContent(),'0:35:00 / 1:50:00');
    assert.equal(await page.locator('#score-real-time').textContent(),'24:43:00 / 1:50:00');
    assert.equal(await page.locator('#score-real-time').getAttribute('data-overtime'),'true');
    assert.equal(await page.locator('#time-up-dialog').isVisible(),false);
    await closeScore();await grade();
    await click('[name=timer-direction][value=up]');await setTime('current','2:11:04');await click('[data-timer-action=pause]');
    assert.equal(await page.locator('#timer-frozen-time').textContent(),'2:11:04 / 1:50:00');
    assert.equal(await page.locator('#timer-frozen-time').getAttribute('data-overtime'),'true');
    await click('#timer-frozen-dialog [data-dialog-close]');await click('[data-timer-action=reset]');await click('#confirm-timer-reset');
    await advance(120);
    assert.equal(await page.locator('#timer-display').textContent(),'0:00:00','Reset preserves a completed paper’s freeze');
    await click('[name=timer-direction][value=down]');
    await setTime('limit','2:00:00');await setTime('current','1:45:00');await advance(30);
    await click('[name=auto-grade][value=hide]');await grade();
    assert.equal(await page.locator('#score-time').textContent(),'0:15:00 / 2:00:00');
    assert.equal(await page.locator('#score-real-time').textContent(),'0:15:30 / 2:00:00');
    assert.equal(await page.locator('#score-warning').isVisible(),false);
    await closeScore();await page.reload();await advance(60);
    assert.equal(await page.locator('#timer-display').textContent(),'1:45:00');
    await answer(first,first.key);await advance(5);
    assert.equal(await page.locator('#timer-display').textContent(),'1:44:55');
    await grade();assert.match(await page.locator('#score-warning').textContent(),/^Warning: 1 unanswered question\./);
    await closeScore();await click('[name=timer-direction][value=up]');await grade();await grade();
    assert.match(await page.locator('#score-warning').textContent(),/counting up/);
    await closeScore();await click('[data-timer-action=pause]');await grade();await grade();
    assert.match(await page.locator('#score-warning').textContent(),/timer is paused/);
    await closeScore();
    if(rubi==='show'){
      const peer=await context.newPage(),peerErrors=await route(peer);
      await peer.goto(page.url());
      await answer(first,first.key);
      await peer.waitForFunction(()=>document.querySelectorAll('.answer-radio:checked').length===70);
      await grade();await grade();
      const submitted=await page.locator('#score-real-time').textContent();
      await peer.locator('label[for="'+first.id+'-'+first.key+'"]').click();
      await peer.locator('#timer-limit-form').evaluate(form=>{
        form.querySelector('input').value='3:00:00';form.requestSubmit();
      });
      await peer.locator('[data-grade]').first().evaluate(button=>button.click());
      assert.match(await peer.locator('#score-real-time').textContent(),/ \/ 3:00:00$/);
      await page.bringToFront();
      await page.waitForFunction(()=>document.querySelectorAll('.answer-radio:checked').length===69&&document.querySelector('#score-time').textContent.endsWith(' / 3:00:00'));
      assert.equal(await page.locator('#score-real-time').textContent(),submitted,'Another tab cannot rewrite the open report’s snapshot or its limit');
      await closeScore();
      await peer.close();await page.reload();
      assert.equal(await page.locator('.answer-radio:checked').count(),69);
      assert.equal(await page.locator('#timer-banner').getAttribute('data-paused'),'true');
      assert.deepEqual(peerErrors,[]);
    }
    assert.deepEqual(errors,[]);
  }finally{await context.close();}
}
async function checkHistoricalScoring(browser){
  const page=await browser.newPage(),errors=await route(page);
  const click=selector=>page.locator(selector).first().evaluate(button=>button.click());
  const methods=()=>page.locator('#score-sections tr td:last-child').allTextContents();
  try{
    const unit='N1_1996',rows=questions(unit);
    const selectCorrect=id=>click('#'+id+'-'+rows.find(q=>q.id===id).key);
    await page.goto(origin+'/papers/'+unit+'.html');await click('[name=auto-grade][value=hide]');
    await selectCorrect('vocab-q001');await click('[data-grade]');
    const vocabulary=page.locator('#score-sections tr').first().locator('td').first();
    assert.equal(await vocabulary.textContent(),'1 / 100');
    assert.deepEqual(await methods(),['Verified historical weights','Verified historical weights']);
    await click('#score-dialog [data-dialog-close]');await click('[data-grade]');
    await selectCorrect('vocab-q001');await selectCorrect('vocab-q041');await click('[data-grade]');
    assert.equal(await vocabulary.textContent(),'2 / 100');
    await page.goto(origin+'/papers/N4_2001.html');await click('[data-grade]');
    assert.deepEqual(await methods(),['Verified historical weights','Simple linear']);
    assert.match(await page.locator('#score-source a').getAttribute('href'),/N_3-4_2001\.pdf$/);
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
}
async function checkLlmLoading(browser){
  const context=await browser.newContext(),page=await context.newPage(),errors=await route(page);
  const requests=[];
  page.on('request',r=>{if(r.url().includes('/assets/questions/'))requests.push(new URL(r.url()).pathname);});
  const visit=unit=>page.goto(origin+'/papers/'+unit+'.html');
  const click=selector=>page.locator(selector).evaluate(node=>node.click());
  const toggle=value=>click('[name=llm-enabled][value='+value+']');
  const first='N5_sample_2009',second='N3_workbook_2018',file=unit=>'/assets/questions/'+unit+'.js';
  await context.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copiedExport=text;}}}));
  let release;
  try{
    // A saved/default enabled reader starts the export while the main bundle is still downloading.
    const appGate=new Promise(resolve=>{release=resolve;});
    await page.route('**/assets/app.js?*',async r=>{await appGate;await r.fallback();});
    const early=page.waitForRequest(r=>new URL(r.url()).pathname===file(first));
    const opened=visit(first);
    await early;release();await opened;await page.unroute('**/assets/app.js?*');
    assert.deepEqual(requests,[file(first)]);
    await toggle('no');await visit(second);await page.reload();
    assert.deepEqual(requests,[file(first)]);
    assert.equal(await page.locator('#llm-export').isHidden(),true);
    const [correct,q]=questions(second),wrong=q.key===1?2:1;
    await click('#'+correct.id+'-'+correct.key);
    await click('#'+q.id+'-'+wrong);
    assert.match(await page.locator('#progress-count').textContent(),/^1 \/ /);
    const gate=new Promise(resolve=>{release=resolve;});
    await page.route('**'+file(second)+'?*',async r=>{await gate;await r.fallback();});
    const started=page.waitForRequest(r=>new URL(r.url()).pathname===file(second));
    await toggle('yes');await started;
    const edit=text=>page.locator('#llm-paper-prompt').evaluate((el,value)=>{
      el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));
    },text);
    await toggle('no');await toggle('yes');await edit('click-time prompt');await click('#llm-export');
    await edit('later prompt');await click('#'+q.id+'-'+wrong);
    release();await page.waitForFunction(()=>window.copiedExport);
    const copied=await page.evaluate(()=>window.copiedExport);
    assert.ok(copied.startsWith('click-time prompt'));
    const payload=JSON.parse(copied.slice(copied.indexOf('{'),copied.lastIndexOf('}')+1));
    const exported=payload.sections.flatMap(s=>s.groups.flatMap(g=>g.questions));
    assert.deepEqual(exported.map(q=>[q.id,q.user_answer]),[[q.id,wrong]]);
    assert.deepEqual(requests,[file(first),file(second)]);

    await page.unroute('**'+file(second)+'?*');
    // A stale same-unit export and a failed retry must leave grading available.
    let attempt=0;
    await page.route('**'+file(first)+'?*',r=>{
      attempt++;
      if(attempt===1)return r.fulfill({contentType:types['.js'],body:'globalThis.AstraPaperExport={unit:"'+first+'",version:"stale",sections:[]};'});
      if(attempt===2)return r.abort();
      return r.fallback();
    });
    await visit(first);
    assert.equal(attempt,1,'A saved enabled preference starts the download at page load');
    await click('#llm-export');await page.getByText(/Could not load this paper’s export text/).waitFor();
    assert.equal(attempt,2);assert.equal(await page.evaluate(()=>!!window.copiedExport),false);
    assert.equal(await page.locator('.answer-radio').first().isEnabled(),true);
    await click('#llm-export');await page.waitForFunction(()=>window.copiedExport);
    assert.equal(attempt,3);
    await page.goto(origin+'/index.html');
    assert.equal(requests.length,5,'Non-reader pages have no paper export to load');
    assert.deepEqual(errors,[]);
  }finally{release?.();await context.close();}
}
async function checkLlmPromptVisits(browser){
  const first=origin+'/papers/N1_07_2022.html',second=origin+'/papers/N3_workbook_2018.html';
  const legacy=prefix+'llm-prompt:',template='Study {unit_name}';
  const saved=[
    {name:prefix+'preferences',value:JSON.stringify({remember:true,values:{llmPrompt:template,timerEnabled:false,spacingVersion:2}})},
    {name:legacy+'N1_07_2022',value:'"Old draft"'},{name:legacy+'unopened',value:'null'},
    {name:prefix+'paper2:unopened',value:'{"position":42}'},{name:'other:llm-prompt:keep',value:'keep'}
  ];
  const context=await browser.newContext({storageState:{cookies:[],origins:[{origin,localStorage:saved}]}});
  await context.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copiedExport=text;}}}));
  const page=await context.newPage(),errors=await route(page);
  const editor=page.locator('#llm-paper-prompt'),settingsField=page.locator('#llm-default-prompt');
  const activate=selector=>page.locator(selector).first().evaluate(el=>el.click());
  const saveTemplate=async text=>{
    await page.locator('#settings>summary').click();
    await page.locator('[name=settings-view][value=llm]+span').click();
    await settingsField.fill(text);
    await page.locator('#llm-save').click();await page.locator('#close-settings').click();
  };
  const copiedJson=async()=>{
    await activate('#llm-export');
    const text=await page.evaluate(()=>window.copiedExport),json=JSON.parse(text);
    assert.equal(text,JSON.stringify(json,null,2),'A blank prompt copies plain JSON');
    return json;
  };
  try{
    await page.goto(origin+'/index.html');
    const stored=await page.evaluate(()=>Object.fromEntries(Object.entries(localStorage)));
    assert.ok(!Object.keys(stored).some(key=>key.startsWith(legacy)));
    assert.equal(stored[prefix+'paper2:unopened'],'{"position":42}');
    assert.equal(stored['other:llm-prompt:keep'],'keep');
    await page.goto(first);
    const firstPrompt=template.replace('{unit_name}',await page.locator('#score-title').textContent());
    assert.equal(await editor.inputValue(),firstPrompt);
    await editor.fill('Keep this while Export is hidden');
    await activate('[name=llm-enabled][value=no]');await activate('[name=llm-enabled][value=yes]');
    await activate('[name=auto-grade][value=hide]');await activate('[name=auto-grade][value=show]');
    assert.equal(await editor.inputValue(),'Keep this while Export is hidden');
    await page.goto(second);
    const secondTitle=await page.locator('#score-title').textContent();
    await editor.fill('Another visit');
    await page.goBack();assert.equal(await editor.inputValue(),firstPrompt);
    await page.goForward();assert.equal(await editor.inputValue(),template.replace('{unit_name}',secondTitle));

    // Exercise the restored-document path even when the automation browser disables its history cache.
    await editor.fill('Cached draft');
    await page.evaluate(()=>{
      navigator.clipboard.writeText=async()=>{throw new Error('Permission denied');};
      document.execCommand=()=>false;
    });
    await activate('#llm-export');
    await page.locator('#llm-manual-copy[open]').waitFor();
    await page.evaluate(prefix=>{
      const key=prefix+'preferences',record=JSON.parse(localStorage.getItem(key));
      record.values.llmPrompt='Latest {unit_name}';localStorage.setItem(key,JSON.stringify(record));
      window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
    },prefix);
    assert.equal(await editor.inputValue(),'Latest '+secondTitle);
    assert.equal(await page.locator('#llm-manual-copy').count(),0);
    await page.evaluate(()=>{navigator.clipboard.writeText=async text=>{window.copiedExport=text;};});
    await activate('#remember');
    await editor.fill('Draft while browser saving is off');
    await saveTemplate('My shared prompt');
    await activate('#remember');
    assert.equal(await editor.inputValue(),'Draft while browser saving is off');
    await page.reload();assert.equal(await editor.inputValue(),'My shared prompt');
    for(const [scope,position,value] of [['wrong','beginning',''],['full','end',' \t\n ']]){
      await activate('[name=llm-scope][value='+scope+']');await activate('[name=llm-position][value='+position+']');
      await editor.fill(value);
      assert.equal((await copiedJson()).export_scope,scope);
    }
    await saveTemplate('');await page.goto(first);
    assert.equal(await editor.inputValue(),'');
    assert.equal((await copiedJson()).unit,'N1_07_2022');
    assert.ok(!(await page.evaluate(()=>Object.keys(localStorage))).some(key=>key.startsWith(legacy)));
    await page.locator('#settings>summary').click();await activate('[name=settings-view][value=llm]');
    await fillStorage(page,16);
    const retryPrompt='Review my answers. '.repeat(30),save=page.locator('#llm-save');
    await settingsField.fill(retryPrompt);await save.click();
    assert.equal(await save.isEnabled(),true);assert.equal(await settingsField.inputValue(),retryPrompt);
    assert.equal(await page.locator('#llm-save-error').isVisible(),true);
    assert.equal(await page.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true}))),true);
    await page.evaluate(()=>localStorage.removeItem('quota-test-filler'));await save.click();
    assert.equal(await save.isDisabled(),true);assert.equal(await page.locator('#llm-save-error').isVisible(),false);
    await page.reload();assert.equal(await settingsField.inputValue(),retryPrompt);
    const reset=async(selector='#llm-reset-paper-website')=>{await activate(selector);await activate('#llm-confirm .warning-confirm');};
    const error=page.locator('#llm-paper-reset-error');
    const denyWrites=()=>page.evaluate(()=>{
      window.realSetItem=Storage.prototype.setItem;window.prefAttempts=0;
      Storage.prototype.setItem=function(key,value){
        if(key.endsWith(':preferences')){window.prefAttempts++;throw new DOMException('Denied','SecurityError');}
        return window.realSetItem.call(this,key,value);
      };
    });
    await editor.fill('Keep my paper draft');await denyWrites();
    await page.locator('#settings>summary').click();await activate('[name=settings-view][value=browser]');
    await activate('#reset-preferences');await activate('#reset-preferences-dialog .warning-confirm');
    await page.locator('#close-settings').click();await reset();
    assert.equal(await error.isVisible(),true);assert.equal(await editor.inputValue(),'Keep my paper draft');
    assert.equal(await settingsField.inputValue(),retryPrompt);
    assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).values.llmPrompt,prefix+'preferences'),retryPrompt);
    await page.locator('#settings>summary').click();await activate('[name=settings-view][value=llm]');
    const settingsError=page.locator('#llm-save-error');
    await reset('#llm-reset-default');
    assert.ok(await settingsError.isVisible());assert.ok(await save.isEnabled());
    await save.click();assert.ok(await settingsError.isVisible());
    assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).values.llmPrompt,prefix+'preferences'),retryPrompt);
    await page.evaluate(()=>Storage.prototype.setItem=window.realSetItem);await reset('#llm-reset-default');
    assert.equal(await settingsError.isVisible(),false);
    assert.equal(await page.evaluate(key=>Object.hasOwn(JSON.parse(localStorage.getItem(key)).values,'llmPrompt'),prefix+'preferences'),false);
    await page.locator('#close-settings').click();
    assert.equal(await error.isVisible(),false);assert.equal(await save.isDisabled(),true);
    const builtIn=await editor.inputValue();assert.notEqual(builtIn,'Keep my paper draft');
    await editor.fill('Only this paper changed');await denyWrites();await reset();
    assert.equal(await editor.inputValue(),builtIn);assert.equal(await page.evaluate(()=>window.prefAttempts),0);
    assert.deepEqual(errors,[]);
  }finally{await context.close();}
}
async function checkLlmSettingsVisibility(browser){
  for(const width of [1280,390])for(const name of ['index.html','papers/N1_1991.html']){
    const context=await browser.newContext({viewport:{width,height:844}}),page=await context.newPage(),errors=await route(page);
    const click=selector=>page.locator(selector).evaluate(el=>el.click());
    const prefs=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).values,prefix+'preferences');
    try{
      await page.goto(origin+'/'+name);
      await click('#settings>summary');await click('[name=settings-view][value=llm]');
      await click('[name=llm-scope][value=full]');await click('[name=llm-position][value=end]');
      const field=page.locator('#llm-default-prompt');
      await field.fill('Saved prompt');await click('#llm-save');
      await field.fill('Unsaved prompt');
      if(name.startsWith('papers/'))await page.locator('#llm-paper-prompt').evaluate(el=>{
        el.value='Paper draft';el.dispatchEvent(new Event('input',{bubbles:true}));
      });
      const before=await prefs();
      await click('[name=llm-enabled][value=no]');
      assert.equal(await page.locator('#llm-settings').isVisible(),false);
      assert.equal(await page.locator('label:has([name=llm-enabled][value=yes])').isVisible(),true);
      assert.deepEqual(await prefs(),{...before,llmEnabled:false});
      assert.equal(await field.inputValue(),'Unsaved prompt');
      assert.equal(await page.locator('#llm-save').isEnabled(),true);
      await click('[name=llm-enabled][value=yes]');
      assert.equal(await page.locator('#llm-settings').isVisible(),true);
      assert.equal(await field.inputValue(),'Unsaved prompt');
      assert.deepEqual(await prefs(),before);
      if(name.startsWith('papers/'))assert.equal(await page.locator('#llm-paper-prompt').inputValue(),'Paper draft');
      await field.fill('Saved prompt');await click('[name=llm-enabled][value=no]');await page.reload();
      await click('#settings>summary');await click('[name=settings-view][value=llm]');
      assert.equal(await page.locator('#llm-settings').isVisible(),false);
      await click('[name=llm-enabled][value=yes]');
      assert.equal(await field.inputValue(),'Saved prompt');
      assert.equal(await page.locator('[name=llm-scope][value=full]').isChecked(),true);
      assert.equal(await page.locator('[name=llm-position][value=end]').isChecked(),true);
      assert.deepEqual(errors,[]);
    }finally{await context.close();}
  }
  console.log('PASS LLM settings hide/show and saved/unsaved values at desktop and phone widths');
}
async function checkLlmExport(browser){
  const context=await browser.newContext({viewport:{width:390,height:844}});
  await context.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copiedExport=text;}}});
  });
  const page=await context.newPage(),errors=await route(page);
  const click=selector=>page.locator(selector).click();
  const radio=(name,value)=>click('label:has(>input[name='+name+'][value='+value+'])');
  const settings=async tab=>{
    await click('#settings>summary');
    await radio('settings-view',tab);
  };
  const copy=async()=>{
    await page.evaluate(()=>{window.copiedExport=null;});
    await click('#llm-export');
    const copied=await page.evaluate(()=>window.copiedExport);
    assert.ok(copied,'The button wrote a clipboard message');
    return {copied,data:JSON.parse(copied.split('```json\n')[1].split('\n```')[0])};
  };
  const allQuestions=result=>result.sections.flatMap(s=>s.groups.flatMap(g=>g.questions));
  const choose=(where,id,value)=>where.locator('#'+id+'-'+value).evaluate(input=>input.click());
  const unit='N3_workbook_2018',url=origin+'/papers/'+unit+'.html',title='N3 2018 · Official Practice Workbook Vol. 2';
  try{
    await page.goto(url);
    const editor=page.locator('#llm-paper-prompt'),globalPrompt=page.locator('#llm-default-prompt');
    const builtIn=await globalPrompt.inputValue();
    const widths=async()=>{
      const result=[];
      for(const width of [1280,768,390]){
        await page.setViewportSize({width,height:844});
        result.push(await editor.evaluate(node=>node.getBoundingClientRect().width));
      }
      return result;
    };
    assert.equal(await editor.inputValue(),builtIn.replace('{unit_name}',title));
    assert.equal(await page.locator('#llm-paper-help').textContent(),'Edits last until you reload or leave this paper. To change the starting prompt for future visits, use Settings → LLM.');
    assert.equal(await page.locator('[data-practice=bottom] #llm-export').isVisible(),true);
    const paperWidths=await widths();
    const blank=(await copy()).data;
    assert.deepEqual([blank.correct_answers,blank.total_questions,blank.sections],[0,questions(unit).length,[]]);
    const resetLabels=['reset settings prompt','reset website prompt'];
    assert.deepEqual(await page.locator('.llm-paper-editor .button-row button').allTextContents(),resetLabels);
    const gap=selector=>page.locator(selector).evaluate(el=>getComputedStyle(el).columnGap);
    assert.equal(await gap('.llm-paper-editor .button-row'),await gap('.browser-actions'));
    assert.deepEqual(await page.locator('[name=settings-view]+span').allTextContents(),['paper','behavior','marking','theme','timer','LLM','browser']);
    await settings('llm');
    assert.deepEqual(await page.locator('[data-settings=llm] h3').allTextContents(),['LLM','export behavior','insert location','prompt']);
    assert.deepEqual(await page.locator('[name=llm-scope]+span small').allTextContents(),['Q3 ✕','Q1 ✓ · Q2 — · Q3 ✕']);
    assert.deepEqual(await page.locator('[data-settings=llm] p span').allTextContents(),['wrong','correct','unanswered']);
    const textColor=await page.locator('body').evaluate(el=>getComputedStyle(el).color);
    assert.equal(await page.locator('[data-settings=llm] p .score-unanswered').evaluate(el=>getComputedStyle(el).color),textColor);
    assert.equal(await page.locator('[name=llm-scope][value=full]+span [title=unanswered]').evaluate(el=>getComputedStyle(el).color),textColor);
    assert.deepEqual(await page.locator('.llm-settings-editor button').allTextContents(),['save settings prompt','reset website prompt']);
    await globalPrompt.fill('unsaved');
    await radio('settings-view','timer');
    assert.equal(await page.locator('#llm-confirm').isVisible(),true);
    await click('#llm-confirm .warning-cancel');
    assert.equal(await globalPrompt.inputValue(),'unsaved');
    await radio('settings-view','timer');
    await click('#llm-confirm .warning-confirm');
    assert.equal(await page.locator('[name=settings-view][value=timer]').isChecked(),true);
    await radio('settings-view','llm');
    assert.equal(await globalPrompt.inputValue(),builtIn);
    await globalPrompt.fill('discard when closing');
    await page.keyboard.press('Escape');
    await click('#llm-confirm .warning-confirm');
    assert.equal(await page.locator('#settings').getAttribute('open'),null);
    await settings('llm');
    assert.equal(await globalPrompt.inputValue(),builtIn);
    await globalPrompt.fill('Review {unit_name}');
    await click('#llm-save');
    await click('#close-settings');
    assert.equal(await editor.inputValue(),'Review '+title);
    await editor.fill('This paper only');
    await page.reload();
    assert.equal(await editor.inputValue(),'Review '+title);
    await editor.fill('This paper only');
    const peer=await context.newPage(),peerErrors=await route(peer);
    await peer.goto(origin+'/papers/N4_workbook_2018.html');
    assert.match(await peer.locator('#llm-paper-prompt').inputValue(),/^Review N4 2018/);
    await peer.locator('#llm-paper-prompt').fill('Keep this other paper’s prompt');
    await click('#llm-reset-paper');
    assert.equal(await page.locator('#llm-confirm-text').textContent(),"Replace this paper’s prompt with the one saved in Settings? Your saved prompt stays the same.");
    await click('#llm-confirm .warning-cancel');
    assert.equal(await editor.inputValue(),'This paper only');
    await click('#llm-reset-paper');
    await click('#llm-confirm .warning-confirm');
    assert.equal(await editor.inputValue(),'Review '+title);
    const reading=questions(unit).find(q=>q.id==='reading-q028');
    await choose(page,'vocab-q001',2);await choose(page,'vocab-q001',4);
    await choose(page,reading.id,reading.key%4+1);
    const storedAnswers=()=>page.evaluate(prefix=>{
      const {paper}=JSON.parse(document.getElementById('page-data').textContent);
      return JSON.parse(localStorage.getItem(prefix+'paper3:'+(paper.storage_unit||paper.unit))).answers;
    },prefix);
    const beforeCopy=await storedAnswers(),wrong=await copy();
    assert.deepEqual(await storedAnswers(),beforeCopy);
    assert.ok(wrong.copied.startsWith('Review '+title+'\n\n'));
    assert.equal(wrong.data.answer_basis,'first_graded_choice');
    assert.deepEqual([wrong.data.correct_answers,wrong.data.total_questions],[0,questions(unit).length]);
    assert.deepEqual(allQuestions(wrong.data).map(q=>[q.id,q.user_answer,q.current_answer,q.key,q.result]),
      [['vocab-q001',2,4,4,'wrong'],[reading.id,reading.key%4+1,reading.key%4+1,reading.key,'wrong']]);
    assert.match(allQuestions(wrong.data)[0].stem,/<u>観客<\/u>/);
    assert.equal(wrong.data.sections[1].groups[0].context[0].id,'reading-b006');
    assert.equal(await page.locator('#toast').textContent(),'Copied to clipboard');
    await settings('llm');
    await radio('llm-scope','full');await radio('llm-position','end');
    await radio('settings-view','behavior');await radio('auto-grade','hide');await click('#close-settings');
    assert.equal(await page.locator('#llm-export').isVisible(),false);
    await click('[data-practice=top] [data-grade]');
    assert.equal(await page.locator('#llm-disclosure').getAttribute('open'),null);
    await click('#llm-disclosure summary');
    assert.deepEqual(await widths(),paperWidths,'The bottom and report editors have the same width across breakpoints');
    assert.deepEqual(await page.locator('#llm-disclosure .button-row button').allTextContents(),resetLabels);
    assert.equal(await editor.inputValue(),'Review '+title);
    await editor.fill('Report prompt');
    await peer.goto(url);
    assert.equal(await peer.locator('#llm-paper-prompt').inputValue(),'Review '+title);
    await choose(peer,'vocab-q001',3);
    await peer.locator('[data-grade]').first().evaluate(button=>button.click());
    await peer.locator('#llm-disclosure summary').click();
    await peer.locator('#llm-paper-prompt').fill('Separate draft in the same paper');
    await page.waitForFunction(()=>document.querySelector('#vocab-q001-3').checked);
    const full=await copy(),all=allQuestions(full.data);
    assert.ok(full.copied.endsWith('\n\nReport prompt'));
    assert.equal(full.data.answer_basis,'grade_now_snapshot');
    assert.deepEqual([full.data.correct_answers,full.data.total_questions],[1,questions(unit).length]);
    assert.equal(all.length,questions(unit).length);assert.ok(all.every(q=>!Object.hasOwn(q,'current_answer')));
    assert.deepEqual([all[0].user_answer,all[0].key,all[0].result],[4,4,'correct']);
    assert.equal(all[1].user_answer,null);assert.equal(all[1].result,'unanswered');
    assert.equal(await page.locator('#score-dialog #toast').isVisible(),true);
    assert.equal(await page.locator('#score-dialog').isVisible(),true);
    await page.evaluate(()=>{
      navigator.clipboard.writeText=async()=>{throw new Error('Permission denied');};
      document.execCommand=command=>{
        if(command!=='copy')return false;
        window.copiedExport=document.activeElement.value;return true;
      };
    });
    assert.equal((await copy()).copied,full.copied);
    await page.evaluate(()=>{document.execCommand=()=>false;});
    await click('#llm-export');
    assert.equal(await page.locator('#llm-manual-copy textarea').inputValue(),full.copied);
    await click('#llm-manual-copy button');
    await page.evaluate(()=>{navigator.clipboard.writeText=async text=>{window.copiedExport=text;};});
    await click('#score-dialog [data-dialog-close]');
    await click('[data-practice=bottom] [data-grade]');await click('[data-practice=bottom] [data-grade]');
    assert.equal(await page.locator('#llm-disclosure').getAttribute('open'),null);
    assert.equal(allQuestions((await copy()).data)[0].user_answer,3);
    await click('#llm-disclosure summary');
    const websiteWarning='Restore the recommended prompt for all papers? This will replace your settings prompt and the prompt in this paper with the website prompt. This action cannot be undone.';
    await click('#llm-reset-paper-website');
    assert.equal(await page.locator('#llm-confirm-text').textContent(),websiteWarning);
    await click('#llm-confirm .warning-cancel');
    assert.equal(await editor.inputValue(),'Report prompt');
    assert.equal(await globalPrompt.inputValue(),'Review {unit_name}');
    await click('#llm-reset-paper-website');await click('#llm-confirm .warning-confirm');
    assert.equal(await page.locator('#score-dialog').isVisible(),true);
    assert.equal(await editor.inputValue(),builtIn.replace('{unit_name}',title));
    assert.equal(await globalPrompt.inputValue(),builtIn);
    await peer.waitForFunction(expected=>document.querySelector('#llm-default-prompt').value===expected,builtIn);
    assert.equal(await peer.locator('#llm-paper-prompt').inputValue(),'Separate draft in the same paper');
    await editor.fill('Draft before resetting in Settings');
    await peer.goto(origin+'/papers/N4_workbook_2018.html');
    assert.equal(await peer.locator('#llm-paper-prompt').inputValue(),builtIn.replace('{unit_name}',await peer.locator('#score-title').textContent()));
    assert.equal(await peer.locator('#llm-default-prompt').inputValue(),builtIn);
    await peer.goto(url);
    assert.equal(await peer.locator('#llm-paper-prompt').inputValue(),builtIn.replace('{unit_name}',title));
    await click('#score-dialog [data-dialog-close]');
    await settings('llm');
    await globalPrompt.fill('A different default');await click('#llm-save');
    assert.equal(await editor.inputValue(),'Draft before resetting in Settings');
    await peer.waitForFunction(()=>document.querySelector('#llm-paper-prompt').value==='A different default');
    await click('#llm-reset-default');
    assert.equal(await page.locator('#llm-confirm-text').textContent(),websiteWarning);
    await click('#llm-confirm .warning-confirm');
    assert.equal(await globalPrompt.inputValue(),builtIn);
    assert.equal(await editor.inputValue(),builtIn.replace('{unit_name}',title));
    await radio('llm-enabled','no');await click('#close-settings');
    for(const [other,letters] of [['N4_workbook_2018','( 語彙 C • 文法 C • 読解 C )'],['N4_1996',null]]){
      await page.goto(origin+'/papers/'+other+'.html');await click('[data-practice=bottom] [data-grade]');
      const subtotal=await page.locator('#score-total').textContent();
      assert.ok(subtotal.startsWith('Subtotal:'));
      if(letters)assert.ok(subtotal.endsWith(letters));else assert.ok(!subtotal.includes('('));
      assert.equal(await page.locator('#llm-export').isVisible(),false);
    }
    assert.deepEqual(errors,[]);assert.deepEqual(peerErrors,[]);
  }finally{await context.close();}
}
(async()=>{
  const browser=await browsers[engine].launch({headless:true,...(process.env.ASTRA_BROWSER?{executablePath:process.env.ASTRA_BROWSER}:{})});let checks=0;
  try{
    if(process.argv.includes('--upgrade'))return await checkLocalUpgrade(browser);
    if(process.argv.includes('--banner')){
      for(const rubi of ['show','hide']){
        await checkBanner(browser,rubi);console.log('PASS responsive banner '+rubi);
      }
      return;
    }
    if(process.argv.includes('--braces'))return await require('./test_reader_braces.cjs').checkBracedChoices(browser,{origin,route,settle,setRubi});
    if(process.argv.includes('--llm-settings'))return await checkLlmSettingsVisibility(browser);
    if(process.argv.includes('--circle-spacing')||process.argv.includes('--clearance')){
      const circleRoute=process.argv.includes('--circle-spacing')&&baseline?page=>route(page,true):route;
      await require('./test_reader_circles.cjs').checkCircleSpacing(browser,{origin,route:circleRoute,setRubi});
      if(process.argv.includes('--circle-spacing'))return;
    }
    if(process.argv.includes('--settling')){
      return await require('./test_reader_components.cjs').checkSettling(browser,{origin,route,passageLayout,setRubi,settle});
    }
    if(process.argv.includes('--quota')){
      await checkNearQuotaTimer(browser);await checkNearQuotaTimer(browser,54000,16);
      await checkNearQuotaTimer(browser,0,16,2);return await checkNearQuotaTimer(browser,0,0,2,true);
    }
    if(process.argv.includes('--clearance')||process.argv.includes('--examples')){
      const tests=require('./test_reader_components.cjs');
      return await (process.argv.includes('--clearance')?tests.checkClearance:tests.checkExamples)(browser,{origin,route,passageLayout,setRubi});
    }
    if(process.argv.includes('--transitions')){
      return await require('./test_reader_components.cjs').checkTransitions(browser,{origin,route,passageLayout,setRubi});
    }
    if(process.argv.includes('--components')){
      return await require('./test_reader_components.cjs').checkComponents(browser,{origin,route,passageLayout,setRubi});
    }
    if(process.argv.includes('--vertical-notes')){
      const {checkVerticalNotes}=require('./test_reader_fit.cjs'),{checkPrintedInk}=require('./test_reader_note_reflow.cjs');
      const units=Object.keys(JSON.parse(fs.readFileSync(path.join(root,'pdf-render/contracts/accepted-release.json'))).owners)
        .filter(u=>asset('papers/'+u+'.html').includes('class="vertical-frame'));
      return await checkVerticalNotes(browser,units,{origin,route,passageLayout,setRubi,checkPrintedInk});
    }
    if(process.argv.includes('--reader-fit')){
      const {checkDesktopFit}=require('./test_reader_fit.cjs'),{checkPrintedInk}=require('./test_reader_note_reflow.cjs');
      return await checkDesktopFit(browser,{origin,route,passageLayout,setRubi,checkPrintedInk});
    }
    if(process.argv.some(a=>['--note-reflow','--note-reflow-corpus','--component-matrix'].includes(a))){
      const {focus,families,checkReaderReflow}=require('./test_reader_note_reflow.cjs');
      const roster=Object.keys(JSON.parse(fs.readFileSync(path.join(root,'pdf-render/contracts/accepted-release.json'))).owners);
      const requested=process.argv.flatMap((arg,index)=>arg==='--unit'?[process.argv[index+1]]:[]);
      for(const unit of requested)assert.ok(roster.includes(unit),'Unknown reader '+unit);
      const units=requested.length?[...new Set(requested)]:process.argv.includes('--note-reflow-corpus')
        ?roster.sort():process.argv.includes('--component-matrix')?families:focus;
      return await checkReaderReflow(browser,units,{origin,route,passageLayout,setRubi,measurePassageNotes});
    }
    if(process.argv.includes('--passage-note-corpus')){
      const units=fs.readdirSync(path.join(site,'papers')).filter(name=>name.endsWith('.html')&&
        /data-note-label=|passage-marker-text reference-label/.test(asset('papers/'+name).toString())).map(name=>name.slice(0,-5));
      return await checkPassageNoteCorpus(browser,units);
    }
    if(process.argv.includes('--cloze-punctuation')){
      const units=fs.readdirSync(path.join(site,'assets/questions')).filter(name=>name.endsWith('.js')).map(name=>name.slice(0,-3));
      await checkStarPunctuation(browser);await checkClozePunctuation(browser,units);
      return await checkReviewPunctuation(browser);
    }
    await checkReaderLineEnds(browser);checks++;console.log('PASS worked STAR choices, punctuation, glossary notes, currency and passage references');
    await checkPassageMarkersAndCredits(browser);checks++;console.log('PASS passage note pitch, reference wrapping, citation lines and signatures');
    await checkNumberedPassageHeadings(browser);checks++;console.log('PASS numbered passage heading pitch and first-line indentation');
    await checkGlossaryLayouts(browser);checks++;console.log('PASS printed reference anchors, glossary columns, continuations and line spacing at 1280, 375 and 320 px');
    await checkPassageNoteCorpus(browser,['N1_workbook_2018','N1_12_2019','N1_2000','N2_2000','N1_2003','N2_2003','N2_07_2025','N3_07_2012']);checks++;
    if(process.argv.includes('--passages'))return;
    await checkPrintedColumns(browser);checks++;console.log('PASS printed rows and answer choices at Auto and enlarged text');
    await checkChronologyChoices(browser);checks++;console.log('PASS historical chronology glyphs, scrolling and answer selection');
    if(baseline){await checkCachedGrading(browser);checks++;console.log('PASS cached grading, corrected first tries and genuine pre-correction saves');}
    await checkLlmSettingsVisibility(browser);checks++;
    await checkLlmLoading(browser);checks++;console.log('PASS conditional export requests, grading, preference persistence and retries');
    await checkLlmPromptVisits(browser);checks++;console.log('PASS visit-only paper prompts, legacy cleanup, navigation and JSON-only exports');
    await checkLlmExport(browser);checks++;console.log('PASS LLM settings, paper prompts, clipboard contents and report snapshots');
    if(process.argv.includes('--llm-export'))return;
    await checkNumberMarks(browser);checks++;console.log('PASS handwritten marks, preview, illustrated answers and page seeds');
    await checkMarginPlacement(browser);checks++;console.log('PASS margin digits and question crosses in modern and historical layouts');
    await checkHistoricalScoring(browser);checks++;console.log('PASS historical weights and section-specific linear fallback');
    await checkPendingBookmark(browser);await checkNearQuotaSave(browser);checks++;console.log('PASS edited answers, bookmarks, and answer 81 after near-quota migration');
    await checkNearQuotaTimer(browser);await checkNearQuotaTimer(browser,54000,16);await checkNearQuotaTimer(browser,0,16,2);await checkNearQuotaTimer(browser,0,0,2,true);
    checks++;console.log('PASS paused imported timers survive near-quota reloads with and without a clock offset');
    await checkExampleBubbles(browser);checks++;
    await checkMobileExamples(browser);await checkStarPunctuation(browser);checks++;
    await checkClozePunctuation(browser,['N5_sample_2009','N3_2000','N3_1996','N4_1998','N1_2006']);checks++;
    await checkWidePassageFrame(browser);checks++;console.log('PASS centered passage frame at four widths with and without JavaScript');
    await checkClozeAlignment(browser);checks++;console.log('PASS calibrated cloze frame and reflow clearance');
    await checkClozeZoomReload(browser);checks++;console.log('PASS cloze spacing across interactive zoom and reload');
    await checkOriginalClozeSpacing(browser);checks++;console.log('PASS fixed Original PDF geometry in six readers with both rubi settings');
    const referenceCommit=baseline&&cp.execFileSync('git',['rev-parse',baseline],{cwd:root,encoding:'utf8',windowsHide:true}).trim();
    for(const unit of ['N1_1999','N3_07_2012','N5_sample_2009']){
      const context=await browser.newContext({viewport:{width:1280,height:900}}),page=await context.newPage(),errors=await route(page);
      await context.addInitScript(({prefix})=>{if(!localStorage.getItem(prefix+'preferences'))localStorage.setItem(prefix+'preferences',JSON.stringify({remember:true,values:{timerEnabled:false,spacingVersion:2}}));},{prefix});
      await page.goto(origin+'/papers/'+unit+'.html');await settle(page);
      const settings={storageState:await context.storageState(),viewport:{width:1280,height:900}};
      const reference=await browser.newPage(settings);
      const referenceErrors=await route(reference,true);await reference.goto(origin+'/papers/'+unit+'.html');await settle(reference);
      const printed=referenceCommit==='4d31c8bd9214cc7e5170cb3b90cb8e70b5a682ff'?await browser.newPage(settings):null;
      let printedErrors=[];
      if(printed){
        printedErrors=await route(printed,'339151ac');
        await printed.goto(origin+'/papers/'+unit+'.html');await settle(printed);
      }
      if(baseline)await Promise.all([reference,printed].filter(Boolean).map(bindReferencePunctuation));
      const pages=printed?[page,reference,printed]:[page,reference];
      const settlePages=()=>Promise.all(pages.map(settle));
      const resize=async width=>{
        await Promise.all(pages.map(target=>target.setViewportSize({width,height:900})));await settlePages();
      };
      // Older sheets wrap the kana answer label. Give that reference the
      // single-line measure before comparing the rest of the paper on resize.
      if(baseline&&!asset('assets/pdf-typography.css',true).includes('--printed-label-width')){
        await reference.addStyleTag({content:
          '.answer-example-label:has(>.wakachi){width:max-content;min-width:calc(var(--nominal-em) * var(--example-answer-label-width-em,2.8))}'});
        await settle(reference);
      }
      const beforeCalibration=Boolean(baseline)&&await reference.evaluate(()=>{
        const slot=document.querySelector('.cloze-slot[data-cloze-label]');
        return Boolean(slot&&!getComputedStyle(slot).getPropertyValue('--cloze-box-frame-height-pt').trim());
      });
      const compareReference=async label=>{
        const blocks=printed?approvedSpacing[unit]:[];
        const [actual,stable,accepted]=await Promise.all(pages.map(p=>geometry(p,p!==reference&&beforeCalibration,blocks)));
        const reason=unit+' '+label;
        compare(actual,printed?spacingReference(stable,accepted,actual,reason):stable,reason);
      };
      for(const width of [1280,1100,390,900,650,1280]){
        await resize(width);
        await compareReference('at '+width);assert.deepEqual(referenceErrors,[]);checks++;
      }
      await page.evaluate(()=>{window.auditProbes=0;new MutationObserver(rows=>{for(const row of rows)for(const n of row.addedNodes)if(n.nodeType===1&&n.getAttribute('aria-hidden')==='true'&&n.style.visibility==='hidden')window.auditProbes++;}).observe(document.querySelector('.paper'),{subtree:true,childList:true});document.querySelector('#settings').open=true;window.dispatchEvent(new Event('resize'));});
      await settle(page);assert.equal(await page.evaluate(()=>window.auditProbes),0,'Opening settings must reuse measurements');
      await page.evaluate(()=>{const field=document.querySelector('#text-size');field.value=130;field.dispatchEvent(new Event('input',{bubbles:true}));});await settle(page);
      assert.ok(await page.evaluate(()=>window.auditProbes)>0,'Text changes must invalidate measurements');
      for(const target of pages.slice(1))await target.evaluate(()=>{document.querySelector('#settings').open=true;const field=document.querySelector('#text-size');field.value=130;field.dispatchEvent(new Event('input',{bubbles:true}));});await settlePages();
      await compareReference('enlarged text');
      for(const target of pages)await target.evaluate(()=>{document.querySelector('#auto-text').click();const field=document.querySelector('#paper-zoom');field.value=170;field.dispatchEvent(new Event('input',{bubbles:true}));});
      await settlePages();await compareReference('detached manual zoom');
      for(const width of [780,690,650,390]){await resize(width);await compareReference('manual zoom at '+width);}
      for(const target of pages)await target.evaluate(()=>{document.querySelector('[name=spacing][value=compact]').click();document.querySelector('[data-zoom=fit]').click();});
      await settlePages();await compareReference('compact spacing and fit width');
      for(const width of [390,1280]){
        for(const target of pages){
          await target.setViewportSize({width,height:900});
          await target.evaluate(()=>{document.querySelector('#source-text').click();document.querySelector('[name=spacing][value=standard]').click();document.querySelector('[data-zoom=auto]').click();});await settle(target);
        }
        for(const percent of [25,100,140,151,175,250,500,100]){
          for(const target of pages){await target.evaluate(value=>{const slider=document.querySelector('#paper-zoom');slider.value=value;slider.dispatchEvent(new Event('input',{bubbles:true}));},percent);await settle(target);}
          await compareReference('zoom '+percent+' at '+width);checks++;
        }
        // Two controls can change before a paint on a busy machine. Auto must
        // establish the same layout before manual magnification detaches it.
        for(const target of pages)await target.evaluate(()=>{document.querySelector('[data-zoom=fit]').click();document.querySelector('[data-zoom=auto]').click();const slider=document.querySelector('#paper-zoom');slider.value=170;slider.dispatchEvent(new Event('input',{bubbles:true}));});
        await settlePages();await compareReference('pending Auto at '+width);checks++;
      }
      assert.deepEqual([...referenceErrors,...printedErrors],[]);await printed?.close();await reference.close();
      assert.deepEqual(errors,[]);await context.close();checks++;console.log('PASS resize and text-size geometry '+unit);
    }
    const unit='N5_sample_2009',q=questions(unit),record={answers:{[q[0].id]:{selected:q[0].key,firstCorrect:false,attempts:2},[q[1].id]:{selected:q[1].key,firstCorrect:null}},position:1300,bindings:Object.fromEntries(q.map(q=>[q.id,q.binding]))};
    const rows=[{name:prefix+'preferences',value:JSON.stringify({remember:true,values:{autoGrade:false,timerEnabled:false,spacingVersion:2}})},{name:prefix+'paper:'+unit,value:JSON.stringify(record)}];
    const context=await browser.newContext({storageState:{cookies:[],origins:[{origin,localStorage:rows}]} ,viewport:{width:1280,height:900}}),page=await context.newPage();const errors=await route(page);
    await page.goto(origin+'/papers/'+unit+'.html');await settle(page);
    assert.equal(await page.evaluate(marker=>localStorage.getItem(marker),prefix+'maintenance:compact-papers:1'),null,'Direct readers must not run all-unit cleanup');
    assert.ok(Math.abs(await page.evaluate(()=>scrollY)-1300)<2,'Reading position restored');
    assert.equal(await page.locator('.answer-radio:checked').count(),2);
    await page.evaluate(()=>document.querySelector('[data-grade]').click());
    const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),prefix+'paper3:'+unit);
    assert.equal(saved.answers[q[0].id].firstCorrect,false);assert.equal(saved.answers[q[1].id].firstCorrect,true);assert.equal(Object.keys(saved.bindings).length,2);
    assert.equal(saved.position,1300);assert.deepEqual(Object.keys(saved.answers[q[0].id]).sort(),['firstCorrect','selected']);
    await page.evaluate(()=>document.querySelector('#score-dialog').close());
    // A pre-update tab flushes its original answers and bookmark on pagehide.
    const peer=await context.newPage();await route(peer);await peer.goto(origin+'/levels/N5.html');
    await peer.evaluate(({key,record})=>window.addEventListener('pagehide',()=>localStorage.setItem(key,JSON.stringify(record))),{key:prefix+'paper:'+unit,record});
    const radio='#'+q[2].id+'-'+q[2].key;
    await page.locator(radio).evaluate(input=>input.click());
    await peer.goto(origin+'/index.html');await page.reload();await settle(page);
    assert.equal(await page.locator(radio).isChecked(),true);
    for(const id of ['clear-answers','confirm-paper-action'])await page.locator('#'+id).evaluate(button=>button.click());
    await page.reload();assert.equal(await page.locator('.answer-radio:checked').count(),0);
    assert.deepEqual(errors,[]);await context.close();checks++;console.log('PASS old bookmarks import and stale tab saves leave current answers intact');
    await checkRubiBookmarks(browser);checks++;console.log('PASS bookmarks across rubi changes and background tabs');
    for(const rubi of ['show','hide']){
      await checkSpoiling(browser,rubi);checks++;console.log('PASS auto-spoil, bulk fill and shared warnings '+rubi);
      await checkTimedPaper(browser,rubi);checks++;console.log('PASS answer selection and timed scoring '+rubi);
      await checkSharedSession(browser,rubi);checks++;console.log('PASS forget, new answers and bookmarks across tabs '+rubi);
      await checkSharedFirstTry(browser,rubi);checks++;console.log('PASS first feedback across tabs with visible and hidden grades '+rubi);
      await checkBanner(browser,rubi);checks++;console.log('PASS responsive banner '+rubi);
    }
    await checkTimerPreferences(browser);checks++;console.log('PASS timer controls, migration, and reset confirmation');
    const clockContext=await browser.newContext(),clockPage=await clockContext.newPage(),clockErrors=await route(clockPage);
    await clockPage.goto(origin+'/papers/N5_sample_2009.html');await clockPage.bringToFront();await settle(clockPage);
    const initial=await clockPage.locator('#timer-display').textContent();
    await clockPage.waitForFunction(value=>document.querySelector('#timer-display').textContent!==value,initial,{timeout:5000});
    await clockPage.evaluate(()=>document.querySelector('[data-timer-action=pause]').click());
    const paused=await clockPage.locator('#timer-display').textContent();await clockPage.waitForTimeout(1100);
    assert.equal(await clockPage.locator('#timer-display').textContent(),paused);
    await clockPage.evaluate(()=>document.querySelector('[data-timer-action=pause]').click());
    await clockPage.waitForFunction(value=>document.querySelector('#timer-display').textContent!==value,paused,{timeout:5000});
    assert.deepEqual(clockErrors,[]);await clockContext.close();checks++;console.log('PASS visible timer advances, pauses and resumes');
    console.log(JSON.stringify({status:'pass',checks,layoutBaseline:baseline||'fresh current reader'}));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
