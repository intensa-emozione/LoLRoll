'use strict';
const roomRules=(()=>{
  let roles,bans,editable,onlyBanned,teamSize,save,shown,busy;
  const hint=()=>'Минимум ролей — '+teamSize+'. Сохранение сбросит текущий результат.';
  function enoughLanes(pool){
    // Reassign flexible champions when a later role has no other candidate.
    const assigned=new Map();
    function take(role,seen){
      for(const champ of pool){
        if(!champ.roles.includes(role)||seen.has(champ))continue;
        seen.add(champ);
        if(!assigned.has(champ)||take(assigned.get(champ),seen)){
          assigned.set(champ,role);
          return true;
        }
      }
      return false;
    }
    for(const role of roles)if(take(role,new Set())&&assigned.size===teamSize)return true;
    return false;
  }
  function counts(){
    $('roleCount').textContent=roles.size+' из 5';
    $('onlyBanned').textContent='Запрещено · '+bans.size;
    $('onlyBanned').setAttribute('aria-pressed',onlyBanned);
    const pool=champions.filter(c=>!bans.has(c.id)&&c.roles.some(r=>roles.has(r)));
    const reason=roles.size<teamSize?'Минимум ролей — '+teamSize+'.':
      bans.size>256?'Допустимо до 256 запретов.':pool.length<teamSize?'Слишком мало чемпионов для команды.':
      !enoughLanes(pool)?'В списке не хватает чемпионов для разных ролей.':'';
    const missing=[...bans].filter(id=>!lookup.has(id)).length;
    $('ruleNote').textContent=missing?'В списке недоступны '+missing+' карт. Закройте правила и откройте снова для обновления.':editable?reason||hint():'Правила меняет ведущий. Запрещённые чемпионы отмечены галочкой.';
    $('applyRules').disabled=!!reason||busy||!!missing;
  }
  function list(){
    const q=normalizeName($('banSearch').value);
    shown=champions.filter(c=>(!onlyBanned||bans.has(c.id))&&
      [c.id,c.name,aliases[c.id]].some(v=>v&&normalizeName(v).includes(q)));
    $('banList').innerHTML=shown.map(c=>`<label class="banRow">
      <input type="checkbox" value="${c.id}" ${editable?'':'disabled'} ${bans.has(c.id)?'checked':''}>
      ${listArt(c)}<span>${c.name}<small>${c.roles.map(r=>labels[r]).join(' · ')}</small></span></label>`).join('')||
      '<p class="empty">Нет совпадений</p>';
    observePortraits($('banList'));
    $('banAll').disabled=!shown.length||onlyBanned;
    counts();
  }
  function draw(){
    $('roleChoices').innerHTML=labels.slice(1).map((name,i)=>
      `<button value="${i+1}" aria-pressed="${roles.has(i+1)}" ${editable?'':'disabled'}>${icon(i+1)}${name}</button>`).join('');
    list();
  }
  $('roleChoices').onclick=e=>{
    const b=e.target.closest('button');if(!editable||!b)return;
    const role=+b.value;
    if(roles.has(role))roles.delete(role);else roles.add(role);
    b.setAttribute('aria-pressed',roles.has(role));counts();
  };
  $('banList').onchange=e=>{
    if(!editable)return;
    if(e.target.checked)bans.add(e.target.value);else bans.delete(e.target.value);
    if(onlyBanned)list();else counts();
  };
  $('onlyBanned').onclick=()=>{onlyBanned=!onlyBanned;list()};
  $('banSearch').oninput=()=>{list();$('banList').scrollTop=0};
  $('banAll').onclick=()=>{for(const c of shown)bans.add(c.id);list()};
  $('allowAll').onclick=()=>{bans.clear();onlyBanned=false;list()};
  $('resetRules').onclick=()=>{roles=new Set([1,2,3,4,5]);bans.clear();onlyBanned=false;$('banSearch').value='';draw()};
  $('closeRules').onclick=()=>{if(!busy)$('rules').close()};
  $('rules').oncancel=e=>{if(busy)e.preventDefault()};
  $('applyRules').onclick=async()=>{
    if(!editable||busy)return;
    busy=true;$('rules').inert=true;
    try{await save({roles:[...roles],bans:[...bans]})}
    finally{busy=false;$('rules').inert=false}
  };
  return {open(room,host,submit){
    editable=host;teamSize=Math.max(2,room.players.length);save=submit;
    roles=new Set(room.rules.roles);bans=new Set(room.rules.bans);
    onlyBanned=false;$('banSearch').value='';
    $('banTools').hidden=$('ruleActions').hidden=!editable;
    draw();$('rules').showModal();$('banList').scrollTop=0;
  }};
})();

function showLineup(picks){
  const {ad,ap,melee,ranged,lanes,missing}=matchups.describeLineup(picks);
  const split=(a,n,b,m)=>`<div class="split"><span>${a} <b>${n}</b></span><span>${b} <b>${m}</b></span>
    <div><i style="width:${100*n/picks.length}%"></i></div></div>`;
  $('lineup').innerHTML=`<details>
    <summary><strong>Состав · ${lanes.length}/5</strong>${split('AD',ad,'AP',ap)}${split('Ближний',melee,'Дальний',ranged)}</summary>
    <p>${missing.length?'Свободные роли — '+missing.join(', '):'Все пять ролей заняты.'}
    Данные карточек описывают основной урон и дистанцию боя. Оценки силы команды нет.</p>
    </details>`;
  $('lineup').hidden=false;
}
