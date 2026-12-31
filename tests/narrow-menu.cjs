// CHROMIUM_PATH=/path/to/chromium node tests/narrow-menu.cjs
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const root='https://intensa-emozione.github.io/LoLRoll/';

async function check(browser,entry){
  const page=await browser.newPage({viewport:{width:320,height:640},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  // Use bundled fallback fonts. No player data or live calls.
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.href.startsWith(root))return route.fulfill({path:path.resolve(url.pathname.slice('/LoLRoll/'.length))});
    if(url.pathname==='/roster')return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{changes:[],version:'0'}});
    return route.abort();
  });
  await page.goto(root+entry);
  for(const [width,height] of [[320,640],[631,640],[960,540],[740,320]]){
    await page.setViewportSize({width,height});
    await page.evaluate(()=>document.fonts.ready);
    const lines=await page.locator('#stats span').evaluate(s=>Math.round(s.getBoundingClientRect().height/parseFloat(getComputedStyle(s).lineHeight)));
    assert.equal(lines,1,entry+' split label at '+width);
    if(width>height){
      // A phone in landscape or a desktop at 200% zoom must retain pool settings.
      assert(await page.isVisible('#amount'),entry+' hidden pool at '+width);
      if(width===740)await page.tap('#amount');
      else await page.press('#amount','Enter');
      await page.locator('#panel[open]').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('#panel').waitFor({state:'hidden'});
      assert(await page.locator('#amount').evaluate(b=>b===document.activeElement));
    }
  }
  await page.close();
  console.log('PASS narrow labels and landscape pool access',entry);
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{for(const entry of ['index.html','intensa-emozione/index.html'])await check(browser,entry)}
  finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
