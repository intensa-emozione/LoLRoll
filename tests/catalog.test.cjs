const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const dir=process.env.LOLROLL_WORKER;
(dir?test:test.skip)('catalog: atomic refresh, patch, lane order, invalid responses and fallback',async()=>{
  const read=p=>fs.readFileSync(path.join(dir,p),'utf8');
  const base=JSON.parse(read('base.json'));
  let now=Date.now(),calls=0,broken=false,realmStatus=200,opStatus=200,patch='16.24.1';
  const store=new Map();
  const env={BUCKET:{get:async k=>store.get(k),delete:async k=>store.delete(k),
    put:async(k,v,{onlyIf})=>{
      if(store.get(k)?.etag!==onlyIf.etagMatches)return null;
      const obj={etag:String(now),json:async()=>JSON.parse(v)};store.set(k,obj);return obj;
    }}};
  const cards=[...base,{id:'NewHero',name:'Новый'}];
  const net=async url=>{
    if(url.endsWith('realms/ru.json'))return Response.json({l:'ru_RU',n:{champion:patch}},{status:realmStatus});
    if(url.endsWith('champion.json')){
      assert.ok(url.includes('/'+patch+'/data/ru_RU/'));
      return Response.json({version:patch,data:Object.fromEntries(cards.slice(0,broken?50:cards.length)
      .map(({name,id},i)=>[id,{name,id,key:String(i+1),image:{full:id+'.png'}}]))});
    }
    assert.equal(url,'https://mcp-api.op.gg/mcp');
    calls++;
    if(opStatus!==200)return new Response(null,{status:opStatus,headers:{'Retry-After':'600'}});
    const rows='['+cards.map(c=>'Top("'+c.id+'",500,255,0.51)').join(',')+']';
    const text='class LolListLaneMetaChampions: data\nclass Data: positions\nclass Positions: top,mid,jungle,adc,support\nclass Top: champion,play,win,win_rate\n\nLolListLaneMetaChampions(Data(Positions('+Array(5).fill(rows).join(',')+')))';
    return Response.json({id:1,jsonrpc:'2.0',result:{content:[{type:'text',text}]}});
  };
  const src=read('worker.mjs').replace(/^import .*$/m,'').replace('export default {','const worker={');
  const api=new Function('BASE','env','fetch','Date',src+';return {catalogRefresh,currentCatalog,lanesFor}')(base,env,net,{now:()=>now});
  const jobs=[],ctx={waitUntil:job=>jobs.push(job)};
  await Promise.all([api.currentCatalog(ctx),api.currentCatalog(ctx)]);await Promise.all(jobs);
  assert.equal(calls,1);
  const snapshot=await api.currentCatalog(ctx);
  assert.deepEqual(snapshot.stats.NewHero[4],[255,500]);
  assert.equal(snapshot.cards.at(-1).riotPortrait,true);
  assert.throws(()=>api.lanesFor('incomplete',[]));
  broken=true;now+=1800001;
  await assert.rejects(api.catalogRefresh(),/partial/);
  assert.equal((await api.currentCatalog(ctx)).at,snapshot.at);
  await Promise.all(jobs);assert.equal(calls,1);
  broken=false;opStatus=429;patch='17.1.1';now+=61000;
  cards.push({id:'NextHero',name:'Следующий'});
  await api.catalogRefresh();
  const archive=await api.currentCatalog(ctx);await Promise.all(jobs);
  assert.equal(archive.statsAt,snapshot.at);
  assert.deepEqual(archive.stats,snapshot.stats);
  assert.deepEqual(archive.cards.at(-1).roles,[]);
  assert.equal(archive.patch,'17.1.1');
  assert.equal(archive.statsPatch,'16.24.1');
  now+=121000;opStatus=403;await api.catalogRefresh();
  assert.equal(calls,2,'Retry-After prevents a second request');
  now+=7*86400000;realmStatus=503;
  await assert.rejects(api.catalogRefresh(),/riot/);
  assert.equal((await api.currentCatalog(ctx)).at,archive.at);
  await Promise.all(jobs);
  now+=960001;realmStatus=200;await api.catalogRefresh();
  assert.equal(calls,3);
  assert.equal((await api.currentCatalog(ctx)).statsAt,snapshot.at);
  await Promise.all(jobs);
  now+=960001;opStatus=200;await api.catalogRefresh();
  const fresh=await api.currentCatalog(ctx);
  assert.equal(fresh.statsAt,undefined);
  assert.ok(fresh.cards.at(-1).roles.includes(4));
});
