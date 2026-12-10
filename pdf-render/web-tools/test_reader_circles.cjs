/* Compare the actual baselines and painted columns with the same line
 * at ordinary spacing. Range boxes alone include the empty corners of ⑥. */
const assert=require('node:assert/strict');

function circleLines(mark,minimum){
  const slot=mark.parentElement,paragraph=mark.closest('p'),range=document.createRange();
  const walker=document.createTreeWalker(paragraph,NodeFilter.SHOW_TEXT),bottoms=[];
  let anchor;
  while(walker.nextNode()){
    const node=walker.currentNode;
    if(!node.data.trim()||node.parentElement.closest('rt,rp,.sr-only,[aria-hidden=true],.tex-latin'))continue;
    range.selectNodeContents(node);
    for(const box of range.getClientRects()){
      if(!box.width)continue;
      if(slot.contains(node))anchor=box.bottom;
      if(!bottoms.some(y=>Math.abs(y-box.bottom)<.6))bottoms.push(box.bottom);
    }
  }
  bottoms.sort((a,b)=>a-b);
  const i=bottoms.findIndex(y=>Math.abs(y-anchor)<.6);
  if(i<0||i+1>=bottoms.length)throw Error('Missing body line at '+mark.closest('u').textContent);
  return {pitch:(bottoms[i+1]-bottoms[i])*devicePixelRatio,minimum,
    previous:i?(bottoms[i]-bottoms[i-1])*devicePixelRatio:null,
    next:i+2<bottoms.length?(bottoms[i+2]-bottoms[i+1])*devicePixelRatio:null};
}

async function facingInk(page,mark){
  const clip=await mark.evaluate(el=>{
    const r=document.createRange();r.selectNodeContents(el);
    const b=r.getBoundingClientRect(),x=Math.max(0,Math.floor(b.left)-2);
    return {x:Math.floor(x*devicePixelRatio),y:Math.floor((b.top-3)*devicePixelRatio),
      width:Math.ceil((b.right-x+2)*devicePixelRatio),height:Math.ceil((b.height*3+6)*devicePixelRatio)};
  });
  const style=await page.addStyleTag({content:'/* circle ink probe */'});
  try{
    const images=[];
    for(const css of ['.paper *{visibility:hidden!important}',
      '.paper *{visibility:hidden!important}.paper [data-circle-probe],.paper .old-reference-label:has([data-circle-probe]),.paper .circle-art:has([data-circle-probe]),.paper .circle-art :is(mask,mask image){visibility:visible!important}',
      '[data-circle-probe]{visibility:hidden!important}']){
      await style.evaluate((el,text)=>{el.textContent=text;},css);
      images.push((await page.screenshot()).toString('base64'));
    }
    return await page.evaluate(async ({images,clip})=>{
      const [blank,circle,other]=await Promise.all(images.map(async data=>{
        const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
        const canvas=document.createElement('canvas');canvas.width=clip.width;canvas.height=clip.height;
        const ctx=canvas.getContext('2d');ctx.drawImage(img,-clip.x,-clip.y);return ctx.getImageData(0,0,clip.width,clip.height);
      }));
      const contrast=(image,i)=>Math.max(...[0,1,2].map(c=>Math.abs(image.data[i+c]-blank.data[i+c])));
      const visible=(image,i)=>contrast(image,i)>35;
      const {width,height}=blank,edges=new Int32Array(width).fill(-1),tops=new Int32Array(width).fill(height);
      let top=height,bottom=-1,full=0;
      for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        full=Math.max(full,contrast(other,(y*width+x)*4),contrast(circle,(y*width+x)*4));
        if(!visible(circle,(y*width+x)*4))continue;
        edges[x]=y;tops[x]=Math.min(tops[x],y);top=Math.min(top,y);bottom=Math.max(bottom,y);
      }
      if(bottom<0)throw Error('Missing circle ink');
      // An antialiased edge can cover only part of a pixel. The distance
      // between the two reconstructed edges includes the uncovered part
      // of each boundary pixel as well as the completely blank rows.
      const empty=(image,x,y)=>1-contrast(image,(y*width+x)*4)/full;
      let gap=height,underline=height,optical=height,ruleOptical=height;
      for(let x=0;x<width;x++)if(edges[x]>=0){
        for(let y=Math.floor((top+bottom)/2)-1;y>=0;y--)if(visible(other,(y*width+x)*4)){
          const rows=tops[x]-y-1;underline=Math.min(underline,rows);
          ruleOptical=Math.min(ruleOptical,rows+empty(circle,x,tops[x])+empty(other,x,y));break;
        }
        for(let y=Math.floor((top+bottom)/2);y<height;y++)if(visible(other,(y*width+x)*4)){
          const rows=y-edges[x]-1;gap=Math.min(gap,rows);
          optical=Math.min(optical,rows+empty(circle,x,edges[x])+empty(other,x,y));break;
        }
      }
      return {gap,underline,optical,ruleOptical};
    },{images,clip});
  }finally{await style.evaluate(el=>el.remove());}
}

