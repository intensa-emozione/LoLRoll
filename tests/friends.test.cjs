const test=require('node:test');
const assert=require('node:assert/strict');
const isolated=require('./worker.cjs');

const dir=process.env.LOLROLL_WORKER,run=dir?test:test.skip;
const hour=3600000,day=24*hour,now=Date.parse('2026-12-30T12:00:00Z');
const players=['Alpha','Beta','Gamma','Delta','Epsilon'].map((name,i)=>({id:name+'#123',region:i===3?'EUW':'RU'}));
const game=(id,side='BLUE',result='WIN',age=day,queue='SOLORANKED')=>({id,side,result,age,queue});
const first=[
  game('g1'),game('g2','RED','LOSE'),game('g3'),game('enemy'),game('unclear',null),
  game('aram','BLUE','WIN',day,'ARAM'),game('old','BLUE','WIN',31*day),
  game('remake','BLUE','REMAKE'),game('differentTime'),game('contradiction'),game('duplicate'),game('duplicate')
];
const second=[
  game('g1'),game('g2','RED','LOSE'),game('g3'),game('enemy','RED','LOSE'),game('unclear'),
  game('aram','BLUE','WIN',day,'ARAM'),game('old','BLUE','WIN',31*day),
  game('remake','BLUE','REMAKE'),game('differentTime','BLUE','WIN',day+hour),game('contradiction','BLUE','LOSE'),
  game('duplicate')
];
function fixture(t,initial=new Map([['Alpha',first],['Beta',second],['Gamma',[game('g1'),game('g3'),game('enemy')]],
  ['Delta',[game('g1')]],['Epsilon',[]]])){
  let time=now;
  const calls=[],fail=new Map(),files=new Map();
  class Clock extends Date{static now(){return time}}
  const worker=isolated(dir,{version:'0',changes:[]},'example',Clock,undefined,undefined,files);
  const post=(body={},request={})=>worker.fetch(new Request('https://host.test/friends/stats',{method:'POST',
    body:JSON.stringify({players:players.slice(0,2),queue:'SOLORANKED',days:30,optIn:true,...body}),...request}));
  t.mock.method(global,'fetch',async(url,options)=>{
    assert.equal(url,'https://mcp-api.op.gg/mcp');
    const rpc=JSON.parse(options.body).params,args=rpc.arguments;
    assert.equal(rpc.name,'lol_list_summoner_matches');
    assert.equal(args.limit,20);
    assert(!JSON.stringify(args).includes('puuid'));
    assert(!JSON.stringify(args).includes('focus_riot_id'));
    const name=args.game_name;
    calls.push(name);
    if(fail.get(name)===429)return new Response(null,{status:429,headers:{'Retry-After':'120'}});
    if(fail.get(name)===503)throw Error('offline');
    const makePlayer=g=>({summoner:{game_name:fail.get(name)==='identity'?'Unknown':name,tagline:args.tag_line,
      puuid:'hidden-puuid'},team_key:g.side,stats:{kill:4,death:2,assist:2,result:g.result}});
    const rows=(initial.get(name)||[]).map(g=>({id:g.id,created_at:new Date(now-g.age).toISOString(),
      game_type:g.queue,participants:[makePlayer(g)],teams:[{key:'RED'},{key:'BLUE'}]}));
    let text=JSON.stringify({data:{game_history:rows}});
    if(name==='Delta')text=[
      'class LolListSummonerMatches: data','class Data: game_history',
      'class GameHistory: id,created_at,game_type,participants,teams','class Participant: summoner,team_key,stats',
      'class Summoner: game_name,tagline','class Stats: kill,death,assist,result','class Team: key','',
      'LolListSummonerMatches(Data([GameHistory("g1","'+rows[0].created_at+'","SOLORANKED",'+
        '[Participant(Summoner("Delta","123"),"BLUE",Stats(4,2,2,"WIN"))],[Team("RED"),Team("BLUE")])]))'
    ].join('\n');
    return Response.json({jsonrpc:'2.0',id:1,result:{content:[{type:'text',text}]}});
  });
  return {post,calls,fail,files,advance:ms=>time+=ms};
}
run('exact IDs and team sides, duplicate and conflict rejection, and no response identifiers',async t=>{
  const f=fixture(t);
  const response=await f.post({players:players.slice(0,4)});
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'no-store');
  const raw=await response.text();
  assert.doesNotMatch(raw,/Alpha|Beta|Delta|puuid|distinctMatch|g1|EUW|BLUE|RED/);
  const {individual,joint}=JSON.parse(raw);
  assert.deepEqual(individual.map(r=>[r.sample,r.wins,r.losses,r.kda,r.discarded]),
    [[8,6,1,3,2],[9,5,3,3,0],[3,3,0,3,0],[1,1,0,3,0]]);
  assert.deepEqual(joint.pairs,[
    {members:[0,2],wins:3,games:3},{members:[0,1],wins:2,games:3},{members:[1,2],wins:2,games:2}
  ]);
  assert.deepEqual(joint.lineups,[{members:[0,1,2],wins:2,games:2}]);
  assert.equal(joint.overlap,8);
  assert.equal(joint.unverified,3);
  assert.deepEqual([...f.files.keys()],['changes.json']);
});
run('queue and date filters apply after cache, including same-region canonical queue aliases',async t=>{
  const f=fixture(t,new Map([['Alpha',[game('rank','BLUE','WIN',day,'RANKED_SOLO_5x5'),...first]],
    ['Beta',[game('rank'),...second]]]));
  const [aram,rank]=await Promise.all([f.post({queue:'ARAM',days:7}),f.post()]);
  assert.equal(aram.status,200);
  assert.deepEqual((await aram.json()).joint.pairs,[{members:[0,1],wins:1,games:1}]);
  const ranked=await rank.json();
  assert.equal(ranked.joint.pairs[0].games,4);
  const wide=await (await f.post({days:0})).json();
  assert.equal(wide.since,null);
  assert.equal(wide.joint.pairs[0].games,5);
  assert.equal(f.calls.length,2);
  assert.equal(ranked.individual[0].checked,now);
  f.advance(180001);
  assert.equal((await f.post()).status,200);
  assert.equal(f.calls.length,4);
});
run('consent, bounded body, region and duplicate validation precede upstream reads',async t=>{
  const f=fixture(t);
  for(const body of [{optIn:false},{days:8},{queue:'other'},{players:[]},{players:[...players,players[0]]},
    {players:[players[0],{...players[0],id:'alpha#123'}]},{players:[players[0],{...players[1],region:'XX'}]},
    {players:[players[0],{...players[1],id:' Beta #123'}]},{anything:'й'.repeat(2048)}]){
    assert.equal((await f.post(body)).status,400);
  }
  assert.equal((await f.post({}, {body:'{' })).status,400);
  assert.equal(f.calls.length,0);
});
run('partial and empty histories remain usable, 429 honors upstream retry, failures are not cached',async t=>{
  const f=fixture(t);
  f.fail.set('Beta',429);
  const firstResult=await (await f.post({players:[players[0],players[1],players[4]]})).json();
  assert.equal(firstResult.individual[1].error,'busy');
  assert.equal(firstResult.individual[2].sample,0);
  assert.equal(firstResult.joint.pairs.length,0);
  assert.equal(f.calls.length,3);
  assert.equal((await f.post({players:[players[1],players[2]]})).status,429);
  assert.equal(f.calls.length,3);
  f.advance(119999);
  assert.equal((await f.post({players:[players[1],players[2]]})).status,429);
  f.advance(1);
  f.fail.delete('Beta');
  f.fail.set('Gamma','identity');
  assert.equal((await (await f.post({players:[players[1],players[2]]})).json()).individual[1].error,'unavailable');
  f.fail.delete('Gamma');
  const recovered=await (await f.post({players:[players[1],players[2]]})).json();
  assert.deepEqual(recovered.joint.pairs,[{members:[0,1],wins:2,games:2}]);
});
run('friends cap is fifteen uncached reads per minute and never counts missing teams',async t=>{
  const f=fixture(t,new Map([['Alpha',[game('g1',null)]],['Beta',[game('g1',null)]]]));
  const {joint}=await (await f.post()).json();
  assert.equal(joint.overlap,1);
  assert.equal(joint.unverified,1);
  assert.deepEqual(joint.pairs,[]);
  for(let i=0;i<14;i++){
    const response=await f.post({players:[players[0],{id:'Tester'+i+'#123',region:'RU'}]});
    const result=await response.json();
    assert.equal(result.individual[1].error,i===13?'busy':undefined);
  }
  assert.equal(f.calls.length,15);
});
run('each verified subset of a five-friend team is counted once',async t=>{
  const roster=players.map(p=>({...p,region:'RU'}));
  const history=new Map(roster.map(p=>[p.id.split('#')[0],[game('g1')]]));
  const f=fixture(t,history);
  const {joint}=await (await f.post({players:roster})).json();
  assert.equal(joint.pairs.length,10);
  assert.equal(joint.lineups.length,16);
  assert(joint.lineups.some(g=>g.members.length===5&&g.games===1&&g.wins===1));
  assert(joint.lineups.every(g=>g.games===1));
});
