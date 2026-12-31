// Run from the repository root with Node and Playwright. No live backend calls.
const {chromium}=require('playwright');
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),zlib=require('node:zlib');
const assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||'.');
const loops=Number(process.argv[3]||3);
const files=new Map();
const images=new Set();
const types={js:'text/javascript',html:'text/html',css:'text/css',svg:'image/svg+xml',jpg:'image/jpeg',webp:'image/webp',png:'image/png',woff2:'font/woff2',flac:'audio/flac',wav:'audio/wav',mp3:'audio/mpeg'};
const api='https://lolroll-roster-intensa.flutedaria128.chatgpt.site';
const server=http.createServer((req,res)=>{
  const name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
  const type=types[name.split('.').pop()];
  if(!type||!/^([\w-]+\.(js|css)|index\.html|assets\/[\w./-]+)$/.test(name)||name.includes('..'))return res.writeHead(404).end();
  if(!files.has(name)){
    const p=path.join(root,name);
    if(!fs.existsSync(p))return res.writeHead(404).end();
    const gzip=type.startsWith('text')||name.endsWith('.svg');
    const buf=fs.readFileSync(p);
    files.set(name,{body:gzip?zlib.gzipSync(buf):buf,head:{'Content-Type':type,'Cache-Control':'public,max-age=600',...(gzip?{'Content-Encoding':'gzip'}:{})}});
  }
  const {head,body}=files.get(name);
  if(name.startsWith('assets/champions/'))images.add(name);
  res.writeHead(200,{...head,'Content-Length':body.length});res.end(body);
});
async function run(browser,entry,mode){
  const ctx=await browser.newContext({viewport:{width:1920,height:960},reducedMotion:'reduce',serviceWorkers:'block'});
  const p=await ctx.newPage(),errors=[];
  p.on('pageerror',err=>errors.push(err.message));
  // Local fixture, including stable portraits, preserves native HTTP cache.
  await p.addInitScript(api=>{
    let seed=1100;
    Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const real=window.fetch;
    window.fetch=(url,opt)=>String(url).startsWith(api)?Promise.resolve(Response.json({version:'0',changes:[]})):real(url,opt);
    window.lab={cls:0,lcp:0};
    for(const type of ['largest-contentful-paint','layout-shift']){
      new PerformanceObserver(l=>{for(const r of l.getEntries()){
        if(type==='layout-shift'){if(!r.hadRecentInput){lab.cls+=r.value;lab.nodes=r.sources?.map(s=>[s.node?.id||s.node?.className||s.node?.nodeName,Math.round(s.previousRect.x),Math.round(s.currentRect.x),Math.round(s.previousRect.y),Math.round(s.currentRect.y)])}}
        else {lab.lcp=r.startTime;lab.target=r.element?.tagName}
      }}).observe({type,buffered:true});
    }
  },api);
  const c=await ctx.newCDPSession(p);
  await c.send('Network.enable');
  // Optional reproducible comparison without external font CDN latency.
  if(process.env.PERF_LOCAL_ONLY)await c.send('Network.setBlockedURLs',{urls:['https://*']});
  await c.send('Performance.enable');
  const metrics=async()=>Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
  await c.send('Network.emulateNetworkConditions',{offline:false,latency:30,downloadThroughput:2500000,uploadThroughput:1250000});

  const data={};
  for(const name of ['cold','warm']){
    await p.goto(entry);
    await p.waitForTimeout(300);
    const m=await p.evaluate(()=>{
      const nav=performance.getEntriesByType('navigation')[0];
      return {...lab,load:nav.loadEventEnd,dom:nav.domContentLoadedEventEnd,
        bytes:[nav,...performance.getEntriesByType('resource')].reduce((n,e)=>n+(e.transferSize?e.encodedBodySize:0),0)};
    });
    if(process.env.TRACE_LOAD&&name==='cold')console.log(m);
    for(const n of ['load','dom','lcp','cls','bytes'])data[name+n]=m[n];
  }

  images.clear();
  if(mode==='spin'){
    if(await p.locator('#solo').isVisible())await p.click('#solo');
    const timings=await p.evaluate(async()=>{
      document.getElementById('motion').click();
      const t=performance.now(),start=AudioBufferSourceNode.prototype.start;
      const measured={late:0,heard:0,audioStart:null};
      AudioBufferSourceNode.prototype.start=function(...args){
        if(Math.abs(this.buffer.duration-7.6)<.01){
          measured.heard=1;measured.audioStart=performance.now()-t;
        }
        return start.apply(this,args);
      };
      document.getElementById('spin').click();
      const seen=new Set();
      return new Promise(ok=>{
        function check(){
          if(document.querySelector('.trails'))measured.trails??=performance.now()-t;
          for(const el of document.querySelectorAll('#deck .card')){
            if(+el.style.opacity<.05||!el.item?.c)continue;
            const pic=el.querySelector('.portrait');
            if(!pic||seen.has(el.item))continue;
            seen.add(el.item);
            const url=new URL(basePortrait(el.item.c),location.href).href;
            if(!performance.getEntriesByName(url).length)measured.late++;
          }
          if(!document.querySelector('#stage.won'))requestAnimationFrame(check);
          else{
            measured.duration=performance.now()-t;
            measured.soundBytes=performance.getEntriesByType('resource').filter(e=>e.name.includes('/audio/')).reduce((n,r)=>n+r.encodedBodySize,0);
            ok(measured);
          }
        }
        requestAnimationFrame(check);
      });
    });
    assert.deepEqual(errors,[]);
    await ctx.close();return {...data,...timings};
  }
  const id=mode==='stats'?'bookGrid':'list';
  const m0=await metrics();
  data.open=await p.evaluate(mode=>{let start=performance.now();mode==='library'?openPool():document.getElementById(mode).click();return new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(performance.now()-start))))},mode);
  await p.waitForTimeout(500);
  const m1=await metrics();
  data.task=(m1.TaskDuration-m0.TaskDuration)*1000;
  data.portraits=images.size;data.requested=Array.from(images).reduce((sum,f)=>sum+files.get(f).body.length,0);
  data.cpu=await p.evaluate(({id,mode})=>{
    const grid=document.getElementById(id);
    const t=performance.now();
    for(let i=0;i<10;i++){
      if(mode==='stats'){
        const q=document.getElementById('bookQuery');
        q.value=i%2?'':'а';q.dispatchEvent(new Event('input'));
      }else grid.querySelector('input').click();
      void grid.offsetHeight;
    }
    return performance.now()-t;
  },{id,mode});
  await p.waitForTimeout(200);
  data.images=images.size;
  assert.deepEqual(errors,[]);
  await ctx.close();return data;
}
(async()=>{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const entry='http://127.0.0.1:'+server.address().port+'/';
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const rows=[];
    const modes=process.env.SPIN_PROFILE?['spin']:['stats','library'];
    for(let i=0;i<loops;i++)for(const mode of modes)rows.push({mode,...await run(browser,entry,mode)});
    const median=(list,k)=>{const a=list.map(v=>v[k]).filter(Number.isFinite).sort((a,b)=>a-b);if(!a.length)return null;return +((a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2).toFixed(k.endsWith('cls')?4:2)};
    for(const key of ['load',...modes]){
      const group=rows.filter(r=>key==='load'||r.mode===key);
      const names=Object.keys(rows[0]).filter(n=>n!=='mode'&&/^(cold|warm)/.test(n)===(key==='load'));
      console.log(key,Object.fromEntries(names.map(n=>[n,median(group,n)])));
    }
    if(process.env.PERF_OUT)fs.writeFileSync(process.env.PERF_OUT,JSON.stringify(rows));
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>server.close());