function disableCircleReserve(el){
  const slot=el.parentElement;slot.classList.remove('circle-clearance');
  slot.style.setProperty('--circle-depth','0px');slot.style.setProperty('--circle-extra','0px');
}
function restoreCircleReserve(el,old){
  const slot=el.parentElement;
  if(old.style===null)slot.removeAttribute('style');else slot.setAttribute('style',old.style);
  slot.classList.toggle('circle-clearance',old.clear);
}
async function measureCircle(page,mark){
  const saved=await mark.evaluate(el=>{
    const r=document.createRange();r.selectNodeContents(el);
    const ruler=document.createElement('span');
    ruler.style.cssText='position:absolute;visibility:hidden;width:var(--point)';
    el.closest('.paper').append(ruler);
    const minimum=ruler.getBoundingClientRect().width*devicePixelRatio/2;
    ruler.remove();
    (el.querySelector('.circle-glyph')||el).setAttribute('data-circle-probe','');
    const slot=el.parentElement,old={style:slot.getAttribute('style'),clear:slot.classList.contains('circle-clearance'),x:scrollX,y:scrollY,minimum};
    scrollBy({top:r.getBoundingClientRect().top-160,behavior:'instant'});return old;
  });
  try{
    // Measure both layouts before hiding any paint. Temporarily hiding the
    // native ruby layer can itself invalidate Chromium's ruby line boxes.
    const active=await mark.evaluate(circleLines,saved.minimum);
    await mark.evaluate(disableCircleReserve);
    const ordinary=await mark.evaluate(circleLines,saved.minimum);
    await mark.evaluate(restoreCircleReserve,saved);
    const ink=await facingInk(page,mark);let bare=ink;
    if(Math.abs(active.pitch-ordinary.pitch)>=.05){
      await mark.evaluate(disableCircleReserve);bare=await facingInk(page,mark);
    }
    return {active,ordinary,...ink,bare:bare.gap,bareOptical:bare.optical};
  }finally{
    await mark.evaluate(restoreCircleReserve,saved);
    await mark.evaluate((el,old)=>{
      (el.querySelector('.circle-glyph')||el).removeAttribute('data-circle-probe');
      scrollTo({left:old.x,top:old.y,behavior:'instant'});
    },saved);
  }
}

