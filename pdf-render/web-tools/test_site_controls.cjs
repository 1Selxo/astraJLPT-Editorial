/* Shared preferences and navigation must work before opening a paper.
 * Run with Node and Playwright. ASTRA_ENGINE selects a browser engine. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const site=path.resolve(__dirname,'../../astraJLPT'),origin='http://astra.test';
const engine=process.env.ASTRA_ENGINE||'chromium';
const read=name=>fs.readFileSync(path.join(site,name),'utf8');
const registry=JSON.parse(read('../editorial-json/publication_registry.json')).entries;
const mirrorRoot='https://github.com/astraJLPT/astraJLPT-Editorial/tree/main/additional-assets/OfficialDownloads';
const catalogue='https://www.jlpt.jp/samples/sampleindex.html';
const tooltip="The JLPT website is PWNED lol, when they're back up this will hyperlink them";
const downloads=[];
function collectDownloads(unit,markup){
  const record=registry.find(row=>row.content_unit===unit);
  const anchors=markup.match(/<a [^>]*>Official Download ↗<\/a>/g)||[];
  assert.equal(anchors.length,record?1:0,unit);
  if(record)downloads.push({anchor:anchors[0],record});
}
async function checkDownloads(browser){
  const page=await browser.newPage();
  const attrs=await page.evaluate(tags=>tags.map(tag=>{
    const link=new DOMParser().parseFromString(tag,'text/html').querySelector('a');
    return [link.textContent,link.href,link.getAttribute('title')];
  }),downloads.map(d=>d.anchor));
  await page.close();
  const mirrors=attrs.some(([,url])=>url.startsWith(mirrorRoot+'/'));
  const targets=new Set();
  let books=0,samples=0;
  for(const [i,{record}] of downloads.entries()){
    const {content_unit:unit,level,publication_year:year}=record;
    const sample=record.content_kind==='sample';
    if(sample)samples++;else books++;
    const url=sample?'https://www.jlpt.jp/samples/sample09.html':mirrors?mirrorRoot+'/'+year+'/'+level:catalogue;
    assert.deepEqual(attrs[i],['Official Download ↗',url,!sample&&mirrors?tooltip:null],unit);
    if(mirrors&&!sample){
      targets.add(url);
      const folder=path.join(site,'../additional-assets/OfficialDownloads',String(year),level);
      assert.deepEqual(fs.readdirSync(folder).sort(),['G','R','V','answer','sheet'].map(s=>level+s+'.pdf'),unit);
    }
  }
  assert.deepEqual([books,samples,targets.size],[25,10,mirrors?10:0]);
  console.log('PASS 35 official download labels, destinations and decoded titles');
}
function installed(){
  const links=new Map();
  let pages=0,official=0,partial=0,samples=0;
  const destinations=html=>[...html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>(PDF|Official Download|Open (?:GitHub )?principal source) ↗<\/a>/g)].map(m=>m.slice(1));
  for(const kind of ['levels','papers','reviews','sources','']){
    const files=kind?fs.readdirSync(path.join(site,kind)).filter(x=>x.endsWith('.html')):['index.html'];
    for(const file of files){
      const name=path.join(kind,file),html=read(name);
      if(!html.includes('id="page-data"')){assert.match(html,/location\.replace/);continue;}
      pages++;
      for(const id of ['boar','settings','rubi-hide','rubi-show','paper-zoom','text-size','cross-wrong']){
        assert.equal(html.split('id="'+id+'"').length,2,name+' '+id);
      }
      assert.match(html,/class="settings-label-text">settings<\/span>/,name);
      const checked=html.match(/<input\b(?=[^>]*name="settings-view")(?=[^>]*checked)[^>]*value="(\w+)"/);
      assert.equal(checked?.[1],kind==='levels'?'behavior':kind==='papers'?'reading':'appearance',name);
      if(kind==='levels'){
        assert.doesNotMatch(html,/>(?:Old written paper|Written paper|Modern official sample)</);
        for(const [card] of html.matchAll(/<article class="paper-card".*?<\/article>/gs)){
          const block=card.match(/<div class="paper-launch-links">(.*?)<\/div>/s)[1];
          const unit=block.match(/href="\.\.\/papers\/([^"]+)\.html"/)[1];
          collectDownloads(unit,block);
          assert.ok(!links.has(unit));links.set(unit,destinations(block));
          assert.equal((card.match(/data-ruby-stat=/g)||[]).length,3,unit);
          if(card.includes('>Partial paper<'))partial++;
          if(card.includes('>Official sample<'))samples++;
        }
      }
      if(kind==='sources'){
        const book=registry.find(r=>r.level+'_'+r.publication_year+'.workbook.html'===file);
        assert.ok(book,name);
        collectDownloads(book.content_unit,html);
      }
      if(kind==='papers'){
        const nav=html.match(/<div class="paper-nav">(.*?)<\/div>/s)[1],docs=destinations(nav);
        collectDownloads(path.basename(file,'.html'),nav);
        assert.doesNotMatch(nav,/class="download-note"|Official Download omits/,name);
        assert.deepEqual(docs,links.get(path.basename(file,'.html')),name);
        assert.match(docs[0][0],/^\.\.\/assets\/pdfs\//);assert.match(docs[1][0],/^\.\.\/assets\/pdfs-norubi\//);
        assert.match(docs.at(-1)[1],/^Open (GitHub )?principal source$/);
        if(docs.length===4){assert.equal(docs[2][1],'Official Download');official++;}
        else assert.equal(docs.length,3);
        links.delete(path.basename(file,'.html'));
      }
    }
  }
  assert.equal(links.size,0);assert.equal(official,15);
  assert.equal(partial,9);assert.equal(samples,5);
  console.log('PASS '+pages+' pages, generated PDF pairs, official downloads and principal destinations');
}
async function check(browser,width){
  const page=await browser.newPage({viewport:{width,height:850}}),errors=[];
  page.setDefaultTimeout(8000);
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>{
    const url=new URL(route.request().url()),target=path.resolve(site,decodeURIComponent(url.pathname).slice(1));
    if(url.origin!==origin||!target.startsWith(site+path.sep))return route.abort();
    return route.fulfill({path:target});
  });
  const settle=()=>page.evaluate(async()=>{await document.fonts.ready;for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);});
  async function checkTopbar(){
    const w=page.viewportSize().width,where=page.url()+' at '+w+'px';
    const bar=await page.locator('.topbar').boundingBox();
    const logo=await page.locator('.wordmark').boundingBox();
    assert.equal(logo.height,w>650?25:21,where);
    if(w<=650&&await page.locator('.paper-nav').count()){
      const nav=await page.locator('.paper-nav').boundingBox();
      assert.ok(nav.y>=logo.y+logo.height&&nav.y+nav.height<=bar.y+bar.height,where);
    }else assert.equal(bar.height,68,where);
  }
  async function go(name,initial){
    await page.goto(origin+'/'+name);
    await settle();
    assert.deepEqual(errors,[],name);
    await checkTopbar();
    assert.equal(await page.locator('[name=settings-view]:checked').inputValue(),initial,name);
    assert.deepEqual(await page.locator('[name=settings-view]+span').allTextContents(),['paper','behavior','marking','theme','timer','LLM','browser']);
    assert.equal(await page.locator('#boar img').evaluate(el=>el.naturalWidth>0&&el.clientWidth===66&&el.clientHeight===44),true,name);
    if(initial!=='reading'){
      assert.equal(await page.locator('.settings-label-text').isVisible(),true,name);
      assert.equal(await page.locator('#timer-limit-form').count(),0);
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name);
  }
  const open=async()=>{await page.locator('#settings>summary').click();await settle()};
  const close=()=>page.keyboard.press('Escape');
  const tab=async key=>{
    await page.locator('[name=settings-view][value='+key+']+span').click();await settle();
    assert.ok(await page.locator('[data-settings='+key+']').isVisible(),key);
    assert.ok(await page.locator('.settings-panel').evaluate(e=>e.scrollWidth<=e.clientWidth+1),key+' width '+width);
  };
  const radio=async(name,value)=>page.locator('[name='+name+'][value="'+value+'"]').evaluate(el=>el.click());
  const percent=async(key,value)=>{
    const field=page.locator('#'+key+'-percent');
    await field.fill(value);await field.press('Enter');await settle();
    assert.equal(await field.inputValue(),value);
  };
  const visibleLinks=()=>page.locator('.paper-launch-links').first().locator('a:visible').allTextContents();
  await go('index.html','appearance');
  await open();await tab('reading');
  await percent('text','150');await percent('zoom','110');
  await page.locator('label[for=rubi-hide]').click();
  await radio('spacing','compact');
  await tab('marking');
  assert.notEqual(await page.locator('[data-mark=circle] .question-no').evaluate(e=>getComputedStyle(e,'::after').maskImage),'none');
  await radio('marking','margin');await radio('circle-correct','circle');
  await close();await open();
  assert.equal(await page.locator('[name=settings-view]:checked').inputValue(),'marking');
  await close();
  await go('levels/N1.html','behavior');
  assert.deepEqual(await visibleLinks(),['Start paper →','PDF ↗']);
  assert.match(await page.locator('.paper-launch-links [data-rubi-only]:visible').first().getAttribute('href'),/N1_2018\.workbook\.norubi\.pdf$/);
  assert.equal(await page.locator('.catalog-warning.developer-only:visible').count(),0);
  await open();
  await page.locator('label:has(>[name=auto-grade][value=hide])').click();
  await radio('unclick-answer','disable');
  await tab('reading');
  assert.equal(await page.locator('#text-percent').inputValue(),'150');
  await page.locator('label[for=rubi-show]').click();
  await close();
  assert.match(await page.locator('.paper-launch-links [data-rubi-only]:visible').first().getAttribute('href'),/pdfs\/N1_2018\.workbook\.pdf$/);
  await page.locator('#boar').click();
  assert.deepEqual(await visibleLinks(),['Start paper →','PDF ↗','Official Download ↗','Open principal source ↗']);
  assert.equal(await page.locator('.catalog-warning.developer-only:visible').count(),1);
  // Check the mobile boundary and the fluid cover width without repeating the reader tests.
  for(const w of width===1366?[650,651,800,width]:[width]){
    if(page.viewportSize().width!==w)await page.setViewportSize({width:w,height:850});
    await checkTopbar();
    const coverWidth=w>650?Math.min(144,Math.max(128,w*.17)):w>380?115:88;
    const gap=await page.locator('.paper-grid').evaluate(grid=>getComputedStyle(grid).rowGap);
    assert.equal(gap,w>650?'16px':'28px');
    const cards=await page.locator('.paper-card').evaluateAll(nodes=>nodes.map(card=>{
      const cover=card.querySelector('.paper-cover img').getBoundingClientRect();
      const stats=card.querySelector('.metrics');
      return {width:cover.width,extra:card.getBoundingClientRect().height-cover.height,
        fits:card.scrollWidth<=card.clientWidth+1&&stats.scrollWidth<=stats.clientWidth+1};
    }));
    for(const card of cards){
      assert.ok(Math.abs(card.width-coverWidth)<.05,`${w}px viewport, expected ${coverWidth}px cover, got ${card.width}px`);
      assert.ok(card.fits);
      if(w>=1150)assert.ok(card.extra<1);
    }
  }
  await go('sources/N1_2018.workbook.html','appearance');
  await open();await tab('timer');await radio('timer-direction','up');await tab('llm');await tab('browser');await close();
  await go('reviews/N1_12_2026.html','appearance');
  await open();await tab('reading');await page.locator('label[for=rubi-hide]').click();await close();
  assert.equal(await page.title().then(title=>title.includes('no rubi')),false);
  await page.locator('#boar').click();
  assert.equal(await page.locator('#boar').getAttribute('aria-pressed'),'false');
  for(const unit of ['N1_workbook_2018','N5_sample_2009','N1_set_2011_2012','N3_set_2011_2012']){
    await go('papers/'+unit+'.html','reading');
    assert.equal(await page.locator('#timer-limit-form').count(),1);
    assert.equal(await page.locator('.paper-nav a[data-rubi-only=hide]').isVisible(),true);
    const links=page.locator('.paper-nav a:visible');
    const source=unit.includes('_set_')?'Open GitHub principal source ↗':'Open principal source ↗';
    const documents=['PDF ↗','Official Download ↗',source];
    assert.deepEqual((await links.allTextContents()).slice(1),documents,unit);
    const choices=await page.evaluate(()=>['text-percent','zoom-percent'].map(id=>document.getElementById(id).value)
      .concat(['auto-grade','unclick-answer','rubi','spacing','marking','circle-correct','timer-direction'].map(key=>document.querySelector('[name='+key+']:checked').value)));
    assert.deepEqual(choices,['150','110','hide','disable','hide','compact','margin','circle','up']);
    await page.locator('#boar').click();
    assert.equal(await page.locator('.paper-nav a.developer-only').isVisible(),true);
    assert.deepEqual((await links.allTextContents()).slice(1),[...documents,'Review'],unit);
    await page.locator('#boar').click();
    if(unit.includes('_set_')){
      const legacy=unit.slice(0,2)+'_07_2011';
      const key='astraJLPT:web:v1:paper3:'+legacy;
      const data=await page.locator('#page-data').evaluate(el=>JSON.parse(el.textContent));
      assert.equal(data.paper.storage_unit,legacy);
      assert.equal(data.paper.public_class,'workbook');
      assert.equal(data.paper.public_identity.publication.kind,'practice_set');
      const pdf=page.locator('.paper-nav a[data-rubi-only]:visible');
      assert.equal(await pdf.getAttribute('href'),'../assets/pdfs-norubi/'+unit+'.workbook.norubi.pdf');
      const first=data.questions[0],input=page.locator('#'+first.id+'-1');
      await input.evaluate(el=>el.click());
      const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
      assert.equal(saved.bindings[first.id],first.binding);
      await radio('rubi','show');await page.reload();await settle();
      assert.equal(await pdf.getAttribute('href'),'../assets/pdfs/'+unit+'.workbook.pdf');
      assert.ok(await input.isChecked());
      await radio('rubi','hide');await page.reload();await settle();
      assert.ok(await input.isChecked());
    }
  }
  assert.deepEqual(errors,[]);await page.close();
  console.log('PASS '+engine+' '+width+'px, settings and developer mode across page types');
}
(async()=>{
  installed();
  const browser=await require('playwright')[engine].launch();
  try{await checkDownloads(browser);for(const width of [1366,390,320])await check(browser,width);}
  finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
