const test=require('node:test');
const assert=require('node:assert/strict');
const isolated=require('./worker.cjs');
const dir=process.env.LOLROLL_WORKER;
const scenario=dir?test:test.skip;
function setup(t,cards){
  let count=0,time=Date.now(),mode='sse',runeFiles=0;
  class Clock extends Date{static now(){return time}}
  const files=new Map();
  if(cards)files.set('catalog/riot-op-default-default-all-v1',{json:async()=>({cards,patch:'16.24.1'})});
  const worker=isolated(dir,{changes:[],version:'0'},'temporary',Clock,undefined,undefined,files);
  t.mock.method(global,'fetch',async(url,options)=>{
    if(mode==='badRunes'&&url.endsWith('runesReforged.json')){
      runeFiles++;
      return Response.json([{id:1,name:'Tree',slots:null},{id:2,name:'Branch',slots:[null,{runes:[null]},{runes:{}}]}]);
    }
    count++;
    assert.equal(url,'https://mcp-api.op.gg/mcp');
    const args=JSON.parse(options.body).params.arguments;
    assert.equal(args.champion,'AHRI');
    assert.equal(args.position,'mid');
    assert.equal(args.tier,'emerald_plus');
    const date=new Date(time).toISOString();
    let text=`class LolGetChampionAnalysis: champion,position,data
class Data: weak_counters,synergies,trends
class WeakCounter: champion_id,champion_name,play,my_win_rate,counter_win_rate
class Synergies: jungle
class Jungle: synergy_champion_id,synergy_champion_name,play,win,win_rate
class Trends: win
class Win: version,created_at

LolGetChampionAnalysis("Ари","MID",Data([WeakCounter(800,"Мэл",4864,0.48,0.52),WeakCounter(50,"Свейн",101,0.48,0.52)],Synergies([Jungle(950,"Наафири",2521,1363,0.54)]),Trends(Win("16.24","${date}"))))`;
    if(mode==='wrongNumbers'){
      text=text.replace('[WeakCounter(800','[WeakCounter(950,"Мэл",500,0.4,0.6),WeakCounter(800')
        .replace('[Jungle(950','[Jungle(800,"Наафири",500,300,0.6),Jungle(950');
    }
    if(mode==='build'||mode==='badRunes'){
      assert(args.desired_output_fields.includes('data.summary.positions[].stats.{play,win_rate,pick_rate,ban_rate}'));
      text=text.replace('class Data: weak_counters','class Summary: positions\nclass Position: name,stats\nclass Stats: play,win_rate\nclass CoreItems: ids,ids_names,play,win,pick_rate\nclass Skills: order,play,win\nclass Data: summary,core_items,skills,weak_counters')
        .replace('Data([WeakCounter','Data(Summary([Position("TOP",Stats(500,0.3)),Position("MID",Stats(9400,0.51))]),CoreItems([1234],["Тест"],300,165,0.4),Skills(["W","Q","E"],350,180),[WeakCounter');
      if(mode==='badRunes')text=text
        .replace('class Data: summary','class Runes: primary_page_name,primary_rune_names,secondary_page_name,secondary_rune_names,play,win\nclass Data: runes,summary')
        .replace('Data(Summary(', 'Data(Runes("Tree",["One"],"Branch",["Two"],600,312),Summary(');
    }
    if(mode==='invalid')text+=';bad()';
    if(mode==='wrong')text=text.replace('"MID"','"TOP"');
    if(mode==='empty')text=text.replace('4864','8').replace('0.54','1.54');
    if(mode==='oversize')text='x'.repeat(33000);
    if(mode==='offline')throw Error('offline');
    const rpc=JSON.stringify({jsonrpc:'2.0',id:1,result:{content:[{type:'text',text}]}});
    return mode==='sse'?new Response('event: message\r\ndata: '+rpc+'\r\n\r\n',{headers:{'content-type':'text/event-stream'}}):new Response(rpc);
  });
  const call=(query='id=Ahri&role=3')=>worker.fetch(new Request('https://test.invalid/matchups?'+query));
  return {call,count:()=>count,runeFiles:()=>runeFiles,advance:()=>time+=1800001,set:value=>mode=value};
}
scenario('MCP compact data, role, SSE, cache, deduplication and JSON refresh',async t=>{
  const api=setup(t);
  const responses=await Promise.all([api.call(),api.call(),api.call()]);
  for(const response of responses){
    const data=await response.json();
    assert.deepEqual(data.counters,[{id:'Mel',games:4864,percent:52}]);
    assert.deepEqual(data.allies,[{id:'Naafiri',games:2521,percent:54}]);
    assert.equal(data.allyRole,2);
  }
  await api.call();assert.equal(api.count(),1);
  api.advance();api.set('json');
  assert.equal((await api.call()).status,200);assert.equal(api.count(),2);
});
scenario('custom champion, bad role, invalid response, no coverage, throttling',async t=>{
  const api=setup(t);
  for(const query of ['id=user-custom&role=1','id=Ahri&role=6'])assert.equal((await api.call(query)).status,400);
  assert.equal(api.count(),0);
  for(const mode of ['invalid','wrong','oversize','offline']){
    api.set(mode);assert.equal((await api.call()).status,503);
  }
  api.set('empty');
  const data=await (await api.call()).json();
  assert.deepEqual(data.counters,[]);assert.deepEqual(data.allies,[]);
  api.advance();api.set('offline');
  for(let i=0;i<30;i++)assert.equal((await api.call()).status,503);
  assert.equal((await api.call()).status,429);
});
scenario('position-specific totals differ from the build sample',async t=>{
  const api=setup(t);api.set('build');
  const data=await (await api.call()).json();
  assert.equal(data.build.games,9400);
  assert.equal(data.build.percent,51);
  assert.equal(data.build.corePercent,55);
  assert.equal(data.build.coreGames,300);
  assert.deepEqual(data.build.first,['W','Q','E']);
  assert.equal(api.count(),1);
});

