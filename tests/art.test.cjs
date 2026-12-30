const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const workerDir=process.env.LOLROLL_WORKER;

(workerDir?test:test.skip)('roster serves verified patch additions, retains art and respects independent edits',async()=>{
  const read=file=>fs.readFileSync(path.join(workerDir,file),'utf8');
  const base=JSON.parse(read('base.json'));
  let now=Date.now(),patch='16.25.1',before='16.24.1',middle,offline=false,artAvailable=false,broken=false;
  const manual={...base.find(c=>c.id==='Ahri'),image:'portrait/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp'};
  const custom={...manual,id:'user-b75eaf3c-77a7-4408-8e56-b92422fe14d5',name:'Тестовая карта'};
  const overrides={version:'edited',changes:[manual,custom]};
  const ids=[...base.map(c=>c.id),'NewHero'];
  const catalog=()=>({patch,at:now,stats:{},cards:[...base,{id:'NewHero',name:'Новинка',roles:[3],picture:true}]});
  const files=new Map();
  let sequence=0;
  function set(key,value){
    const object={etag:String(++sequence),json:async()=>JSON.parse(value)};
    files.set(key,object);
    return object;
  }
  set('changes.json',JSON.stringify(overrides));
  set('catalog/riot-op-default-default-all-v1',JSON.stringify(catalog()));
  const env={BUCKET:{
    get:async key=>files.get(key),
    put:async(key,value,{onlyIf})=>{
      const found=files.get(key);
      if(found?onlyIf.etagMatches!==found.etag:onlyIf.etagDoesNotMatch!=='*')return null;
      return set(key,value);
    }
  }};
  const calls=[];
  const network=async(url,options)=>{
    calls.push([url,options.method]);
    if(offline)throw Error('offline');
    if(url.endsWith('versions.json'))return Response.json(middle?[patch,middle,before]:[patch,before]);
    const version=/cdn\/([^/]+)\/data/.exec(url)?.[1];
    if(version){
      const idsAtPatch=version==='16.24.1'?ids.filter(id=>id!=='NewHero'):ids;
      const data=Object.fromEntries((broken&&version===patch?idsAtPatch.slice(1):idsAtPatch).map(id=>{
        const current=[{num:0}];
        if(id==='Ahri')current.push({num:99});
        if(id==='Ahri'&&version!=='16.24.1')current.push({num:3},{num:7,parentSkin:3});
        if(id==='Ahri'&&version==='16.26.1')current.push({num:2});
        if(id==='Ahri'&&['16.27.1','16.28.1'].includes(version))current.push({num:2},{num:4});
        if(id==='Ahri'&&version==='16.28.1')current.push({num:1});
        if(id==='NewHero')current.push({num:8});
        return [id,{id,skins:current.reverse()}];
      }));
      return Response.json({version,data});
    }
    assert.equal(options.method,'HEAD');
    const missing=url.includes('NewHero_8')&&!artAvailable||url.includes('Ahri_2')&&!artAvailable;
    return new Response(null,{status:missing?404:200,headers:{'Content-Type':'image/jpeg'}});
  };
  const src=read('worker.mjs').replace(/^import .*$/m,'').replace('export default {','const worker={');
  const worker=new Function('BASE','env','fetch','Date',src+';return worker;')(base,env,network,{now:()=>now});
  const jobs=[];
  const ctx={waitUntil:promise=>jobs.push(promise)};
  const request=async query=>{
    const response=await worker.fetch(new Request('https://test.invalid/roster'+(query||'')),env,ctx);
    assert.equal(response.status,200);
    return response.json();
  };
  const flush=()=>Promise.all(jobs.splice(0));
  const first=await Promise.all([request(),request(),request()]);
  assert.deepEqual(first[0].changes,overrides.changes);
  assert.equal(first[0].art,undefined);
  await flush();
  assert.equal(calls.filter(([url])=>url.endsWith('versions.json')).length,1);
  const fresh=await request();
  assert.deepEqual(fresh.art.cards,{Ahri:[3,patch],NewHero:[0,patch]});
  assert.equal(fresh.catalog.cards.at(-1).id,'NewHero');
  assert(!calls.some(([url])=>/Ahri_(99|7)\.jpg/.test(url)));
  const cursor='?at='+fresh.catalog.at+'&v=edited&art='+fresh.art.rev;
  assert.equal((await request(cursor)).unchanged,true);
  assert.equal((await request('?at='+fresh.catalog.at+'&v=edited')).unchanged,true);
  assert.deepEqual((await request('?at='+fresh.catalog.at+'&v=edited&art=0')).art,fresh.art);
  assert.equal(calls.filter(([url])=>url.endsWith('championFull.json')).length,2);

  artAvailable=true;now+=300001;
  set('catalog/riot-op-default-default-all-v1',JSON.stringify(catalog()));
  await request();await flush();
  const recovered=await request();
  assert.deepEqual(recovered.art.cards.NewHero,[8,patch]);
  assert.equal(calls.filter(([url])=>url.endsWith('championFull.json')).length,2);

  before=patch;patch='16.26.1';artAvailable=false;now+=6*60*60*1000+1;
  set('catalog/riot-op-default-default-all-v1',JSON.stringify(catalog()));
  offline=true;
  await request();await flush();
  assert.deepEqual((await request()).art,recovered.art);
  now+=300001;offline=false;broken=true;
  set('catalog/riot-op-default-default-all-v1',JSON.stringify(catalog()));
  await request();await flush();
  assert.deepEqual((await request()).art,recovered.art);
  now+=300001;broken=false;
  set('catalog/riot-op-default-default-all-v1',JSON.stringify(catalog()));
  await request();await flush();
  assert.deepEqual((await request()).art,recovered.art);
  now+=300001;artAvailable=true;
  set('catalog/riot-op-default-default-all-v1',JSON.stringify(catalog()));
  await request();await flush();
  const next=await request();
  assert.deepEqual(next.art.cards.Ahri,[2,patch]);
  assert.deepEqual(next.changes,overrides.changes);
  assert.deepEqual(await files.get('changes.json').json(),overrides);

  before=patch;middle='16.27.1';patch='16.28.1';now+=6*60*60*1000+1;
  set('catalog/riot-op-default-default-all-v1',JSON.stringify(catalog()));
  await request();await flush();
  assert.deepEqual((await request()).art.cards.Ahri,[4,middle]);
  now+=30001;await request();await flush();
  assert.deepEqual((await request()).art.cards.Ahri,[1,patch]);
});
