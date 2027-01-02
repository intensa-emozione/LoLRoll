// Run from the repository root with Node 22+ and Playwright installed.
// Pass LOLROLL_WORKER for editor integration tests against an isolated Sites checkout.
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const root=process.cwd();
const site='https://intensa-emozione.github.io/LoLRoll/';
const api='https://lolroll-api-intensa.netlify.app';
const special={id:'user-b75eaf3c-77a7-4408-8e56-b92422fe14d5',name:'Тестовая карта',range:'melee',damage:'AP',roles:[1,4]};
const snapshot={changes:[special],version:randomUUID()};
if(process.env.LOLROLL_PORTRAIT)special.image='portrait/'+randomUUID()+'.webp';
const screenshots=process.env.LOLROLL_SHOTS;
const checkKey=randomUUID().replaceAll('-','').repeat(2);
const workerDir=process.env.LOLROLL_WORKER;
const isolatedWorker=require('./worker.cjs');
const worker=workerDir&&isolatedWorker(workerDir,snapshot,checkKey);
const intros=[],sparkles=[];
const errors=[],offline=new Set(),clips=[];
let browser;
const shot=async(p,name)=>{
  if(screenshots)await p.screenshot({path:path.join(screenshots,name+'.png'),fullPage:true});
};
async function open(suffix='',width=1366,height=768,reducedMotion='no-preference',clientRoot=root,rosterHandler,hasTouch=false){
  const p=await browser.newPage({viewport:{width,height},reducedMotion,hasTouch,serviceWorkers:'block'});
  p.setDefaultTimeout(15000);
  p.on('pageerror',e=>{errors.push(e);console.error(e)});
  await p.exposeFunction('onClip',duration=>(duration===1?sparkles:Math.abs(duration-7.6)<.01?intros:clips).push({p,duration}));
  await p.addInitScript(()=>{
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      window.onClip(this.buffer.duration);return start.apply(this,args);
    };
  });
  await p.context().route('**/*',async route=>{
    const req=route.request(),url=req.url();
    if(url.startsWith(site)){
      const name=url.slice(site.length).split(/[?#]/)[0];
      return route.fulfill({path:path.join(clientRoot,name.endsWith('/')||!name?name+'index.html':name)});
    }
    if(!url.startsWith(api+'/'))return route.abort();
    if(url.startsWith(api+'/matchups?')||url===api+'/sales'||url===api+'/player')
      return route.fulfill({status:503,headers:{'access-control-allow-origin':'*'},json:{}});
    if(offline.has(p))return route.abort();
    const headers={'access-control-allow-origin':new URL(site).origin};
    if(url.startsWith(api+'/portrait/')&&special.image&&url===api+'/'+special.image)return route.fulfill({headers,path:process.env.LOLROLL_PORTRAIT});
    if(rosterHandler&&new URL(url).pathname==='/roster')return rosterHandler(route,headers);
    if(!worker&&url===api+'/roster')return route.fulfill({headers,json:snapshot});
    assert(worker);
    const res=await worker.fetch(new Request(url,{method:req.method(),headers:req.headers(),body:req.postData()}));
    if(url.startsWith(api+'/portrait/')||url.startsWith(api+'/sound/'))return route.fulfill({headers:Object.fromEntries(res.headers),status:res.status,body:Buffer.from(await res.arrayBuffer())});
    const body=await res.text();
    return route.fulfill({headers:Object.fromEntries(res.headers),status:res.status,body});
  });
  await p.goto(site+suffix);
  if(!suffix)await p.click('#solo');
  return p;
}
async function spinLines(){
  const p=await open();
  const lines=()=>p.locator('#portal > button:visible').evaluateAll(nodes=>nodes.map(b=>
    [getComputedStyle(b).opacity,...['::before','::after'].map(side=>{
      const s=getComputedStyle(b,side);
      return [s.backgroundImage,s.opacity,s.display,s.width];
    })]));
  const before=await lines();
  assert.equal(before.length,5);
  await p.click('#spin');
  await p.waitForSelector('#hub:disabled',{state:'attached'});
  const disabled=()=>p.locator('#portal > button:visible:disabled').count();
  assert.equal(await disabled(),5);
  assert.deepEqual(await lines(),before);
  await p.waitForSelector('#stage.won');
  await p.waitForSelector('#spin:enabled');
  assert.equal(await disabled(),0);
  assert.deepEqual(await lines(),before);
  await p.close();
  console.log('PASS stable menu connectors during spin');
}
async function checkStats(page,selector,draw){
  let requests=0;
  await page.route(api+'/matchups?*',async route=>{
    const params=new URL(route.request().url()).searchParams;
    const id=params.get('id'),role=Number(params.get('role'));
    const ids=['Mel','Ahri','Vi','Garen','Leona','Ashe','Azir'].filter(x=>x!==id);
    const rows=ids.map(id=>({id,games:1500,percent:52}));
    if(id===await page.locator(selector+' .buildGuide').first().getAttribute('data-champ'))requests++;
    await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{
      id,role,allyRole:role===2?3:2,tier:'emerald_plus',patch:'16.24',date:'2026-12-10',
      counters:rows.slice(0,3),allies:rows.slice(3,6)
    }});
  });
  await draw();
  const guide=page.locator(selector+' .buildGuide').first();
  const button=guide.locator('.buildHead');
  await guide.locator('.opRow').first().waitFor({state:'attached'});
  assert.equal(await guide.locator('a').count(),0);
  assert.equal(await button.getAttribute('aria-expanded'),'false');
  await button.focus();await button.press('Enter');
  await guide.locator('.opRow').first().waitFor();
  assert.equal(await guide.locator('.opRow').count(),6);
  assert.equal(await page.locator(selector+' [aria-expanded=true]').count(),1);
  assert(await guide.evaluate(el=>el.scrollWidth<=el.clientWidth));
  await button.press('Space');
  assert.equal(await button.getAttribute('aria-expanded'),'false');
  await button.click();
  assert.equal(requests,1);
  await button.click();
  assert.equal(await page.locator('.opStats,.matchLink,.allyLink').count(),0);
  console.log('PASS accordion keyboard and cache',selector);
}
async function solo(){
  const p=await open();
  await p.waitForFunction(()=>lookup.has('user-b75eaf3c-77a7-4408-8e56-b92422fe14d5'));
  await p.waitForTimeout(800);
  await shot(p,'home');
  await p.click('#roles button:nth-child(2)');
  await p.click('[data-range=melee]');await p.click('[data-damage=AP]');
  await p.click('#sound');await p.click('#motion');
  await p.reload();await p.waitForSelector('#spin');
  for(const s of ['#roles button:nth-child(2)','[data-range=melee]','[data-damage=AP]'])
    assert.equal(await p.getAttribute(s,'aria-pressed'),'true');
  for(const s of ['#motion','#sound'])assert.equal(await p.getAttribute(s,'aria-pressed'),'false');
  await p.keyboard.press('Space');await p.waitForSelector('.won');
  assert(await p.evaluate(()=>{const e=prefs.history[0];return e.r===1&&matches(lookup.get(e.id),prefs)}));
  await p.click('#amount');await p.fill('#search','тестовая карта');
  await p.getByText('Только найденные').click();await p.click('#close');
  await p.click('#spin');await p.waitForSelector('.won[data-legend]');
  assert.equal(clips.length,0);assert.equal(intros.length,0);
  await p.click('#sound');await p.click('#motion');
  const begin=Date.now();
  await p.click('#spin');await p.waitForSelector('.trails');await p.waitForTimeout(2180);
  const scale=await p.evaluate(()=>new DOMMatrix(getComputedStyle(document.querySelector('#deck')).transform).a);
  assert(scale>.72&&scale<.76);
  await shot(p,'speed');
  await p.waitForSelector('.card.focus.sealed');
  await shot(p,'seal');
  await p.waitForSelector('.won[data-legend]');await p.waitForTimeout(300);
  console.log('spin ms with preload + 300ms',Date.now()-begin,'min scale',scale);
  assert.equal(clips.length,1);assert(Math.abs(clips[0].duration-5.22)<.1);
  assert.equal(await p.textContent('.card.focus b'),special.name);
  assert.equal(await p.locator('#soloGuide > *').count(),0);
  assert.equal(intros.filter(x=>x.p===p).length,1);
  await shot(p,'legend');
  await p.setViewportSize({width:375,height:812});
  await p.waitForTimeout(800);await shot(p,'legend-mobile');
  await p.click('#sound');assert(await p.evaluate(()=>!playing));
  await p.click('#motion');await p.click('#sound');
  await p.click('#spin');await p.waitForTimeout(450);assert.equal(clips.length,2);
  await p.reload();await p.waitForSelector('#spin');assert.equal(await p.evaluate(()=>prefs.history.length),4);
  await p.click('#past');assert.equal(await p.locator('#list .row').count(),4);await p.click('#close');
  assert.equal(clips.length,2);
  await p.close();
  const standard=await open();
  await standard.waitForFunction(()=>lookup.has('user-b75eaf3c-77a7-4408-8e56-b92422fe14d5'));
  await standard.click('#spin');await standard.waitForSelector('.trails');await standard.waitForTimeout(2330);
  await shot(standard,'full-speed');
  await standard.click('#motion');
  await standard.waitForSelector('.won');
  assert(await standard.evaluate(()=>!introSource));
  assert.equal(await standard.locator('.trails,.spark,.track,.fireworks').count(),0);
  await standard.close();
  await smallSolo();
  console.log('PASS solo, filters, settings, history, reduced motion, legendary MP3, responsive views');
}
async function smallSolo(){
  const small=await open('',320,640,'reduce');
  assert.equal(await small.getAttribute('#motion','aria-pressed'),'false');
  await small.click('#amount');await small.fill('#search','Aatrox');
  await small.getByText('Только найденные').click();await small.click('#close');
  await checkStats(small,'#soloGuide',()=>small.click('#spin'));
  assert.equal(await small.locator('#soloGuide a').count(),0);
  assert.equal(await small.locator('.trails,.spark').count(),0);
  for(const [width,height] of [[320,640],[390,844],[768,1024],[844,390],[1366,768]]){
    await small.setViewportSize({width,height});
    assert(await small.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+width);
    await shot(small,'normal-'+width);
  }
  await small.close();
}
async function offlineBuild(){
  for(const name of ['index.html','LolRoll.html']){
    const p=await browser.newPage({reducedMotion:'reduce'});
    p.on('pageerror',e=>errors.push(e));
    await p.route('https://**/*',r=>r.abort());
    await p.goto(require('node:url').pathToFileURL(path.resolve(name)).href);
    if(name==='LolRoll.html'){
      assert(await p.locator('.wordmark img').evaluate(img=>img.naturalWidth>0&&img.src.startsWith('data:image/png;')));
      const loaded=()=>p.evaluate(()=>Object.values(Object.getOwnPropertyDescriptors(window.bundled)).filter(d=>d.value).length);
      assert(await loaded()<=4);
      await p.click('#stats');
      await p.waitForFunction(()=>document.querySelector('#bookGrid img')?.naturalWidth>0);
      assert(await loaded()<100);
      await p.evaluate(()=>{Storage.prototype.setItem=()=>{throw new DOMException('Storage blocked','SecurityError')}});
      await p.keyboard.press('Escape');
    }
    await p.evaluate(()=>{window.open=(...args)=>{window.link=args}});
    await p.click('#duo');
    assert.deepEqual(await p.evaluate(()=>window.link),[site+'?duo=1','_blank','noopener']);
    await p.click('#solo');
    await p.click('#spin');await p.waitForSelector('.won');
    assert.equal(await p.evaluate(()=>pool.length),173);
    if(name==='LolRoll.html'){
      assert(await p.isVisible('#toast'));
      assert(await p.isEnabled('#spin'));
      await p.click('#spin');
      await p.waitForFunction(()=>prefs.history.length===2);
    }
    await p.close();
  }
  console.log('PASS file: original and bundled');
}
// Use document coordinates so that a deliberate scroll to a button is not a layout shift.
async function anchors(p){
  return p.evaluate(()=>{
    const selectors=['#stage','#roles','.launch','#soloGuide'];
    return selectors.map(s=>{
      const r=document.querySelector(s).getBoundingClientRect();
      return [s,Math.round(r.x+scrollX),Math.round(r.y+scrollY),Math.round(r.width)];
    });
  });
}
async function fitsViewport(p){
  const [width,height,sw,sh]=await p.evaluate(()=>[innerWidth,innerHeight,
    document.documentElement.scrollWidth,document.documentElement.scrollHeight]);
  assert(sw<=width&&sh<=height,'viewport '+width+'x'+height+' document '+sw+'x'+sh);
}
async function fullHD(){
  const p=await open('',1920,940,'reduce');
  await p.waitForFunction(()=>lookup.has('user-b75eaf3c-77a7-4408-8e56-b92422fe14d5'));
  await p.evaluate(()=>document.fonts.ready);
  await p.click('#sound');
  await p.evaluate(()=>openPool());await p.fill('#search','Aatrox');
  await p.getByText('Только найденные').click();await p.click('#close');
  for(const height of [940,960,1000,1080]){
    await p.setViewportSize({width:1920,height});
    await fitsViewport(p);
    const before=await anchors(p);
    await p.click('#spin');await p.waitForSelector('.won .focus');
    await fitsViewport(p);
    assert.deepEqual(await anchors(p),before);
    await p.click('.buildHead');
    assert.deepEqual(await anchors(p),before);
    await p.click('#spin');await p.waitForSelector('.buildHead[aria-expanded=false]');
    assert.deepEqual(await anchors(p),before);await fitsViewport(p);
  }
  await p.close();
  console.log('PASS Full HD folded guide, anchors and restart');
}
async function editor(){
  const p=await open('intensa-emozione/#'+checkKey);
  p.on('dialog',d=>d.accept());
  await p.click('#config');assert(!p.url().includes('#'));
  await p.waitForSelector('#entries button:enabled');
  assert(await p.locator('#entries [data-portrait]').count()>0);
  await p.fill('#find','тестовая карта');await p.click('#entries .row');
  assert(await p.isChecked('#legendary'));
  assert.equal(await p.inputValue('#clip'),'patokin');
  const editable=await p.isEnabled('#legendary');
  assert.equal(await p.isEnabled('#profile'),editable);
  if(editable){
    await p.selectOption('#profile','sun');
    await p.selectOption('#clip','');
    await p.click('#save');await p.waitForSelector('#browse');
    await p.click('#entries .row');
    assert.equal(await p.inputValue('#profile'),'sun');
    assert.equal(await p.inputValue('#clip'),'');
    const data=await (await worker.fetch(new Request(api+'/roster'))).json();
    const save=async entry=>worker.fetch(new Request(api+'/save',{method:'POST',
      headers:{'X-Lolroll-Key':checkKey},body:JSON.stringify({id:special.id,entry,version:data.version})}));
    for(const audio of ['../../bad.mp3','https://invalid.invalid',{},'toString']){
      assert.equal((await save({...special,legendary:true,audio,profile:'ember'})).status,400);
    }
    assert.equal((await save(special)).status,200);
    const saved=await (await worker.fetch(new Request(api+'/roster'))).json();
    assert.equal(saved.changes[0].profile,'sun');
    assert.equal((await save(special)).status,409);
  }
  await p.close();
  assert.equal((await worker.fetch(new Request(api+'/check',{method:'POST'}))).status,403);
  console.log('PASS protected editor',editable?'effects v1, legacy save, invalid audio, conflict':'v2 read-only effects');
}
async function audioEditor(){
  const p=await open('intensa-emozione/#'+checkKey,1366,1050);
  p.on('dialog',d=>d.accept());
  await p.click('#config');await p.fill('#find','Aatrox');await p.click('#entries .row');
  if(await p.isHidden('#chooseAudio')){await p.close();return}
  await p.check('#legendary');await p.selectOption('#profile','aurora');await p.selectOption('#sparkLevel','2');
  for(const [mimeType,buffer] of [['audio/mpeg',Buffer.from('<script>')],['text/plain',fs.readFileSync('assets/audio/legendary.mp3')],['audio/mpeg',Buffer.alloc(1048577)]]){
    await p.setInputFiles('#customAudio',{name:'test.mp3',mimeType,buffer});
    await p.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Не удалось'));
    assert.equal(await p.inputValue('#clip'),'');
  }
  await p.setInputFiles('#customAudio',{name:'long.wav',mimeType:'audio/wav',buffer:isolatedWorker.wave(290000)});
  await p.waitForFunction(()=>!document.getElementById('chooseAudio').disabled);
  assert.equal(await p.inputValue('#clip'),'');
  await p.setInputFiles('#customAudio',{name:'short.wav',mimeType:'audio/wav',buffer:isolatedWorker.wave(12000)});
  await p.waitForFunction(()=>document.querySelector('#notice').textContent.includes('0.5'));
  await p.setInputFiles('#customAudio','assets/audio/legendary.mp3');
  await p.waitForFunction(()=>document.querySelector('#notice').textContent.includes('5.2'));
  await p.waitForFunction(()=>document.querySelector('#clip').value==='custom');
  clips.length=0;
  await p.click('#previewEffect');await p.waitForSelector('#portrait[data-legend=aurora]');
  await p.waitForTimeout(600);assert.equal(clips.length,1);
  await shot(p,'editor');
  await p.setViewportSize({width:360,height:780});
  await p.locator('#save').scrollIntoViewIfNeeded();
  assert(await p.evaluate(()=>document.getElementById('editor').scrollWidth<=document.getElementById('editor').clientWidth));
  await shot(p,'editor-mobile');
  await p.click('#save');await p.waitForSelector('#browse');
  await p.click('#entries .row');
  assert.equal(await p.inputValue('#clip'),'custom');
  assert.equal(await p.inputValue('#sparkLevel'),'2');
  await p.close();
  const game=await open('',390,844,'reduce');
  await game.waitForFunction(()=>lookup.get('Aatrox').audio==='custom');
  await game.evaluate(()=>openPool());await game.fill('#search','Aatrox');
  await game.getByText('Только найденные').click();await game.click('#close');
  await game.click('#spin');await game.waitForSelector('.won[data-legend=aurora]');
  await game.waitForTimeout(300);assert.equal(clips.length,2);
  assert(Math.abs(clips[1].duration-5.22)<.1);
  assert.equal(await game.locator('#soloGuide a').count(),0);
  await game.click('#spin');await game.waitForTimeout(500);
  await game.click('#past');await game.click('#collection');
  assert.equal(await game.locator('#list .rareRow').count(),1);
  assert.deepEqual(await game.locator('.totals b').allTextContents(),['2','1','1','2']);
  await shot(game,'legends');
  await game.close();
  console.log('PASS upload MIME/size/decode, preview, publish, persisted custom audio playback and collection');
}
// Simulate reaching the next public-catalog TTL without waiting on real time.
async function advanceSync(p,ms=6*60000){
  const now=await p.evaluate(()=>Date.now());
  await p.clock.setFixedTime(new Date(now+ms));
  await p.evaluate(()=>window.dispatchEvent(new Event('online')));
}
async function catalogRecovery(){
  for(const path of ['', 'intensa-emozione/']){
    const p=await open(path,1280,800,'reduce');
    await p.waitForFunction(()=>lookup.size===174);
    const at=Date.now();
    let ready=false;
    await p.route(api+'/roster*',r=>r.fulfill({headers:{'access-control-allow-origin':'*'},json:{
      ...snapshot,catalog:{patch:'18.1.1',at:at+Number(ready),stats:{},
        ...ready?{}:{statsAt:at-3600000,statsPatch:'17.9.1'},
        cards:[{id:'NextHero',name:'Следующий',roles:ready?[3,4]:[],riotPortrait:true}]}
    }}));
    await advanceSync(p);
    await p.waitForFunction(()=>lookup.has('NextHero'));
    assert.equal(await p.evaluate(()=>pool.some(c=>c.id==='NextHero')),false);
    await p.click('#amount');await p.fill('#search','Следующий');
    assert.equal(await p.locator('#only').count(),0);
    assert(await p.isDisabled('#toggle'));
    await p.click('#close');
    await p.click('#stats');await p.fill('#bookQuery','Следующий');
    assert.match(await p.innerText('#metaStatus'),/архив при Riot 17.9.1/);
    await p.click('[data-champ="NextHero"]');await p.getByText('Роли ещё не опубликованы.').waitFor();
    await p.goto(site+path+'?catalog=1&champion=NextHero&role=4');
    await p.getByText('Роли ещё не опубликованы.').waitFor();
    ready=true;await advanceSync(p);
    await p.waitForSelector('#bookRoles button[value="3"]');
    await p.waitForSelector('#bookRoles button[value="4"][aria-pressed=true]');
    assert.equal(new URL(p.url()).searchParams.get('role'),'4');
    assert.equal(await p.evaluate(()=>pool.some(c=>c.id==='NextHero')),true);
    assert.doesNotMatch(await p.textContent('#metaStatus'),/архив/);
    await p.click('#amount');await p.fill('#search','Следующий');
    assert(await p.isEnabled('#only'));await p.close();
  }
  console.log('PASS Riot-only cards, archive age, verified role recovery on both pages');
}
async function sharedPreferences(){
  const first=await open('',1366,768,'reduce');
  await first.waitForFunction(()=>lookup.size===174);
  const opened=first.waitForEvent('popup');
  await first.evaluate(()=>{window.open()});
  const second=await opened;
  try{
    await second.goto(site+'intensa-emozione/');
    await second.waitForFunction(()=>lookup.size===174);
    await first.click('#amount');await first.fill('#search','Aatrox');
    await first.click('#only');await first.click('#close');
    await first.click('#spin');await first.waitForSelector('#stage.won');
    await second.route(api+'/roster*',r=>r.fulfill({headers:{'access-control-allow-origin':'*'},
      json:{...snapshot,version:randomUUID(),changes:[{...special,name:'Другая карта'}]}}));
    await advanceSync(second);
    await second.waitForFunction(()=>champions.some(c=>c.name==='Другая карта'));
    await second.click('#sound');await second.click('#spin');await second.waitForSelector('#stage.won');
    await first.reload();await first.waitForSelector('#spin');
    assert.equal(await first.getAttribute('#sound','aria-pressed'),'false');
    assert.deepEqual(await first.evaluate(()=>pool.map(c=>c.id)),['Aatrox']);
    await first.click('#past');assert.equal(await first.locator('#list .row').count(),2);
    await first.click('#clear');await first.click('#clear');await first.click('#close');
    await second.click('#sound');
    await first.reload();await first.waitForSelector('#spin');await first.click('#past');
    assert.equal(await first.locator('#list .row').count(),0);
  }finally{await second.close();await first.close()}
  console.log('PASS two tabs, pool, history, clearing and independent sound changes');
}
async function automaticArt(){
  const portrait='portrait/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp';
  const patch='16.25.1',at=Date.now();
  const catalog={patch,at,cards:[{id:'NewHero',name:'Новинка',roles:[3],riotPortrait:true}]};
  const art={rev:at,cards:{Ahri:[3,patch],NewHero:[8,patch],Lux:[9,patch],'user-b75eaf3c-77a7-4408-8e56-b92422fe14d5':[1,patch]}};
  const manual={id:'Lux',name:'Люкс',range:'ranged',damage:'AP',roles:[3],image:portrait};
  const initial={catalog,art,version:'initial',changes:[manual,{...special,image:portrait}]};
  const photo=fs.readFileSync(path.join(root,'assets/champions/Ahri.jpg'));
  const cdn='https://ddragon.leagueoflegends.com/cdn/img/champion/loading/';
  for(const [suffix,width,height] of [['',1366,768],['intensa-emozione/',375,812]]){
    let offline=false,manifest=initial;
    const requested=[];
    const p=await open(suffix,width,height,'reduce',root,(route,headers)=>{
      requested.push(route.request().url());
      return offline?route.abort():route.fulfill({headers,json:manifest});
    });
    try{
      await p.route(cdn+'**',route=>offline?route.abort():route.fulfill({contentType:'image/jpeg',body:photo}));
      await p.waitForFunction(()=>lookup.has('NewHero'));
      assert.equal(await p.evaluate(()=>sharedRoster.art('user-b75eaf3c-77a7-4408-8e56-b92422fe14d5')),undefined);
      await p.click('#amount');
      await p.fill('#search','Люкс');
      await p.waitForFunction(()=>document.querySelector('#list .art')?.style.backgroundImage.includes('portrait/aaaaaaaa'));
      assert.equal(await p.locator('#list img.autoPortrait').count(),0);
      await p.fill('#search','Новинка');
      await p.click('#only');await p.click('#close');
      await p.click('#spin');
      await p.waitForSelector('#stage.won');
      const winner=p.locator('#deck .card.focus img.autoPortrait');
      await winner.waitFor();
      assert.equal(await winner.getAttribute('src'),cdn+'NewHero_8.jpg?v='+patch);
      assert.equal(await p.locator('#deck .card.focus b').textContent(),'Новинка');
      await p.waitForFunction(()=>document.querySelector('#deck .focus img.autoPortrait')?.naturalWidth>0);

      offline=true;
      await advanceSync(p);
      await p.reload();await p.waitForSelector('#spin');
      await p.click('#spin');await p.waitForSelector('#stage.won');
      assert.equal(await winner.getAttribute('src'),cdn+'NewHero_8.jpg?v='+patch);
      await p.waitForFunction(()=>document.querySelector('#deck .focus img.autoPortrait')?.hidden);
      assert.match(await p.locator('#deck .focus .art').getAttribute('class'),/sheet/);
      assert(requested.some(url=>new URL(url).searchParams.get('art')===String(at)));

      if(suffix){
        offline=false;
        const headers={'access-control-allow-origin':'*','access-control-allow-headers':'x-lolroll-key',
          'access-control-allow-methods':'POST, OPTIONS'};
        await p.route(api+'/check',route=>route.fulfill({headers,json:manifest}));
        await p.route(api+'/save',route=>{
          if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
          const body=route.request().postDataJSON();
          assert.equal(body.id,'Lux');
          assert.equal(body.photo,null);
          manifest={...initial,version:'updated',changes:[{...manual,image:undefined},initial.changes[1]]};
          return route.fulfill({headers,json:manifest});
        });
        await p.goto(site+'intensa-emozione/index.html#'+checkKey);
        p.on('dialog',dialog=>dialog.accept());
        await p.click('#config');await p.fill('#find','Люкс');
        await p.click('#entries .row');
        assert.equal(await p.locator('#portrait img.autoPortrait').count(),0);
        await p.getByRole('button',{name:'Вернуть автоматический портрет'}).click();
        assert.equal(await p.locator('#portrait img.autoPortrait').getAttribute('src'),cdn+'Lux_9.jpg?v='+patch);
        await p.click('#save');
        await p.waitForFunction(()=>lookup.get('Lux').image===undefined);
        assert.equal(await p.evaluate(()=>lookup.get('Lux').name),'Люкс');
      }
    }finally{await p.close()}
  }
  console.log('PASS official skin in roulette, cached fallback, editor override and automatic reset on desktop/mobile');
}


