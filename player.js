// Loaded only on demand. No account data in storage, addresses or logs.
const hub=document.createElement('dialog');
hub.id='playerHub';
hub.setAttribute('aria-label','Профиль и скидки');
hub.innerHTML='<div class="bar"><div class="hubTabs"><button id="playerTab" aria-pressed="true">Профиль игрока</button><button id="saleTab" aria-pressed="false">Скидки на образы</button></div><button id="hubClose" aria-label="Закрыть">'+icon('close')+'</button></div>'+
  '<section id="playerPane"><form id="playerSearch" autocomplete="off"><select id="serverRegion" aria-label="Регион"></select><input id="publicId" aria-label="Riot ID" placeholder="Имя#Тег" maxlength="44" required spellcheck="false" autofocus><button>Найти</button></form>'+
  '<small>Публичный Riot ID отправляется в OP.GG для поиска. Вход не требуется.</small>'+
  '<div id="playerResult" aria-live="polite"></div></section>'+
  '<section id="salePane" hidden><p>Общий список OP.GG в RP. Наличие и цены на RU проверьте в клиенте игры.</p>'+
  '<div id="offers" aria-live="polite"></div></section>';
document.body.append(hub);
const regions=['RU','EUW','EUNE','KR','NA','BR','JP','TR','OCE','LAN','LAS'];
for(const code of regions)$('serverRegion').add(new Option(code,code));
const num=n=>Number.isFinite(n)?n.toLocaleString('ru-RU'):'—';
const date=t=>new Date(t).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const queues={SOLORANKED:'Соло / дуо',FLEXRANKED:'Гибкая',NORMAL:'Обычная',ARAM:'ARAM',ARENA:'Арена',RANKED_SOLO_5x5:'Соло / дуо',RANKED_FLEX_SR:'Гибкая'};
const tiers={IRON:'Железо',BRONZE:'Бронза',SILVER:'Серебро',GOLD:'Золото',PLATINUM:'Платина',EMERALD:'Изумруд',DIAMOND:'Алмаз',MASTER:'Мастер',GRANDMASTER:'Грандмастер',CHALLENGER:'Претендент'};
const positions={TOP:'Топ',JUNGLE:'Лес',MID:'Мид',MIDDLE:'Мид',ADC:'Бот',BOTTOM:'Бот',SUPPORT:'Поддержка',UTILITY:'Поддержка'};
function el(tag,text,cls){
  const n=document.createElement(tag);if(cls)n.className=cls;n.textContent=text||'';return n;
}
function winRate(wins,total){
  return total>0?(100*wins/total).toLocaleString('ru-RU',{maximumFractionDigits:1})+'%':'—';
}
function face(name){
  const c=[...defaults.values()].find(c=>c.name===name);
  if(!c||!basePortrait(c))return el('span','✦');
  const img=el('img');img.src=basePortrait(c);img.alt='';img.onerror=()=>img.remove();return img;
}
let generation=0,controller,saleJob,saleCache,expiry;
async function api(payload,signal){
  const res=await fetch(sharedRoster.api+(payload?'/player':'/sales'),{
    ...(payload?{method:'POST',body:JSON.stringify(payload)}:{}),
    credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal
  });
  if(!res.ok)throw Object.assign(Error(),{status:res.status});
  return res.json();
}
function request(payload){
  return api(payload,AbortSignal.any([controller.signal,AbortSignal.timeout(16000)]));
}
function errorMsg(error,fallback){
  return error.status===429?'Слишком много запросов. Повторите через минуту.':fallback;
}
function overview(p,user){
  const box=el('div','','playerSummary');
  const heading=el('h2',user.id+' · '+user.region);
  box.append(heading,el('small',[p.level&&'Уровень '+p.level,'OP.GG',p.updated&&'Обновлено '+date(p.updated)].filter(Boolean).join(' · ')));
  const ranks=el('div','','playerRanks');
  for(const queue of ['SOLORANKED','FLEXRANKED']){
    const row=p.ranks.find(r=>r.queue===queue),rank=el('div');
    rank.append(el('small',queues[queue]));
    const title=row?.tier?[tiers[row.tier]||row.tier,row.division&&['','I','II','III','IV'][row.division],row.lp!=null&&row.lp+' LP'].filter(Boolean).join(' '):'Ранг не указан';
    rank.append(el('b',title));
    if(row?.wins!=null&&row.losses!=null)rank.append(el('small',winRate(row.wins,row.wins+row.losses)+' побед · '+num(row.wins)+' В / '+num(row.losses)+' П'));
    ranks.append(rank);
  }
  box.append(ranks);
  if(p.pool.length){
    const pool=el('div','','playerPool');
    for(const c of p.pool){
      const card=el('div'),label=el('span',c.name);
      label.append(el('small',num(c.plays)+' игр · '+winRate(c.wins,c.plays)));
      card.append(face(c.name),label);pool.append(card);
    }
    box.append(el('h3','Частые чемпионы'),pool);
  }else box.append(el('p','OP.GG не указал пул чемпионов.'));
  return box;
}
function gameRow(g,user,ticket){
  const line=el('details'),head=el('summary'),more=el('div','','gameMore');
  const outcome={WIN:'Победа',LOSE:'Поражение',REMAKE:'Переигровка',DRAW:'Ничья'};
  const result=el('b',outcome[g.result]||'Матч',g.result);
  const title=el('span',g.champion);
  title.append(el('small',[queues[g.queue]||g.queue,positions[g.position]].filter(Boolean).join(' · ')));
  const time=el('span',date(g.at));
  if(g.duration)time.append(el('small',Math.floor(g.duration/60)+' мин '+g.duration%60+' с'));
  head.append(face(g.champion),title,result,el('strong',[g.kills,g.deaths,g.assists].map(num).join(' / ')),time);
  line.append(head,more);
  let state='idle';
  line.ontoggle=async()=>{
    if(!line.open||state!=='idle'||ticket!==generation)return;
    state='pending';more.textContent='Загружаем детали…';
    try{
      const data=await request({...user,mode:'detail',at:g.at});
      if(ticket!==generation)return;
      const fields=[['Урон чемпионам',data.damage],['Получено урона',data.taken],['Золото',data.gold],['Миньоны',data.minions],['Монстры',data.monsters],['Установлено тотемов',data.wards]];
      more.replaceChildren();
      for(const [name,value] of fields)if(value!=null)more.append(el('span',name+' · '+num(value)));
      if(data.items.length)more.append(el('p',data.items.join(' · ')));
      if(!more.childElementCount)more.textContent='Нет подробностей этой игры.';
      state='ready';
    }catch(error){
      if(ticket!==generation)return;
      state='idle';more.textContent=errorMsg(error,error.status===404?'Обновите список игр повторным поиском.':'Нет деталей. Закройте и раскройте матч для повтора.');
    }
  };
  return line;
}
$('playerSearch').onsubmit=async e=>{
  e.preventDefault();
  const id=$('publicId').value.trim().normalize('NFC'),region=$('serverRegion').value;
  const root=$('playerResult'),user={id,region},ticket=++generation;
  controller?.abort();
  if(!/^[\p{L}\p{M}\p{N} ]{3,16}#[\p{L}\p{N}]{3,5}$/u.test(id)||id.includes(' #')){
    root.textContent='Введите Riot ID в формате Имя#Тег. Имя от 3 до 16 символов, тег от 3 до 5.';return;
  }
  controller=new AbortController();root.textContent='Ищем профиль…';
  let p;
  try{p=await request({...user,mode:'profile'})}
  catch(error){
    if(ticket===generation)root.textContent=errorMsg(error,'Профиль не получен. Проверьте Riot ID и регион или повторите позже.');
    return;
  }
  if(ticket!==generation)return;
  const history=el('div','Загружаем игры…','recentGames');
  root.replaceChildren(overview(p,user),el('h3','Последние игры · У / С / П'),history);
  try{
    const {games}=await request({...user,mode:'matches'});
    if(ticket!==generation)return;
    history.replaceChildren(...games.map(g=>gameRow(g,user,ticket)));
    if(!games.length)history.textContent='У OP.GG нет недавних игр.';
  }catch(error){if(ticket===generation)history.textContent=errorMsg(error,'История игр временно недоступна.')}
};
function clearPlayer(){
  generation++;controller?.abort();$('playerResult').replaceChildren();
}
$('serverRegion').onchange=clearPlayer;
function paintSales(data){
  const root=$('offers'),now=Date.now();
  const items=data.items.filter(x=>x.from<=now&&now<x.until);
  const grid=el('div','','saleGrid');
  root.replaceChildren(el('small','Проверено '+date(data.checked)+' · ≈ обычная цена рассчитана по скидке с округлением до 5 RP.'));
  for(const x of items){
    const card=el('article'),title=el('strong',x.name);
    const c=sharedRoster.catalog?.cards.find(c=>String(c.riotId)===String(x.riot))||
      [...defaults.values()].find(c=>c.name===x.champion);
    if(c&&x.skin>0){
      const img=el('img');img.loading='lazy';img.alt='';img.referrerPolicy='no-referrer';
      img.onerror=()=>img.remove();
      img.src='https://ddragon.leagueoflegends.com/cdn/img/champion/loading/'+c.id+'_'+x.skin+'.jpg';
      card.append(img);
    }
    const price=el('div'),base=Math.round(x.cost/(1-x.rate)/5)*5;
    price.append(el('s','≈ '+num(base)),el('b',num(x.cost)+' RP'));
    card.append(el('em','−'+Math.round(x.rate*100)+'%'),title,price,el('small','До '+date(x.until)));
    grid.append(card);
  }
  if(items.length)root.append(grid);else root.append(el('p','Действующих предложений OP.GG не найдено.'));
}
async function sales(){
  const root=$('offers');
  clearTimeout(expiry);
  root.textContent='Загружаем предложения…';
  try{
    if(!saleCache||Date.now()-saleCache.checked>=1800000){
      saleJob??=api(null,AbortSignal.timeout(15000)).finally(()=>{saleJob=null});
      saleCache=await saleJob;
    }
    if(!hub.open||$('salePane').hidden)return;
    paintSales(saleCache);
    const now=Date.now(),next=Math.min(saleCache.checked+1800000,...saleCache.items.map(x=>x.until).filter(t=>t>now));
    clearTimeout(expiry);expiry=setTimeout(sales,Math.max(60000,next-now+1000));
  }catch(error){
    root.textContent=errorMsg(error,'Не удалось получить скидки OP.GG. ');
    const retry=el('button','Обновить');retry.onclick=sales;root.append(retry);
  }
}
function tab(profile){
  $('playerPane').hidden=!profile;$('salePane').hidden=profile;
  $('playerTab').setAttribute('aria-pressed',String(profile));$('saleTab').setAttribute('aria-pressed',String(!profile));
  clearTimeout(expiry);
  if(profile)$('publicId').focus();else sales();
}
$('playerTab').onclick=()=>tab(true);
$('saleTab').onclick=()=>tab(false);
$('hubClose').onclick=()=>hub.close();
hub.onclose=()=>{clearPlayer();clearTimeout(expiry);$('publicId').value='';$('offers').replaceChildren()};
export function openHub(profile=true){hub.showModal();tab(profile)}
