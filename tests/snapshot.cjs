// Run from the repository root. No live Discord, Sites or OP.GG requests.
const {chromium}=require('playwright');
const {randomBytes,randomUUID}=require('node:crypto');
const path=require('node:path');
const assert=require('node:assert/strict');
const site='https://intensa-emozione.github.io/LoLRoll/';
const api='https://lolroll-roster-intensa.flutedaria128.chatgpt.site';
const players=['Garen','Zac','Ahri','Ashe','Leona'].map((id,i)=>({id,role:i+1}));
const custom={id:'user-'+randomUUID(),name:'Тестовая карта',roles:[4],damage:'AP',range:'ranged',legendary:true};
const key=randomBytes(16).toString('hex');
const snapshot=picks=>({picks,expires:Date.now()+60000});
const ok={'access-control-allow-origin':'*'};
(async()=>{
  const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{channel:'chrome'});
  try{
    const p=await browser.newPage({reducedMotion:'reduce'});
    p.setDefaultTimeout(7500);
    const errors=[],calls=[],guides=[];
    p.on('pageerror',e=>errors.push(e.message));
    let payload,waitRoster,catalog;
    await p.route('**/*',async r=>{
      const req=r.request(),url=req.url();
      if(url.startsWith(site)){
        const asset=new URL(url).pathname.slice('/LoLRoll/'.length)||'index.html';
        if(!/^(?:index\.html|\w+\.js|style\.css|assets\/[\w./-]+)$/.test(asset)||asset.includes('..'))return r.abort();
        return r.fulfill({path:path.resolve(asset)});
      }
      if(req.headers().referer?.includes(key))errors.push('Cross-origin referrer');
      if(url===api+'/roster'){
        if(waitRoster)await waitRoster;
        return r.fulfill({headers:ok,json:{changes:[custom],version:randomUUID(),catalog}});
      }
      if(url===api+'/discord/result?id='+key){
        calls.push(req.method());
        if(req.headers().cookie||req.headers().referer)errors.push('Credential leak');
        return r.fulfill({headers:ok,status:typeof payload==='number'?payload:200,json:payload});
      }
      if(url.startsWith(api+'/matchups?')){
        const params=new URL(url).searchParams,id=params.get('id'),role=Number(params.get('role'));
        guides.push({id,role});
        return r.fulfill({headers:ok,json:{id,role,tier:'emerald_plus',patch:'16.24',build:{games:1500,percent:51,skills:['Q','W','E']}}});
      }
      if(url.startsWith(api))errors.push(new URL(url).pathname);
      return r.abort();
    });
    const open=async query=>{
      await p.goto(site+'?'+(query??'result='+key));
      assert.equal(p.url(),site);
      assert.equal(await p.locator('dialog[open]').count(),0);
      assert(await p.isHidden('#spin'));
    };
    for(let n=1;n<=5;n++){
      await p.setViewportSize({width:n%2?320:1366,height:n%2?680:768});
      payload=snapshot(players.slice(0,n));
      await open(n===2?'room=ABCD2345&catalog=1&profile=1&duo=1&result='+key:undefined);
      assert(!await p.locator('#directory').isVisible());
      const cards=p.locator('.snapCards button');
      await p.waitForSelector('#snapGuide .buildGrid');
      assert.equal(await cards.count(),n);
      assert(await cards.first().evaluate(el=>el.classList.contains('rare')));
      assert.equal(await p.locator('.snapCards [aria-pressed=true]').count(),1);
      await cards.last().press('Space');
      await p.waitForSelector('#snapGuide [data-champ="'+players[n-1].id+'"] .buildGrid');
      assert.deepEqual(guides.at(-1),players[n-1]);
      if(n===5){
        const search=p.locator('#snapGuide .versus input');
        await search.fill('Ahri');
        await p.evaluate(()=>new Promise(resolve=>{
          document.addEventListener('lolroll:roster',()=>resolve(),{once:true});
          window.dispatchEvent(new Event('online'));
        }));
        assert.equal(await search.inputValue(),'Ahri');
        assert(await search.evaluate(el=>el===document.activeElement));
      }
      await p.keyboard.press('Escape');
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&!spinning&&!prefs.history.length));
      assert(await p.evaluate(k=>![JSON.stringify(localStorage),JSON.stringify(sessionStorage),document.body.innerText].some(s=>s.includes(k)),key));
      if(process.env.LOLROLL_SHOTS&&n===5)await p.screenshot({path:path.join(process.env.LOLROLL_SHOTS,'snapshot.png'),fullPage:true});
    }
    let release;
    waitRoster=new Promise(resolve=>release=resolve);
    await p.evaluate(()=>localStorage.removeItem('lolroll-shared-v1'));
    payload=snapshot([{id:custom.id,role:4}]);
    const oldCount=guides.length;
    await open();await p.waitForSelector('.snapCards button');
    release();waitRoster=null;
    await p.getByText(custom.name,{exact:true}).waitFor();
    assert.equal(await p.locator('#snapGuide .buildGuide').count(),0);
    assert.equal(guides.length,oldCount);
    waitRoster=new Promise(resolve=>release=resolve);
    catalog={patch:'17.1.1',at:Date.now(),cards:[{id:'NextHero',name:'Новый герой',roles:[4],riotPortrait:true}]};
    payload=snapshot([{id:'NextHero',role:4}]);
    await open();await p.waitForSelector('.snapCards button');
    assert.equal(guides.length,oldCount);
    release();waitRoster=null;
    await p.waitForSelector('#snapGuide [data-champ="NextHero"] .buildGrid');
    assert.deepEqual(guides.at(-1),payload.picks[0]);
    catalog=undefined;
    await p.evaluate(()=>localStorage.removeItem('lolroll-shared-v1'));
    for(const bad of [404,410,403,{...snapshot(players),expires:Date.now()-1}]){
      payload=bad;await open();await p.getByText(/Ссылка устарела/).waitFor();
      assert.equal(await p.locator('.snapCards button').count(),0);
    }
    for(const bad of [snapshot([]),snapshot([{id:'Bad/Id',role:4}]),snapshot([players[0],players[0]]),snapshot([{id:'Garen',role:6}]),503]){
      payload=bad;await open();await p.waitForSelector('.snapState button');
    }
    payload=snapshot(players);
    await p.click('.snapState button');await p.waitForSelector('#snapGuide .buildGrid');
    const before=calls.length;
    await open('result=invalid');await open('result='+key+'&result='+key);
    assert.equal(calls.length,before);
    assert(calls.every(m=>m==='GET'));
    await p.click('.snapHome');await p.waitForSelector('#solo');await p.click('#solo');await p.waitForSelector('#spin');
    assert.equal(await p.locator('#snapshot').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS isolated Discord snapshots 1–5, mobile, catalog, keyboard, expiry, retry, privacy and return');
  }finally{await browser.close()}
})().catch(err=>{console.error(err.message);process.exitCode=1});
