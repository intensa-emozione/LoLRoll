// Synthetic contract fixtures only. No worker or live OP.GG requests.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {sources,rank}=require('../draft.js');
const picks=[{id:'Ahri',role:3,ally:false},{id:'Vi',role:2,ally:true},{id:'Lux',role:5,ally:false}];
const cards=['Ahri','Vi','Lux','Azir','Zed','Akali','Jinx'].map(id=>({id,name:id,roles:[id==='Jinx'?4:3]}));
const row=(id,percent=54,games=500)=>({id,percent,games});
const catalog={patch:'99.1.1',stats:{Zed:{3:[80,199]},Ahri:{3:[201,202]},Azir:{3:[150,300]},Akali:{3:[120,200]}}};
function reply(pick,changes={}){
  return {pick,data:{id:pick.id,role:pick.role,patch:'99.1',tier:'emerald_plus',allyRole:3,
    allies:[row('Zed'),row('Akali',56)],counters:[row('Zed',52),row('Azir',55)],...changes}};
}
test('only same-lane opponent and designated partners, maximum three keys',()=>{
  const all=[1,2,3,4,5].flatMap(role=>[{role,ally:true},{role,ally:false}]);
  assert.deepEqual(sources(picks,3),picks.slice(0,2));
  assert.deepEqual(all.filter(p=>p.ally&&sources(all,2).includes(p)).map(p=>p.role),[1,3]);
  assert.deepEqual([1,2,3,4,5].map(r=>sources(all,r).length),[1,3,2,2,2]);
});
test('direction, distinct coverage, positive rates and lane, no selected or unknown IDs',()=>{
  const counters=[row('Zed',52),row('Zed',99),row('Azir',55),row('Lux'),row('Vi'),row('Ahri'),
    row('Jinx'),row('Unknown'),null];
  const {results}=rank(cards,3,picks,[reply(picks[0],{counters}),reply(picks[1])],catalog);
  assert.deepEqual(results.map(r=>r.card.id),['Zed','Akali','Azir']);
  assert.deepEqual(results[0].links.map(l=>l.percent),[52,54]);
  assert.equal(results[0].percent,undefined);
});
test('reject stale, invalid, wrong-tier or wrong-role evidence, never mix catalog rates',()=>{
  for(const bad of [{archive:true},{id:'Vi'},{role:2},{tier:'gold'},{patch:'99.0'},{patch:null}]){
    const r=rank(cards,3,picks,[reply(picks[0],bad),reply(picks[1])],catalog);
    assert.deepEqual(r.results.map(r=>r.card.id),['Akali','Zed']);
    assert.equal(r.used.size,1);
  }
  const r=rank(cards,3,picks,[reply(picks[1],{allyRole:1}),reply(picks[0],{counters:[
    row('Azir',51,199),row('Akali',50),row('Zed',101),row('Zed',54.1),row('Zed',53,200)
  ]})],catalog);
  assert.deepEqual(r.results.map(r=>r.card.id),['Zed']);
});
test('separate catalog fallback and missing data',()=>{
  const r=rank(cards,3,picks,[{pick:picks[0]}],catalog);
  assert.deepEqual(r.results.map(r=>r.card.id),['Akali','Azir']);
  assert.equal(r.failed,true);
  for(const meta of [null,{...catalog,statsAt:0}])assert.deepEqual(rank(cards,3,picks,[],meta).results,[]);
  const unverified=rank(cards,3,picks,[reply(picks[0]),reply(picks[1],{patch:'99.2'})],null);
  assert.ok(unverified.unverified&&unverified.mismatch&&unverified.used.size===1);
});
