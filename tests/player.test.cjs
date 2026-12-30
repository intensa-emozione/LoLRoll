const test=require('node:test');
const assert=require('node:assert/strict');
const isolated=require('./worker.cjs');
const dir=process.env.LOLROLL_WORKER,run=dir?test:test.skip;
const id='Tester#123',at='2026-04-04T10:00:00Z';
function fixture(t){
  let now=Date.parse(at),mode='ok';
  const calls=[];
  class Clock extends Date{static now(){return now}}
  const worker=isolated(dir,{version:'0',changes:[]},'example',Clock);
  const post=(type,more={})=>worker.fetch(new Request('https://host.test/player',{method:'POST',
    body:JSON.stringify({id,region:'RU',mode:type,...more})}));
  const sales=()=>worker.fetch(new Request('https://host.test/sales'));
  t.mock.method(global,'fetch',async(url,options)=>{
    assert.equal(url,'https://mcp-api.op.gg/mcp');
    const {name,arguments:args}=JSON.parse(options.body).params;
    calls.push(name);
    if(mode==='error')throw Error('offline');
    const summoner={game_name:mode==='wrong'?'Other':'Tester',tagline:'123',level:50,puuid:'never-return'};
    if(mode==='wrongRegion')summoner.region='EUW';
    if(mode==='sameRegion')summoner.region='ru';
    let text;
    if(name==='lol_list_discounted_skins'){
      assert(!('region' in args));assert.equal(args.lang,'ru_RU');
      const sale={currency:'RP',champion_id:2,skin_id:2002,skin_name:'Образ',champion_name:'Олаф',cost:900,discount_rate:.4,
        started_at:at,ended_at:new Date(Date.parse(at)+60000).toISOString()};
      text=JSON.stringify({data:[sale,{...sale,currency:'USD'},{...sale,skin_id:3001},{...sale,discount_rate:1}]});
    }else{
      assert.equal(args.region,'RU');
      if(name==='lol_get_summoner_profile'){
        text='class LolGetSummonerProfile: data\nclass Data: summoner\nclass Summoner: game_name,tagline,level,region,league_stats\nclass LeagueStat: game_type,tier_info,win,lose\nclass TierInfo: tier,division,lp\n\nLolGetSummonerProfile(Data(Summoner("'+summoner.game_name+'","123",50,null,[LeagueStat("SOLORANKED",TierInfo("GOLD",3,0),12,8)])))';
      }else if(name==='lol_list_summoner_matches'){
        assert.equal(args.limit,20);
        text=JSON.stringify({data:{game_history:[{id:'RU_100',created_at:at,teams:[{key:'RED',game_stat:{champion_kill:19}},{key:'BLUE',game_stat:{champion_kill:11}}],participants:[{summoner,champion_name:'Ари',team_key:'BLUE',stats:{minion_kill:78,neutral_minion_kill:12,kill:0,result:'WIN'}}]}]}});
      }else{
        assert.equal(args.game_id,'RU_100');assert.equal(args.focus_riot_id,id);
        text=JSON.stringify({data:{game_detail:{id:'RU_100',teams:[{participants:[
          {champion_name:'Ари',is_target:true,stats:{gold_earned:9000}},
          {champion_name:'Зед',is_target:mode==='duplicate',stats:{gold_earned:8000}}]}]}}});
      }
    }
    return Response.json({jsonrpc:'2.0',id:1,result:{content:[{type:'text',text}]}});
  });
  return {calls,post,sales,set:m=>mode=m,advance:ms=>now+=ms};
}
run('player identity, concurrent requests, no private IDs and bound match detail',async t=>{
  const {post,calls,set,advance}=fixture(t);
  for(const body of [{id:'invalid'},{region:'XX'},{id:'A?B#123'}])assert.equal((await post('profile',body)).status,400);
  assert.equal(calls.length,0);
  const ranks=await Promise.all([post('profile'),post('profile')]);
  assert.equal(calls.length,1);
  assert.equal((await ranks[0].json()).ranks[0].lp,0);
  const history=await (await post('matches')).json();
  assert.equal(history.games[0].kills,0);assert.equal(history.games[0].teamKills,11);assert.equal(history.games[0].cs,90);assert.equal(history.checked,Date.parse(at));
  assert.doesNotMatch(JSON.stringify(history),/puuid|never-return|RU_100|Tester/);
  assert.equal((await post('detail',{at:'2026-04-03T10:00:00Z'})).status,404);
  assert.equal(calls.length,2);
  assert.equal((await (await post('detail',{at})).json()).gold,9000);
  advance(181000);set('error');
  assert.equal((await post('matches')).status,503);
  assert.equal((await (await post('detail',{at})).json()).gold,9000);
  for(const other of [{region:'EUW'},{id:'Another#123'}])assert.equal((await post('detail',{at,...other})).status,503);
  advance(430000);set('duplicate');assert.equal((await post('detail',{at})).status,503);
  set('wrong');assert.equal((await post('profile')).status,503);
});
run('history and detail reject an explicit region mismatch for the same Riot ID',async t=>{
  const f=fixture(t);
  f.set('wrongRegion');
  assert.equal((await f.post('matches')).status,503);
  assert.equal((await f.post('detail',{at})).status,503);
  assert(!f.calls.includes('lol_get_summoner_game_detail'));
  f.set('sameRegion');
  assert.equal((await f.post('matches')).status,200);
  assert.equal((await f.post('detail',{at})).status,200);
});
run('sales are active only, RP only, shared cache does not extend an expired deal',async t=>{
  const f=fixture(t);
  const data=await (await f.sales()).json();
  assert.equal(data.scope,'unspecified');
  assert.equal(data.items.length,1);assert.equal(data.items[0].skin,2);
  f.advance(61000);assert.deepEqual((await (await f.sales()).json()).items,[]);
  assert.equal(f.calls.length,1);
  f.advance(1800000);f.set('error');assert.equal((await f.sales()).status,503);
});
run('player API throttles uncached searches',async t=>{
  const f=fixture(t);f.set('error');
  for(let i=0;i<36;i++)assert.equal((await f.post('profile')).status,503);
  assert.equal((await f.post('profile')).status,429);
});
