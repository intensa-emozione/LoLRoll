const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const test=process.env.LOLROLL_WORKER?require('node:test'):require('node:test').skip;
const now=Date.now(),day=86400000;
const entry={lang:'ru-ru',patch:'26.24',url:'https://www.leagueoflegends.com/ru-ru/news/game-updates/league-of-legends-patch-26-24-notes/'};
const article='<h1>Обновление 26.24</h1>"datePublished":"'+new Date(now-1000).toISOString()+'"'+
  '<h2 id="patch-champions">Чемпионы</h2><h3 class="change-title">Леона</h3><li>Броня: 43 ⇒ 38</li>'+
  '<h3 class="change-title">Тест</h3><li>Перезарядка: 20 ⇒ 15</li>'+
  '<h2 id="patch-items">Предметы</h2><h3 class="change-title">Рукавица</h3><li>Ускорение умений: 15 ⇒ 20</li>'+
  '<h2 id="patch-classic">Classic</h2><h3 class="change-title">Ургот</h3><h2>ARAM</h2><h3 class="change-title">Аугментация</h3></html>';
const raw='class LolGetChampionAnalysis: champion,position,data\nclass Data: summary,trends\nclass Summary: positions\nclass Position: name,stats\nclass Stats: play,win_rate\nclass Trends: win\nclass Win: version,rate,created_at\n\nLolGetChampionAnalysis("Ари","MID",Data(Summary([Position("MID",Stats(409814,0.51))]),Trends(Win("16.24",0.51,"'+new Date(now-5000).toISOString()+'"))))';
function api(net=()=>{throw Error('offline')}){
  const store=new Map();let seq=0;
  const env={BUCKET:{get:async k=>store.get(k),put:async(k,v,{onlyIf})=>{
    if(store.get(k)?.etag!==onlyIf.etagMatches)return null;
    const o={etag:String(++seq),json:async()=>JSON.parse(v)};store.set(k,o);return o;
  }}};
  const src=fs.readFileSync(path.join(process.env.LOLROLL_WORKER,'worker.mjs'),'utf8').replace(/^import .*$/m,'').replace('export default {','const worker={');
  return Function('store','env','fetch','BASE','voiceEnabled','voiceKey','snowflake',src+
    '\nreturn {reviewArticle,reviewIndex,reviewPublic,reviewNotify,reviewSample,reviewRequest,reviewRefresh,reviewNotes,env,store}')(
    store,env,net,[{id:'Ahri',name:'Ари',roles:[3]}],()=>true,async()=>'mock',v=>/^[0-9]{18}$/.test(v));
}
test('Riot • режимы, направление, проверка версии, EN',()=>{
  const a=api(),n=a.reviewArticle(article,entry);
  assert.deepEqual(n.champions.map(c=>c.sign),[-1,1]);
  assert.match(n.champions[1].detail,/↓/);
  assert.deepEqual(n.items.map(i=>i.name),['Рукавица']);
  assert.deepEqual(n.items[0].changes,[{label:'Ускорение умений',labelRu:'Ускорение умений',before:'15',after:'20',direction:1}]);
  assert.equal(n.items[0].group,'buff');
  assert.throws(()=>a.reviewArticle(article,{...entry,patch:'27.1'}));
  assert.equal(a.reviewIndex('href="/en-us/news/game-updates/league-of-legends-patch-27-1-notes"','en-us').patch,'27.1');
});
test('Riot • названия навыков, формулы, смешанные изменения и безопасный текст',()=>{
  const mixed='<h2 id="patch-champions">Чемпионы</h2><h3 class="change-title">Герой</h3>'+
    '<h4><img src="portrait.png">Навык [E]</h4>'+
    '<li>Прочность щита: 75/100 + 50% ⇒ 75/90 + 60%</li>'+
    '<li>Урон: 30/50 (+10%) → 30/50 (+12%)</li>'+
    '<li>Эффект: &lt;script&gt; ⇒ неизвестно</li></html>';
  const n=api().reviewArticle(article.split('<h2')[0]+mixed,entry);
  assert.equal(n.champions[0].group,'mixed');
  assert.equal(n.champions[0].sign,0);
  assert.deepEqual(n.champions[0].changes,[
    {ability:'Навык [E]',label:'Прочность щита',labelRu:'Навык [E] · Прочность щита',before:'75/100 + 50%',after:'75/90 + 60%',direction:0},
    {ability:'Навык [E]',label:'Урон',labelRu:'Навык [E] · Урон',before:'30/50 (+10%)',after:'30/50 (+12%)',direction:1}
  ]);
});
test('Riot • десятичные дроби без ведущего нуля, разные разделители и ранги',()=>{
  const en={...entry,lang:'en-us'};
  const html=article.split('<h2')[0]+'<h2 id="patch-champions">Champions</h2>'+
    '<h3 class="change-title">Neeko</h3><li>Attack Speed Ratio: .67 ⇒ .7</li>'+
    '<li>Minimum Root Duration: .7 / .9 / 1.1s ⇒ .9 / 1.1 / 1.3s</li>'+
    '<li>Damage: 0.67 ⇒ .7</li><li>Damage: .7 ⇒ 0.67</li>'+
    '<li>Damage: 1,75/2,25 ⇒ 1,7/2,2</li><li>Damage: 0.70 ⇒ .7</li></html>';
  const [hero]=api().reviewArticle(html,en).champions;
  assert.deepEqual(hero.changes.map(c=>c.direction),[1,1,1,-1,-1]);
  assert.match(hero.detail,/↑ attack speed ratio/);
});
test('Riot • опубликованная русская статья 26.24',{skip:!process.env.LOLROLL_RIOT_2624},()=>{
  const html=fs.readFileSync(process.env.LOLROLL_RIOT_2624,'utf8');
  const n=api().reviewArticle(html,entry);
  assert.equal(n.champions.length,17);
  assert.equal(n.items.length,1);
  const vayne=n.champions.find(c=>c.name==='Вейн');
  assert.equal(vayne.group,'buff');
  assert.match(vayne.changes[0].labelRu,/\[Q\]/);
  assert.match(vayne.changes[0].before,/^75\/85\/95\/105\/115%/);
  assert.match(vayne.changes[0].after,/^85\/95\/105\/115\/125%/);
  assert.equal(n.champions.find(c=>c.name==='Иверн').group,'mixed');
  assert.equal(n.champions.find(c=>c.name==='Леона').group,'nerf');
  assert.deepEqual(n.items[0].changes.map(c=>[c.before,c.after]),[['15','20']]);
});
test('OP.GG • сопоставимость, граница рангов, истечение',()=>{
  const a=api(),r={version:'16.24',role:3,id:'Ahri',play:1500,rate:.52,date:now,at:now};
  const prev={...r,version:'16.23',rate:.49,at:now-day,date:now-day};
  const s={realm:'16.24.1',dd:'16.24.1',riotAt:now,opAt:now,latest:r,notes:{...entry,at:now},rows:{'16.24/Ahri/3':r,'16.23/Ahri/3':prev}};
  assert.equal(a.reviewPublic(s).up[0].delta,3);
  assert.equal(a.reviewPublic(s,now+15*day).waiting,true);
  r.rate=.46;assert.equal(a.reviewPublic(s).down[0].delta,-3);
  prev.play=999;assert.equal(a.reviewPublic(s).pairs,0);prev.play=1500;
  prev.role=2;assert.equal(a.reviewPublic(s).pairs,0);prev.role=3;
  s.notes.patch='27.1';assert.equal(a.reviewPublic(s).version,'17.1');
  assert.equal(a.reviewPublic(s).aligned,false);
  s.realm=s.dd='17.1.1';assert.equal(a.reviewPublic(s).previous,null);
  assert.equal(a.reviewPublic(s).pairs,0);
});
test('Обновление • реальный формат OP.GG, кэш, занятость, отказ авторизации',async()=>{
  let failed=false,calls=0;
  const a=api(async url=>{
    calls++;if(failed)throw Error();
    if(url.endsWith('/game-updates/'))return new Response('href="'+entry.url+'"');
    if(url===entry.url)return new Response(article);
    if(url.endsWith('ru.json'))return Response.json({l:'ru_RU',v:'16.24.1'});
    if(url.endsWith('versions.json'))return Response.json(['16.24.1']);
    return Response.json({id:1,jsonrpc:'2.0',result:{content:[{type:'text',text:raw}]}});
  });
  assert.equal((await a.reviewRequest(new Request('https://example.org/patch',{method:'POST'}))).status,403);
  assert.equal(calls,0);
  await Promise.all([a.reviewRefresh(),a.reviewRefresh()]);
  const key='review/v1',obj=a.store.get(key),s=await obj.json();
  assert.equal(s.latest.play,409814);assert.equal(s.latest.version,'16.24');
  assert.equal(s.failures,0);assert.equal(calls,6);
  assert.equal(s.notes.assetVersion,'16.24.1');
  obj.json=async()=>({...s,next:0});failed=true;
  await a.reviewRefresh();
  const after=await a.store.get(key).json();
  assert.equal(after.failures,1);assert.deepEqual(s.notes,after.notes);
  assert.equal(after.next>now,true);
});
test('Discord • явное включение, защита от дублей и упоминаний, 429',async()=>{
  const channel='123456789012345678',guild='987654321098765432';
  let posts=0;
  const a=api(async(url,init)=>{
    if(!init.method)return Response.json({id:channel,guild_id:guild,type:0});
    const body=JSON.parse(init.body);assert.deepEqual(body.allowed_mentions.parse,[]);
    assert.equal(body.enforce_nonce,true);
    posts++;return posts===1?Response.json({retry_after:90},{status:429}):Response.json({});
  });
  const n={...a.reviewArticle(article,entry),at:now};
  await a.reviewNotify(n);assert.equal(a.store.size,0);
  Object.assign(a.env,{PATCH_ENABLED:'1',PATCH_CHANNEL_ID:channel,PATCH_GUILD_ID:guild});
  await Promise.all([a.reviewNotify(n),a.reviewNotify(n)]);
  await a.reviewNotify(n);assert.equal(posts,1);
  const obj=a.store.get('review/notice/26.24'),s=await obj.json();
  assert.ok(s.next>now);obj.json=async()=>({...s,next:0});
  await a.reviewNotify(n);await a.reviewNotify(n);assert.equal(posts,2);
});
test('27.1 • свежая EN-статья при запаздывании RU и OP.GG, без ложного роста',async()=>{
  const en='https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-27-1-notes/';
  const a=api(async url=>{
    if(url.endsWith('/game-updates/'))return new Response('href="'+(url.includes('en-us')?en:entry.url)+'"');
    if(url===en)return new Response('<h1>Patch 27.1 fixture</h1>"datePublished":"'+
      new Date(now-1000).toISOString()+'"<h2 id="patch-champions">Champions</h2></html>');
    if(url.endsWith('ru.json'))return Response.json({l:'ru_RU',v:'17.1.1'});
    if(url.endsWith('versions.json'))return Response.json(['17.1.1']);
    return Response.json({id:1,jsonrpc:'2.0',result:{content:[{type:'text',text:raw}]}});
  });
  await a.reviewRefresh();
  const d=a.reviewPublic(await a.store.get('review/v1').json());
  assert.equal(d.notes.url,en);assert.equal(d.latest.version,'16.24');
  assert.deepEqual(d.notes.champions,[]);assert.deepEqual(d.notes.items,[]);
  assert.equal(d.aligned,true);assert.equal(d.count,0);assert.equal(d.pairs,0);
  assert.equal(d.notes.assetVersion,'17.1.1');
});
test('Discord • неопределённый исход не порождает повтор',async()=>{
  const channel='123456789012345678',guild='987654321098765432';
  let posts=0;
  const a=api(async(url,init)=>{
    if(!init.method)return Response.json({id:channel,guild_id:guild,type:0});
    posts++;throw Error('timeout');
  });
  const n={...a.reviewArticle(article,entry),at:now};
  Object.assign(a.env,{PATCH_ENABLED:'1',PATCH_CHANNEL_ID:channel,PATCH_GUILD_ID:guild});
  await a.reviewNotify(n);await a.reviewNotify(n);
  assert.equal(posts,1);assert.equal((await a.store.get('review/notice/26.24').json()).pending,true);
});

test('Riot • прежняя версия не теряет подтверждённые числа при неполном обновлении HTML',async()=>{
  const a=api(async url=>{
    if(url===entry.url)return new Response(article.replace('43 ⇒ 38','текст без чисел'));
    return new Response('href="/ru-ru/news/game-updates/league-of-legends-patch-26-24-notes/"');
  });
  const old=a.reviewArticle(article,entry);
  assert.equal((await a.reviewNotes()).champions.length,old.champions.length);
  await assert.rejects(a.reviewNotes(old),/notes/);
});
