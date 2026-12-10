/* Measure actual fragments. An answer can paint outside a correctly sized
 * track, and an annotation's zero-advance anchor has no ink of its own. */
const assert=require('node:assert/strict');

function inspectComponents(){
  const paper=document.querySelector('.paper'),failures=[],counts={},answerPairs=[];
  const transform=getComputedStyle(paper).transform,zoom=transform==='none'?1:new DOMMatrixReadOnly(transform).a;
  const range=document.createRange(),all=(s,root=paper)=>[...root.querySelectorAll(s)];
  const issue=(el,what)=>failures.push(el.closest('.source-block,.question')?.id+' '+what);
  const hits=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>.5&&
    Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>.5;
  const count=name=>counts[name]=(counts[name]||0)+1;
  for(const memo of all('.native-folded-memo')){
    count('memos');
    for(const p of all('p',memo)){
      const walker=document.createTreeWalker(p,NodeFilter.SHOW_TEXT),em=parseFloat(getComputedStyle(p).fontSize)*zoom;
      let last;
      while(walker.nextNode()){
        const n=walker.currentNode;
        if(!n.data.trim()||n.parentElement.closest('rt,rp,.sr-only,.visual-only,svg,.tex-latin'))continue;
        range.selectNodeContents(n);
        for(const b of range.getClientRects()){
          if(!b.width||!b.height)continue;
          const dy=last?b.bottom-last.bottom:Infinity;
          if(last&&dy<1.04*em&&(dy>.27*em||b.left<last.right-.5*em)){
            issue(p,'memo line over '+n.data.slice(0,8));break;
          }
          last=b;
        }
      }
    }
  }
  for(const row of all('.old-label-answer.wide-word-column')){
    const label=row.querySelector('.question-no').getBoundingClientRect();
    for(const rt of all('.option-text rt',row)){
      range.selectNodeContents(rt);
      if([...range.getClientRects()].some(b=>hits(b,label)))issue(row,'reading above stacked answer');
    }
  }
  for(const grid of all('.options-grid:not([data-image-panels])')){
    const cells=all('.option-item',grid).map(cell=>({cell,box:cell.getBoundingClientRect()}));
    for(const {cell,box} of cells){
      const text=cell.querySelector('.option-text');
      if(!text)continue;
      const b=text.getBoundingClientRect();
      if(!b.width)continue;
      const adjusted=!!cell.style.paddingBlockStart;
      if(!adjusted&&b.top>=box.top-2&&b.bottom<=box.bottom+2)continue;
      // WebKit can include the ruby ascent outside its grid track. Test
      // painted text against the *next choice*, including its number.
      const ctx=document.createElement('canvas').getContext('2d');
      function fragments(el){
        const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),out=[];
        while(walker.nextNode()){
          const n=walker.currentNode;
          if(!n.data.trim()||n.parentElement.closest('.sr-only,rp,[hidden],.option-feedback'))continue;
          const face=getComputedStyle(n.parentElement);
          ctx.font=face.fontWeight+' '+face.fontSize+' '+face.fontFamily;
          const ink=ctx.measureText(n.data);
          range.selectNodeContents(n);
          for(const rect of range.getClientRects())if(rect.width&&rect.height)out.push({
            left:rect.left,right:rect.right,top:rect.top+(ink.fontBoundingBoxAscent-ink.actualBoundingBoxAscent)*zoom,
            bottom:rect.bottom-(ink.fontBoundingBoxDescent-ink.actualBoundingBoxDescent)*zoom
          });
        }
        return out;
      }
      const runs=fragments(text);
      for(const other of cells){
        if(other.cell===cell)continue;
        const above=other.box.bottom<=box.top+.5&&other.box.left<box.right&&other.box.right>box.left;
        const repaired=adjusted&&above&&box.top-other.box.bottom<box.height/2;
        if(!repaired&&(!hits(b,other.box)||!fragments(other.cell.querySelector('.option')).some(a=>runs.some(r=>hits(a,r)))))continue;
        if(!above){issue(text,'answer crosses another choice');continue;}
        answerPairs.push([cell.closest('.question').id,other.cell.querySelector('input').value,cell.querySelector('input').value]);
      }
    }
  }
  for(const grid of all('.example-options,.example-native-options,.example-source-options,.options-grid')){
    const pictures=all('img',grid).map(i=>(i.closest('.source-pixel-window')||i).getBoundingClientRect()).filter(b=>b.width);
    for(const [i,b] of pictures.entries()){
      count('scans');
      if(pictures.slice(i+1).some(other=>hits(other,b)))issue(grid,'overlapping images');
    }
  }
  for(const title of all('.notice-title-line')){
    const letters=all(':scope>span',title);
    if(letters.length>2&&letters.some(l=>getComputedStyle(l).transform!=='none')&&
       new Set(letters.map(l=>l.offsetTop)).size>1)issue(title,'wrapped arch');
  }
  for(const line of all('.example-answer-line')){
    const table=line.querySelector('.example-answer-table'),bubbles=all('.answer-bubble',line);
    if(!table||!bubbles.length)continue;
    count('tables');
    const boxes=bubbles.map(b=>b.getBoundingClientRect()),frame=table.getBoundingClientRect();
    if(line.classList.contains('example-inline-answer-line')){
      const tail=line.lastElementChild.getBoundingClientRect();
      if(hits(tail,frame))issue(line,'closing parenthesis crosses the answer frame');
    }
    for(const [i,b] of boxes.entries()){
      if(!b.width||b.left<frame.left-1||b.right>frame.right+1||b.top<frame.top-1||b.bottom>frame.bottom+1||
         boxes.slice(i+1).some(other=>hits(b,other)))issue(line,'answer frame '+(i+1));
    }
    if(line.scrollWidth>line.clientWidth+1){
      if(line.tabIndex<0||!['auto','scroll'].includes(getComputedStyle(line).overflowX))issue(line,'unreachable worked answers');
      const old=line.scrollLeft;line.scrollLeft=0;
      if(bubbles[0].getBoundingClientRect().left<line.getBoundingClientRect().left-1)issue(line,'first answer inaccessible');
      line.scrollLeft=line.scrollWidth;
      if(bubbles.at(-1).getBoundingClientRect().right>line.getBoundingClientRect().right+1)issue(line,'last answer inaccessible');
      line.scrollLeft=old;
    }
  }
  return {failures,counts,answerPairs};
}

