// Run from the repo root. Intercept every request, including both HTML entry points.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const site='https://intensa-emozione.github.io/LoLRoll/';
const api='https://lolroll-roster-intensa.flutedaria128.chatgpt.site';
const errors=[];
async function exercise(browser){
  const p=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce',hasTouch:true});
  p.setDefaultTimeout(6000);
  p.on('pageerror',e=>errors.push(String(e)));
  const keys=[];
  let release,late,hold;
  const headers={'access-control-allow-origin':'*'};
  await p.route('**/*',async r=>{
    const url=new URL(r.request().url());
    if(url.href.startsWith(site)){
      const file=url.pathname.slice('/LoLRoll/'.length);
      return r.fulfill({path:path.resolve(!file||file.endsWith('/')?file+'index.html':file)});
    }
    if(url.origin!==api)return r.abort();
    if(url.pathname==='/roster'){
      if(hold)await hold;
      return r.fulfill({headers,json:{version:'test',changes:[],catalog:{at:Date.now(),patch:'99.1.1',cards:[],
        stats:{Azir:{3:[124,201]},Ahri:{3:[120,202]}}}}});
    }
    if(url.pathname!=='/matchups')return r.abort();
    const id=url.searchParams.get('id'),role=+url.searchParams.get('role');
    keys.push(id+role);
    if(id==='Amumu')return r.fulfill({headers,status:429,json:{}});
    if(id==='Katarina')await late;
    const row=(id,percent)=>({id,percent,games:450});
    return r.fulfill({headers,json:{id,role,patch:'99.1',tier:'emerald_plus',allyRole:3,
      counters:[row('Zed',52),row('Azir',55),row('Lux',58)],allies:[row('Zed',54),row('Syndra',56)]}});
  });
  const click=name=>p.getByRole('button',{name,exact:true}).click();
  async function pick(slot,id){
    await click(slot);
    await p.fill('#draftQuery',id);
    await p.press('#draftQuery','Enter');
    await p.waitForSelector('#draftBoard:visible');
  }
  async function run(){
    await p.click('#draftRun');await p.waitForSelector('#draftRun:enabled');
  }
  const names=()=>p.locator('#draftResults b').allTextContents();
  async function fit(width,height){
    await p.setViewportSize({width,height});
    assert(await p.evaluate(()=>['draftPanel','draftBody','draftBoard','draftRoles','draftTeams','draftOptions']
      .map(id=>document.getElementById(id)).filter(e=>e?.offsetWidth).every(e=>e.scrollWidth<=e.clientWidth+1)),String(width));
  }
  await p.goto(site);
  await p.evaluate(()=>document.fonts.ready);
  for(const width of [320,390,760,761,960,1280,1366,1920]){
    await p.setViewportSize({width,height:768});
    assert(await p.evaluate(()=>{
      const buttons=[...document.querySelectorAll('#portal button[aria-haspopup]')];
      const rects=buttons.map(b=>b.getBoundingClientRect());
      return rects.length===6&&rects.every(r=>Math.abs(r.width-rects[0].width)<1&&
        Math.abs(r.height-rects[0].height)<1&&r.left>=0&&r.right<=innerWidth)&&
        buttons.every(b=>b.scrollWidth<=b.clientWidth+1);
    }),'equal menu at '+width);
  }
  await p.setViewportSize({width:1366,height:768});
  await p.press('#draft','Enter');
  await p.waitForSelector('#draftBoard');
  await p.waitForFunction(()=>sharedRoster.catalog);
  assert.equal(await p.getAttribute('#draftRoles [data-lane="3"]','aria-pressed'),'true');
  await pick('Союзник · Лес · выбрать','Vi');
  await pick('Соперник · Мид · выбрать','Ари');
  await pick('Соперник · Поддержка · выбрать','Lux');
  assert.deepEqual(keys,[]);
  await run();
  assert.deepEqual(keys.sort(),['Ahri3','Vi2']);
  assert.deepEqual(await names(),['Зед','Синдра','Азир']);
  assert.match(await p.textContent('#draftStatus'),/99\.1.*Люкс/);
  assert.deepEqual(await p.locator('#draftResults li:first-child small').allTextContents(),
    ['В паре с Вай · 54% · 450 игр','Против Ари · 52% · 450 игр']);
  await run();assert.equal(keys.length,2);
  if(process.env.DRAFT_SHOTS)await p.screenshot({path:process.env.DRAFT_SHOTS+'/board.jpg'});
  for(const [w,h] of [[1024,720],[851,680],[390,844],[320,640]])await fit(w,h);
  if(process.env.DRAFT_SHOTS)await p.screenshot({path:process.env.DRAFT_SHOTS+'/mobile.jpg'});
  await click('Соперник · Лес · выбрать');
  await p.fill('#draftQuery','Vi');
  assert.equal(await p.locator('#draftOptions button[data-id="Vi"]').count(),0);
  await p.fill('#draftQuery','');
  await fit(320,300);
  await p.keyboard.press('Escape');
  await p.waitForSelector('#draftBoard:visible');
  await click('Убрать Вай · Союзник · Лес');
  await pick('Союзник · Лес · выбрать','Amumu');
  await run();assert.equal(keys.filter(k=>k==='Amumu2').length,1);
  assert.match(await p.textContent('#draftStatus'),/недоступна/);
  assert.deepEqual(await names(),['Азир','Зед']);
  late=new Promise(resolve=>release=resolve);
  await pick('Соперник · Мид · заменить Ари','Katarina');
  const sent=p.waitForRequest(/matchups.*Katarina/);
  await p.click('#draftRun');await sent;
  await p.click('#draftReset');release();
  await run();assert.match(await p.textContent('#draftStatus'),/Патч выборки не указан/);
  assert.deepEqual(await names(),['Азир','Ари']);
  await p.click('#draftRoles [data-lane="1"]');await run();
  assert.match(await p.textContent('#draftStatus'),/Нет статистики/);
  await p.keyboard.press('Escape');await p.waitForSelector('#solo');
  await p.click('#solo');await p.click('#draft');await p.waitForSelector('#draftBoard');
  await p.keyboard.press('Escape');await p.waitForSelector('#spin');
  await p.evaluate(()=>localStorage.clear());
  hold=new Promise(resolve=>release=resolve);
  await p.goto(site+'?draft=1',{waitUntil:'domcontentloaded'});
  await click('Соперник · Мид · выбрать');
  await p.fill('#draftQuery','Azir');release();
  await p.waitForFunction(()=>sharedRoster.catalog);
  assert(await p.evaluate(()=>document.activeElement.id==='draftQuery'&&document.activeElement.value==='Azir'));
  await p.press('#draftQuery','Enter');
  await p.keyboard.press('Escape');await p.waitForSelector('#solo');
  assert.equal(p.url(),site);
  await p.goto(site+'?catalog=1&draft=1');
  await p.waitForSelector('#directory[open]');assert(await p.isHidden('#draftPanel'));
  await p.goto(site+'intensa-emozione/');
  await p.click('#draft');await p.waitForSelector('#draftBoard');
  await p.keyboard.press('Escape');
  assert.deepEqual(errors,[]);
  console.log('PASS draft menu, header, direct and owner entries, ranking, keyboard, mobile, cache, late data, 429 and fallback');
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{await exercise(browser)}finally{await browser.close()}
})().catch(e=>{console.error(e,errors);process.exitCode=1});
