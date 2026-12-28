const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
const key=publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('hex');
const app='1586730993048490066';
const id=n=>String(1000000000000000000n+BigInt(n));
let seq=40;
const workerDir=process.env.LOLROLL_WORKER;
function fixture(clock=Date){
  const tasks=[];
  const worker=require('./worker.cjs')(workerDir,{changes:[{id:'user-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',name:'Тест',roles:[1],range:'melee',damage:'AP',legendary:true}],version:'0'},'test',clock,key);
  const nonce=id(++seq);
  const message={id:id(2),channel_id:id(3),author:{id:app},interaction_metadata:{id:nonce}};
  async function send(user,rev,op,extra={},stamp=String(Math.floor(Date.now()/1000)),bad=false,asyncEdit=false){
    const type=op==='ping'?1:!op?2:op==='save'?5:3;
    const body=JSON.stringify({application_id:app,token:asyncEdit?'fake':undefined,id:asyncEdit?String(BigInt(Date.now()-1420070400000)<<22n):type===2?nonce:id(++seq),type,guild_id:id(4),channel_id:id(3),
      member:{user:{id:id(user)}},message,data:{name:'lolroll',custom_id:'lr:'+nonce+':'+rev+':'+op,...extra}});
    const signature=crypto.sign(null,Buffer.from(stamp+body),privateKey).toString('hex');
    const res=await worker.fetch(new Request('https://example.org/discord/interactions',{method:'POST',body:bad?body+' ':body,
      headers:{'x-signature-ed25519':signature,'x-signature-timestamp':stamp}}),{},asyncEdit?{waitUntil:task=>tasks.push(task)}:undefined);
    return res.ok?res.json():res.status;
  }
  return {send,message,tasks,read:url=>worker.fetch(new Request('https://example.org/discord/result?id='+new URL(url).searchParams.get('result')))};
}
const run=workerDir?test:test.skip;
run('signed ping, tampering and expired timestamp',async()=>{
  const {send}=fixture();
  assert.equal((await send(1,0,'ping')).type,1);
  assert.equal(await send(1,0,'ping',{},undefined,true),401);
  assert.equal(await send(1,0,'ping',{},'1600000000'),401);
});
function team(n){
  const values=Array.from({length:n-1},(_,j)=>id(j+2));
  const users={},members={};
  for(const uid of values){users[uid]={id:uid,avatar:'a'.repeat(32)};members[uid]={nick:'Игрок'}}
  return {values,resolved:{users,members}};
}
function inspect(p){
  const json=JSON.stringify(p.data);
  assert.match(json,/OlegovRoll'sBizzare/);
  assert((json.match(/"type":/g)||[]).length<=40);
  assert.deepEqual(p.data.allowed_mentions.parse,[]);
  const rows=p.data.components.flatMap(c=>c.components||[]).filter(c=>c.type===1);
  assert(rows.every(c=>c.components.length===1));
  const buttons=rows.flatMap(c=>c.components).filter(c=>c.type===2);
  assert(buttons.every(c=>c.emoji?.name&&[1,5].includes(c.style)));
  return buttons;
}
for(let n=1;n<=5;n++)run('shared panel '+n,async()=>{
  const {send,message,read}=fixture();
  const start=await send(1);
  assert.equal(start.data.flags,32768);
  assert.deepEqual(inspect(start).map(b=>b.label),['Крутить','Открыть сайт']);
  assert.match(JSON.stringify(start),/cdn.discordapp.com/);
  let rev=0;
  if(n>1){
    const changed=await send(1,rev++,'users',team(n));
    assert.equal(changed.type,7);inspect(changed);
    assert.equal(changed.data.components[0].components.filter(c=>c.type===9).length,n);
  }
  assert.equal((await send(2,rev,'roll')).data.flags,64);
  assert.equal((await send(1,rev,'rules')).data.flags,64);
  const pair=await Promise.all([send(1,rev,'roll'),send(1,rev,'roll')]);
  assert.deepEqual(pair.map(p=>p.type).sort(),[4,7]);rev++;
  const buttons=inspect(pair.find(p=>p.type===7));
  const url=buttons.at(-1).url;
  assert.match(url,/\/LoLRoll\/\?result=[a-f0-9]{32}$/);
  const before=await (await read(url)).json();
  assert.equal(before.picks.length,n);
  assert.equal(new Set(before.picks.map(p=>p.id)).size,n);
  assert.equal(new Set(before.picks.map(p=>p.role)).size,n);
  assert.deepEqual(Object.keys(before).sort(),['expires','picks']);
  assert(before.picks.every(p=>Object.keys(p).length===2&&!/^\d+$/.test(p.id)));
  assert.equal(buttons.length,2+before.picks.filter(p=>!p.id.startsWith('user-')).length);
  assert.equal(buttons.at(-2).label,'Крутить ещё');
  const next=inspect(await send(1,rev++,'roll'));
  const after=await (await read(next.at(-1).url)).json();
  assert(after.picks.every((p,j)=>p.id!==before.picks[j].id));
  assert.equal((await read(url)).status,404);
  assert.equal((await send(1,rev-1,'roll')).data.flags,64);
  const solo=await send(1,rev++,'users',{values:[]});
  assert.equal(solo.data.components[0].components.filter(c=>c.type===9).length,1);
  message.id=id(10);
  assert.equal((await send(1,rev,'roll')).data.flags,64);
});
run('reject bots, oversized selection and mismatched message',async()=>{
  const {send,message}=fixture();await send(1);
  const selection=team(3);selection.resolved.users[id(2)].bot=true;
  assert.equal((await send(1,0,'users',selection)).data.flags,64);
  assert.equal((await send(1,0,'users',team(6))).data.flags,64);
  message.interaction_metadata.id=id(90);
  assert.equal((await send(1,0,'roll')).data.flags,64);
});
run('animation edits the original once and expires read-only results',async t=>{
  let time=Date.now();
  const {send,read,tasks}=fixture({now:()=>time});
  await send(1);
  const mock=t.mock.method(global,'fetch',async()=>new Response(null,{status:204}));
  const start=await send(1,0,'roll',{},undefined,false,true);
  assert.equal(start.type,7);
  assert.match(JSON.stringify(start),/spin\.gif/);
  assert.equal((await send(1,1,'reveal')).data.flags,64);
  await Promise.all(tasks);
  assert.equal(mock.mock.callCount(),1);
  const [url,opts]=mock.mock.calls[0].arguments;
  assert(url.endsWith('/messages/@original'));assert.equal(opts.method,'PATCH');
  const result=inspect({data:JSON.parse(opts.body)}).at(-1).url;
  assert.equal((await read(result)).status,200);
  time+=31*60000;
  assert.equal((await read(result)).status,410);
});

run('webhook respects Retry-After and expiry',async t=>{
  const worker=require('./worker.cjs')(workerDir,{changes:[],version:'0'},'test',Date,key);
  const mock=t.mock.method(global,'fetch',async()=>mock.mock.callCount()===0?
    new Response(null,{status:429,headers:{'retry-after':'0'}}):new Response(null,{status:204}));
  assert.equal(await worker.webhook({id:'1'},false,{}),false);
  assert.equal(await worker.webhook({id:String(BigInt(Date.now()-1420070400000)<<22n)},false,{}),true);
  assert.equal(mock.mock.callCount(),2);
});
