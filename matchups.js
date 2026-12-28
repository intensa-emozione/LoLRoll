'use strict';
const matchups=(()=>{
  const lanes=['','top','jungle','mid','adc','support'];
  const inFlight=new Map();
  function load(id,role){
    const key=id+':'+role;
    if(!inFlight.has(key)){
      const request=fetch(sharedRoster.api+'/matchups?id='+encodeURIComponent(id)+'&role='+role,{
        credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(9500)
      }).then(response=>{
        if(!response.ok)throw Error('offline');
        return response.json();
      }).finally(()=>inFlight.delete(key));
      inFlight.set(key,request);
    }
    return inFlight.get(key);
  }
  function element(tag,text){
    const node=document.createElement(tag);
    node.textContent=text;
    return node;
  }
  async function showStats(c,role,links,duoFirst){
    const dialog=document.createElement('dialog');
    dialog.className='opStats';
    dialog.setAttribute('aria-label','Статистика OP.GG');
    const head=element('div','');
    head.className='opHeading';
    const close=element('button','×');
    close.setAttribute('aria-label','Закрыть статистику');
    close.onclick=()=>dialog.close();
    head.append(element('h2',c.name+' · '+labels[role]),close);
    const status=element('p','Загружаем статистику OP.GG…');
    status.setAttribute('role','status');
    const body=element('div','');
    const sources=links.cloneNode(true);
    sources.prepend(element('span','OP.GG'));
    dialog.append(head,status,body,sources);
    dialog.onclose=()=>dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
    try{
      const data=await load(c.id,role);
      if(!dialog.open)return;
      if(data.id!==c.id || data.role!==role || data.tier!=='emerald_plus' ||
         !/^\d{1,2}\.\d{1,2}$/.test(data.patch)||!/^\d{4}-\d{2}-\d{2}$/.test(data.date)||
         !Number.isInteger(data.allyRole)||!lanes[data.allyRole]||data.allyRole===role)throw Error('data');
      status.textContent='Рейтинг · Изумруд+ · от 200 игр · Патч '+data.patch+' · '+data.date.split('-').reverse().join('.');
      function section(title,caption,rows){
        const group=element('section','');
        group.append(element('h3',title),element('small',caption));
        const seen=new Set();
        for(const row of Array.isArray(rows)?rows:[]){
          const champ=defaults.get(row?.id);
          if(!champ||champ.id===c.id||seen.has(champ.id)||!Number.isSafeInteger(row.games)||row.games<200||
             !Number.isInteger(row.percent)||row.percent<0||row.percent>100)continue;
          const line=element('div','');
          line.className='opRow';
          const image=document.createElement('img');
          image.alt='';
          image.src=basePortrait(champ);
          line.append(image,element('span',champ.name),element('b',row.percent+'%'),
            element('small',row.games.toLocaleString('ru-RU')+' игр'));
          group.append(line);
          seen.add(champ.id);
          if(seen.size===5)break;
        }
        if(!seen.size)group.append(element('p','Нет данных с выборкой от 200 игр.'));
        return group;
      }
      const counters=section('Контрпики','Винрейт соперника против вашего чемпиона',data.counters);
      const allies=section('Союзники · '+labels[data.allyRole],'Винрейт пары в одной команде',data.allies);
      body.append(...(duoFirst?[allies,counters]:[counters,allies]));
    }catch{
      status.textContent='Статистика временно недоступна. Откройте нужный раздел на OP.GG.';
    }
  }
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

    const links=document.createElement('div');
    links.className='scouting';
    const duo=a.cloneNode(true);
    duo.href=a.href.replace('/counters/','/synergies/');
    duo.className='allyLink';
    duo.firstChild.nodeValue='Союзники';
    duo.setAttribute('aria-label','Союзники · '+a.title);
    links.append(a,duo);
    if(location.protocol!=='file:'){
      for(const link of [a,duo]){
        link.querySelector('svg')?.remove();
        link.setAttribute('aria-haspopup','dialog');
        link.onclick=event=>{
          if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
          event.preventDefault();
          showStats(base,role,links,link===duo);
        };
      }
    }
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
