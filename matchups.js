'use strict';
const matchups=(()=>{
  const lanes=['','top','jungle','mid','adc','support'];
  // Only install an approved, patch-scoped aggregate here. Never infer a lane
  // from a champion's most common position or fall back to another patch.
  const source=null;
  function validSample(data,id,role,now){
    if(!data||!lanes[role]||!defaults.has(id)||!/^\d{1,2}\.\d{1,2}$/.test(data.patch)||
      data.patch!==data.currentPatch||data.region!=='global'||data.tier!=='emerald_plus'||
      data.queue!==420||!Number.isFinite(data.asOf)||data.asOf>now||now-data.asOf>86400000)return false;
    return true;
  }
  function shortlist(data,id,role,now=Date.now()){
    if(!validSample(data,id,role,now))return [];
    const rows=data.rows?.[id]?.[lanes[role]];
    if(!Array.isArray(rows))return [];
    const seen=new Set();
    const picks=rows.filter(row=>{
      if(!defaults.has(row?.opponent)||row.opponent===id||seen.has(row.opponent)||
        !Number.isSafeInteger(row.games)||!Number.isSafeInteger(row.wins)||
        row.games<200||row.wins<0||row.wins*2>=row.games)return false;
      seen.add(row.opponent);return true;
    }).sort((a,b)=>a.wins/a.games-b.wins/b.games||b.games-a.games);
    return picks.length>=3?picks.slice(0,5):[];
  }
  // Same patch, queue, coverage and minimum sample as the counter table.
  // An ally must be a different champion on a different, known lane.
  function allies(data,id,role,now=Date.now()){
    if(!validSample(data,id,role,now))return [];
    const rows=data.allies?.[id]?.[lanes[role]];
    if(!Array.isArray(rows))return [];
    const seen=new Set();
    return rows.filter(row=>{
      if(!defaults.has(row?.ally)||seen.has(row.ally)||row.ally===id||
        !lanes.slice(1).includes(row.lane)||row.lane===lanes[role]||
        !Number.isSafeInteger(row.games)||!Number.isSafeInteger(row.wins)||row.games<200||
        row.wins>row.games||row.wins*2<=row.games)return false;
      seen.add(row.ally);return true;
    }).sort((a,b)=>b.wins/b.games-a.wins/a.games||b.games-a.games).slice(0,5);
  }
  function link(c,role){
    const base=defaults.get(c.id);
    if(!base||!lanes[role]){
      const note=document.createElement('span');
      note.className='noStats';note.textContent='Нет данных о матчах';
      return note;
    }
    const a=document.createElement('a');
    const slug=base.id.toLowerCase();
    a.href='https://op.gg/lol/champions/'+slug+'/counters/'+lanes[role]+'?region=global&tier=emerald_plus&type=ranked';
    a.target='_blank';a.rel='noopener noreferrer';
    a.className='matchLink';
    a.innerHTML='Контрпики<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 13 13 3M4 3h9v9"/></svg>';
    a.title=base.name+' · '+labels[role]+' · OP.GG · Весь мир · Изумруд+';
    a.setAttribute('aria-label','Контрпики · '+a.title);
    const rows=shortlist(source,c.id,role);
    const links=document.createElement('div');
    links.className='scouting';
    const duo=a.cloneNode(true);
    duo.href=a.href.replace('/counters/','/synergies/');
    duo.className='allyLink';
    duo.firstChild.nodeValue='Союзники';
    duo.setAttribute('aria-label','Союзники · '+a.title);
    links.append(a,duo);
    if(!rows.length)return links;
    const block=document.createElement('details');
    block.className='counters';
    const title=document.createElement('summary');title.textContent='Контрпики';
    const info=document.createElement('p');
    info.textContent='Победы '+base.name+' · '+labels[role]+' · '+source.patch+' · Мир · Изумруд+';
    block.append(title,info);
    for(const row of rows){
      const opponent=defaults.get(row.opponent),line=document.createElement('div');
      line.innerHTML=art(opponent);
      line.append(opponent.name+' · '+(100*row.wins/row.games).toFixed(1)+'% ('+row.games+')');
      block.append(line);
    }
    const credit=document.createElement('a');
    credit.href='https://developer.riotgames.com/apis#match-v5';
    credit.textContent='Данные матчей · Riot Games';
    credit.target='_blank';credit.rel='noopener noreferrer';
    block.append(credit);
    links.replaceChildren(block,duo);
    return links;
  }
  function describeLineup(picks){
    const count=(key,value)=>picks.filter(p=>p.champ[key]===value).length;
    const ad=count('damage','AD'),ap=count('damage','AP');
    const melee=count('range','melee'),ranged=count('range','ranged');
    const lanes=labels.slice(1).filter((_,i)=>picks.some(p=>p.role===i+1));
    const missing=labels.slice(1).filter(name=>!lanes.includes(name));
    return {ad,ap,melee,ranged,lanes,missing};
  }
  return {link,shortlist,allies,describeLineup};
})();
