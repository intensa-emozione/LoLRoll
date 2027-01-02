'use strict';
(()=>{
  const ids=new URLSearchParams(location.search).getAll('result');
  if(!ids.length)return;
  // Do not retain the bearer link in history, storage, or subresource referrers.
  history.replaceState(null,'',location.pathname);
  const home=document.querySelector('main');
  home.hidden=true;
  document.querySelector('header nav').hidden=true;
  $('amount').hidden=true;
  document.title='Результат из Discord · LolRoll';
  const page=document.createElement('section');
  page.id='snapshot';
  page.setAttribute('role','main');
  page.innerHTML=`
    <div class="intro"><div class="kicker">Discord</div><h1>Результат раунда</h1></div>
    <div class="snapState" role="status">Загружаем результат…</div>
    <div class="snapCards" role="group" aria-label="Чемпионы и роли"></div>
    <div id="snapGuide" aria-label="Статистика выбранного чемпиона"></div>`;
  home.after(page);
  const link=document.createElement('a');
  link.href=location.pathname;
  link.className='snapHome';
  link.textContent='Главное меню';
  document.querySelector('header').append(link);
  // Suppress the roulette's global Space shortcut, not the native button action.
  document.addEventListener('keydown',e=>{if(e.code==='Space')e.stopPropagation()},true);

  const state=page.querySelector('.snapState'),cards=page.querySelector('.snapCards');
  const guide=$('snapGuide');
  const expired='Ссылка устарела. Откройте свежий результат в Discord.';
  let deadline,selected=0;
  function message(text){
    state.hidden=false;
    state.textContent=text;
    guide.replaceChildren();
    cards.replaceChildren();
  }
  function show(picks){
    let waiting=picks.some(p=>!lookup.has(p.id));
    let activeGuide;
    state.hidden=true;
    const buttons=picks.map((_,index)=>{
      const card=document.createElement('button');
      card.setAttribute('aria-controls',guide.id);
      card.onclick=()=>select(index);
      cards.append(card);
      return card;
    });
    function select(index){
      selected=index;
      buttons.forEach((card,i)=>card.setAttribute('aria-pressed',String(i===index)));
      const {id,role}=picks[index],champ=lookup.get(id);
      // Refresh names and portraits without discarding the user's open matchup.
      if(champ&&activeGuide===id)return;
      activeGuide=champ?id:undefined;
      guide.replaceChildren();
      if(!champ)guide.textContent=waiting?'Загружаем общий каталог…':'Карта отсутствует в загруженном каталоге.';
      else if(!defaults.has(id))guide.textContent='Пользовательская карта · В OP.GG нет статистики этой карты.';
      else matchups.guide(guide,champ,role,true);
    }
    function render(){
      if(Date.now()>=deadline)return;
      picks.forEach(({id,role},i)=>{
        const champ=lookup.get(id),card=buttons[i];
        const effect=champ&&effectFor(champ,role);
        card.classList.toggle('rare',!!effect);
        card.innerHTML=(champ?art(champ):'')+'<strong></strong><span>'+icon(role)+labels[role]+'</span>';
        card.querySelector('strong').textContent=champ?.name||(waiting?'Загрузка…':'Карта не найдена');
      });
      select(selected);
    }
    // The catalog and the result load concurrently; never show an unrelated substitute.
    const ready=()=>{waiting=false;render()};
    const timeout=waiting?setTimeout(ready,9000):null;
    function update(){clearTimeout(timeout);ready()}
    document.addEventListener('lolroll:roster',update);
    render();
    let expiryTimer;
    const check=()=>{
      clearTimeout(expiryTimer);
      const left=deadline-Date.now();
      if(left>0){expiryTimer=setTimeout(check,Math.min(left,2147483647));return}
      clearTimeout(timeout);
      document.removeEventListener('lolroll:roster',update);
      window.removeEventListener('pageshow',check);
      document.removeEventListener('visibilitychange',check);
      message(expired);
    };
    document.addEventListener('visibilitychange',check);
    window.addEventListener('pageshow',check);
    check();
  }
  async function load(){
    if(ids.length!==1||!/^[a-f0-9]{32}$/i.test(ids[0]))return message('Некорректная ссылка на результат.');
    try{
      const response=await fetch(sharedRoster.api+'/discord/result?id='+ids[0],{
        cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:reliability.timeout(9000)
      });
      if([403,404,410].includes(response.status))return message(expired);
      if(!response.ok)throw Error();
      const {picks,expires}=await response.json();
      if(!Number.isSafeInteger(expires)||!Array.isArray(picks)||!picks.length||picks.length>5||
        picks.some(p=>!Number.isInteger(p?.role)||p.role<1||p.role>5||
          typeof p.id!=='string'||!/^(?:[A-Z][A-Za-z0-9]{1,28}|user-[a-f0-9-]{36})$/.test(p.id))||
        new Set(picks.map(p=>p.id)).size!==picks.length||new Set(picks.map(p=>p.role)).size!==picks.length)throw Error();
      if(expires<=Date.now())return message(expired);
      deadline=expires;
      show(picks);
    }catch{
      message('Не удалось получить результат. Повторите попытку.');
      const retry=document.createElement('button');
      retry.textContent='Повторить';
      retry.onclick=()=>{message('Загружаем результат…');load()};
      state.append(retry);
    }
  }
  load();
})();
