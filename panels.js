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
  const q=normalizeName($('search').value);
  visible=champions.filter(c=>[c.name,c.id,aliases[c.id]].some(name=>name&&normalizeName(name).includes(q)));
  $('count').textContent='Выбрано '+pool.length+' из '+champions.length;
  const include=visible.some(c=>excluded.has(c.id));
  $('toggle').textContent=include?'Добавить все':'Исключить все';
  $('toggle').disabled=!visible.length||(!include&&pool.length<=visible.length);
  $('toggle').style.opacity=$('toggle').disabled ? .4 : 1;
  $('toggle').onclick=()=>changePool(visible,include);
  $('list').innerHTML=visible.map(c=>`<div class="row" data-id="${c.id}">
    <label><input type="checkbox" ${excluded.has(c.id)?'':'checked'} ${pool.length===1&&c===pool[0]?'disabled':''}>
    ${art(c)}<span>${c.name}<small>${c.roles.map(i=>labels[i]).join(' · ')}</small></span></label>
</div>`).join('')||'<p class="empty">Никого не нашли</p>';
  $('bottom').innerHTML='<span>Найдено '+visible.length+'</span><button id="reset">Выбрать всех</button>';
  if(q&&visible.length){
    const only=document.createElement('button');
    only.textContent='Только найденные';
    only.onclick=()=>{
      excluded.clear();
      changePool(champions.filter(c=>!visible.includes(c)),false);
    };
    $('bottom').prepend(only);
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
  $('heading').textContent='Чемпионы';
  $('catalog').hidden=false;
  $('search').value='';
  renderList();
  $('panel').showModal();$('list').scrollTop=0;
};
$('past').onclick=()=>{
  $('heading').textContent='История';
  $('catalog').hidden=true;
  $('list').innerHTML=prefs.history.map(({id,r,time})=>{
    const c=lookup.get(id);
    return `<div class="row">${art(c)}<span>${c.name}<small>${labels[r]}</small></span><small>${new Date(time).toLocaleString('ru',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</small></div>`;
  }).join('')||'<p class="empty">Здесь появятся результаты после первого вращения.</p>';
  $('bottom').innerHTML=prefs.history.length?'<span>Последние результаты · '+prefs.history.length+'</span><button id="clear">Очистить</button>':'';
  if($('clear'))$('clear').onclick=()=>{
    $('clear').textContent='Подтвердить удаление';
    $('clear').onclick=()=>{prefs.history=[];persist();$('panel').close()};
  };
  $('panel').showModal();$('list').scrollTop=0;
};
$('panel').onclose=()=>{if(dirty){preview();dirty=false}};
$('panel').onclick=e=>{
  if(e.target!==$('panel'))return;
  const {left,right,top,bottom}=e.target.getBoundingClientRect();
  if(e.clientX<left||e.clientX>right||e.clientY<top||e.clientY>bottom)$('panel').close();
};
$('close').onclick=()=>$('panel').close();
