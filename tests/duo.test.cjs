const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const dir=process.env.LOLROLL_WORKER;
const check=dir?test:test.skip;
function fixture(size=13){
  const src=fs.readFileSync(path.join(dir,'worker.mjs'),'utf8').replace(/^import .*$/m,'').replace('export default {','const worker={');
  let now=Date.now(),version=0,active=0;
  class Clock extends Date{static now(){return now}}
  const files=new Map();
  const env={BUCKET:{get:async k=>files.get(k),put:async(k,v,{onlyIf})=>{
    if(files.get(k)?.etag!==onlyIf.etagMatches)return null;
    const obj={etag:String(++version),json:async()=>JSON.parse(v)};files.set(k,obj);return obj;
  }}};
  const cards=[...'ABCDEFGHIJKLMNOPQRSTUV'].map((name,i)=>({name,id:name,riotId:String(i+1)}));
  const stats=Object.fromEntries(cards.slice(0,size).map(c=>[c.id,{4:[1000,2000]}]));
  const catalog={cards,stats,patch:'16.24.1'};
  const f={calls:[],peak:0,patch:'16.24',advance:ms=>now+=ms,catalog,files};
  const net=async(url,opt)=>{
    const args=JSON.parse(opt.body).params.arguments;
    assert.deepEqual([args.game_mode,args.tier,args.position],['ranked','emerald_plus','adc']);
    f.calls.push(args.champion);f.peak=Math.max(f.peak,++active);
    await Promise.resolve();active--;
    if(f.fail===args.champion)throw Error('offline');
    const pairs=f.empty?[[100,50]]:[[50,26],[100,51],[49,49],[501,255],[500,260],[400,220],[300,160],[200,110],[2000,1100]];
    const rows=pairs.map(([n,w],i)=>'Support('+(14+i)+',"'+cards[13+i].name+'",'+[n,w,(w/n).toFixed(2)]+')');
    rows.push(rows[0]);
    const text=`class LolGetChampionAnalysis: champion,position,data
class Data: synergies,trends
class Synergies: support
class Support: synergy_champion_id,synergy_champion_name,play,win,win_rate
class Trends: win
class Win: version,created_at

LolGetChampionAnalysis("${args.champion}","ADC",Data(Synergies([${rows}]),Trends(Win("${f.patch}","${new Date(now).toISOString()}"))))`;
    return Response.json({jsonrpc:'2.0',id:1,result:{content:[{type:'text',text:f.modify?f.modify(text):text}]}});
  };
  f.restart=()=>{f.get=new Function('env','Date','fetch','catalog',src+
    ';return async ctx=>{memoryCatalog={until:Date.now()+1000,data:catalog};return duoResponse(ctx)}')(env,Clock,net,catalog)};
  f.restart();
  f.read=async()=> (await f.get()).json();
  return f;
}
check('Duo: background lease, all ADC, exact thresholds, dedup and cached complete response',async()=>{
  const f=fixture(),jobs=[],ctx={waitUntil:p=>jobs.push(p)};
  const cold=await Promise.all([f.get(ctx),f.get(ctx)]);
  assert(cold.every(r=>r.status===202));
  await Promise.all(jobs);
  assert.equal(f.calls.length,12);assert.equal(f.peak,4);
  const partial=await (await f.get(ctx)).json();
  assert(partial.partial);assert.equal(partial.rows.length,12*7);
  await Promise.all(jobs);
  const data=await f.read();
  assert.equal(f.calls.length,13);assert(!data.archive&&!data.partial);
  assert.equal(data.rows.length,13*7);
  assert.equal(new Set(data.rows.map(r=>r.adc+r.support)).size,91);
  assert(data.rows.some(r=>r.games===50&&r.lowSample));
  assert(data.rows.some(r=>r.games===100&&r.wins===51));
  assert(data.rows.every(r=>r.lowSample===(r.games<500)&&r.games>=50&&r.wins/r.games>=.51));
  assert.deepEqual(await f.read(),data);assert.equal(f.calls.length,13);
});
check('Duo: retry only failed ADC, archive on patch mismatch, replace with real zero',async()=>{
  const f=fixture(4);
  f.fail='B';
  const partial=await f.read();
  assert(partial.partial);assert.equal(partial.rows.length,21);
  f.fail=null;await f.read();assert.equal(f.calls.length,4);
  f.advance(120001);
  const good=await f.read();assert.equal(good.rows.length,28);assert.equal(f.calls.join(''),'ABCDB');
  f.catalog.patch='16.25.1';
  const old=await f.read();
  assert(old.archive);assert.equal(old.patch,'16.24');assert.deepEqual(old.rows,good.rows);
  f.advance(120001);f.patch='16.25';f.empty=true;
  const zero=await f.read();
  assert.equal(zero.patch,'16.25');assert(!zero.archive&&!zero.partial);assert.deepEqual(zero.rows,[]);
});
check('Duo: malformed identity, lane or missing list cannot replace a complete snapshot',async()=>{
  for(const modify of [s=>s.replace('Support(14','Support(15'),s=>s.replace('"ADC"','"MID"'),s=>s.replace(': support',': jungle')]){
    const f=fixture(1),good=await f.read();
    f.advance(21600001);f.modify=modify;
    const old=await f.read();
    assert(old.archive);assert.deepEqual(old.rows,good.rows);
  }
});
check('Duo: an archived lane catalog does not delay a healthy replacement',async()=>{
  const f=fixture(1),good=await f.read();
  f.catalog.patch='16.25.1';
  f.catalog.statsAt=good.at;
  f.patch='16.25';
  const archive=await f.read();
  assert(archive.archive);
  assert.deepEqual(archive.rows,good.rows);
  assert.equal(f.calls.length,1);
  delete f.catalog.statsAt;
  const recovered=await f.read();
  assert.equal(recovered.patch,'16.25');
  assert(!recovered.archive&&!recovered.partial);
  assert.equal(f.calls.length,2);
});
check('Duo: migration never presents legacy top as complete or keeps weak pairs',async()=>{
  const f=fixture(1);
  const old={patch:'16.24',at:Date.now(),rows:[{adc:'A',support:'N',games:1000,wins:510},
    {adc:'A',support:'O',games:1000,wins:509}]};
  f.files.set('duo/ranked-emerald-v1',{json:async()=>old});
  const jobs=[];
  const data=await (await f.get({waitUntil:p=>jobs.push(p)})).json();
  assert(data.archive&&data.partial);assert.equal(data.rows.length,1);
  await Promise.all(jobs);
  const fresh=await f.read();
  assert(!fresh.archive&&!fresh.partial);assert.equal(fresh.rows.length,7);
});

check('Duo: restart keeps completed rows and resumes only missing ADCs after the persisted delay',async()=>{
  const f=fixture(13);
  await f.read();
  f.restart();
  const first=await f.read();
  assert.equal(f.calls.length,13);
  assert.equal(first.rows.length,91);
  f.advance(21600001);f.fail='B';
  const stale=await f.read();
  assert(stale.archive);assert.deepEqual(stale.rows,first.rows);
  f.restart();f.fail=null;
  const waiting=await f.read();
  assert(waiting.archive);assert.equal(f.calls.length,17);
  f.advance(120001);
  const next=await f.read();
  assert(!next.archive&&!next.partial);
  assert.equal(next.rows.length,91);assert.equal(f.calls.length,27);
  assert.equal(f.calls.at(-1),'B');
});
