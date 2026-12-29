import {form,measures} from './form.js?v=1120';
const hub=document.createElement('dialog');
hub.id='playerHub';
hub.setAttribute('aria-label','Профиль и скидки');
hub.innerHTML='<div class="bar"><div class="hubTabs"><button id="playerTab" aria-pressed="true">Профиль игрока</button><button id="saleTab" aria-pressed="false">Скидки на образы</button></div><button id="hubClose" aria-label="Закрыть">'+icon('close')+'</button></div>'+
  '<section id="playerPane"><form id="playerSearch" autocomplete="off"><select id="serverRegion" aria-label="Регион"></select><input id="publicId" aria-label="Riot ID" placeholder="Имя#Тег" maxlength="44" required spellcheck="false" autofocus><button id="findPlayer">Найти</button><button type="button" id="switchPlayer">Сменить</button><button type="button" id="forgetPlayer" hidden>Забыть</button></form>'+
  '<small>Публичный Riot ID отправляется в OP.GG для поиска. Последний найденный ID и регион сохраняются в этом браузере.</small>'+
  '<div id="playerResult" aria-live="polite"></div></section>'+
  '<section id="salePane" hidden><p>Общий список OP.GG в RP. Наличие и цены на RU проверьте в клиенте игры.</p>'+
  '<div id="offers" aria-live="polite"></div></section>';
