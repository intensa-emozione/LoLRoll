'use strict';
let dirty=false;
const aliases={MonkeyKing:'Wukong',Nunu:'Nunu and Willump',Renata:'Renata Glasc'};
const normalizeName=name=>name.toLowerCase().replaceAll('ё','е').replace(/[^a-zа-я0-9]/g,'');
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
  visible=champions.filter(c=>[c.name,c.id,aliases[c.id]].some(name=>name&&normalizeName(name).includes(q)));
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
