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
test('kill participation does not require deaths and trends need ten measured games',async()=>{
 const {form,measures}=await import('../form.js');
 const row={kills:5,assists:1,deaths:2,teamKills:10,result:'WIN'};
 const incomplete={...row,deaths:null};
 assert.deepEqual(measures(incomplete),{cs:null,kp:60,kda:null,damage:null});
 assert.equal(measures({...row,assists:null}).kp,null);
 const f=form([...Array(9).fill(row),incomplete]);
 assert.deepEqual(f.metrics.kda,{value:3,n:9,recent:null});
 assert.deepEqual(f.metrics.kp,{value:60,n:10,recent:60});
});

test('profile insights use known queues, independent trend windows and sample thresholds',async()=>{
 const {byQueue,personalInsights}=await import('../form.js');
 const rows=Array.from({length:16},(_,i)=>({
   at:new Date(Date.UTC(2026,10,20-i)).toISOString(),
   queue:i<12?'SOLORANKED':i===12?'ARAM':null,
   result:i<5||i===12?'WIN':i<10?'LOSE':'REMAKE',
   champion:i<4?'Ари':i>=5&&i<9?'Люкс':i===9?null:'Энни',
   role:i<4?'Мид':i>=5&&i<9?'Поддержка':null
 }));
 const queues=byQueue(rows.toReversed());
 assert.deepEqual([...queues.keys()],['SOLORANKED','ARAM']);
 const solo=queues.get('SOLORANKED');
 assert.equal(solo.length,10);
 const f=personalInsights(solo);
 assert.deepEqual([f.champions.known,f.roles.known],[9,8]);
 assert.deepEqual([f.champions.best.name,f.roles.best.name],['Ари','Мид']);
 assert.deepEqual([f.champions.weak.name,f.roles.weak.name],['Люкс','Поддержка']);
 assert.equal(f.champions.weak.losses[0],rows[5]);
 assert.deepEqual(f.trend,{size:5,recent:{wins:5,from:rows[4].at,to:rows[0].at},
   previous:{wins:0,from:rows[9].at,to:rows[5].at}});
 assert.equal(personalInsights(solo.slice(0,9)).trend,null);
 assert.equal(personalInsights(solo.slice(0,3)).champions.best,undefined);
 assert.equal(personalInsights(solo.slice(5,8)).champions.weak,undefined);
 assert.equal(personalInsights(queues.get('ARAM')).roles.best,undefined);
});

test('profile performance cutoffs apply to exact rates before display rounding',async()=>{
 const {personalInsights}=await import('../form.js');
 const rows=(wins,n)=>Array.from({length:n},(_,i)=>({
   champion:'Ари',result:i<wins?'WIN':'LOSE',at:new Date(Date.UTC(2026,10,20-i)).toISOString()
 }));
 assert.equal(personalInsights(rows(3,5)).champions.best.name,'Ари');
 assert.equal(personalInsights(rows(4,7)).champions.best,undefined);
 assert.equal(personalInsights(rows(2,5)).champions.weak.losses.length,3);
 assert.equal(personalInsights(rows(2,4)).champions.weak,undefined);
});
