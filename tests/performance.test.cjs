const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const dir=process.env.LOLROLL_WORKER;
(dir?test:test.skip)('parallel roster, room and duo reads coalesce without caching edits',async()=>{
  const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
  const src=read('worker.mjs').replace(/^import .*$/m,'').replace('export default {','const worker={');
  const now=Date.now(),catalog={at:now,patch:'16.24.1',cards:[],stats:{}};
  let version='a',reads=0;
  const env={BUCKET:{get:async key=>{
    reads++;
    const data=key.startsWith('catalog/')?catalog:key.startsWith('duo/')?
      {at:now,patch:'16.24',rows:[]}:{changes:[],version};
    return {json:async()=>structuredClone(data)};
  }}};
  const {worker,rosterMap}=new Function('env',src+'\n'+read('rooms.js')+';return {worker,rosterMap}')(env);
  const get=async route=>(await worker.fetch(new Request('https://example.org/'+route),env,{waitUntil(){}})).json();
  const request='roster?at='+now+'&v=a';
  const results=await Promise.all(Array.from({length:10},()=>get(request)));
  assert.equal(reads,2);
  for(const data of results)assert.deepEqual(data,{version:'a',at:now,unchanged:true});
  version='b';
  assert.deepEqual(await get(request),{version:'b',changes:[]});
  assert.deepEqual((await get('roster?at=1&v=b')).catalog,catalog);
  assert.deepEqual((await get('roster?at='+now)).changes,[]);
  reads=0;
  await Promise.all([rosterMap(),rosterMap(),get('duo'),get('duo')]);
  assert.equal(reads,2);
});
