const test=require('node:test');
const assert=require('node:assert/strict');
const isolated=require('./worker.cjs');
const dir=process.env.LOLROLL_WORKER,run=dir?test:test.skip;
function fixture(t){
  let now=Date.now(),state=200,calls=0,retry;
  class Clock extends Date{static now(){return now}}
  const worker=isolated(dir,{version:'0',changes:[]},'example',Clock);
  t.mock.method(global,'fetch',async(url,options)=>{
    assert.equal(url,'https://mcp-api.op.gg/mcp');
    calls++;
    if(state==='timeout')throw new DOMException('timeout','TimeoutError');
    if(state!==200)return new Response(null,{status:state,headers:retry?{'Retry-After':retry}:{}});
    assert.equal(JSON.parse(options.body).params.name,'lol_list_discounted_skins');
    return Response.json({jsonrpc:'2.0',id:1,result:{content:[{type:'text',text:'{"data":[]}'}]}});
  });
  const get=(route,body)=>worker.fetch(new Request('https://host.test/'+route,body&&{method:'POST',body:JSON.stringify(body)}));
  return {get,now:()=>now,calls:()=>calls,advance:ms=>now+=ms,set:(code,value)=>{state=code;retry=value}};
}
const profile={id:'Tester#123',region:'RU',mode:'profile'};
const guide='matchups?id=Ahri&role=3';
run('OP.GG: upstream throttling is visible to guides, profiles and sales without spending local slots',async t=>{
  const f=fixture(t);
  f.set(429,'120');
  const limited=await f.get(guide);
  assert.equal(limited.status,429);
  assert.equal(limited.headers.get('Retry-After'),'120');
  f.advance(119000);
  f.set(200);
  for(const path of [guide,guide+'&opponent=Zed','sales']){
    const r=await f.get(path);
    assert.equal(r.status,429);assert.equal(r.headers.get('Retry-After'),'1');
  }
  for(let i=0;i<36;i++)assert.equal((await f.get('player',profile)).status,429);
  assert.equal(f.calls(),1);
  f.advance(1001);
  assert.equal((await f.get('sales')).status,200);
  assert.equal(f.calls(),2);
});
run('OP.GG: HTTP date, cached sales during backoff and recovery from timeout, 403 or 503',async t=>{
  const f=fixture(t);
  assert.equal((await f.get('sales')).status,200);
  f.set(429,new Date(f.now()+125000).toUTCString());
  const r=await f.get('player',profile);
  assert.equal(r.status,429);
  assert.equal(r.headers.get('Retry-After'),'125');
  assert.equal((await f.get('sales')).status,200);
  assert.equal(f.calls(),2);
  f.advance(1800001);
  for(const reason of ['timeout',403,503]){
    f.set(reason);assert.equal((await f.get('sales')).status,503);
    f.set(200);assert.equal((await f.get('sales')).status,200);
    f.advance(1800001);
  }
  assert.equal(f.calls(),8);
});
