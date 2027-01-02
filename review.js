'use strict';
(()=>{
  if(location.protocol==='file:')return;
  const page=document.createElement('section');
  page.className='sectionPage';
  page.setAttribute('role','main');
  page.id='patchReview';
  page.setAttribute('aria-labelledby','patchTitle');
  page.innerHTML='<div class="bar"><h1 id="patchTitle">Обзор патча</h1></div><article aria-label="Изменения патча"></article>';
  const body=page.querySelector('article');
  const date=t=>new Date(t).toLocaleDateString('ru-RU');
  const time=t=>new Date(t).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'});
  const dragon='https://ddragon.leagueoflegends.com/cdn/';
  const versionFormat=/^\d{1,2}\.\d{1,2}\.\d{1,3}$/;
  const names=new Map();
  const key=name=>String(name).normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]/gu,'');
  for(const {id,name} of defaults.values()){
    names.set(key(name),id);
    names.set(key(id),id);
  }
  names.set('wukong','MonkeyKing');
  function add(parent,tag,text='',className=''){
    const node=document.createElement(tag);
    node.textContent=text;
    node.className=className;
    parent.append(node);
    return node;
  }
  function link(parent,label,url){
    const a=add(parent,'a',label);
    a.href=url;a.target='_blank';a.rel='noopener noreferrer';
  }
  function artVersion(notes,dd){
    if(versionFormat.test(notes.assetVersion))return notes.assetVersion;
    if(!versionFormat.test(dd))return '';
    const [year,number]=String(notes.patch).split('.').map(Number);
    const [major,minor]=dd.split('.').map(Number);
    return number===minor&&(year===major||year-10===major)?dd:'';
  }
  function image(frame,version,type,id){
    const img=document.createElement('img');
    img.alt='';img.loading='lazy';img.decoding='async';
    img.addEventListener('error',()=>img.remove(),{once:true});
    img.src=dragon+version+'/img/'+type+'/'+id+'.png';
    frame.append(img);
  }
  // Terms shared by Riot RU and EN. Never copy unfamiliar prose into a numeric pair.
  const terms=new Map(Object.entries({
    'damage':'Урон','bonus damage':'Дополнительный урон','base damage':'Базовый урон',
    'maximum damage':'Максимальный урон','wall damage':'Урон при ударе о стену',
    'damage per hit':'Урон за попадание','on-hit damage':'Урон при попадании',
    'self on-hit damage':'Собственный урон при попадании',
    'on-hit and on-attack effects':'Эффекты при попадании и автоатаке',
    'bleed damage per stack':'Урон от кровотечения за заряд','maximum bleed damage':'Максимальный урон от кровотечения',
    'armor':'Броня','health':'Здоровье','mana':'Мана','shield':'Прочность щита',
    'attack damage':'Сила атаки','ability power':'Сила умений','ability haste':'Ускорение умений',
    'cooldown':'Перезарядка','cost':'Стоимость','mana cost':'Стоимость в мане',
    'armor growth':'Прирост брони','health growth':'Прирост здоровья','mana growth':'Прирост маны',
    'attack damage growth':'Прирост силы атаки','magic resistance growth':'Прирост сопротивления магии',
    'health regeneration per 5':'Восстановление здоровья за 5 секунд',
    'attack speed ratio':'Коэффициент скорости атаки','attack speed buff':'Бонус к скорости атаки',
    'attack speed duration':'Длительность бонуса к скорости атаки','minimum root duration':'Минимальная длительность обездвиживания',
    'ability power ratio':'Коэффициент силы умений','multi-target ability power ratio':'Коэффициент силы умений для нескольких целей',
    'single-target ability power ratio':'Коэффициент силы умений для одной цели',
    'maximum non-evolved single target damage':'Максимальный урон одной цели до улучшения',
    'maximum evolved single target damage':'Максимальный урон одной цели после улучшения',
    'two-shiv poison bonus damage':'Дополнительный урон Отравленных заточек',
    'clone damage':'Урон клонов','damage per 0.25 seconds':'Урон за 0,25 секунды'
  }));
  const value=x=>typeof x==='string'?x.trim():Number.isFinite(x)?String(x):'';
  function ruValue(raw){
    const text=value(raw).replace(/\bbonus AD\b/gi,'от дополнительной силы атаки')
      .replace(/\bAD\b/g,'от силы атаки').replace(/\bAP\b/g,'от силы умений')
      .replace(/\bper (\d+%) bonus AS\b/gi,'за каждые $1 дополнительной скорости атаки')
      .replace(/% Damage\b/gi,'% урона').replace(/\/\s*Level\b/gi,'за уровень')
      .replace(/(\d)(?:s|\s+seconds?)\b/gi,'$1 с').replace(/\s+x\s+/g,' × ')
      .replace(/\s*\/\s*/g,'/').replace(/(?<!\d)\.(?=\d)/g,'0.').replace(/\.(?=\d)/g,',');
    return /\d/.test(text)&&!/[a-z]/i.test(text)?text:'';
  }
  function ruLabel(change){
    const label=value(change?.labelRu);
    if(label&&!/[a-z]{2}/i.test(label))return label;
    const stat=terms.get(value(change?.label).toLowerCase());
    if(!stat)return '';
    const ability=value(change.ability);
    if(!ability||/^base stats$/i.test(ability))return stat;
    if(/^passive\b/i.test(ability))return 'Пассивное умение · '+stat;
    const slot=ability.match(/^[QWER]\b/)?.[0];
    return slot?slot+' · '+stat:'';
  }
  function row(list,entry,type,version,pending,language){
    const item=add(list,'li','','patchRow');
    const frame=add(item,'span','','patchIcon');
    frame.setAttribute('aria-hidden','true');
    frame.innerHTML=icon(type==='champion'?'cards':'sale');
    const english=language==='en-us',champion=type==='champion';
    const source=english?entry.name:entry.nameRu||entry.name;
    const id=String(entry.ddId??'');
    const verified=champion
      ?(/^[A-Za-z][A-Za-z0-9]{1,30}$/.test(id)?id:names.get(key(source)))
      :(/^\d{1,6}$/.test(id)?id:'');
    let localized=source;
    if(english){
      localized=value(entry.nameRu);
      if(!/[а-яё]/i.test(localized)){
        localized=champion?defaults.get(verified)?.name:'';
        if(!champion&&key(source)==='iceborngauntlet')localized='Хладорожденная рукавица';
      }
    }
    const content=add(item,'div','','patchEntry');
    const title=add(content,'strong',localized||(champion?'Чемпион':'Предмет'));
    item.dataset.alias=champion?verified||'':source||'';
    if(version&&verified)image(frame,version,type,verified);
    if(version&&!champion&&(!verified||!localized))pending.push({frame,source,verified,title:localized?null:title});
    const changes=Array.isArray(entry.changes)?entry.changes:[];
    const format=english?ruValue:value;
    let shown=0;
    for(const change of changes){
      const label=english?ruLabel(change):value(change?.labelRu);
      const before=format(change?.before),after=format(change?.after);
      if(!label||!before||!after)continue;
      const line=add(content,'p','','patchChange');
      add(line,'span',label);
      if(before.length+after.length>48){
        line.classList.add('patchLong');
        const old=add(line,'span','','patchPrevious');
        add(old,'small','Было');
        add(old,'span',before);
        const now=add(line,'span','','patchCurrent');
        add(now,'small','Стало');
        add(now,'b',after);
      }else{
        line.append(' · ');
        add(line,'span',before,'patchPrevious');
        add(line,'span',' → ','patchArrow');
        add(line,'b',after);
      }
      shown++;
    }
    if(!shown||shown<changes.length){
      const detail=english?'Подробности в заметках Riot':entry.detail;
      if(detail)add(content,'p',detail,'patchDetail');
    }
  }
  async function itemIcons(pending,version,language,signal){
    if(!pending.length)return;
    async function items(locale){
      const response=await fetch(dragon+version+'/data/'+locale+'/item.json',{
        credentials:'omit',referrerPolicy:'no-referrer',
        signal:reliability.any([signal,reliability.timeout(4500)])
      });
      if(!response.ok)throw Error('item');
      return (await response.json()).data;
    }
    try{
      const byName=new Map();
      if(pending.some(p=>!p.verified)){
        const data=await items(language==='ru-ru'?'ru_RU':'en_US');
        for(const [id,item] of Object.entries(data||{})){
          if(!/^\d{1,6}$/.test(id)||item.maps?.[11]!==true||item.inStore===false)continue;
          const name=key(item.name);
          byName.set(name,byName.has(name)?'':id);
        }
      }
      if(signal.aborted)return;
      const titles=new Map();
      for(const {frame,source,verified,title} of pending){
        const id=verified||byName.get(key(source));
        if(!id||!frame.isConnected)continue;
        if(!verified)image(frame,version,'item',id);
        if(title)titles.set(id,title);
      }
      if(!titles.size)return;
      const ru=await items('ru_RU');
      for(const [id,title] of titles){
        const item=ru?.[id];
        if(!signal.aborted&&title.isConnected&&item?.maps?.[11]===true&&item.inStore!==false&&/[а-яё]/i.test(item.name))title.textContent=item.name;
      }
    }catch{/* Keep the item symbol and Russian fallback when Data Dragon is unavailable. */}
  }
  function filters(controls,groups){
    const search=add(controls,'input');
    search.type='search';search.placeholder='Чемпион или предмет';
    search.setAttribute('aria-label','Поиск по имени чемпиона или названию предмета');
    const category=add(controls,'select');
    category.setAttribute('aria-label','Категория изменений');
    category.add(new Option('Все изменения',''));
    const status=add(controls,'span','','patchMatches');
    status.setAttribute('role','status');
    const sections=[...groups.children].map((group,i)=>{
      const label=group.querySelector('h2').firstChild.textContent;
      category.add(new Option(label,String(i)));
      return {group,count:group.querySelector('h2 small'),items:[...group.querySelectorAll('li')]};
    });
    const empty=add(body,'div','','patchEmpty');
    add(empty,'p','Совпадений нет. Измените запрос или категорию.');
    const reset=add(empty,'button','Сбросить фильтры');
    reset.type='button';
    function apply(){
      const query=key(search.value);
      let total=0,visible=0;
      sections.forEach(({group,count,items},i)=>{
        let matches=0;
        for(const item of items){
          const title=item.querySelector('strong').textContent;
          item.hidden=!key(title).includes(query)&&!key(item.dataset.alias).includes(query);
          if(!item.hidden)matches++;
        }
        count.textContent=String(matches);
        group.hidden=!matches||category.value!==''&&category.value!==String(i);
        if(!group.hidden){total+=matches;visible++}
      });
      groups.classList.toggle('patchSingle',visible===1);
      status.textContent='Найдено: '+total;
      empty.hidden=total>0;
    }
    reset.onclick=()=>{search.value=category.value='';apply();search.focus()};
    search.oninput=category.onchange=apply;
    apply();
    return apply;
  }
  function display(d,signal){
    body.replaceChildren();
    const n=d.notes;
    if(!n){
      page.querySelector('h1').textContent='Обзор патча';
      const empty=add(body,'div','','patchEmpty');
      add(empty,'p','Обзор пока недоступен. Можно открыть свежие заметки Riot.').setAttribute('role','status');
      const retry=add(empty,'button','Повторить загрузку');
      retry.type='button';
      wireRetry(retry);
      link(empty,'Все обновления ↗','https://www.leagueoflegends.com/ru-ru/news/game-updates/');
      return;
    }
    page.querySelector('h1').textContent='Обновление '+n.patch;
    const meta=add(body,'div','','patchMeta');
    add(meta,'p',(d.stale?'Архив · ':'')+'Опубликовано '+date(n.published)+' · проверено '+time(n.at),d.stale?'patchArchive':'');
    if(d.stale){
      const warning=add(meta,'p',d.unavailable?'Связь с сервером недоступна. Последний подтверждённый обзор.':'Показан последний подтверждённый обзор.','patchWarning');
      warning.setAttribute('role','status');
      const retry=add(meta,'button','Повторить загрузку');retry.type='button';wireRetry(retry);
    }
    link(meta,'Заметки Riot '+(n.lang==='ru-ru'?'на русском':'на английском')+' ↗',n.url);
    add(meta,'p','Данные RU '+(d.realm||'—')+' · Data Dragon '+(d.dd||'—')+(d.riotAt?' · '+time(d.riotAt):''),'patchVersions');
    if(!d.aligned)add(meta,'p','Версии данных пока не подтверждают патч из заметок. Время выхода на RU неизвестно.','patchWarning');
    const controls=add(body,'div','','patchControls');
    const groups=add(body,'div','','patchGroups'),pending=[];
    const version=artVersion(n,d.dd);
    for(const [label,rows,style,type] of [
      ['Усиления',n.champions.filter(c=>c.sign>0),'rise','champion'],
      ['Ослабления',n.champions.filter(c=>c.sign<0),'fall','champion'],
      ['Другие изменения',n.champions.filter(c=>!c.sign),'','champion'],
      ['Предметы',n.items,'','item']
    ]){
      if(!rows.length)continue;
      const group=add(groups,'section','','patchGroup '+style);
      const title=add(group,'h2',label);
      const count=add(title,'small',String(rows.length));
      count.setAttribute('aria-hidden','true');
      const list=add(group,'ul');
      for(const entry of rows)row(list,entry,type,version,pending,n.lang);
    }
    if(!groups.childElementCount){
      controls.remove();
      add(body,'p','Нет подтверждённых изменений чемпионов или предметов для Ущелья призывателей.');
      return;
    }
    const apply=filters(controls,groups);
    add(body,'small','Изменения для Ущелья призывателей. Полный список доступен в заметках Riot.','patchFootnote');
    if(version&&pending.length)itemIcons(pending,version,n.lang,signal).then(()=>{
      if(!signal.aborted)apply();
    });
  }
  const reviewKey='lolroll:patch-public:1',pauseKey='lolroll:patch-pause:1',reviewTtl=30*60000,archiveTtl=14*86400000;
  let timer,controller,cache,attempt=0,nextRetry=0,blockedUntil=0,remaining=0,loading=false,generation=0;
  function adoptPause(){
    const pause=reliability.read(pauseKey,4096);
    if(pause&&Number.isSafeInteger(pause.until)&&pause.until>Date.now()&&Number.isSafeInteger(pause.blocked)){
      nextRetry=Math.max(nextRetry,pause.until);blockedUntil=Math.max(blockedUntil,pause.blocked);
    }
  }
  const savePause=()=>reliability.write(pauseKey,{until:nextRetry,blocked:blockedUntil});
  const displayVersion=patch=>{
    const parts=String(patch).split('.').map(Number);
    return parts.length===2&&parts.every(Number.isFinite)?(parts[0]>=25?parts[0]-10:parts[0])+'.'+parts[1]:'';
  };
  function normalize(d,receivedAt=Date.now()){
    const n=d?.notes,now=Date.now(),timestamp=x=>typeof x==='number'?x:Date.parse(x);
    if(!n||!/^\d{1,2}\.\d{1,2}$/.test(n.patch)||!['ru-ru','en-us'].includes(n.lang)||
      !Array.isArray(n.champions)||n.champions.length>300||!Array.isArray(n.items)||n.items.length>300||
      !Number.isSafeInteger(receivedAt)||receivedAt<1||receivedAt>now+300000)throw Error('patch');
    const at=timestamp(n.at),published=timestamp(n.published),url=new URL(n.url);
    if(![at,published].every(t=>Number.isSafeInteger(t)&&t>0&&t<=now+300000)||
      url.origin!=='https://www.leagueoflegends.com'||url.username||url.password)throw Error('patch source');
    const text=(x,max=4096)=>typeof x==='string'&&x.length<=max?x:'';
    const numberOrText=x=>Number.isFinite(x)?x:text(x);
    function rows(list){
      return list.map(row=>{
        if(!row||typeof row!=='object'||Array.isArray(row)||!text(row.name,160)&&!text(row.nameRu,160)||
          Array.isArray(row.changes)&&row.changes.length>300)throw Error('patch row');
        return {name:text(row.name,160),nameRu:text(row.nameRu,160),detail:text(row.detail),ddId:numberOrText(row.ddId),
          sign:[-1,0,1].includes(row.sign)?row.sign:0,changes:(Array.isArray(row.changes)?row.changes:[]).filter(x=>x&&typeof x==='object')
            .map(x=>({ability:text(x.ability,400),label:text(x.label,400),labelRu:text(x.labelRu,400),
              before:numberOrText(x.before),after:numberOrText(x.after)}))};
      });
    }
    const riotAt=timestamp(d.riotAt);
    return {notes:{patch:n.patch,lang:n.lang,url:url.href,at,published,assetVersion:text(n.assetVersion,24),
      champions:rows(n.champions),items:rows(n.items)},receivedAt,realm:text(d.realm,24),dd:text(d.dd,24),
      riotAt:Number.isSafeInteger(riotAt)&&riotAt>0&&riotAt<=now+300000?riotAt:0,
      stale:d.stale===true,aligned:d.aligned===true};
  }
  function usable(value){
    const now=Date.now();
    return value&&now-value.receivedAt<=archiveTtl&&now-value.notes.at<=archiveTtl;
  }
  function stored(){
    try{
      const data=reliability.read(reviewKey);
      if(!data)return;
      const snapshot=normalize(data,data.receivedAt);
      if(usable(snapshot))return snapshot;
    }catch{}
  }
  function staleView(snapshot,unavailable=false,forceStale=false){
    const newer=reliability.newerPatch(reliability.realmPatch,displayVersion(snapshot.notes.patch));
    return {...snapshot,stale:forceStale||unavailable||snapshot.stale||newer||Date.now()-snapshot.notes.at>60*60000,
      aligned:snapshot.aligned&&!newer,unavailable};
  }
  function wireRetry(button){
    button.className='patchRetry';
    button.disabled=loading||blockedUntil>Date.now();
    if(blockedUntil>Date.now())button.title='Повтор после '+new Date(blockedUntil).toLocaleTimeString('ru-RU');
    button.onclick=()=>load(true);
  }
  function updateButtons(){
    for(const button of body.querySelectorAll('.patchRetry')){
      button.disabled=loading||blockedUntil>Date.now();
      button.title=blockedUntil>Date.now()?'Повтор после '+new Date(blockedUntil).toLocaleTimeString('ru-RU'):'';
    }
  }
  let renderedKey='';
  function show(snapshot,unavailable=false,forceStale=false){
    const view=usable(snapshot)?staleView(snapshot,unavailable,forceStale):{};
    const key=JSON.stringify([view.receivedAt,view.notes?.patch,view.notes?.at,view.aligned,view.stale,view.unavailable]);
    if(key===renderedKey){updateButtons();return}
    renderedKey=key;
    controller?.abort();
    controller=new AbortController();
    display(view,controller.signal);
  }
  function schedule(when,refresh=true){
    clearTimeout(timer);
    if(page.hidden||document.hidden||navigator.onLine===false)return;
    timer=setTimeout(()=>{
      if(page.hidden||document.hidden||navigator.onLine===false)return;
      updateButtons();
      if(refresh&&remaining>0){remaining--;load(false,true)}
    },Math.max(100,reliability.timerDelay(when)));
  }
  function scheduleFailure(){
    // No unattended loop: one bounded automatic retry while the review is
    // visible, then make the retry button available after the server deadline.
    if(remaining>0)schedule(nextRetry);
    else if(blockedUntil>Date.now())schedule(blockedUntil,false);
  }
  async function load(manual=false,force=false){
    if(loading||page.hidden||document.hidden)return;
    clearTimeout(timer);
    adoptPause();
    const saved=stored();
    if(saved&&(!cache||saved.receivedAt>cache.receivedAt))cache=saved;
    if(navigator.onLine===false||blockedUntil>Date.now()||!manual&&nextRetry>Date.now()){
      show(cache,true);scheduleFailure();return;
    }
    if(!force&&!manual&&usable(cache)&&cache.receivedAt>Date.now()-reviewTtl){
      show(cache);return;
    }
    controller?.abort();
    const token=++generation,job=controller=new AbortController(),panelSignal=job.signal;
    loading=true;updateButtons();
    try{
      const signal=reliability.any([panelSignal,reliability.timeout(12000)]);
      const response=await fetch(sharedRoster.api+'/patch',{credentials:'omit',referrerPolicy:'no-referrer',signal});
      if(!response.ok)throw reliability.responseError(response);
      const data=await response.json();
      if(panelSignal.aborted||controller!==job)return;
      if(signal.aborted)throw signal.reason;
      if(data.waiting&&!data.notes){
        nextRetry=Date.now()+60000;savePause();
        show(cache,false,true);scheduleFailure();return;
      }
      const snapshot=normalize(data);
      if(!usable(snapshot))throw Error('patch archive expired');
      // Receiving an old note from a stale backend must not replace a newer
      // confirmed local review. Unknown/partial responses keep the archive.
      if(usable(cache)&&reliability.newerPatch(displayVersion(cache.notes.patch),displayVersion(snapshot.notes.patch)))
        throw Error('older patch');
      cache=snapshot;reliability.write(reviewKey,snapshot);
      attempt=0;nextRetry=0;blockedUntil=0;savePause();
      show(snapshot);
    }catch(error){
      if(page.hidden||panelSignal.aborted||controller!==job)return;
      nextRetry=reliability.retryAt(error,++attempt,60000);
      blockedUntil=Math.max(error?.retryAt||0,error?.status===429?nextRetry:0);savePause();
      show(cache,true);scheduleFailure();
    }finally{
      if(token===generation){loading=false;updateButtons()}
    }
  }
  function visibleReview(){
    if(page.hidden)return;
    if(document.hidden){clearTimeout(timer);return}
    if(!loading)load();
  }
  document.addEventListener('visibilitychange',visibleReview);
  window.addEventListener('online',visibleReview);
  window.addEventListener('offline',()=>{if(!page.hidden&&!loading){clearTimeout(timer);show(cache,true)}});
  document.addEventListener('lolroll:realm',()=>{
    if(!page.hidden&&!loading&&usable(cache))show(cache,navigator.onLine===false||nextRetry>Date.now());
  });
  pages.register('patch',page,()=>{
    remaining=1;renderedKey='';
    body.replaceChildren();add(body,'p','Загружаем обзор…','patchEmpty').setAttribute('role','status');
    page.querySelector('h1').textContent='Обзор патча';
    load();
  },()=>{
    clearTimeout(timer);controller?.abort();loading=false;generation++;
  });
})();
