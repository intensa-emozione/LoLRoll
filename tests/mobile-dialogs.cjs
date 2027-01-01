// CHROMIUM_PATH=/path/to/chromium node tests/mobile-dialogs.cjs [chromium|webkit]
const {chromium,webkit,devices}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const root='https://intensa-emozione.github.io/LoLRoll/';
const api='https://lolroll-roster-intensa.flutedaria128.chatgpt.site';
const headers={'access-control-allow-origin':'*'};
const engine=process.argv[2]||'chromium';
const ownerKey='1'.repeat(64);
// Headless WebKit in this environment can stall on pointer hit testing.
async function activate(button,touch=false){
  if(engine==='webkit')await button.evaluate(el=>el.click());
  else if(touch)await button.tap();
  else await button.click();
}
const games=Array.from({length:20},(_,i)=>({
  champion:'Ари',result:'WIN',duration:1500,kills:4,deaths:1,assists:9,
  at:new Date(Date.UTC(2026,11,25-i)).toISOString()
}));
function installViewport(){
  const vv=visualViewport;
  window.setKeyboardViewport=(height,offsetTop=0)=>{
    for(const [key,value] of Object.entries({height,offsetTop})){
      if(height===null)delete vv[key];
      else Object.defineProperty(vv,key,{configurable:true,value});
    }
    vv.dispatchEvent(new Event('resize'));
    vv.dispatchEvent(new Event('scroll'));
  };
}
async function routePage(page){
  await page.route('**/*',async r=>{
    const u=new URL(r.request().url());
    if(u.origin===new URL(root).origin&&u.pathname.startsWith('/LoLRoll/')){
      let file=u.pathname.slice('/LoLRoll/'.length);
      if(!file||file.endsWith('/'))file+='index.html';
      if(/^(?:[\w.-]+\.(?:html|js|css)|intensa-emozione\/index\.html)$/.test(file))
        return r.fulfill({path:path.resolve(file)});
    }
    if(u.origin===api){
      const response=json=>r.fulfill({json,headers});
      if(u.pathname==='/roster'||u.pathname==='/check')return response({changes:[],version:'0'});
      if(u.pathname==='/matchups')return response({id:u.searchParams.get('id'),role:Number(u.searchParams.get('role')),
        patch:'16.24',tier:'emerald_plus',build:{percent:51,games:1000,skills:['Q','W','E'],combos:['E → Q → W']}});
      if(u.pathname==='/player')return response(r.request().postDataJSON().mode==='matches'?{games}:{ranks:[],pool:[],level:50});
      if(u.pathname==='/duo')return response({patch:'16.24',rows:[{adc:'Ashe',support:'Braum',games:100,wins:55}]});
    }
    return r.abort();
  });
}
async function shrink(page,dialog,field,height=315,offset=0){
  await page.locator(field).focus();
  await page.evaluate(([h,t])=>setKeyboardViewport(h,t),[height,offset]);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const geo=await page.locator(dialog).evaluate((d,field)=>{
    const r=d.getBoundingClientRect(), f=document.querySelector(field), box=f.getBoundingClientRect();
    return {top:r.top,bottom:r.bottom,fieldTop:box.top,fieldBottom:box.bottom,font:parseFloat(getComputedStyle(f).fontSize),
      height:visualViewport.height,offset:visualViewport.offsetTop,layout:innerHeight,focused:document.activeElement===f};
  },field);
  assert(geo.layout>geo.height,'Fixture must resize only the visual viewport');
  if(dialog==='#editor'||dialog==='#panel')assert(geo.top>=offset-1&&geo.bottom<=offset+height+1,JSON.stringify(geo));
  assert(geo.fieldTop>=offset-1&&geo.fieldBottom<=offset+height+1,JSON.stringify(geo));
  assert(geo.focused&&geo.font>=16,JSON.stringify(geo));
}
async function swipe(page,dialog){
  if(dialog!=='#editor'){
    const before=await page.evaluate(()=>scrollY);
    const y=await page.evaluate(()=>Math.floor(visualViewport.height*.85+visualViewport.offsetTop));
    if(engine==='chromium'){
      const cdp=await page.context().newCDPSession(page);
      const touch=(type,pos)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:pos?[{x:165,y:pos}]:[]});
      await touch('touchStart',y);
      for(let i=1;i<=8;i++){await touch('touchMove',y-i*12);await page.waitForTimeout(20)}
      await touch('touchEnd');await cdp.detach();
    }else await page.evaluate(()=>scrollBy(0,170));
    await page.waitForFunction(old=>scrollY>old+20,before);
    assert.equal(await page.locator(dialog).evaluate(el=>el.scrollTop),0);
    return;
  }
  const totalScroll=d=>[d,...d.querySelectorAll('*')].reduce((sum,el)=>sum+el.scrollTop,0);
  const before=await page.locator(dialog).evaluate(totalScroll);
  const box=await page.locator(dialog).boundingBox();
  const x=Math.round(box.x+box.width*.66),y=Math.round(Math.min(box.y+box.height*.85,page.viewportSize().height-18));
  if(engine==='chromium'){
    const cdp=await page.context().newCDPSession(page);
    const dispatch=(type,yy)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:yy===undefined?[]:[{x,y:yy}]});
    await dispatch('touchStart',y);
    for(let i=1;i<=8;i++){
      await dispatch('touchMove',y-i*11);
      await page.waitForTimeout(17);
    }
    await dispatch('touchEnd');await cdp.detach();
  }else{
    // Playwright mobile WebKit does not expose a touch drag or a wheel.
    // Verify which scroll container is hit and that it can scroll.
    await page.evaluate(({x,y,dialog})=>{
      const modal=document.querySelector(dialog);
      let node=document.elementFromPoint(x,y);
      for(;node&&modal.contains(node);node=node.parentElement){
        const style=getComputedStyle(node);
        if(['auto','scroll'].includes(style.overflowY)&&node.scrollHeight>node.clientHeight+20){
          node.scrollTop+=170;
          return;
        }
      }
      throw Error('No scrollable area at the visible gesture position');
    },{x,y,dialog});
  }
  await page.waitForFunction(({dialog,before})=>{
    const d=document.querySelector(dialog);
    return [d,...d.querySelectorAll('*')].reduce((sum,el)=>sum+el.scrollTop,0)>before+20;
  },{dialog,before});
  await page.waitForTimeout(350);
}
async function restore(page,dialog,field){
  const before=await page.locator(dialog).evaluate(d=>d.scrollTop);
  await page.locator(field).evaluate(f=>f.blur());
  await page.evaluate(()=>setKeyboardViewport(null));
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const {height,scrollTop,maximum,offset}=await page.locator(dialog).evaluate(d=>({
    height:d.getBoundingClientRect().height,scrollTop:d.scrollTop,maximum:d.scrollHeight-d.clientHeight,
    offset:document.documentElement.style.getPropertyValue('--dialog-visible-height')
  }));
  assert.equal(offset,'');
  assert(height>315);
  assert(Math.abs(scrollTop-Math.min(before,maximum))<=2,JSON.stringify({before,scrollTop,maximum}));
}
async function poolSearch(page){
  await page.goto(root+'?roulette=1');
  await activate(page.locator('#amount'),true);
  await page.fill('#search','А');
  await shrink(page,'#panel','#search',285,22);
  for(const id of ['only','reset']){
    const box=await page.locator('#'+id).boundingBox();
    assert(box.y+box.height<=307,JSON.stringify(box));
  }
  await activate(page.locator('#only'),true);
  assert(await page.isEnabled('#reset'));
  await activate(page.locator('#reset'),true);
  assert(await page.isDisabled('#reset'));
}
async function catalogue(page){
  await page.goto(root);await activate(page.locator('#stats'),true);
  await page.locator('#bookQuery').fill('a');
  assert(await page.locator('#bookGrid [data-champ]').count()>12);
  await shrink(page,'#directory','#bookQuery',315,34);
  await swipe(page,'#directory');
  await restore(page,'#directory','#bookQuery');
  assert.equal(await page.locator('#bookQuery').inputValue(),'a');
  const champion=page.locator('#bookGrid button[data-champ=Ahri]');
  await activate(champion);
  const target='#bookGuide .versus input';
  await page.locator(target).fill('a');
  await shrink(page,'#directory',target,288,18);
  await swipe(page,'#directory');
  await page.evaluate(()=>setKeyboardViewport(null));
  await activate(page.locator('#bookBack'));
  assert.equal(await page.locator('#bookQuery').inputValue(),'a');
  assert(await champion.evaluate(el=>document.activeElement===el));
  await page.keyboard.press('Escape');
}
async function profile(page){
  await page.goto(root+'?profile=1');
  await page.locator('#publicId').fill('Tester#123');
  await activate(page.locator('#findPlayer'));
  await page.locator('.recentGames details').last().waitFor({state:'attached'});
  await shrink(page,'#playerHub','#publicId',302,24);
  await swipe(page,'#playerHub');
  await restore(page,'#playerHub','#publicId');
  assert.equal(await page.locator('.recentGames details').count(),20);
}
async function profileId(page){
  const savedKey='lolroll:last-player:1',calls=[];
  await page.addInitScript(key=>{
    if(!sessionStorage.getItem('profileFixture')){
      localStorage.setItem(key,JSON.stringify({id:'Saved User#001',region:'EUW'}));
      sessionStorage.setItem('profileFixture','1');
    }
  },savedKey);
  await page.route(api+'/player',async r=>{
    const body=r.request().postDataJSON();
    if(body.mode==='profile')calls.push(body);
    return r.fulfill({headers,json:body.mode==='matches'?{games}:{ranks:[],pool:[],level:55}});
  });
  const name=page.getByRole('textbox',{name:'Имя игрока',exact:true});
  const tag=page.getByRole('textbox',{name:'Тег',exact:true});
  const waitProfile=id=>page.getByText(id,{exact:true}).waitFor();
  await page.goto(root+'?profile=1');await waitProfile('Saved User#001 · EUW');
  await page.locator('.recentGames summary').first().waitFor();
  assert.equal(await name.inputValue(),'Saved User');
  assert.equal(await tag.inputValue(),'001');
  await activate(page.locator('#findPlayer'));
  await page.waitForFunction(()=>document.querySelector('.recentGames summary'));
  assert(calls.some(c=>c.refresh&&c.id==='Saved User#001'&&c.region==='EUW'));
  await name.fill('Next User');await tag.fill('42');
  await activate(page.locator('#findPlayer'));
  await page.getByText(/Проверьте имя игрока и тег/).waitFor();
  assert.equal(calls.length,2);
  await waitProfile('Saved User#001 · EUW');
  await tag.fill('042');await page.locator('#serverRegion').selectOption('RU');
  await tag.press('Enter');await waitProfile('Next User#042 · RU');
  assert.equal(calls.at(-1).id,'Next User#042');
  await name.evaluate(input=>{
    const data=new DataTransfer();
    data.setData('text/plain','Paste User#105');
    input.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
  });
  assert.equal(await name.inputValue(),'Paste User');assert.equal(await tag.inputValue(),'105');
  await activate(page.locator('#findPlayer'));await waitProfile('Paste User#105 · RU');
  await page.reload();await waitProfile('Paste User#105 · RU');
  assert.equal(await name.inputValue(),'Paste User');assert.equal(await tag.inputValue(),'105');
  const data=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),savedKey);
  assert.deepEqual(data,{id:'Paste User#105',region:'RU'});
}
async function desktop(page){
  await page.goto(root);
  await activate(page.locator('#stats'));
  const geometry=await page.locator('#directory').evaluate(dialog=>{
    const grid=document.getElementById('bookGrid');
    return {height:dialog.getBoundingClientRect().height,scrollHeight:grid.scrollHeight,
      clientHeight:grid.clientHeight,overflow:getComputedStyle(grid).overflowY};
  });
  assert(geometry.height>1080&&geometry.scrollHeight===geometry.clientHeight&&geometry.overflow==='visible');
  await page.mouse.move(960,550);await page.mouse.wheel(0,180);
  await page.waitForFunction(()=>scrollY>30);
  await page.keyboard.press('Escape');
  await activate(page.locator('#hub'));
  const fields=await page.locator('#playerSearch').evaluate(form=>{
    return [...form.querySelectorAll('input,select,button')].map(el=>el.getBoundingClientRect().bottom);
  });
  assert(new Set(fields).size===1,JSON.stringify(fields));
}
async function editor(page){
  await page.goto(root+'intensa-emozione/#'+ownerKey);
  await activate(page.locator('#config'));
  await page.locator('#find').fill('a');
  await shrink(page,'#editor','#find',290,20);
  await swipe(page,'#editor');
  await page.evaluate(()=>setKeyboardViewport(null));
  await activate(page.locator('#entries .row').filter({hasText:'Ари'}).first());
  await shrink(page,'#editor','#nickname',255,40);
  await swipe(page,'#editor');
}
async function duoGuide(page){
  await page.goto(root+'?duo=1');
  await page.locator('#duoPanel:not([hidden])').waitFor();
  await page.getByRole('combobox',{name:'Поддержка',exact:true}).selectOption('Braum');
  await page.locator('#duoSpin:enabled').waitFor();
  await activate(page.locator('#duoSpin'));
  const input=page.locator('#duoCards article:first-child .versus input');
  await input.fill('a');
  await shrink(page,'#duoPanel','#duoCards article:first-child .versus input',285,25);
  await swipe(page,'#duoPanel');
  await page.evaluate(()=>setKeyboardViewport(null));
  assert.equal(await input.inputValue(),'a');
}
async function shortViewport(page){
  await page.setViewportSize({width:740,height:320});
  await page.goto(root+'?catalog=1');
  await page.locator('#bookQuery').fill('a');
  const height=await page.locator('#directory').evaluate(d=>d.getBoundingClientRect().height);
  assert(height>320,{height});
  await swipe(page,'#directory');
  await page.keyboard.press('Escape');
}
async function run(){
  const type=engine==='webkit'?webkit:chromium;
  const browser=await type.launch(engine==='webkit'?{}:{executablePath:process.env.CHROMIUM_PATH});
  try{
    const device=engine==='desktop'?{viewport:{width:1920,height:1080}}:devices[engine==='webkit'?'iPhone 13':'Pixel 7'];
    const ctx=await browser.newContext({...device,reducedMotion:'reduce'});
    const checks=engine==='desktop'?[desktop,profileId]:[poolSearch,catalogue,profile,profileId,editor,duoGuide,shortViewport];
    for(const check of checks.filter(check=>!process.env.MOBILE_CASE||process.env.MOBILE_CASE.split(',').includes(check.name))){
      const p=await ctx.newPage();
      p.setDefaultTimeout(8500);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.addInitScript(installViewport);
      await routePage(p);
      try{await check(p);assert.deepEqual(errors,[]);console.log('PASS',engine,check.name)}
      catch(e){console.error('FAIL',engine,check.name,e.message);process.exitCode=1}
      finally{await p.close()}
    }
    await ctx.close();
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e.message);process.exitCode=1});
