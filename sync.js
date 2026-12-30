'use strict';
const sharedRoster=(()=>{
  const api='https://lolroll-roster-intensa.flutedaria128.chatgpt.site';
  const storageKey='lolroll-shared-v1';
  const onOwnerPage=/\/intensa-emozione\/(index\.html)?$/.test(location.pathname);
  const key=onOwnerPage?location.hash.slice(1):'';
  if(onOwnerPage&&location.hash)history.replaceState(null,'',location.pathname);
  let version='0', reading=false, ticket=0, toastTimer;
  const overrides=new Set();
  const validId=id=>typeof id==='string'&&/^(?:[A-Z][A-Za-z0-9]{1,28}|user-[a-f0-9-]{36})$/.test(id);
  let catalog=null, portraits=null;
  function checkedPortraits(fresh){
    if(!fresh||!Number.isSafeInteger(fresh.rev)||fresh.rev<=0||!fresh.cards||
      typeof fresh.cards!=='object'||Array.isArray(fresh.cards))return portraits;
    if(portraits&&fresh.rev<=portraits.rev)return portraits;
    const rows=Object.entries(fresh.cards);
    if(rows.length>300)return portraits;
    const cards=Object.create(null);
    for(const [id,value] of rows){
      if(!/^[A-Z][A-Za-z0-9]{1,28}$/.test(id)||!Array.isArray(value)||value.length!==2)continue;
      const [num,patch]=value;
      if(Number.isSafeInteger(num)&&num>=0&&num<=99999&&typeof patch==='string'&&
        /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(patch))cards[id]=value;
    }
    return Object.keys(cards).length?{rev:fresh.rev,cards}:portraits;
  }
  function prepare(snapshot){
    if(!Array.isArray(snapshot.changes)||typeof snapshot.version!=='string'||!snapshot.version)throw Error('Некорректный список');
    snapshot={...snapshot,art:checkedPortraits(snapshot.art)};
    const official=new Map(defaults);
    const fresh=snapshot.catalog;
    if(fresh&&(!catalog||fresh.at>=catalog.at)){
      if(!Number.isSafeInteger(fresh.at)||!/^\d+\.\d+\.\d+$/.test(fresh.patch)||!Array.isArray(fresh.cards)||fresh.cards.length>300)throw Error('catalog');
      if(fresh.statsAt!=null&&(!Number.isSafeInteger(fresh.statsAt)||fresh.statsAt<0||fresh.statsAt>fresh.at))throw Error('stats');
      const seen=new Set();
      for(const row of fresh.cards){
        const {id,name,roles}=row;
        if(typeof id!=='string'||!/^[A-Z][A-Za-z0-9]{1,28}$/.test(id)||seen.has(id)||!validName(name)||
          !Array.isArray(roles)||new Set(roles).size!==roles.length||
          !roles.every(r=>Number.isInteger(r)&&r>=1&&r<=5))throw Error('catalog');
        seen.add(id);
        official.set(id,{art:3,range:'',damage:'',picture:true,
          ...defaults.get(id),id,name,roles,riotPortrait:!!row.riotPortrait,riotPatch:fresh.patch});
      }
    }else if(catalog)snapshot={...snapshot,catalog};
    const next=new Map(official);
    const ids=new Set();
    for(const c of snapshot.changes){
      if(!validId(c?.id)||!validName(c.name)||!['AD','AP'].includes(c.damage)||
        !['melee','ranged'].includes(c.range)||!Array.isArray(c.roles)||!c.roles.length||new Set(c.roles).size!==c.roles.length||
        !c.roles.every(n=>Number.isInteger(n)&&n>=1&&n<=5)||
        (c.image&&!/^portrait\/[a-f0-9-]{36}\.webp$/.test(c.image)))throw Error('Портрет или данные карты');
      const {id,name,damage,range,roles,image}=c;
      if(ids.has(id)||(!official.has(id)&&!id.startsWith('user-')))throw Error('ID');
      const effect=typeof c.legendary==='boolean'?(effectFor(c)||{legendary:false}):{};
      next.set(id,{art:3,...official.get(id),id,name,damage,range,roles,image,...effect});
      ids.add(id);
    }
    const cards=Array.from(next.values());
    if(!cards.some(c=>c.roles.length))throw Error('roles');
    return {snapshot,ids,official,cards:cards.sort((a,b)=>a.name.localeCompare(b.name,'ru'))};
  }
  function merge({snapshot,ids,official,cards}){
    for(const [id,c] of official)defaults.set(id,c);
    catalog=snapshot.catalog||null;
    portraits=snapshot.art;
    overrides.clear();
    for(const id of ids)overrides.add(id);
    version=snapshot.version;
    champions.splice(0,champions.length,...cards);
  }
  function notify(message){
    clearTimeout(toastTimer);
    $('toast').hidden=false;$('toast').textContent=message;
    toastTimer=setTimeout(()=>$('toast').hidden=true,6500);
  }
  function apply(prepared){
    const data=prepared.snapshot;
    if(version===data.version&&catalog?.at===data.catalog?.at&&portraits?.rev===data.art?.rev)return;
    merge(prepared);
    try{localStorage.setItem(storageKey,JSON.stringify(data))}catch{}
    lookup.clear();for(const c of champions)lookup.set(c.id,c);
    for(const id of excluded)if(!lookup.has(id))excluded.delete(id);
    prefs.history=prefs.history.filter(e=>lookup.has(e.id));
    refreshPool();
    document.dispatchEvent(new Event('lolroll:roster'));
    if(!$('stage').classList.contains('won'))preview();
    // Nothing here was changed by the user. A stale tab must not overwrite
    // the latest pool, filters, audio preferences or history on refresh.
    if($('panel').open&&!$('catalog').hidden)renderList();
  }
  async function request(path,body){
    const headers={};
    if(body)headers['X-Lolroll-Key']=key;
    const resp=await fetch(api+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,
      cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(body?20000:8000)});
    if(resp.status===403)throw Error('Ссылка недействительна. Доступ к редактору закрыт.');
    if(resp.status===409)throw Error('Список уже изменён. Закройте редактор и откройте заново.');
    if(resp.status===413)throw Error('Слишком большой файл. Уменьшите портрет или звук.');
    if(resp.status===400)throw Error('Проверьте данные карточки и формат звука.');
    if(!resp.ok)throw Error('Не удалось получить данные. Попробуйте ещё раз.');
    return resp.json();
  }
  let pending,retry,failures=0,loaded=false;
  function status(message){
    $('rosterStatus').textContent=message;
    if($('panel').open&&!$('catalog').hidden&&!visible.length)renderList();
  }
  function flush(){
    if(!pending||spinning||$('teamCards').classList.contains('rolling')||
      $('duoScene').classList.contains('rolling')||
      document.querySelector('dialog[open]:not(#panel):not(#directory):not(#duoPanel):not(#draftPanel):not(#playerHub)')||($('panel').open&&$('catalog').hidden))return;
    const data=pending;
    pending=null;
    try{
      apply(data);
      loaded=true;failures=0;
      status('');
    }catch{failed()}
  }
  function failed(){
    status('Список может быть неполным. Повторяем загрузку…');
    clearTimeout(retry);
    retry=setTimeout(refresh,Math.min(30000,2000*2**Math.min(failures++,4)));
  }
  async function refresh(){
    if(reading||document.hidden)return;
    clearTimeout(retry);
    reading=true;
    const current=++ticket;
    if(!loaded&&!failures)status('Загружаем общие карты…');
    try{
      const data=await request('/roster'+(catalog?'?at='+catalog.at+'&v='+encodeURIComponent(version)+'&art='+(portraits?.rev??0):''));
      if(current===ticket&&data.unchanged===true&&data.version===version&&data.at===catalog?.at){
        pending=null;loaded=true;failures=0;status('');return;
      }
      if(current===ticket){pending=prepare(data);flush()}
    }catch{if(current===ticket)failed()}finally{reading=false}
  }
  async function edit(path,body){
    ++ticket;pending=null;
    const data=await request(path,body);
    ++ticket;pending=null;
    apply(prepare(data));loaded=true;failures=0;status('');
  }
  async function init(){
    if(location.protocol==='file:')return;
    const observer=new MutationObserver(flush);
    for(const node of [$('stage'),$('teamCards'),$('duoScene')])observer.observe(node,{attributes:true,attributeFilter:['class']});
    document.addEventListener('close',flush,true);
    if(key){
      try{
        if(!/^[a-f0-9]{64}$/.test(key))throw Error('Некорректная ссылка редактора.');
        const data=await request('/check',{});
        pending=prepare(data);flush();
        const {setup}=await import('./editor.js?v=1150');
        setup({
          overrides,canEditEffects:data.effectsVersion===1,canUpload:data.audioVersion===1,
          async reload(){await edit('/check',{})},
          async publish(change){await edit('/save',{...change,version})},
          notify
        });
        notify('Вход выполнен. Редактор доступен в верхнем меню.');
      }catch(e){notify(e.message||'Не удалось проверить доступ.')}
    }
    refresh();
    setInterval(refresh,30000);
    $('panel').addEventListener('close',refresh);
    $('lobby').addEventListener('close',refresh);
    $('rules').addEventListener('close',refresh);
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('online',refresh);
  }
  return {init,api,notify,get catalog(){return catalog},art:id=>portraits?.cards[id],photo:path=>api+'/'+path,restore(){
    if(location.protocol==='file:')return;
    try{const saved=localStorage.getItem(storageKey);if(saved)merge(prepare(JSON.parse(saved)))}catch{}
  }};
})();
document.addEventListener('DOMContentLoaded',sharedRoster.init);