// Ruby and punctuation can have intersecting metric boxes while their
// facing strokes are several pixels apart. Check each painted column at
// the actual output scale, including rows that received a local reserve.
async function answerInk(page,[id,upper,lower]){
  const {clip,old,minimum}=await page.evaluate(async ([id,upper,lower])=>{
    const q=document.getElementById(id),old=[scrollX,scrollY];
    const cell=value=>q.querySelector('input[value="'+value+'"]').closest('.option-item');
    const a=cell(upper),b=cell(lower);
    scrollTo({top:scrollY+b.getBoundingClientRect().top-320,behavior:'instant'});
    await new Promise(requestAnimationFrame);
    const box=b.getBoundingClientRect(),left=Math.max(0,Math.floor(box.left)-4);
    const ruler=document.createElement('span');
    ruler.style.cssText='position:absolute;visibility:hidden;width:var(--point);height:0';
    q.append(ruler);
    const minimum=ruler.getBoundingClientRect().width*devicePixelRatio/2;
    ruler.remove();
    a.dataset.rowProbe='upper';b.dataset.rowProbe='lower';
    return {old,minimum,clip:{x:left,y:Math.floor(box.top)-56,width:Math.min(innerWidth,Math.ceil(box.right)+4)-left,height:112}};
  },[id,upper,lower]);
  let style;
  try{
    style=await page.addStyleTag({content:'/* isolate answer rows */'});
    const shots=[];
    for(const name of ['blank','upper','lower']){
      await style.evaluate((s,n)=>{
        const part='.paper [data-row-probe="'+n+'"] .option';
        s.textContent='.paper *{visibility:hidden!important}'+part+','+part+' *{visibility:visible!important}';
      },name);
      shots.push((await page.screenshot({clip})).toString('base64'));
    }
    const {gap,paint}=await page.evaluate(async shots=>{
      const [base,a,b]=await Promise.all(shots.map(async s=>{
        const img=new Image();img.src='data:image/png;base64,'+s;await img.decode();
        const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
        const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
        return ctx.getImageData(0,0,img.width,img.height);
      }));
      const visible=(img,i)=>Math.max(...[0,1,2].map(k=>Math.abs(img.data[i+k]-base.data[i+k])))>35;
      let gap=base.height;
      const paint=[0,0];
      for(let x=0;x<base.width;x++){
        let last=-Infinity,first=Infinity;
        for(let y=0;y<base.height;y++){
          const i=(y*base.width+x)*4;
          if(visible(a,i)){last=y;paint[0]++;}
          if(visible(b,i)){first=Math.min(first,y);paint[1]++;}
        }
        gap=Math.min(gap,first-last-1);
      }
      return {gap,paint};
    },shots);
    assert.ok(minimum>0&&paint.every(n=>n>8),id+' missing answer paint '+paint);
    return {gap,minimum};
  }finally{
    if(style)await style.evaluate(s=>s.remove());
    await page.evaluate(([x,y])=>{
      for(const el of document.querySelectorAll('[data-row-probe]'))delete el.dataset.rowProbe;
      scrollTo({top:y,left:x,behavior:'instant'});
    },old);
  }
}
async function checkComponentInk(page){
  const result=await page.evaluate(inspectComponents);
  result.counts.answerInk=result.answerPairs.length;
  for(const pair of result.answerPairs){
    const {gap,minimum}=await answerInk(page,pair);
    if(gap<minimum)result.failures.push(pair[0]+' answers '+pair.slice(1).join('/')+' have '+gap+' clear pixels, need '+minimum);
  }
  return result;
}

