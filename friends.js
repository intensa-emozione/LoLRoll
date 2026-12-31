'use strict';
(()=>{
const dialog=$('friendsStats'),form=$('friendsAdd'),field=$('friendsId'),region=$('friendsRegion');
const consent=$('friendsConsent');
const list=$('friendsList'),queue=$('friendsQueue'),days=$('friendsDays'),compare=$('friendsCompare');
const status=$('friendsStatus'),inputError=$('friendsInputError'),results=$('friendsResults');
const storage='lolroll:friends:1';
const regions=['RU','EUW','EUNE','KR','NA','BR','JP','TR','OCE','LAN','LAS'];
const queues={
  SOLORANKED:'Соло / дуо',FLEXRANKED:'Гибкая',NORMAL:'Обычная',QUICKPLAY:'Быстрая игра',
  SWIFTPLAY:'Стремительная игра',ARAM:'ARAM',ARAM_MAYHEM:'Хаос в ARAM',ALL:'Все очереди'
};
const date=new Intl.DateTimeFormat('ru-RU',{dateStyle:'medium'});
const stamp=new Intl.DateTimeFormat('ru-RU',{dateStyle:'short',timeStyle:'short'});
const decimal=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
const percent=new Intl.NumberFormat('ru-RU',{style:'percent',maximumFractionDigits:1});
let players=restore(),job,opener,shown;
for(const code of regions)region.add(new Option(code,code));
for(const [id,title] of Object.entries(queues))queue.add(new Option(title,id));
function node(tag,text){const el=document.createElement(tag);el.textContent=text;return el}
function same(a,b){return a.region===b.region&&a.id.toLowerCase()===b.id.toLowerCase()}
function valid(p){
  return typeof p?.id==='string'&&regions.includes(p.region)&&
    /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} ]{1,14}[\p{L}\p{M}\p{N}]#[\p{L}\p{N}]{3,5}$/u.test(p.id);
}
function restore(){
  try{
    const rows=JSON.parse(localStorage.getItem(storage));
    const validRows=[];
    if(Array.isArray(rows)){
      for(const row of rows.slice(0,5)){
        if(valid(row)&&!validRows.some(p=>same(p,row)))validRows.push({id:row.id,region:row.region});
      }
    }
    return validRows;
  }catch{return []}
}
function save(){
  try{
    if(players.length)localStorage.setItem(storage,JSON.stringify(players));
    else localStorage.removeItem(storage);
  }catch{inputError.textContent='Браузер заблокировал сохранение. Список доступен до закрытия страницы.'}
}
function cancel(){
  job?.abort();job=null;
  compare.removeAttribute('aria-busy');
  compare.disabled=players.length<2;
}
function resetResults(){
  cancel();
  shown=null;
  status.textContent='';
  results.replaceChildren();
}
function renderList(){
  const nodes=players.map((p,i)=>{
    const row=node('li',''),label=node('span',p.id+' · '+p.region),remove=node('button','Убрать');
    remove.type='button';
    remove.setAttribute('aria-label','Убрать '+p.id+' · '+p.region);
    remove.onclick=()=>{
      players=players.filter((_,index)=>index!==i);
      inputError.textContent='';
      save();resetResults();renderList();
      (list.querySelectorAll('button')[i]||list.querySelector('li:last-child button')||field).focus();
    };
    row.append(label,remove);
    return row;
  });
  list.replaceChildren(...nodes);
  form.hidden=players.length>=5;
  compare.disabled=players.length<2||!!job;
}
function resetConsent(){
  consent.checked=false;
  inputError.textContent='';
}
field.oninput=region.onchange=resetConsent;
function open(event){
  opener=event.currentTarget;
  resetConsent();
  renderList();
  dialog.showModal();
  (form.hidden?compare:field).focus();
}
$('roomFriendsStats').onclick=$('lobbyFriendsStats').onclick=open;
$('friendsClose').onclick=()=>dialog.close();
dialog.onclose=()=>{
  if(job){cancel();status.textContent=''}
  if(opener?.getClientRects().length)opener.focus();
  else $('rooms').focus();
};
form.onsubmit=event=>{
  event.preventDefault();
  inputError.textContent='';
  if(players.length>=5||!consent.checked)return;
  const entry={id:field.value.trim().normalize('NFC'),region:region.value};
  if(!valid(entry)){
    inputError.textContent='Введите Riot ID в формате Имя#Тег. Имя — 3–16 знаков, тег — 3–5 букв или цифр.';
    field.focus();
    return;
  }
  if(players.some(p=>same(p,entry))){
    inputError.textContent='Этот Riot ID уже добавлен для выбранного региона.';
    field.focus();
    return;
  }
  players.push(entry);
  save();resetResults();renderList();form.reset();
  (form.hidden?compare:field).focus();
};
queue.onchange=days.onchange=resetResults;
window.addEventListener('storage',event=>{
  if(event.key!==storage&&event.key!==null)return;
  players=restore();resetResults();renderList();
});
function playerCard(player,data){
  const card=node('article','');
  card.append(node('h3',player.id+' · '+player.region));
  if(data.error){
    card.append(node('p',data.error==='busy'?'Лимит запросов. Повторите позже.':'Историю получить не удалось. Проверьте Riot ID и регион.'));
    return card;
  }
  const decided=data.wins+data.losses;
  const stats=decided
    ?percent.format(data.wins/decided)+' побед · '+data.wins+' В / '+data.losses+' П'
    :'Нет подтверждённых побед и поражений';
  const span=data.from===null?'':date.formatRange(data.from,data.to);
  const observed=data.sample?'Матчей в выборке: '+data.sample+' из '+data.received+' · '+span
    :data.received?'Нет матчей по фильтрам':'OP.GG не вернул матчи';
  card.append(node('strong',stats),node('p',observed));
  if(data.kdaSample)card.append(node('p','Средний KDA: '+decimal.format(data.kda)+' · матчей с данными: '+data.kdaSample));
  if(data.discarded)card.append(node('p','Не удалось подтвердить записей: '+data.discarded));
  card.append(node('small','Данные от '+stamp.format(data.checked)));
  return card;
}
function groupList(title,groups){
  const section=node('section','');
  section.append(node('h3',title));
  if(!groups.length){
    section.append(node('p','В выбранной выборке нет подтверждённых игр в одной команде.'));
    return section;
  }
  const rows=node('ol','');
  for(const [index,g] of groups.entries()){
    const item=node('li','');
    const names=g.members.map(i=>players[i].id+' · '+players[i].region);
    const label=index===0&&g.games>=3?'Лучший результат в выборке · ':'';
    item.append(node('strong',names.join(' / ')),
      node('span',label+percent.format(g.wins/g.games)+' побед · '+g.wins+' из '+g.games+
        (g.games<3?' · малая выборка':'')));
    rows.append(item);
  }
  section.append(rows);
  return section;
}
function render(data){
  const cards=node('div','');cards.className='friendsCards';
  cards.append(...players.map((p,i)=>playerCard(p,data.individual[i])));
  const {joint}=data;
  const period=data.since===null?'Вся доступная история':date.formatRange(data.since,data.until);
  const note=node('p','Совместные игры засчитываются по точному ID матча и подтверждённой общей стороне. '+
    'Составы включают всех указанных игроков, даже если с ними играли другие друзья. '+
    'Переигровки и ничьи не входят в винрейт. Лидер показывается от трёх игр.');
  const overlap=node('p','Матчей с общим ID: '+joint.overlap+
    (joint.unverified?' · с неполным или противоречивым подтверждением: '+joint.unverified:''));
  results.replaceChildren(node('h3','Игроки'),node('p',queues[queue.value]+' · '+period),cards,
    groupList('Пары',joint.pairs),groupList('Составы из 3–5 друзей',joint.lineups),overlap,note);
}
compare.onclick=async()=>{
  if(job||players.length<2)return;
  const current=new AbortController();
  job=current;
  compare.setAttribute('aria-busy','true');
  status.textContent='Загружаем историю OP.GG…';
  try{
    const response=await fetch(sharedRoster.api+'/friends/stats',{
      method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
      body:JSON.stringify({players,queue:queue.value,days:Number(days.value),optIn:true}),
      signal:AbortSignal.any([current.signal,AbortSignal.timeout(16000)])
    });
    if(!response.ok)throw Object.assign(Error(),{status:response.status});
    const data=await response.json();
    if(job!==current)return;
    render(data);
    shown=data.until;
    status.textContent=data.individual.some(g=>g.error)
      ?'Часть историй недоступна. Совместные результаты учитывают только полученные данные.'
      :'Сравнение готово.';
  }catch(error){
    if(job!==current)return;
    const message=error.status===429?'Лимит запросов OP.GG. Повторите позже.':
      error.status===400?'Проверьте Riot ID, регионы и фильтры.':
        'Не удалось получить историю OP.GG. Проверьте сеть, Riot ID и регионы.';
    status.textContent=message+(shown?' Показан предыдущий результат от '+stamp.format(shown)+'.':'');
  }finally{if(job===current)cancel()}
};
})();