async function catalogSync(){
  let requests=0;
  const data={version:randomUUID(),changes:[{...special,name:'Патокин'}]};
  const p=await open('',360,740,'reduce',root,async(route,headers)=>{
    const n=++requests;
    if(n===1)await new Promise(resolve=>setTimeout(resolve,2000));
    if(n===2)return route.abort();
    return route.fulfill({headers,json:n===1?data:{...data,version:randomUUID()}});
  });
  await p.click('#amount');
  await p.fill('#search','Патокин');
  assert.match(await p.innerText('#rosterStatus'),/Загружаем/);
  await p.waitForSelector('#list .star');
  assert.equal(await p.evaluate(()=>document.activeElement.id),'search');
  assert.equal(await p.inputValue('#search'),'Патокин');
  await p.click('#list input');
  await advanceSync(p);
  await p.waitForFunction(()=>document.querySelector('#rosterStatus').textContent.includes('неполным'));
  assert.equal(await p.locator('#list .row').count(),1);
  await advanceSync(p,60000);
  await p.waitForFunction(()=>!document.querySelector('#rosterStatus').textContent);
  assert.equal(await p.isChecked('#list input'),false);
  assert.equal(await p.evaluate(()=>document.activeElement.matches('#list input')),true);
  assert.equal(requests,3);
  await p.close();
  console.log('catalog delay, focus, recovery and exclusions OK');
}
async function guideRace(){
  const p=await open('',320,700);
  let kits=0;
  const headers={'access-control-allow-origin':'*'};
  await p.route('https://ddragon.leagueoflegends.com/api/versions.json',r=>r.fulfill({headers,json:['16.24.1']}));
  await p.route('**/data/ru_RU/champion/Aatrox.json',r=>{
    kits++;
    const spell={name:'Умение',description:'<b>Текст</b><br>умения',cooldown:[10,8,6],cost:[20,20,20]};
    return r.fulfill({headers,json:{version:'16.24.1',data:{Aatrox:{
      id:'Aatrox',partype:'Мана',stats:{attackrange:150,armor:30},passive:{name:'Пассивное',description:'{{ broken }}'},
      spells:[kits===1?null:spell,spell,spell,spell]
    }}}});
  });
  let release,started;
  const block=new Promise(resolve=>release=resolve);
  const waiting=new Promise(resolve=>started=resolve);
  const requests=[];
  await p.route(api+'/matchups?*',async route=>{
    const params=new URL(route.request().url()).searchParams;
    const id=params.get('id'),role=Number(params.get('role'));
    requests.push(role);
    if(role===1){started();await block}
    await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{
      id,role,tier:'emerald_plus',patch:'16.24',build:{games:1200,percent:role===1?46:53,boots:[{id:3006,name:'Обувь'}],
        options:[4,5,6].map(slot=>({slot,choices:[{id:3006,name:'Вариант',games:99,percent:53},{id:3007,name:'Без выборки'}]})),
        core:[null],runes:[['Ветка','Руна']],runeStats:{games:0},orders:[{}],combos:[null,'Q → E']}
    }});
  });
  const result=role=>p.evaluate(role=>{
    const target=document.getElementById('soloGuide');
    target.replaceChildren();matchups.guide(target,defaults.get('Aatrox'),role);
  },role);
  const stable=await anchors(p);
  await result(1);await waiting;
  assert.equal(kits,0);
  assert.deepEqual(await anchors(p),stable);
  await p.click('.buildHead');
  await p.getByText('Загружаем данные OP.GG…').waitFor();
  await p.getByText('Riot · описание умений временно недоступно.').waitFor();
  await p.fill('.versus input','Ари');
  await p.click('.buildHead');
  await p.click('.buildHead');
  await p.waitForSelector('.skillToggle');
  assert.equal(await p.inputValue('.versus input'),'Ари');
  assert.equal(await p.locator('.versus input').count(),1);
  assert.equal(await p.getAttribute('.skillToggle','aria-expanded'),'false');
  await p.press('.skillToggle','Enter');
  await p.waitForSelector('.skillSet');
  assert.equal(await p.locator('.skillSet article').count(),5);
  const kit=await p.locator('.kit').innerText();
  assert.equal(await p.locator('.tactics').count(),0);
  assert.doesNotMatch(kit,/broken|<br>|[{}]/);
  assert.match(kit,/10\/8\/6 с · Мана 20/);
  await p.press('.skillToggle','Space');
  assert(await p.locator('.skillFold').evaluate(el=>el.inert));
  await result(2);
  await p.getByText('Винрейт 53%').waitFor();
  const old=p.waitForResponse(r=>r.url().includes('matchups?id=Aatrox&role=1'));
  release();await (await old).finished();
  const head=p.locator('.buildHead');
  assert.equal(await head.getAttribute('aria-expanded'),'false');
  assert.match(await head.innerText(),/53%/);
  await head.click();
  await p.waitForSelector('.skillToggle');
  assert.equal(await p.getAttribute('.skillToggle','aria-expanded'),'false');
  await p.press('.skillToggle','Enter');
  await p.waitForSelector('.skillSet');
  assert.equal(kits,2);
  assert.deepEqual(await p.locator('.buildGroup>h3').allTextContents(),['Предметы','Руны','План игры']);
  assert.equal(await p.locator('.equipment .gearOptions>div').count(),3);
  assert.match(await p.innerText('.equipment'),/малая выборка/);
  assert.doesNotMatch(await p.innerText('.buildGrid'),/Без выборки|undefined|null|NaN/);
  assert.equal(await p.locator('.kit>.skillFold:last-child').count(),1);
  await p.waitForFunction(()=>document.querySelector('.guideFold').getAnimations().length===0);
  assert.equal(await p.locator('.buildGuide a').count(),0);
  assert.equal(await p.getByText('Недостаточно матчей').count(),2);
  await result(2);
  assert.equal(await head.getAttribute('aria-expanded'),'false');
  assert.deepEqual(requests,[1,2]);
  assert.deepEqual(await anchors(p),stable);
  await p.close();
  console.log('PASS pending, partial guide, stale role, new result, cache');
}
async function ornaments(){
  for(const path of ['','intensa-emozione/']){
    const p=await open(path,375,812,'reduce');
    await p.waitForFunction(()=>lookup.has('user-b75eaf3c-77a7-4408-8e56-b92422fe14d5'));
    const marks=p.locator('.rune'),sword=marks.first(),star=marks.last();
    assert.equal(await marks.count(),2);
    await p.click('#sound');
    await p.click('#roles button:nth-child(4)');
    await p.click('main h1');
    const roll=async()=>{
      const count=await p.evaluate(()=>prefs.history.length);
      await p.click('#spin');
      await p.waitForFunction(n=>prefs.history.length>n,count);
      return p.evaluate(()=>prefs.history[0]);
    };
    assert.equal((await roll()).r,3);
    await sword.dblclick();await sword.dblclick();
    assert.equal(await sword.getAttribute('aria-pressed'),'false');
    await star.dblclick();await sword.press('Enter');await sword.press('Enter');
    assert.equal(await star.getAttribute('aria-pressed'),'false');
    const a=await roll();assert(a.id==='Garen'&&a.r===1&&a.legendary);
    assert.equal(await p.getAttribute('#stage','data-legend'),'ember');
    assert.equal((await roll()).r,3);
    await star.press('Space');await star.press('Space');
    const b=await roll();assert(b.id===special.id&&b.r===4&&b.legendary);
    assert.equal(await p.locator('#soloGuide > *,.spark,.trails').count(),0);
    assert.equal((await roll()).r,3);
    await star.dblclick();
    await p.evaluate(()=>lookup.delete('user-b75eaf3c-77a7-4408-8e56-b92422fe14d5'));
    const n=await p.evaluate(()=>prefs.history.length);
    await p.click('#spin');await p.waitForTimeout(100);
    assert.equal(await p.evaluate(()=>prefs.history.length),n);
    assert.equal(await p.locator('.rune[aria-pressed=true]').count(),0);
    assert(!clips.some(x=>x.p===p)&&!intros.some(x=>x.p===p)&&!sparkles.some(x=>x.p===p));
    await p.close();
  }
  console.log('PASS one-shot overrides, cancellation, keyboard, missing card, mute, both pages');
}