async function checkComponents(browser,{origin,route,passageLayout,setRubi}){
  const page=await browser.newPage(),errors=await route(page),failures=[];
  const fixtures=[
    ['N5_07_2023','reading-b004','.native-folded-memo'],
    ['N4_1998','reading-q043','.old-label-answer'],
    ['N5_workbook_2012','vocab-b057','.example-options img', 'auto'],
    ['N5_workbook_2012','reading-b005','.native-folded-memo'],
    ['N5_12_2025','reading-b004','.native-folded-memo'],
    ['N5_12_2025','reading-b007','.notice-title-line'],
    ['N3_1994','vocab-q040','.options-grid'],
    ['N3_1994','reading-q038','.options-grid'],
    ['N3_1991','vocab-b001','.answer-example-label ruby'],
    ['N4_1991','vocab-b001','.answer-example-label[data-label-script=kana]'],
    ['N3_12_2025','vocab-b001','.answer-example-label ruby'],
    ['N1_07_2010','vocab-b002','.source-native-frame'],
    ['N4_07_2024','reading-b001','.example-inline-answer-line']
  ];
  try{
    await page.goto(origin+'/papers/N4_2001.html');
    await passageLayout(page,1920,'standard','auto',1080);
    await page.evaluate(()=>Promise.all([...document.querySelectorAll('#vocab-b008 img')].map(i=>i.decode())));
    for(const rubi of ['show','hide']){
      await setRubi(page,rubi);
      const scan=page.locator('#vocab-b008 .example-options');
      assert.equal(await scan.locator('img').count(),4);
      assert.equal(await scan.evaluate(el=>el.classList.contains('fit-spellings')),false,
        'N4_2001 has four intact desktop tracks with the numbers above the scans');
    }
    for(const [unit,id,selector,size=200] of fixtures){
      await page.goto(origin+'/papers/'+unit+'.html');
      await page.evaluate(()=>Promise.all([...document.querySelectorAll('.paper img')].map(i=>i.decode())));
      assert.ok(await page.locator('#'+id+' '+selector).count(),unit+' '+id);
      for(const mode of ['standard','compact']){
        await passageLayout(page,320,mode,size);
        for(const rubi of ['show','hide']){
          await setRubi(page,rubi);
          const result=await checkComponentInk(page);
          if(unit==='N3_12_2025'){
            const excess=await page.locator('#vocab-b001 .example-answer-line').evaluate(e=>e.scrollWidth-e.clientWidth);
            if(excess>1)result.failures.push('spare padding causes '+excess+'px of scroll');
          }
          for(const msg of result.failures)failures.push([unit,mode,rubi,msg].join(' '));
        }
      }
      if(unit==='N3_1994'){
        for(const label of await page.locator('#'+id+' .option').all()){
          await label.click();assert.ok(await label.locator('..').locator('input').isChecked());
          const result=await checkComponentInk(page);
          failures.push(...result.failures.filter(m=>m.startsWith(id)));
        }
      }
    }
    for(const [unit,id,width,mode,size,upper,lower] of [
      ['N2_12_2013','vocab-q051',320,'compact',200,1,2],
      ['N4_07_2013','vocab-q056',320,'compact','auto',3,4],
      ['N5_12_2025','reading-q018',320,'compact',100,2,3],
      ['N4_07_2010','vocab-q050',1920,'standard','auto',1,3]
    ]){
      await page.goto(origin+'/papers/'+unit+'.html');
      await passageLayout(page,width,mode,size,width===1920?1080:900);
      for(const rubi of ['show','hide','show']){
        await setRubi(page,rubi);
        const {gap,minimum}=await answerInk(page,[id,upper,lower]);
        if(gap<minimum)failures.push(unit+' '+id+' '+rubi+' row gap '+gap+' below '+minimum);
        if(rubi==='hide'||width===1920)assert.equal(await page.locator('#'+id+' .option-item').evaluateAll(
          a=>a.some(el=>!!el.style.paddingBlockStart)),false,unit+' unnecessary answer spacing');
      }
    }
    assert.deepEqual(errors,[]);assert.deepEqual([...new Set(failures)],[]);
  }finally{await page.close();}
}
// Use an actual reader face and point scale. The second anchor can move
// along the following line without changing either line's typography.
async function checkClearance(browser,{origin,route,passageLayout,setRubi}){
  const p=await browser.newPage(),errors=await route(p);
  try{
    // At this wrap Chromium and WebKit reach only the empty left bearing.
    // Firefox wraps earlier with readings on and the note sits over the rule.
    const {checkLabelInk}=require('./test_reader_note_reflow.cjs');
    await p.goto(origin+'/papers/N1_12_2022.html');
    await passageLayout(p,1920,'standard','auto',1080);
    const blank=p.locator('#vocab-b001 [data-cloze-label="44"]');
    const edgeMark=p.locator('#vocab-b001 .passage-marker-text[data-label="（注4）"]');
    for(const mode of ['show','hide','show']){
      await setRubi(p,mode);
      const above=()=>blank.evaluate(el=>el.style.getPropertyValue('--cloze-above'));
      const ordinary=await blank.evaluate(el=>el.closest('.source-block').getBoundingClientRect().height);
      const initial=await above();
      const facing=await blank.evaluate(el=>{
        const a=el.querySelector('.visual-only').getBoundingClientRect();
        const b=document.querySelector('#vocab-b001 [data-label="（注4）"]').getBoundingClientRect();
        return Math.min(a.right,b.right)-Math.max(a.left,b.left)>b.width/2&&Math.abs(a.top-b.bottom)<5;
      });
      if(facing)assert.ok(parseFloat(initial)>0,'N1_12_2022 blank 44 must clear the full label');
      else assert.equal(initial,'','N1_12_2022 blank 44 only crosses the empty edge of （注4）');
      await checkLabelInk(p,'N1_12_2022',edgeMark,'（注4）');
      if(mode==='hide')continue;
      const edge=await blank.evaluate(el=>{
        const a=el.querySelector('.visual-only').getBoundingClientRect();
        const b=document.querySelector('#vocab-b001 [data-label="（注4）"]').getBoundingClientRect();
        const scale=new DOMMatrixReadOnly(getComputedStyle(el.closest('.paper')).transform).a;
        return [(b.left+b.width*.6-a.right)/scale,(b.bottom-3-a.top)/scale];
      });
      const frame=blank.locator('.visual-only');
      if(facing){
        await frame.evaluate((el,[x])=>{el.style.translate=(x-30)+'px 0px';},edge);
        await setRubi(p,'hide');await setRubi(p,mode);
        assert.equal(await above(),'','moving past the ink should release the reserve');
      }
      await frame.evaluate((el,[x,y])=>{el.style.translate=x+'px '+y+'px';},edge);
      await setRubi(p,'hide');await setRubi(p,mode);
      assert.ok(parseFloat(await above())>0,'a frame under the note must clear its ink');
      await checkLabelInk(p,'N1_12_2022',edgeMark,'（注4）');
      await frame.evaluate(el=>el.style.removeProperty('translate'));
      await setRubi(p,'hide');await setRubi(p,mode);
      assert.equal(await above(),initial);
      assert.ok(Math.abs(await blank.evaluate(el=>el.closest('.source-block').getBoundingClientRect().height)-ordinary)<.1);
    }
    await p.goto(origin+'/papers/N1_07_2013.html');
    await passageLayout(p,1920,'standard','auto',1080);
    for(const mode of ['show','hide']){
      await setRubi(p,mode);
      const rule=p.locator('#vocab-b001 [data-cloze-label="41"]');
      const note=p.locator('#vocab-b001 .passage-marker-text[data-label="（注2）"]');
      await checkLabelInk(p,'N1_07_2013',note,'（注2）');
      const gap=await rule.locator('.visual-only').evaluate(el=>
        el.getBoundingClientRect().top-document.querySelector('#vocab-b001 [data-label="（注2）"]').getBoundingClientRect().bottom);
      assert.ok(gap>=.9&&gap<3,'N1_07_2013 blank 41, printed gap '+gap+' px');
    }
    // Here the upper rule faces the full label. In Firefox its ink can
    // touch after a rubi toggle even when the two boxes are 0.55 px apart.
    await p.goto(origin+'/papers/N1_07_2016.html');
    const note42=p.locator('#vocab-b001 .passage-marker-text[data-label="（注1）"]');
    for(const width of [375,374,376,375]){
      await passageLayout(p,width,'standard','auto');
      for(const mode of ['show','hide']){
        await setRubi(p,mode);
        await checkLabelInk(p,'N1_07_2016',note42,'（注1）');
        if(browser.browserType().name()==='firefox'){
          const gap=await note42.evaluate(el=>{
            const rule=document.querySelector('#vocab-b001 [data-cloze-label="42"]>.visual-only');
            return rule.getBoundingClientRect().top-el.getBoundingClientRect().bottom;
          });
          assert.ok(gap>=.75,'N1_07_2016 blank 42 leaves only '+gap+' px at '+width+' '+mode);
        }
      }
    }
    await p.goto(origin+'/papers/N3_12_2025.html');
    await passageLayout(p,1280,'original',100);await setRubi(p,'show');
    await p.evaluate(()=>{
      const source=document.querySelector('#reading-b005 .reference-label[data-label="②"]').closest('.passage-marker-start');
      for(const id of ['ordinary','clear','one','both']){
        const block=document.createElement('div');block.className='source-block passage';block.id=id;
        const line=document.createElement('p');line.style.cssText='line-height:calc(var(--point) * 23.11);text-indent:0;text-align:left';
        line.innerHTML='<u></u>　　<u></u><br><span></span><ruby>一緒<rt>いっしょ</rt></ruby>　<ruby>一緒<rt>いっしょ</rt></ruby><br>次の行';
        line.querySelector('span').textContent=['ordinary','clear'].includes(id)?'　　　　':'';
        line.querySelector('u').append(id==='ordinary'?'や':source.cloneNode(true));
        if(id==='both')line.querySelectorAll('u')[1].append(source.cloneNode(true));
        block.append(line);document.querySelector('.paper').append(block);
      }
    });
    for(const size of [200,100,200,100]){
      await passageLayout(p,1280,'original',size);
      for(const mode of ['hide','show']){
        await setRubi(p,mode);
        const rows=await p.evaluate(()=>['ordinary','clear','one','both'].map(id=>{
          const line=document.querySelector('#'+id+' p'),r=document.createRange();
          const y=n=>{r.selectNodeContents(n);return r.getBoundingClientRect().bottom;};
          const first=y((line.querySelector('.passage-marker-start')||line.querySelector('u')).lastChild);
          const second=y(line.querySelector('ruby').firstChild);
          return [second-first,y(line.lastChild)-second,parseFloat(getComputedStyle(line).lineHeight)];
        }));
        const [[ordinary],[clear,,pitch],[one,next],[both]]=rows;
        assert.ok(Math.abs(clear-ordinary)<.5&&Math.abs(next-pitch)<1.1,JSON.stringify(rows));
        assert.ok(Math.abs(one-both)<1.1,'a second marker cannot add the same reserve twice '+JSON.stringify(rows));
        if(mode==='show')assert.ok(one>=pitch*27/23.11-1.1,'circled pitch '+JSON.stringify(rows));
        else assert.ok(Math.abs(one-pitch)<1.1,'hidden readings must release the reserve '+JSON.stringify(rows));
      }
    }
    // Full-width parentheses have empty side bearings. Overlapping inline
    // boxes need no second row when the printed labels themselves are clear.
    for(const [unit,id,first] of [['N2_07_2025','reading-b007',1],['N2_1994','reading-b002',3],
      ['N2_1999','reading-b009',1],['N2_2002','reading-b009',3]]){
      await p.goto(origin+'/papers/'+unit+'.html');
      await passageLayout(p,1920,'standard','auto',1080);
      await setRubi(p,'show');
      const positions=[];
      for(const n of [first,first+1]){
        const name='（注'+n+'）',el=p.locator('#'+id+' .annotation-label[data-label="'+name+'"]');
        positions.push(await el.evaluate(m=>m.getBoundingClientRect().top));
        await checkLabelInk(p,unit,el,name);
      }
      assert.ok(Math.abs(positions[0]-positions[1])<2,unit+' separate label ink '+positions);
    }
    // The note on 実態 meets two different outlines. Check the ink on
    // both sides even when the following reading no longer intersects it.
    await p.goto(origin+'/papers/N2_2003.html');
    const mark=p.locator('#reading-b003 .annotation-label[data-label="（注3）"]');
    for(const width of [430,429,431,430]){
      await passageLayout(p,width,'compact','auto',844);
      for(const rubi of ['show','hide']){
        await setRubi(p,rubi);
        await checkLabelInk(p,'N2_2003',mark,'実態 / （注3） / かぜ '+width+' '+rubi);
      }
    }
    assert.deepEqual(errors,[]);
  }finally{await p.close();}
}

