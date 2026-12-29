// Input is newest first. Missing fields are excluded independently from each metric.
function mean(values){
  const valid=values.filter(Number.isFinite);
  return valid.length?valid.reduce((a,b)=>a+b,0)/valid.length:null;
}
export function measures(g){
  const score=[g.kills,g.deaths,g.assists].every(Number.isFinite);
  const involved=score?g.kills+g.assists:null;
  return {
    cs:typeof g.cs==='number'&&g.duration>0?60*g.cs/g.duration:null,
    kp:score&&g.teamKills>0&&involved<=g.teamKills?100*involved/g.teamKills:null,
    kda:score?involved/Math.max(1,g.deaths):null,
    damage:Number.isFinite(g.damage)&&g.duration>0?60*g.damage/g.duration:null
  };
}
export function form(games){
  const rows=games.filter(g=>['WIN','LOSE'].includes(g.result));
  const wins=rows.filter(g=>g.result==='WIN').length;
  const values=rows.map(measures);
  const scores=rows.filter((g,i)=>values[i].kda!==null);
  const counts=key=>{
    const groups=new Map();
    for(const g of rows){
      if(!g[key])continue;
      const group=groups.get(g[key])||{name:g[key],games:0,wins:0};
      group.games++;if(g.result==='WIN')group.wins++;groups.set(g[key],group);
    }
    return [...groups.values()].sort((a,b)=>b.games-a.games);
  };
  let streak=0;
  for(const g of games){if(!rows.length||g.result!==rows[0].result)break;streak++}
  const best={WIN:0,LOSE:0};
  let previous,length=0;
  for(const {result} of games){
    length=result===previous?length+1:1;
    previous=result;
    if(Object.hasOwn(best,result))best[result]=Math.max(best[result],length);
  }
  const metrics={};
  for(const key of ['kda','cs','kp','damage']){
    const series=values.map(v=>v[key]);
    metrics[key]={value:mean(series),n:series.filter(Number.isFinite).length,
      recent:series.length>=10&&series.slice(0,5).every(Number.isFinite)?mean(series.slice(0,5)):null};
  }
  return {best,n:rows.length,wins,losses:rows.length-wins,streak,winning:rows[0]?.result==='WIN',
    averages:['kills','deaths','assists'].map(key=>mean(scores.map(g=>g[key]))),
    metrics,champions:counts('champion'),roles:counts('position'),queues:counts('queue')};
}
