// /matchups reports counters on the queried lane and just one partner lane.
// Invert the latter to bound a draft to at most three existing guide keys.
const partner=[0,2,3,2,5,4];
const lanes=[1,2,3,4,5];
export function sources(picks,role){
  return picks.filter(p=>p.ally?partner[p.role]===role:p.role===role);
}

function sample(games,wins){
  return Number.isSafeInteger(games)&&games>=200&&Number.isSafeInteger(wins)&&wins>=0&&wins<=games;
}
export function rank(cards,role,picks,replies,catalog){
  const taken=new Set(picks.map(p=>p.id));
  const candidates=cards.filter(c=>c.roles.includes(role)&&!taken.has(c.id));
  const eligible=new Map(candidates.map(c=>[c.id,c]));
  const valid=replies.filter(({pick,data})=>data&&data.id===pick.id&&data.role===pick.role&&
    data.tier==='emerald_plus'&&typeof data.patch==='string'&&/^\d{1,2}\.\d{1,2}$/.test(data.patch)&&
    !data.archive&&(!pick.ally||data.allyRole===role));
  const expected=catalog?.patch.split('.').slice(0,2).join('.');
  const patch=expected||valid.map(({data})=>data.patch).sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))[0];
  const pairs=new Map(),used=new Set();
  for(const {pick,data} of valid){
    if(data.patch!==patch)continue;
    const rows=pick.ally?data.allies:data.counters;
    if(!Array.isArray(rows))continue;
    for(const row of rows){
      if(!eligible.has(row?.id)||!Number.isSafeInteger(row.games)||row.games<200||
        !Number.isInteger(row.percent)||row.percent<=50||row.percent>100)continue;
      if(!pairs.has(row.id))pairs.set(row.id,new Map());
      const links=pairs.get(row.id);
      if(links.has(pick.id))continue;
      links.set(pick.id,{pick,percent:row.percent,games:row.games});
      used.add(pick.id);
    }
  }
  const byName=(a,b)=>a.card.name.localeCompare(b.card.name,'ru');
  const results=Array.from(pairs,([id,links])=>({
    card:eligible.get(id),links:[...links.values()],
    floor:Math.min(...Array.from(links.values(),v=>v.percent)),
    sample:Math.min(...Array.from(links.values(),v=>v.games))
  })).sort((a,b)=>b.links.length-a.links.length||b.floor-a.floor||b.sample-a.sample||byName(a,b));
  // Individual lane statistics have no declared OP.GG patch or rank. Keep them separate.
  if(!results.length&&catalog?.stats&&catalog.statsAt!==0){
    for(const card of candidates){
      const row=catalog.stats[card.id]?.[role];
      if(!Array.isArray(row)||!sample(row[1],row[0]))continue;
      results.push({card,percent:100*row[0]/row[1],games:row[1]});
    }
    results.sort((a,b)=>b.percent-a.percent||b.games-a.games||byName(a,b));
  }
  return {patch,used,results:results.slice(0,5),unverified:!expected,
    failed:valid.length!==replies.length,mismatch:valid.some(({data})=>data.patch!==patch)};
}

function node(tag,text=''){
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
}
function portrait(card){
  const img=node('img');
  img.alt='';img.dataset.portrait=card.id;
  return img;
}
const plural=new Intl.PluralRules('ru-RU');
const count=n=>n.toLocaleString('ru-RU')+' '+({one:'игра',few:'игры'}[plural.select(n)]||'игр');
const team=ally=>ally?'Союзник':'Соперник';
const roles=()=>lanes.map(r=>'<button data-lane="'+r+'">'+icon(r)+'<span>'+labels[r]+'</span></button>').join('');
const official=card=>defaults.has(card.id);

