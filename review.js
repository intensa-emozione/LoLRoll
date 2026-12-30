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
  dialog.innerHTML='<div class="bar"><h2 id="patchTitle">Обзор патча</h2><button type="button" data-icon="close" aria-label="Закрыть обзор патча">'+icon('close')+'</button></div><article aria-live="polite"></article>';
  document.body.append(dialog);
  dialog.querySelector('button').onclick=()=>dialog.close();
  const body=dialog.querySelector('article');
  const date=t=>new Date(t).toLocaleDateString('ru-RU');
  const time=t=>new Date(t).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'});
  function add(tag,text,style=''){
    const el=document.createElement(tag);
    el.textContent=text;el.className=style;body.append(el);
    return el;
  }
  function link(label,url){
    const a=add('a',label);
    a.href=url;a.target='_blank';a.rel='noopener noreferrer';
  }
  function display(d){
    body.replaceChildren();
    const n=d.notes;
    if(!n){
      add('p','Обзор пока недоступен. Можно открыть свежие заметки Riot.');
      link('Все обновления ↗','https://www.leagueoflegends.com/ru-ru/news/game-updates/');
      return;
    }
    dialog.querySelector('h2').textContent='Обновление '+n.patch;
    add('p',(d.stale?'Архив · ':'')+'Опубликовано '+date(n.published)+' · проверено '+time(n.at),'muted');
    link('Заметки Riot '+(n.lang==='ru-ru'?'на русском':'на английском')+' ↗',n.url);
    add('p','Данные RU '+(d.realm||'—')+' · Data Dragon '+(d.dd||'—')+(d.riotAt?' · '+time(d.riotAt):''),'muted');
    if(!d.aligned)add('p','Версии данных пока не подтверждают патч из заметок. Время выхода на RU неизвестно.');
    for(const [label,rows,style] of [
      ['Усиления',n.champions.filter(c=>c.sign>0),'rise'],
      ['Ослабления',n.champions.filter(c=>c.sign<0),'fall'],
      ['Другие изменения',n.champions.filter(c=>!c.sign),''],
      ['Предметы',n.items,'']
    ]){
      if(!rows.length)continue;
      add('h3',label,style);
      for(const row of rows)add('p',row.name+' — '+row.detail);
    }
    add('small','Ущелье призывателей · стрелки показывают направление изменения параметра. Нераспознанные разделы смотрите в заметках Riot.');
  }
  let timer,controller;
  async function load(retry=true){
    controller=new AbortController();
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]);
    try{
      const response=await fetch(sharedRoster.api+'/patch',{credentials:'omit',referrerPolicy:'no-referrer',signal});
      if(!response.ok)throw Error();
      const data=await response.json();
      if(signal.aborted)return;
      display(data);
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
    body.replaceChildren();add('p','Загружаем обзор…');
    dialog.querySelector('h2').textContent='Обзор патча';
    dialog.showModal();load();
  };
  if(direct)open.click();
})();
