const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const site='https://intensa-emozione.github.io/LoLRoll/';
const api='https://lolroll-roster-intensa.flutedaria128.chatgpt.site';
const reply=(route,json,status=200)=>route.fulfill({json,status,headers:{'access-control-allow-origin':'*'}});
const gate=()=>Promise.withResolvers();
let browser;
async function withPages(check){
  const ctx=await browser.newContext({viewport:{width:1920,height:1080},reducedMotion:'reduce',serviceWorkers:'block'});
  const errors=[];
  ctx.on('page',p=>{p.setDefaultTimeout(7000);p.on('pageerror',e=>errors.push(e.message))});
  await ctx.route('**/*',r=>{
    const url=new URL(r.request().url());
    const file=url.pathname.slice('/LoLRoll/'.length)||'index.html';
    if(url.origin===new URL(site).origin&&/^(?:[\w.-]+\.(?:html|js|css)|intensa-emozione\/index\.html)$/.test(file))
      return r.fulfill({path:path.resolve(file)});
    if(url.href===api+'/roster')return reply(r,{version:'0',changes:[]});
    return r.abort();
  });
  try{await check(ctx);assert.deepEqual(errors,[])}finally{await ctx.close()}
}
async function joinResponseLost(ctx){
  const {randomUUID}=require('node:crypto');
  const worker=require('./worker.cjs')(process.env.LOLROLL_WORKER,{version:'0',changes:[]},'fixture');
  const request=body=>new Request(api+'/rooms',{method:'POST',body:JSON.stringify(body)});
  const hostToken=randomUUID();
  const host=await worker.fetch(request({action:'create',token:hostToken,name:'Ведущий'}));
  assert.equal(host.status,200);
  const {code}=await host.json(),p=await ctx.newPage(),attempts=[];
  await p.route(api+'/rooms',async r=>{
    const body=r.request().postDataJSON();
    const response=await worker.fetch(request(body));
    if(body.action==='join'){
      attempts.push(body.token);
      if(attempts.length===1){assert.equal(response.status,200);return r.abort()}
    }
    return reply(r,await response.json(),response.status);
  });
  await p.goto(site+'?room='+code);
  await p.fill('#alias','Гость');await p.click('#connect');
  await p.getByText('Не удалось подключиться. Проверьте сеть.').waitFor();
  await p.click('#connect');
  await p.waitForFunction(()=>!document.querySelector('#team').hidden||document.querySelector('#lobbyError').textContent.includes('занят'));
  assert.equal(attempts.length,2);
  assert.equal(new Set(attempts).size,1,'Повтор входа послал новый токен после потери ответа');
  assert(await p.isVisible('#team'));
  const status=await worker.fetch(request({action:'state',code,token:hostToken}));
  assert.equal((await status.json()).players.length,2);
}
async function favoritesTabs(ctx){
  const [a,b]=await Promise.all([ctx.newPage(),ctx.newPage()]);
  await Promise.all([a.goto(site),b.goto(site)]);
  for(const [page,id] of [[a,'Ahri'],[b,'Garen']]){
    await page.click('#stats');await page.fill('#bookQuery',id);
    const star=page.locator('[data-champ='+id+'] + .star');
    await star.click();
    await page.locator('[data-champ='+id+'] + .star[aria-pressed=true]').waitFor();
  }
  await a.fill('#bookQuery','Garen');
  await a.locator('[data-champ=Garen] + .star[aria-pressed=true]').waitFor();
  const saved=await b.evaluate(()=>JSON.parse(localStorage.getItem('lolroll-favorites-1')).sort());
  assert.deepEqual(saved,['Ahri','Garen'],'Вторая вкладка затёрла избранное первой');
  await b.reload();await b.click('#stats');await b.click('#favorites');
  assert.deepEqual((await b.locator('#bookGrid [data-champ]').evaluateAll(nodes=>nodes.map(n=>n.dataset.champ))).sort(),saved);
}
async function historyNetworkFailure(ctx){
  const p=await ctx.newPage();
  let historyCalls=0,mode='timeout';
  await p.route(api+'/player',async r=>{
    const req=r.request().postDataJSON();
    if(req.mode==='profile')return reply(r,{ranks:[],pool:[]});
    historyCalls++;
    if(req.region==='RU'&&historyCalls===1)return reply(r,{checked:Date.now(),games:[{champion:'Ари',at:'2026-12-01T12:00:00Z',duration:1400,result:'WIN'}]});
    if(mode==='timeout'){await new Promise(resolve=>setTimeout(resolve,1500));return r.abort()}
    if(mode==='network')return r.abort();
    return reply(r,{error:'unavailable'},503);
  });
  await p.goto(site+'?profile=1');
  await p.fill('#publicId','Tester#123');await p.click('#findPlayer');
  await p.waitForSelector('.recentGames summary');
  await p.evaluate(()=>{
    const timeout=AbortSignal.timeout;
    AbortSignal.timeout=ms=>timeout(ms===16000?1200:ms);
  });
  await p.click('#findPlayer');
  await p.waitForFunction(()=>document.querySelector('.recentGames').textContent.includes('недоступна'));
  assert.equal(await p.locator('.recentGames summary').count(),1,'Сетевая ошибка скрыла подтверждённые игры из памяти вкладки');
  mode='network';
  await p.click('#findPlayer');
  await p.getByText(/Показаны сохранённые матчи/).waitFor();
  await p.selectOption('#serverRegion','EUW');await p.click('#findPlayer');
  await p.getByText('История игр временно недоступна.',{exact:true}).waitFor();
  assert.equal(await p.locator('.recentGames summary').count(),0,'Матчи появились в другом регионе');
  mode='http';
  await p.selectOption('#serverRegion','RU');await p.click('#findPlayer');await p.waitForSelector('.recentGames summary');
}
async function latestMenuChoice(ctx){
  const p=await ctx.newPage();
  const requested=gate(),release=gate();
  await p.route(site+'player.js?*',async r=>{
    requested.resolve();await release.promise;return r.fulfill({path:path.resolve('player.js')});
  });
  await p.route(api+'/sales',r=>reply(r,{checked:Date.now(),items:[]}));
  await p.goto(site);await p.click('#hub');await requested.promise;
  try{await p.click('#discounts')}finally{release.resolve()}
  await p.waitForSelector('#playerHub[open]');
  assert.equal(await p.textContent('#hubTitle'),'Скидки на образы','При медленной загрузке модуля открылось первое меню вместо последнего');
  assert.equal(new URL(p.url()).search,'');
}
async function delayedProfileAfterSolo(ctx){
  const p=await ctx.newPage(),requested=gate(),release=gate();
  await p.route(site+'player.js?*',async r=>{
    requested.resolve();await release.promise;return r.fulfill({path:path.resolve('player.js')});
  });
  await p.goto(site);await p.click('#hub');await requested.promise;
  try{await p.click('#solo')}finally{release.resolve()}
  await p.waitForSelector('#playerHub',{state:'attached'});
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())));
  assert.equal(await p.locator('dialog[open]').count(),0);
  assert(await p.isVisible('#spin'));
}
async function main(){
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    for(const check of [joinResponseLost,favoritesTabs,historyNetworkFailure,latestMenuChoice,delayedProfileAfterSolo]){
      try{await withPages(check);console.log('PASS',check.name)}
      catch(e){console.error('FAIL',check.name,e.message);process.exitCode=1}
    }
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