let start;
export function openDraft(dialog){
  start??=setup(dialog);
  start();
}
function setup(dialog){
  const body=$('draftBody');
  body.removeAttribute('role');
  body.innerHTML=`
    <div id="draftBoard">
      <section>
        <h3>Моя роль</h3>
        <div id="draftRoles" role="group" aria-label="Моя роль">${roles()}</div>
        <div id="draftTeams"></div>
        <div class="draftActions"><button id="draftReset">Сбросить</button>
          <button id="draftRun">Подобрать</button></div>
      </section>
      <section id="draftReport" tabindex="-1">
        <h3>Мой пик</h3>
        <div role="status" id="draftStatus"></div>
        <ol id="draftResults"></ol>
        <details><summary>Как устроен подбор</summary>
          OP.GG · Изумруд+. Гайд соперника даёт контрпики на вашей позиции.
          Гайды союзников показывают отдельные пары ролей. В отбор идут только пары
          с показанным винрейтом выше 50% и от 200 игр. Выше чемпион с большим числом таких пар,
          затем с более высоким минимальным винрейтом в них, затем с большей минимальной выборкой.
          Проценты округлены источником. Это показатели отдельных пар, а не прогноз победы команды.
        </details>
      </section>
    </div>
    <section id="draftPicker" hidden>
      <div class="draftActions"><button id="draftBack">${icon('back')}Назад</button>
        <h3 id="draftTarget"></h3></div>
      <input id="draftQuery" type="search" autocomplete="off" placeholder="Поиск по имени" aria-label="Поиск по имени">
      <div id="draftOptions"></div>
    </section>`;
  const board=$('draftBoard'),picker=$('draftPicker'),query=$('draftQuery'),options=$('draftOptions');
  const run=$('draftRun'),status=$('draftStatus'),results=$('draftResults'),teams=$('draftTeams');
  const buttons=[...$('draftRoles').children];
  const slots=lanes.flatMap(role=>[true,false].map(ally=>({role,ally,id:null})));
  let role=3,editing,serial=0,previous;
  const picks=()=>slots.filter(s=>s.id);
  const target=s=>team(s.ally)+' · '+labels[s.role];
  function hint(message=''){
    ++serial;previous=null;
    run.disabled=false;
    results.replaceChildren();
    const partners=lanes.filter(r=>partner[r]===role).map(r=>labels[r]);
    const text='Для контрпиков выберите соперника на позиции «'+labels[role]+'».'+
      (partners.length?' Для синергии укажите союзников ('+partners.join(', ')+').':' Для этой роли в гайдах союзников нет синергий.')+
      ' Остальные пики исключим из выдачи. Без данных по парам покажем статистику роли, если она доступна.';
    status.textContent=message||text;
  }
  function draw(){
    for(const b of buttons)b.setAttribute('aria-pressed',String(+b.dataset.lane===role));
    teams.replaceChildren(node('h3','Союзники'),node('span'),node('h3','Соперники'));
    for(const slot of slots){
      if(slot.ally&&slot.role===role){
        teams.append(node('strong','Ваш пик'));
        continue;
      }
      if(!slot.ally){
        const lane=node('span');
        lane.title=labels[slot.role];
        lane.innerHTML=icon(slot.role);
        teams.append(lane);
      }
      const card=lookup.get(slot.id),wrap=node('div'),select=node('button');
      slot.button=select;
      select.setAttribute('aria-label',target(slot)+(card?' · заменить '+card.name:' · выбрать'));
      select.onclick=()=>{
        editing=slot;
        $('draftTarget').textContent=target(slot);
        board.hidden=true;picker.hidden=false;
        query.value='';filter();
        dialog.scrollTop=0;query.focus();
      };
      wrap.append(select);
      if(card){
        select.append(portrait(card),node('span',card.name));
        const remove=node('button','×');
        remove.setAttribute('aria-label','Убрать '+card.name+' · '+target(slot));
        remove.onclick=()=>{slot.id=null;hint();draw();slot.button.focus()};
        wrap.append(remove);
      }else select.textContent='+ '+labels[slot.role];
      teams.append(wrap);
    }
    observePortraits(teams);
  }
  for(const button of buttons)button.onclick=()=>{
    const next=+button.dataset.lane;
    if(next===role)return;
    const occupied=slots.find(s=>s.ally&&s.role===next&&s.id);
    if(occupied){
      hint('Сначала освободите позицию «'+labels[next]+'».');
      occupied.button.nextElementSibling.focus();
      return;
    }
    role=next;draw();hint();
  };
  function filter(){
    const taken=new Set(picks().map(s=>s.id));
    const list=findChampions(normalizeName(query.value)).filter(c=>official(c)&&
      c.roles.includes(editing.role)&&!taken.has(c.id));
    options.replaceChildren();
    for(const c of list){
      const choice=node('button');
      choice.dataset.id=c.id;
      choice.append(portrait(c),node('span',c.name));
      choice.onclick=()=>{editing.id=c.id;hint();back()};
      options.append(choice);
    }
    if(!list.length)options.append(node('p','Свободных чемпионов с таким именем на этой позиции нет.'));
    observePortraits(options);
  }
  function back(){
    picker.hidden=true;board.hidden=false;
    options.replaceChildren();draw();
    editing.button.focus();editing=null;
  }
  query.oninput=filter;
  query.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==='Enter'||e.key==='ArrowDown'){
      e.preventDefault();
      if(e.key==='Enter')options.querySelector('button')?.click();
      else options.querySelector('button')?.focus();
    }
  };
  $('draftBack').onclick=back;
  dialog.addEventListener('cancel',e=>{if(editing){e.preventDefault();back()}});
  $('draftReset').onclick=()=>{for(const s of slots)s.id=null;draw();hint()};
  function report(replies){
    previous=replies;
    const catalog=sharedRoster.catalog,chosen=picks();
    const ranked=rank(champions.filter(official),role,chosen,replies,catalog);
    const notes=[];
    if(ranked.failed)notes.push('Часть гайдов недоступна. Можно повторить подбор.');
    if(ranked.mismatch)notes.push('Патчи различаются. Несовпадающие данные пропущены.');
    if(ranked.used.size){
      notes.push('OP.GG · Изумруд+ · патч гайдов '+ranked.patch+
        (ranked.unverified?' (версия Riot не подтверждена)':''));
      const skipped=chosen.filter(s=>!ranked.used.has(s.id)).map(s=>lookup.get(s.id).name);
      if(skipped.length)notes.push('· Частичные данные. Без подходящих пар — '+skipped.join(', ')+'.');
    }else{
      if(chosen.length)notes.push('Нет подходящих данных по парам. Выбранные чемпионы исключены.');
      if(ranked.results.length){
        const archive=catalog.statsAt!=null||Date.now()-catalog.at>=1800000;
        notes.push('Только винрейт на позиции «'+labels[role]+'» · OP.GG · от 200 игр. Патч выборки не указан. '+
          (archive?'Архив':'Каталог')+' Riot '+(catalog.statsPatch||catalog.patch)+'.');
      }else notes.push('Нет статистики для этой роли. Проверьте соединение или повторите подбор позже.');
    }
    run.disabled=false;
    status.textContent=notes.join(' ');
    results.replaceChildren();
    ranked.results.forEach(({card,links,percent,games},i)=>{
      const item=node('li'),info=node('div');
      info.append(node('b',card.name));
      if(links){
        for(const link of links){
          const line=node('small',(link.pick.ally?'В паре с ':'Против ')+lookup.get(link.pick.id).name+
            ' · '+link.percent+'% · '+count(link.games));
          line.className=link.pick.ally?'synergy':'counter';
          info.append(line);
        }
      }else info.append(node('small',percent.toLocaleString('ru-RU',{maximumFractionDigits:2})+'% · '+count(games)));
      item.append(node('span',String(i+1)),portrait(card),info);
      results.append(item);
    });
    observePortraits(results);
  }
  run.onclick=async()=>{
    previous=null;
    const token=++serial;
    run.disabled=true;
    results.replaceChildren();
    status.textContent='Проверяем пары OP.GG…';
    $('draftReport').focus({preventScroll:true});
    $('draftReport').scrollIntoView({block:'nearest'});
    const replies=await Promise.all(sources(picks(),role).map(async pick=>{
      for(let attempt=0;attempt<2;attempt++){
        try{return {pick,data:await matchups.load(pick.id,pick.role)}}
        catch(error){
          if(attempt||error.status<500||!navigator.onLine||token!==serial)break;
          await new Promise(resolve=>setTimeout(resolve,900+Math.random()*450));
          if(token!==serial||!dialog.open)break;
        }
      }
      return {pick};
    }));
    if(token===serial&&dialog.open)report(replies);
  };
  function update(){
    let removed=false;
    for(const slot of picks()){
      if(!lookup.get(slot.id)?.roles.includes(slot.role)){
        slot.id=null;removed=true;
      }
    }
    if(removed)hint('Каталог изменился. Недоступные пики сняты.');
    else if(previous)report(previous);
    if(editing){
      const id=document.activeElement.dataset.id;
      filter();
      if(id)([...options.children].find(b=>b.dataset.id===id)||query).focus({preventScroll:true});
    }else{
      const active=slots.find(s=>s.button?.parentNode?.contains(document.activeElement));
      const remove=active&&active.button!==document.activeElement;
      draw();
      if(active)(remove&&active.button.nextElementSibling||active.button).focus({preventScroll:true});
    }
  }
  document.addEventListener('lolroll:roster',()=>{if(dialog.open)update()});
  dialog.addEventListener('close',()=>{++serial});
  return ()=>{
    editing=null;picker.hidden=true;board.hidden=false;
    hint();update();dialog.scrollTop=0;buttons[role-1].focus({preventScroll:true});
  };
}
