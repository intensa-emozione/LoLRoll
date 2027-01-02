// Isolated static entry points and synthetic API responses. No production calls or writes.
const {chromium}=require('playwright');
const path=require('node:path');
const assert=require('node:assert/strict');
const site='https://intensa-emozione.github.io/LoLRoll/';
const api='https://lolroll-api-intensa.netlify.app';
const headers={'access-control-allow-origin':'*','access-control-allow-headers':'x-lolroll-key','access-control-allow-methods':'GET,POST,OPTIONS'};
const key='a'.repeat(64),base=Date.now();
const card={id:'NextHero',name:'Новый герой',roles:[4],riotPortrait:true};
const fake={id:'user-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',name:'Тестовая карта',range:'melee',damage:'AP',roles:[4]};
const snapshot=(version='one',patch='16.24.1')=>({version,changes:[fake],catalog:{at:base,patch,cards:[card,{id:'Jinx',name:'Джинкс',roles:[4]},{id:'Nami',name:'Нами',roles:[5]},{id:'Ashe',name:'Эш',roles:[4]},{id:'Braum',name:'Браум',roles:[5]}]}});
const duo=(at=base)=>({patch:'16.24',at,rows:[{adc:'Jinx',support:'Nami',games:100,wins:52},{adc:'Ashe',support:'Braum',games:100,wins:53}],archive:false,partial:false});
const review=(patch='26.24',at=base)=>({aligned:true,dd:'16.24.1',realm:'16.24',riotAt:at,notes:{patch,at,published:at,url:'https://www.leagueoflegends.com/ru-ru/',lang:'ru-ru',champions:[{name:'Ари',sign:1,changes:[{labelRu:'Урон',before:10,after:12}]}],items:[]}});
let browser;
async function fixture(handler){
  const c=await browser.newContext({viewport:{width:1366,height:768},reducedMotion:'reduce',serviceWorkers:'block'});
  const errors=[];
  c.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  await c.route('**/*',async r=>{
    const url=r.request().url();
    if(url.startsWith(site)){
      const name=url.slice(site.length).split(/[?#]/)[0];
      return r.fulfill({path:path.resolve(name.endsWith('/')||!name?name+'index.html':name)});
    }
    if(url.startsWith(api+'/')){
      if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
      return handler(r,new URL(url));
    }
    if(url==='https://ddragon.leagueoflegends.com/realms/ru.json')
      return r.fulfill({headers,json:{v:'16.24.1',l:'ru_RU'}});
    return r.abort();
  });
  return {c,errors};
}
const good=(r,json)=>r.fulfill({headers,json});
const denied=(r,status=429,seconds='120')=>r.fulfill({headers:{...headers,'access-control-expose-headers':'Retry-After','Retry-After':seconds},status,json:{}});
async function hidden(p,value){
  await p.evaluate(value=>{
    Object.defineProperty(document,'hidden',{configurable:true,get:()=>value});
    document.dispatchEvent(new Event('visibilitychange'));
  },value);
}
async function advance(p,ms){await p.clock.fastForward(ms)}
async function clock(p){await p.clock.install({time:new Date(base)})}
async function settle(p){await p.waitForTimeout(100)}
async function rosterTest(){
  let requests=0,checks=0,release,started,mode='first';
  const firstRequest=new Promise(resolve=>{started=resolve});
  const gate=new Promise(resolve=>{release=resolve});
  const {c,errors}=await fixture(async(r,u)=>{
    if(u.pathname==='/roster'){
      requests++;
      if(mode==='first'){started();await gate}
      if(mode==='limited')return denied(r);
      return good(r,snapshot(mode==='new'?'two':'one',mode==='new'?'17.1.1':'16.24.1'));
    }
    if(u.pathname==='/check'){checks++;return good(r,snapshot('editor','17.1.1'))}
    return denied(r,503,'60');
  });
  try{
    const p=await c.newPage();await clock(p);
    const q=await c.newPage();
    await Promise.all([p.goto(site),q.goto(site+'intensa-emozione/')]);
    await firstRequest;
    await settle(p);assert.equal(requests,1);
    release();mode='good';
    for(const page of [p,q])await page.waitForFunction(()=>lookup.has('NextHero')&&lookup.has('user-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));
    assert.equal(requests,1);await p.locator('#rosterHealth').waitFor({state:'hidden'});
    // Repeated visibility/online/dialog events do not bypass the common TTL.
    await Promise.all([p,q].map(page=>page.evaluate(()=>{
      for(let i=0;i<5;i++){
        window.dispatchEvent(new Event('online'));
        document.dispatchEvent(new Event('visibilitychange'));
        document.querySelector('#panel').dispatchEvent(new Event('close'));
      }
    })));
    await settle(p);assert.equal(requests,1);
    await hidden(q,true);mode='limited';
    await advance(p,6*60000);
    await p.waitForFunction(()=>document.querySelector('#rosterHealth').textContent==='Каталог: архив');
    await p.waitForFunction(()=>document.querySelector('#rosterStatus').textContent.includes('Лимит'));
    assert.equal(requests,2);assert(await p.evaluate(()=>lookup.has('NextHero')));
    // A cold navigation sees the same confirmed snapshot and rate-limit deadline.
    const third=await c.newPage();await third.goto(site+'?catalog=1');
    await third.waitForFunction(()=>lookup.has('NextHero')&&document.querySelector('#rosterHealth').textContent==='Каталог: архив');
    assert.equal(requests,2);
    await hidden(third,true);
    await p.evaluate(()=>window.dispatchEvent(new Event('online')));
    await advance(p,90000);assert.equal(requests,2);
    mode='new';await advance(p,40000);
    await p.waitForFunction(()=>sharedRoster.catalog?.patch==='17.1.1'&&document.querySelector('#rosterHealth').hidden);
    assert.equal(requests,3);
    await hidden(q,false);await q.waitForFunction(()=>sharedRoster.catalog?.patch==='17.1.1');
    assert.equal(requests,3);
    // Explicit editor authentication is independent of the public roster TTL.
    await q.goto(site+'intensa-emozione/index.html#'+key);
    await q.locator('#config').waitFor();
    assert.equal(checks,1);assert.equal(requests,3);
    assert.deepEqual(errors,[]);
  }finally{release();await c.close()}
  console.log('PASS roster: two tabs, shared TTL, hidden tab, 429 deadline, warm cache, patch recovery, explicit editor');
}
async function coldRoster(){
  let calls=0;
  const {c,errors}=await fixture((r,u)=>{
    if(u.pathname==='/roster'){calls++;return r.abort()}
    return denied(r,503,'60');
  });
  try{
    const p=await c.newPage();await p.goto(site+'?roulette=1');
    await p.waitForFunction(()=>document.querySelector('#rosterStatus').textContent.includes('неполным'));
    assert(await p.locator('#rosterHealth').isVisible());
    assert.match(await p.locator('#rosterHealth').innerText(),/локальный/);
    await p.click('#spin');await p.waitForSelector('#stage.won');
    assert.equal(calls,1);assert.deepEqual(errors,[]);
  }finally{await c.close()}
  console.log('PASS cold roster unavailable: local roulette remains usable and visibly marked');
}
async function duoTest(){
  let calls=0,mode='good';
  const {c,errors}=await fixture((r,u)=>{
    if(u.pathname==='/roster')return good(r,snapshot());
    if(u.pathname==='/duo'){calls++;return mode==='good'?good(r,duo()):denied(r)}
    return denied(r,503,'60');
  });
  try{
    const p=await c.newPage();await clock(p);await p.goto(site+'?duo=1');
    await p.getByText('Метовых пар: 2',{exact:true}).waitFor();assert.equal(calls,1);
    await p.selectOption('#duoSupport','Nami');await p.getByText('Метовых пар: 1',{exact:true}).waitFor();
    await p.evaluate(()=>reliability.noteRealm('17.1'));
    await p.getByText('Метовых пар: 1 · архив 16.24',{exact:true}).waitFor();
    await p.click('#duoSpin');await p.waitForSelector('#duoScene.revealed');
    assert.match(await p.locator('#duoSummary').innerText(),/архив 16.24/);
    await p.click('#home');await advance(p,6*60000);
    mode='limited';
    await p.click('#duo');
    await p.waitForFunction(()=>document.querySelector('#duoCount').textContent.includes('связь недоступна'));
    assert.match(await p.locator('#duoCount').innerText(),/Метовых пар: 1 · архив/);
    assert(await p.isEnabled('#duoSpin'));assert(await p.isDisabled('#duoRetry'));assert.equal(calls,2);
    await p.reload();
    await p.waitForFunction(()=>document.querySelector('#duoCount').textContent.includes('связь недоступна'));
    assert.equal(calls,2);assert.match(await p.locator('#duoCount').innerText(),/Метовых пар: 2 · архив/);
    assert(await p.isEnabled('#duoSpin'));
    await p.click('#duoSpin');await p.waitForSelector('#duoScene.revealed');
    assert.match(await p.locator('#duoSummary').innerText(),/архив 16.24.*связь недоступна/);
    assert.equal(calls,2);
    await advance(p,15*86400000);
    await p.waitForFunction(()=>document.querySelector('#duoCount').textContent==='Метовых пар: —');
    assert(await p.isDisabled('#duoSpin'));
    assert.deepEqual(errors,[]);
  }finally{await c.close()}
  console.log('PASS Duo: independent realm rollover, persistent archive, quota pause, warm offline draw, bounded expiration');
}
async function badSnapshots(){
  let rosterCalls=0,duoCalls=0,mode='good';
  const {c,errors}=await fixture((r,u)=>{
    if(u.pathname==='/roster'){
      rosterCalls++;const value=snapshot(mode==='recover'?'recovered':'one');
      if(mode==='bad')value.catalog.at=base+86400000;
      if(mode==='recover')value.catalog.at=base+1;
      return good(r,value);
    }
    if(u.pathname==='/duo'){
      duoCalls++;const value=duo();
      if(mode==='bad')value.rows=[{adc:'Jinx',support:'Nami',games:100,wins:1}];
      if(mode==='recover')value.rows=[];
      return good(r,value);
    }
    return denied(r,503,'60');
  });
  try{
    const p=await c.newPage();await clock(p);await p.goto(site+'?duo=1');
    await p.getByText('Метовых пар: 2',{exact:true}).waitFor();
    await p.waitForFunction(()=>sharedRoster.catalog?.at!=null);
    await p.click('#home');mode='bad';await advance(p,6*60000);await p.click('#duo');
    await p.waitForFunction(()=>document.querySelector('#duoCount').textContent.includes('связь недоступна'));
    await p.waitForFunction(()=>document.querySelector('#rosterStatus').textContent.includes('неполным'));
    assert.equal(await p.evaluate(()=>sharedRoster.catalog.at),base);
    assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('lolroll:duo-public:1')).rows.length),2);
    mode='recover';await advance(p,130000);
    await p.waitForFunction(()=>sharedRoster.catalog.at>JSON.parse(localStorage.getItem('lolroll:duo-public:1')).at);
    await p.waitForFunction(()=>document.querySelector('#duoCount').textContent.includes('Метовых пар: 0'));
    assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('lolroll:duo-public:1')).rows.length),0);
    assert(rosterCalls>=3&&duoCalls>=3);assert.deepEqual(errors,[]);
  }finally{await c.close()}
  console.log('PASS bad future roster and malformed Duo preserve snapshots; valid recovery including zero pairs');
}
async function providerPause(){
  let matches=0,sales=0;
  const {c,errors}=await fixture((r,u)=>{
    if(u.pathname==='/roster')return good(r,snapshot());
    if(u.pathname==='/matchups'){matches++;return denied(r,503)}
    if(u.pathname==='/sales'){sales++;return denied(r,503)}
    return denied(r,503,'60');
  });
  try{
    const p=await c.newPage();await clock(p);await p.goto(site+'?sales=1');
    await p.waitForFunction(()=>document.querySelector('#offers')?.textContent.includes('Лимит запросов'));
    await p.evaluate(()=>matchups.load('Ahri',3).catch(()=>{}));
    await p.evaluate(()=>matchups.load('Aatrox',1).catch(()=>{}));
    assert.equal(matches,1);assert.equal(sales,1);
    await p.reload();await p.waitForFunction(()=>document.querySelector('#offers')?.textContent.includes('Лимит запросов'));
    await p.evaluate(()=>matchups.load('Aatrox',1).catch(()=>{}));
    assert.equal(matches,1);assert.equal(sales,1);
    await advance(p,90000);assert.equal(sales,1);
    await advance(p,40000);await p.evaluate(()=>matchups.load('Aatrox',1).catch(()=>{}));
    await p.waitForFunction(()=>document.querySelector('#offers')?.textContent.includes('Лимит запросов'));
    assert.equal(matches,2);assert.equal(sales,2);assert.deepEqual(errors,[]);
  }finally{await c.close()}
  console.log('PASS 503 Retry-After shared across matchups and sales reopen/reload');
}
async function patchTest(){
  let calls=0,mode='good';
  const {c,errors}=await fixture((r,u)=>{
    if(u.pathname==='/roster')return good(r,snapshot());
    if(u.pathname==='/patch'){calls++;return mode==='good'?good(r,review()):denied(r)}
    return denied(r,503,'60');
  });
  try{
    await c.addInitScript(()=>{AbortSignal.any=undefined});
    const p=await c.newPage();await clock(p);await p.goto(site+'?patch=1');
    await p.getByRole('link',{name:/Заметки Riot/}).waitFor();
    assert.equal(calls,1);assert.match(await p.locator('.patchGroups').innerText(),/10 → 12/);
    await p.click('#home');await p.click('#patchOpen');assert.equal(calls,1);
    await p.click('#home');await advance(p,31*60000);mode='limited';
    await p.click('#patchOpen');
    await p.getByText('Связь с сервером недоступна. Последний подтверждённый обзор.').waitFor();
    assert.match(await p.locator('.patchMeta').innerText(),/Архив/);
    assert.match(await p.locator('.patchGroups').innerText(),/10 → 12/);
    assert(await p.locator('.patchRetry').isDisabled());assert.equal(calls,2);
    await p.reload();
    await p.getByText('Связь с сервером недоступна. Последний подтверждённый обзор.').waitFor();
    assert.equal(calls,2);
    await advance(p,130000);
    await p.waitForFunction(()=>document.querySelector('.patchRetry')?.disabled===true);
    assert(calls<=3);
    assert.deepEqual(errors,[]);
  }finally{await c.close()}
  console.log('PASS patch: TTL, validated archive, persisted 429, old browser AbortSignal helper');
}
async function coldPatch(){
  const {c,errors}=await fixture((r,u)=>u.pathname==='/roster'?good(r,snapshot()):r.abort());
  try{
    const p=await c.newPage();await p.goto(site+'?patch=1');
    await p.getByRole('link',{name:/Все обновления/}).waitFor();
    assert.match(await p.locator('#patchReview').innerText(),/Обзор пока недоступен/);
    assert.deepEqual(errors,[]);
  }finally{await c.close()}
  console.log('PASS cold review failure: actionable official Riot link, no stuck loader');
}
(async()=>{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
  try{if(!process.env.PROVIDER_PATCH_ONLY){await rosterTest();await coldRoster();await duoTest();await badSnapshots()}await providerPause();await patchTest();await coldPatch()}
  finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
