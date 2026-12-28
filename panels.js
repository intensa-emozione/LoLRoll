'use strict';
let dirty=false;
const aliases={MonkeyKing:'Wukong',Nunu:'Nunu and Willump',Renata:'Renata Glasc'};
const normalizeName=name=>name.toLowerCase().replaceAll('ё','е').replace(/[^a-zа-я0-9]/g,'');
function findChampions(q){
  return champions.filter(c=>[c.name,c.id,aliases[c.id],defaults.get(c.id)?.name]
    .some(name=>name&&normalizeName(name).includes(q)));
}
function changePool(items,include){
  for(const c of items){
    if(include)excluded.delete(c.id);
    else if(excluded.size<champions.length-1)excluded.add(c.id);
  }
  dirty=true;refreshPool();persist();renderList();
}
function renderList(){
  const top=$('list').scrollTop,active=document.activeElement;
  const row=active.closest('.row')?.dataset.id;
  const bottom=$('bottom').contains(active);
  const q=normalizeName($('search').value);
  visible=findChampions(q);
  $('count').textContent='Выбрано '+pool.length+' из '+champions.length;
  const include=visible.some(c=>excluded.has(c.id));
  $('toggle').textContent=(include?'Добавить':'Исключить')+(q?' ('+visible.length+')':' все');
  $('toggle').disabled=!visible.length||(!include&&pool.length<=visible.length);
  $('toggle').style.opacity=$('toggle').disabled ? .4 : 1;
  $('toggle').onclick=()=>changePool(visible,include);
  $('list').innerHTML=visible.map(c=>`<div class="row" data-id="${c.id}">
    <label><input type="checkbox" ${excluded.has(c.id)?'':'checked'} ${pool.length===1&&c===pool[0]?'disabled':''}>
    ${art(c)}<span>${effectFor(c)?'<b class="star" aria-label="Легендарный" title="Легендарный">✦</b> ':''}${c.name}<small>${c.roles.map(i=>labels[i]).join(' · ')}</small></span></label>
</div>`).join('')||($('rosterStatus').textContent?'':'<p class="empty">Никого не нашли</p>');
  $('bottom').innerHTML='<span>Найдено '+visible.length+'</span><button id="reset">Выбрать всех</button>';
  if(q&&visible.length){
    const only=document.createElement('button');
    only.id='only';only.textContent='Только найденные';
    only.onclick=()=>{
      excluded.clear();
      changePool(champions.filter(c=>!visible.includes(c)),false);
    };
    $('bottom').prepend(only);
  }
  $('list').scrollTop=top;
  if(row||bottom){
    const target=row?$('list').querySelector('[data-id="'+row+'"] input'):$(active.id);
    (target&&!target.disabled?target:$('search')).focus({preventScroll:true});
  }
  $('reset').onclick=()=>changePool(champions,true);
}
$('list').onchange=e=>{
  if(e.target.type!=='checkbox')return;
  const id=e.target.closest('.row').dataset.id;
  changePool([lookup.get(id)],e.target.checked);
  $('list').querySelector('[data-id="'+id+'"] input')?.focus({preventScroll:true});
};
$('search').oninput=()=>{renderList();$('list').scrollTop=0};
$('library').onclick=()=>{
  $('journal').hidden=true;
  $('heading').textContent='Чемпионы';
  $('catalog').hidden=false;
  $('search').value='';
  renderList();
  $('panel').showModal();$('list').scrollTop=0;
};
const journal=(()=>{
  const key='lolroll-my-room-draws-1';
  let sessionLog=[],memoryOnly=false;
  function load(){
    if(memoryOnly)return sessionLog;
    try{
      const entries=JSON.parse(localStorage.getItem(key)||'[]');
      if(Array.isArray(entries))return entries.filter(e=>typeof e?.id==='string'&&Number.isInteger(e.r)&&
        e.r>=1&&e.r<=5&&Number.isFinite(e.time)&&Math.abs(e.time)<8.64e15).slice(0,50);
    }catch{}
    return sessionLog;
  }
  function store(entries){
    sessionLog=entries;
    try{localStorage.setItem(key,JSON.stringify(entries))}
    catch{memoryOnly=true}
  }
  function record({champ,role},time,reroll){
    const log=load();
    // A server finish timestamp is enough to suppress duplicate restores.
    try{
      if(sessionStorage.getItem('lolroll-last-finish')===String(time))return;
      sessionStorage.setItem('lolroll-last-finish',String(time));
    }catch{}
    if(log.some(e=>e.time===time))return;
    store([{id:champ.id,r:role,time,reroll,legendary:!!effectFor(champ,role)},...log].slice(0,50));
  }
  function open(team=false,collection=false){
    $('catalog').hidden=true;$('journal').hidden=false;
    $('heading').textContent='Мои результаты';
    const log=team?load():prefs.history;
    const counts=new Map();
    for(const entry of log){
      if(!counts.has(entry.id))counts.set(entry.id,[]);
      counts.get(entry.id).push(entry);
    }
    const stat=(n,text)=>'<span><b>'+n+'</b>'+text+'</span>';
    const legends=log.filter(x=>x.legendary===true).length;
    const byRole=labels.slice(1).map((name,i)=>{
      const n=log.filter(x=>x.r===i+1).length;
      return '<span title="'+name+'">'+icon(i+1)+name+' <b>'+n+'</b></span>';
    }).join('');
    $('journal').innerHTML=`<div class="tabs"><button id="soloLog" aria-pressed="${!team}">Одиночная</button>
      <button id="roomLog" aria-pressed="${team}">В комнате</button></div>
      <div class="totals">${stat(log.length,'Броски')}${stat(counts.size,'Чемпионы')}${stat(log.length-counts.size,'Повторы')}${stat(legends,'Легенды')}</div>
      <div class="roleStats">${byRole}</div>
      <div class="tabs"><button id="recent" aria-pressed="${!collection}">Последние</button>
      <button id="collection" aria-pressed="${collection}">Коллекция</button></div>`;
    $('soloLog').onclick=()=>open(false,collection);$('roomLog').onclick=()=>open(true,collection);
    $('recent').onclick=()=>open(team);$('collection').onclick=()=>open(team,true);
    const groups=[...counts.values()].sort((a,b)=>b.length-a.length);
    const items=collection?groups:log.map(e=>[e]);
    $('list').innerHTML=items.map(group=>{
      const {id,r,time,reroll}=group[0],c=lookup.get(id);
      const rare=group.some(x=>x.legendary===true);
      const detail=collection?[...new Set(group.map(x=>labels[x.r]))].join(' · '):labels[r]+(reroll?' · Замена':'');
      const right=collection?'× '+group.length:new Date(time).toLocaleString('ru',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
      return `<div class="row ${rare?'rareRow':''}">${c?art(c):''}<span>${rare?'✦ ':''}${c?.name||'Карточка удалена'}<small>${detail}</small></span><small>${right}</small></div>`;
    }).join('')||'<p class="empty">Здесь появятся ваши результаты.</p>';
    $('bottom').innerHTML='<span>Последние 50 · '+(memoryOnly&&team?'В этой вкладке':'В этом браузере')+'</span>'+
      (log.length?'<button id="clear">Очистить</button>':'');
    if($('clear'))$('clear').onclick=()=>{
      $('clear').textContent='Удалить эту историю?';
      $('clear').onclick=()=>{if(team)store([]);else{prefs.history=[];persist()}open(team,collection)};
    };
    if(!$('panel').open)$('panel').showModal();
    $('list').scrollTop=0;
  }
  return {record,open};
})();
$('past').onclick=()=>journal.open();
$('teamHistory').onclick=()=>journal.open(true);
$('panel').onclose=()=>{if(dirty){preview();dirty=false}};
$('panel').onclick=e=>{
  if(e.target!==$('panel'))return;
  const {left,right,top,bottom}=e.target.getBoundingClientRect();
  if(e.clientX<left||e.clientX>right||e.clientY<top||e.clientY>bottom)$('panel').close();
};
$('close').onclick=()=>$('panel').close();

(()=>{
  const dialog=$('directory'),grid=$('bookGrid'),query=$('bookQuery'),roles=$('bookRoles'),view=$('bookGuide');
  let selected,top=0;
  const lane=$('laneFilter'),win=$('winFilter');
  lane.onchange=win.onchange=()=>{cards();grid.scrollTop=0};
  const catalogData=()=>typeof sharedRoster==='undefined'?null:sharedRoster.catalog;
  function rate(c){
    const role=Number(lane.value)||c.roles[0];
    const sample=catalogData()?.stats?.[c.id]?.[role];
    if(!Array.isArray(sample))return null;
    const [wins,n]=sample;
    if(!Number.isSafeInteger(n)||n<200||!Number.isSafeInteger(wins)||wins<0||wins>n)return null;
    return {role,value:100*wins/n,n};
  }
  function showGrid(){
    view.hidden=roles.hidden=$('bookBack').hidden=true;
    $('bookSearch').hidden=grid.hidden=false;
    view.replaceChildren();roles.replaceChildren();
    $('bookTitle').textContent='Статистика чемпиона';
  }
  function cards(){
    const meta=catalogData(),role=Number(lane.value),min=Number(win.value);
    const ago=meta&&Math.max(0,Math.floor((Date.now()-meta.at)/60000));
    $('metaStatus').textContent=meta?'Riot '+meta.patch+' · OP.GG · '+(ago>=30?'архив · ':'')+ago+' мин назад':'Локальный каталог · винрейты пока недоступны';
    const list=findChampions(normalizeName(query.value)).filter(c=>(!role||c.roles.includes(role))&&(!min||rate(c)?.value>=min));
    if(win.value!=='az')list.sort((a,b)=>{
      const x=rate(a),y=rate(b);
      if(!x||!y)return Number(!!y)-Number(!!x);
      return (x.value-y.value)*(win.value==='up'?1:-1);
    });
    const nodes=document.createDocumentFragment();
    $('bookCount').textContent=list.length+' / '+champions.length;
    for(const c of list){
      const card=document.createElement('button');
      card.dataset.champ=c.id;
      const name=document.createElement('span');
      name.textContent=c.name;
      const wr=rate(c);
      if(wr){
        const tag=document.createElement('small');
        tag.textContent=labels[wr.role]+' · '+wr.value.toFixed(1)+'%';
        card.title=wr.n.toLocaleString('ru')+' игр · OP.GG';
        name.append(tag);
      }
      const src=basePortrait(c);
      if(src){
        const img=new Image();
        img.loading='lazy';img.decoding='async';img.alt='';
        img.onerror=()=>img.remove();img.src=src;card.append(img);
      }
      card.append(name);
      card.onclick=()=>{
        top=grid.scrollTop;
        selected=c.id;
        showChampion(c);
      };
      nodes.append(card);
    }
    if(!list.length){
      const empty=document.createElement('p');
      empty.className='empty';empty.textContent='Чемпионы не найдены';
      nodes.append(empty);
    }
    grid.replaceChildren(nodes);
  }
  function showChampion(c){
    $('bookSearch').hidden=grid.hidden=true;
    view.hidden=$('bookBack').hidden=false;
    $('bookTitle').textContent=c.name;
    roles.replaceChildren();view.replaceChildren();
    roles.hidden=!defaults.has(c.id);
    if(roles.hidden){
      const note=document.createElement('p');
      note.className='empty';
      note.textContent='Пользовательская карта · '+c.roles.map(i=>labels[i]).join(', ')+'. В OP.GG нет статистики этой карты.';
      view.append(note);$('bookBack').focus();return;
    }
    function choose(role){
      for(const btn of roles.children)btn.setAttribute('aria-pressed',String(Number(btn.value)===role));
      view.replaceChildren();view.scrollTop=0;
      matchups.guide(view,c,role,true);
    }
    const available=new Set([...c.roles,...defaults.get(c.id).roles]);
    for(const role of available){
      const btn=document.createElement('button');
      btn.value=role;btn.innerHTML=icon(role)+labels[role];
      btn.onclick=()=>{if(btn.getAttribute('aria-pressed')!=='true')choose(role)};
      roles.append(btn);
    }
    if(!available.size){view.textContent='Роли ещё не опубликованы.';$('bookBack').focus();return}
    const initial=available.has(+lane.value)?+lane.value:c.roles[0];
    choose(initial);roles.querySelector('[aria-pressed=true]').focus();
  }
  $('stats').onclick=()=>{
    if(spinning)return;
    query.value='';selected=null;top=0;showGrid();cards();
    dialog.showModal();grid.scrollTop=0;query.focus();
  };
  $('bookBack').onclick=()=>{
    showGrid();grid.scrollTop=top;
    const card=[...grid.children].find(el=>el.dataset.champ===selected);
    (card||query).focus({preventScroll:true});selected=null;
  };
  query.oninput=()=>{cards();grid.scrollTop=0};
  query.onkeydown=e=>{
    if(!e.isComposing&&(e.key==='Enter'||e.key==='ArrowDown')){
      e.preventDefault();
      const first=grid.querySelector('button');
      if(e.key==='Enter')first?.click();else first?.focus();
    }
  };
  $('bookClose').onclick=()=>dialog.close();
  dialog.onclose=()=>{selected=null;view.replaceChildren();grid.replaceChildren()};
  document.addEventListener('lolroll:roster',()=>{
    if(!dialog.open)return;
    const focused=document.activeElement.dataset.champ;
    const scroll=grid.scrollTop;
    cards();
    if(selected&&!lookup.has(selected))$('bookBack').click();
    else if(!selected){
      grid.scrollTop=scroll;
      if(focused)([...grid.children].find(el=>el.dataset.champ===focused)||query).focus({preventScroll:true});
    }
  });
})();
