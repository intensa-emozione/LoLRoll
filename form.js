// Input is newest first. Missing fields are excluded independently from each metric.
function mean(values){
  const valid=values.filter(Number.isFinite);
  return valid.length?valid.reduce((a,b)=>a+b,0)/valid.length:null;
}
export function measures(g){
  const involved=Number.isFinite(g.kills)&&Number.isFinite(g.assists)?g.kills+g.assists:null;
  const perMinute=value=>Number.isFinite(value)&&Number.isFinite(g.duration)&&g.duration>0?60*value/g.duration:null;
  return {
    cs:perMinute(g.cs),
    kp:involved!==null&&Number.isFinite(g.teamKills)&&g.teamKills>0&&involved<=g.teamKills?100*involved/g.teamKills:null,
    kda:involved!==null&&Number.isFinite(g.deaths)?involved/Math.max(1,g.deaths):null,
    damage:perMinute(g.damage)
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
    const n=series.filter(Number.isFinite).length;
    metrics[key]={value:mean(series),n,
      recent:n>=10&&series.slice(0,5).every(Number.isFinite)?mean(series.slice(0,5)):null};
  }
  return {best,n:rows.length,wins,losses:rows.length-wins,streak,winning:rows[0]?.result==='WIN',
    averages:['kills','deaths','assists'].map(key=>mean(scores.map(g=>g[key]))),
    metrics,champions:counts('champion'),roles:counts('position'),queues:counts('queue')};
}

const minimumGroup=4;
const trendWindow=5;

export function byQueue(games){
  const groups=new Map();
  const ordered=[...games].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  for(const game of ordered){
    if(!game.queue||!['WIN','LOSE'].includes(game.result))continue;
    if(!groups.has(game.queue))groups.set(game.queue,[]);
    groups.get(game.queue).push(game);
  }
  return new Map([...groups].sort((a,b)=>b[1].length-a[1].length));
}

function groupPerformance(games,key){
  const groups=new Map();
  let known=0;
  for(const game of games){
    const name=game[key];
    if(!name)continue;
    known++;
    if(!groups.has(name))groups.set(name,{name,games:0,wins:0,losses:[]});
    const group=groups.get(name);
    group.games++;
    if(game.result==='WIN')group.wins++;
    else group.losses.push(game);
  }
  const eligible=[...groups.values()].filter(group=>group.games>=minimumGroup);
  const winRate=group=>group.wins/group.games;
  const best=eligible.filter(group=>winRate(group)>=.6)
    .sort((a,b)=>winRate(b)-winRate(a)||b.games-a.games)[0];
  const weak=eligible.filter(group=>group.losses.length>=3&&winRate(group)<=.4)
    .sort((a,b)=>winRate(a)-winRate(b)||b.games-a.games)[0];
  return {known,best,weak};
}

export function personalInsights(games){
  const champions=groupPerformance(games,'champion');
  const roles=groupPerformance(games,'role');
  const summarize=rows=>({
    wins:rows.filter(game=>game.result==='WIN').length,
    from:rows.at(-1).at,
    to:rows[0].at
  });
  const trend=games.length>=2*trendWindow?{
    size:trendWindow,
    recent:summarize(games.slice(0,trendWindow)),
    previous:summarize(games.slice(trendWindow,2*trendWindow))
  }:null;
  return {champions,roles,trend,minimumGroup,trendWindow};
}
