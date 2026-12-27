'use strict';
(()=>{
const site='https://intensa-emozione.github.io/LoLRoll/';
const discordId=location.hostname.match(/^(\d+)\.discordsays\.com$/)?.[1];
const inviteCode=new URLSearchParams(location.search).get('room');
const errors={name:'Используйте буквы, цифры, пробелы, точку, дефис или подчёркивание.',code:'Проверьте код комнаты.',missing:'Комната закрыта или её время истекло.',removed:'Вы больше не в этой комнате.',full:'В комнате уже пять человек.',duplicate:'Этот ник уже занят.',playing:'Раунд уже начался. Дождитесь его завершения.',host:'Запустить раунд может только ведущий.',changed:'Состав изменился. Попробуйте ещё раз.',alone:'Пригласите хотя бы одного друга.',lanes:'В списке не хватает чемпионов для всех ролей.'};
let session,room,instance,pollTimer,animId,actionPending=false,offset=0,latency=Infinity,lockedClock,doneRound;
const main=document.querySelector('main');
function read(key){try{return sessionStorage.getItem('lolroll-'+key)}catch{return null}}
function remember(key,val){try{if(val)sessionStorage.setItem('lolroll-'+key,val);else sessionStorage.removeItem('lolroll-'+key)}catch{}}
function now(){return performance.now()+(lockedClock??offset)}
function running(){return !!room?.round&&doneRound!==room.round.id&&now()<room.round.start+5000}
function isHost(){return room?.players[0]?.id===room?.me}
function setMode(active){
  main.hidden=active;$('team').hidden=!active;
  document.body.classList.toggle('partyMode',active);
  if(active){$('lobby').close();$('roomCode').textContent=session.code}
}
function normalize(){return $('code').value.trim().toUpperCase()}
function showLobby(code=''){
  $('code').value=code;$('alias').value=read('name')||'';
  $('lobbyError').textContent='';
  $('codeLabel').hidden=!!instance;
  $('code').oninput();
  $('lobby').showModal();$('alias').focus();
}
$('rooms').onclick=()=>showLobby();
$('closeLobby').onclick=()=>$('lobby').close();
$('code').oninput=()=>{$('connect').textContent=instance||normalize()?'Войти в комнату':'Создать комнату'};
function failure(message){$('lobbyError').textContent=message}
function cleanURL(){
  if(!discordId&&location.search.includes('room='))history.replaceState(null,'',location.pathname);
}
function depart(message){
  clearTimeout(pollTimer);cancelAnimationFrame(animId);
  session=null;room=null;latency=Infinity;lockedClock=undefined;doneRound=null;
  remember('team',null);setMode(false);cleanURL();$('teamCards').replaceChildren();
  $('roomHint').textContent='';
  if(message)sharedRoster.notify(message);
}
async function request(action,s,extra={}){
  const before=performance.now();
  const response=await fetch(sharedRoster.api+'/rooms',{
    method:'POST',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',
    body:JSON.stringify({action,code:s.code,token:s.token,round:room?.round?.id,seq:room?.seq,...extra}),
    signal:AbortSignal.timeout(9000)
  });
  const result=await response.json();
  if(!response.ok)throw Object.assign(Error(errors[result.error]||'Попробуйте ещё раз.'),{reason:result.error});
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
  try{
    const next=await request('state',s);
    if(session!==s||actionPending)return;
    $('roomHint').classList.remove('lost');
    update(next);plan(running()?1700:950);
  }catch(e){
    if(session!==s||actionPending)return;
    if(['missing','removed'].includes(e.reason))return depart(e.message);
    $('roomHint').textContent='Восстанавливаем соединение…';
    $('roomHint').classList.add('lost');plan(2200);
  }
}
function enter(s,data){
  session={...s,code:data.code,instance};remember('team',JSON.stringify(session));
  if(!discordId)history.replaceState(null,'',location.pathname+'?room='+session.code);
  setMode(true);update(data);plan(350);
}
$('roomForm').onsubmit=async e=>{
  e.preventDefault();
  if(actionPending)return;
  initAudio();
  const name=$('alias').value.trim(),code=normalize();
  if(!name)return failure('Введите ник.');
  if(!instance&&code&&!/^[A-HJ-NP-Z2-9]{8}$/.test(code))return failure(errors.code);
  const s={code,token:crypto.randomUUID()};
  actionPending=true;$('connect').disabled=true;$('closeLobby').disabled=true;
  $('connect').textContent='Подключение…';failure('');
  try{
    const data=await request(instance?'activity':code?'join':'create',s,{name,instance});
    remember('name',name);enter(s,data);selectSound();
  }catch(err){failure(err.reason?err.message:'Не удалось подключиться. Проверьте сеть.')}
  finally{actionPending=false;$('connect').disabled=$('closeLobby').disabled=false;$('code').oninput()}
};
$('lobby').oncancel=e=>{if(actionPending)e.preventDefault()};
async function action(op,extra={}){
  if(!session||actionPending||running())return;
  initAudio();actionPending=true;clearTimeout(pollTimer);buttons();
  try{
    const data=await request(op,session,extra);
    if(op==='leave')return depart();
    update(data);
  }catch(e){
    if(op==='leave'||['removed','missing'].includes(e.reason))return depart();
    sharedRoster.notify(e.reason?e.message:'Не удалось связаться с комнатой.');
  }finally{actionPending=false;if(session){buttons();plan(200)}}
}
$('quit').onclick=()=>action('leave');
$('teamSpin').onclick=()=>action('start');
async function copy(value,message){
  try{await navigator.clipboard.writeText(value);sharedRoster.notify(message)}
  catch{prompt('Скопируйте текст',value)}
}
$('copyCode').onclick=()=>copy(session.code,'Код скопирован');
$('invite').onclick=()=>copy('Собираем команду в LolRoll! Код **'+session.code+'**\n'+site+'?room='+session.code,'Приглашение скопировано. Вставьте его в чат Discord.');
$('shareResults').onclick=()=>{
  const text=room.players.map(p=>{
    const pick=room.round.picks.find(x=>x.id===p.id);
    return p.name+' — '+pick.champ.name+' · '+labels[pick.role];
  });
  copy('**LolRoll · Результаты команды**\n'+text.join('\n'),'Результаты скопированы для Discord');
};
function buttons(){
  const run=running(),host=isHost();
  $('teamSpin').hidden=!host||run;
  $('teamSpin').disabled=actionPending||room.players.length<2;
  $('quit').disabled=run||actionPending;
  $('shareResults').hidden=!room.round||run;
  $('invite').disabled=run;
  for(const button of $('teamCards').querySelectorAll('.kick'))button.hidden=run||actionPending;
  $('members').textContent='Команда · '+room.players.length+' / 5';
  if(!run)$('roomTitle').textContent=room.round?'Ваша команда':'Сбор команды';
  if(!$('roomHint').classList.contains('lost'))$('roomHint').textContent=run?'Общий розыгрыш':!host?'Раунд запускает '+room.players[0].name:room.players.length===1?'Скопируйте приглашение и отправьте его друзьям.':'У каждого игрока будет своя роль и свой чемпион.';
}
function update(next){
  if(room&&next.seq<room.seq)return;
  if(next.round===undefined)next.round=room?.round;
  const change=!room||next.seq!==room.seq||next.round?.id!==room.round?.id;
  room=next;
  if(change)render();
  buttons();
}
function render(){
  cancelAnimationFrame(animId);
  const round=room.round;
  lockedClock=round?offset:undefined;
  const cards=$('teamCards');
  cards.replaceChildren();cards.classList.remove('complete');
  const holders=[];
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
      const idx=round.picks.indexOf(result);
      const seq=Array.from({length:15},(_,i)=>round.deck[(idx*4+i)%round.deck.length]);
      seq.push(result.champ);
      const belt=document.createElement('div');belt.className='belt';
      belt.innerHTML=seq.map(c=>'<div class="tile">'+art(c)+'</div>').join('');
      reel.replaceChildren(belt);pick.textContent='✦';
      holders.push({belt,pick,result});
    }
    cards.append(column);
  }
  if(!round)return;
  let previous=-1,phase='',lastTick=0;
  function animate(){
    const elapsed=now()-round.start;
    const frame=Math.min(300,Math.max(0,Math.floor(elapsed*.06)));
    const heading=elapsed<0?'Старт через '+Math.ceil(-elapsed/1000):elapsed<5000?'Выбор чемпионов':'Ваша команда';
    if(heading!==phase){
      phase=heading;$('roomTitle').textContent=heading;
      if(elapsed<0)tone(462,.16,.03);
      else if(elapsed<5000)sweep(110,440,.65,.045);
    }
    if(frame!==previous){
      previous=frame;
      const shift=15*progress(frame/300);
      if(!reduced.matches||frame===300){
        for(const h of holders)h.belt.style.transform='translate3d(0,'+(-100*shift)+'%,0)';
      }
      if(!reduced.matches&&Math.floor(shift)>lastTick&&frame<300){
        lastTick=Math.floor(shift);tone(720+lastTick*12,.09,.028);
      }
    }
    if(frame<300){animId=requestAnimationFrame(animate);return}
    for(const {result,pick} of holders){
      pick.innerHTML='<b></b><small>'+icon(result.role)+labels[result.role]+'</small>';
      pick.querySelector('b').textContent=result.champ.name;
    }
    cards.classList.add('complete');
    if(doneRound!==round.id&&elapsed<6500){
      [330,415,494,660,988].forEach((v,i)=>tone(v,1,.04,i*.09));
    }
    doneRound=round.id;lockedClock=undefined;buttons();
  }
  animate();
}
document.addEventListener('visibilitychange',()=>{if(session&&!document.hidden)plan(0)});
window.addEventListener('online',()=>{if(session)plan(0)});
async function boot(){
  if(location.protocol==='file:'){
    $('rooms').onclick=()=>window.open(site,'_blank','noopener');
    return;
  }
  if(discordId){
    try{
      const {DiscordSDK}=await import('./assets/discord-sdk.js');
      const sdk=new DiscordSDK(discordId);
      await Promise.race([sdk.ready(),new Promise((_,reject)=>setTimeout(reject,8000))]);
      instance=sdk.instanceId;
    }catch{sharedRoster.notify('Discord не ответил. Можно подключиться по коду.')}
  }
  let saved;
  try{saved=JSON.parse(read('team'))}catch{}
  if(saved&&((!discordId&&saved.code===inviteCode)||(instance&&instance===saved.instance))){
    try{
      const result=await request('state',saved);
      if(!spinning&&!document.querySelector('dialog[open]'))return enter(saved,result);
    }catch{remember('team',null)}
  }
  if(instance||inviteCode)showLobby(inviteCode||'');
}
boot();
})();
