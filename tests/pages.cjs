// Run from the repository root with CHROMIUM_PATH set to the test browser.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const base='https://local.test/';
const links={profile:'hub',sales:'discounts',patch:'patchOpen',catalog:'stats',duo:'duo',roulette:'solo'};

async function check(browser,file){
  const p=await browser.newPage({reducedMotion:'reduce'});
  p.setDefaultTimeout(5000);
  const errors=[];
  p.on('pageerror',err=>errors.push(err.message));
  await p.route('**/*',r=>{
    const url=new URL(r.request().url());
    if(url.hostname==='local.test')return r.fulfill({path:path.resolve('.'+url.pathname)});
    const headers={'access-control-allow-origin':'*'};
    if(url.pathname==='/roster')return r.fulfill({headers,json:{version:'0',changes:[]}});
    if(url.pathname==='/duo')return r.fulfill({headers,json:{patch:'16.24',rows:[]}});
    return r.abort();
  });
  async function expectPage(name){
    await p.locator('body[data-page="'+name+'"]').waitFor();
    assert.equal(new URL(p.url()).searchParams.get(name),'1');
    assert(await p.isHidden('#'+links[name]));
    assert.equal(await p.locator('#portal > button:visible').count(),5);
    assert.equal(await p.locator('dialog[open],.pageBack').count(),0);
    assert(await p.isVisible('#home'));
    assert.equal(await p.getByRole('main').count(),1);
    assert.equal(await p.isVisible('#spin'),name==='roulette');
    assert(await p.isVisible('#amount'));
    assert((await p.title()).includes('LoLRoll'));
  }
  await p.goto(base+file+'?roulette=1');
  await p.click('#roles button:nth-child(2)');
  for(const [name,id] of Object.entries(links)){
    await p.click('#'+id);await expectPage(name);
    for(const [width,height] of [[320,640],[390,844],[740,320],[1366,768],[1920,1080]]){
      await p.setViewportSize({width,height});
      const issues=await p.evaluate(()=>{
        const problems=[];
        const main=document.querySelector('main:not([hidden]),.sectionPage:not([hidden])');
        const rect=main.getBoundingClientRect();
        if(getComputedStyle(document.body,'::before').position!=='fixed')problems.push('moving landscape');
        if(main.id&&rect.width<innerWidth*.88)problems.push('narrow page');
        for(const node of [main,...main.querySelectorAll('#bookGrid,#bookGuide,#salePane,#playerPane,#patchReview article')]){
          if(/^(auto|scroll|hidden)$/.test(getComputedStyle(node).overflowY))problems.push('inner scroll '+node.id);
        }
        if(rect.top<document.querySelector('header').getBoundingClientRect().bottom-1)problems.push('header');
        if(rect.bottom>document.querySelector('footer').getBoundingClientRect().top+1)problems.push('footer');
        if(document.documentElement.scrollWidth>innerWidth||main.scrollWidth>main.clientWidth+1)problems.push('width');
        if(innerWidth>=1366&&main.id==='duoPanel'&&document.getElementById('duoSpin').getBoundingClientRect().bottom>rect.bottom)problems.push('duo spin');
        return problems;
      });
      assert.deepEqual(issues,[],[file,name,width,height,issues].join(' '));
    }
  }
  assert.equal(await p.getAttribute('#roles button:nth-child(2)','aria-pressed'),'true');
  await p.goBack();await expectPage('duo');
  await p.goForward();await expectPage('roulette');
  await p.click('#stats');
  const card=p.locator('#bookGrid [data-champ]').nth(115);
  await card.scrollIntoViewIfNeeded();
  const top=await p.evaluate(()=>scrollY);
  assert(top>500);
  await card.click();await p.click('#bookBack');
  assert(Math.abs(await p.evaluate(()=>scrollY)-top)<2);
  await p.fill('#bookQuery','Ahri');await p.press('#bookQuery','Enter');
  await p.waitForURL(/champion=Ahri/);
  await p.click('#discounts');await expectPage('sales');
  await p.reload();await expectPage('sales');
  await p.goBack();await expectPage('catalog');
  assert.equal(await p.textContent('#bookTitle'),'Ари');
  await p.click('#bookBack');await p.click('#amount');await p.waitForSelector('#panel[open]');
  await p.keyboard.press('Escape');await p.waitForSelector('#panel',{state:'hidden'});
  await expectPage('catalog');
  await p.keyboard.press('Escape');await expectPage('roulette');
  await p.click('#stats');await p.click('#solo');
  await p.click('#spin');
  await p.goBack();await expectPage('catalog');
  await p.goForward();await expectPage('roulette');
  await p.waitForSelector('#stage.won');
  if(file==='index.html'){
    await p.click('#hub');await expectPage('profile');
    await p.click('#home');await p.waitForSelector('.landing .wordmark');
    assert.equal(new URL(p.url()).search,'');
    assert.equal(await p.locator('#portal > button:visible').count(),6);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS page navigation, history, deep links, footer and layout',file);
  await p.close();
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{for(const entry of ['index.html','intensa-emozione/index.html'])await check(browser,entry)}
  finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
