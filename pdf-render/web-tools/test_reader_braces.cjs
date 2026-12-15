/* Closing braces retain ordinary choice indentation and complete answer cells. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');

async function checkBracedChoices(browser,{origin,route,settle,setRubi}){
  const site=path.resolve(__dirname,'../../astraJLPT');
  const units=fs.readdirSync(path.join(site,'papers')).filter(name=>name.endsWith('.html')&&
    fs.readFileSync(path.join(site,'papers',name),'utf8').includes('old-braced-choices'));
  let groups=0,closing=0;
  for(const name of units){
    const context=await browser.newContext(),page=await context.newPage(),errors=await route(page);
    try{
      await page.goto(origin+'/papers/'+name);await settle(page);
      groups+=await page.locator('.old-braced-choices').count();
      for(const [width,text] of [[1280,100],[375,100],[320,200]]){
        await page.setViewportSize({width,height:900});
        await page.locator('#text-size').evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));},text);
        for(const rubi of ['show','hide']){
          await setRubi(page,rubi);await settle(page);
          const rows=await page.locator('.old-braced-choices').evaluateAll(wrappers=>wrappers.map(wrapper=>{
            const grid=wrapper.querySelector('.options-grid'),question=wrapper.closest('.question');
            const suffixOnly=wrapper.firstElementChild===grid;
            const probe=document.createElement('span');
            probe.style.cssText='position:absolute;width:calc(var(--nominal-em) * var(--option-indent-em));height:0';
            question.append(probe);const indent=probe.getBoundingClientRect().width;probe.remove();
            const box=wrapper.getBoundingClientRect(),g=grid.getBoundingClientRect();
            const cells=[...grid.querySelectorAll('.option')].map(el=>el.getBoundingClientRect());
            return {id:question.id,suffixOnly,indent,offset:g.left-box.left,
              cellInset:Math.min(...cells.map(b=>b.left))-box.left,
              overlap:cells.some((b,i)=>i&&b.top<cells[i-1].bottom-1),
              pageOverflow:document.documentElement.scrollWidth-innerWidth};
          }));
          for(const row of rows){
            const label=name+' '+row.id+' '+width+'px '+text+'% rubi '+rubi;
            assert.ok(row.pageOverflow<=1,label+' overflows the page');
            assert.ok(!row.overlap,label+' overlaps answer cells');
            assert.ok(row.cellInset>=-.5,label+' clips the left answer border');
            if(row.suffixOnly){
              assert.ok(Math.abs(row.offset-row.indent)<1,label+' loses the normal choice indent');
              if(width===1280&&rubi==='show')closing++;
            }
          }
        }
      }
      // Real answer selection still works inside a scrolled group.
      await page.locator('.old-braced-choices input').first().evaluate(el=>el.click());
      assert.equal(await page.locator('.old-braced-choices input:checked').count(),1);
      assert.deepEqual(errors,[]);console.log('PASS braced choices '+name);
    }finally{await context.close();}
  }
  assert.equal(groups,29);assert.equal(closing,9);
  console.log(JSON.stringify({units:units.length,groups,closing,states:groups*6,result:'pass'}));
}
module.exports={checkBracedChoices};
