const test=require('node:test');
const assert=require('node:assert/strict');
const isolated=require('./worker.cjs');
const dir=process.env.LOLROLL_WORKER;
const scenario=dir?test:test.skip;
function setup(t){
  let count=0,time=Date.now(),mode='sse';
  class Clock extends Date{static now(){return time}}
  const worker=isolated(dir,{changes:[],version:'0'},'temporary',Clock);
  t.mock.method(global,'fetch',async(url,options)=>{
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
    if(mode==='build'){
      assert(args.desired_output_fields.includes('data.summary.positions[].stats.{play,win_rate}'));
      text=text.replace('class Data: weak_counters','class Summary: positions\nclass Position: name,stats\nclass Stats: play,win_rate\nclass CoreItems: ids,ids_names,play,win,pick_rate\nclass Skills: order,play,win\nclass Data: summary,core_items,skills,weak_counters')
        .replace('Data([WeakCounter','Data(Summary([Position("TOP",Stats(500,0.3)),Position("MID",Stats(9400,0.51))]),CoreItems([1234],["Тест"],300,165,0.4),Skills(["W","Q","E"],350,180),[WeakCounter');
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
  return {call,count:()=>count,advance:()=>time+=1800001,set:value=>mode=value};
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
