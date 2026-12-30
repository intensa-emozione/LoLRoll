'use strict';
(()=>{
  const trigger=document.querySelector('#ruPatch');
  if(!trigger||location.protocol==='file:')return;
  const open=document.createElement('button');
  open.id='patchOpen';
  open.type='button';
  open.setAttribute('aria-haspopup','dialog');
  trigger.replaceWith(open);
  open.append(trigger,' · Обзор');
  const dialog=document.createElement('dialog');
  dialog.id='patchReview';
  dialog.setAttribute('aria-labelledby','patchTitle');
  dialog.innerHTML='<div class="bar"><h2 id="patchTitle">Обзор патча</h2><button type="button" aria-label="Закрыть">✕</button></div><article aria-live="polite"></article>';
  document.body.append(dialog);
  dialog.querySelector('button').onclick=()=>dialog.close();
  const body=dialog.querySelector('article');
  const date=t=>new Date(t).toLocaleDateString('ru-RU');
  const time=t=>new Date(t).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'});
  const roles=['','верх','лес','центр','низ','поддержка'];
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
    add('h3','Динамика винрейта');
    add('p','OP.GG · рейтинговая очередь · Изумруд и выше · регион по умолчанию. По одной роли на чемпиона, от 1 000 игр в каждом патче.');
    if(d.latest){
      const r=d.latest;
      add('p','Последний снимок версии '+r.version+' · '+r.name+' ('+roles[r.role]+') · '+r.play.toLocaleString('ru-RU')+' игр · дата OP.GG '+date(r.date)+' · получено '+time(r.at),'muted');
    }
    if(!d.previous){
      add('p','После сброса рангов состав выборки изменился. С прошлым сезоном не сравниваем.');
      if(n.patch==='27.1')link('Riot о сбросе рангов ↗','https://www.leagueoflegends.com/ru-ru/news/dev/dev-ranked-rush/');
    }
    if(d.latest&&Date.now()-d.latest.at>3*86400000)add('p','Снимок OP.GG устарел. Ждём обновления.');
    else if(d.latest?.version!==d.version)add('p','Ждём статистику OP.GG для версии '+d.version+'.');
    else if(!d.pairs)add('p','Сопоставимых снимков пока нет. Собрано ролей для '+d.version+' — '+d.count+'.');
    else{
      add('p',d.previous+' → '+d.version+' · сопоставлено ролей — '+d.pairs+'. Показываем до трёх сдвигов от 2 п. п. в каждую сторону. Это наблюдения, а не оценка причины.');
      for(const [label,rows,style] of [['Выросли',d.up,'rise'],['Снизились',d.down,'fall']]){
        if(!rows.length)continue;
        add('h3',label,style);
        for(const {r,prev,delta} of rows){
          add('p',r.name+' · '+roles[r.role]+' · '+(delta>0?'+':'')+delta.toLocaleString('ru-RU')+' п. п.');
          for(const x of [prev,r])add('small',x.version+' · '+(100*x.rate).toLocaleString('ru-RU',{maximumFractionDigits:2})+'% · '+x.play.toLocaleString('ru-RU')+' игр · '+date(x.date)+' · снимок '+time(x.at));
        }
      }
      if(!d.up.length&&!d.down.length)add('p','Изменений от 2 п. п. в выборке нет.');
    }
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
      if(data.waiting&&retry)timer=setTimeout(()=>load(false),10000);
    }catch{if(dialog.open&&signal.reason?.name!=='AbortError')display({})}
  }
  dialog.onclose=()=>{clearTimeout(timer);controller?.abort()};
  open.onclick=()=>{
    body.replaceChildren();add('p','Загружаем обзор…');
    dialog.querySelector('h2').textContent='Обзор патча';
    dialog.showModal();load();
  };
  if(location.search==='?patch=1'&&!location.hash)open.click();
})();