async function directory(){
  for(const [suffix,width,height] of [['',1920,940],['intensa-emozione/',320,640]]){
    const p=await open(suffix,width,height,'reduce');
    await p.waitForFunction(()=>lookup.size===174);
    const calls=[];
    let release;
    const block=new Promise(resolve=>release=resolve);
    await p.route(api+'/matchups?*',async route=>{
      const params=new URL(route.request().url()).searchParams;
      const id=params.get('id'),role=Number(params.get('role'));
      calls.push([id,role]);
      if(id==='Aurora'&&role===3)await block;
      await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{
        id,role,tier:'emerald_plus',patch:'16.24',build:{percent:role===3?48:53,games:2100,skills:['Q','W','E']}
      }});
    });
    await p.evaluate(()=>openPool());await p.fill('#search','Aatrox');
    const check=p.locator('#list [data-id="Aatrox"] input');
    await check.uncheck();
    assert(await check.evaluate(input=>input===document.activeElement));
    await check.press('Space');assert(await check.isChecked());
    await p.getByText('Только найденные').click();await p.click('#close');
    await p.click('#spin');await p.waitForSelector('#soloGuide .buildGrid',{state:'attached'});
    await p.click('#soloGuide .buildHead');
    const before=await anchors(p);
    await p.click('#stats');await p.waitForSelector('#directory:not([hidden])');
    assert.equal(await p.locator('#bookGrid [data-champ]').count(),174);
    await p.waitForFunction(()=>document.querySelector('#bookGrid [data-champ] img')?.naturalWidth>0);
    assert(await p.locator('#bookGrid img[data-portrait]').count()>0);
    assert.deepEqual(calls,[['Aatrox',1]]);
    const query=p.locator('#bookQuery');
    assert(await query.evaluate(el=>el===document.activeElement));
    assert(await p.locator('#bookGrid').evaluate(g=>g.children[3].offsetTop>=g.firstChild.offsetTop+g.firstChild.offsetHeight||g.children[3].offsetLeft>g.firstChild.offsetLeft));
    await p.click('#favorites');await p.waitForSelector('#bookGrid .empty');
    await p.click('#favorites');await query.fill('Jinx');await p.click('.star');
    await p.click('#favorites');await query.fill('');
    assert.equal(await p.locator('.star[aria-pressed=true]').count(),1);
    await p.selectOption('#laneFilter','4');
    await p.click('.star');await p.waitForSelector('#bookGrid .empty');
    await p.selectOption('#laneFilter','0');await p.click('#favorites');
    await query.fill('zzzzzzzz');await p.waitForSelector('#bookGrid .empty');
    await query.fill('аврора');await query.press('Enter');
    await p.waitForSelector('#bookRoles button[value="3"][aria-pressed=true]');
    await p.click('#bookRoles button[value="1"]');
    await p.waitForSelector('#bookGuide .buildGrid');
    const old=p.waitForResponse(r=>r.url().includes('matchups?id=Aurora&role=3'));
    release();await (await old).finished();
    assert.match(await p.innerText('#bookGuide .buildHead'),/53%/);
    assert.equal(await p.locator('#bookGuide a,#bookGuide button:not(.versus button)').count(),0);
    await p.click('#bookBack');
    assert.equal(await query.inputValue(),'аврора');
    await query.fill('Aatrox');await p.click('#bookGrid [data-champ]');
    await p.waitForSelector('#bookGuide .buildGrid');
    await p.click('#bookBack');await query.fill('Тестовая карта');await p.click('#bookGrid [data-champ]');
    assert.equal(await p.locator('#bookGuide .buildGuide').count(),0);
    assert.equal(await p.locator('#bookRoles button').count(),0);
    assert.deepEqual(calls,[['Aatrox',1],['Aurora',3],['Aurora',1]]);
    await p.click('#bookBack');await query.fill('');
    await p.locator('#bookGrid [data-champ]').last().click();
    await p.click('#bookBack');
    assert(await p.locator('#bookGrid').evaluate(g=>scrollY>0&&g.lastChild.contains(document.activeElement)));
    await p.keyboard.press('Escape');
    await p.waitForSelector('#directory',{state:'hidden'});
    assert.equal(await p.getAttribute('#soloGuide .buildHead','aria-expanded'),'true');
    assert.deepEqual(await anchors(p),before);
    await p.route(api+'/duo',route=>route.fulfill({headers:{'access-control-allow-origin':'*'},json:{
      patch:'16.24',rows:Array.from({length:10},()=>({adc:'Jinx',support:'Thresh',wins:5216,games:9754}))
    }}));
    await p.click('#duo');assert.equal(await p.locator('#duoScene .back').count(),2);
    await p.getByText('Метовых пар: 1',{exact:true}).waitFor();
    assert(await p.locator('#duoScene .back>svg').first().evaluate(svg=>svg.getBoundingClientRect().width>80));
    await p.click('#duoSpin');await p.waitForSelector('#duoCards article:nth-child(2) .buildGrid');
    assert.match(await p.innerText('#duoSummary'),/53,48%/);
    assert.deepEqual(calls.slice(-2).sort(),[['Jinx',4],['Thresh',5]]);
    assert(await p.locator('#duoPanel').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await p.keyboard.press('Escape');
    await p.close();
  }
  console.log('PASS directory both pages, search, partial, cache, late response, focus and scroll');
}

