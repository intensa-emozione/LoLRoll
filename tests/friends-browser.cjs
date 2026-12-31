const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const isolated=require('./worker.cjs');

const site='https://intensa-emozione.github.io/LoLRoll/';
const api='https://lolroll-roster-intensa.flutedaria128.chatgpt.site';
const cors={'access-control-allow-origin':new URL(site).origin};
const changes={version:'0',changes:[]};
const matchTime=Date.UTC(2026,11,30,12);
const stats={checked:matchTime,received:5,discarded:0,sample:4,from:matchTime-86400000,to:matchTime,wins:3,losses:1,kda:3,kdaSample:4};

async function exercise(browser,mobile){
  const backend=process.env.LOLROLL_WORKER;
  assert(backend,'Specify trusted Sites sources in LOLROLL_WORKER');
  const worker=isolated(backend,changes,'example');
  const context=await browser.newContext(mobile?{
    viewport:{width:360,height:740},screen:{width:360,height:740},hasTouch:true,isMobile:true
  }:{viewport:{width:1366,height:768}});
  const page=await context.newPage(),errors=[],payloads=[];
  let status=200;
  page.on('pageerror',error=>errors.push(error.message));
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.href.startsWith(site)){
      const file=url.pathname.slice(new URL(site).pathname.length);
      return route.fulfill({path:path.join(process.cwd(),file.endsWith('/')||!file?file+'index.html':file)});
    }
    if(url.origin!==api)return route.abort();
    if(url.pathname==='/roster')return route.fulfill({headers:cors,json:changes});
    if(url.pathname==='/rooms'){
      const req=route.request();
      const response=await worker.fetch(new Request(url,{method:req.method(),headers:req.headers(),body:req.postData()}));
      return route.fulfill({headers:cors,status:response.status,body:await response.text()});
    }
    if(url.pathname!=='/friends/stats')return route.abort();
    const args=route.request().postDataJSON();
    payloads.push(args);
    assert.deepEqual([...Object.keys(args)].sort(),['days','optIn','players','queue']);
    const json=status===200?{
      until:matchTime,since:args.days?matchTime-args.days*86400000:null,
      individual:args.players.map((_,i)=>args.queue==='ARAM'?(i?{error:'unavailable'}:{
        ...stats,received:4,sample:0,from:null,to:null,wins:0,losses:0,kda:null,kdaSample:0
      }):stats),
      joint:args.queue==='ARAM'?{overlap:0,unverified:0,pairs:[],lineups:[]}:
        {overlap:4,unverified:1,pairs:[{members:[0,1],wins:2,games:3}],lineups:[]}
    }:{error:'busy'};
    return route.fulfill({headers:cors,status,json});
  });
  const $=id=>page.locator('#'+id);
  const waitText=(id,text)=>page.locator('#'+id).getByText(text,{exact:false}).first().waitFor();
  const focus=()=>page.evaluate(()=>document.activeElement?.id);
  const add=async(id,server)=>{
    await $('friendsId').fill(id);
    await $('friendsRegion').selectOption(server);
    await $('friendsConsent').check();
    await $('friendsAddButton').press('Enter');
  };
  const entry=mobile?'intensa-emozione/':'';
  try{
    await page.goto(site+entry);
    await $('rooms').press('Enter');
    await $('lobbyFriendsStats').press('Enter');
    await $('friendsStats').waitFor();
    assert.equal(await focus(),'friendsId');
    assert.equal(await $('lobby').evaluate(el=>el.open),true);
    if(mobile){
      await page.evaluate(()=>{
        Object.defineProperty(visualViewport,'height',{configurable:true,value:320});
        visualViewport.dispatchEvent(new Event('resize'));
      });
      await page.locator('html.keyboardViewport').waitFor({state:'attached'});
      // Measure the settled dialog, after the opening slide clears its 12 px offset.
      await $('friendsStats').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
      assert(await $('friendsStats').evaluate(el=>{
        const {top,bottom}=el.getBoundingClientRect();
        return top>=0&&bottom<=320&&el.scrollWidth===el.clientWidth;
      }));
      assert(await $('friendsId').evaluate(el=>el.getBoundingClientRect().bottom<=320));
      await page.keyboard.press('Tab');
      assert.equal(await focus(),'friendsRegion');
      await page.evaluate(()=>{
        delete visualViewport.height;
        visualViewport.dispatchEvent(new Event('resize'));
      });
    }
    await $('friendsId').fill('Alpha#123');
    await $('friendsRegion').selectOption('RU');
    await $('friendsAddButton').press('Enter');
    assert.equal(await $('friendsList').locator('li').count(),0);
    await add('bad id','RU');
    await waitText('friendsInputError','Введите Riot ID');
    await add('Alpha#123','RU');
    await add('alpha#123','RU');
    await waitText('friendsInputError','уже добавлен');
    // Consent for a rejected duplicate must not transfer to another player.
    await $('friendsId').fill('Игрок#АБВ');
    await $('friendsAddButton').press('Enter');
    assert.equal(await $('friendsList').locator('li').count(),1);
    await $('friendsConsent').check();
    await $('friendsRegion').selectOption('EUW');
    assert.equal(await $('friendsConsent').isChecked(),false);
    await $('friendsConsent').check();
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.activeElement?.id==='lobbyFriendsStats');
    await $('lobbyFriendsStats').press('Enter');
    assert.equal(await $('friendsConsent').isChecked(),false);
    await add('Игрок#АБВ','EUW');
    assert.equal(payloads.length,0);
    assert.equal(await $('friendsList').locator('li').count(),2);
    await $('friendsCompare').press('Enter');
    await waitText('friendsResults','Лучший результат в выборке');
    assert.deepEqual(payloads[0],{players:[{id:'Alpha#123',region:'RU'},{id:'Игрок#АБВ',region:'EUW'}],
      queue:'SOLORANKED',days:30,optIn:true});
    assert(!page.url().includes('Alpha'));
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('lolroll:friends:1')),null);
    assert(await $('friendsStats').evaluate(el=>el.scrollWidth===el.clientWidth));
    status=429;
    await $('friendsCompare').press('Enter');
    await waitText('friendsStatus','Показан предыдущий результат');
    assert.equal(await $('friendsResults').locator('article').count(),2);
    status=200;
    await $('friendsQueue').selectOption('ARAM');
    await $('friendsDays').selectOption('7');
    assert.equal(await $('friendsResults').locator('article').count(),0);
    await $('friendsCompare').press('Enter');
    await waitText('friendsResults','Нет матчей по фильтрам');
    await waitText('friendsStatus','Часть историй недоступна');
    assert.equal(payloads[2].queue,'ARAM');
    assert.equal(payloads[2].days,7);
    await page.keyboard.press('Escape');
    await $('friendsStats').waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.activeElement?.id==='lobbyFriendsStats');
    await page.reload();
    await $('rooms').press('Enter');
    await $('lobbyFriendsStats').press('Enter');
    assert.equal(await $('friendsList').locator('li').count(),2);
    assert.equal(payloads.length,3);
    await $('friendsList').getByRole('button',{name:'Убрать Игрок#АБВ · EUW'}).press('Enter');
    assert(await $('friendsCompare').isDisabled());
    await $('friendsClose').press('Enter');
    await $('alias').fill('Участник');
    await $('connect').press('Enter');
    await $('team').waitFor();
    assert.match(page.url(),/[?]room=[A-Z0-9]{8}$/);
    await $('roomFriendsStats').press('Enter');
    assert.equal(await $('friendsList').locator('li').count(),1);
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.activeElement?.id==='roomFriendsStats');
    await $('quit').press('Enter');
    await $('team').waitFor({state:'hidden'});
    assert.deepEqual(errors,[]);
    console.log('PASS '+(mobile?'mobile (coarse pointer, simulated soft keyboard)':'desktop')+
      ' consent, filters, errors, local list, keyboard and room entry');
  }finally{await context.close()}
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{for(const mobile of [false,true])await exercise(browser,mobile)}
  finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
