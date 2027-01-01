// Local fixtures only. Run with CHROMIUM_PATH=/path/to/chromium.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const site='https://intensa-emozione.github.io/LoLRoll/';
const api='https://lolroll-roster-intensa.flutedaria128.chatgpt.site';
const root=path.resolve(process.argv[2]||'.');
const headers={'access-control-allow-origin':'*','access-control-expose-headers':'Retry-After','Retry-After':'120'};
async function run(browser){
  const p=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  p.setDefaultTimeout(5000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e));
  let guides=0,sales=0;
  await p.route('**/*',r=>{
    const url=new URL(r.request().url());
    if(url.href.startsWith(site))return r.fulfill({path:path.join(root,url.pathname.slice('/LoLRoll/'.length)||'index.html')});
    if(url.origin!==api)return r.abort();
    if(url.pathname==='/roster')return r.fulfill({headers,json:{changes:[],version:'0'}});
    if(url.pathname==='/matchups')guides++;
    if(url.pathname==='/sales'&&++sales>1)return r.fulfill({headers,json:{items:[],checked:Date.now()}});
    return r.fulfill({headers,status:429,json:{error:'busy'}});
  });
  await p.clock.install();
  await p.goto(site+'?catalog=1&champion=Ahri&role=3');
  await p.locator('.buildGuide .guideMeta').waitFor();
  const guideText=await p.locator('.buildGuide .guideMeta').innerText();
  const hiddenCards=await p.locator('#bookGrid .bookCard').count();
  await p.click('#bookBack');
  const visibleCards=await p.locator('#bookGrid .bookCard').count();
  assert(visibleCards>150);
  assert(await p.locator('#bookQuery').evaluate(q=>q===document.activeElement));
  await p.keyboard.press('Escape');
  await p.click('#discounts');
  await p.locator('#offers small').waitFor();
  const saleText=await p.locator('#offers').innerText();
  await p.clock.fastForward(65000);
  await p.waitForTimeout(120);
  const early=sales;
  await p.clock.fastForward(56000);
  await p.getByText('Действующих предложений OP.GG не найдено.').waitFor();
  console.log({hiddenCards,visibleCards,guides,salesBeforeRetry:early,salesAfterRetry:sales,guideText,saleText});
  assert.deepEqual(errors,[]);
  assert.equal(hiddenCards,0);
  assert.equal(early,1);
  assert.equal(sales,2);
  assert.equal(guides,1);
  assert.match(guideText,/Лимит/);
  assert.match(saleText,/2 мин/);
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{await run(browser)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
