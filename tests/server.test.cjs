// The Sites checkout is local and trusted. No external requests or live credentials.
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const path=require('node:path');
const isolatedWorker=require('./worker.cjs');
const root=process.env.LOLROLL_WORKER;
const scenario=root?test:test.skip;
const key=randomUUID().replaceAll('-','').repeat(2);
function setup(){
  let now=Date.now();
  const worker=isolatedWorker(root,{version:'initial',changes:[]},key,{now:()=>now});
  const post=async(route,body,auth='')=>{
    const res=await worker.fetch(new Request('https://example.invalid/'+route,{method:'POST',
      headers:{'X-Lolroll-Key':auth},body:JSON.stringify(body)}));
    return {status:res.status,...await res.json()};
  };
  const token=randomUUID();
  let code;
  async function room(action,extra={}){
    const data=await post('rooms',{action,code,token,...extra});
    if(data.code)code=data.code;
    return data;
  }
  return {room,post,advance:()=>{now+=9300},worker};
}
for(let n=2;n<=5;n++)scenario('host rules, conflicts and targeted rerolls · '+n,async()=>{
  const {room,advance}=setup();
  let state=await room('create',{name:'A'});
  const token=randomUUID();
  for(let i=1;i<n;i++)state=await room('join',{token:i===1?token:randomUUID(),name:'B'+i});
  const roles=Array.from({length:n},(_,i)=>i+1);
  const rules={roles,bans:['Garen','Ashe','Lux']};
  const update={seq:state.seq,rules};
  assert.equal((await room('configure',{...update,token})).error,'host');
  for(const bad of [{roles:[1,1]},{roles:[1,6]},{roles:[1]}, {bans:['unknown']},{bans:['Lux','Lux']},{bans:'Lux'}]){
    assert.equal((await room('configure',{seq:state.seq,rules:{...rules,...bad}})).error,'rules');
  }
  const cfg=await room('configure',update);
  assert.equal(cfg.status,200);assert.deepEqual(cfg.rules,rules);
  assert.equal((await room('configure',update)).error,'changed');
  if(n<5)assert.equal((await room('join',{name:'extra',token:randomUUID()})).error,'capacity');
  const a=await room('start',{seq:cfg.seq});
  const orig=a.round.picks;
  assert.deepEqual(orig.map(p=>p.role).sort(),roles);
  assert(orig.every(p=>p.champ.roles.includes(p.role)&&!rules.bans.includes(p.champ.id)));
  assert.equal(new Set(orig.map(p=>p.champ.id)).size,n);
  assert(a.round.deck.every(c=>!rules.bans.includes(c.id)));
  const reroll={target:orig[1].id,seq:a.seq,round:a.round.id};
  assert.equal((await room('reroll',reroll)).error,'playing');
  assert.equal((await room('configure',{...update,seq:a.seq})).error,'playing');
  advance();
  assert.equal((await room('reroll',{...reroll,token})).error,'host');
  assert.equal((await room('reroll',{...reroll,round:'stale'})).error,'changed');
  assert.equal((await room('reroll',{...reroll,target:'absent'})).error,'changed');
  const responses=await Promise.all([room('reroll',reroll),room('reroll',reroll)]);
  assert.deepEqual(responses.map(x=>x.status).sort(),[200,409]);
  const b=responses.find(x=>x.status===200);
  assert.equal(b.round.changedPlayer,orig[1].id);
  assert.equal(b.round.picks[1].role,orig[1].role);
  assert(!orig.some(p=>p.champ.id===b.round.picks[1].champ.id));
  assert.deepEqual(b.round.picks.filter((_,i)=>i!==1),orig.filter((_,i)=>i!==1));
  assert.deepEqual((await room('state',{token})).round,b.round);
  advance();
  const next=await room('leave');
  assert.equal(next.players[0].id,state.players[1].id);
  assert.equal((await room('configure',{token,seq:next.seq,rules})).status,200);
});
scenario('matching, impossible roles, no alternative and unchanged last result',async()=>{
  const base=require(path.resolve(root,'base.json'));
  const {room,advance}=setup();
  await room('create',{name:'A'});
  const second=await room('join',{token:randomUUID(),name:'B'});
  const restrict=(roles,allowed)=>room('configure',{seq:second.seq,
    rules:{roles,bans:base.filter(c=>!allowed.includes(c.id)).map(c=>c.id)}});
  assert.equal((await restrict([1,2],['Aatrox','Garen'])).error,'lanes');
  const cfg=await restrict([1,3],['Aatrox','Akali']);
  assert.equal(cfg.status,200);
  let seq=cfg.seq;
  for(let i=0;i<8;i++){
    const a=await room('start',{seq});seq=a.seq;
    assert.equal(a.round.picks.find(p=>p.role===3).champ.id,'Akali');
    assert.equal(a.round.picks.find(p=>p.role===1).champ.id,'Aatrox');
    advance();
    const b=await room('reroll',{seq,round:a.round.id,target:a.round.picks[0].id});
    assert.equal(b.error,'alternative');assert.deepEqual((await room('state')).round,a.round);
  }
});
const wave=isolatedWorker.wave;
scenario('owner audio validation, storage, public read and legacy writes',async()=>{
  const {post,worker}=setup();
  const entry={id:'Garen',name:'Гарен',roles:[1],range:'melee',damage:'AD',
    legendary:true,audio:'custom',profile:'aurora',sparks:2};
  const payload=(buffer,extra={})=>({id:entry.id,entry,version:'initial',audioVersion:1,
    upload:{mime:'audio/wav',data:buffer.toString('base64')},...extra});
  const clip=wave(24000*12);
  assert.equal((await post('save',payload(clip))).status,403);
  const save=data=>post('save',data,key);
  for(const b of [wave(0),wave(288001),Buffer.from('<html>'),wave(30).fill(0,24,28),wave(50).fill(9,40,44)]){
    assert.equal((await save(payload(b))).status,400);
  }
  for(const bad of [{sound:'https://example.invalid'},{profile:'other'},{sparks:3},{audio:'../../sound'}]){
    assert.equal((await save(payload(clip,{entry:{...entry,...bad}}))).status,400);
  }
  assert.equal((await save(payload(clip,{upload:{mime:'audio/mpeg',data:clip.toString('base64')}}))).status,400);
  const a=await save(payload(clip));
  assert.equal(a.status,200);assert.match(a.changes[0].sound,/^sound\/[a-f0-9-]{36}\.wav$/);
  const res=await worker.fetch(new Request('https://example.invalid/'+a.changes[0].sound));
  assert.equal(res.headers.get('Content-Type'),'audio/wav');
  assert.deepEqual(Buffer.from(await res.arrayBuffer()),clip);
  const old=await save({id:entry.id,entry:{...entry,audio:'',profile:'ember'},version:a.version});
  assert.deepEqual(old.changes[0],a.changes[0]);
  const off=await save({id:entry.id,entry:{...entry,legendary:false},audioVersion:1,version:old.version});
  assert.equal(off.changes[0].legendary,false);assert(!off.changes[0].sound);
});
