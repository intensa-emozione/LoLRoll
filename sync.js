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
  function merge(snapshot){
    if(!Array.isArray(snapshot.changes)||typeof snapshot.version!=='string')throw Error('Некорректный список');
    const next=new Map(defaults);
    overrides.clear();
    for(const c of snapshot.changes){
      if(!validId(c?.id)||!validName(c.name)||!['AD','AP'].includes(c.damage)||
        !['melee','ranged'].includes(c.range)||!Array.isArray(c.roles)||!c.roles.length||
        !c.roles.every(n=>Number.isInteger(n)&&n>=1&&n<=5)||
        (c.image&&!/^portrait\/[a-f0-9-]{36}\.webp$/.test(c.image)))continue;
      const {id,name,damage,range,roles,image}=c;
      if(!defaults.has(id)&&!id.startsWith('user-'))continue;
      const effect=typeof c.legendary==='boolean'?(effectFor(c)||{legendary:false}):{};
      next.set(id,{art:3,...defaults.get(id),id,name,damage,range,roles,image,...effect});
      overrides.add(id);
    }
    version=snapshot.version;
    champions.splice(0,champions.length,...Array.from(next.values()).sort((a,b)=>a.name.localeCompare(b.name,'ru')));
  }
  function notify(message){
    clearTimeout(toastTimer);
    $('toast').hidden=false;$('toast').textContent=message;
    toastTimer=setTimeout(()=>$('toast').hidden=true,6500);
  }
  function apply(data){
    if(version===data.version)return;
    merge(data);
    try{localStorage.setItem(storageKey,JSON.stringify(data))}catch{}
    lookup.clear();for(const c of champions)lookup.set(c.id,c);
    for(const id of excluded)if(!lookup.has(id))excluded.delete(id);
    prefs.history=prefs.history.filter(e=>lookup.has(e.id));
    refreshPool();
    if(!$('stage').classList.contains('won'))preview();
    persist();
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
  async function refresh(){
    if(reading||document.hidden||spinning||document.querySelector('dialog[open]'))return;
    reading=true;
    const current=++ticket;
    try{
      const data=await request('/roster');
      if(current===ticket&&!spinning&&!document.querySelector('dialog[open]'))apply(data);
    }catch{}finally{reading=false}
  }
  async function init(){
    if(location.protocol==='file:')return;
    if(key){
      try{
        if(!/^[a-f0-9]{64}$/.test(key))throw Error('Некорректная ссылка редактора.');
        const data=await request('/check',{});
        if(!spinning&&!document.querySelector('dialog[open]'))apply(data);
        const {setup}=await import('./editor.js?v=160');
        setup({
          overrides,canEditEffects:data.effectsVersion===1,canUpload:data.audioVersion===1,
          async reload(){ticket++;const d=await request('/check',{});apply(d)},
          async publish(change){ticket++;apply(await request('/save',{...change,version}))},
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
  return {init,api,notify,photo:path=>api+'/'+path,restore(){
    if(location.protocol==='file:')return;
    try{const saved=localStorage.getItem(storageKey);if(saved)merge(JSON.parse(saved))}catch{}
  }};
})();
document.addEventListener('DOMContentLoaded',sharedRoster.init);