async function duoCounts(){
  const p=await open('index.html',375,812,'reduce');
  const headers={'access-control-allow-origin':'*'};
  let calls=0,release;
  const gate=new Promise(resolve=>{release=resolve});
  await p.route(api+'/duo',async route=>{
    if(++calls===1){await gate;return route.fulfill({headers,status:503,json:{}})}
    return route.fulfill({headers,json:{patch:'16.24',rows:[]}});
  });
  await p.click('#duo');
  await p.getByText('Метовых пар: …',{exact:true}).waitFor();
  assert(await p.isDisabled('#duoSpin'));
  assert.match(await p.innerText('#duoPanel>small'),/От 50 совместных игр и 51% побед/);
  release();
  await p.getByText('Метовых пар: —',{exact:true}).waitFor();
  assert(await p.isDisabled('#duoSpin'));
  await p.getByRole('button',{name:'Повторить загрузку'}).click();
  await p.getByText('Метовых пар: 0',{exact:true}).waitFor();
  assert.equal(calls,2);
  assert(await p.isDisabled('#duoSpin'));
  assert.equal(await p.textContent('#duoSummary'),'Нет доступных пар.');
  await p.close();

  const small=await open('intensa-emozione/',320,550,'reduce');
  const pair={adc:'Jinx',support:'Thresh',games:50,wins:26};
  let requests=0;
  await small.route(api+'/duo',route=>{
    requests++;
    return route.fulfill({headers,status:202,json:{
      patch:'16.24',partial:true,rows:[pair,pair,{...pair,adc:'Jinx',support:'Lux',games:100,wins:51},
        {...pair,adc:'Ashe',support:'Lux'},{...pair,adc:'Caitlyn',games:49},
        {...pair,adc:'Lucian',games:501,wins:255}]
    }});
  });
  await small.click('#duo');
  const dialog=small.getByRole('main',{name:/Дуо на бот/});
  const adc=dialog.getByRole('combobox',{name:'Стрелок',exact:true});
  const support=dialog.getByRole('combobox',{name:'Поддержка',exact:true});
  const count=async n=>small.getByText('Метовых пар: '+n+' · неполные данные',{exact:true}).waitFor();
  await count(3);
  assert.equal(await adc.evaluate(el=>document.activeElement===el),true);
  for(const [select,role] of [[adc,4],[support,5]]){
    const ids=await select.locator('option').evaluateAll(options=>options.map(o=>o.value));
    const expected=await small.evaluate(role=>[...defaults.values()].filter(c=>c.roles.includes(role)).map(c=>c.id),role);
    assert.deepEqual(ids.slice(1).sort(),expected.sort());
  }
  assert.equal(await support.locator('option[value=Nami]').textContent(),'Нами');
  assert.equal(await adc.locator('option').first().textContent(),'Любой');
  await support.selectOption('Nami');
  await count(0);
  assert(await small.isDisabled('#duoSpin'));
  assert.match(await small.innerText('#duoSummary'),/В доступной выборке нет пар.*Сбор пар ещё не завершён/);
  await small.click('#duoReset');
  assert.equal(await support.inputValue(),'');
  assert(await small.isHidden('#duoReset'));
  await adc.focus();
  await small.keyboard.press('ArrowDown');
  assert.notEqual(await adc.inputValue(),'');
  await adc.selectOption('Jinx');
  await count(2);
  await small.keyboard.press('Tab');
  assert.equal(await support.evaluate(el=>document.activeElement===el),true);
  await support.selectOption('Thresh');
  await count(1);
  await small.click('#duoSpin');
  await small.waitForSelector('#duoScene.revealed');
  assert.match(await small.innerText('#duoSummary'),/Джинкс.*Треш.*52,00%.*малая выборка.*неполные данные/);
  await small.waitForSelector('#duoCards article:nth-child(2)');
  assert.deepEqual(await small.locator('#duoCards .buildGuide').evaluateAll(nodes=>nodes.map(el=>el.dataset.champ)),['Jinx','Thresh']);
  await small.locator('.duoLinks button').last().click();
  assert(await small.locator('#duoCards article').last().evaluate(el=>document.activeElement===el));
  await small.locator('#duoPanel>small').scrollIntoViewIfNeeded();
  assert(await dialog.evaluate(el=>scrollY>0&&el.scrollWidth<=el.clientWidth));
  assert.doesNotMatch(await dialog.innerText(),/До 500 игр — малая выборка/);

  await adc.selectOption('');
  await count(1);
  await small.click('#duoSpin');
  await small.waitForSelector('#duoScene.revealed');
  assert.match(await small.innerText('#duoSummary'),/Джинкс.*Треш/);
  await adc.selectOption('Ashe');
  await count(0);
  assert.match(await small.innerText('#duoSummary'),/В доступной выборке нет пар для выбранных чемпионов/);
  assert(await small.isDisabled('#duoSpin'));
  assert.equal(await small.locator('#duoCards article').count(),0);
  assert.equal(await small.locator('#duoScene.revealed').count(),0);
  await support.selectOption('');
  await count(1);
  assert(await small.isEnabled('#duoSpin'));
  assert.equal(requests,1);
  await small.keyboard.press('Escape');
  assert.equal(await dialog.count(),0);
  await small.close();
  console.log('PASS Duo filters by role, intersections, exact thresholds, keyboard, mobile scroll, error and empty states');
}
async function lateDuo(){
  const p=await open('index.html',1366,768,'reduce');
  const headers={'access-control-allow-origin':'*'};
  let release,calls=0,version=0;
  const gate=new Promise(resolve=>release=resolve),at=Date.now();
  await p.route(api+'/duo',r=>{
    calls++;
    const rows=calls===1?[{adc:'NextHero',support:'Braum',games:100,wins:51}]:
      [{adc:'Jinx',support:'Leona',games:100,wins:51}];
    return r.fulfill({headers,json:{patch:calls===1?'16.24':'17.1',rows}});
  });
  await p.route(api+'/roster*',async r=>{
    await gate;
    if(version)assert.equal(new URL(r.request().url()).searchParams.get('at'),String(at));
    return r.fulfill({headers,json:{...snapshot,catalog:{at:at+version,patch:version?'17.1.1':'16.24.1',
      cards:[{id:'NextHero',name:'Новый герой',roles:[4],riotPortrait:true}]}}});
  });
  try{
    // open() has already loaded a valid base roster. Explicitly expire its
    // refresh marker before exercising a cold, delayed catalogue response.
    await p.waitForFunction(()=>localStorage.getItem('lolroll-roster-check-v2'));
    await p.evaluate(()=>localStorage.removeItem('lolroll-roster-check-v2'));
    await p.goto(site+'?duo=1');
    await p.getByText('Метовых пар: 0',{exact:true}).waitFor();
    release();
    await p.getByText('Метовых пар: 1',{exact:true}).waitFor();
    await p.selectOption('#duoAdc','NextHero');
    await p.click('#duoSpin');await p.waitForSelector('#duoScene.revealed');
    assert.match(await p.innerText('#duoSummary'),/патч 16.24/);
    version=1;
    // Riot can announce the newer region patch before the backend completes
    // aggregation. Assert archive marking at that point, then let online/TTL
    // refresh fetch the real current pair pool automatically.
    await p.evaluate(()=>reliability.noteRealm('17.1'));
    await p.getByText('Метовых пар: 1 · архив 16.24',{exact:true}).waitFor();
    assert.match(await p.innerText('#duoSummary'),/архив 16.24/);
    assert.equal(calls,1);
    await advanceSync(p);
    await p.getByText('Метовых пар: 0',{exact:true}).waitFor();
    assert.equal(await p.inputValue('#duoAdc'),'NextHero');
    assert(await p.isDisabled('#duoSpin'));
    assert.equal(await p.textContent('#duoSummary'),'В доступной выборке нет пар для выбранных чемпионов.');
    await p.selectOption('#duoAdc','');
    await p.getByText('Метовых пар: 1',{exact:true}).waitFor();
    await p.click('#duoSpin');
    await p.waitForSelector('#duoScene.revealed');
    assert.match(await p.innerText('#duoSummary'),/Джинкс.*Леона.*51,00%.*патч 17.1/);
    assert.equal(calls,2);
    await p.keyboard.press('Escape');
    await p.waitForURL(site);
  }finally{release();await p.close()}
  console.log('PASS direct Duo, late roster, compact sync and patch rollover');
}
async function duoReel(){
  const p=await open('',1920,1080);
  const pairs=[['Jinx','Thresh'],['Jinx','Leona'],['Lucian','Nami'],['Caitlyn','Lux'],['Xayah','Rakan']];
  const requests=[];
  p.on('request',req=>{
    if(req.url().includes('/assets/audio/')||req.url()===api+'/duo')requests.push(req.url());
  });
  await p.route(api+'/duo',route=>route.fulfill({headers:{'access-control-allow-origin':'*'},json:{
    patch:'16.24',rows:pairs.map(([adc,support])=>({adc,support,wins:5216,games:9754}))
  }}));
  await p.click('#duo');
  await p.getByText('Метовых пар: 5',{exact:true}).waitFor();
  assert.deepEqual(requests,[api+'/duo']);
  await p.selectOption('#duoAdc','Jinx');
  await p.getByText('Метовых пар: 2',{exact:true}).waitFor();
  await p.click('#duoSpin');
  const track=p.locator('.duoTrack');
  await p.waitForSelector('#duoScene.rolling');
  assert(await p.isDisabled('#duoAdc'));
  assert(await p.isDisabled('#duoSupport'));
  const sample=await track.evaluate(async reel=>{
    const [animation]=reel.getAnimations();
    await animation.ready;
    const starts=animation.startTime;
    const names=[...reel.querySelectorAll('.duoPair')].slice(1).map(pair=>
      [...pair.querySelectorAll('span')].map(span=>span.textContent));
    const frames=[];
    let previous=performance.now();
    function tick(now){
      frames.push(now-previous);previous=now;
      if(animation.playState==='running')requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
    await animation.finished;
    return {duration:animation.effect.getTiming().duration,elapsed:performance.now()-starts,names,frames};
  });
  assert.equal(sample.duration,3000);
  assert(sample.elapsed>=2900&&sample.elapsed<3500);
  const allowed=await p.evaluate(ids=>ids.map(pair=>pair.map(id=>lookup.get(id).name)),pairs.filter(([adc])=>adc==='Jinx'));
  assert.equal(sample.names.length,13);
  assert(sample.names.every(pair=>allowed.some(row=>row.join()===pair.join())));
  assert.deepEqual(await track.locator('span').allTextContents(),sample.names.at(-1));
  await p.waitForSelector('#duoCards article:nth-child(2)');
  assert.match(await p.innerText('#duoSummary'),/53,48%/);
  assert.equal(await p.locator('.duoTrack').count(),1);
  assert.equal(await track.locator('.duoPair').count(),1);
  assert(clips.some(clip=>clip.p===p&&Math.abs(clip.duration-3)<.03));
  assert(!intros.some(clip=>clip.p===p));
  await shot(p,'duo-fhd');
  await p.click('#duoSpin');
  await p.waitForSelector('#duoScene.rolling');
  assert.notDeepEqual(await track.locator('.duoPair').last().locator('span').allTextContents(),sample.names.at(-1));
  await p.keyboard.press('Escape');
  await track.waitFor({state:'detached'});
  const soundRequests=requests.filter(url=>url.includes('/assets/audio/')).length;
  const clipCount=clips.filter(clip=>clip.p===p).length;
  await p.click('#sound');
  await p.click('#duo');await p.click('#duoSpin');
  await p.waitForSelector('#duoScene.revealed');
  assert.equal(requests.filter(url=>url.includes('/assets/audio/')).length,soundRequests);
  assert.equal(clips.filter(clip=>clip.p===p).length,clipCount);
  assert.equal(requests.filter(url=>url===api+'/duo').length,1);
  assert.equal(await p.inputValue('#duoAdc'),'Jinx');
  assert.equal(await p.textContent('#duoCount'),'Метовых пар: 2');
  const frameTimes=sample.frames.sort((a,b)=>a-b);
  console.log('PASS Duo reel, FHD duration, paired result, audio, cancel and mute',
    {ms:Math.round(sample.elapsed),frames:frameTimes.length,p95:frameTimes[Math.floor(frameTimes.length*.95)]});
  await p.close();
}

async function catalogLinks(){
  const path='?catalog=1';
  let release;
  const block=new Promise(r=>release=r);
  const p=await open(path,1920,960,'reduce',root,async(route,headers)=>{
    await block;await route.fulfill({headers,json:snapshot});
  });
  const search=p.locator('#bookQuery');
  assert(await search.evaluate(el=>document.activeElement===el));
  await p.keyboard.type('Ahri');release();
  await p.waitForFunction(()=>lookup.size===174);
  assert.equal(await search.inputValue(),'Ahri');
  assert(await search.evaluate(el=>document.activeElement===el));
  await p.keyboard.press('Enter');await p.waitForSelector('#bookGuide .buildGuide');
  assert.equal(new URL(p.url()).searchParams.get('champion'),'Ahri');
  await p.click('#bookBack');assert.equal(await search.inputValue(),'Ahri');
  assert(p.url().endsWith(path));
  await search.fill('');await p.keyboard.press('Escape');await p.waitForURL(site);
  const calls=[];
  await p.route(api+'/matchups?*',async route=>{
    const params=new URL(route.request().url()).searchParams;
    const id=params.get('id'),role=Number(params.get('role'));
    calls.push([id,role]);
    await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{
      id,role,tier:'emerald_plus',patch:'16.24',build:{percent:51,games:800,skills:['Q','W','E']}
    }});
  });
  await p.goto(site+path+'&champion=Aurora&role=1');
  await p.waitForSelector('#bookGuide .buildGrid');
  assert.deepEqual(calls,[['Aurora',1]]);
  await p.click('#bookRoles button[value="3"]');await p.waitForSelector('#bookGuide .buildGrid');
  assert.equal(new URL(p.url()).searchParams.get('role'),'3');
  await p.goto(site+path+'&champion=Missing&role=4');
  await p.waitForSelector('#bookGrid [data-champ]');
  assert(await search.evaluate(el=>document.activeElement===el));
  await p.goto(site+path+'&room=ABCDEF23');await p.waitForSelector('#directory:not([hidden])');
  assert.equal(await p.locator('#lobby').count(),0);
  await p.close();
  const mobile=await open('intensa-emozione/'+path+'&champion='+special.id+'&role=4',320,640,'reduce');
  await mobile.waitForSelector('#bookGuide .empty');
  assert.equal(await mobile.locator('#bookGuide .buildGuide').count(),0);
  assert(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await mobile.close();
  console.log('PASS direct catalog search, late sync, role links, back, unknown ID, legacy room link and custom mobile');
}
async function matchupFlow(){
  const p=await open('',1600,920,'reduce');
  // Exercise the network fallback deterministically, independent of installed language packs.
  await p.evaluate(()=>Object.defineProperty(window,"Translator",{configurable:true,value:undefined}));
  await p.waitForFunction(()=>lookup.size===174);
  assert.equal(await p.textContent('#duo'),'Дуо на бот 🫛');
  let release,tipRequests=0;
  const delay=new Promise(r=>release=r),calls=[];
  await p.route(api+'/matchups?*',async route=>{
    const url=new URL(route.request().url()),id=url.searchParams.get('id'),role=Number(url.searchParams.get('role'));
    const opponent=url.searchParams.get('opponent'),headers={'access-control-allow-origin':'*'};
    if(!opponent)return route.fulfill({headers,json:{id,role,tier:'emerald_plus',patch:'16.24',build:{games:5000,percent:54,skills:['Q','W','E']}}});
    if(url.searchParams.has('grant'))return route.fulfill({headers,json:{allowed:true}});
    calls.push([id,role,opponent]);
    if(opponent==='Zed')await delay;
    if(opponent==='Swain')return route.fulfill({headers,status:503,json:{}});
    if(opponent==='Lux'){
      tipRequests++;
      if(tipRequests===2)return route.fulfill({headers,status:503,json:{}});
      const laneTip=tipRequests===1?{pending:true,original:'Avoid the binding.',retryAt:Date.now()+1200}:
        {lang:'ru',text:'Уклоняйтесь от связывания.'};
      return route.fulfill({headers,json:{id,role,opponent,laneTip,games:800,wins:400,
        core:{items:[{name:'Ботинки'}],games:160,wins:88},runes:{trees:[null],games:240,wins:120}}});
    }
    const laneTip=opponent==='Yasuo'?{pending:true,original:'Wait until the wall drops to cast Q.',client:'f'.repeat(64)}:opponent==='Sylas'?{lang:'ru',translated:true,machine:true,text:'Сохраните E до рывка Сайласа. QSS '+ 'Противник отступает. '.repeat(32)}:{lang:'en',text:'Save E for a dash.'};
    await route.fulfill({headers,json:{id,role,opponent,laneTip,...(opponent==='Garen'?{}:{games:1000,wins:opponent==='Zed'?410:520})}});
  });
  await p.click('#stats');await p.fill('#bookQuery','Ahri');await p.press('#bookQuery','Enter');
  const input=p.locator('#bookGuide .versus input');
  await input.fill('Зед');assert.equal(calls.length,0);
  const pending=p.waitForRequest(r=>r.url().includes('opponent=Zed'));
  await input.press('Enter');await pending;
  await input.fill('Sylas');await p.click('[data-rival="Sylas"]');
  await p.getByText(/Победы · Ари · 52%/).waitFor();
  const done=p.waitForResponse(r=>r.url().includes('opponent=Zed'));
  release();await (await done).finished();
  assert.match(await p.innerText('.pairReport'),/52%/);
  assert.match(await p.innerText('.laneTip'),/рывка Сайласа. QSS/);
  assert.match(await p.innerText('.laneTip'),/машинный перевод/);
  assert.equal(await p.getAttribute('.laneTip p','lang'),'ru');
  await p.click('.versus button:visible');assert(!await p.isVisible('.pairReport'));
  await p.setViewportSize({width:320,height:680});
  for(const [name,expected] of [['Garen',/нет подтверждённой/],['Swain',/не вернул/],['Zed',/41%/]]){
    await input.fill(name);await input.press('Enter');
    await p.locator('.pairReport').getByText(expected).waitFor();assert.equal(await p.locator('.laneTip').count(),0);
    assert(await p.locator('#bookGuide').evaluate(el=>el.scrollWidth<=el.clientWidth));
    assert(await p.isVisible('#bookGuide .buildGrid'));
  }
  assert.deepEqual(calls.map(c=>c[2]),['Zed','Sylas','Garen','Swain']);
  assert(calls.every(([id,role])=>id==='Ahri'&&role===3));
  let gets=0;
  await p.route('https://api.mymemory.translated.net/get?*',route=>{
    gets++;
    return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{responseStatus:200,responseData:{translatedText:'Дождитесь исчезновения стены перед Q.'}}});
  });
  for(let i=0;i<2;i++){
    await input.fill('Yasuo');await input.press('Enter');
    await p.getByText('Дождитесь исчезновения стены перед Q.').waitFor();
    await p.click('.versus button:visible');
  }
  assert.equal(gets,1);
  await input.fill('Lux');await input.press('Enter');
  const report=p.locator('.pairReport'),retry=report.getByRole('button',{name:'Повторить'});
  await report.getByText(/Победы · Ари · 50%/).waitFor();
  await p.waitForFunction(()=>document.querySelector('.translationPending button:enabled'));
  assert.equal(tipRequests,2);
  assert.match(await report.innerText(),/Победы со сборкой 55%/);
  assert.equal(await p.locator('#bookGuide .buildGrid').count(),1);
  await retry.click();
  await report.getByText('Уклоняйтесь от связывания.').waitFor();
  assert.equal(tipRequests,3);
  assert.match(await report.innerText(),/Победы · Ари · 50%/);
  assert.equal(gets,1);
  await p.click('#bookBack');await p.keyboard.press('Escape');await p.close();
  console.log('PASS matchup search, late reply, reset, cache, partial coverage and mobile');
}
async function tipRecovery(){
  const ctx=await browser.newContext(),p=await ctx.newPage(),other=await ctx.newPage();
  await ctx.route(site+'**',r=>r.fulfill({contentType:'text/html',body:'<script>const sharedRoster={api:"'+api+'"}</script><body></body>'}));
  await p.goto(site);
  const headers={'access-control-allow-origin':'*'};
  let calls=0,mode='ok',grants=0;
  await ctx.route(site+'tip-test.js',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync('guide.js','utf8')+'\nexport {localTip}'}));
  await ctx.route(api+'/matchups?*',r=>{grants++;return r.fulfill({headers,json:{allowed:true}})});
  await ctx.route('https://api.mymemory.translated.net/get?*',r=>{
    calls++;
    assert(Buffer.byteLength(new URL(r.request().url()).searchParams.get('q'))<=500);
    if(mode==='long'){
      const part=new URL(r.request().url()).searchParams.get('q');
      return r.fulfill({headers,json:{responseStatus:200,responseData:{translatedText:part.includes('QSS')?'Сохраните QSS.':'Дождитесь рывка.'}}});
    }
    if(mode==='network')return r.abort();
    if(typeof mode==='number')return r.fulfill({headers,status:mode,json:{}});
    return r.fulfill({headers,json:{responseStatus:200,responseData:{translatedText:mode==='ok'?'Сохраните QSS для контроля.':'Превышен дневной лимит QSS'}}});
  });
  await other.goto(site+'intensa-emozione/');
  const run=(page,source,local=false)=>page.evaluate(async({source,local})=>{
    Object.defineProperty(window,'Translator',{configurable:true,value:local?{
      availability:async()=>'downloading',create:async()=>({translate:async()=>'Примените QSS после оглушения.'})
    }:undefined});
    const {localTip}=await import('/LoLRoll/tip-test.js');
    const box=document.createElement('div');box.innerHTML='<small></small><button></button>';document.body.append(box);
    await localTip(box,{id:'Ahri',role:3,opponent:'Zed',laneTip:{original:source,client:'e'.repeat(64)}},()=>true,()=>{});
    const result=box.textContent;box.remove();return result;
  },{source,local});
  const source='Save QSS for the stun.';
  for(const result of await Promise.all([run(p,source),run(other,source)]))assert.match(result,/Сохраните QSS/);
  await p.reload();assert.match(await run(p,source),/Сохраните QSS/);
  assert.equal(grants,1);assert.equal(calls,1);
  assert.match(await run(p,source+' Again.',true),/Примените QSS/);
  await p.reload();assert.match(await run(p,source+' Again.'),/Примените QSS/);assert.equal(grants,1);
  mode='long';
  assert.match(await run(p,'Wait for the dash. '.repeat(60)+source),/Дождитесь рывка.*Сохраните QSS/);
  assert.equal(calls,4);
  for(mode of [429,403,'network','warning']){
    const text=source+' '+mode;
    assert.match(await run(p,text),/недоступен/);
    const before=calls;
    assert.match(await run(other,text),/недоступен/);assert.equal(calls,before);
    await p.evaluate(()=>{const now=Date.now();Date.now=()=>now+3601000});
    const failure=mode;mode='ok';assert.match(await run(p,text),/Сохраните QSS/);
    mode=failure;await p.reload();
  }
  await ctx.close();console.log('PASS translations across tabs, reload, native download, cooldowns and recovery');
}
async function playerFlow(){
  const p=await open('',1920,1080,'reduce');
  const calls=[],headers={'access-control-allow-origin':'*'},start=Date.now();
  let release,started,historyDown=false;
  const wait=new Promise(resolve=>release=resolve),pending=new Promise(resolve=>started=resolve);
  await p.route(api+'/player',async r=>{
    const body=r.request().postDataJSON();
    assert.equal(r.request().method(),'POST');assert.equal(body.region,body.id==='NewPlayer#321'?'EUW':'RU');
    calls.push(body.mode);
    if(body.id==='Wrong#404')return r.fulfill({headers,status:503,json:{}});
    if(body.id==='Broken#500')return r.fulfill({headers,json:{ranks:[null],pool:[]}});
    if(body.id==='Delayed#111'){started();await wait}
    if(body.mode==='profile')return r.fulfill({headers,json:{ranks:[],pool:[],level:40}});
    if(historyDown&&body.mode==='matches')return r.fulfill({headers,status:503,json:{}});
    if(body.mode==='matches'){
      const games=Array.from({length:20},(_,i)=>({
        champion:i<5?'Ари':i<10?'Люкс':i===19?'Unknown':'Энни',
        at:new Date(start-i*3600000).toISOString(),
        kills:0,deaths:1,assists:7,cs:120,duration:1200,teamKills:14,
        result:i===18?'REMAKE':i<5||i>=10&&i%2===0?'WIN':'LOSE',
        queue:i<5?'SOLORANKED':i<10?'RANKED_SOLO_5x5':i<19?'ARAM':undefined,
        position:i<5?'MID':i<10?'UTILITY':'TOP'
      }));
      return r.fulfill({headers,json:{games:body.region==='EUW'?games.slice(-2):games}});
    }
    return r.fulfill({headers,json:{items:['Тест'],gold:5000}});
  });
  let saleCalls=0;
  await p.route(api+'/sales',r=>{
    calls.push('sales');saleCalls++;
    if(saleCalls===2)return r.fulfill({headers,status:503,json:{}});
    const offer={cost:500,rate:.5,from:start-5000,until:start+2000000};
    const items=[
      {...offer,name:'Хуже',rate:.25},
      {...offer,name:'Янтарь',cost:null},
      {...offer,name:'Выгодно',originalCost:1000,until:start+1820000},
      {...offer,name:'Аметист'},
      {...offer,name:'Лучшая скидка',rate:.75},
      {...offer,name:'Экономия',originalCost:900},
      {...offer,name:'Просрочено',rate:.95,until:start-1}
    ];
    return r.fulfill({headers,json:{checked:start+(saleCalls>2?1860000:0),items:saleCalls>2?[]:items}});
  });
  await p.click('#hub');assert.deepEqual(calls,[]);
  assert.equal(await p.locator('#hubTitle').textContent(),'Профиль игрока');
  assert.deepEqual(await p.locator('#playerSearch button').allTextContents(),['Найти игрока']);
  const geometry=()=>p.locator('#playerPane').evaluate(pane=>{
    const heights=[...pane.querySelectorAll('input,select,button')].map(el=>el.offsetHeight);
    return {heights:[...new Set(heights)],fits:pane.scrollWidth<=pane.clientWidth+1};
  });
  assert.deepEqual(await geometry(),{heights:[44],fits:true});
  await p.focus('#publicId');await p.keyboard.type('Tester#12345');
  assert.equal(await p.inputValue('#publicId'),'Tester');assert.equal(await p.inputValue('#publicTag'),'12345');
  await p.fill('#publicId','Delayed#111');await p.press('#publicId','Enter');await pending;
  await p.fill('#publicId','Tester#123');await p.press('#publicId','Enter');
  await p.waitForSelector('.recentGames summary');release();
  assert.equal(await p.textContent('#findPlayer'),'Обновить');
  assert.deepEqual(calls,['profile','profile','matches']);
  assert.equal(await p.locator('.recentGames summary').count(),20);assert.match(await p.innerText('.formOverview'),/47,4%/);
  const insight=p.locator('.playerInsights');
  assert.match(await insight.innerText(),/20 игр в истории OP.GG/);
  assert.match(await insight.innerText(),/Ари[\s\S]*Люкс[\s\S]*\+100 п. п./);
  assert.match(await insight.innerText(),/Роль известна в 10 из 10/);
  assert.match(await insight.innerText(),/В 2 играх нет известной очереди или исхода В\/П/);
  await insight.getByRole('button',{name:/К матчу/}).press('Enter');
  assert.equal(await p.locator('.recentGames summary').nth(5).evaluate(el=>el===document.activeElement),true);
  assert.deepEqual(calls,['profile','profile','matches']);
  await insight.getByLabel('Очередь').selectOption('ARAM');
  assert.match(await insight.innerText(),/8 игр с исходом В\/П/);
  assert.match(await insight.innerText(),/нужно 10 игр/);
  assert.doesNotMatch(await insight.innerText(),/Ари|Люкс|Роль известна/);
  await insight.getByLabel('Очередь').selectOption('SOLORANKED');
  await p.locator('.recentGames summary').first().click();await p.waitForSelector('.gameMore span');
  await p.clock.install({time:start});
  await p.keyboard.press('Escape');
  await p.click('#discounts');await p.waitForSelector('#offers article');
  assert.equal(await p.locator('#hubTitle').textContent(),'Скидки на образы');
  assert(await p.isHidden('#publicId'));
  const names=()=>p.locator('#offers article strong').allTextContents();
  const sorted=['Лучшая скидка','Выгодно','Экономия','Аметист','Янтарь','Хуже'];
  assert.deepEqual(await names(),sorted);
  assert.equal(await p.locator('#offers article').filter({hasText:'Янтарь'}).locator('b,s').count(),0);
  assert.equal(await p.locator('#offers article').filter({hasText:'Аметист'}).locator('s').count(),0);
  assert.match(await p.innerText('#salePane'),/RU/);
  assert.deepEqual(calls,['profile','profile','matches','detail','sales']);
  await p.keyboard.press('Escape');await p.click('#hub');await p.waitForSelector('.formOverview');
  historyDown=true;
  const update=p.waitForRequest(r=>r.url()===api+'/player'&&r.postDataJSON().refresh===true);
  await p.click('#findPlayer');await update;await p.getByText(/сохранённые матчи/).waitFor();
  assert.match(await insight.innerText(),/сохранённая история/);
  await p.locator('.recentGames summary').first().click();await p.waitForSelector('.gameMore span');
  assert.equal(calls.filter(x=>x==='detail').length,1);historyDown=false;
  await p.keyboard.press('Escape');await p.click('#discounts');
  await p.clock.fastForward(1801000);await p.getByText(/OP.GG временно недоступен/).waitFor();
  assert.deepEqual(await names(),sorted);
  await p.clock.fastForward(21000);assert.deepEqual(await names(),sorted.filter(name=>name!=='Выгодно'));
  await p.clock.fastForward(41000);await p.getByText('Действующих предложений OP.GG не найдено.').waitFor();
  assert.equal(saleCalls,3);
  // Simulate a cached HTTP 200 with an expired server timestamp.
  const skewed=p.waitForResponse(api+'/sales');
  await p.clock.fastForward(1801000);await (await skewed).finished();
  await p.clock.runFor(5000);
  assert.equal(saleCalls,4);
  const nextSale=p.waitForResponse(api+'/sales');
  await p.clock.fastForward(56000);await nextSale;
  assert.equal(saleCalls,5);
  assert(!p.url().includes('Tester'));
  await p.keyboard.press('Escape');const before=calls.length;await p.reload();assert.equal(calls.length,before);
  await p.click('#hub');await p.waitForSelector('.formOverview');assert.equal(await p.inputValue('#publicId'),'Tester');assert.equal(await p.inputValue('#publicTag'),'123');
  // A malformed detail response must not be cached for the next disclosure.
  await p.route(api+'/player',r=>r.fulfill({headers,json:{}}),{times:1});
  const game=p.locator('.recentGames summary').first();
  await game.click();await p.getByText(/Нет деталей/).waitFor();
  await game.click();await game.click();await p.waitForSelector('.gameMore span');
  await p.fill('#publicId','Wrong#404');await p.click('#findPlayer');await p.getByText(/Профиль не получен/).waitFor();
  await p.fill('#publicId','Broken#500');await p.click('#findPlayer');await p.getByText(/Не удалось подтвердить профиль/).waitFor();
  assert.match(await p.innerText('.playerSummary'),/Tester#123/);
  const saved=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('lolroll:last-player:1')));
  assert.deepEqual(await saved(),{id:'Tester#123',region:'RU'});
  await p.setViewportSize({width:320,height:680});
  await p.goto(site+'intensa-emozione/');await p.click('#hub');await p.waitForSelector('.formOverview');
  const controls=insight.getByLabel('Очередь');
  await controls.focus();await controls.press('ArrowDown');
  assert.equal(await controls.inputValue(),'ARAM');
  assert.equal(await insight.locator('.insightCards').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),1);
  assert.equal(await p.inputValue('#publicId'),'Tester');assert.equal(await p.inputValue('#publicTag'),'123');
  assert.deepEqual(await geometry(),{heights:[44],fits:true});
  await p.fill('#publicId','NewPlayer#321');await p.selectOption('#serverRegion','EUW');
  historyDown=true;
  await p.click('#findPlayer');await p.getByText('NewPlayer#321 · EUW').waitFor();
  await p.getByText('История игр временно недоступна.').waitFor();
  assert.equal(await insight.count(),0);
  assert.deepEqual(await saved(),{id:'NewPlayer#321',region:'EUW'});
  historyDown=false;
  await p.click('#findPlayer');
  await insight.getByText('Для выводов нужны игры с известной очередью и исходом.').waitFor();
  assert.match(await insight.innerText(),/2 игры в истории OP.GG/);
  await p.reload();await p.getByText('NewPlayer#321 · EUW').waitFor();
  assert.equal(await p.inputValue('#publicId'),'NewPlayer');assert.equal(await p.inputValue('#publicTag'),'321');
  // A slow automatic restore in another tab cannot undo an explicit successful search.
  const popup=p.waitForEvent('popup');
  await p.evaluate(()=>{window.open()});
  const other=await popup;
  let releaseRestore;
  const paused=new Promise(resolve=>releaseRestore=resolve);
  await other.route(api+'/player',async r=>{
    await paused;
    return r.fulfill({headers,json:{ranks:[],pool:[],games:[]}});
  });
  try{
    const restoring=other.waitForRequest(api+'/player');
    await other.goto(site+'?profile=1',{waitUntil:'domcontentloaded'});await restoring;
    await p.fill('#publicId','Tester#123');await p.selectOption('#serverRegion','RU');
    await p.click('#findPlayer');await p.getByText('Tester#123 · RU',{exact:true}).waitFor();
    releaseRestore();await other.getByText('У OP.GG нет недавних игр.').waitFor();
    assert.deepEqual(await saved(),{id:'Tester#123',region:'RU'});
  }finally{releaseRestore();await other.close()}
  await p.close();
  console.log('PASS profile analytics, input, stale response, match details, sales, privacy');
}
async function sectionLinks(){
  let release;
  const blocked=new Promise(resolve=>release=resolve);
  const p=await open('index.html',390,844,'reduce',root,async(route,headers)=>{
    await blocked;await route.fulfill({headers,json:snapshot});
  });
  const calls=[];
  await p.route(api+'/duo',r=>{
    calls.push('duo');return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{patch:'16.24',rows:[]}});
  });
  await p.route(api+'/player',r=>{
    calls.push(r.request().postDataJSON().mode);
    return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{ranks:[],pool:[],games:[]}});
  });
  try{
    await p.goto(site+'?profile=1',{waitUntil:'domcontentloaded'});
    await p.waitForSelector('#playerHub:not([hidden]) #publicId');
    assert(!await p.locator('body').evaluate(body=>body.classList.contains('landing')));
    assert(await p.locator('#publicId').evaluate(el=>document.activeElement===el));
    assert.deepEqual(calls,[]);
    await p.keyboard.press('Escape');
    await p.waitForFunction(()=>document.body.classList.contains('landing'));
    assert.equal(p.url(),site);
    await p.evaluate(()=>localStorage.setItem('lolroll:last-player:1',JSON.stringify({id:'Stored#123',region:'RU'})));
    await p.goto(site+'?profile=1',{waitUntil:'domcontentloaded'});
    await p.getByText('У OP.GG нет недавних игр.').waitFor();
    assert.deepEqual(calls,['profile','matches']);
    assert.equal(new URL(p.url()).search,'?profile=1');
    await p.goto(site+'?duo=1',{waitUntil:'domcontentloaded'});
    await p.getByText('Метовых пар: 0').waitFor();
    assert(!await p.locator('body').evaluate(body=>body.classList.contains('landing')));
    assert.deepEqual(calls,['profile','matches','duo']);
    await p.keyboard.press('Escape');await p.waitForURL(site);
    await p.goto(site+'?profile=1&duo=1&catalog=1&champion=Ahri&role=3',{waitUntil:'domcontentloaded'});
    await p.waitForSelector('#directory:not([hidden]) #bookRoles button[aria-pressed=true][value="3"]');
    assert.equal(await p.locator('#bookTitle').textContent(),'Ари');
    await p.goto(site+'?room=ABCDEF23',{waitUntil:'domcontentloaded'});
    assert.equal(await p.locator('dialog[open]').count(),0);
    assert(await p.isVisible('#solo'));
    await p.goto(site+'?profile=1&duo=1#anchor',{waitUntil:'domcontentloaded'});
    assert.equal(await p.locator('dialog[open]').count(),0);
    assert.equal(new URL(p.url()).hash,'#anchor');
    release();
    await p.goto(site+'intensa-emozione/?profile=1&duo=1#test',{waitUntil:'domcontentloaded'});
    assert.equal(await p.locator('dialog[open]').count(),0);
    assert.equal(p.url(),site+'intensa-emozione/');
    assert.deepEqual(calls,['profile','matches','duo']);
    await p.click('#hub');await p.waitForSelector('#playerHub:not([hidden]) #publicId');
    await p.keyboard.press('Escape');
  }finally{release();await p.close()}
  console.log('PASS direct profile and Duo, request counts, catalog role, legacy room link and owner/hash priority');
}
async function ruRealm(){
  const p=await open('',1920,940,'reduce');
  const realm='https://ddragon.leagueoflegends.com/realms/ru.json';
  let calls=0;
  await p.route(realm,r=>{
    calls++;
    return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{l:calls===1?'ru_RU':'en_US',v:calls===1?'16.20.2':'17.1.1'}});
  });
  await p.reload();
  await p.waitForFunction(()=>document.getElementById('ruPatch').textContent==='Данные RU: 16.20');
  await p.reload();assert.equal(calls,1);
  await p.evaluate(()=>localStorage.setItem('lolroll:realm:ru:1',JSON.stringify({patch:'16.20',at:Date.now()-1900000})));
  await p.reload();assert.equal(calls,2);assert.match(await p.textContent('#ruPatch'),/16.20 .кэш./);
  await p.evaluate(()=>localStorage.removeItem('lolroll:realm:ru:1'));
  await p.reload();assert.equal(await p.textContent('#ruPatch'),'Данные RU: —');
  await p.close();console.log('PASS RU realm, cache, stale and invalid locale');
}
async function landing(){
  const p=await open('index.html',1920,940,'reduce');
  assert(await p.isHidden('main'));
  assert.equal(await p.locator('#rooms,#lobby,#rules,#team,#friendsStats,#roomLog').count(),0);
  // Test navigation with optional data services unavailable in client-only runs.
  if(!worker)for(const path of ['/duo','/sales'])await p.route(api+path,r=>r.fulfill({status:503,headers:{'access-control-allow-origin':'*'},json:{}}));
  await p.keyboard.press('Space');
  assert(await p.evaluate(()=>!spinning));
  for(const id of ['hub','patchOpen','stats','solo','duo','discounts','motion','sound']){
    await p.keyboard.press('Tab');
    assert(await p.locator('#'+id).evaluate(button=>button.matches(':focus-visible')));
  }
  assert.equal(await p.getAttribute('#solo','aria-current'),null);
  assert.equal(await p.innerText('#solo'),'Рулетка');
  const buttons=await p.locator('#portal > button').evaluateAll(nodes=>nodes.map(button=>{
    const icon=button.querySelector('svg').getBoundingClientRect();
    return {id:button.id,diameter:icon.width,x:icon.x+icon.width/2,y:icon.y+icon.height/2};
  }));
  assert.deepEqual(buttons.map(b=>b.id),['hub','patchOpen','stats','solo','duo','discounts']);
  assert(buttons.every(b=>Math.abs(b.y-buttons[3].y)<1));
  assert(buttons.every((b,i)=>b.diameter===buttons[0].diameter&&Math.abs(b.x-buttons[0].x-i*(buttons[1].x-buttons[0].x))<1));
  for(const [width,height] of [[1920,940],[1366,768],[390,844],[320,640]]){
    await p.setViewportSize({width,height});
    assert(await p.locator('.wordmark').evaluate(mark=>{
      const rune=mark.querySelector('img'),title=mark.querySelector('span');
      const r=rune.getBoundingClientRect(),t=title.getBoundingClientRect();
      return rune.naturalWidth>0&&t.width>0&&t.height>0&&r.top>t.bottom&&r.width>=28&&
        Math.abs(r.x+r.width/2-innerWidth/2)<1&&getComputedStyle(mark).filter==='none'&&
        getComputedStyle(rune).backgroundImage==='none'&&
        !getComputedStyle(mark,'::after').backgroundImage.includes('radial-gradient');
    }),'rune and title '+width);
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
      document.documentElement.scrollHeight<=innerHeight+1 &&
      document.querySelector('#amount').getBoundingClientRect().bottom<=innerHeight-13 &&
      [...document.querySelectorAll('#portal button')].every(b=>{
        const r=b.getBoundingClientRect();
        return r.width>0&&r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;
      })),String(width));
  }
  for(const [id,panel] of [['duo','duoPanel'],['stats','directory'],['discounts','playerHub'],['hub','playerHub']]){
    await p.click('#'+id);await p.waitForSelector('#'+panel+':not([hidden])');
    await p.keyboard.press('Escape');await p.waitForSelector('#'+panel,{state:'hidden'});
    assert(await p.isVisible('#solo'));
  }
  await p.press('#solo','Enter');
  assert(await p.isHidden('#solo'));
  await p.click('#roles button:nth-child(2)');
  await p.press('#home','Enter');assert(await p.evaluate(()=>document.activeElement.id==='solo'));
  assert.equal(await p.getAttribute('#solo','aria-current'),null);
  await p.keyboard.press('Space');
  assert.equal(await p.getAttribute('#roles button:nth-child(2)','aria-pressed'),'true');
  assert(await p.isVisible('#spin'));
  await p.close();
  console.log('PASS landing, all destinations, keyboard, return and retained role');
}
async function rouletteButtons(){
  for(const [suffix,width,height,touch] of [['',1366,768,false],['intensa-emozione/',390,844,true]]){
    const p=await open(suffix,width,height,'reduce',root,undefined,touch);
    const roles=p.locator('#roles button'),melee=p.locator('[data-range=melee]'),ranged=p.locator('[data-range=ranged]');
    const ad=p.locator('[data-damage=AD]'),ap=p.locator('[data-damage=AP]');
    const activate=button=>touch?button.tap():button.click();
    const appearance=button=>button.evaluate(el=>{
      const css=getComputedStyle(el);
      return {pressed:el.getAttribute('aria-pressed'),image:css.backgroundImage,color:css.color,
        background:css.backgroundColor,shadow:css.boxShadow,focus:el.matches(':focus-visible'),outline:css.outlineStyle};
    });
    async function selected(button){
      const state=await appearance(button);
      assert.equal(state.pressed,'true');
      assert.match(state.image,/linear-gradient/,JSON.stringify(state));
      assert.notEqual(state.shadow,'none',JSON.stringify(state));
    }
    await activate(p.locator('#sound'));
    await selected(roles.nth(0));
    if(!touch){
      await roles.nth(1).hover();
      const hover=await appearance(roles.nth(1));
      assert.equal(hover.pressed,'false');
      assert.equal(hover.image,'none');
      assert.notEqual(hover.background,'rgba(0, 0, 0, 0)');
    }
    await activate(roles.nth(1));
    await selected(roles.nth(1));
    await activate(roles.nth(1));
    await selected(roles.nth(1));
    assert.equal(await roles.nth(0).getAttribute('aria-pressed'),'false');
    if(touch)await activate(roles.nth(2));
    else{
      await p.keyboard.press('Tab');
      await p.keyboard.press('Enter');
      const focus=await appearance(roles.nth(2));
      assert(focus.focus&&focus.outline==='solid');
    }
    await selected(roles.nth(2));
    assert.equal(await roles.nth(1).getAttribute('aria-pressed'),'false');
    await activate(roles.nth(0));
    await selected(roles.nth(0));
    await activate(melee);
    await selected(melee);
    await activate(ad);
    await selected(ad);
    await selected(melee);
    await activate(ranged);
    await selected(ranged);
    assert.equal(await melee.getAttribute('aria-pressed'),'false');
    await activate(ap);
    await selected(ap);
    assert.equal(await ad.getAttribute('aria-pressed'),'false');
    await activate(ranged);
    assert.equal(await ranged.getAttribute('aria-pressed'),'false');
    await selected(ap);
    await activate(ap);
    assert.equal(await ap.getAttribute('aria-pressed'),'false');
    await activate(roles.nth(1));
    await activate(melee);
    await activate(p.locator('#clearFilters'));
    assert.equal(await melee.getAttribute('aria-pressed'),'false');
    await selected(roles.first());
    assert(await p.isHidden('#clearFilters'));
    const spin=p.locator('#spin');
    await p.evaluate(()=>{
      window.rouletteLocks=[];
      const observer=new MutationObserver(changes=>{
        for(const change of changes)if(change.oldValue===null)window.rouletteLocks.push(change.target.id);
      });
      observer.observe(document.getElementById('spin'),{attributes:true,attributeOldValue:true,attributeFilter:['disabled']});
      for(const id of ['roles','filters']){
        observer.observe(document.getElementById(id),{attributes:true,attributeOldValue:true,attributeFilter:['inert']});
      }
    });
    for(let count=1;count<=2;count++){
      await activate(spin);
      await p.waitForFunction(count=>prefs.history.length===count&&
        document.getElementById('spin').textContent.includes('Ещё раз'),count);
      assert.deepEqual(await p.evaluate(()=>window.rouletteLocks.splice(0).sort()),['filters','roles','spin']);
      await selected(roles.nth(0));
    }
    await p.close();
  }
  console.log('PASS roulette selected, hover, focus, touch, reset, independent filters and repeat');
}
async function navigation(){
  for(const suffix of ['',worker?'intensa-emozione/#'+checkKey:'intensa-emozione/']){
    const p=await open(suffix);
    if(worker&&suffix)await p.waitForSelector('#config');
    await p.evaluate(()=>document.fonts.ready);
    assert(await p.getByRole('button',{name:'Чемпионы',exact:true}).isVisible());
    assert(await p.getByRole('button',{name:'Обзор патча',exact:true}).isVisible());
    for(const [width,height] of [[320,640],[390,844],[630,768],[820,768],[821,768],[1024,768],[1280,720],[1366,768],[1536,864],[1920,940],[1920,1080]]){
      await p.setViewportSize({width,height});
      const issues=await p.evaluate(()=>{
        const header=document.querySelector('header').getBoundingClientRect();
        const nav=document.querySelector('header nav').getBoundingClientRect();
        const buttons=[...document.querySelectorAll('#portal > button:not([hidden])')];
        const problems=[];
        if(buttons.map(b=>b.id).join()!=='hub,patchOpen,stats,duo,discounts')problems.push('order');
        const icons=buttons.map(b=>b.querySelector('svg').getBoundingClientRect());
        if(new Set(icons.map(icon=>icon.width)).size!==1)problems.push('different icon sizes');
        if(Math.abs(nav.x+nav.width/2-innerWidth/2)>1)problems.push('navigation center');
        if(innerWidth>630&&icons.some((icon,i)=>Math.abs(icon.x-icons[0].x-i*(icons[1].x-icons[0].x))>1))problems.push('spacing');
        for(const [index,element] of buttons.entries()){
          const box=element.getBoundingClientRect(),icon=icons[index],label=element.querySelector('span');
          for(const [side,neighbor] of [['before',buttons[index-1]],['after',buttons[index+1]]]){
            const line=getComputedStyle(element,'::'+side);
            const connected=line.display!=='none'&&line.content!=='none'&&line.height==='1px';
            const sameRow=neighbor&&Math.abs(neighbor.getBoundingClientRect().top-box.top)<1;
            if(connected!==Boolean(sameRow))problems.push(element.id+' connector '+side);
            if(connected&&Math.abs(box.top+parseFloat(line.top)-icon.top-icon.height/2)>1){
              problems.push(element.id+' connector height');
            }
          }
          const range=document.createRange();
          range.selectNodeContents(label);
          const text=[...range.getClientRects()];
          if(box.width<44||box.height<44||box.left<0||box.right>innerWidth||
            box.top<header.top||box.bottom>header.bottom||parseFloat(getComputedStyle(label).fontSize)<14||
            !text.length||text.some(r=>r.left<box.left-1||r.right>box.right+1||r.top<=icon.bottom||r.bottom>box.bottom+1)){
            problems.push(element.id);
          }
        }
        const brand=document.querySelector('header .brand').getBoundingClientRect();
        const media=document.querySelector('.mediaControls').getBoundingClientRect();
        if(innerWidth>820&&(brand.right>nav.left||media.left<nav.right))problems.push('side controls');
        if(innerWidth<=820&&(brand.bottom>nav.top||media.bottom>nav.top))problems.push('mobile control row');
        const spin=document.getElementById('spin').getBoundingClientRect(),history=document.getElementById('past').getBoundingClientRect();
        if(Math.abs(spin.x+spin.width/2-innerWidth/2)>1||history.right>innerWidth||history.height!==44)problems.push('history');
        const bottom=document.querySelector('footer').getBoundingClientRect().bottom;
        for(const item of document.querySelectorAll('footer>span,#amount')){
          if(bottom-item.getBoundingClientRect().bottom<13)problems.push('footer clearance');
        }
        if(buttons.some(b=>getComputedStyle(b.querySelector('span')).textDecorationLine!=='none'))problems.push('nav underline');
        const roles=[...document.querySelectorAll('#roles button,#filters button')];
        for(const role of roles){
          const css=getComputedStyle(role);
          if(css.borderTopWidth!=='0px'||(role.getAttribute('aria-pressed')!=='true'&&css.boxShadow!=='none'))problems.push('segment frame');
        }
        if(document.documentElement.scrollWidth>innerWidth)problems.push('horizontal overflow');
        if(innerWidth>=1366&&innerHeight>=768&&document.documentElement.scrollHeight>innerHeight)problems.push('desktop vertical overflow');
        return problems;
      });
      assert.deepEqual(issues,[],[suffix,width,height].join(' '));
    }
    await p.click('#stats');
    await p.locator('#directory').evaluate(d=>Promise.allSettled(d.getAnimations().map(a=>a.finished)));
    for(const width of [1920,1280,1024,320]){
      await p.setViewportSize({width,height:800});
      await p.locator('#bookGrid .star').first().click();
      assert(await p.evaluate(()=>[...document.querySelectorAll('.bookCard')].slice(0,8).every(c=>{
        const box=c.getBoundingClientRect(),s=c.querySelector('.star').getBoundingClientRect();
        return s.width===34&&s.height===34&&s.top-box.top===5&&box.right-s.right===5;
      })));
    }
    await p.close();
  }
  console.log('PASS header geometry, desktop scale equivalents, favorite positions');
}
async function main(){
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    if(process.env.ART_ONLY){await automaticArt();assert.deepEqual(errors,[]);return}
    if(process.env.UX_ONLY){await landing();await matchupFlow();await tipRecovery();assert.deepEqual(errors,[]);return}
    if(process.env.RELEASE_1155){await landing();await navigation();await duoCounts();await lateDuo();await duoReel();await catalogLinks();await sectionLinks();await offlineBuild();if(worker){await editor();await audioEditor()}assert.deepEqual(errors,[]);return}
    if(process.env.MENU_ONLY){await landing();await spinLines();assert.deepEqual(errors,[]);return}
    if(process.env.OFFLINE_ONLY){await offlineBuild();assert.deepEqual(errors,[]);return}
    if(process.env.ROULETTE_BUTTONS_ONLY){await rouletteButtons();await offlineBuild();assert.deepEqual(errors,[]);return}
    if(process.env.NAV_ONLY){await ruRealm();await navigation();assert.deepEqual(errors,[]);return}
    if(process.env.DUO_ONLY){await duoCounts();await lateDuo();await duoReel();assert.deepEqual(errors,[]);return}
    if(process.env.ROSTER_RELIABILITY_ONLY){await catalogSync();await sharedPreferences();await catalogRecovery();assert.deepEqual(errors,[]);return}
    if(process.env.RECOVERY_ONLY){await sharedPreferences();await catalogRecovery();await tipRecovery();await playerFlow();assert.deepEqual(errors,[]);return}
    if(process.env.PLAYER_ONLY){await playerFlow();await sectionLinks();assert.deepEqual(errors,[]);return}
    if(process.env.PAIRS_ONLY){await matchupFlow();await guideRace();await directory();assert.deepEqual(errors,[]);return}
    if(process.env.GUIDES_ONLY){await guideRace();await catalogLinks();await directory();await fullHD();await offlineBuild();assert.deepEqual(errors,[]);return}
    if(process.env.LINKS_ONLY){await catalogLinks();await sectionLinks();await directory();assert.deepEqual(errors,[]);return}
    if(!process.env.EDITOR_ONLY&&!process.env.EXTENDED_ONLY){await landing();await duoCounts();await lateDuo();await ruRealm();await navigation();await catalogLinks();await matchupFlow();await tipRecovery();await playerFlow();await sectionLinks()}
    if(!process.env.EDITOR_ONLY&&!process.env.EXTENDED_ONLY){await catalogSync();await sharedPreferences();await catalogRecovery();await guideRace();await directory();await ornaments();await spinLines();await fullHD();await solo();await offlineBuild()}
    if(worker){
      await editor();await audioEditor();
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
