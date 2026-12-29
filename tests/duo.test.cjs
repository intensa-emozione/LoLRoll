const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const dir=process.env.LOLROLL_WORKER;
(dir?test:test.skip)('Duo Bot: paired counts, patch isolation, lease, stale and backoff',async()=>{
  const src=fs.readFileSync(path.join(dir,'worker.mjs'),'utf8').replace(/^import .*$/m,'').replace('export default {','const worker={');
  let now=Date.now(),calls=0,patch='16.24';
  class Clock extends Date{static now(){return now}}
  const files=new Map();
  const env={BUCKET:{get:async k=>files.get(k),delete:async k=>files.delete(k),
    put:async(k,v,{onlyIf})=>{
      if(files.get(k)?.etag!==onlyIf.etagMatches)return null;
      const obj={etag:String(now),json:async()=>JSON.parse(v)};files.set(k,obj);return obj;
    }}};
  const cards=['A','B','C','D','E','F','G','H','I','J'].map((name,i)=>({name,id:name,riotId:String(i+1)}));
  const stats=Object.fromEntries(cards.slice(0,8).map(c=>[c.id,{4:[1000,2000]}]));
  const net=async(url,opt)=>{
    calls++;
    const args=JSON.parse(opt.body).params.arguments;
    const text=`class LolGetChampionAnalysis: champion,position,data
class Data: synergies,trends
class Synergies: support
class Support: synergy_champion_id,synergy_champion_name,play,win,win_rate
class Trends: win
class Win: version,created_at

LolGetChampionAnalysis("${args.champion}","ADC",Data(Synergies([Support(9,"I",501,254,0.51),Support(10,"J",2000,1100,0.55),Support(1,"A",499,400,0.8)]),Trends(Win("${patch}","${new Date(now).toISOString()}"))))`;
    return Response.json({jsonrpc:'2.0',id:1,result:{content:[{type:'text',text}]}});
  };
  const get=new Function('env','Date','fetch',src+';return async catalog=>{memoryCatalog={until:Date.now()+1000,data:catalog};return (await duoResponse()).json()}')(env,Clock,net);
  const catalog={cards,stats,patch:'16.24.1'};
  await Promise.all([get(catalog),get(catalog)]);
  const data=await get(catalog);
  assert.equal(calls,8);assert.equal(data.rows.length,16);
  assert.equal(data.rows[0].wins,1100);
  assert(data.rows.every(r=>r.games>=500));
  now+=21600001;patch='16.25';
  assert.equal((await get(catalog)).archive,true);
  assert.equal((await get(catalog)).patch,'16.24');
  assert.equal(calls,12);
});
