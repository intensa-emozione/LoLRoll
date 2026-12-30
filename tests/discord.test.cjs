const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
const key=publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('hex');
const app='1586730993048490066';
const site='https://intensa-emozione.github.io/LoLRoll/';
const id=n=>String(1000000000000000000n+BigInt(n));
let seq=40;
const workerDir=process.env.LOLROLL_WORKER;
function fixture(clock=Date,voice){
  const tasks=[],files=new Map();
  const worker=require('./worker.cjs')(workerDir,{changes:[{id:'user-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',name:'Тест',roles:[1],range:'melee',damage:'AP',legendary:true}],version:'0'},'test',clock,key,voice,files);
  let nonce=id(++seq);
  const message={id:id(2),channel_id:id(3),author:{id:app},interaction_metadata:{id:nonce}};
  async function send(user,rev,op,extra={},stamp=String(Math.floor(Date.now()/1000)),bad=false,asyncEdit=false){
    const type=op==='ping'?1:!op?2:op==='save'?5:3;
    const body=JSON.stringify({application_id:app,token:asyncEdit?'fake':undefined,id:asyncEdit?String(BigInt(Date.now()-1420070400000)<<22n):type===2?nonce:id(++seq),type,guild_id:id(4),channel_id:id(3),
      member:{user:{id:id(user)}},message,data:{name:'lol',custom_id:'lr:'+nonce+':'+rev+':'+op,...extra}});
    const signature=crypto.sign(null,Buffer.from(stamp+body),privateKey).toString('hex');
    const res=await worker.fetch(new Request('https://example.org/discord/interactions',{method:'POST',body:bad?body+' ':body,
      headers:{'x-signature-ed25519':signature,'x-signature-timestamp':stamp}}),{},asyncEdit?{waitUntil:task=>tasks.push(task)}:undefined);
    return res.ok?res.json():res.status;
  }
  function restart(user=1,options){
    nonce=id(++seq);message.interaction_metadata.id=nonce;message.id=id(++seq);
    return send(user,0,null,options);
  }
  const share=async()=>(await files.get('discord/'+id(4)+'/'+id(3)).json()).share;
  const read=share=>worker.fetch(new Request('https://example.org/discord/result?id='+share));
  return {send,message,tasks,restart,share,read};
}
const run=workerDir?test:test.skip;
run('signed ping, tampering and expired timestamp',async()=>{
  const {send}=fixture();
  assert.equal((await send(1,0,'ping')).type,1);
  assert.equal(await send(1,0,'ping',{},undefined,true),401);
  assert.equal(await send(1,0,'ping',{},'1600000000'),401);
});
run('help is private and never starts voice discovery or replaces the channel panel',async()=>{
  let lookups=0;
  const {send,restart,share}=fixture(Date,async()=>{lookups++;return [{id:id(1)}]});
  const help={options:[{name:'mode',value:'help'}]};
  const answer=await send(1,0,null,help);
  assert.equal(answer.type,4);assert.equal(answer.data.flags,64);
  assert.match(answer.data.content,/Крутить/);
  assert.equal(lookups,0);
  assert.equal((await restart()).data.flags,32768);
  assert.equal((await send(1,0,'roll')).type,7);
  const current=await share();
  assert.equal((await restart(2,help)).data.content,answer.data.content);
  assert.equal(await share(),current);
  assert.equal(lookups,2);
});
function team(n){
  const values=Array.from({length:n-1},(_,j)=>id(j+2));
  const users={},members={};
  for(const uid of values){users[uid]={id:uid,avatar:'a'.repeat(32)};members[uid]={nick:'Игрок'}}
  return {values,resolved:{users,members}};
}
function inspect(p){
  const json=JSON.stringify(p.data);
  assert.doesNotMatch(json,/OlegovRoll'sBizzare|Авто · голосовой канал|op\.gg/i);
  assert.match(p.data.components[0].components[0].content,/^## /);
  assert((json.match(/"type":/g)||[]).length<=40);
  assert.deepEqual(p.data.allowed_mentions.parse,[]);
  const rows=p.data.components.flatMap(c=>c.components||[]).filter(c=>c.type===1);
  assert.equal(p.data.flags,32768);
  assert.equal(p.data.components.length,1);
  assert.equal(p.data.components[0].type,17);
  assert.doesNotMatch(json,/avatar|thumbnail|media|embed|attachment|image|\.gif|\.png|\.jpg|cdn\.discordapp/i);
  assert(p.data.components[0].components.every(c=>[1,10,14].includes(c.type)));
  if(rows.length){
    assert.equal(p.data.components[0].components[1].type,14);
    assert.equal(rows[0].components.length,1);
    assert.equal(rows[0].components[0].type,5);
  }
  return rows.map(row=>row.components);
}
function inspectResult(result,nonce,rev){
  const [selector,...rows]=inspect(result);
  const prefix='lr:'+nonce+':'+rev+':';
  assert.equal(selector[0].custom_id,prefix+'users');
  assert.deepEqual(rows,[
    [{type:2,style:1,emoji:{name:'🎲'},label:'Крутить ещё',custom_id:prefix+'roll'}],
    [
      {type:2,style:5,emoji:{name:'📚'},label:'Чемпионы / Контрпики',url:site+'?catalog=1'},
      {type:2,style:5,emoji:{name:'👤'},label:'Профиль игрока',url:site+'?profile=1'},
      {type:2,style:5,emoji:{name:'🫛'},label:'Дуо на бот',url:site+'?duo=1'}
    ],
    [{type:2,style:4,emoji:{name:'🛑'},label:'Закрыть',custom_id:prefix+'close'}]
  ]);
}
for(let n=1;n<=5;n++)run('shared panel '+n,async()=>{
  const {send,message,share,read}=fixture();
  const start=await send(1);
  assert.equal(start.data.flags,32768);
  const initial=inspect(start);
  const nonce=message.interaction_metadata.id;
  const prefix='lr:'+nonce+':0:';
  assert.equal(initial.length,2);
  assert.equal(initial[0][0].custom_id,prefix+'users');
  assert.deepEqual(initial[1],[
    {type:2,style:3,emoji:{name:'🎲'},label:'Крутить',custom_id:prefix+'roll'},
    {type:2,style:5,label:'Сайт',url:site},
    {type:2,style:4,label:'Закрыть',custom_id:prefix+'close'}
  ]);
  assert.equal(start.type,4);
  let rev=0;
  if(n>1){
    const changed=await send(1,rev++,'users',team(n));
    assert.equal(changed.type,7);inspect(changed);
    assert.equal((changed.data.components[0].components[2].content.match(/<@/g)||[]).length,n);
  }
  assert.equal((await send(2,rev,'roll')).data.flags,64);
  assert.equal((await send(1,rev,'rules')).data.flags,64);
  const pair=await Promise.all([send(1,rev,'roll'),send(1,rev,'roll')]);
  assert.deepEqual(pair.map(p=>p.type).sort(),[4,7]);rev++;
  const result=pair.find(p=>p.type===7);
  inspectResult(result,nonce,rev);
  const beforeId=await share();
  assert.match(beforeId,/^[a-f0-9]{32}$/);
  const before=await (await read(beforeId)).json();
  assert.equal(before.picks.length,n);
  assert.equal(new Set(before.picks.map(p=>p.id)).size,n);
  assert.equal(new Set(before.picks.map(p=>p.role)).size,n);
  assert.deepEqual(Object.keys(before).sort(),['expires','picks']);
  assert(before.picks.every(p=>Object.keys(p).length===2&&!/^\d+$/.test(p.id)));
  const lines=result.data.components[0].components[2].content.split('\n');
  assert.equal(lines.length,n);
  const roles=['','🛡️ **Топ**','🌲 **Лес**','🔮 **Мид**','🏹 **Бот**','💠 **Поддержка**'];
  before.picks.forEach(({id:champ,role},j)=>{
    assert(lines[j].startsWith('**<@'+id(j+1)+'>** — '+roles[role]+' · **['),lines[j]);
    assert.equal(lines[j].match(/\]\(([^)]+)\)/)?.[1],
      site+'?catalog=1&champion='+encodeURIComponent(champ)+'&role='+role);
  });
  const next=await send(1,rev++,'roll');
  assert.equal(next.type,7);
  inspectResult(next,nonce,rev);
  const after=await (await read(await share())).json();
  assert(after.picks.every((p,j)=>p.id!==before.picks[j].id));
  assert.equal((await read(beforeId)).status,404);
  assert.equal((await send(1,rev-1,'roll')).data.flags,64);
  const solo=await send(1,rev++,'users',{values:[]});
  assert.match(JSON.stringify(solo),/Соло/);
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
run('result edits original directly and expires read-only results',async t=>{
  let time=Date.now();
  const {send,share,read,tasks}=fixture({now:()=>time});
  await send(1);
  const mock=t.mock.method(global,'fetch',async()=>new Response(null,{status:204}));
  const start=await send(1,0,'roll',{},undefined,false,true);
  assert.equal(start.type,7);
  const result=await share();
  assert.equal((await send(1,1,'reveal')).data.flags,64);
  await Promise.all(tasks);
  assert.equal(mock.mock.callCount(),0);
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

run('host closes one session, invalidates share and permits a new command',async()=>{
  const {send,message,share,read,restart}=fixture();
  await send(1);
  inspectResult(await send(1,0,'roll'),message.interaction_metadata.id,1);
  const result=await share();
  assert.equal((await send(2,1,'close')).data.flags,64);
  assert.equal((await send(1,0,'close')).data.flags,64);
  const closed=await send(1,1,'close');
  assert.equal(closed.type,7);
  assert.deepEqual(inspect(closed),[]);
  assert.match(JSON.stringify(closed),/Сеанс закрыт/);
  assert.equal((await read(result)).status,404);
  assert.equal((await send(1,1,'roll')).data.flags,64);
  assert.equal((await send(1,1,'close')).data.flags,64);
  assert.equal((await send(1)).data.flags,64);
  assert.equal((await restart()).type,4);
  assert.equal((await send(1,0,'roll')).type,7);
});
run('close races roll, exactly one edit',async()=>{
  const {send}=fixture();await send(1);
  const responses=await Promise.all(['close','roll'].map(op=>send(1,0,op)));
  assert.equal(responses.filter(r=>r.type===7).length,1);
  assert.equal(responses.find(r=>r.type===4).data.flags,64);
});
run('overlapping authorized clicks refresh voice once and release the guard on failure',async()=>{
  let release,entered,calls=0;
  const pending=new Promise(resolve=>release=resolve);
  const started=new Promise(resolve=>entered=resolve);
  const {send,message,share,read}=fixture(Date,async()=>{
    if(++calls===2){entered();await pending;return null}
    return [{id:id(1)},{id:id(2)}];
  });
  await send(1);
  const first=send(1,0,'roll');
  await started;
  try{
    const duplicates=await Promise.all(Array.from({length:7},()=>send(1,0,'roll')));
    assert(duplicates.every(r=>r.data.flags===64));
    assert.match((await send(2,0,'roll')).data.content,/ведущий/);
    assert.equal(calls,2);
  }finally{release()}
  assert.equal((await first).data.flags,64);
  inspectResult(await send(1,0,'roll'),message.interaction_metadata.id,1);
  assert.equal((await (await read(await share())).json()).picks.length,2);
  assert.equal(calls,3);
});
run('transient PATCH errors retry, stale and non-idempotent deliveries do not',async t=>{
  const worker=require('./worker.cjs')(workerDir,{changes:[],version:'0'},'test',Date,key);
  const i={id:String(BigInt(Date.now()-1420070400000)<<22n),token:'fake'};
  let attempts=0;
  t.mock.method(global,'fetch',async()=>{
    if(++attempts===1)throw Error('network');
    return new Response(null,{status:attempts===2?204:503});
  });
  assert.equal(await worker.webhook(i,false,{}),true);
  assert.equal(attempts,2);
  assert.equal(await worker.webhook(i,true,{}),false);
  assert.equal(attempts,3);
  assert.equal(await worker.webhook({...i,guild_id:id(4),channel_id:id(3)},false,{}),false);
  assert.equal(attempts,4);
});
run('voice refresh, failed lookup, manual fallback and solo',async()=>{
  let calls=0;
  const {send}=fixture(Date,async()=>++calls===1?[{id:id(1)}]:calls===2?[{id:id(1)},{id:id(2)}]:null);
  await send(1);
  const result=await send(1,0,'roll');
  assert.match(JSON.stringify(result),new RegExp(id(2)));
  assert.equal((await send(1,1,'roll')).data.flags,64);
  assert.equal((await send(1,1,'users',team(3))).type,7);
  assert.equal((await send(1,2,'roll')).type,7);
  assert.equal((await send(1,3,'close')).type,7);
  assert.equal(calls,3);
  const lost=fixture(Date,async()=>null);
  assert.match(JSON.stringify(await lost.send(1)),/недоступен/);
  assert.equal((await lost.send(1,0,'roll')).type,7);
});
run('slow voice lookup acknowledges then PATCHes only the original panel',async t=>{
  let release,calls=0;
  const wait=new Promise(resolve=>release=resolve);
  const {send,message,tasks}=fixture(Date,async()=>{
    if(++calls===2)await wait;
    return [{id:id(1)}];
  });
  await send(1);
  const mock=t.mock.method(global,'fetch',async()=>new Response(null,{status:204}));
  const ack=await send(1,0,'roll',{},undefined,false,true);
  release();
  assert.equal(ack.type,6);
  await Promise.all(tasks);
  assert.equal(mock.mock.callCount(),1);
  const [url,options]=mock.mock.calls[0].arguments;
  assert(url.endsWith('/messages/@original'));
  assert.equal(options.method,'PATCH');
  inspectResult({data:JSON.parse(options.body)},message.interaction_metadata.id,1);
});

run('short slash command and signed rename preserve the command ID and sessions',async()=>{
  const {send}=fixture();
  assert.equal((await send(1,0,null,{name:'lolroll',type:1,id:id(15)})).data.flags,64);
  assert.equal((await send(1)).type,4);
  const src=require('node:fs').readFileSync(require('node:path').join(workerDir,'discord.js'),'utf8');
  const methods=[];
  const old={name:'lolroll',id:id(15),application_id:app,type:1};
  const net=async(url,opt)=>{
    assert(url.endsWith('/commands/'+old.id));
    methods.push(opt.method);
    if(opt.method==='PATCH'){
      assert.deepEqual(JSON.parse(opt.body),{name:'lol'});
      old.name='lol';
    }
    return Response.json(old);
  };
  const rename=new Function('fetch','env',src+';voiceKey=async()=>"test";return renameRollCommand;')(net,{DISCORD_BOT_TOKEN:true,DISCORD_UNWRAP_KEY:true});
  assert(await rename(old.id));assert(await rename(old.id));
  old.name='other';assert.equal(await rename(old.id),false);
  assert.deepEqual(methods,['GET','PATCH','GET','GET']);
});


run('reset replaces a settled panel and retires its result link',async()=>{
  const {send,share,read,restart}=fixture();
  assert.equal((await send(1)).type,4);
  assert.equal((await send(1,0,'roll')).type,7);
  const previous=await share();
  const options={options:[{name:'mode',value:'reset'}]};
  assert.equal((await restart(2,options)).data.flags,64);
  assert.equal((await read(previous)).status,200);
  const reset=await restart(1,options);
  assert.equal(reset.type,4);
  assert.match(JSON.stringify(reset),/Состав.*Соло/);
  assert.equal((await read(previous)).status,404);
  assert.equal((await send(1,0,'roll')).type,7);
});
