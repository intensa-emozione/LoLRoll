const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  try{
    for(const [width,height,file] of [[1366,800,'/index.html'],[375,740,'/intensa-emozione/index.html']]){
      const page=await browser.newPage({viewport:{width,height}});
      page.setDefaultTimeout(5000);
      let calls=0;
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.host==='local.test')return route.fulfill({path:path.resolve('.'+url.pathname)});
        if(url.pathname==='/patch'){
          calls++;
          const now=Date.now();
          return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{
            notes:{patch:'27.1',at:now,published:now,url:'https://www.leagueoflegends.com/',lang:'ru-ru',
              champions:[{name:'Леона',sign:-1,detail:'↓ броня'}],items:[]},
            latest:{version:'16.24',at:now,date:now,name:'Ари',role:3,play:5000},version:'17.1'
          }});
        }
        return route.abort();
      });
      await page.goto('https://local.test'+file+(width===375?'?patch=1':''));
      if(width!==375){assert.equal(calls,0);await page.click('#patchOpen')}
      await page.waitForSelector('#patchReview[open] article a');
      const body=await page.innerText('#patchReview');
      assert.match(body,/сброса рангов/);assert.match(body,/Ждём статистику OP.GG для версии 17.1/);
      assert.match(body,/Леона/);assert.equal(calls,1);
      assert.ok(await page.locator('#patchReview').evaluate(el=>el.scrollWidth<=el.clientWidth));
      await page.keyboard.press('Escape');await page.waitForSelector('#patchReview',{state:'hidden'});
      assert.deepEqual(errors,[]);console.log(file,width,'OK');
      await page.close();
    }
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