document.body.append(hub);
const regions=['RU','EUW','EUNE','KR','NA','BR','JP','TR','OCE','LAN','LAS'];
for(const code of regions)$('serverRegion').add(new Option(code,code));
const num=n=>Number.isFinite(n)?n.toLocaleString('ru-RU'):'—';
const date=t=>new Date(t).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const queues={QUICKPLAY:'Быстрая игра',SWIFTPLAY:'Стремительная игра',CUSTOM:'Своя игра',URF:'Урф',ARAM_MAYHEM:'Хаос в ARAM',SOLORANKED:'Соло / дуо',FLEXRANKED:'Гибкая',NORMAL:'Обычная',ARAM:'ARAM',ARENA:'Арена',RANKED_SOLO_5x5:'Соло / дуо',RANKED_FLEX_SR:'Гибкая'};
const tiers={IRON:'Железо',BRONZE:'Бронза',SILVER:'Серебро',GOLD:'Золото',PLATINUM:'Платина',EMERALD:'Изумруд',DIAMOND:'Алмаз',MASTER:'Мастер',GRANDMASTER:'Грандмастер',CHALLENGER:'Претендент'};
const positions={BOT:'Бот',SUP:'Поддержка',TOP:'Топ',JUNGLE:'Лес',MID:'Мид',MIDDLE:'Мид',ADC:'Бот',BOTTOM:'Бот',SUPPORT:'Поддержка',UTILITY:'Поддержка'};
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
const savedKey='lolroll:last-player:1';
const decimal=n=>Number.isFinite(n)?n.toLocaleString('ru-RU',{maximumFractionDigits:2}):'—';
function localName(name,riot){
  if(/[а-яё]/i.test(name))return name;
  return sharedRoster.catalog?.cards.find(c=>riot&&String(c.riotId)===String(riot))?.name||
    [...defaults.values()].find(c=>c.id.toLowerCase()===name?.toLowerCase())?.name||'Чемпион';
}
function readPlayer(){
  try{
    const p=JSON.parse(localStorage.getItem(savedKey));
    if(p&&regions.includes(p.region)&&typeof p.id==='string'&&validId(p.id))return p;
  }catch{}
}
function validId(id){return /^[\p{L}\p{M}\p{N} ]{3,16}#[\p{L}\p{N}]{3,5}$/u.test(id)&&id===id.trim()&&!id.includes(' #')}
function controls(){
  const p=readPlayer();
  $('forgetPlayer').hidden=!p;
  const refresh=!!p&&p.id===$('publicId').value.trim()&&p.region===$('serverRegion').value;
  $('findPlayer').dataset.refresh=String(refresh);
  $('findPlayer').textContent=refresh?'Обновить':'Найти';
}
function restore(){
  const p=readPlayer();
  if(p&&!$('publicId').value&&!$('playerResult').childNodes.length){
    $('publicId').value=p.id;$('serverRegion').value=p.region;
    search(false);
  }
  controls();
}
$('publicId').oninput=controls;
$('switchPlayer').onclick=()=>{
  clearPlayer();$('publicId').value='';controls();$('publicId').focus();
};
$('forgetPlayer').onclick=()=>{
  details.clear();lastHistory=null;
  try{localStorage.removeItem(savedKey)}catch{}
  $('switchPlayer').click();
};
function analysis(games,checked){
  const box=el('div','','formOverview'),f=form(games);
  box.append(el('h3','Последние матчи · '+games.length),el('small',[
    checked&&'Кэш от '+date(checked),f.n!==games.length&&'С исходом победа или поражение — '+f.n
  ].filter(Boolean).join(' · ')));
  if(!f.n)return box;
  const ribbon=el('div','','formRibbon');
  ribbon.setAttribute('aria-label','От последней игры к более ранним');
  const results={WIN:'В',LOSE:'П',REMAKE:'↻',DRAW:'='};
  for(const g of games){
    const mark=el('span',results[g.result]||'·',g.result);
    mark.title=g.champion+' · '+date(g.at);ribbon.append(mark);
  }
  box.append(ribbon);
  const metrics=el('div','','formMetrics');
  const metric=(title,val,n)=>{
    const card=el('div');
    card.append(el('small',title+(n!=null&&n!==f.n?' · '+n+' игр':'')),el('strong',val));
    metrics.append(card);
  };
  metric('Победы · '+f.wins+' В / '+f.losses+' П',winRate(f.wins,f.n));
  metric('В среднем · У / С / П',f.averages.map(decimal).join(' / '),f.metrics.kda.n);
  const labels={kda:'Средний KDA',cs:'CS/мин',kp:'Участие в убийствах',damage:'Урон чемпионам/мин'};
  const changes=[];
  for(const [key,m] of Object.entries(f.metrics)){
    if(!m.n)continue;
    const suffix=key==='kp'?'%':'';
    metric(labels[key],decimal(m.value)+suffix,m.n);
    if(m.recent!==null&&m.n>=10&&m.value>0&&decimal(m.recent)!==decimal(m.value))
      changes.push({diff:m.recent/m.value-1,text:labels[key]+' '+decimal(m.recent)+suffix+' против '+decimal(m.value)+suffix+' за '+m.n+' игр'});
  }
  box.append(metrics);
  if(f.n>=2)box.append(el('p',[
    f.streak>=2&&'Сейчас подряд · '+f.streak+(f.winning?' В':' П'),
    'Максимальные серии · '+f.best.WIN+' В / '+f.best.LOSE+' П'
  ].filter(Boolean).join('   ·   ')));
  for(const [title,groups,dict] of [['Чемпионы',f.champions],['Роли',f.roles,positions],['Режимы',f.queues,queues]]){
    const line=el('div','','formGroups');
    for(const row of groups.slice(0,dict?5:3)){
      const name=dict?dict[row.name]:row.name;
      if(name)line.append(el('span',name+' · '+row.wins+'/'+row.games));
    }
    if(line.childElementCount){line.prepend(el('b',title));box.append(line)}
  }
  box.append(el('small','В группах указаны победы / игры. KDA — среднее (убийства + помощь) / максимум из 1 и числа смертей.'));
  if(changes.length){
    box.append(el('h3','Последние 5 игр · сравнение со своим средним'));
    changes.sort((a,b)=>Math.abs(b.diff)-Math.abs(a.diff));
    for(const sign of [1,-1]){
      const row=changes.find(x=>sign*x.diff>0);
      if(row)box.append(el('p',(sign>0?'Выше · ':'Ниже · ')+row.text,sign>0?'better':'lower'));
    }
    box.append(el('small','В выборке могут отличаться роли, чемпионы и режимы.'));
  }
  return box;
}

function overview(p,user){
  const box=el('div','','playerSummary');
  const heading=el('h2',user.id+' · '+user.region);
  box.append(heading,el('small',[p.level&&'Уровень '+p.level,'OP.GG',p.updated&&'Данные от '+date(p.updated),p.checked&&'Проверено '+date(p.checked)].filter(Boolean).join(' · ')));
  const ranks=el('div','','playerRanks');
  for(const queue of ['SOLORANKED','FLEXRANKED']){
    const row=p.ranks.find(r=>r.queue===queue),rank=el('div');
    rank.append(el('small',queues[queue]));
    const title=tiers[row?.tier]?[tiers[row.tier],row.division&&['','I','II','III','IV'][row.division],row.lp!=null&&row.lp+' LP'].filter(Boolean).join(' '):'Ранг не указан';
    rank.append(el('b',title));
    if(row?.wins!=null&&row.losses!=null)rank.append(el('small',winRate(row.wins,row.wins+row.losses)+' побед · '+num(row.wins)+' В / '+num(row.losses)+' П'));
    ranks.append(rank);
  }
  box.append(ranks);
  if(p.pool.length){
    const pool=el('div','','playerPool');
    for(const c of p.pool){
      const name=localName(c.name,c.riot),card=el('div'),label=el('span',name);
      label.append(el('small',num(c.plays)+' игр · '+winRate(c.wins,c.plays)));
      card.append(face(name),label);pool.append(card);
    }
    box.append(el('h3','Частые чемпионы · профиль OP.GG'),pool);
  }else box.append(el('p','OP.GG не указал пул чемпионов.'));
  return box;
}
const details=new Map();
let lastHistory;
function gameRow(g,user,ticket){
  const key=JSON.stringify([user.region,user.id,g.at,g.champion]);
  const line=el('details'),head=el('summary'),more=el('div','','gameMore');
  const outcome={WIN:'Победа',LOSE:'Поражение',REMAKE:'Переигровка',DRAW:'Ничья'};
  const result=el('b',outcome[g.result]||'Матч',g.result);
  const title=el('span',g.champion);
  title.append(el('small',[queues[g.queue]||'Другой режим',positions[g.position]].filter(Boolean).join(' · ')));
  const time=el('span',date(g.at));
  if(g.duration)time.append(el('small',Math.floor(g.duration/60)+' мин '+g.duration%60+' с'));
  head.append(face(g.champion),title,result,el('strong',[g.kills,g.deaths,g.assists].map(num).join(' / ')),time);
  const m=measures(g);
  const stats=[m.cs!==null&&decimal(m.cs)+' CS/мин',m.kp!==null&&decimal(m.kp)+'% участия'].filter(Boolean);
  if(stats.length)head.querySelector('strong').append(el('small',stats.join(' · ')));
  line.append(head,more);
  let state='idle';
  line.ontoggle=async()=>{
    if(!line.open||state!=='idle'||ticket!==generation)return;
    state='pending';more.textContent='Загружаем детали…';
    try{
      const hit=details.get(key);
      const data=hit?.until>Date.now()?hit.data:await request({...user,mode:'detail',at:g.at});
      if(ticket!==generation)return;
      if(data!==hit?.data){
        if(details.size>=40)details.delete(details.keys().next().value);
        details.set(key,{data,until:Date.now()+600000});
      }
      const fields=[['Урон чемпионам',data.damage??g.damage],['Получено урона',data.taken??g.taken],['Лечение',data.healing],['Убийств подряд за короткое время',data.multi],['Куплено тотемов контроля',data.control],['Золото',data.gold??g.gold],['Миньоны',data.minions],['Монстры',data.monsters],['Установлено тотемов',data.wards??g.wards]];
      more.replaceChildren();
      for(const [name,value] of fields)if(value!=null)more.append(el('span',name+' · '+num(value)));
      const items=data.items.filter(x=>/[а-яё]/i.test(x));
      if(items.length)more.append(el('p',items.join(' · ')));
      if(!more.childElementCount)more.textContent='Нет подробностей этой игры.';
      state='ready';
    }catch(error){
      if(ticket!==generation)return;
      state='idle';more.textContent=errorMsg(error,error.status===404?'Обновите список игр повторным поиском.':'Нет деталей. Закройте и раскройте матч для повтора.');
    }
  };
  return line;
}
$('playerSearch').onsubmit=e=>{e.preventDefault();search($('findPlayer').dataset.refresh==='true')};
async function search(refresh){
  const id=$('publicId').value.trim().normalize('NFC'),region=$('serverRegion').value;
  const root=$('playerResult'),user={id,region},ticket=++generation;
  controller?.abort();
  if(!validId(id)){
    root.textContent='Введите Riot ID в формате Имя#Тег. Имя от 3 до 16 символов, тег от 3 до 5.';return;
  }
  controller=new AbortController();root.textContent='Ищем профиль…';
  let p;
  try{p=await request({...user,refresh,mode:'profile'})}
  catch(error){
    if(ticket===generation)root.textContent=errorMsg(error,'Профиль не получен. Проверьте Riot ID и регион или повторите позже.');
    return;
  }
  if(ticket!==generation)return;
  if(!Array.isArray(p?.pool)||!Array.isArray(p?.ranks)){root.textContent='Не удалось подтвердить профиль.';return}
  try{localStorage.setItem(savedKey,JSON.stringify(user))}catch{}
  controls();
  const history=el('div','Загружаем игры…','recentGames');
  root.replaceChildren(overview(p,user),history);
  let cached=false;
  try{
    const key=JSON.stringify([region,id]);
    const {games,checked}=await request({...user,refresh,mode:'matches'}).catch(error=>{
      if(error.status!==503||lastHistory?.key!==key||lastHistory.until<=Date.now())throw error;
      cached=true;
      return lastHistory;
    });
    if(ticket!==generation)return;
    for(const g of games)g.champion=localName(g.champion,g.riot);
    if(!cached)lastHistory={key,games,checked,until:Date.now()+600000};
    if(games.length)history.before(analysis(games,checked),el('h3','История · убийства / смерти / помощь'));
    history.replaceChildren(...games.map(g=>gameRow(g,user,ticket)));
    if(cached)history.prepend(el('small','История временно недоступна. Показаны сохранённые матчи.'));
    if(!games.length)history.textContent='У OP.GG нет недавних игр.';
  }catch(error){if(ticket===generation)history.textContent=errorMsg(error,'История игр временно недоступна.')}
};
function clearPlayer(){
  generation++;controller?.abort();$('playerResult').replaceChildren();
}
$('serverRegion').onchange=()=>{clearPlayer();controls()};
function paintSales(data){
  const root=$('offers'),now=Date.now();
  const items=data.items.filter(x=>x.from<=now&&now<x.until);
  const grid=el('div','','saleGrid');
  root.replaceChildren(el('small','Проверено '+date(data.checked)+' · ≈ обычная цена рассчитана по скидке с округлением до 5 RP.'));
  const missing=[];
  for(const x of items){
    const card=el('article'),title=el('strong',/[а-яё]/i.test(x.name)?x.name:'Образ · '+localName(x.champion,x.riot));
    const c=sharedRoster.catalog?.cards.find(c=>String(c.riotId)===String(x.riot))||
      [...defaults.values()].find(c=>c.name===x.champion);
    if(c&&x.skin>0){
      if(!/[а-яё]/i.test(x.name))missing.push({id:c.id,skin:x.skin,title});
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
  if(missing.length)resolveSkins(missing);
  if(items.length)root.append(grid);else root.append(el('p','Действующих предложений OP.GG не найдено.'));
}
async function resolveSkins(missing){
  try{
    const {skinName}=await import('./guide.js?v=1126');
    for(const {id,skin,title} of missing){
      if(!hub.open||$('salePane').hidden||!title.isConnected)return;
      const name=await skinName(id,skin,sharedRoster.catalog?.patch).catch(()=>'');
      if(name)title.textContent=name;
    }
  }catch{}
}
let retrySales=0;
function renderSales(){
  clearTimeout(expiry);
  if(!hub.open||$('salePane').hidden)return;
  const root=$('offers'),now=Date.now();
  if(saleCache)paintSales(saleCache);
  else root.replaceChildren();
  if(retrySales>now){
    const retry=el('button','Обновить');retry.onclick=()=>sales(true);
    root.prepend(el('small','OP.GG временно недоступен. Повтор через минуту. '),retry);
  }else if(!saleCache)root.textContent='Загружаем предложения…';
  const refresh=retrySales||((saleCache?.checked||0)+1800000);
  const boundaries=(saleCache?.items||[]).flatMap(x=>[x.from,x.until]).filter(t=>t>now);
  const next=Math.min(saleJob?Infinity:Math.max(now+1000,refresh),...boundaries);
  if(Number.isFinite(next))expiry=setTimeout(()=>sales(),next-now+1);
}
function sales(manual=false){
  if(!hub.open||$('salePane').hidden)return;
  if(!saleJob&&(manual||Date.now()>=retrySales)&&(!saleCache||Date.now()-saleCache.checked>=1800000)){
    retrySales=0;
    saleJob=api(null,AbortSignal.timeout(15000)).then(data=>{
      if(!Array.isArray(data.items)||!Number.isFinite(data.checked))throw Error();
      saleCache=data;
    }).catch(()=>{retrySales=Date.now()+60000}).finally(()=>{saleJob=null;renderSales()});
  }
  renderSales();
}
function tab(profile){
  $('playerPane').hidden=!profile;$('salePane').hidden=profile;
  $('playerTab').setAttribute('aria-pressed',String(profile));$('saleTab').setAttribute('aria-pressed',String(!profile));
  clearTimeout(expiry);
  if(profile){restore();$('publicId').focus()}else sales();
}
$('playerTab').onclick=()=>tab(true);
$('saleTab').onclick=()=>tab(false);
$('hubClose').onclick=()=>hub.close();
hub.onclose=()=>{clearPlayer();clearTimeout(expiry);$('publicId').value='';$('offers').replaceChildren()};
export function openHub(profile=true){hub.showModal();tab(profile)}
