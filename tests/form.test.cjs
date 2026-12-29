const test=require('node:test');
const assert=require('node:assert/strict');
test('recent profile counts only decided games and separates missing metrics',async()=>{
 const {form,measures}=await import('../form.js');
 const row={kills:4,deaths:0,assists:5,duration:1200,cs:100,teamKills:12,damage:10000,position:'MID',champion:'Ари',result:'WIN'};
 assert.deepEqual(measures(row),{cs:5,kp:75,kda:9,damage:500});
 assert.equal(measures({...row,teamKills:0}).kp,null);
 assert.equal(measures({...row,cs:null}).cs,null);
 const f=form([row,row,{result:'REMAKE'},...Array(8).fill({...row,result:'LOSE',deaths:2,cs:null})]);
 assert.deepEqual([f.n,f.streak,f.wins,f.losses,f.metrics.cs.n],[10,2,2,8,2]);
 assert.equal(f.metrics.cs.recent,null);assert.equal(f.metrics.kda.value,5.4);
 assert.deepEqual(f.best,{WIN:2,LOSE:8});assert.equal(f.champions[0].games,10);assert.equal(form([]).n,0);
});