async function checkCircleSpacing(browser,{origin,route,setRubi}){
  const failures=[];
  // These readings have no opposing annotation. Adding a circle elsewhere
  // in the passage must leave native ruby at its freshly laid-out pitch.
  for(const [unit,block,reading] of [
    ['N1_2004','reading-b004','のどごえ'],['N2_1992','reading-b001','ぬし'],
    ['N2_1998','reading-b002','そ']
  ]){
    const page=await browser.newPage({viewport:{width:1920,height:1080}});
    try{
      const errors=await route(page);await page.goto(origin+'/papers/'+unit+'.html');
      for(const mode of ['show','hide']){
        await setRubi(page,mode);
        const ruby=page.locator('#'+block+' rt').filter({hasText:new RegExp('^'+reading+'$')}).first();
        const actual=(await ruby.evaluate(circleLines,0)).previous;
        await ruby.evaluate(el=>{
          const p=el.closest('p'),display=p.style.display;
          p.style.display='none';void p.offsetHeight;p.style.display=display;
        });
        const fresh=(await ruby.evaluate(circleLines,0)).previous;
        if(!Number.isFinite(actual)||!Number.isFinite(fresh)||Math.abs(actual-fresh)>.1)
          failures.push([unit,reading,mode,'native ruby pitch',actual,'fresh',fresh].join(' '));
      }
      assert.deepEqual(errors,[]);
    }finally{await page.close();}
  }
  for(const [unit,block,symbol,word,width,dpr] of [
    ['N1_1991','reading-b001','⑥','こうしたケース',1280,2],
    ['N1_1991','reading-b001','⑥','こうしたケース',1829,1.4],
    ['N1_1991','reading-b002','⑥','それなら',345,1.4],
    ['N1_1991','reading-b002','⑥','それなら',335,1.5],
    ['N1_1991','reading-b002','⑥','それなら',984,2.6],
    ['N1_07_2009','reading-b001','①','そういう傾向',345,1.4],
    ['N1_1992','reading-b002','③','問い返すと',1280,2],
    ['N1_1994','reading-b001','①','言い返すこともある',345,1.4],
    ['N1_2005','reading-b001','②','役に立たないことが多い',1280,2],
    ['N2_1999','reading-b002','④','ものすごく',345,1.4],
    ['N2_1991','reading-b001','①','食べたり飲んだり',1920,1],
    ['N2_1995','reading-b002','②','トマト',345,1.4],
    ['N2_1998','reading-b001','③','同じウソでも',1920,1]
  ]){
    const page=await browser.newPage({viewport:{width,height:860},deviceScaleFactor:dpr});
    try{
      const errors=await route(page);await page.goto(origin+'/papers/'+unit+'.html');
      for(const mode of ['show','hide']){
        await setRubi(page,mode);
        const mark=page.locator('#'+block+' u[data-reference-label="'+symbol+'"] .old-reference-label');
        assert.ok((await mark.locator('..').locator('..').innerText()).includes(word));
        const sample=await measureCircle(page,mark);
        const {active,ordinary,gap,bare,underline,optical,ruleOptical,bareOptical}=sample;
        const info=[unit,word,width,dpr,mode,JSON.stringify(sample)].join(' ');
        // These targets face ordinary text. Even if font hinting at
        // this scale consumes the remaining gap, only the deficit is due.
        const added=active.pitch-ordinary.pitch;
        if(gap<0||underline<0||optical<active.minimum||ruleOptical<active.minimum||
          (bareOptical>=ordinary.minimum&&Math.abs(added)>.1)||
          added>Math.max(0,Math.ceil(ordinary.minimum)-bare)+1.05||
          ['previous','next'].some(k=>Math.abs(active[k]-ordinary[k])>.1))failures.push(info);
      }
      assert.deepEqual(errors,[]);
    }finally{await page.close();}
  }
  // The diary's six ordinary notes are the approved control. Compare all
  // body-line positions, including the following paragraphs, at both wraps.
  for(const [width,dpr] of [[1280,2],[345,1.4]]){
    const page=await browser.newPage({viewport:{width,height:860},deviceScaleFactor:dpr});
    try{
      const errors=await route(page);await page.goto(origin+'/papers/N1_12_2025.html');
      for(const mode of ['show','hide']){
        await setRubi(page,mode);
        const result=await page.locator('#reading-b008').evaluate(block=>{
          const slots=[...block.querySelectorAll('.passage-marker:has(.annotation-label)')];
          const body=()=>[...block.querySelectorAll('p')].flatMap(p=>{
            const walker=document.createTreeWalker(p,NodeFilter.SHOW_TEXT),ys=[],range=document.createRange();
            while(walker.nextNode()){
              const node=walker.currentNode;
              if(!node.data.trim()||node.parentElement.closest('rt,rp,.sr-only,[aria-hidden=true]'))continue;
              range.selectNodeContents(node);ys.push(...[...range.getClientRects()].map(r=>r.bottom));
            }
            return ys;
          });
          const before=body(),styles=slots.map(s=>s.getAttribute('style'));
          slots.forEach(s=>s.style.setProperty('--marker-depth','0px'));
          const after=body();
          slots.forEach((s,i)=>styles[i]===null?s.removeAttribute('style'):s.setAttribute('style',styles[i]));
          return {notes:slots.length,movement:Math.max(0,...after.map((v,i)=>Math.abs(v-before[i])))};
        });
        assert.equal(result.notes,6);assert.ok(result.movement<.1,'Diary '+[width,mode,JSON.stringify(result)].join(' '));
      }
      assert.deepEqual(errors,[]);
    }finally{await page.close();}
  }
  assert.deepEqual(failures,[]);
}
module.exports={measureCircle,checkCircleSpacing};
