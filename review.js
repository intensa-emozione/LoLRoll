'use strict';
(()=>{
  const open=$('patchOpen');
  if(location.protocol==='file:')return;
  const query=new URLSearchParams(location.search);
  let direct=query.get('patch')==='1'&&!location.hash&&
    !query.has('room')&&!query.has('result')&&
    !['catalog','duo','profile'].some(key=>query.get(key)==='1');
  const dialog=document.createElement('dialog');
  dialog.id='patchReview';
  dialog.setAttribute('aria-labelledby','patchTitle');
  dialog.innerHTML='<div class="bar"><h2 id="patchTitle">Обзор патча</h2><button type="button" data-icon="close" aria-label="Закрыть обзор патча">'+icon('close')+'</button></div><article tabindex="0" aria-label="Изменения патча" aria-live="polite"></article>';
  document.body.append(dialog);
  dialog.querySelector('button').onclick=()=>dialog.close();
  const body=dialog.querySelector('article');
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
  function row(list,entry,type,version,pending,language){
    const item=add(list,'li','','patchRow');
    const frame=add(item,'span','','patchIcon');
    frame.setAttribute('aria-hidden','true');
    frame.innerHTML=icon(type==='champion'?'cards':'sale');
    const name=entry.nameRu||entry.name;
    const id=String(entry.ddId??'');
    const verified=type==='champion'
      ?(/^[A-Za-z][A-Za-z0-9]{1,30}$/.test(id)?id:names.get(key(name)))
      :(/^\d{1,6}$/.test(id)?id:'');
    if(version&&verified)image(frame,version,type,verified);
    else if(version&&type==='item')pending.push({frame,name});
    const content=add(item,'div','','patchEntry');
    add(content,'strong',name);
    const value=x=>typeof x==='string'?x.trim():Number.isFinite(x)?String(x):'';
    const changes=Array.isArray(entry.changes)?entry.changes:[];
    if(changes.length&&changes.every(x=>typeof x?.labelRu==='string'&&x.labelRu.trim()&&value(x.before)&&value(x.after))){
      for(const change of changes){
        const line=add(content,'p',change.labelRu.trim()+' · ','patchChange');
        add(line,'b',value(change.before)+' → '+value(change.after));
      }
    }else if(entry.detail){
      const detail=add(content,'p',entry.detail,'patchDetail');
      if(language==='en-us')detail.lang='en';
    }
  }
  async function itemIcons(pending,version,language,signal){
    if(!pending.length)return;
    const locale=language==='ru-ru'?'ru_RU':'en_US';
    try{
      const response=await fetch(dragon+version+'/data/'+locale+'/item.json',{
        credentials:'omit',referrerPolicy:'no-referrer',
        signal:AbortSignal.any([signal,AbortSignal.timeout(4500)])
      });
      if(!response.ok)return;
      const {data}=await response.json();
      const byName=new Map();
      for(const [id,item] of Object.entries(data||{})){
        if(!/^\d{1,6}$/.test(id)||item.maps?.[11]!==true||item.inStore===false)continue;
        const name=key(item.name);
        byName.set(name,byName.has(name)?'':id);
      }
      if(signal.aborted)return;
      for(const {frame,name} of pending){
        const id=byName.get(key(name));
        if(id&&frame.isConnected)image(frame,version,'item',id);
      }
    }catch{/* Keep the item symbol when Data Dragon is unavailable. */}
  }
  function display(d,signal){
    body.replaceChildren();
    const n=d.notes;
    if(!n){
      add(body,'p','Обзор пока недоступен. Можно открыть свежие заметки Riot.');
      link(body,'Все обновления ↗','https://www.leagueoflegends.com/ru-ru/news/game-updates/');
      return;
    }
    dialog.querySelector('h2').textContent='Обновление '+n.patch;
    const meta=add(body,'div','','patchMeta');
    add(meta,'p',(d.stale?'Архив · ':'')+'Опубликовано '+date(n.published)+' · проверено '+time(n.at),d.stale?'patchArchive':'');
    link(meta,'Заметки Riot '+(n.lang==='ru-ru'?'на русском':'на английском')+' ↗',n.url);
    add(meta,'p','Данные RU '+(d.realm||'—')+' · Data Dragon '+(d.dd||'—')+(d.riotAt?' · '+time(d.riotAt):''),'patchVersions');
    if(!d.aligned)add(meta,'p','Версии данных пока не подтверждают патч из заметок. Время выхода на RU неизвестно.','patchWarning');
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
      const title=add(group,'h3',label);
      const count=add(title,'small',String(rows.length));
      count.setAttribute('aria-hidden','true');
      const list=add(group,'ul');
      for(const entry of rows)row(list,entry,type,version,pending,n.lang);
    }
    add(body,'small','Ущелье призывателей · стрелки показывают направление изменения параметра. Полный список изменений — в заметках Riot.','patchFootnote');
    if(version)itemIcons(pending,version,n.lang,signal);
  }
  let timer,controller;
  async function load(retry=true){
    controller=new AbortController();
    const panelSignal=controller.signal;
    const signal=AbortSignal.any([panelSignal,AbortSignal.timeout(12000)]);
    try{
      const response=await fetch(sharedRoster.api+'/patch',{credentials:'omit',referrerPolicy:'no-referrer',signal});
      if(!response.ok)throw Error();
      const data=await response.json();
      if(signal.aborted)return;
      display(data,panelSignal);
      if(data.waiting&&!data.notes&&retry)timer=setTimeout(()=>load(false),10000);
    }catch{if(dialog.open&&signal.reason?.name!=='AbortError')display({})}
  }
  dialog.onclose=()=>{
    clearTimeout(timer);controller?.abort();
    if(!direct)return;
    direct=false;
    const url=new URL(location.href);
    url.searchParams.delete('patch');
    url.searchParams.delete('draft');
    history.replaceState(history.state,'',url);
    if(!document.body.classList.contains('ownerPage'))setMenuView(true);
    open.focus({preventScroll:true});
  };
  open.onclick=()=>{
    if(spinning||!$('team').hidden||document.querySelector('dialog[open]'))return;
    body.replaceChildren();add(body,'p','Загружаем обзор…');
    dialog.querySelector('h2').textContent='Обзор патча';
    dialog.showModal();load();
  };
  if(direct)open.click();
})();
