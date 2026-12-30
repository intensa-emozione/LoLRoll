'use strict';
(()=>{
const site='https://intensa-emozione.github.io/LoLRoll/';
const inviteCode=new URLSearchParams(location.search).get('room')?.trim().toUpperCase();
const validCode=code=>/^[A-HJ-NP-Z2-9]{8}$/.test(code);
// v2 announces the server start 4200 ms ahead and unlocks exactly 5000 ms after it.
// Spend 3200 ms of that lead on animation; old and new clients finish together.
const finishAt=round=>round.start+5000;
let retryTimer,restoring,polling,lens;
function connection(lost){
  $('connection').classList.toggle('lost',lost);
  $('connection').textContent=lost?'Переподключение…':'В сети';
  $('roomHint').classList.toggle('lost',lost);
  if(lost)$('roomHint').textContent='Связь прервалась. Восстанавливаем комнату…';
}
const errors={capacity:'Для нового игрока нужна ещё одна разрешённая роль.',rules:'Проверьте роли и список запретов.',alternative:'Для этой роли нет свободного чемпиона. Снимите запрет или начните новый раунд.',name:'Используйте буквы, цифры, пробелы, точку, дефис или подчёркивание.',code:'Проверьте код комнаты.',missing:'Комната закрыта или её время истекло.',removed:'Вы больше не в этой комнате.',full:'В комнате уже пять человек.',duplicate:'Этот ник уже занят.',playing:'Раунд уже начался. Дождитесь его завершения.',host:'Запустить раунд может только ведущий.',changed:'Состав изменился. Попробуйте ещё раз.',alone:'Пригласите хотя бы одного друга.',lanes:'В списке не хватает чемпионов для всех ролей.'};
let session,room,pollTimer,animId,actionPending=false,offset=0,latency=Infinity,lockedClock,doneRound;
const main=document.querySelector('main');
let joinRetry;
function read(key){try{return sessionStorage.getItem('lolroll-'+key)}catch{return null}}
function remember(key,val){try{if(val)sessionStorage.setItem('lolroll-'+key,val);else sessionStorage.removeItem('lolroll-'+key)}catch{}}
function now(){return performance.now()+(lockedClock??offset)}
function running(){return !!room?.round&&doneRound!==room.round.id&&now()<finishAt(room.round)}
function isHost(){return room?.players[0]?.id===room?.me}
function setMode(active){
  if(active){document.body.classList.remove('landing');armRune(null)}
  main.hidden=active;$('team').hidden=!active;
  document.body.classList.toggle('partyMode',active);
  if(active){
    $('resumeAudio').hidden=!prefs.sound||!!context;
    $('lobby').close();
    $('roomCode').textContent=session.code;
  }
}
const invitePrefix='Собираем команду в LolRoll! Код ';
const inviteURL=code=>site+'?room='+code;
function normalize(){
  const raw=$('code').value.trim();
  if(raw.startsWith(invitePrefix)){
    // A single-line input strips the newline from a pasted invitation.
    const rest=raw.slice(invitePrefix.length),code=rest.slice(0,8);
    return validCode(code)&&rest.slice(8).trim()===inviteURL(code)?code:'?';
  }
  try{
    const url=new URL(raw);
    if(url.origin===new URL(site).origin&&url.pathname===new URL(site).pathname)
      return url.searchParams.get('room')?.trim().toUpperCase()||'?';
  }catch{}
  return raw.toUpperCase();
}
function showLobby(code=''){
  $('code').value=code;$('alias').value=read('name')||'';
  $('lobbyError').textContent='';
  $('code').oninput();
  $('lobby').showModal();$('alias').focus();
}
$('rooms').onclick=()=>showLobby();
$('closeLobby').onclick=()=>$('lobby').close();
$('lobby').onclose=()=>{
  clearTimeout(retryTimer);restoring=null;
  $('restoreStatus').hidden=true;
  $('alias').disabled=$('code').disabled=$('connect').disabled=false;
  if(!session)cleanURL();
};
$('code').oninput=()=>{$('connect').textContent=normalize()?'Войти в комнату':'Создать комнату'};
function failure(message){$('lobbyError').textContent=message}
function cleanURL(){
  if(new URLSearchParams(location.search).has('room'))history.replaceState(null,'',location.pathname);
}
function depart(message){
  clearTimeout(pollTimer);cancelAnimationFrame(animId);
  lens?.close();lens=null;stopIntro();stopSparkle();stopClip();connection(false);
  $('rules').close();$('panel').close();$('lineup').hidden=true;
  session=null;room=null;latency=Infinity;lockedClock=undefined;doneRound=null;
  remember('team',null);setMode(false);cleanURL();
  // A removal during a spin must also release the roster sync lock.
  $('teamCards').classList.remove('rolling','complete','settled','canReroll');
  $('teamCards').replaceChildren();$('teamGuides').replaceChildren();
  $('lineup').replaceChildren();$('roomCode').textContent='';
  $('roomHint').textContent='';
  if(message)sharedRoster.notify(message);
}
async function request(action,s,extra={}){
  const before=performance.now();
  const response=await fetch(sharedRoster.api+'/rooms',{
    method:'POST',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',
    body:JSON.stringify({action,code:s.code,token:s.token,round:room?.round?.id,seq:room?.seq,
      compact:action==='state'&&s===session&&room?1:undefined,...extra}),
    signal:AbortSignal.timeout(9000)
  });
  const result=await response.json();
  if(!response.ok)throw Object.assign(Error(errors[result.error]||'Попробуйте ещё раз.'),{reason:result.error,status:response.status});
  if(action==='state'&&s!==session&&s!==restoring)return result;
  const after=performance.now();
  // Subtract server processing time before estimating the clock offset.
  const trip=Math.max(0,after-before-(result.now-result.received));
  if(trip<latency+30){offset=result.now+trip/2-after;latency=Math.min(latency,trip)}
  return result;
}
function plan(delay=1000){
  clearTimeout(pollTimer);
  if(session)pollTimer=setTimeout(poll,document.hidden?Math.max(delay,12000):delay);
}
async function poll(){
  const s=session;
  if(!s||actionPending)return;
  if(polling===s){plan(500);return}
  polling=s;
  try{
    const next=await request('state',s);
    if(session!==s||actionPending)return;
    if($('connection').classList.contains('lost')){
      connection(false);
      if(next.unchanged)buttons();
    }
    if(!next.unchanged)update(next);
    plan(running()?1700:950);
  }catch(e){
    if(session!==s||actionPending)return;
    if(['missing','removed'].includes(e.reason))return depart(e.message);
    connection(true);buttons();plan(2200);
  }finally{if(polling===s)polling=null}
}
function enter(s,data){
  joinRetry=null;
  connection(false);session={...s,code:data.code};remember('team',JSON.stringify(session));
  history.replaceState(null,'',location.pathname+'?room='+session.code);
  setMode(true);update(data);plan(350);
}
$('roomForm').onsubmit=async e=>{
  e.preventDefault();
  if(actionPending||restoring)return;
  initAudio();
  const name=$('alias').value.trim(),code=normalize();
  if(!name)return failure('Введите ник.');
  if(code&&!validCode(code))return failure(errors.code);
  // The server may have saved the membership before the response was lost.
  const token=code&&joinRetry?.code===code&&joinRetry.name===name
    ?joinRetry.token:crypto.randomUUID();
  const s={code,token};
  joinRetry=code?{...s,name}:null;
  actionPending=true;$('alias').disabled=$('code').disabled=$('connect').disabled=$('closeLobby').disabled=true;
  $('connect').textContent='Подключение…';failure('');
  try{
    const data=await request(code?'join':'create',s,{name});
    remember('name',name);enter(s,data);selectSound();
  }catch(err){
    if(err.status>=400&&err.status<500)joinRetry=null;
    failure(err.reason?err.message:'Не удалось подключиться. Проверьте сеть.');
  }
  finally{
    actionPending=false;$('alias').disabled=$('code').disabled=$('connect').disabled=$('closeLobby').disabled=false;
    $('code').oninput();
    // A compact poll may never rerender this room until someone else joins.
    if(session)buttons();
  }
};
$('lobby').oncancel=e=>{if(actionPending)e.preventDefault()};
async function action(op,extra={}){
  if(!session||actionPending||running())return;
  initAudio();actionPending=true;clearTimeout(pollTimer);buttons();
  try{
    if(op==='start'||op==='reroll')await matchups.collapse($('teamGuides'));
    const data=await request(op,session,extra);
    if(op==='leave')return depart();
    connection(false);update(data);
    if(op==='configure')$('rules').close();
  }catch(e){
    if(['removed','missing'].includes(e.reason))return depart(e.message);
    if(op==='leave'){
      // The server might still have our seat. Allow a retry in this tab only.
      joinRetry={...session,name:room.players.find(p=>p.id===room.me)?.name};
      return depart('Не удалось подтвердить выход. Для повторного входа используйте тот же ник.');
    }
    if(!e.reason)connection(true);
    const message=e.reason?e.message:'Не удалось связаться с комнатой.';
    if($('rules').open)$('ruleNote').textContent=message;
    else sharedRoster.notify(message);
  }finally{actionPending=false;if(session){buttons();plan(200)}}
}
$('ruleButton').onclick=()=>{
  if(!room?.rules||running())return;
  const seq=room.seq;
  roomRules.open(room,isHost(),rules=>action('configure',{rules,seq}));
};
$('quit').onclick=()=>action('leave');
$('teamSpin').onclick=()=>action('start');
async function copy(value,message){
  try{await navigator.clipboard.writeText(value);sharedRoster.notify(message)}
  catch{prompt('Скопируйте текст',value)}
}
$('copyCode').onclick=()=>copy(session.code,'Код скопирован');
$('invite').onclick=()=>copy(invitePrefix+session.code+'\n'+inviteURL(session.code),'Приглашение скопировано');
$('shareResults').onclick=()=>{
  const text=room.players.map(p=>{
    const pick=room.round.picks.find(x=>x.id===p.id);
    return p.name+' — '+pick.champ.name+' · '+labels[pick.role];
  });
  copy('LolRoll · Результаты команды\n'+text.join('\n'),'Результаты скопированы');
};
function buttons(){
  const run=running()||!!(room.round&&room.round.id!==doneRound),host=isHost();
  const lost=$('connection').classList.contains('lost');
  $('ruleButton').hidden=room.rulesVersion!==1;
  if(room.rules){
    const summary=room.rules.roles.length+' / 5 · '+room.rules.bans.length+' запр.';
    $('ruleButton').textContent='Правила · '+summary;
  }
  $('ruleButton').disabled=lost||actionPending||run;
  $('teamHistory').disabled=run||actionPending;
  for(const b of $('teamCards').querySelectorAll('.reroll'))b.disabled=lost||run||actionPending;
  $('teamSpin').hidden=!host;
  $('teamSpin').disabled=run||lost||actionPending||room.players.length<2;
  $('quit').disabled=run||actionPending;
  $('shareResults').hidden=false;
  $('shareResults').disabled=!room.round||run||actionPending;
  $('invite').disabled=run;
  for(const button of $('teamCards').querySelectorAll('.kick'))button.hidden=lost||run||actionPending;
  $('members').textContent='Команда · '+room.players.length+' / 5';
  if(!run)$('roomTitle').textContent=room.round?'Ваша команда':'Сбор команды';
  if(!$('roomHint').classList.contains('lost'))$('roomHint').textContent=run?'Общий розыгрыш':!host?'Раунд запускает '+room.players[0].name:room.players.length===1?'Скопируйте приглашение и отправьте его друзьям.':'У каждого игрока будет своя роль и свой чемпион.';
}
function update(next){
  if(room&&next.seq<room.seq)return;
  if(next.round===undefined)next.round=room?.round;
  const change=!room||next.seq!==room.seq||next.round?.id!==room.round?.id;
  if(change&&$('rules').open)$('rules').close();
  room=next;
  if(change)render();
  buttons();
}
function fillGuides(picks){
  const guides=$('teamGuides');
  let index=0;
  for(const {champ,role} of picks){
    if(!defaults.has(champ.id))continue;
    const next=guides.children[index++];
    if(next?.dataset.champ===champ.id)continue;
    matchups.guide(guides,champ,role);
    if(next){
      // Fill a delayed catalog entry in pick order without closing other guides.
      next.before(guides.lastElementChild);
      guides.querySelector('.guideSpace')?.remove();
    }
  }
  matchups.reserve(guides,room.players.length);
}
document.addEventListener('lolroll:roster',()=>{
  if(room?.round&&room.round.id===doneRound&&$('teamGuides').querySelector('.guideSpace'))
    fillGuides(room.round.picks);
});
function render(){
  cancelAnimationFrame(animId);
  lens?.close();lens=null;
  const round=room.round;
  lockedClock=round?offset:undefined;
  const fresh=round&&doneRound!==round.id&&now()<finishAt(round);
  const cards=$('teamCards');
  const guides=$('teamGuides');
  const reserve=()=>{
    guides.replaceChildren();
    matchups.reserve(guides,room.players.length);
  };
  if(fresh&&guides.querySelector('.guideFold:not([inert])')){
    // Guests collapse locally without delaying the authoritative round.
    matchups.collapse(guides).then(()=>{
      if(room?.round?.id===round.id&&running())reserve();
    });
  }else reserve();
  cards.classList.toggle('canReroll',isHost()&&room.rulesVersion===1);
  cards.replaceChildren();cards.classList.remove('complete','settled','rolling');
  $('lineup').hidden=true;
  if(round&&$('panel').open)$('panel').close();
  const holders=[],steps=34;
  function showResult(column,result,pick,reel,effect,reveal){
    reel.innerHTML=art(result.champ);
    if(effect){
      column.dataset.legend=effect.profile;
      reel.insertAdjacentHTML('beforeend','<span class="rarity">Легендарный</span>');
      if(reveal)burst(reel,effect);
    }
    pick.innerHTML='<b></b><small>'+icon(result.role)+labels[result.role]+'</small>';
    pick.querySelector('b').textContent=result.champ.name;
    if(isHost()&&room.rulesVersion===1){
      const b=document.createElement('button');b.className='reroll';
      b.title='Сменить чемпиона и сохранить роль';
      b.setAttribute('aria-label','Перекрутить '+result.champ.name+' · '+labels[result.role]);
      b.innerHTML=icon('dice')+'Сменить';
      b.onclick=()=>action('reroll',{target:result.id,round:round.id});
      column.append(b);
    }
  }
  for(const player of room.players){
    const mine=player.id===room.me,leader=player===room.players[0];
    const column=document.createElement('article');
    column.className='member'+(mine?' mine':'');
    column.innerHTML='<div class="player"><b></b><small></small></div><div class="reel"><div class="sleeping"><em>?</em></div></div><div class="pick"></div>';
    column.querySelector('b').textContent=player.name;
    column.querySelector('small').textContent=[leader?'Ведущий':'',mine?'Вы':''].filter(Boolean).join(' · ')||'Игрок';
    if(isHost()&&!mine){
      const kick=document.createElement('button');kick.title='Исключить игрока';kick.setAttribute('aria-label','Исключить '+player.name);
      kick.className='kick';kick.innerHTML=icon('close');
      kick.onclick=()=>{if(confirm('Исключить из комнаты игрока '+player.name+'?'))action('remove',{target:player.id})};
      column.querySelector('.player').append(kick);
    }
    const reel=column.querySelector('.reel'),pick=column.querySelector('.pick');
    pick.textContent='Готов';
    const result=round?.picks.find(x=>x.id===player.id);
    if(result){
      pick.textContent='Выбор…';
      const idx=round.picks.indexOf(result);
      const effect=effectFor(result.champ,result.role);
      if(round.changedPlayer&&player.id!==round.changedPlayer){
        column.classList.add('fixed');
        showResult(column,result,pick,reel,effect,false);
        cards.append(column);continue;
      }
      if(fresh)prepareClip(effect);
      const belt=document.createElement('div');belt.className='belt';
      // Recycle three tiles per player even on the longest spins.
      const tiles=Array.from({length:3},()=>{
        const tile=document.createElement('div');tile.className='tile';belt.append(tile);return tile;
      });
      let firstTile=-1;
      const draw=shift=>{
        const base=Math.floor(shift);
        // Move each player's belt as a unit. Reposition the three recycled
        // tiles only when a new one enters the reel.
        belt.style.transform='translate3d(0,'+((base-shift)*100)+'%,0)';
        if(firstTile===base)return;
        firstTile=base;
        for(let i=base;i<base+3;i++){
          const tile=tiles[i%3];
          const sealed=!!effect&&i===steps;
          const c=i===steps?result.champ:round.deck[(idx*4+i)%round.deck.length];
          if(tile.champ!==c||tile.sealed!==sealed){
            tile.innerHTML=sealed?'<div class="seal"><span>✦</span></div>':art(c);
            tile.champ=c;tile.sealed=sealed;
          }
          tile.style.transform='translate3d(0,'+((i-base)*100)+'%,0)';
        }
      };
      holders.push({column,belt,reel,pick,result,effect,draw});
    }
    cards.append(column);
  }
  if(!round){stopIntro();stopSparkle();stopClip();return}
  if(fresh){prepareIntro();stopIntro();stopSparkle();stopClip();cards.classList.add('rolling')}
  let phase='',lastTick=0;
  function animate(){
    const left=finishAt(round)-now(), t=1-left/spinMs;
    const heading=t<0?'Старт через '+Math.ceil(-t*spinMs/1000):left>0?(round.changedPlayer?'Смена чемпиона':'Выбор чемпионов'):'Ваша команда';
    if(heading!==phase){
      phase=heading;$('roomTitle').textContent=heading;
      if(t<0)tone(462,.16,.03);
      else if(t<1&&read('intro')!==round.id){
        remember('intro',round.id);
        startIntro(t*spinMs/1000);
      }
    }
    if(left>0){
      if(t>=0&&motionEnabled()){
        if(!lens){
          lens=camera(cards);
          for(const h of holders)h.reel.replaceChildren(h.belt);
        }
        const frame=travel(t),shift=steps*frame.position;
        lens.frame(frame);
        for(const h of holders)h.draw(shift);
        if(Math.floor(shift)>lastTick){
          lastTick=Math.floor(shift);tone(720+lastTick*8,.075,.026);
        }
      }else if(lens){
        lens.close();lens=null;
        for(const h of holders)h.reel.innerHTML='<div class="sleeping"><em>?</em></div>';
      }
      animId=requestAnimationFrame(animate);return;
    }
    stopIntro();lens?.close();lens=null;cards.classList.remove('rolling');
    const reveal=fresh&&doneRound!==round.id&&left>-1250&&!document.hidden;
    for(const {column,result,pick,reel,effect} of holders){
      showResult(column,result,pick,reel,effect,reveal);
    }
    const current=round.picks.filter(p=>room.players.some(player=>player.id===p.id));
    guides.replaceChildren();
    fillGuides(current);
    showLineup(current);
    const mine=current.find(p=>p.id===room.me);
    if(mine&&(!round.changedPlayer||round.changedPlayer===room.me)){
      journal.record(mine,finishAt(round),!!round.changedPlayer);
    }
    cards.classList.add(reveal?'complete':'settled');
    if(reveal&&read('played')!==round.id){
      remember('played',round.id);
      // One clip per room, in the same server pick order on every client.
      const special=current.filter(p=>!round.changedPlayer||p.id===round.changedPlayer).map(p=>effectFor(p.champ,p.role)).find(e=>e?.audio);
      fireworks(cards);
      if(!special)sparkleSound();
      if(!playClip(special))[330,415,494,660,988].forEach((v,i)=>tone(v,1,.04,i*.09));
    }
    doneRound=round.id;lockedClock=undefined;buttons();
  }
  animate();
}
document.addEventListener('visibilitychange',()=>{if(session&&!document.hidden)plan(0)});
window.addEventListener('offline',()=>{if(session){connection(true);buttons()}});
window.addEventListener('online',()=>{if(session)plan(0);else if(restoring)restore(restoring)});
function resumeAudio(){
  if(!session)return;
  initAudio();$('resumeAudio').hidden=true;
  if(running())for(const p of room.round.picks)prepareClip(effectFor(p.champ,p.role));
}
$('resumeAudio').onclick=resumeAudio;
document.addEventListener('lolroll:audio',resumeAudio);
document.addEventListener('click',event=>{
  if(session&&!context&&prefs.sound&&!$('resumeAudio').contains(event.target))resumeAudio();
});
async function restore(s){
  clearTimeout(retryTimer);
  if(s.pending||!$('lobby').open)return;
  s.pending=true;
  $('restoreStatus').hidden=false;
  $('restoreStatus').textContent='Возвращаемся в комнату…';
  $('alias').disabled=$('code').disabled=$('connect').disabled=true;
  try{
    const data=await request('state',s);
    if(restoring===s&&$('lobby').open)enter({code:s.code,token:s.token},data);
  }catch(e){
    if(restoring!==s||!$('lobby').open)return;
    if(['missing','removed','request','code'].includes(e.reason)){
      remember('team',null);restoring=null;
      $('restoreStatus').hidden=true;failure(e.message);
      $('alias').disabled=$('code').disabled=$('connect').disabled=false;
    }else{
      $('restoreStatus').textContent='Нет связи. Повторяем вход автоматически…';
      retryTimer=setTimeout(()=>restore(s),2400);
    }
  }finally{s.pending=false}
}
function boot(){
  if(new URLSearchParams(location.search).has('result'))return;
  if(location.protocol==='file:'){
    $('rooms').onclick=()=>window.open(site,'_blank','noopener');
    return;
  }
  if(!inviteCode)return;
  showLobby(inviteCode);
  let saved;
  try{saved=JSON.parse(read('team'))}catch{}
  if(saved?.code===inviteCode&&validCode(inviteCode)&&typeof saved.token==='string'){
    restoring=saved;restore(saved);
  }
}
boot();
})();
