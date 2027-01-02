'use strict';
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
  },{root:root===$('bookGrid')?null:root,rootMargin:'150px 0px'});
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
  const additions=visible.filter(c=>excluded.has(c.id)).length;
  $('toggle').textContent=(include?'Добавить':'Исключить')+' ('+(additions||visible.length)+')';
  $('toggle').hidden=!q||!visible.length;
  $('toggle').disabled=!visible.length||(!include&&pool.length<=visible.length);
  $('toggle').title=$('toggle').disabled?'В пуле нужен хотя бы один чемпион':'';
  if($('reset'))$('reset').disabled=!excluded.size;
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
  $('reset').disabled=!excluded.size;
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
  if(spinning||document.querySelector('dialog[open]'))return;
  $('journal').hidden=true;
  $('heading').textContent='Пул рулетки';
  $('catalog').hidden=false;
  $('search').value='';
  renderList();
  $('panel').showModal();$('list').scrollTop=0;
  if(matchMedia('(pointer:fine)').matches)$('search').focus({preventScroll:true});
}
$('amount').onclick=openPool;
const journal=(()=>{
  function open(collection=false){
    $('catalog').hidden=true;$('journal').hidden=false;
    $('heading').textContent='Мои результаты';
    const log=prefs.history;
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
    $('journal').innerHTML=`<div class="totals">${stat(log.length,'Броски')}${stat(counts.size,'Чемпионы')}${stat(log.length-counts.size,'Повторы')}${stat(legends,'Легенды')}</div>
      <div class="roleStats">${byRole}</div>
      <div class="tabs"><button id="recent" aria-pressed="${!collection}">Последние</button>
      <button id="collection" aria-pressed="${collection}">Коллекция</button></div>`;
    $('recent').onclick=()=>open();$('collection').onclick=()=>open(true);
    if($('panel').open)$(collection?'collection':'recent').focus({preventScroll:true});
    const groups=[...counts.values()].sort((a,b)=>b.length-a.length);
    const items=collection?groups:log.map(e=>[e]);
    $('list').innerHTML=items.map(group=>{
      const {id,r,time}=group[0],c=lookup.get(id);
      const rare=group.some(x=>x.legendary===true);
      const detail=collection?[...new Set(group.map(x=>labels[x.r]))].join(' · '):labels[r];
      const right=collection?'× '+group.length:new Date(time).toLocaleString('ru',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
      return `<div class="row ${rare?'rareRow':''}">${c?art(c):''}<span>${rare?'✦ ':''}${c?.name||'Карточка удалена'}<small>${detail}</small></span><small>${right}</small></div>`;
    }).join('')||'<p class="empty">Здесь появятся ваши результаты.</p>';
    $('bottom').innerHTML='<span>Последние 50 · В этом браузере</span>'+
      (log.length?'<button id="clear">Очистить</button>':'');
    if($('clear'))$('clear').onclick=()=>{
      $('bottom').innerHTML='<span>Удалить историю?</span><button id="keepLog">Отмена</button><button id="clear">Удалить</button>';
      $('keepLog').onclick=()=>{open(collection);$('clear').focus()};
      $('clear').onclick=()=>{persist('history');open(collection)};
      $('keepLog').focus({preventScroll:true});
    };
    if(!$('panel').open)$('panel').showModal();
    $('list').scrollTop=0;
  }
  return {open};
})();
$('past').onclick=()=>journal.open();
$('panel').onclose=()=>{if(dirty){preview();dirty=false}};
$('panel').onclick=e=>{
  if(e.target!==$('panel'))return;
  const {left,right,top,bottom}=e.target.getBoundingClientRect();
  if(e.clientX<left||e.clientX>right||e.clientY<top||e.clientY>bottom)$('panel').close();
};
$('close').onclick=()=>$('panel').close();

(()=>{
  const page=$('directory'),grid=$('bookGrid'),query=$('bookQuery'),roles=$('bookRoles'),view=$('bookGuide');
  const pane=document.scrollingElement;
  let pendingId,requestedRole,routed;
  function address(id,role){
    if(page.hidden||location.protocol==='file:')return;
    const url=new URL(location.href);
    for(const key of ['champion','role'])url.searchParams.delete(key);
    if(id)url.searchParams.set('champion',id);
    if(role)url.searchParams.set('role',role);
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
    if(page.hidden||grid.hidden||!only)return;
    const active=document.activeElement,scroll=pane.scrollTop;
    cards();pane.scrollTop=scroll;
    if(active.closest('.bookCard')){
      (grid.contains(active)?active:favorites).focus({preventScroll:true});
    }
  });
  favorites.onclick=()=>{
    only=!only;
    favorites.setAttribute('aria-pressed',String(only));
    cards();pane.scrollTop=0;
  };
  const lane=$('laneFilter'),win=$('winFilter');
  lane.onchange=win.onchange=()=>{cards();pane.scrollTop=0};
  const resetFilters=document.createElement('button');
  resetFilters.type='button';
  resetFilters.id='bookReset';
  resetFilters.textContent=resetFilters.title='Сбросить фильтры';
  resetFilters.setAttribute('aria-label',resetFilters.title);
  resetFilters.onclick=()=>{
    query.value='';lane.value='0';win.value='down';only=false;
    favorites.setAttribute('aria-pressed','false');
    cards();query.focus({preventScroll:true});
  };
  $('metaStatus').after(resetFilters);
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
    resetFilters.hidden=!only&&!query.value&&lane.value==='0'&&win.value==='down';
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
        tag.textContent=labels[wr.role]+' · '+wr.value.toFixed(1).replace('.',',')+'%';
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
        top=pane.scrollTop;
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
          if(only&&!page.hidden&&!grid.hidden&&grid.contains(wrap)){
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
    pendingId=null;waitingRole=0;pane.scrollTop=0;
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
      view.replaceChildren();pane.scrollTop=0;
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
  function enterCatalog(){
    const params=new URLSearchParams(location.search);
    pendingId=params.get('champion');
    requestedRole=/^[1-5]$/.test(params.get('role'))?Number(params.get('role')):0;
    routed=!!pendingId||!history.state?.fromPage;
    query.value='';selected=null;top=0;showGrid();syncStars();
    // Direct champion links can skip the entire grid until Back is pressed.
    if(!pendingId||!lookup.has(pendingId))cards();
    pane.scrollTop=0;query.focus({preventScroll:true});
    followLink();
  }
  $('bookBack').onclick=()=>{
    address();
    showGrid();
    if(!tiles.size)cards();
    pane.scrollTop=top;
    const card=[...grid.querySelectorAll("[data-champ]")].find(el=>el.dataset.champ===selected);
    (routed?query:card||query).focus({preventScroll:true});selected=null;
  };
  grid.onkeydown=e=>{
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(e.key)||
       e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
    const tile=e.target.closest('.bookCard');
    if(!tile)return;
    const i=Array.prototype.indexOf.call(grid.children,tile);
    const cols=getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    const end=grid.childElementCount-1;
    const index={ArrowUp:i-cols,ArrowDown:i+cols,ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:end}[e.key];
    e.preventDefault();
    if(e.key==='ArrowUp'&&index<0)return query.focus();
    const next=grid.children[Math.max(0,Math.min(end,index))];
    next.querySelector(e.target.matches('.star')?'.star':'[data-champ]').focus();
  };
  query.oninput=()=>{cards();pane.scrollTop=0};
  query.onkeydown=e=>{
    if(!e.isComposing&&(e.key==='Enter'||e.key==='ArrowDown')){
      e.preventDefault();
      const first=grid.querySelector('button');
      if(e.key==='Enter')first?.click();else first?.focus();
    }
  };
  pages.register('catalog',page,enterCatalog,()=>{
    pendingId=null;pendingImages.get(grid)?.disconnect();tiles.clear();selected=null;view.replaceChildren();grid.replaceChildren()
  });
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
  page.addEventListener('input',cancelLink,true);
  page.addEventListener('pointerdown',cancelLink,true);
  page.addEventListener('keydown',cancelLink,true);
  document.addEventListener('lolroll:roster',()=>{
    if(page.hidden)return;
    tiles.clear();
    const active=document.activeElement;
    const focused=active.closest('.bookCard')?.querySelector('[data-champ]')?.dataset.champ;
    const scroll=pane.scrollTop;
    if(!grid.hidden)cards();
    if(pendingId)return followLink();
    if(selected&&!lookup.has(selected))$('bookBack').click();
    else if(selected&&!roles.hidden&&!roles.childElementCount&&lookup.get(selected).roles.length){
      showChampion(lookup.get(selected),waitingRole);
    }else if(!selected){
      pane.scrollTop=scroll;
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
  const page=$('duoPanel'),summary=$('duoSummary'),cards=$('duoCards'),spin=$('duoSpin');
  const lanes=['adc','support'];
  const count=$('duoCount'),scene=$('duoScene');
  const filters=document.createElement('div'),retry=document.createElement('button');
  filters.className='duoFilters';
  filters.innerHTML='<label><span>'+icon(4)+'Стрелок</span><select id="duoAdc"><option value="">Любой</option></select></label>'+
    '<label><span>'+icon(5)+'Поддержка</span><select id="duoSupport"><option value="">Любой</option></select></label>';
  count.parentElement.before(filters);
  const clear=$('duoReset');
  const links=document.createElement('div');
  links.className='duoLinks';
  cards.before(links);
  const selects=Array.from(filters.querySelectorAll('select'));
  retry.type='button';
  retry.id='duoRetry';
  retry.textContent='Повторить загрузку';
  retry.hidden=true;
  spin.after(retry);
  const duoKey='lolroll:duo-public:1',duoPause='lolroll:duo-pause:1',duoTtl=300000,archiveTtl=14*86400000;
  let pool,pending,last,timer,checks,shownPool,data,run=0,retryDue=0,attempt=0,limited=false;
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
  function normalizeDuo(raw,receivedAt=Date.now()){
    const now=Date.now(),id=x=>typeof x==='string'&&/^[A-Z][A-Za-z0-9]{1,28}$/.test(x);
    if(!Array.isArray(raw?.rows)||raw.rows.length>5000||!/^\d{1,2}\.\d{1,2}$/.test(raw.patch)||
      !Number.isSafeInteger(receivedAt)||receivedAt<1||receivedAt>now+300000)throw Error('duo');
    const sourceAt=raw.at??receivedAt,sourceAtKnown=raw.sourceAtKnown!==false&&raw.at!=null;
    if(!Number.isSafeInteger(sourceAt)||sourceAt<1||sourceAt>now+300000)throw Error('duo date');
    const unique=new Map();
    for(const r of raw.rows){
      if(r&&id(r.adc)&&id(r.support)&&r.adc!==r.support&&Number.isSafeInteger(r.games)&&r.games>=50&&
        Number.isSafeInteger(r.wins)&&r.wins/r.games>=.51&&r.wins<=r.games)
        unique.set(JSON.stringify([r.adc,r.support]),{adc:r.adc,support:r.support,games:r.games,wins:r.wins});
    }
    if(raw.rows.length&&!unique.size)throw Error('duo rows');
    return {patch:raw.patch,at:sourceAt,sourceAtKnown,receivedAt,archive:raw.archive===true,partial:raw.partial===true||unique.size!==raw.rows.length,rows:[...unique.values()]};
  }
  function usable(value){
    const now=Date.now();
    return value&&now-value.receivedAt<=archiveTtl&&now-value.at<=archiveTtl;
  }
  function storedDuo(){
    try{
      const cached=reliability.read(duoKey);
      if(!cached)return;
      const value=normalizeDuo(cached,cached.receivedAt);
      if(usable(value))return value;
    }catch{}
  }
  let lastGood=storedDuo();
  if(lastGood)pool=lastGood;
  function fresh(){return usable(pool)&&pool.receivedAt>Date.now()-duoTtl}
  function load(force=false){
    if(!force){
      const other=storedDuo();
      if(other&&(!pool||other.receivedAt>pool.receivedAt)){pool=other;lastGood=other}
      if(fresh())return pool;
    }
    if(!pending)pending=fetch(sharedRoster.api+'/duo',{credentials:'omit',redirect:'error',signal:reliability.timeout(20000)})
      .then(res=>{if(!res.ok)throw reliability.responseError(res);return res.json()})
      .then(raw=>{
        const value=normalizeDuo(raw);
        if(!usable(value))throw Error('duo archive expired');
        const previous=storedDuo()||lastGood;
        if(usable(previous)&&(reliability.newerPatch(previous.patch,value.patch)||previous.patch===value.patch&&previous.sourceAtKnown&&value.sourceAtKnown&&previous.at>value.at))throw Error('older duo');
        pool=value;
        // A temporary partial response must not erase the last complete usable snapshot.
        if(!value.partial||!usable(lastGood)||lastGood.partial){
          lastGood=value;
          reliability.write(duoKey,value);
        }
        return value;
      }).finally(()=>{pending=null});
    return pending;
  }
  // An independently observed Riot patch can advance before the backend catalog.
  function withArchiveStatus(snapshot,stale=false){
    const old=reliability.newerPatch(sharedRoster.catalog?.patch,snapshot.patch)||
      reliability.newerPatch(reliability.realmPatch,snapshot.patch)||Date.now()-snapshot.at>6*3600000;
    return stale||old?{...snapshot,archive:true}:snapshot;
  }
  function markResult(){
    if(!shownPool)return;
    const value=withArchiveStatus(shownPool,failed||!usable(shownPool));
    shownPool.label.data=(value.archive?'архив ':'патч ')+value.patch+(failed?' · связь недоступна':'');
  }
  function updateControls(){
    spin.disabled=busy||loading||!valid.length;
    for(const select of selects)select.disabled=busy;
    clear.hidden=!selects.some(select=>select.value);
    clear.disabled=busy;
    retry.hidden=!failed;
    retry.disabled=busy||loading||limited&&retryDue>Date.now();
  }
  function availabilityMessage(){
    if(loading&&!data)return 'Загружаем пары…';
    if(failed&&!data)return 'Достоверной статистики пар сейчас нет. Попробуйте позже.';
    const archive=failed?'Связь недоступна. Последние проверенные пары · архив. ':data?.archive?'Показан архив проверенных пар. ':'';
    if(valid.length)return archive+'Два чемпиона · один общий винрейт';
    if(selects.some(select=>select.value)){
      return archive+'В доступной выборке нет пар для выбранных чемпионов.'+
        (data?.partial?' Сбор пар ещё не завершён.':'');
    }
    if(data?.partial)return archive+'Сбор пар ещё не завершён.';
    return archive+(data?.archive?'В архиве нет доступных пар.':'Нет доступных пар.');
  }
  function showAvailability(){
    // Show coverage without hiding champions that have no qualifying pair.
    for(const [i,select] of selects.entries()){
      const other=selects[1-i].value;
      const partners=new Set(rows.filter(row=>row[lanes[1-i]]===other).map(row=>row[lanes[i]]));
      for(const opt of select.options){
        if(!opt.value)continue;
        const name=opt.dataset.name??=opt.textContent;
        const missing=other&&!!data&&!loading&&!opt.selected&&!partners.has(opt.value);
        const label=missing?name+' — нет в выборке':name;
        if(opt.textContent!==label)opt.textContent=label;
      }
    }
    valid=rows.filter(row=>lanes.every((lane,i)=>!selects[i].value||row[lane]===selects[i].value));
    const total=loading&&!data?'…':failed&&!data?'—':valid.length;
    count.textContent='Метовых пар: '+total+(data?.archive?' · архив '+data.patch:'')+
      (data?.partial?' · неполные данные':'')+(failed&&data?' · связь недоступна':'');
    count.title=data?(data.sourceAtKnown?'Сбор OP.GG: ':'Получено в браузере: ')+
      new Date(data.at).toLocaleString('ru-RU')+(data.sourceAtKnown?'':' · время сбора источника не указано.'):'';

    if(!busy){
      if(shownPool&&!loading&&!failed&&!valid.length)reset();
      if(!shownPool)summary.textContent=availabilityMessage();
      else markResult();
    }
    updateControls();
  }
  function updateOptions(){
    const roster=sharedRoster.catalog?.cards||[...defaults.values()];
    for(const [i,select] of selects.entries()){
      const selected=select.value;
      const options=roster.filter(c=>c.roles.includes(i+4))
        .sort((a,b)=>a.name.localeCompare(b.name,'ru'));
      if(options.length===select.length-1&&options.every(({id,name},index)=>
        select.options[index+1].value===id&&(select.options[index+1].dataset.name||select.options[index+1].textContent)===name))continue;
      select.replaceChildren(new Option('Любой',''),...options.map(({id,name})=>new Option(name,id)));
      if(options.some(c=>c.id===selected))select.value=selected;
    }
  }
  function available(snapshot,stale=false){
    data=usable(snapshot)?withArchiveStatus(snapshot,stale):null;
    rows=data?data.rows.filter(r=>lookup.has(r.adc)&&lookup.has(r.support)):[];
  }
  function scheduleDuo(){
    clearTimeout(timer);
    if(page.hidden||document.hidden||navigator.onLine===false)return;
    if(checks<=0){
      if(limited&&retryDue>Date.now())timer=setTimeout(updateControls,Math.max(100,reliability.timerDelay(retryDue)));
      return;
    }
    if(!failed&&!data?.partial&&!data?.archive)return;
    // Netlify already runs scheduled updates; the UI adds only a few spaced
    // attempts while it is actually open and visible, not a 12s polling loop.
    const when=failed?retryDue:Date.now()+60000*2**(3-checks);
    timer=setTimeout(()=>{
      if(page.hidden||document.hidden||navigator.onLine===false)return;
      checks--;
      refresh(run,false,true);
    },Math.max(100,reliability.timerDelay(when)));
  }
  function fallback(){
    const saved=usable(lastGood)?lastGood:storedDuo();
    available(saved||pool,true);
  }
  async function refresh(token,manual=false,force=false){
    clearTimeout(timer);
    if(page.hidden||document.hidden)return;
    const pause=reliability.read(duoPause,4096);
    if(pause&&Number.isSafeInteger(pause.until)&&pause.until>retryDue&&pause.until>Date.now()){retryDue=pause.until;limited=pause.limited===true}
    if(navigator.onLine===false||retryDue>Date.now()&&(!manual||limited)){
      failed=true;loading=false;fallback();showAvailability();scheduleDuo();return;
    }
    loading=true;
    showAvailability();
    try{
      const snapshot=await load(force||manual);
      if(token!==run||page.hidden)return;
      failed=false;limited=false;retryDue=0;attempt=0;
      reliability.write(duoPause,{until:0,limited:false});
      available(snapshot);
    }catch(error){
      if(token!==run||page.hidden)return;
      failed=true;limited=error?.status===429;
      retryDue=reliability.retryAt(error,++attempt,60000);
      limited=limited||error?.retryAt>Date.now();
      reliability.write(duoPause,{until:retryDue,limited});
      fallback();
    }
    loading=false;
    showAvailability();scheduleDuo();
  }
  function rosterChanged(){
    if(page.hidden)return;
    updateOptions();
    if(data&&!loading)available(data,failed);
    markResult();
    showAvailability();
  }
  document.addEventListener('lolroll:roster',rosterChanged);
  document.addEventListener('lolroll:realm',rosterChanged);
  function visibleDuo(){
    if(page.hidden)return;
    if(document.hidden){clearTimeout(timer);return}
    if(!loading)refresh(run);
  }
  document.addEventListener('visibilitychange',visibleDuo);
  window.addEventListener('online',visibleDuo);
  window.addEventListener('offline',()=>{if(!page.hidden&&!loading){failed=true;fallback();showAvailability();clearTimeout(timer)}});
  const duration=3000;
  let audioBuffer,audioSource,reelAnimation;
  function prepareSound(){
    if(!prefs.sound||!context||audioBuffer)return;
    const ctx=context;
    const url=(adminPage?'../':'')+'assets/audio/duo-roll.flac';
    audioBuffer=fetch(url,{signal:reliability.timeout(4500)})
      .then(res=>{if(!res.ok)throw Error();return res.arrayBuffer()})
      .then(bytes=>ctx.decodeAudioData(bytes))
      .catch(()=>{audioBuffer=null});
  }
  async function playSound(token,started){
    const ctx=context,buffer=await audioBuffer;
    const elapsed=(performance.now()-started)/1000;
    if(!buffer||!prefs.sound||ctx!==context||ctx?.state!=='running'||token!==run||page.hidden||elapsed>.65)return;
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
    links.replaceChildren();
    cards.replaceChildren();
    scene.classList.remove('revealed');
    const back=lanes.map(lane=>'<div class="back duoPortrait">'+
      face(null).replace(/(id="|#)(gold|star|crown)/g,'$1'+lane+'-$2')+'</div>').join('');
    scene.innerHTML='<div class="duoWindow"><div class="duoTrack"><div class="duoPair">'+back+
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
      if(token!==run||page.hidden)return false;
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
    if(spin.disabled||page.hidden)return;
    const token=run;
    busy=true;
    updateControls();
    initAudio(false);
    if(motionEnabled())prepareSound();
    reset();
    summary.textContent='Подбираем пару…';
    try{
      if(!fresh()&&retryDue<=Date.now()&&navigator.onLine!==false)await refresh(token);
      if(token!==run||page.hidden||!valid.length)return;
      const resultData=data;
      const choices=valid.filter(r=>r.adc!==last?.adc||r.support!==last?.support);
      const pair=pick(choices.length?choices:valid);
      spin.textContent='Крутим…';
      if(!await roll(valid,pair,token)||token!==run||page.hidden)return;
      const nodes=lanes.map((lane,i)=>{
        const node=document.createElement('article');
        node.setAttribute('aria-label',(i?'Поддержка':'Стрелок')+' · '+lookup.get(pair[lane]).name);
        return node;
      });
      cards.append(...nodes);
      nodes.forEach((node,i)=>{
        const jump=document.createElement('button');
        jump.type='button';
        jump.textContent='Сборка · '+lookup.get(pair[lanes[i]]).name;
        node.tabIndex=-1;
        jump.onclick=()=>{
          node.focus({preventScroll:true});
          node.scrollIntoView({block:'start',behavior:motionEnabled()?'smooth':'instant'});
        };
        links.append(jump);
      });
      last=pair;
      const stats=document.createElement('span');
      const rate=document.createElement('strong');
      rate.textContent=(100*pair.wins/pair.games).toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
      const unit={one:'игра',few:'игры',many:'игр'}[plurals.select(pair.games)];
      stats.append(lookup.get(pair.adc).name+' + '+lookup.get(pair.support).name+' · ',rate,
        ' побед вместе · '+pair.games.toLocaleString('ru')+' '+unit+(pair.games<500?' · малая выборка':'')+(resultData.partial?' · неполные данные':'')+' · ');
      summary.replaceChildren(stats);
      shownPool={patch:resultData.patch,at:resultData.at,receivedAt:resultData.receivedAt,archive:resultData.archive,label:document.createTextNode('')};
      stats.append(shownPool.label);markResult();
      const tip=document.createElement('p');
      tip.textContent=advice[pair.adc]||({Braum:'После замедления Q Браума атакуйте отмеченную цель.',Thresh:'Дождитесь попадания Q Треша, прежде чем сближаться.',Blitzcrank:'Освободите линию от миньонов для Q Блицкранка.'}[pair.support]||'');
      if(tip.textContent)tip.textContent='Совет LoLRoll · '+tip.textContent;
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
  clear.onclick=()=>{
    for(const select of selects)select.value='';
    reset();showAvailability();
    selects[0].focus({preventScroll:true});
  };
  for(const select of selects)select.onchange=()=>{
    reset();
    showAvailability();
  };
  retry.onclick=()=>{
    selects[0].focus();
    refresh(run,true);
  };
  pages.register('duo',page,()=>{
    checks=3;reset();
    updateOptions();
    if(usable(pool))available(pool,!fresh()||failed);else data=null;
    selects[0].focus({preventScroll:true});
    refresh(++run);
  },()=>{
    clearTimeout(timer);run++;busy=false;loading=false;reelAnimation?.cancel();reelAnimation=null;stopSound();
    scene.classList.remove('rolling');scene.replaceChildren();links.replaceChildren();cards.replaceChildren();
  });
  spin.onclick=draw;
})();
