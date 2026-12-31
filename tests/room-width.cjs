const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path');
const site='https://intensa-emozione.github.io/LoLRoll/';
const root=path.resolve(process.argv[2]||'.');
const assert=require('node:assert/strict');
const api='https://lolroll-roster-intensa.flutedaria128.chatgpt.site';
const base=JSON.parse(fs.readFileSync(process.env.LOLROLL_WORKER+'/base.json','utf8'));
const headers={'access-control-allow-origin':'*'};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const p=await browser.newPage({viewport:{width:768,height:820},reducedMotion:'no-preference'});
 const errors=[];p.on('pageerror',err=>errors.push(err.message));p.setDefaultTimeout(4000);
 const players=Array.from({length:4},(_,i)=>({id:String(i),name:i===0?'Лидер':'Игрок'+(i+1)}));
 const picks=players.map(({id},i)=>({id,role:[2,3,1,4][i],drawId:'a'+i,champ:base.find(c=>c.id===['Fiddlesticks','AurelionSol','Garen','MissFortune'][i])}));
 const round={picks,id:'test',start:Date.now()-30000,deck:base.slice(0,20)};
 await p.route('**/*',r=>{
  const req=r.request(),url=new URL(req.url());
  if(url.href.startsWith(site))return r.fulfill({path:path.join(root,url.pathname.slice('/LoLRoll/'.length)||'index.html')});
  if(url.origin!==api)return r.abort();
  if(url.pathname==='/roster')return r.fulfill({headers,json:{version:'0',changes:[]}});
  if(url.pathname==='/rooms')return r.fulfill({headers,json:{seq:1,rulesVersion:1,rules:{roles:[1,2,3,4,5],bans:[]},code:'ABCD2345',received:Date.now(),now:Date.now(),me:'3',players,round}});
  return r.fulfill({headers,status:503,json:{}});
 });
 await p.goto(site+'?room=ABCD2345');await p.fill('#alias','Игрок4');await p.click('#connect');await p.waitForSelector('#teamCards.settled');
 // Garen top is the last card of the first row at phone widths.
 const failures=[];
 for(const [width,height] of [[320,640],[360,740],[375,734],[390,844],[412,915],[768,820],[1152,820],[1920,1000]]){
  await p.setViewportSize({width,height});
  const widths=await p.evaluate(()=>{
    const cards=document.getElementById('teamCards');
    cards.classList.remove('complete','settled');
    const reel=cards.querySelector('.member[data-legend=ember] .reel');
    reel.querySelectorAll('.spark').forEach(s=>s.remove());
    void cards.offsetHeight;
    cards.classList.add('complete');
    burst(reel,effectFor(defaults.get('Garen'),1));
    const animations=cards.getAnimations({subtree:true});
    if(!reel.querySelector('.spark')||!animations.length)throw Error('missing reveal');
    for(const a of animations)a.pause();
    return [0,150,300,400,500,600,750,900,1100].map(t=>{
      for(const a of animations)a.currentTime=t;
      return document.documentElement.scrollWidth;
    });
  });
  const peak=Math.max(...widths);
  if(peak>width)failures.push({width,peak});
 }
 assert.deepEqual(errors,[]);
 assert.deepEqual(failures,[]);
 console.log('PASS 4-player room, legendary result at 8 widths, 9 frames each');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
