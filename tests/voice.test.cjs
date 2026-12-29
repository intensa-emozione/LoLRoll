const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {generateKeyPairSync,publicEncrypt}=require('node:crypto');
const source=fs.readFileSync(require.resolve('../bot/discord.js'),'utf8');
const uid=n=>String(100000000000000000n+BigInt(n));
const host={id:uid(1)},guild=uid(10),app='1586730993048490066';
const state=(n,channel=2,bot=false)=>({user_id:uid(n),channel_id:uid(channel),
  member:{user:{id:uid(n),bot}}});
test('auto mode with missing runtime credentials cannot deal to a stale team',async()=>{
  const session={edition:169,nonce:uid(4),rev:0,updated:Date.now(),voice:'auto',players:[host,{id:uid(2)}],picks:[]};
  const env={BUCKET:{get:async()=>({json:async()=>session})}};
  const dispatch=new Function('env',source+';return botDispatch')(env);
  const response=await dispatch({id:uid(8),type:3,member:{user:host},guild_id:guild,channel_id:uid(7),
    message:{id:uid(3),channel_id:uid(7),author:{id:app},interaction_metadata:{id:session.nonce}},
    data:{custom_id:'lr:'+session.nonce+':0:roll'}});
  assert.equal(response.data.flags,64);
  assert.match(response.data.content,/обновить состав/);
  assert.equal(session.rev,0);
});
test('voice states, bots, other channels, partial and oversized groups',()=>{
  const roster=new Function(source+';return voiceTeam')();
  const members=voice_states=>roster({voice_states},host)?.map(u=>u.id);
  assert.deepEqual(members([]),[host.id]);
  assert.equal(members(undefined),undefined);
  for(let n=1;n<=5;n++){
    const group=Array.from({length:n},(_,i)=>state(i+1));
    assert.deepEqual(members([...group,state(7,2,true),state(8,3)]),group.map(s=>s.user_id));
  }
  assert.equal(members([state(1),{...state(2),member:null}]),undefined);
  assert.equal(members(Array.from({length:6},(_,i)=>state(i+1))),undefined);
});
test('encrypted runtime secret, global CAS, bounded identify, one guild only',async()=>{
  const keys=generateKeyPairSync('rsa',{modulusLength:2048});
  let record,sent=0,now=Date.now(),remaining=900;
  const env={DISCORD_BOT_TOKEN:publicEncrypt({key:keys.publicKey,oaepHash:'sha256'},Buffer.from('fixture')).toString('base64'),
    DISCORD_UNWRAP_KEY:keys.privateKey.export({format:'der',type:'pkcs8'}).toString('base64'),
    BUCKET:{get:async()=>record,async put(k,v,{onlyIf}){
      if(record?.etag!==onlyIf.etagMatches)return null;
      return record={etag:String(now),json:async()=>JSON.parse(v)};
    }}};
  const net=async(url,opt)=>{
    if(url.endsWith('/gateway/bot')){
      assert.equal(opt.headers.Authorization,'Bot fixture');
      return Response.json({shards:1,session_start_limit:{remaining}});
    }
    const handlers={};
    const msg=(op,t,d)=>handlers.message({data:JSON.stringify({op,t,d})});
    return {webSocket:{addEventListener(k,f){handlers[k]=f},close(){},
      accept(){msg(10,null,{heartbeat_interval:41000})},send(s){
        const {op,d}=JSON.parse(s);assert.equal(op,2);assert.equal(d.intents,129);sent++;
        msg(0,'READY',{user:{id:app},guilds:[{id:guild}]});
        msg(0,'GUILD_CREATE',{id:uid(11),voice_states:[]});
        msg(0,'GUILD_CREATE',{id:guild,voice_states:[state(1),state(2)]});
      }}};
  };
  const get=new Function('env','Date','fetch',source+';return voiceRoster')(env,{now:()=>now},net);
  const read=()=>get({member:{user:host},guild_id:guild});
  assert.equal((await Promise.all([read(),read()])).filter(Boolean).length,1);
  assert.equal(sent,1);
  now+=7000;remaining=1;assert.equal(await read(),null);assert.equal(sent,1);
  remaining=900;
  record={json:async()=>Array(60).fill(now-9000)};
  assert.equal(await read(),null);assert.equal(sent,1);
});
