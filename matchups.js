'use strict';
const matchups=(()=>{
  const lanes=['','top','jungle','mid','adc','support'];
  const inFlight=new Map(),recent=new Map();
  const pauseKey='lolroll:matchups-pause:1';
  let pause=0;
  function paused(){
    const stored=reliability.read(pauseKey,1024);
    if(Number.isFinite(stored))pause=Math.max(pause,stored);
    return pause>Date.now();
  }
  const rate=n=>Number.isFinite(n)&&n>=0&&n<=100;
  const measured=x=>rate(x?.percent)&&Number.isSafeInteger(x.games)&&x.games>0;
  // Keep the usable sections of a partial response. Never shorten an ordered build.
  function buildRows(source){
    const b={...source};
    const list=x=>Array.isArray(x)?x:[];
    const name=x=>typeof x==='string'&&x.trim().length>0;
    const names=x=>list(x).length&&x.every(name);
    const item=x=>Number.isSafeInteger(x?.id)&&x.id>0&&name(x.name);
    for(const field of ['start','boots','core','late']){
      if(!Array.isArray(b[field])||!b[field].every(item))delete b[field];
    }
    b.options=list(b.options).filter(x=>[4,5,6].includes(x?.slot))
      .map(row=>({slot:row.slot,choices:list(row.choices).filter(x=>item(x)&&measured(x))}))
      .filter(row=>row.choices.length);
    if(!Array.isArray(b.runes)||!b.runes.every(row=>names(row)&&row.length>1))delete b.runes;
    for(const field of ['first','skills','spells'])if(!names(b[field]))delete b[field];
    b.orders=list(b.orders).filter(x=>measured(x)&&names(x.order));
    b.combos=list(b.combos).filter(name);
    return b;
  }
  function load(id,role){
    const key=id+':'+role+':'+(sharedRoster.catalog?.patch||'base');
    const cached=recent.get(key);
    if(cached?.until>Date.now())return Promise.resolve(cached.data);
    if(paused())return Promise.reject(Object.assign(Error('offline'),{status:429,retryAt:pause}));
    if(!inFlight.has(key)){
      const request=fetch(sharedRoster.api+'/matchups?id='+encodeURIComponent(id)+'&role='+role,{
        credentials:'omit',referrerPolicy:'no-referrer',signal:reliability.timeout(9500)
      }).then(response=>{
        if(!response.ok){
          const error=reliability.responseError(response);
          if(error.status===429||error.retryAt){
            pause=Math.max(pause,error.retryAt||Date.now()+60000);
            reliability.write(pauseKey,pause);
          }
          throw error;
        }
        return response.json();
      }).then(data=>{
        if(data.id===id&&data.role===role&&data.tier==="emerald_plus"&&/^\d{1,2}\.\d{1,2}$/.test(data.patch)&&(data.build||data.counters?.length||data.allies?.length)){if(recent.size>=32)recent.delete(recent.keys().next().value);recent.set(key,{data,until:Date.now()+300000})}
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
  // Wait only for active folds, never for a timer on the spin clock.
  async function collapse(target){
    const folds=[...target.querySelectorAll('.guideFold:not([inert])')];
    if(!folds.length)return;
    target.inert=true;
    for(const fold of folds){
      fold.previousElementSibling.setAttribute('aria-expanded','false');
      fold.inert=true;
    }
    if(!document.hidden&&motionEnabled()){
      const animations=folds.flatMap(fold=>fold.getAnimations());
      await Promise.allSettled(animations.map(a=>a.finished));
    }
    target.inert=false;
  }
  function reserve(target,count){
    const slots=[];
    for(let i=target.childElementCount;i<count;i++){
      const slot=document.createElement('div');
      slot.className='guideSpace';
      slot.setAttribute('aria-hidden','true');
      slots.push(slot);
    }
    target.append(...slots);
  }
  let serial=0;
  function guide(target,c,role,expanded=false){
    if(!defaults.has(c.id)||!lanes[role])return;
    const box=element('section',''),head=element(expanded?'div':'button',''),fold=element('div',''),body=element('div','');
    box.className='buildGuide';
    box.dataset.champ=c.id;
    head.className='buildHead';
    const title=element('strong',c.name+' · '+labels[role]);
    const status=element('span','Загрузка…');
    status.setAttribute('role','status');
    const portrait=element('img','');
    portrait.src=basePortrait(c);portrait.alt='';
    const label=element('span','Сборка и матчи');
    label.className='guideLabel';
    head.append(portrait,title,label,status);
    const content=element('div',''),kit=element('div',''),versus=element('div','');
    let started=false;
    function showKit(){
      if(started||location.protocol==='file:'||!box.isConnected)return;
      started=true;
      kit.className='kit';
      kit.textContent='Загружаем умения Riot…';
      import('./guide.js?v=1173').then(module=>{
        if(!box.isConnected)return;
        if(!versus.childElementCount)module.matchup(versus,c,role);
        return module.showKit(kit,c.id,role,sharedRoster.catalog?.patch);
      }).catch(()=>{started=false;kit.textContent='Riot · описание умений временно недоступно.'});
    }
    content.className='guideBody';
    content.append(versus,body,kit);
    if(expanded){
      box.append(head,content);
    }else{
      head.type='button';
      fold.id='guide-'+(++serial);
      fold.className='guideFold';fold.inert=true;
      head.setAttribute('aria-controls',fold.id);
      head.setAttribute('aria-expanded','false');
      fold.append(content);box.append(head,fold);
      // Track natural size even when clipped; no per-frame measurements.
      const sizes=new ResizeObserver(([entry])=>{
        fold.style.setProperty('--content-height',Math.ceil(entry.contentRect.height)+'px');
      });
      sizes.observe(content);
      head.onclick=()=>{
        const open=fold.inert;
        head.setAttribute('aria-expanded',String(open));
        fold.inert=!open;
        if(open)showKit();
      };
    }
    target.append(box);
    if(expanded)showKit();
    const offline=location.protocol==='file:';
    function unavailable(limited=false){
      status.textContent='OP.GG';
      const note=element('div',offline?'Статистика доступна в онлайн-версии.':
        limited?'Лимит запросов OP.GG. Повторите позже.':'OP.GG не ответил для этой роли.');
      note.className='guideMeta';
      body.replaceChildren(note);
    }
    async function refresh(){
      body.replaceChildren(element('p','Загружаем данные OP.GG…'));
      for(let attempt=0;attempt<2;attempt++){
        let data;
        try{data=await load(c.id,role)}
        catch(error){
          if(!box.isConnected)return;
          if(error.status===429||error.retryAt>Date.now())return unavailable(true);
          if(attempt||error.status<500||!navigator.onLine||document.hidden)break;
          await new Promise(resolve=>setTimeout(resolve,900+Math.random()*450));
          if(!box.isConnected||document.hidden)return unavailable();
          continue;
        }
        if(!box.isConnected)return;
        if(data?.id!==c.id||data.role!==role||data.tier!=='emerald_plus'||!/^\d{1,2}\.\d{1,2}$/.test(data.patch))break;
        render(data);
        return;
      }
      unavailable();
    }
    function render(data){
      const b=buildRows(data.build);
      const count=x=>x.toLocaleString('ru-RU'),pct=x=>x.toLocaleString('ru-RU')+'%';
      const valid=measured(b)&&b.games>=200;
      status.textContent=valid?'Винрейт '+pct(b.percent):'OP.GG';
      const meta=element('div','');
      meta.className='guideMeta';
      meta.append(element('span','OP.GG'),element('span','Изумруд+ · Патч '+data.patch));
      if(valid)meta.append(element('span',count(b.games)+' игр'));
      for(const [caption,value] of [['Выбор',b.pickPercent],['Бан',b.banPercent]]){
        if(rate(value))meta.append(element('b',caption+' '+pct(value)));
      }
      const sample=x=>'Победы '+pct(x.percent)+' · '+count(x.games)+' игр'+(x.games<200?' · малая выборка':'');
      const day=Date.parse(data.date);
      if(Number.isFinite(day)){
        const age=Math.floor((Date.now()-day)/86400000);
        meta.append(element('span',new Date(day).toLocaleDateString('ru-RU',{timeZone:'UTC'})+' · '+(age<=0?'сегодня':age+' дн. назад')));
      }
      body.replaceChildren(meta);
      const grid=element('div','');grid.className='buildGrid';
      const group=label=>{
        const el=element('div','');el.className='buildGroup';
        el.append(element('h3',label));grid.append(el);return el;
      };
      function items(parent,list,ordered){
        const row=element('div','');row.className='gear';
        for(const item of list){
          if(row.childElementCount&&ordered)row.append(element('span','→'));
          const icon=element('img','');
          icon.alt=icon.title=item.name;
          icon.loading='lazy';icon.referrerPolicy='no-referrer';
          icon.onerror=()=>icon.replaceWith(element('small',item.name));
          icon.src='https://ddragon.leagueoflegends.com/cdn/'+data.patch+'.1/img/item/'+item.id+'.png';
          row.append(icon);
        }
        parent.append(row);
      }
      body.append(grid);
      const equipment=group('Предметы');
      equipment.classList.add('equipment');
      const opening=element('div','');opening.className='openingItems';
      equipment.append(opening);
      for(const [title,list] of [['Старт',b.start],['Обувь',b.boots],['Основная сборка',b.core],['Поздние варианты',b.options?.length?null:b.late]]){
        if(!list?.length)continue;
        const col=element('div','');
        col.append(element('b',title));
        items(col,list,list===b.core);
        col.append(element('small',list.map(i=>i.name).join(list===b.core?' → ':' · ')));
        if(list===b.core&&rate(b.corePercent)&&Number.isSafeInteger(b.coreGames)&&b.coreGames>0)
          col.append(element('small',sample({percent:b.corePercent,games:b.coreGames})));
        opening.append(col);
      }
      if(!opening.childElementCount)opening.remove();
      if(!opening.childElementCount&&!b.options?.length)equipment.remove();
      if(b.options?.length){
        const slots=element('div','');slots.className='gearOptions';
        for(const row of b.options){
          const col=element('div','');col.append(element('h3',row.slot+'-й предмет'));
          for(const item of row.choices){
            const line=element('div','');
            items(line,[item],false);
            const text=element('div',item.name);text.append(element('small',sample(item)));
            line.append(text);col.append(line);
          }
          slots.append(col);
        }
        equipment.append(slots,element('small','OP.GG · варианты по слотам из разных сборок. Частота побед зависит от стадии игры.'));
      }
      if(b.runes?.length){
        const runes=group('Руны');
        for(const [tree,...names] of b.runes){
          const line=element('small','');
          line.append(element('b',tree+' · '),names.join(' / '));runes.append(line);
        }
        if(measured(b.runeStats)){
          const r=b.runeStats;
          runes.append(element('small',sample(r)+(rate(r.pick)?' · выбор '+pct(r.pick):'')));
        }
      }

      if(b.spells||b.skills||b.first||b.orders?.length||b.combos?.length){
        const play=group('План игры');
        if(b.first)play.append(element('small','Уровни 1–3 · '+b.first.join(' → ')));
        if(b.skills)play.append(element('b','Приоритет  '+b.skills.join(' → ')));
        if(b.spells)play.append(element('small',b.spells.join(' + ')));
        if(b.orders?.length||b.combos?.length){
          const sequences=element('div','');sequences.className='guidePlans';
          if(b.orders?.length){
            const block=element('div','');block.append(element('h3','Прокачка по уровням'));
            for(const [i,row] of b.orders.entries()){
              const line=element('div','');line.className='levelPath';
              for(const [level,key] of row.order.entries()){
                const step=element('b',key);step.dataset.skill=key;step.append(element('small',level+1));line.append(step);
              }
              block.append(line,element('small',(i?'Вариант · ':'')+sample(row)));
            }
            sequences.append(block);
          }
          if(b.combos?.length){
            const block=element('div','');block.append(element('h3','Комбо · OP.GG · '+labels[role]));
            for(const combo of b.combos)block.append(element('strong',combo));
            if(b.combos.some(x=>x.split(' → ').includes('A')))block.append(element('small','A — автоатака'));
            sequences.append(block);
          }
          play.append(sequences);
        }
      }
      function section(title,caption,rows){
        const group=element('div','');
        group.className='matchGroup';
        group.append(element('h3',title),element('small',caption));
        const seen=new Set();
        for(const row of Array.isArray(rows)?rows:[]){
          const champ=defaults.get(row?.id);
          if(!champ||champ.id===c.id||seen.has(champ.id)||!Number.isSafeInteger(row.games)||row.games<200||
             !Number.isInteger(row.percent)||row.percent<0||row.percent>100)continue;
          const line=element('div','');
          line.className='opRow';
          const image=document.createElement('img');
          image.alt='';image.loading='lazy';
          image.src=basePortrait(champ);
          line.append(image,element('span',champ.name),element('b',row.percent+'%'),
            element('small',row.games.toLocaleString('ru-RU')+' игр'));
          group.append(line);
          seen.add(champ.id);
          if(seen.size===5)break;
        }

        if(!seen.size)group.append(element('small','Недостаточно матчей'));
        return group;
      }
      const pairs=element('div','');pairs.className='matchPairs';
      const lane=lanes[data.allyRole]&&data.allyRole!==role?labels[data.allyRole]:'';
      pairs.append(section('Контрпики','Винрейт соперника против вас',data.counters),
        section('Союзники'+(lane?' · '+lane:''),'Винрейт пары в одной команде',data.allies));
      body.append(pairs);
    }
    if(offline)unavailable();else refresh();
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
  function describeLineup(picks){
    const count=(key,value)=>picks.filter(p=>p.champ[key]===value).length;
    const ad=count('damage','AD'),ap=count('damage','AP');
    const melee=count('range','melee'),ranged=count('range','ranged');
    const lanes=labels.slice(1).filter((_,i)=>picks.some(p=>p.role===i+1));
    const missing=labels.slice(1).filter(name=>!lanes.includes(name));
    return {ad,ap,melee,ranged,lanes,missing};
  }
  return {load,guide,collapse,reserve,shortlist,allies,describeLineup};
})();
