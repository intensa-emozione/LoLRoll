'use strict';
const matchups=(()=>{
  const lanes=['','top','jungle','mid','adc','support'];
  const inFlight=new Map(),recent=new Map();
  function load(id,role){
    const key=id+':'+role;
    const cached=recent.get(key);
    if(cached?.until>Date.now())return Promise.resolve(cached.data);
    if(!inFlight.has(key)){
      const request=fetch(sharedRoster.api+'/matchups?id='+encodeURIComponent(id)+'&role='+role,{
        credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(9500)
      }).then(response=>{
        if(!response.ok)throw Error('offline');
        return response.json();
      }).then(data=>{
        if(data.build){if(recent.size>=32)recent.delete(recent.keys().next().value);recent.set(key,{data,until:Date.now()+300000})}
        return data;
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
  function guide(target,c,role){
    if(!defaults.has(c.id)||!lanes[role]||location.protocol==='file:')return;
    const box=element('section','');
    box.className='buildGuide';
    box.dataset.champ=c.id;
    box.setAttribute('aria-label','Сборка · '+c.name+' · '+labels[role]);
    const head=element('div','');
    head.className='buildHead';
    const title=element('strong',c.name+' · '+labels[role]);
    const status=element('span','Загружаем сборку OP.GG…');
    status.setAttribute('role','status');
    head.append(title,status);box.append(head);target.append(box);
    load(c.id,role).then(data=>{
      if(!box.isConnected)return;
      if(data.id!==c.id||data.role!==role||data.tier!=='emerald_plus'||!/^\d{1,2}\.\d{1,2}$/.test(data.patch))throw Error();
      const b=data.build;
      if(!b||!Number.isFinite(b.percent)||b.percent<0||b.percent>100||!Number.isSafeInteger(b.games)||b.games<200){box.remove();return}
      const count=x=>x.toLocaleString('ru-RU'),pct=x=>x.toLocaleString('ru-RU')+'%';
      const source=element('a','OP.GG · Изумруд+ · '+data.patch);
      source.href='https://op.gg/lol/champions/'+c.id.toLowerCase()+'/build/'+lanes[role];
      source.target='_blank';source.rel='noopener noreferrer';
      status.textContent='Винрейт '+pct(b.percent)+' · '+count(b.games)+' игр';
      head.append(source);
      const grid=element('div','');grid.className='buildGrid';
      const group=label=>{
        const el=element('div','');el.className='buildGroup';
        el.append(element('h3',label));grid.append(el);return el;
      };
      function items(parent,list,ordered){
        const row=element('div','');row.className='gear';
        for(const item of list){
          if(!Number.isSafeInteger(item.id)||typeof item.name!=='string')continue;
          if(row.childElementCount&&ordered)row.append(element('span','→'));
          const icon=element('img','');
          icon.alt=icon.title=item.name;
          icon.referrerPolicy='no-referrer';
          icon.onerror=()=>icon.replaceWith(element('small',item.name));
          icon.src='https://ddragon.leagueoflegends.com/cdn/'+data.patch+'.1/img/item/'+item.id+'.png';
          row.append(icon);
        }
        parent.append(row);
      }
      if(b.start?.length||b.boots?.length){
        const start=group('Старт'+(b.boots.length?'  /  Обувь':''));
        items(start,b.start,false);
        if(b.boots.length)items(start,b.boots,false);
      }
      if(b.core?.length){
        const core=group('Рекомендуемая сборка');
        items(core,b.core,true);
        core.append(element('small',b.core.map(i=>i.name).join(' → ')));
        core.append(element('small','Винрейт сборки '+pct(b.corePercent)+' · '+count(b.coreGames)+' игр'+(b.coreGames<200?' · малая выборка':'')));
      }
      if(b.late?.length){const late=group('Поздние варианты');items(late,b.late,false)}
      if(b.spells||b.skills||b.first){
        const play=group('План игры');
        if(b.first)play.append(element('small','Уровни 1–3 · '+b.first.join(' → ')));
        if(b.skills)play.append(element('b','Приоритет  '+b.skills.join(' → ')));
        if(b.spells)play.append(element('small',b.spells.join(' + ')));
      }
      if(b.runes?.length){
        const runes=group('Руны');
        for(const [tree,...names] of b.runes){
          const line=element('small','');
          line.append(element('b',tree+' · '),names.join(' / '));runes.append(line);
        }
      }
      box.append(grid);
    }).catch(()=>{if(box.isConnected)box.remove()});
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
    if(!base||!lanes[role])return null;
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

    const icon=path=>'<svg class="scoutIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+path+'"/></svg>';
    a.insertAdjacentHTML('afterbegin',icon('M3 3l4 1 11 12-2 2L4 7zM14 19l5-5m-2 3 4 4M14 9l4-5 3-1-1 4-4 4M10 15l-3 3-2-2 3-3M5 14l5 5M7 17l-4 4'));
    duo.insertAdjacentHTML('afterbegin',icon('M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM12 6l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z'));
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
  return {link,guide,shortlist,allies,describeLineup};
})();
