const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
const key=publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('hex');
const app='1586730993048490066';
const id=n=>String(1000000000000000000n+BigInt(n));
let seq=40;
const workerDir=process.env.LOLROLL_WORKER;
function fixture(){
  const worker=require('./worker.cjs')(workerDir,{changes:[],version:'0'},'test',Date,key);
  const nonce=id(++seq);
  const message={id:id(2),channel_id:id(3),author:{id:app},interaction_metadata:{id:nonce}};
  async function send(user,rev,op,extra={},stamp=String(Math.floor(Date.now()/1000)),bad=false){
    const type=op==='ping'?1:!op?2:op==='save'?5:3;
    const body=JSON.stringify({application_id:app,id:type===2?nonce:id(++seq),type,guild_id:id(4),channel_id:id(3),
      member:{user:{id:id(user)}},message,data:{name:'lolroll',custom_id:'lr:'+nonce+':'+rev+':'+op,...extra}});
    const signature=crypto.sign(null,Buffer.from(stamp+body),privateKey).toString('hex');
    const res=await worker.fetch(new Request('https://example.org/discord/interactions',{method:'POST',body:bad?body+' ':body,
      headers:{'x-signature-ed25519':signature,'x-signature-timestamp':stamp}}));
    return res.ok?res.json():res.status;
  }
  return {send,message};
}
const run=workerDir?test:test.skip;
run('signed ping, tampering and expired timestamp',async()=>{
  const {send}=fixture();
  assert.equal((await send(1,0,'ping')).type,1);
  assert.equal(await send(1,0,'ping',{},undefined,true),401);
  assert.equal(await send(1,0,'ping',{},'1600000000'),401);
});
for(let n=2;n<=5;n++)run('shared panel '+n,async()=>{
  const {send,message}=fixture();
  assert.equal((await send(1)).data.flags,32768);
  let rev=0;
  for(let u=2;u<=n;u++)assert.equal((await send(u,rev++,'join')).type,7);
  assert.equal((await send(2,rev,'roll')).data.flags,64);
  assert.equal((await send(1,rev,'rules')).type,9);
  const components=['1 2 3 4 5','Ahri'].map((value,k)=>({component:{custom_id:k?'bans':'roles',value}}));
  assert.equal((await send(1,rev++,'save',{components})).type,7);
  const pair=await Promise.all([send(1,rev,'roll'),send(1,rev,'roll')]);
  assert.deepEqual(pair.map(p=>p.type).sort(),[4,7]);rev++;
  const options=p=>p.data.components[0].components.at(-1).components[0].options;
  const before=options(pair.find(p=>p.type===7));
  assert.equal(new Set(before.map(o=>o.value)).size,n);
  const after=options(await send(1,rev++,'change',{values:[before[0].value]}));
  assert.deepEqual(before.slice(1),after.slice(1));assert.notEqual(before[0].label,after[0].label);
  assert.equal((await send(1,rev++,'leave')).type,7);
  assert.equal((await send(2,rev,'rules')).type,9);
  message.id=id(10);
  assert.equal((await send(2,rev,'rules')).data.flags,64);
});
run('webhook respects Retry-After and expiry',async t=>{
  const worker=require('./worker.cjs')(workerDir,{changes:[],version:'0'},'test',Date,key);
  const mock=t.mock.method(global,'fetch',async()=>mock.mock.callCount()===0?
    new Response(null,{status:429,headers:{'retry-after':'0'}}):new Response(null,{status:204}));
  assert.equal(await worker.webhook({id:'1'},false,{}),false);
  assert.equal(await worker.webhook({id:String(BigInt(Date.now()-1420070400000)<<22n)},false,{}),true);
  assert.equal(mock.mock.callCount(),2);
});