scenario('guide rows with mismatched Riot IDs do not displace the correct counter and ally',async t=>{
  const api=setup(t,[{id:'Ahri',name:'Ари',riotId:'103'},{id:'Mel',name:'Мэл',riotId:'800'},
    {id:'Naafiri',name:'Наафири',riotId:'950'}]);
  api.set('wrongNumbers');
  const data=await (await api.call()).json();
  assert.deepEqual(data.counters,[{id:'Mel',games:4864,percent:52}]);
  assert.deepEqual(data.allies,[{id:'Naafiri',games:2521,percent:54}]);
});

scenario('guide survives malformed Riot rune slots and nested rune arrays',async t=>{
  const api=setup(t);api.set('badRunes');
  const response=await api.call();
  assert.ok(api.runeFiles()>0);
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.build.runes,undefined);
  assert.equal(data.build.games,9400);
  assert.equal(data.build.corePercent,55);
  assert.deepEqual(data.build.first,['W','Q','E']);
  assert.deepEqual(data.counters,[{id:'Mel',games:4864,percent:52}]);
  assert.deepEqual(data.allies,[{id:'Naafiri',games:2521,percent:54}]);
});

scenario('role rates, distinct orders, measured late items, runes and supported combos',()=>{
  const fs=require('node:fs'),path=require('node:path');
  const src=fs.readFileSync(path.join(dir,'worker.mjs'),'utf8');
  const build=new Function(src.slice(src.indexOf('function opBuild('),src.indexOf('function opStats('))+';return opBuild')();
  const stats={play:1500,win_rate:.51,pick_rate:.08,ban_rate:0};
  const item=(id,play)=>({ids:[id],ids_names:['Item'],play,win:10});
  const data={summary:{positions:[{name:'MID',stats}]},
    fourth_items:[item(1,450),item(1,250),item(2,240),item(3,120)],
    fifth_items:[item(4,199)],
    skills:{order:['W','Q','E','Q'],play:80,win:41},
    skill_masteries:{builds:[{order:['W','Q','E','Q'],play:80,win:41},{order:['Q','W','E'],play:60,win:40},{order:['E','Q','?'],play:61,win:20}]},
    skill_combos:[{name:'E+Q + AA'},{name:'Q + OLD_ITEM'},{name:'E + Q + A'}],
    runes:{primary_page_name:'A',primary_rune_names:['B'],secondary_page_name:'C',secondary_rune_names:['D'],win:304,play:600,pick_rate:.37}};
  const out=build(data,'MID');
  assert.equal(out.pickPercent,8);assert.equal(out.banPercent,0);
  assert.deepEqual(out.runeStats,{games:600,percent:50.7,pick:37});
  assert.deepEqual(out.combos,['E → Q → A']);
  assert.deepEqual(out.orders.map(x=>x.games),[80,60]);
  assert.deepEqual(out.options.map(x=>[x.slot,...x.choices.map(o=>o.id)]),[[4,1,2]]);
  stats.pick_rate=1.5;stats.ban_rate=null;
  assert.equal(build(data,'MID').pickPercent,undefined);
  assert.equal(build(data,'MID').banPercent,undefined);
  assert.equal(build(data,'TOP'),null);
});