async function checkExamples(browser,{origin,route,passageLayout,setRubi}){
  const p=await browser.newPage(),errors=await route(p),failures=[];
  try{
    for(const unit of ['N3_1991','N3_12_2025','N4_1991','N4_07_2025']){
      await p.goto(origin+'/papers/'+unit+'.html');
      await passageLayout(p,1280,'original',100);
      for(const rubi of ['show','hide']){
        await setRubi(p,rubi);
        const label=p.locator('.answer-example-label').first();
        await label.scrollIntoViewIfNeeded();
        const cell=label.locator('..'),png=await cell.screenshot();
        const result=await p.evaluate(async base64=>{
          const img=new Image();img.src='data:image/png;base64,'+base64;await img.decode();
          const ctx=document.createElement('canvas').getContext('2d'),w=img.width,h=img.height;
          ctx.canvas.width=w;ctx.canvas.height=h;ctx.drawImage(img,0,0);
          const pixels=ctx.getImageData(0,0,w,h).data,rows=[];
          for(let y=0;y<h;y++){
            let lit=0;
            for(let x=3;x<w-3;x++)if(pixels[4*(y*w+x)]>90)lit++;
            if(lit&&lit<w-10)rows.push(y);
          }
          return [rows[0],h-1-rows.at(-1)];
        },png.toString('base64'));
        if(Math.abs(result[0]-result[1])>3||Math.min(...result)<1)failures.push([unit,rubi,result]);
      }
    }
    assert.deepEqual(errors,[]);assert.deepEqual(failures,[]);
  }finally{await p.close();}
}
async function checkTransitions(browser,{origin,route,passageLayout,setRubi}){
  const p=await browser.newPage(),errors=await route(p),failures=[];
  try{
    for(const unit of ['N2_1992','N2_1994','N2_1995','N2_1996','N1_1997','N2_1997','N3_2001']){
      await p.goto(origin+'/papers/'+unit+'.html');await passageLayout(p,1280,'original',100);
      for(const mode of ['show','hide']){
        await setRubi(p,mode);
        const pairs=await p.evaluate(()=>{
          const pairs=[],r=document.createRange();
          function edges(el){
            const w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),out=[];
            while(w.nextNode()){
              const n=w.currentNode;
              if(!n.data.trim()||n.parentElement.closest('rt,rp,.sr-only,.visual-only,.developer-note,[data-historical-margin-label=true],.option-number,.tex-latin'))continue;
              r.selectNodeContents(n);
              for(const b of r.getClientRects())if(b.width)out.push(b.bottom);
            }
            return out;
          }
          function pair(a,b,pt){
            const pitch=pt?pt*96/72:parseFloat(getComputedStyle(b).lineHeight);
            pairs.push([b.textContent.slice(0,9),edges(b)[0]-edges(a).at(-1),pitch]);
          }
          for(const node of document.querySelectorAll('[data-historical-bracket-label],[data-historical-text-role=labeled_paragraph]')){
            const next=node.nextElementSibling;
            if(next?.matches('p,[data-historical-bracket-label]')&&!next.closest('.reading-notes'))
              pair(node,next,node.hasAttribute('data-historical-margin-bracket')?26.90:23.11);
          }
          for(const node of document.querySelectorAll('p + [data-historical-continuation-slot]:not([data-historical-slot-geometry])')){
            const prev=node.previousElementSibling;
            if(prev.matches('[data-historical-inline-body]')&&node.dataset.historicalContinuationSlot==='ア')pair(prev.previousElementSibling,prev,40.05);
            pair(prev,node,prev.matches('[data-historical-inline-body]')?0:31.08);
          }
          for(const el of document.querySelectorAll('[data-task=grammar] .question + .source-block:has(.old-dialogue-opening)'))
            pair(el.previousElementSibling.querySelector('.option-item:last-of-type .option-text'),el.querySelector('.dialogue-utterance'),36.08);
          return pairs;
        });
        console.log(unit,mode,JSON.stringify(pairs));
        assert.ok(pairs.length,unit);
        for(const [text,dy,pitch] of pairs)if(!Number.isFinite(dy)||Math.abs(dy-pitch)>1.5)failures.push([unit,text,dy,pitch]);
      }
    }
    assert.deepEqual(errors,[]);assert.deepEqual(failures,[]);
  }finally{await p.close();}
}
async function checkSettling(browser,{origin,route,passageLayout,setRubi,settle}){
  const {checkLabelInk}=require('./test_reader_note_reflow.cjs');
  // A fallback face can require a deeper note than the final reader face.
  // The first paint with loaded fonts must match a return to the same width.
  const cold=await browser.newPage({viewport:{width:1280,height:900}}),coldErrors=await route(cold);
  try{
    let unlock,loads=0;
    const gate=new Promise(resolve=>{unlock=resolve;});
    const delay=async r=>{loads++;await gate;await r.fallback();};
    await cold.route('**/*.woff2*',delay);
    try{
      await cold.goto(origin+'/papers/N1_1999.html',{waitUntil:'domcontentloaded'});
      await cold.waitForFunction(()=>document.fonts.status==='loading'&&
        document.querySelector('.paper[data-layout] #reading-b001 .inline-note .passage-marker-text'));
    }finally{unlock();}
    await cold.waitForLoadState('load');await cold.unroute('**/*.woff2*',delay);
    assert.ok(loads>0);
    await settle(cold);
    const positions=()=>cold.evaluate(()=>{
      const term=document.querySelector('#reading-b001 [data-note-label="（注3）"]');
      const block=term.closest('.source-block'),y=block.getBoundingClientRect().top;
      const rect=el=>{const b=el.getBoundingClientRect();return [b.left,b.top-y,b.width,b.height];};
      return [term,term.closest('p'),term.querySelector('.passage-marker-text'),block,
        document.getElementById('reading-q001')].flatMap(rect);
    });
    const initial=await positions();
    for(const width of [1100,1280]){
      await cold.setViewportSize({width,height:900});await settle(cold);
    }
    const restored=await positions();
    assert.ok(initial.every((v,i)=>Math.abs(v-restored[i])<.15),
      'N1_1999 initial note geometry differs after a font load and resize '+JSON.stringify({initial,restored}));
    assert.deepEqual(coldErrors,[]);
  }finally{await cold.close();}
  const p=await browser.newPage({deviceScaleFactor:1.25}),errors=await route(p);
  try{
    let release,requests=0;
    const gate=new Promise(r=>{release=r;});
    const delay=async r=>{requests++;await gate;await r.fallback();};
    await p.route('**/*.woff2*',delay);
    try{
      await p.goto(origin+'/papers/N3_12_2025.html',{waitUntil:'domcontentloaded'});
      await passageLayout(p,320,'compact',200);
      await p.waitForFunction(()=>document.fonts.status==='loading',undefined,{polling:50});
    }finally{release();}
    await p.waitForLoadState('load');await p.unroute('**/*.woff2*',delay);
    await settle(p);assert.ok(requests>0,'late reader fonts were not requested');
    const geometry=()=>p.evaluate(()=>{
      const elements=[...document.querySelectorAll('#reading-b005 .reference-label,#reading-b005,#reading-q006,#vocab-b001 .answer-bubble')];
      return elements.flatMap(e=>{
        const b=e.getBoundingClientRect();
        return [b.left,b.top+scrollY,b.width,b.height];
      });
    });
    await passageLayout(p,1920,'standard','auto',1080);await setRubi(p,'show');
    const original=await geometry();assert.ok(original.length>=32);
    for(let cycle=0;cycle<2;cycle++){
      for(const width of [651,650,320,650,651]){
        await passageLayout(p,width,'compact',200);
        for(const mode of ['hide','show']){
          await setRubi(p,mode);
          const result=await checkComponentInk(p);
          assert.deepEqual(result.failures,[]);
        }
      }
      for(const zoom of [113,137,100]){
        await p.evaluate(value=>{
          const field=document.querySelector('#paper-zoom');field.value=value;
          field.dispatchEvent(new Event('input',{bubbles:true}));
        },zoom);
        await settle(p);
        assert.equal(await p.locator('#paper-zoom').inputValue(),String(zoom));
      }
      await passageLayout(p,1920,'standard','auto',1080);await setRubi(p,'show');
      const restored=await geometry();
      assert.equal(restored.length,original.length);
      assert.ok(restored.every((n,i)=>Math.abs(original[i]-n)<.1),'Auto → 200% → Auto must converge');
    }
    // Force a region narrower than four undistorted bubbles, even after
    // caption reflow. Exercise real keyboard focus and both scroll limits.
    await passageLayout(p,320,'compact',200);await setRubi(p,'hide');
    const line=p.locator('#vocab-b001 .example-answer-line').first();
    await line.evaluate(el=>{el.style.setProperty('max-width','135px','important');});
    await line.focus();await settle(p);
    assert.ok(await line.evaluate(el=>document.activeElement===el&&el.scrollWidth>el.clientWidth));
    assert.deepEqual((await checkComponentInk(p)).failures,[]);
    await line.evaluate(el=>{el.scrollLeft=0;});await p.keyboard.press('ArrowRight');
    await p.waitForFunction(()=>document.activeElement.scrollLeft>0);
    assert.deepEqual(errors,[]);
  }finally{await p.close();}

  const page=await browser.newPage(),faults=await route(page),failures=[];
  try{
    for(const [unit,id,name,width,mode,text] of [
      ['N1_2008','reading-b001','（注4）',1280,'original',100],
      ['N1_2008','reading-b001','（注13）',320,'compact','auto'],
      ['N2_1995','reading-b001','（注3）',375,'standard','auto'],
      ['N2_12_2022','reading-b009','（注4）',375,'standard','auto'],
      ['N3_07_2025','reading-b006','②',1920,'standard','auto'],
      ['N3_12_2025','reading-b005','②',1280,'original',100],
      ['N1_1998','reading-b002','（注3）',1920,'standard','auto']
    ]){
      await page.goto(origin+'/papers/'+unit+'.html');
      await passageLayout(page,width,mode,text,width===1920?1080:900);
      const mark=page.locator('#'+id+' .passage-marker-text[data-label="'+name+'"]').first();
      assert.ok(await mark.count(),unit+' '+name);
      for(const state of ['show','hide']){
        await setRubi(page,state);
        try{await checkLabelInk(page,unit,mark,name);}catch(e){failures.push(e.message);}
      }
    }
    assert.deepEqual(faults,[]);assert.deepEqual(failures,[]);
  }finally{await page.close();}
}
module.exports={inspectComponents,checkComponentInk,answerInk,checkComponents,checkClearance,checkExamples,checkTransitions,checkSettling};
