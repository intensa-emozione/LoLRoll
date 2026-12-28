const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const crypto=require('node:crypto');
const read=name=>fs.readFileSync(name,'utf8');
const sandbox=vm.createContext({labels:['','Top','Jungle','Mid','Bot','Support']});
const {travel,effectFor,matchups,sounds,spinMs,champions}=vm.runInContext([
  read('roster.js'),read('effects.js'),
  'const defaults=new Map(champions.map(c=>[c.id,c]));',
  read('matchups.js'), '({travel,effectFor,matchups,sounds,spinMs,champions})'
].join('\n'),sandbox);

test('one continuous acceleration, peak and brake',()=>{
  assert.equal(spinMs,8200);
  let prev=travel(0);
  assert.equal(prev.position,0);assert.equal(prev.speed,0);
  for(let i=1;i<=10000;i++){
    const t=i/10000,cur=travel(t);
    assert(cur.position>=prev.position&&cur.position<=1);
    assert(cur.speed>=0&&cur.speed<=1);
    assert(t<=.43?cur.speed>=prev.speed:cur.speed<=prev.speed);
    assert(Math.abs((cur.position-prev.position)*10000*.605-cur.speed)<.001);
    prev=cur;
  }
  assert.equal(prev.position,1);assert.equal(prev.speed,0);
});

test('top lane reveal keeps standard audio and leaves other lanes alone',()=>{
  const c={id:'Garen'};
  assert.equal(effectFor(c,1).profile,'ember');
  assert.equal(effectFor(c,1).audio,'');
  for(const role of [undefined,2,3,4,5])assert.equal(effectFor(c,role),null);
});

test('legacy ID, explicit opt-out, no name matching or arbitrary sound paths',()=>{
  const id='user-b75eaf3c-77a7-4408-8e56-b92422fe14d5';
  assert(!champions.some(c=>c.id===id));
  assert.equal(effectFor({id,name:'renamed'}).audio,'patokin');
  assert.equal(effectFor({id,legendary:false}),null);
  assert.equal(effectFor({name:'Тестовая карта'}),null);
  for(const audio of ['../file.mp3','https://invalid.invalid','constructor',null]){
    const effect=effectFor({legendary:true,profile:'<script>',audio});
    assert.equal(effect.audio,'');assert.equal(effect.profile,'ember');
  }
  for(const {file,bytes} of sounds.values()){
    assert.match(file,/^[-a-z0-9]+\.mp3$/);
    const data=fs.readFileSync('assets/audio/'+file);
    assert(bytes>0&&bytes<=1024*1024);assert.equal(data.length,bytes);
    if(file==='legendary.mp3')assert.equal(crypto.createHash('sha256').update(data).digest('hex'),
      '08b0824a7df461afe517a0b2f02951263f6384d8efa88b1e75eec1fe972ccda8');
  }
});

test('synthetic aggregate only: lane, age, patch, sample, unique opponents and rank',()=>{
  const now=Date.now();
  const top=['Garen','Darius','Jax','Fiora','Camille','Illaoi','Shen','Garen','unknown']
    .map((opponent,i)=>({opponent,games:i===6?199:250,wins:120-10*i}));
  const data={patch:'99.1',currentPatch:'99.1',asOf:now,queue:420,region:'global',tier:'emerald_plus',rows:{Aatrox:{top}}};
  const get=(changes={},role=1)=>matchups.shortlist({...data,...changes},'Aatrox',role,now);
  assert.deepEqual(Array.from(get(),x=>x.opponent),['Illaoi','Camille','Fiora','Jax','Darius']);
  assert.equal(get({},2).length,0);
  for(const bad of [{patch:'99.2'},{asOf:now-86400001},{asOf:now+1},{tier:'all'},
    {queue:400},{region:'kr'},{rows:{Aatrox:{top:top.slice(0,2)}}}])assert.equal(get(bad).length,0);
});

test('both HTML entry points use the same scripts, including editor-safe relative paths',()=>{
  const scripts=name=>[...read(name).matchAll(/<script defer src="([^"]+)"/g)].map(m=>m[1]);
  const main=scripts('index.html');
  assert.deepEqual(scripts('intensa-emozione/index.html'),main.map(s=>'../'+s));
  for(const script of main)assert(fs.existsSync(script.split('?')[0]));
});

test('role-scoped allies reject stale, unverified, duplicate and tiny samples',()=>{
  const now=Date.now();
  const sample={patch:'99.1',currentPatch:'99.1',asOf:now,queue:420,region:'global',tier:'emerald_plus',
    allies:{Aatrox:{top:[{ally:'Ahri',lane:'mid',games:400,wins:235},
      {ally:'Ahri',lane:'support',games:250,wins:180},{ally:'Shen',lane:'top',games:500,wins:300},
      {ally:'Garen',lane:'mid',games:100,wins:85},{ally:'Lux',lane:'support',games:500,wins:260},
      {ally:'unknown',lane:'jungle',games:450,wins:310},{ally:'Ashe',lane:'adc',games:300,wins:310}]}}};
  const list=matchups.allies(sample,'Aatrox',1,now);
  assert.deepEqual(Array.from(list,r=>r.ally),['Ahri','Lux']);
  assert.equal(matchups.allies(sample,'Aatrox',2,now).length,0);
  assert.equal(matchups.allies(sample,'Aatrox',1,now+86400001).length,0);
});
test('uploaded effects require a valid server path, supported profile and particle level',()=>{
  const settings={legendary:true,profile:'aurora',sparks:0,audio:'custom'};
  for(const sound of ['../outside.wav','https://invalid.invalid/file.wav','sound/invalid.wav']){
    assert.equal(effectFor({...settings,sound}).audio,'');
  }
  const sound='sound/'+crypto.randomUUID()+'.wav';
  const result=effectFor({...settings,sound});
  assert.equal(result.audio,'custom');assert.equal(result.sound,sound);
  assert.equal(result.profile,'aurora');assert.equal(result.sparks,0);
});
test('lineup counts are descriptors, independent of names and custom IDs',()=>{
  const describe=matchups.describeLineup;
  const result=describe([{role:1,champ:{range:'melee',damage:'AD'}},
    {role:4,champ:{id:'user-test',range:'melee',damage:'AP'}}]);
  assert.equal(result.melee,2);assert.equal(result.ranged,0);
  assert.equal(result.ad,1);assert.equal(result.ap,1);
  assert.deepEqual([...result.missing],['Jungle','Mid','Support']);
});
