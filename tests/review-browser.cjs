const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');

async function check(browser,width,height,file,matched=true){
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
  page.setDefaultTimeout(6000);
  let calls=0,itemLookups=0;
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.hostname==='local.test')return route.fulfill({path:path.resolve('.'+url.pathname)});
    if(url.pathname.endsWith('/item.json')){
      itemLookups++;
      if(!matched)return route.abort();
      return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{data:{
        3024:{name:url.pathname.includes('/en_US/')?'Test Armor':'Тестовая броня',maps:{11:true}},
        1001:{name:'Сапоги',maps:{11:true}}, 3991:{name:'Сапоги',maps:{11:false}}
      }}});
    }
    if(url.pathname.endsWith('.png')&&url.hostname==='ddragon.leagueoflegends.com'){
      return route.fulfill({contentType:'image/png',body:Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jr0sAAAAASUVORK5CYII=','base64')});
    }
    if(url.pathname==='/patch'){
      calls++;
      const now=calls===2?Date.now()+31*60000:Date.now();
      if(calls===2)return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{
        notes:{patch:'27.1',assetVersion:'17.1.1',at:now,published:now,url:'https://www.leagueoflegends.com/en-us/',lang:'en-us',
          champions:[{name:'Vayne',sign:0,detail:'↑ bonus damage',changes:[
            {ability:'Q - Tumble',label:'Bonus Damage',before:'75 / 85 / 95 / 105 / 115% AD (+50% AP)',after:'85 / 95 / 105 / 115 / 125% AD (+50% AP)'}
          ]},{name:'Neeko',detail:'↑ attack speed ratio',changes:[
            {ability:'Base Stats',label:'Attack Speed Ratio',before:'.67',after:'.7'},
            {label:'Damage',before:'30 on hit',after:'50 on hit'},
            {label:'Unverified',before:'111',after:'222'}
          ]},{name:'Unknown Hero',detail:'Untranslated description'}],
          items:[{name:'Test Armor',detail:'Buy now'},{name:'Iceborn Gauntlet',changes:[{label:'Ability Haste',before:15,after:20}]}]}
      }});
      return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{
        notes:{patch:'27.1',at:now,published:now,url:'https://www.leagueoflegends.com/ru-ru/',lang:'ru-ru',
          champions:[{name:'Леона',sign:-1,detail:'↓ броня'},
            {name:'Ари',sign:1,detail:'↑ урон',ddId:'Ahri',changes:[{labelRu:'Урон',before:0,after:'10'}]},
            {name:'Неизвестный чемпион',sign:0,detail:'Исправление',changes:[{labelRu:'Щит',after:15}]}],
          items:[{name:'Сапоги',detail:'Скорость передвижения'}]},
        stale:true,realm:'17.1',dd:matched?'17.1.1':'16.24.1',version:'17.1',aligned:matched,
        latest:{version:'16.24',at:now,date:now,name:'Ари',role:3,play:5000},up:[{delta:2.5}]
      }});
    }
    return route.abort();
  });
  const url='https://local.test'+file;
  await page.goto(url);
  assert.equal(calls,0);
  assert.equal(await page.locator('#draft,#draftPanel').count(),0);
  assert.equal(await page.locator('footer #ruPatch').count(),1);
  await page.locator('#patchOpen').focus();
  await page.keyboard.press('Enter');
  const review=page.locator('#patchReview');
  await review.getByRole('link',{name:/Заметки Riot/}).waitFor();
  const body=await review.innerText();
  for(const text of ['Архив','Леона','Ари','Усиления','Ослабления','Предметы','Данные RU 17.1'])assert(body.includes(text),text);
  assert.match(body,/0 → 10/);
  assert.match(body,/Исправление/);
  assert.doesNotMatch(body,/Динамика винрейта|OP\.GG|undefined →|Щит/);
  if(matched){
    await review.locator('img[src$="/item/1001.png"]').waitFor({state:'attached'});
    assert.equal(await review.locator('img[src$="/champion/Leona.png"]').count(),1);
    assert.equal(itemLookups,1);
  }else{
    assert.equal(await review.locator('img').count(),0);
    assert.equal(itemLookups,0);
    assert.match(body,/Время выхода на RU неизвестно/);
  }
  const search=review.getByRole('searchbox');
  await search.fill('Ahri');
  assert.equal(await review.locator('.patchRow:visible strong').innerText(),'Ари');
  await review.getByRole('combobox').selectOption({label:'Предметы'});
  await review.getByRole('button',{name:'Сбросить фильтры'}).click();
  assert(await search.evaluate(el=>document.activeElement===el));
  assert.equal(await review.locator('.patchRow:visible').count(),4);
  await search.fill('леон');
  assert.equal(await review.locator('.patchMatches').innerText(),'Найдено: 1');
  await page.keyboard.press('Escape');
  assert.equal(await search.inputValue(),'');
  assert.equal(calls,1);
  assert(await review.evaluate(el=>el.scrollWidth<=el.clientWidth));
  await page.keyboard.press('Escape');
  await review.waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.activeElement.id==='patchOpen');
  await page.clock.setFixedTime(new Date(Date.now()+31*60000));
  await page.goto(url+'?patch=1&from=test');
  await review.getByRole('link',{name:/Заметки Riot/}).waitFor();
  await review.getByText(matched?'Тестовая броня':'Предмет',{exact:true}).waitFor();
  const fallback=await review.locator('.patchGroups').innerText();
  assert.match(fallback,/Вейн/);
  const long=review.locator('.patchLong');
  assert.match(await long.innerText(),/Q · Дополнительный урон/);
  assert.equal(await long.locator('.patchPrevious span').innerText(),'75/85/95/105/115% от силы атаки (+50% от силы умений)');
  assert.equal(await long.locator('.patchCurrent b').innerText(),'85/95/105/115/125% от силы атаки (+50% от силы умений)');
  assert.match(fallback,/Коэффициент скорости атаки · 0,67 → 0,7/);
  assert.match(fallback,/Хладорожденная рукавица/);
  assert.match(fallback,/Ускорение умений · 15 → 20/);
  assert.doesNotMatch(fallback.replaceAll('Riot',''),/[a-z]{2,}|111|222|30 → 50/i);
  assert.equal(await review.locator('.patchChange').count(),3);
  assert(await review.evaluate(el=>el.scrollWidth<=el.clientWidth));
  assert.equal(calls,2);
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>document.activeElement.id==='patchOpen'&&!location.search.includes('patch=')&&location.search.includes('from=test'));
  await page.goto(url+'?draft=1');
  await page.locator('#directory:not([hidden])').waitFor();
  assert.match(page.url(),/catalog=1/);
  assert.equal(await page.locator('#draftPanel').count(),0);
  assert.equal(calls,2);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS review navigation, Riot changes, archive and legacy catalog',file,width);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
  try{
    await check(browser,1920,1080,'/index.html');
    await check(browser,1366,768,'/intensa-emozione/index.html');
    await check(browser,375,740,'/index.html',false);
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
