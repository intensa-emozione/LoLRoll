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
(dir?test:test.skip)('concurrent state checks share one read but authorize each player and renew each heartbeat',async()=>{
  const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
  const src=read('worker.mjs').replace(/^import .*$/m,'').replace('export default {','const worker={');
  let now=Date.now(),reads=0,version=1,writes=0;
  const code='ABCD2345';
  const uid=()=>crypto.randomUUID();
  let room={seq:7,players:Array.from({length:5},(_,i)=>({id:uid(),token:uid(),name:'Player '+i,seen:now})),
    rules:{roles:[1,2,3,4,5],bans:[]},round:{id:uid(),start:now-6000}};
  const env={BUCKET:{
    async get(){
      reads++;
      const snapshot=structuredClone(room),etag=String(version);
      return {etag,json:async()=>snapshot};
    },
    async put(key,value,{onlyIf}){
      if(onlyIf.etagMatches!==String(version))return null;
      writes++;room=JSON.parse(value);return {etag:String(++version)};
    }
  }};
  const worker=new Function('env','Date',src+'\n'+read('rooms.js')+';return worker;')(env,{now:()=>now});
  const get=async(user,extra={})=>{
    const body=JSON.stringify({action:'state',code,token:user.token,seq:7,round:room.round.id,...extra});
    return (await worker.fetch(new Request('https://example.org/rooms',{method:'POST',body}))).json();
  };
  const full=await get(room.players[0]);
  assert.equal(full.players.length,5);
  reads=0;
  const responses=await Promise.all([...room.players,{token:uid()}].map(u=>get(u,{compact:1})));
  assert.equal(reads,1);
  assert.equal(responses.pop().error,'removed');
  for(const r of responses)assert.deepEqual(r,{unchanged:true,received:now,now});
  assert.equal(writes,0);
  assert.equal((await get(room.players[0],{compact:1,seq:6})).players.length,5);
  assert.equal((await get(room.players[0],{compact:1,round:'previous'})).round.id,room.round.id);
  now+=41000;
  const updated=await Promise.all(room.players.map(u=>get(u,{compact:1})));
  assert(updated.every(r=>r.unchanged));
  assert.equal(writes,5);
  assert(room.players.every(u=>u.seen===now));
  room.players[1].seen=now-151000;
  const next=await get(room.players[0],{compact:1});
  assert.equal(next.players.length,4);assert.equal(next.round,null);
  assert.equal(next.seq,8);
  console.log('Room body bytes with five players:',JSON.stringify(full).length,'->',JSON.stringify(responses[0]).length);
});