scenario('lane guide uses only the exact opponent and role, coalesces, expires and limits payloads',async t=>{
  let time=Date.now(),calls=0,mode='ok';
  class Clock extends Date{static now(){return time}}
  const worker=isolated(dir,{changes:[],version:'0'},'temporary',Clock);
  let translated=0;
  const api=(role=3,other='Zed')=>worker.fetch(new Request('https://test.invalid/matchups?id=Ahri&role='+role+'&opponent='+other));
  t.mock.method(global,'fetch',async(url,options)=>{
    if(String(url).startsWith('https://api.mymemory.translated.net/get?')){
      translated++;
      const params=new URL(url).searchParams;
      assert.equal(params.get('langpair'),'en|ru');
      assert.ok(Buffer.byteLength(params.get('q'))<=500);
      if(mode==='blocked')return new Response('',{status:403});
      if(mode==='quota')return Response.json({responseStatus:429,responseData:{translatedText:'MYMEMORY WARNING'}});
      return Response.json({responseStatus:200,responseData:{translatedText:'Сохраните E до выхода Зеда из R и используйте QSS.'}});
    }
    const {name,arguments:args}=JSON.parse(options.body).params;
    calls++;
    assert.equal(name,'lol_get_lane_matchup_guide');
    assert.equal(args.opponent_champion,'ZED');
    assert.equal(args.my_champion,'AHRI');
    const data={opponent_champion_tip:mode==='bad'?'<b>Fake Q example with broken markup</b>':mode==='missing'?'Try to play carefully and farm.':['blocked','quota'].includes(mode)?'Use Q to interrupt the enemy dash.':'Hold Charm [E] until Zed reappears after Death Mark (R) with QSS.',summary:{id:103,positions:[{name:'MID',stats:{play:50000,win_rate:.55}}]},
      counters:[{champion_name:'Мэл',champion_id:800,win:480,play:1000}],
      trends:{win:[{version:mode==='patch'?'17.1':'16.24'}]},core_items:[{ids:[3006],ids_names:['Тест'],play:300,win:160,pick_rate:.2}],
      unused:'x'.repeat(mode==='big'?200000:38000)};
    if(mode!=='missing')data.counters.push({champion_name:'Зед',champion_id:238,play:900,win:mode==='bad'?901:416});
    const text=JSON.stringify({lang:'ru_RU',position:args.position,my_champion:'Ари',opponent_champion:mode==='wrong'?'Мэл':'Зед',data});
    return Response.json({jsonrpc:'2.0',id:1,result:{content:[{type:'text',text}]}});
  });
  assert.equal((await api(3,'Ahri')).status,400);
  assert.equal((await api(3,'user-custom')).status,400);
  assert.equal(calls,0);
  const [a,b]=await Promise.all([api(),api()]);
  const report=await a.json();
  assert.deepEqual(report,await b.json());
  assert.equal(report.laneTip.machine,true);assert.match(report.laneTip.text,/QSS/);assert.equal(translated,1);
  assert.equal(report.games,900);assert.equal(report.wins,416);assert.equal(report.core.games,300);
  assert.equal(report.guidePatch,'16.24');assert.equal(report.runes,undefined);
  await api();assert.equal(calls,1);
  mode='missing';const missing=await (await api(1)).json();assert.equal(missing.games,undefined);assert.equal(missing.laneTip,undefined);assert.equal(calls,2);
  time+=1800001;
  mode='patch';assert.equal((await (await api()).json()).guidePatch,'17.1');assert.equal(translated,1);
  mode='quota';const pending=await (await api(2)).json();
  assert.equal(pending.laneTip.pending,true);assert.equal(pending.games,900);
  assert.equal(pending.laneTip.text,undefined);assert.equal(translated,2);
  await api(2);assert.equal(translated,2);
  time+=1800001;
  time+=3600001;mode='blocked';
  const fallback=(await (await api(2)).json()).laneTip;
  assert.match(fallback.client,/^[a-f0-9]{64}$/);
  assert.equal(fallback.retryAt,0);
  const mismatch=await worker.fetch(new Request('https://test.invalid/matchups?id=Ahri&role=2&opponent=Zed&grant='+'0'.repeat(64)));
  assert.equal((await mismatch.json()).allowed,false);
  const grant=()=>worker.fetch(new Request('https://test.invalid/matchups?id=Ahri&role=2&opponent=Zed&grant='+fallback.client)).then(r=>r.json());
  assert.equal((await Promise.all([grant(),grant()])).filter(x=>x.allowed).length,1);
  for(mode of ['big','wrong'])assert.equal((await api()).status,503);
  mode='bad';const invalid=await (await api()).json();assert.equal(invalid.games,undefined);assert.equal(invalid.laneTip,undefined);
});

scenario('translation reservations share 5000 characters and expire after a rolling day',async()=>{
  const fs=require('node:fs'),path=require('node:path');
  const src=fs.readFileSync(path.join(dir,'worker.mjs'),'utf8').replace(/^import .*$/m,'').replace('export default {','const worker={');
  let now=Date.now(),record,version=0;
  const env={BUCKET:{get:async()=>record,put:async(k,v,{onlyIf})=>{
    if(onlyIf.etagMatches!==record?.etag)return null;
    return record={etag:String(++version),json:async()=>JSON.parse(v)};
  }}};
  const reserve=new Function('env','Date',src+';return reserveTip')(env,{now:()=>now});
  assert.equal(await reserve('first',2400),0);
  assert.equal(await reserve('second',2400),0);
  const last=await Promise.all([reserve('third',200),reserve('fourth',200)]);
  assert.deepEqual(last.sort((a,b)=>a-b),[0,now+86400000]);
  now+=86400000;
  assert.equal(await reserve('next',2400),0);
});
