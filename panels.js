'use strict';
let playerHubRequest=0;
// A later navigation also supersedes an import that is still in flight.
for(const id of ['solo','home','rooms','stats','duo','draft','amount','past','spin']){
  $(id).addEventListener('click',()=>{playerHubRequest++});
}
async function openPlayerHub(profile){
  if(spinning||$('hub').disabled)return;
  const request=++playerHubRequest;
  try{
    const module=await import('./player.js?v=1140');
    if(request===playerHubRequest&&!spinning&&!document.querySelector('dialog[open]'))return module.openHub(profile);
  }catch{
    if(request===playerHubRequest)sharedRoster.notify('Не удалось открыть раздел. Проверьте соединение.');
  }
}
for(const id of ['hub','discounts']){
  if(location.protocol==='file:')$(id).hidden=true;
  else $(id).onclick=()=>openPlayerHub(id==='hub');
}
// Open immediately, including on a slow direct entry. Keep the module off the startup path.
if(location.protocol==='file:')$('draft').hidden=true;
else $('draft').onclick=async()=>{
  if(spinning||!$('team').hidden||document.querySelector('dialog[open]'))return;
  let dialog=$('draftPanel');
  if(!dialog){
    dialog=document.createElement('dialog');
    dialog.id='draftPanel';
    dialog.setAttribute('aria-labelledby','draftTitle');
    dialog.innerHTML='<div class="bar"><h2 id="draftTitle">Помощник по драфту</h2>'+
      '<button aria-label="Закрыть помощник" data-icon="close">'+icon('close')+'</button></div>'+
      '<div id="draftBody" role="status">Загрузка…</div>';
    dialog.querySelector('button').onclick=()=>dialog.close();
    document.body.append(dialog);
  }
  dialog.showModal();
  const token=playerHubRequest;
  try{
    const module=await import('./draft.js?v=1140');
    if(dialog.open&&token===playerHubRequest)module.openDraft(dialog);
  }catch{
    if(dialog.open&&token===playerHubRequest)$('draftBody').textContent='Раздел недоступен. Проверьте соединение и откройте его снова.';
  }
};
document.addEventListener('DOMContentLoaded',async()=>{
  const section=document.body.dataset.entryPanel;
  if(!section)return;
  function clearEntry(){
    const url=new URL(location.href);
    url.searchParams.delete('profile');
    url.searchParams.delete('duo');
    url.searchParams.delete('draft');
    history.replaceState(history.state,'',url);
  }
  function backToMenu(){clearEntry();showMenu(true)}
  if(section==='duo'||section==='draft')$(section).click();
  const pending=section==='profile'&&openPlayerHub(true);
  const token=playerHubRequest;
  const dialog=pending?await pending:$(section+'Panel');
  if(token!==playerHubRequest)return clearEntry();
  if(dialog?.open)dialog.addEventListener('close',backToMenu,{once:true});
  else if(!document.querySelector('dialog[open]'))backToMenu();
});
let dirty=false;
const aliases={MonkeyKing:'Wukong',Nunu:'Nunu and Willump',Renata:'Renata Glasc'};
const normalizeName=name=>name.toLowerCase().replaceAll('ё','е').replace(/[^a-zа-я0-9]/g,'');
// Index the shared roster once. Server edits replace objects and invalidate names.
let searchIndex;
document.addEventListener('lolroll:roster',()=>{searchIndex=null});
function findChampions(q){
  if(!q)return champions.slice();
  searchIndex??=champions.map(c=>[c,[c.name,c.id,aliases[c.id],defaults.get(c.id)?.name]
    .filter(Boolean).map(normalizeName).join(' ')]);
  return searchIndex.filter(([,text])=>text.includes(q)).map(([c])=>c);
}
// Keep full-resolution portraits, but don't fetch entire lists on open.
function hasPortrait(c){return c.picture||c.image||automaticPortrait(c)}
function listArt(c){
  return hasPortrait(c)?'<div class="art portrait" data-portrait="'+c.id+'"></div>':art(c);
}
const pendingImages=new WeakMap();
function scrollPane(content){
  return getComputedStyle(content).overflowY==='visible'
    ?content.closest('dialog')||content:content;
}
function observePortraits(root){
  pendingImages.get(root)?.disconnect();
  function show(node){
    const c=lookup.get(node.dataset.portrait);
    if(!c)return;
    if(node.tagName!=='IMG'){
      node.outerHTML=art(c);
      return;
    }
    const url=roulettePortrait(c);
    if(url)node.src=url;
    else node.remove();
    delete node.dataset.portrait;
  }
  const images=root.querySelectorAll('[data-portrait]');
  if(!window.IntersectionObserver){images.forEach(show);return}
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(!entry.isIntersecting)continue;
      observer.unobserve(entry.target);
      if(root.contains(entry.target))show(entry.target);
    }
  },{root:scrollPane(root),rootMargin:'150px 0px'});
  pendingImages.set(root,observer);
  images.forEach(node=>observer.observe(node));
}
function changePool(items,include){
  if(!include){
    const removed=new Set(items.map(c=>c.id));
    if(!champions.some(c=>c.roles.length&&!excluded.has(c.id)&&!removed.has(c.id)))return;
  }
  for(const c of items){
    if(include)excluded.delete(c.id);
    else excluded.add(c.id);
  }
  dirty=true;refreshPool();persist('pool');renderList(true);
}
function renderList(keepRows=false){
  const top=$('list').scrollTop,active=document.activeElement;
  const row=active.closest('.row')?.dataset.id;
  const bottom=$('bottom').contains(active);
  const q=normalizeName($('search').value);
  if(!keepRows)visible=findChampions(q).filter(c=>c.roles.length);
  $('count').textContent='Выбрано '+pool.length+' из '+champions.filter(c=>c.roles.length).length;
  const include=visible.some(c=>excluded.has(c.id));
  $('toggle').textContent=(include?'Добавить':'Исключить')+(q?' ('+visible.length+')':' все');
  $('toggle').disabled=!visible.length||(!include&&pool.length<=visible.length);
  $('toggle').style.opacity=$('toggle').disabled ? .4 : 1;
  $('toggle').onclick=()=>changePool(visible,include);
  if(keepRows){
    for(const input of $('list').querySelectorAll('input')){
      const checked=!excluded.has(input.closest('.row').dataset.id);
      if(input.checked!==checked)input.checked=checked;
      const disabled=checked&&pool.length===1;
      if(input.disabled!==disabled)input.disabled=disabled;
    }
    if(row&&active.disabled)$('search').focus({preventScroll:true});
    return;
  }
  $('list').innerHTML=visible.map(c=>`<div class="row" data-id="${c.id}">
    <label><input type="checkbox" ${excluded.has(c.id)?'':'checked'} ${pool.length===1&&c===pool[0]?'disabled':''}>
    ${listArt(c)}<span>${effectFor(c)?'<b class="star" aria-label="Легендарный" title="Легендарный">✦</b> ':''}${c.name}<small>${c.roles.map(i=>labels[i]).join(' · ')}</small></span></label>
</div>`).join('')||($('rosterStatus').textContent?'':'<p class="empty">Никого не нашли</p>');
  observePortraits($('list'));
  $('bottom').innerHTML='<span>Найдено '+visible.length+'</span><button id="reset">Выбрать всех</button>';
  if(q&&visible.length){
    const only=document.createElement('button');
    only.id='only';only.textContent='Только найденные';
    only.onclick=()=>{
      const selected=new Set(visible);
      excluded.clear();
      changePool(champions.filter(c=>!selected.has(c)),false);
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
function openPool(){
  if(spinning||!$('team').hidden||document.querySelector('dialog[open]'))return;
  $('journal').hidden=true;
  $('heading').textContent='Пул рулетки';
  $('catalog').hidden=false;
  $('search').value='';
  renderList();
  $('panel').showModal();$('list').scrollTop=0;
}
$('amount').onclick=openPool;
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
      $('clear').onclick=()=>{if(team)store([]);else persist('history');open(team,collection)};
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
  const pane=()=>scrollPane(grid);
  const params=new URLSearchParams(location.search);
  let routed=params.get('catalog')==='1'&&!params.has('room')&&!params.has('result');
  let pendingId=routed?params.get('champion'):null;
  const requestedRole=/^[1-5]$/.test(params.get('role'))?Number(params.get('role')):0;
  function address(id,role){
    if(!routed||location.protocol==='file:')return;
    const url=new URL(location.href);
    for(const key of ['champion','role'])url.searchParams.delete(key);
    if(id)url.searchParams.set('champion',id);
    if(role)url.searchParams.set('role',role);
    if(!dialog.open)url.searchParams.delete('catalog');
    history.replaceState(history.state,'',url);
  }
  let selected,top=0,waitingRole=0;
  const favorites=$('favorites'),storage='lolroll-favorites-1';
  function storedStars(){
    try{
      const saved=JSON.parse(localStorage.getItem(storage))||[];
      if(Array.isArray(saved))return new Set(saved.filter(id=>typeof id==='string'));
    }catch{}
  }
  let stars=storedStars()||new Set(),only=false,localStars=false;
  function syncStars(){
    if(!localStars)stars=storedStars()||stars;
    for(const [c,tile] of tiles)tile.querySelector('.star').setAttribute('aria-pressed',String(stars.has(c.id)));
  }
  window.addEventListener('storage',e=>{
    if(e.key!==storage&&e.key!==null)return;
    syncStars();
    if(!dialog.open||grid.hidden||!only)return;
    const active=document.activeElement,scroll=pane().scrollTop;
    cards();pane().scrollTop=scroll;
    if(active.closest('.bookCard')){
      (grid.contains(active)?active:favorites).focus({preventScroll:true});
    }
  });
  favorites.onclick=()=>{
    only=!only;
    favorites.setAttribute('aria-pressed',String(only));
    cards();pane().scrollTop=0;
  };
  const lane=$('laneFilter'),win=$('winFilter');
  lane.onchange=win.onchange=()=>{cards();pane().scrollTop=0};
  const number=new Intl.NumberFormat('ru');
  const tiles=new Map();
  let lastLane;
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
    $('bookTitle').textContent='Чемпионы';
  }
  function cards(){
    const meta=catalogData(),role=Number(lane.value),min=Number(win.value);
    const ago=meta&&Math.max(0,Math.floor((Date.now()-(meta.statsAt??meta.at))/60000));
    $('metaStatus').textContent=meta?'Riot '+meta.patch+' · OP.GG · '+(meta.statsAt===0?'нет статистики':(meta.statsAt!=null||ago>=30?'архив при Riot '+(meta.statsPatch||meta.patch)+' · ':'')+ago+' мин назад'):'Локальный каталог · винрейты пока недоступны';
    if(role!==lastLane){tiles.clear();lastLane=role}
    const rates=new Map();
    const list=findChampions(normalizeName(query.value)).filter(c=>{
      if((only&&!stars.has(c.id))||(role&&!c.roles.includes(role)))return false;
      const wr=rate(c);
      rates.set(c,wr);
      return !min||wr?.value>=min;
    });
    if(win.value!=='az')list.sort((a,b)=>{
      const x=rates.get(a),y=rates.get(b);
      if(!x||!y)return Number(!!y)-Number(!!x);
      return (x.value-y.value)*(win.value==='up'?1:-1);
    });
    const nodes=document.createDocumentFragment();
    $('bookCount').textContent=list.length+' / '+champions.length;
    for(const c of list){
      if(tiles.has(c)){nodes.append(tiles.get(c));continue}
      const card=document.createElement('button');
      card.dataset.champ=c.id;
      const name=document.createElement('span');
      name.textContent=c.name;
      const wr=rates.get(c);
      if(wr){
        const tag=document.createElement('small');
        tag.textContent=labels[wr.role]+' · '+wr.value.toFixed(1)+'%';
        card.title=number.format(wr.n)+' игр · OP.GG';
        name.append(tag);
      }else{
        const tag=document.createElement('small');
        tag.textContent=(labels[role||c.roles[0]]||'Роль')+' · —';
        name.append(tag);
      }
      if(hasPortrait(c)){
        const img=new Image();
        img.decoding='async';img.alt='';
        img.onerror=()=>img.remove();img.dataset.portrait=c.id;card.append(img);
      }
      card.append(name);
      card.onclick=()=>{
        top=pane().scrollTop;
        selected=c.id;
        showChampion(c);
      };
      const wrap=document.createElement('div'),star=document.createElement('button');
      wrap.className='bookCard';
      star.className='star';
      star.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.4l2.96 6.14 6.74.92-4.9 4.74 1.2 6.68-6-3.19-6 3.19 1.2-6.68-4.9-4.74 6.74-.92Z"/></svg>';
      star.setAttribute('aria-label','Избранное · '+c.name);
      star.setAttribute('aria-pressed',String(stars.has(c.id)));
      star.onclick=()=>{
        const change=()=>{
          if(!localStars)stars=storedStars()||stars;
          if(stars.has(c.id))stars.delete(c.id);else stars.add(c.id);
          try{localStorage.setItem(storage,JSON.stringify([...stars]));localStars=false}
          catch{localStars=true}
          syncStars();
          if(only&&dialog.open&&!grid.hidden&&grid.contains(wrap)){
            const index=[...grid.children].indexOf(wrap);
            cards();
            const remaining=grid.querySelectorAll('.star');
            (remaining[Math.min(index,remaining.length-1)]||favorites).focus();
          }
        };
        if(!navigator.locks)return change();
        let started=false;
        navigator.locks.request(storage,()=>{
          started=true;
          change();
        }).catch(()=>{if(!started)change()});
      };
      wrap.append(card,star);
      tiles.set(c,wrap);nodes.append(wrap);
    }
    if(!list.length){
      const empty=document.createElement('p');
      empty.className='empty';empty.textContent=only&&!stars.size?'Нажмите ☆ на карточке, чтобы добавить чемпиона в избранное.':'Чемпионы не найдены';
      nodes.append(empty);
    }
    grid.replaceChildren(nodes);observePortraits(grid);
  }
  function showChampion(c,requested=0){
    pendingId=null;waitingRole=0;
    $('bookSearch').hidden=grid.hidden=true;
    view.hidden=$('bookBack').hidden=false;
    $('bookTitle').textContent=c.name;
    roles.replaceChildren();view.replaceChildren();
    roles.hidden=!defaults.has(c.id);
    if(roles.hidden){
      address(c.id,c.roles.includes(requested)?requested:c.roles[0]);
      const note=document.createElement('p');
      note.className='empty';
      note.textContent='Пользовательская карта · '+c.roles.map(i=>labels[i]).join(', ')+'. В OP.GG нет статистики этой карты.';
      view.append(note);$('bookBack').focus();return;
    }
    function choose(role){
      address(c.id,role);
      for(const btn of roles.children)btn.setAttribute('aria-pressed',String(Number(btn.value)===role));
      view.replaceChildren();scrollPane(view).scrollTop=0;
      matchups.guide(view,c,role,true);
    }
    const available=new Set([...c.roles,...defaults.get(c.id).roles]);
    if(requested&&available.size)available.add(requested);
    for(const role of available){
      const btn=document.createElement('button');
      btn.value=role;btn.innerHTML=icon(role)+labels[role];
      btn.onclick=()=>{if(btn.getAttribute('aria-pressed')!=='true')choose(role)};
      roles.append(btn);
    }
    if(!available.size){waitingRole=requested;view.textContent='Роли ещё не опубликованы.';$('bookBack').focus();return}
    const initial=requested||(available.has(+lane.value)?+lane.value:available.values().next().value);
    choose(initial);roles.querySelector('[aria-pressed=true]').focus();
  }
  $('stats').onclick=()=>{
    if(spinning)return;
    query.value='';selected=null;top=0;showGrid();syncStars();cards();
    dialog.showModal();pane().scrollTop=0;query.focus({preventScroll:true});
  };
  $('bookBack').onclick=()=>{
    address();
    showGrid();pane().scrollTop=top;
    const card=[...grid.querySelectorAll("[data-champ]")].find(el=>el.dataset.champ===selected);
    (routed?query:card||query).focus({preventScroll:true});selected=null;
  };
  query.oninput=()=>{cards();pane().scrollTop=0};
  query.onkeydown=e=>{
    if(!e.isComposing&&(e.key==='Enter'||e.key==='ArrowDown')){
      e.preventDefault();
      const first=grid.querySelector('button');
      if(e.key==='Enter')first?.click();else first?.focus();
    }
  };
  $('bookClose').onclick=()=>dialog.close();
  dialog.onclose=()=>{address();routed=false;pendingId=null;pendingImages.get(grid)?.disconnect();tiles.clear();selected=null;view.replaceChildren();grid.replaceChildren()};
  function followLink(){
    if(!pendingId)return;
    const champ=lookup.get(pendingId);
    if(!champ){
      $('metaStatus').textContent='Чемпион не найден в текущем каталоге. Введите имя для поиска.';
      return;
    }
    selected=champ.id;
    showChampion(champ,requestedRole);
  }
  function cancelLink(){
    if(pendingId){pendingId=null;address()}
  }
  dialog.addEventListener('input',cancelLink,true);
  dialog.addEventListener('pointerdown',cancelLink,true);
  dialog.addEventListener('keydown',cancelLink,true);
  if(routed){
    $('stats').click();
    followLink();
  }
  document.addEventListener('lolroll:roster',()=>{
    if(!dialog.open)return;
    tiles.clear();
    const active=document.activeElement;
    const focused=active.closest('.bookCard')?.querySelector('[data-champ]')?.dataset.champ;
    const scroll=pane().scrollTop;
    cards();
    if(pendingId)return followLink();
    if(selected&&!lookup.has(selected))$('bookBack').click();
    else if(selected&&!roles.hidden&&!roles.childElementCount&&lookup.get(selected).roles.length){
      showChampion(lookup.get(selected),waitingRole);
    }else if(!selected){
      pane().scrollTop=scroll;
      if(focused){
        const wrap=tiles.get(lookup.get(focused));
        (wrap?.querySelector(active.classList.contains('star')?'.star':'[data-champ]')||query).focus({preventScroll:true});
      }
    }
  });
})();

