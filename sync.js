'use strict';
const sharedRoster=(()=>{
  const api='https://lolroll-api-intensa.netlify.app';
  const storageKey='lolroll-shared-v1',stateKey='lolroll-roster-check-v2',lockName='lolroll-roster-v2';
  const ttl=5*60*1000;
  const onOwnerPage=/\/intensa-emozione\/(index\.html)?$/.test(location.pathname);
  const key=onOwnerPage?location.hash.slice(1):'';
  if(onOwnerPage&&location.hash)history.replaceState(null,'',location.pathname);
  let version='0', reading=false, ticket=0, toastTimer;
  const overrides=new Set();
  const validId=id=>typeof id==='string'&&/^(?:[A-Z][A-Za-z0-9]{1,28}|user-[a-f0-9-]{36})$/.test(id);
  let catalog=null, portraits=null,hasSnapshot=false;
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
    if(fresh&&(!Number.isSafeInteger(fresh.at)||fresh.at<1||fresh.at>Date.now()+300000))throw Error('catalog date');
    if(fresh&&(!catalog||fresh.at>=catalog.at)){
      if(!/^\d+\.\d+\.\d+$/.test(fresh.patch)||!Array.isArray(fresh.cards)||fresh.cards.length>300)throw Error('catalog');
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
    hasSnapshot=true;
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
      cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:reliability.timeout(body?20000:8000)});
    if(resp.status===403)throw Error('Ссылка недействительна. Доступ к редактору закрыт.');
    if(resp.status===409)throw Error('Список уже изменён. Закройте редактор и откройте заново.');
    if(resp.status===413)throw Error('Слишком большой файл. Уменьшите портрет или звук.');
    if(resp.status===400)throw Error('Проверьте данные карточки и формат звука.');
    if(!resp.ok)throw reliability.responseError(resp,'Не удалось получить данные. Попробуйте ещё раз.');
    return resp.json();
  }
  let pending,retry,loaded=false;
  let state={checkedAt:0,nextAt:0,attempt:0,updatedAt:0,token:'',signature:null,limited:false};
  const signature=s=>JSON.stringify([s.version,s.catalog?.at??null,s.art?.rev??null]);
  const localSignature=()=>hasSnapshot?signature({version,catalog,art:portraits}):null;
  const appliedOrPending=()=>pending?signature(pending.snapshot):localSignature();
  function storedState(){
    const x=reliability.read(stateKey,4096),now=Date.now();
    if(x&&typeof x.token==='string'&&[x.checkedAt,x.nextAt,x.updatedAt].every(n=>Number.isSafeInteger(n)&&n>=0)&&
      x.updatedAt<=now+30000&&x.checkedAt<=x.updatedAt&&Number.isInteger(x.attempt)&&x.attempt>=0&&x.attempt<=50&&
      (x.signature===null||typeof x.signature==='string'))return x;
  }
  function adoptState(){
    const x=storedState();
    if(x&&(x.updatedAt>state.updatedAt||x.updatedAt===state.updatedAt&&x.token!==state.token))state=x;
  }
  function saveState(fields){
    state={...state,...fields,updatedAt:Date.now(),token:String(Math.random())};
    reliability.write(stateKey,state);
  }
  function status(message){
    if($('rosterStatus').textContent!==message){
      $('rosterStatus').textContent=message;
      if($('panel').open&&!$('catalog').hidden&&!visible.length)renderList();
    }
    health();
  }
  function health(){
    const node=$('rosterHealth');
    if(!node)return;
    const now=Date.now();
    const newer=reliability.newerPatch(reliability.realmPatch,catalog?.patch);
    const stale=!state.checkedAt||now-state.checkedAt>ttl*2||state.attempt||navigator.onLine===false;
    let message='',reason='';
    if(!catalog){
      message='Каталог: локальный';
      reason='Доступен встроенный список. Актуальность общего каталога пока не подтверждена.';
    }else if(newer||stale||now-catalog.at>60*60*1000||catalog.statsAt!=null){
      message='Каталог: архив';
      reason='Показан последний доступный каталог; свежесть статистики или патча не подтверждена.';
    }
    if(state.limited&&state.nextAt>now)reason+=' Лимит сервера; повтор после '+new Date(state.nextAt).toLocaleTimeString('ru-RU')+'.';
    node.hidden=!message;
    if(node.textContent!==message)node.textContent=message;
    node.title=reason;
  }
  function flush(){
    if(!pending||spinning||
      $('duoScene').classList.contains('rolling')||
      document.querySelector('dialog[open]:not(#panel):not(#directory):not(#duoPanel):not(#playerHub)')||($('panel').open&&$('catalog').hidden))return;
    const data=pending;
    pending=null;
    try{
      apply(data);
      loaded=true;
      if(!state.attempt)status('');
      else health();
    }catch(error){failed(error)}
  }
  function pullShared(){
    const saved=reliability.read(storageKey);
    if(!saved)return;
    try{
      if(signature(saved)===appliedOrPending())return;
      pending=prepare(saved);
      flush();
    }catch{/* A corrupt local snapshot must not suppress a network refresh. */}
  }
  function schedule(when){
    clearTimeout(retry);
    if(document.hidden||navigator.onLine===false)return;
    retry=setTimeout(refresh,Math.max(100,reliability.timerDelay(when)));
  }
  function failureMessage(){
    return state.limited?'Лимит запросов. Показаны сохранённые данные. Повтор позже.':
      'Список может быть неполным. Повторяем загрузку…';
  }
  function failed(error){
    const attempt=Math.min(50,state.attempt+1);
    saveState({attempt,limited:error?.status===429,nextAt:reliability.retryAt(error,attempt)});
    status(failureMessage());
    schedule(state.nextAt);
  }
  function checked(prepared){
    if(prepared){
      // Persist only a validated public response. Other tabs can use it even if
      // this tab must defer replacing its cards until the current spin ends.
      reliability.write(storageKey,prepared.snapshot);
      pending=prepared;
    }
    const now=Date.now();
    saveState({checkedAt:now,nextAt:now+ttl+Math.floor(Math.random()*30000),attempt:0,limited:false,
      signature:appliedOrPending()});
    loaded=true;
    flush();
    status('');
    schedule(state.nextAt);
  }
  function due(){
    // A successful freshness mark is useful only with its matching snapshot.
    // Backoff is shared even in a new tab that lacks a cached snapshot.
    return state.attempt||state.signature!==null&&state.signature===appliedOrPending()?state.nextAt:0;
  }
  async function refresh(){
    clearTimeout(retry);
    if(reading||document.hidden)return;
    pullShared();adoptState();
    if(navigator.onLine===false){status('Нет соединения. Показан сохранённый список.');return}
    if(state.attempt)status(failureMessage());else health();
    if(due()>Date.now()){schedule(due());return}
    reading=true;
    try{
      const acquired=await reliability.exclusive(lockName,async()=>{
        pullShared();adoptState();
        if(document.hidden||navigator.onLine===false||due()>Date.now())return;
        const current=++ticket,started=state.token;
        if(!loaded&&!state.attempt)status('Загружаем общие карты…');
        try{
          const data=await request('/roster'+(catalog?'?at='+catalog.at+'&v='+encodeURIComponent(version)+'&art='+(portraits?.rev??0):''));
          if(current!==ticket)return;
          // An editor may have published while this GET was in flight. It
          // bypasses the read lock; never write an older response over it.
          const latest=storedState();
          if(latest&&latest.token!==started&&latest.updatedAt>=state.updatedAt){
            pullShared();adoptState();return;
          }
          if(data.unchanged===true&&data.version===version&&data.at===catalog?.at){checked();return}
          checked(prepare(data));
        }catch(error){if(current===ticket)failed(error)}
      });
      if(!acquired){schedule(Date.now()+10000);return}
    }catch(error){failed(error)}
    finally{reading=false}
    if(due()>Date.now())schedule(due());
    else if(!document.hidden&&navigator.onLine!==false)schedule(Date.now()+10000);
  }
  async function edit(path,body){
    ++ticket;pending=null;
    const data=await request(path,body);
    ++ticket;pending=null;
    const prepared=prepare(data);
    // The editor asks explicitly, so apply immediately rather than waiting
    // for the modal to close; subsequent background reads remain TTL-bound.
    apply(prepared);checked(prepared);pending=null;
  }
  async function init(){
    if(location.protocol==='file:')return;
    const observer=new MutationObserver(flush);
    for(const node of [$('stage'),$('duoScene')])observer.observe(node,{attributes:true,attributeFilter:['class']});
    document.addEventListener('close',flush,true);
    if(key){
      try{
        if(!/^[a-f0-9]{64}$/.test(key))throw Error('Некорректная ссылка редактора.');
        const data=await request('/check',{});
        checked(prepare(data));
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
    $('panel').addEventListener('close',refresh);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(retry);else refresh()});
    document.addEventListener('lolroll:realm',health);
    window.addEventListener('online',refresh);
    window.addEventListener('offline',()=>{clearTimeout(retry);status('Нет соединения. Показан сохранённый список.')});
    window.addEventListener('storage',e=>{
      if(e.key===storageKey||e.key===stateKey){pullShared();adoptState();if(state.attempt)status(failureMessage());else status('');if(!document.hidden)refresh()}
    });
  }
  return {init,api,notify,get catalog(){return catalog},art:id=>portraits?.cards[id],photo:path=>api+'/'+path,restore(){
    if(location.protocol==='file:')return;
    try{const saved=reliability.read(storageKey);if(saved)merge(prepare(saved));adoptState()}catch{}
  }};
})();
document.addEventListener('DOMContentLoaded',sharedRoster.init);
