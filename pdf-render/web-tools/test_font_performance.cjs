// From the repository root: node pdf-render/web-tools/test_font_performance.cjs [baseline] [unit...]
// Alternate the original and candidate builds. Measure cold and same-paper cached visits
// over local HTTP. Prime the server's byte cache separately so Git and compression are untimed.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process'),http=require('node:http'),{gzipSync}=require('node:zlib');
const {chromium}=require('playwright');
const base=process.argv[2]||'e52f31c7801149c4abe804a30ec765b640152e4a';
const units=process.argv.length>3?process.argv.slice(3):['N1_12_2026'];
const profiles=[[50,40,1],[20,50,4],[5,100,6]]; // Mbps, added latency in ms, CPU slowdown
const repeats=Number(process.env.ASTRA_FONT_RUNS||3);
assert.ok(/^[a-f0-9]{7,40}$/.test(base)&&Number.isInteger(repeats)&&repeats>=3);
const types={html:'text/html',js:'text/javascript',css:'text/css',woff2:'font/woff2',
  svg:'image/svg+xml',json:'application/json',png:'image/png',jpg:'image/jpeg',webp:'image/webp'};
function payload(version,file){
  const body=version==='baseline'
    ?execFileSync('git',['show',base+':astraJLPT/'+file],{maxBuffer:12e6,windowsHide:true})
    :fs.readFileSync(path.join('astraJLPT',file));
  const ext=path.extname(file).slice(1),zip=/^(html|js|css|svg|json)$/.test(ext);
  const data=zip?gzipSync(body,{level:6}):body;
  return {data,headers:{'Content-Type':types[ext]||'application/octet-stream',
    'Cache-Control':ext==='html'?'no-store':'public, max-age=600',
    'Content-Length':data.length,...(zip?{'Content-Encoding':'gzip'}:{})}};
}
async function host(){
  const cache=new Map(),errors=[];
  const server=http.createServer((req,res)=>{
    try{
      const key=decodeURIComponent(new URL(req.url,'http://localhost').pathname.slice(1));
      if(key==='favicon.ico'){res.writeHead(204);return res.end()}
      const [version,...parts]=key.split('/'),file=parts.join('/');
      assert.ok(['baseline','candidate'].includes(version)&&/^(assets|papers|locale)\/[\w./-]+$/.test(file)&&!file.includes('..'));
      if(!cache.has(key))cache.set(key,payload(version,file));
      const {data,headers}=cache.get(key);
      res.writeHead(200,headers);res.end(data);
    }catch(e){errors.push(e.message);res.writeHead(404);res.end()}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {server,errors,url:'http://127.0.0.1:'+server.address().port+'/'};
}
async function visit(page,url){
  await page.goto(url,{timeout:120000});
  return page.evaluate(async()=>{
    const frame=()=>new Promise(requestAnimationFrame);
    await document.fonts.ready;
    await frame();await frame();
    const ready=performance.now();
    if(!document.documentElement.classList.contains('js')||[...document.fonts].some(f=>f.status==='error'))
      throw Error('Reader or font load failed');
    const resources=performance.getEntriesByType('resource');
    const fonts=resources.filter(r=>r.name.includes('.woff2'));
    const nav=performance.getEntriesByType('navigation')[0];
    const start=performance.now(),radio=document.querySelector('.question .answer-radio:not(:checked)');
    radio.click();await frame();await frame();
    const answer=performance.now()-start;
    if(!radio.checked)throw Error('Answer input did not respond');
    return {fontStart:Math.round(Math.min(...fonts.map(f=>f.startTime))),
      fontEnd:Math.round(Math.max(...fonts.map(f=>f.responseEnd))),
      ready:Math.round(ready),firstPaint:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime||0),
      answer:Math.round(answer),requests:fonts.length,
      fontBytes:fonts.reduce((n,r)=>n+(r.transferSize?r.encodedBodySize:0),0),
      bodyBytes:[nav,...resources].reduce((n,r)=>n+(r.transferSize?r.encodedBodySize:0),0)};
  });
}
async function pair(browser,url,[mbps,latency,cpu]){
  const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try{
    const session=await context.newCDPSession(page);
    await session.send('Network.enable');
    await session.send('Network.emulateNetworkConditions',{offline:false,latency,
      downloadThroughput:mbps*1e6/8,uploadThroughput:mbps*1e6/8});
    await session.send('Emulation.setCPUThrottlingRate',{rate:cpu});
    const cold=await visit(page,url);
    await page.goto('about:blank');
    const warm=await visit(page,url);
    assert.deepEqual(errors,[]);
    assert.ok(cold.requests>0&&cold.fontBytes>0,'Missing cold font transfer');
    assert.equal(warm.fontBytes,0,'Cached repeat fetched another font');
    return {cold,warm};
  }finally{await context.close()}
}
function median(rows){
  return Object.fromEntries(Object.keys(rows[0]).map(key=>{
    const values=rows.map(row=>row[key]).sort((a,b)=>a-b),mid=Math.floor(values.length/2);
    return [key,values.length%2?values[mid]:(values[mid-1]+values[mid])/2];
  }));
}
async function compare(browser,target,unit,profile,runs){
  const samples={baseline:[],candidate:[]};
  for(let i=0;i<runs;i++){
    const order=['baseline','candidate'];
    if(i%2)order.reverse();
    for(const version of order)samples[version].push(await pair(browser,target(version),profile));
    for(const state of ['cold','warm']){
      const before=samples.baseline[i][state],after=samples.candidate[i][state];
      assert.ok(after.requests<=before.requests&&after.fontBytes<=before.fontBytes,
        JSON.stringify({unit,profile,state,problem:'additional font requests or bytes',before,after}));
    }
  }
  const issues=[];
  for(const state of ['cold','warm']){
    const [before,after]=Object.values(samples).map(group=>median(group.map(row=>row[state])));
    console.log(JSON.stringify({unit,profile,state,repeats:runs,before,after}));
    // Allow scheduling noise, especially with CPU emulation and vsync.
    for(const [metric,floor] of [['ready',100],['firstPaint',100],['answer',50]])
      if(after[metric]>before[metric]+Math.max(floor,.15*before[metric]))
        issues.push([unit,profile,state,metric,before[metric],after[metric]]);
  }
  return issues;
}
async function main(){
  const browser=await chromium.launch(),{server,url,errors}=await host(),issues=[];
  try{
    for(const unit of units){
      const target=v=>url+v+'/papers/'+unit+'.html';
      for(const variant of ['baseline','candidate']){
        const page=await browser.newPage({viewport:{width:390,height:844}});
        await visit(page,target(variant));await page.close();
      }
      assert.deepEqual(errors,[]);
      for(const profile of profiles){
        const flagged=await compare(browser,target,unit,profile,repeats);
        if(flagged.length){
          // First paint can land on either side of layout work on cached visits.
          // Preserve the warning and independently repeat with the same thresholds.
          console.warn('Rechecking possible timing regression',JSON.stringify(flagged));
          issues.push(...await compare(browser,target,unit,profile,Math.max(9,repeats)));
        }
      }
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(issues,[],'Possible reader regression: '+JSON.stringify(issues));
  }finally{server.close();await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});

