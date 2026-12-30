import {form,measures} from './form.js?v=1133';
const hub=document.createElement('dialog');
hub.id='playerHub';
hub.setAttribute('aria-labelledby','hubTitle');
hub.innerHTML=`<div class="bar"><h2 id="hubTitle"></h2><button id="hubClose" aria-label="Закрыть">${icon('close')}</button></div>
  <section id="playerPane" hidden>
    <form id="playerSearch" autocomplete="off">
      <div class="riotIdFields" role="group" aria-label="Riot ID">
        <label>Имя игрока<input id="publicId" placeholder="Имя" maxlength="44" required spellcheck="false" autocapitalize="off"></label>
        <span aria-hidden="true">#</span>
        <label>Тег<input id="publicTag" placeholder="Тег" maxlength="6" required spellcheck="false" autocapitalize="off"></label>
      </div>
      <label>Регион<select id="serverRegion"></select></label>
      <button id="findPlayer">Обновить</button>
    </form>
    <small>OP.GG получает Riot ID и регион. Этот браузер запоминает последний найденный профиль.</small>
    <p id="playerStatus" role="status"></p>
    <div id="playerResult"></div>
  </section>
  <section id="salePane" hidden>
    <p>Общий список OP.GG в RP. Наличие и цены на RU проверьте в клиенте игры.</p>
    <div id="offers" aria-live="polite"></div>
  </section>`;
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
let searchJob,resultController,saleJob,saleCache,expiry;
async function api(payload,signal){
  const res=await fetch(sharedRoster.api+(payload?'/player':'/sales'),{
    ...(payload?{method:'POST',body:JSON.stringify(payload)}:{}),
    credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal
  });
  if(!res.ok)throw Object.assign(Error(),{status:res.status});
  return res.json();
}
function request(payload,signal){
  return api(payload,AbortSignal.any([signal,AbortSignal.timeout(16000)]));
}
function errorMsg(error,fallback){
  return error.status===429?'Слишком много запросов. Повторите через минуту.':fallback;
}
const savedKey='lolroll:last-player:1';
const records=rows=>Array.isArray(rows)&&rows.every(row=>row&&typeof row==='object'&&!Array.isArray(row));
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
function setRiotId(id){
  const [name,tag='']=id.split('#');
  $('publicId').value=name;
  $('publicTag').value=tag;
}
function riotId(){
  return ($('publicId').value.trim()+'#'+$('publicTag').value.trim()).normalize('NFC');
}
function fillFullId(value){
  const id=value.trim().normalize('NFC');
  if(!validId(id))return false;
  setRiotId(id);
  return true;
}
function pasteFullId(event){
  if(fillFullId(event.clipboardData?.getData('text/plain')||''))event.preventDefault();
}
$('publicId').onpaste=$('publicTag').onpaste=pasteFullId;
$('publicId').oninput=event=>{
  if(event.isComposing)return;
  const value=$('publicId').value;
  // Move on the separator so the fourth and fifth typed tag characters stay in the tag.
  if(value.endsWith('#')&&value.indexOf('#')===value.length-1){
    setRiotId(value);
    $('publicTag').focus();
  }else fillFullId(value);
};
$('publicTag').oninput=()=>{
  if($('publicTag').value.startsWith('#'))$('publicTag').value=$('publicTag').value.slice(1);
};
function restore(){
  const p=readPlayer();
  setRiotId(p?.id||'');
  $('serverRegion').value=p?.region||regions[0];
  if(p)search({restoring:true});
}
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
  metric('Винрейт',winRate(f.wins,f.n)+' · '+f.wins+' В / '+f.losses+' П');
  metric('Среднее У / С / П',f.averages.map(decimal).join(' / '),f.metrics.kda.n);
  const labels={kda:'Средний KDA',cs:'CS/мин',kp:'Участие в убийствах',damage:'Урон чемпионам / мин'};
  const changes=[];
  for(const [key,m] of Object.entries(f.metrics)){
    if(!m.n)continue;
    const suffix=key==='kp'?'%':'';
    metric(labels[key],decimal(m.value)+suffix,m.n);
    if(m.recent!==null&&m.value>0&&decimal(m.recent)!==decimal(m.value))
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
function gameRow(g,user,signal){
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
    if(!line.open||state!=='idle'||signal.aborted)return;
    state='pending';more.textContent='Загружаем детали…';
    try{
      const hit=details.get(key);
      const data=hit?.until>Date.now()?hit.data:await request({...user,mode:'detail',at:g.at},signal);
      if(signal.aborted)return;
      if(!Array.isArray(data?.items))throw Error();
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
      if(signal.aborted)return;
      state='idle';more.textContent=errorMsg(error,error.status===404?'Обновите список игр повторным поиском.':'Нет деталей. Закройте и раскройте матч для повтора.');
    }
  };
  return line;
}
$('playerSearch').onsubmit=e=>{
  e.preventDefault();
  const saved=readPlayer();
  search({refresh:saved?.id===riotId()&&saved.region===$('serverRegion').value});
};
async function search({refresh=false,restoring=false}){
  const id=riotId(),region=$('serverRegion').value;
  const status=$('playerStatus'),user={id,region},key=JSON.stringify([region,id]);
  if(searchJob?.key===key)return;
  searchJob?.controller.abort();
  searchJob=null;
  if(!validId(id)){
    status.textContent='Проверьте имя игрока и тег. Имя от 3 до 16 символов, тег от 3 до 5.';
    return;
  }
  const controller=new AbortController();
  const job={key,controller};
  searchJob=job;
  status.textContent='Ищем профиль…';
  try{
    const p=await request({...user,refresh,mode:'profile'},controller.signal);
    if(controller.signal.aborted)return;
    if(!records(p?.pool)||!records(p?.ranks)||p.pool.some(c=>typeof c.name!=='string')){
      status.textContent='Не удалось подтвердить профиль.';
      return;
    }
    const summary=overview(p,user);
    // A restore may finish after another tab has confirmed a different profile.
    if(!restoring)try{localStorage.setItem(savedKey,JSON.stringify(user))}catch{}
    status.textContent='';
    resultController?.abort();
    resultController=new AbortController();
    await renderPlayer(summary,user,key,refresh,resultController.signal);
  }catch(error){
    if(!controller.signal.aborted)status.textContent=errorMsg(error,'Профиль не получен. Проверьте Riot ID и регион или повторите позже.');
  }finally{
    if(searchJob===job)searchJob=null;
  }
}
async function renderPlayer(summary,user,key,refresh,signal){
  const history=el('div','Загружаем игры…','recentGames');
  history.setAttribute('aria-live','polite');
  $('playerResult').replaceChildren(summary,history);
  let cached=false;
  try{
    const {games,checked}=await request({...user,refresh,mode:'matches'},signal).then(data=>{
      if(!records(data?.games)||data.games.some(g=>typeof g.champion!=='string'||!Number.isFinite(Date.parse(g.at))))throw new TypeError();
      return data;
    }).catch(error=>{
      const temporary=error.status>=500||error.name==='TimeoutError'||error instanceof TypeError;
      if(signal.aborted||!temporary||lastHistory?.key!==key||lastHistory.until<=Date.now())throw error;
      cached=true;
      return lastHistory;
    });
    if(signal.aborted)return;
    for(const g of games)g.champion=localName(g.champion,g.riot);
    if(!cached)lastHistory={key,games,checked,until:Date.now()+600000};
    if(games.length)history.before(analysis(games,checked),el('h3','История · убийства / смерти / помощь'));
    history.replaceChildren(...games.map(g=>gameRow(g,user,signal)));
    if(cached)history.prepend(el('small','История временно недоступна. Показаны сохранённые матчи.'));
    if(!games.length)history.textContent='У OP.GG нет недавних игр.';
  }catch(error){if(!signal.aborted)history.textContent=errorMsg(error,'История игр временно недоступна.')}
}
function saleSavings(offer){
  // Current OP.GG responses can omit the regular price.
  const {originalCost,cost}=offer;
  return Number.isFinite(originalCost)&&Number.isFinite(cost)&&cost>=0&&originalCost>=cost
    ?originalCost-cost:null;
}
const saleNames=new Intl.Collator('ru');
function compareSales(a,b){
  const byRate=b.rate-a.rate;
  if(byRate)return byRate;
  const aSavings=saleSavings(a),bSavings=saleSavings(b);
  if(aSavings!==bSavings){
    if(aSavings===null)return 1;
    if(bSavings===null)return -1;
    return bSavings-aSavings;
  }
  return saleNames.compare(a.name,b.name)||a.riot-b.riot||a.skin-b.skin;
}
function paintSales(data){
  const root=$('offers'),now=Date.now();
  const items=data.items.filter(x=>x.from<=now&&now<x.until).sort(compareSales);
  const grid=el('div','','saleGrid');
  root.replaceChildren(el('small','Проверено '+date(data.checked)));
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
    const price=el('div');
    if(saleSavings(x)!==null)price.append(el('s',num(x.originalCost)));
    if(Number.isFinite(x.cost)&&x.cost>=0)price.append(el('b',num(x.cost)+' RP'));
    card.append(el('em','−'+Math.round(x.rate*100)+'%'),title);
    if(price.childElementCount)card.append(price);
    card.append(el('small','До '+date(x.until)));
    grid.append(card);
  }
  if(missing.length)resolveSkins(missing);
  if(items.length)root.append(grid);else root.append(el('p','Действующих предложений OP.GG не найдено.'));
}
async function resolveSkins(missing){
  try{
    const {skinName}=await import('./guide.js?v=1133');
    const queue=missing.values();
    await Promise.all(Array.from({length:Math.min(3,missing.length)},async()=>{
      for(const {id,skin,title} of queue){
        if(!hub.open||$('salePane').hidden||!title.isConnected)return;
        const name=await skinName(id,skin,sharedRoster.catalog?.patch).catch(()=>'');
        if(name&&title.isConnected)title.textContent=name;
      }
    }));
  }catch{}
}
let retrySales=0,refreshSales=0;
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
  const refresh=retrySales||refreshSales;
  const boundaries=(saleCache?.items||[]).flatMap(x=>[x.from,x.until]).filter(t=>t>now);
  const next=Math.min(saleJob?Infinity:Math.max(now+1000,refresh),...boundaries);
  if(Number.isFinite(next))expiry=setTimeout(()=>sales(),next-now+1);
}
function sales(manual=false){
  if(!hub.open||$('salePane').hidden)return;
  if(!saleJob&&(manual||Date.now()>=(retrySales||refreshSales))){
    retrySales=0;
    saleJob=api(null,AbortSignal.timeout(15000)).then(data=>{
      if(!records(data?.items)||!Number.isFinite(data.checked)||data.items.some(x=>
        typeof x.name!=='string'||![x.rate,x.from,x.until].every(Number.isFinite)))throw Error();
      saleCache=data;
      // Clock skew can make a valid server cache entry look expired on arrival.
      const now=Date.now();
      refreshSales=Math.max(now+60000,Math.min(data.checked,now)+1800000);
    }).catch(()=>{retrySales=Date.now()+60000}).finally(()=>{saleJob=null;renderSales()});
  }
  renderSales();
}
$('hubClose').onclick=()=>hub.close();
hub.onclose=()=>{
  searchJob?.controller.abort();searchJob=null;
  resultController?.abort();
  clearTimeout(expiry);
  setRiotId('');
  $('playerResult').replaceChildren();
  $('playerStatus').textContent='';
  $('offers').replaceChildren();
};
export function openHub(profile=true){
  $('hubTitle').textContent=profile?'Профиль игрока':'Скидки на образы';
  $('playerPane').hidden=!profile;
  $('salePane').hidden=profile;
  hub.showModal();
  if(profile){
    restore();
    $('publicId').focus({preventScroll:true});
  }else sales();
  return hub;
}