(()=>{
  if(location.protocol==='file:'){
    $('duo').onclick=()=>window.open('https://intensa-emozione.github.io/LoLRoll/?duo=1','_blank','noopener');
    return;
  }
  const dialog=$('duoPanel'),summary=$('duoSummary'),cards=$('duoCards'),spin=$('duoSpin');
  const lanes=['adc','support'];
  const count=$('duoCount'),scene=$('duoScene');
  const filters=document.createElement('div'),retry=document.createElement('button');
  filters.className='duoFilters';
  filters.innerHTML='<label>Стрелок<select id="duoAdc"><option value="">Любой</option></select></label>'+
    '<label>Поддержка<select id="duoSupport"><option value="">Любой</option></select></label>';
  count.before(filters);
  const selects=Array.from(filters.querySelectorAll('select'));
  retry.type='button';
  retry.id='duoRetry';
  retry.textContent='Повторить загрузку';
  retry.hidden=true;
  spin.after(retry);
  let pool,pending,last,timer,checks,shownPool,data,run=0;
  let rows=[],valid=[],busy=false,loading=false,failed=false;
  const advice={
    Yunara:'Включайте Q, когда поддержка удерживает соперников рядом. Атаки заденут обоих.',
    Jhin:'Пусть поддержка первой нанесёт урон. Подхватите атаку дальним W, пока цель открыта.',
    Jinx:'После контроля поддержки перекройте путь отхода линией ловушек E.',
    Lucian:'Сохраните рывок E до первого контакта поддержки, чтобы сменить угол атаки.',
    Corki:'Дождитесь вступления поддержки и оставьте W для выхода из ответной атаки.',
    Kaisa:'Сместитесь вместе с поддержкой в сторону от миньонов, чтобы сосредоточить снаряды Q на одной цели.',
    Ashe:'Перед тем как поддержка войдёт в реку, проверьте маршрут с помощью E.',
    Caitlyn:'Ставьте ловушку W под цель, которую уже удерживает поддержка.'
  };
  function load(){
    if(pool?.at>Date.now()-300000)return pool.data;
    if(!pending)pending=fetch(sharedRoster.api+'/duo',{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000)})
      .then(res=>{if(!res.ok)throw Error();return res.json()})
      .then(data=>{
        if(!Array.isArray(data.rows)||!/^\d{1,2}\.\d{1,2}$/.test(data.patch))throw Error();
        pool={at:Date.now(),data};return data;
      }).finally(()=>{pending=null});
    return pending;
  }
  // The catalog may advance while a previously complete pool is still cached.
  function withArchiveStatus(data){
    const patch=sharedRoster.catalog?.patch.split('.').slice(0,2).join('.');
    return patch&&patch.localeCompare(data.patch,'en',{numeric:true})>0&&!data.archive?{...data,archive:true}:data;
  }
  function markResult(){
    if(!shownPool)return;
    const data=withArchiveStatus(shownPool);
    shownPool.label.data=(data.archive?'архив ':'патч ')+data.patch;
  }
  function updateControls(){
    spin.disabled=busy||loading||!valid.length;
    for(const select of selects)select.disabled=busy;
    retry.hidden=!failed;
    retry.disabled=busy||loading;
  }
  function availabilityMessage(){
    if(loading)return 'Загружаем пары…';
    if(failed)return 'Достоверной статистики пар сейчас нет. Попробуйте позже.';
    if(valid.length)return 'Два чемпиона · один общий винрейт';
    if(selects.some(select=>select.value)){
      return 'Для выбранных чемпионов нет доступных пар.'+
        (data?.partial?' Сбор пар ещё не завершён.':'');
    }
    if(data?.partial)return 'Сбор пар ещё не завершён.';
    return data?.archive?'В архиве нет доступных пар.':'Нет доступных пар.';
  }
  function showAvailability(){
    valid=rows.filter(row=>lanes.every((lane,i)=>!selects[i].value||row[lane]===selects[i].value));
    const total=loading?'…':failed?'—':valid.length;
    count.textContent='Метовых пар: '+total+(data?.archive?' · архив '+data.patch:'')+
      (data?.partial?' · неполные данные':'');
    if(!busy){
      if(shownPool&&!loading&&!failed&&!valid.length)reset();
      if(!shownPool)summary.textContent=availabilityMessage();
    }
    updateControls();
  }
  function available(snapshot){
    data=withArchiveStatus(snapshot);
    const unique=new Map();
    for(const r of data.rows){
      if(r&&r.adc!==r.support&&lookup.has(r.adc)&&lookup.has(r.support)
        &&Number.isSafeInteger(r.games)&&r.games>=50&&Number.isSafeInteger(r.wins)&&r.wins/r.games>=.51&&r.wins<=r.games)
        unique.set(JSON.stringify([r.adc,r.support]),r);
    }
    rows=[...unique.values()];
    for(const [i,lane] of lanes.entries()){
      const select=selects[i],selected=select.value;
      const champions=new Map(rows.map(row=>[row[lane],lookup.get(row[lane]).name]));
      if(selected&&!champions.has(selected))
        champions.set(selected,lookup.get(selected)?.name||select.selectedOptions[0].textContent);
      const options=[...champions].sort((a,b)=>a[1].localeCompare(b[1],'ru'));
      if(options.length===select.length-1&&options.every(([id,name],index)=>
        select.options[index+1].value===id&&select.options[index+1].textContent===name))continue;
      select.replaceChildren(new Option('Любой',''),...options.map(([id,name])=>new Option(name,id)));
      select.value=selected;
    }
    clearTimeout(timer);
    if((data.partial||data.archive)&&checks>0){
      timer=setTimeout(()=>{
        if(!dialog.open)return;
        checks--;
        pool=null;
        refresh(run);
      },12000);
    }
  }
  async function refresh(token){
    clearTimeout(timer);
    loading=true;failed=false;
    showAvailability();
    try{
      const snapshot=await load();
      if(token!==run||!dialog.open)return;
      available(snapshot);
    }catch{
      if(token!==run||!dialog.open)return;
      failed=true;data=null;rows=[];
    }
    loading=false;
    showAvailability();
  }
  document.addEventListener('lolroll:roster',()=>{
    if(!dialog.open)return;
    markResult();
    if(pool&&!loading){
      available(pool.data);
      showAvailability();
    }
  });
  const duration=3000;
  let audioBuffer,audioSource,reelAnimation;
  function prepareSound(){
    if(!prefs.sound||!context||audioBuffer)return;
    const ctx=context;
    const url=(adminPage?'../':'')+'assets/audio/duo-roll.flac';
    audioBuffer=fetch(url,{signal:AbortSignal.timeout(4500)})
      .then(res=>{if(!res.ok)throw Error();return res.arrayBuffer()})
      .then(bytes=>ctx.decodeAudioData(bytes))
      .catch(()=>{audioBuffer=null});
  }
  async function playSound(token,started){
    const ctx=context,buffer=await audioBuffer;
    const elapsed=(performance.now()-started)/1000;
    if(!buffer||!prefs.sound||ctx!==context||ctx?.state!=='running'||token!==run||!dialog.open||elapsed>.65)return;
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=buffer;gain.gain.value=.72;
    source.connect(gain).connect(mix());
    source.onended=()=>{if(audioSource===source)audioSource=null};
    audioSource=source;source.start(0,elapsed);
  }
  function stopSound(){
    if(audioSource){audioSource.stop();audioSource=null}
  }
  function reset(){
    shownPool=null;
    cards.replaceChildren();
    scene.classList.remove('revealed');
    const back=lanes.map(lane=>'<div class="back duoPortrait">'+
      face(null).replace(/(id="|#)(gold|star|crown)/g,'$1'+lane+'-$2')+'</div>').join('');
    scene.innerHTML='<div class="duoRoles"><b>'+icon(4)+'Стрелок</b><b>'+icon(5)+'Поддержка</b></div>'+
      '<div class="duoWindow"><div class="duoTrack"><div class="duoPair">'+back+
      '</div></div><i class="duoSeal"></i></div>';
    spin.textContent='Крутить';
  }
  async function roll(choices,pair,token){
    const track=scene.querySelector('.duoTrack');
    const animated=motionEnabled();
    const rows=animated?Array.from({length:12},()=>pick(choices)):[];
    const tiles=[...rows,pair].map((row,index)=>{
      const tile=document.createElement('div');
      tile.className='duoPair';
      for(const lane of lanes){
        const champion=lookup.get(row[lane]);
        const portrait=document.createElement('div'),image=new Image(),label=document.createElement('span');
        portrait.className='duoPortrait';
        image.alt='';image.decoding='async';
        image.fetchPriority=index===rows.length?'high':'low';
        const url=roulettePortrait(champion);
        if(url){
          const local=packedPortrait(champion);
          if(!champion.image&&local&&local!==url)image.addEventListener('error',()=>{image.src=local},{once:true});
          image.src=url;
        }
        label.textContent=champion.name;
        portrait.append(image,label);tile.append(portrait);
      }
      return tile;
    });
    const winner=tiles.at(-1);
    if(animated){
      track.append(...tiles);
      const frames=Array.from({length:61},(_,i)=>{
        const {position}=travel(i/60);
        return {offset:.92*i/60,transform:'translate3d('+(-100*tiles.length*position)+'%,0,0)'};
      });
      frames.push({offset:1,transform:frames.at(-1).transform});
      const animation=track.animate(frames,{duration,fill:'forwards'});
      reelAnimation=animation;
      scene.classList.add('rolling');
      playSound(token,performance.now());
      try{await animation.finished}catch{return false}
      if(token!==run||!dialog.open)return false;
      track.replaceChildren(winner);
      animation.cancel();reelAnimation=null;
      scene.classList.remove('rolling');
    }else{
      track.replaceChildren(winner);
      tone(587,.15,.035);tone(880,.2,.025,.05);
    }
    scene.classList.add('revealed');
    return true;
  }
  async function draw(){
    if(spin.disabled||!dialog.open)return;
    const token=run;
    busy=true;
    updateControls();
    initAudio(false);
    if(motionEnabled())prepareSound();
    reset();
    summary.textContent='Подбираем пару…';
    try{
      if(!(pool?.at>Date.now()-300000))await refresh(token);
      if(token!==run||!dialog.open||!valid.length)return;
      const resultData=data;
      const choices=valid.filter(r=>r.adc!==last?.adc||r.support!==last?.support);
      const pair=pick(choices.length?choices:valid);
      spin.textContent='Крутим…';
      if(!await roll(valid,pair,token)||token!==run||!dialog.open)return;
      const nodes=lanes.map((lane,i)=>{
        const node=document.createElement('article');
        node.setAttribute('aria-label',(i?'Поддержка':'Стрелок')+' · '+lookup.get(pair[lane]).name);
        return node;
      });
      cards.append(...nodes);
      last=pair;
      summary.textContent=lookup.get(pair.adc).name+' + '+lookup.get(pair.support).name+' · '+(100*pair.wins/pair.games).toFixed(2)+'% побед вместе · '+pair.games.toLocaleString('ru')+' игр'+(pair.games<500?' · малая выборка':'')+(resultData.partial?' · неполные данные':'')+' · ';
      shownPool={patch:resultData.patch,archive:resultData.archive,label:document.createTextNode('')};
      summary.append(shownPool.label);markResult();
      const tip=document.createElement('p');
      tip.textContent=advice[pair.adc]||({Braum:'После замедления Q Браума атакуйте отмеченную цель.',Thresh:'Дождитесь попадания Q Треша, прежде чем сближаться.',Blitzcrank:'Освободите линию от миньонов для Q Блицкранка.'}[pair.support]||'');
      if(tip.textContent)tip.textContent+=' · Умения Riot Data Dragon';
      if(tip.textContent)summary.append(tip);
      matchups.guide(nodes[0],lookup.get(pair.adc),4,true);
      matchups.guide(nodes[1],lookup.get(pair.support),5,true);
      spin.textContent='Ещё пара';
    }catch{
      if(token===run){stopSound();reset();summary.textContent='Не удалось показать пару. Попробуйте ещё раз.'}
    }finally{
      if(token===run){
        busy=false;
        if(!valid.length)showAvailability();
        else updateControls();
      }
    }
  }
  for(const select of selects)select.onchange=()=>{
    reset();
    showAvailability();
  };
  retry.onclick=()=>{
    selects[0].focus();
    refresh(run);
  };
  $('duo').onclick=()=>{
    if(spinning||dialog.open)return;
    checks=6;reset();
    dialog.showModal();
    dialog.scrollTop=0;
    selects[0].focus({preventScroll:true});
    refresh(++run);
  };
  $('duoClose').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    clearTimeout(timer);run++;busy=false;reelAnimation?.cancel();reelAnimation=null;stopSound();
    scene.classList.remove('rolling');scene.replaceChildren();cards.replaceChildren();
  };
  spin.onclick=draw;
})();
