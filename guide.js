// Public, versioned Riot files only. The same kit applies to every position.
const cdn='https://ddragon.leagueoflegends.com/';
const cache=new Map();
const version=x=>typeof x==='string'&&/^\d{1,2}\.\d{1,2}\.\d{1,2}$/.test(x);
async function json(path){
  const res=await fetch(cdn+path,{credentials:'omit',referrerPolicy:'no-referrer',signal:reliability.timeout(6500)});
  if(!res.ok)throw Error('Riot');
  return res.json();
}
let current;
async function kit(id,patch){
  if(!/^[A-Z][A-Za-z0-9]{1,28}$/.test(id))throw Error('ID');
  if(!version(patch)){
    current??=json('api/versions.json').then(versions=>{
      if(!version(versions?.[0]))throw Error('patch');
      return versions[0];
    }).catch(e=>{current=null;throw e});
    patch=await current;
  }
  const key=patch+'/'+id;
  if(!cache.has(key)){
    if(cache.size>=40)cache.delete(cache.keys().next().value);
    const job=json('cdn/'+patch+'/data/ru_RU/champion/'+id+'.json').then(data=>{
      const c=data.data?.[id];
      if(c?.id!==id||data.version!==patch||!Array.isArray(c.spells)||c.spells.length!==4||
         ![c.passive,...c.spells].every(s=>s&&typeof s==='object'&&!Array.isArray(s)))throw Error('champion');
      return {patch,c};
    }).catch(e=>{if(cache.get(key)===job)cache.delete(key);throw e});
    cache.set(key,job);
  }
  return cache.get(key);
}
// Preserve game abbreviations and keys, but never show partial English translations.
const untranslated=s=>/[a-z]{3}/i.test(s.replace(/\b(?:QSS|ADC|DPS|CC|[QWER]{2,4})\b/g,''));
function clean(s){
  if(typeof s!=='string')return '';
  const text=s.replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/\s+/g,' ').trim();
  return /[{}@]|%[a-z]\w*%|&\w+;|\b(?:undefined|null)\b/i.test(text)?'':text;
}
export async function skinName(id,skin,patch){
  const {c}=await kit(id,patch);
  const title=clean(c.skins?.find(x=>x.num===skin)?.name);
  return /[а-яё]/i.test(title)?title:'';
}
function numbers(values){
  if(!Array.isArray(values)||!values.length||values.length>7||!values.every(v=>Number.isFinite(v)&&v>=0&&v<=999)||!values.some(Boolean))return '';
  return (new Set(values).size===1?values.slice(0,1):values).map(v=>v.toLocaleString('ru-RU')).join('/');
}
function el(tag,text=''){
  const node=document.createElement(tag);node.textContent=text;return node;
}
function skill(data,i,path,resource){
  const row=el('article'),key=el('b',['П','Q','W','E','R'][i]);
  const file=data.image?.full;
  if(typeof file==='string'&&/^[\w.-]+\.png$/i.test(file)&&!file.includes('..')){
    const icon=el('img');icon.alt='';icon.loading='lazy';icon.referrerPolicy='no-referrer';
    icon.onerror=()=>icon.remove();
    icon.src=path+(i?'spell/':'passive/')+file;
    row.append(icon);
  }
  const head=el('div'),title=el('strong',clean(data.name)||'Название не указано');
  const info=[];
  if(!i)info.push('Пассивное умение');
  const cd=numbers(data.cooldown),cost=numbers(data.cost);
  if(cd)info.push('Перезарядка '+cd+' с');
  if(cost&&/^(Мана|Энергия)$/i.test(resource))info.push(resource+' '+cost);
  head.append(title);
  if(info.length)head.append(el('small',info.join(' · ')));
  row.append(key,head,el('p',clean(data.description)||'Описание не опубликовано.'));
  return row;
}
// Editorial recommendations are intentionally separate from measured OP.GG data.
const examples={
  Ahri:['Очарование открывает окно для двух попаданий сферой.','Если E ушло мимо, у соперника есть время для сближения.','Заходите сбоку от волны. После попадания E направьте Q по линии отхода врага.','Оставьте один рывок R на выход. Смещайтесь так, чтобы обратный полёт Q прошёл через цель.'],
  Zilean:['Две бомбы на одной цели оглушают врагов рядом.','Если потратить W до первой бомбы, быстро повторить Q не получится.','Замедлите врага через E. Попав первой бомбой, сразу используйте W и повторите Q.','Держитесь на дистанции R от союзника под фокусом. Сохраните ускорение, чтобы помочь ему уйти после возрождения.'],
  Garen:['Пассивное восстановление помогает пережить короткие размены.','Соперник может держать дистанцию после окончания ускорения Q.','Подойдите с Q, затем используйте E и отступите, чтобы восстановить здоровье.','Зайдите сбоку и сохраните W до ответного контроля. Используйте R по цели, уже потерявшей много здоровья.']
};
// Data Dragon localizes ability names and inflects them in Russian sentences.
// Also accept distinctive mechanics when Riot describes the effect in plain words.
export function riotTips(c,field){
  const norm=s=>clean(s).toLowerCase().replaceAll('ё','е').replace(/[^а-яa-z0-9]+/g,' ').trim();
  const names=[c.passive,...c.spells].map(spell=>norm(spell?.name)).filter(name=>name.length>=4);
  const stem=word=>word.length<5?word:word.replace(/(иями|ием|ия|ию|ии|ами|ого|ему|ями|ому|ым|им|ой|ая|ый|ий|ое|ах|ях|ем|ом|ов|ей|ую|ые|ие|а|у|е|ы|я|и|ю)$/,'');
  const phrases=names.map(name=>name.split(' ').map(stem)).filter(words=>words.length>1||words[0].length>=6);
  const tips=Array.isArray(c[field])?c[field]:[];
  const seen=new Set(),out=[];
  for(const raw of tips){
    const text=clean(raw).replace(/''([^']+)''/g,'«$1»'),key=norm(text);
    if(text.length<25||text.length>420||untranslated(text)||!/[а-я]{3}/i.test(text)||seen.has(key)||/https?:|www[.]/i.test(text))continue;
    // Legacy Kingslayer advice still mentions a target-health bonus.
    if(c.id==='Sylas'&&key.includes('убийцы королей')&&key.includes('вашего врага'))continue;
    seen.add(key);
    const words=key.split(' ').map(stem);
    const named=phrases.some(phrase=>words.some((_,i)=>phrase.every((part,j)=>part===words[i+j])));
    const hotkey=/(?:^| )[qwer](?: |$)/.test(key);
    const mechanic=/(ракет|пулемет|фонар|заряд|метк|стак|ловуш|стен[ауые]|крюк|тен[ьи]|сфер|прыж|портал|замедл|исцел|лечени|оглуш|рыв[ок]|обездвиж|притяг|отбрасыв|подбрас|отскок|невидим|маскиров|отраж|провокац|пробив|ядов|перезаряд|кровотеч|похит|превращ|гранат|цеп[ья]|душ[иу ]|клона|взрыв|возрожд|насмешк|щита|барьер|переключ|сбрасыва|перезаряж|повторн|второе примен|пассивн)/.test(key);
    const context=/(когда|если|пока|после|перед|чтобы|рядом|ближе|дальше|дважды|прежде|времен|вовремя|успе|дожд|попад|взорв|мимо|накапл|завис|сокращ|позвол|за кажд|старай|поможет|переключ|при примен|вместо|в момент|в течени|отмен|чем больше)/.test(key);
    if(named||hotkey||mechanic&&context)out.push(text);
  }
  return out.slice(0,2);
}
let skillSerial=0;
export async function showKit(root,id,role,patch){
  const {c,patch:actual}=await kit(id,patch);
  if(!root.isConnected)return;
  const title=el('button','Умения · P / Q / W / E / R');
  const stats=el('div');stats.className='baseStats';
  for(const [key,name] of [['hp','Здоровье'],['attackdamage','Атака'],['armor','Броня'],['spellblock','Сопротивление магии'],['attackrange','Дальность'],['movespeed','Скорость']]){
    const v=c.stats?.[key];
    if(Number.isFinite(v)&&v>0&&v<10000)stats.append(el('span',name+' '+v.toLocaleString('ru-RU')));
  }
  const list=el('div');list.className='skillSet';
  [c.passive,...c.spells].forEach((data,i)=>list.append(skill(data,i,cdn+'cdn/'+actual+'/img/',c.partype)));
  const tips=el('div');tips.className='tactics';
  const own=({Ahri:3,Zilean:5,Garen:1})[id]===role?examples[id]:[];
  own.forEach((line,i)=>{
    if(!line)return;
    const p=el('p');p.append(el('b',['Сильная сторона','Уязвимость','В начале','В конце'][i]),line);tips.append(p);
  });
  root.replaceChildren(el('h3','Характеристики · Riot Data Dragon '+actual),stats);
  if(tips.childElementCount)root.append(el('h3','Тактика · LoLRoll · '+labels[role]),tips);
  const lines=riotTips(c,'allytips');
  if(lines.length){
    const advice=el('div');advice.className='tactics';
    for(const text of lines)advice.append(el('p',text));
    root.append(el('h3','Механики · Riot '+actual),advice);
  }
  const fold=el('div'),inner=el('div');
  fold.ontransitionrun=()=>fold.classList.add("animating");
  fold.ontransitionend=fold.ontransitioncancel=e=>{if(e.propertyName==="grid-template-rows")fold.classList.remove("animating")};
  fold.className='skillFold';fold.id='skills-'+(++skillSerial);
  title.type='button';title.className='skillToggle';
  title.setAttribute('aria-controls',fold.id);
  title.setAttribute('aria-expanded','false');
  fold.inert=true;
  inner.append(list);fold.append(inner);
  title.onclick=()=>{
    const open=fold.inert;
    title.setAttribute('aria-expanded',String(open));
    fold.inert=!open;
  };
  root.append(title,fold);
}

// Pair statistics are independent of the regular role guide and its sample.
const pairs=new Map();
function pairData(id,role,opponent,patch){
  const key=[id,role,opponent,patch].join(':');
  const hit=pairs.get(key);
  if(hit?.until>Date.now())return hit.job;
  const params=new URLSearchParams({id,role,opponent});
  const job=fetch(sharedRoster.api+'/matchups?'+params,{
    credentials:'omit',referrerPolicy:'no-referrer',signal:reliability.timeout(15500)
  }).then(async response=>{
    if(!response.ok)throw Error('OP.GG');
    const data=await response.json();
    if(data?.id!==id||data.role!==role||data.opponent!==opponent)throw Error('pair');
    if(data.laneTip?.pending&&pairs.get(key)?.job===job)pairs.delete(key);
    return data;
  }).catch(error=>{if(pairs.get(key)?.job===job)pairs.delete(key);throw error});
  if(pairs.size>=32)pairs.delete(pairs.keys().next().value);
  pairs.set(key,{job,until:Date.now()+300000});
  return job;
}
const specific={
  Zed:['R','Во время R Зед ненадолго пропадает. Сохраните контроль до его возвращения и сразу отойдите от теней, чтобы уменьшить урон метки.'],
  Darius:['Q','При замахе Q выйдите из круга. Если отступить уже нельзя, шаг к центру поможет избежать удара лезвием и лечения Дариуса.'],
  Sylas:['E','После первого рывка E смените направление движения. Если Сайлас промахнётся цепями, ему будет труднее продолжить сближение.']
};
function counterplay(c){
  if(!specific[c.id])return null;
  const [key,line]=specific[c.id];
  const spell=c.spells['QWER'.indexOf(key)];
  const cd=numbers(spell?.cooldown);
  return {title:key+' · '+clean(spell.name)+(cd?' · перезарядка '+cd+'\u00a0с':''),
    line,description:clean(spell.description)};
}
function statsLine(row){
  const n=row?.games,w=row?.wins;
  if(!Number.isSafeInteger(n)||n<1||!Number.isSafeInteger(w)||w<0||w>n)return '';
  return (100*w/n).toLocaleString('ru-RU',{maximumFractionDigits:2})+'% · '+n.toLocaleString('ru-RU')+' игр'+(n<200?' · малая выборка':'');
}
const translationJobs=new Map(),localTips=new Map();
const tipStore='lolroll:tips:en-ru:2';
const warning=s=>/mymemory|quota exceeded|daily limit|квот[аыу]|лимит.{0,30}(?:исчерпан|превышен)|(?:исчерпан|превышен).{0,30}лимит/i.test(s);
function readTips(){
  try{return new Map(JSON.parse(localStorage.getItem(tipStore)||'[]').slice(-80))}catch{return new Map()}
}
function saveTip(original,result){
  for(const cache of [localTips,readTips()]){
    cache.delete(original);cache.set(original,result);
    while(cache.size>80)cache.delete(cache.keys().next().value);
    if(cache!==localTips)try{localStorage.setItem(tipStore,JSON.stringify([...cache]))}catch{}
  }
  return result;
}
function pauseTip(response,status=response.status){
  const value=response.headers.get('Retry-After');
  const after=value&&(/^\d+$/.test(value)?Date.now()+1000*Number(value):Date.parse(value));
  return {retryAt:Math.max(after||0,Date.now()+([429,403].includes(status)?3600000:60000))};
}
async function browserGet(data,client,original){
  const chunks=[],enc=new TextEncoder();
  for(const word of original.split(' ')){
    if(enc.encode(word).length>500)return;
    const i=chunks.length-1;
    if(i<0||enc.encode(chunks[i]+' '+word).length>500)chunks.push(word);
    else chunks[i]+=' '+word;
  }
  const opts={credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:reliability.timeout(9000)};
  const {id,role,opponent}=data;
  const grant=await fetch(sharedRoster.api+'/matchups?'+new URLSearchParams({id,role,opponent,grant:client}),opts);
  if(!grant.ok)return pauseTip(grant);
  const permission=await grant.json();
  if(permission.allowed!==true)return {retryAt:permission.retryAt};
  const lines=[];
  for(const q of chunks){
    const res=await fetch('https://api.mymemory.translated.net/get?'+new URLSearchParams({q,langpair:'en|ru'}),opts);
    if(!res.ok)return pauseTip(res);
    const body=await res.json(),line=body.responseData?.translatedText?.trim();
    if(body.quotaFinished||warning(line))return pauseTip(res,429);
    if(Number(body.responseStatus)!==200||!line)return pauseTip(res,Number(body.responseStatus));
    lines.push(line);
  }
  return {text:lines.join(' ').replace(/Фишбоунса/gi,'ракетницы').replace(/Дравен/g,'Дрейвен'),provider:'MyMemory'};
}
// A quota pause can last a full day. A timer must not keep an old guide alive.
function tipDue(ref){
  const btn=ref.deref();
  if(!btn?.isConnected)return;
  if(document.hidden){document.addEventListener('visibilitychange',()=>tipDue(ref),{once:true});return}
  btn.dispatchEvent(new Event('lolroll:tip-due'));
}
async function localTip(box,data,active,retry){
  const {original,client,retryAt}=data.laneTip;
  if(!original||typeof original!=='string'||original.length>2400||/[<>{}@]|https?:|www\./i.test(original))return;
  const opts={sourceLanguage:'en',targetLanguage:'ru'};
  const key=s=>(s.match(/\b(?:QSS|[QWER])\b/g)||[]).sort().join('');
  const valid=s=>typeof s==='string'&&s.length<=6000&&/[а-яё]{3}/i.test(s)&&!untranslated(s)&&!/[<>{}@]|https?:|www\.|[\u0000-\u001f\u202a-\u202e]/.test(s)&&!warning(s)&&key(original)===key(s);
  function show({text,provider}){
    if(!active()||!box.isConnected||!valid(text))return;
    box.className='laneTip';
    const line=el('p',text);line.lang='ru';
    box.replaceChildren(line,el('small','OP.GG · машинный перевод '+provider));
  }
  async function native(){
    let engine;
    try{
      engine=await Translator.create(opts);
      const text=await engine.translate(original);
      if(valid(text))return saveTip(original,{text,provider:'в браузере'});
    }catch{}finally{engine?.destroy?.()}
  }
  async function translate(){
    const hit=readTips().get(original)||localTips.get(original);
    if(valid(hit?.text))return hit;
    let state;
    try{state=await globalThis.Translator?.availability(opts)}catch{}
    if(state==='available'||state==='downloading'){
      const result=await native();
      if(result)return result;
    }
    const until=Math.max(retryAt||0,hit?.retryAt||0);
    if(until>Date.now())return {retryAt:until,state};
    if(!document.hidden&&/^[a-f0-9]{64}$/.test(client)){
      const result=await browserGet(data,client,original).catch(()=>null);
      if(valid(result?.text))return saveTip(original,result);
      const next=result?.retryAt;
      saveTip(original,{retryAt:next>Date.now()?next:Date.now()+60000});
      return {...localTips.get(original),state};
    }
    return {state,retryAt:Date.now()+60000};
  }
  const [label,btn]=box.children;
  label.textContent='OP.GG · переводим совет… ';btn.disabled=true;
  if(!translationJobs.has(original)){
    const job=navigator.locks?navigator.locks.request(tipStore,translate).catch(translate):translate();
    translationJobs.set(original,job.finally(()=>translationJobs.delete(original)));
  }
  const result=await translationJobs.get(original);
  if(!active()||!box.isConnected)return;
  if(result.text)return show(result);
  label.textContent='OP.GG · перевод временно недоступен. Повтор после '+new Date(result.retryAt).toLocaleTimeString('ru-RU')+'. ';
  btn.addEventListener('lolroll:tip-due',()=>{
    if(active()){btn.disabled=false;retry(false)}
  },{once:true});
  setTimeout(tipDue,Math.min(2147483647,Math.max(0,result.retryAt-Date.now()+250)),new WeakRef(btn));
  if(result.state==='downloadable'||result.state==='downloading'){
    const download=el('button','Скачать языковой пакет и перевести в браузере');
    download.type='button';download.onclick=async()=>{
      download.disabled=true;
      const translated=await native();
      if(translated)show(translated);
      download.disabled=false;
    };
    box.append(download);
  }
}
function pairTip(box,data,champ,other,role,patch,active,attempt=0){
  const tip=data.laneTip;
  if(tip?.lang==='ru'&&typeof tip.text==='string'&&!warning(tip.text)&&!untranslated(tip.text)&&/[а-яё]{3}/i.test(tip.text)&&tip.text.length<=6000){
    const line=el('p',tip.text);
    line.lang=tip.lang;box.className='laneTip';
    const source=tip.machine?' · машинный перевод MyMemory':tip.translated?' · перевод':'';
    box.replaceChildren(el('b',champ.name+' × '+other.name+' · '+labels[role]),line,el('small','OP.GG'+source));
    return;
  }
  if(!tip?.pending||!tip.original){box.remove();return}
  const btn=el('button','Повторить'),label=el('small','OP.GG · перевод временно недоступен. ');
  // A translation retry must not clear the pair stats, reload Riot or reset the search.
  async function retry(manual){
    if(!active()||!btn.isConnected||btn.disabled||(!manual&&attempt>=2))return;
    btn.disabled=true;
    label.textContent='OP.GG · переводим совет… ';
    try{
      const next=await pairData(champ.id,role,other.id,patch);
      if(active()&&btn.isConnected)pairTip(box,next,champ,other,role,patch,active,manual?0:attempt+1);
    }catch{
      label.textContent='OP.GG · перевод временно недоступен. ';
      btn.disabled=false;
    }
  }
  box.className='translationPending';
  btn.type='button';btn.onclick=()=>retry(true);
  box.replaceChildren(label,btn);
  localTip(box,data,active,retry);
}
function pairReport(root,data,champ,other,role,patch,active){
  const box=el('div');
  root.replaceChildren(box);
  pairTip(box,data,champ,other,role,patch,active);
  const total=statsLine(data);
  if(!total){root.append(el('small','OP.GG · нет подтверждённой выборки этой пары на выбранной роли.'));return}
  root.append(el('strong','Победы · '+champ.name+' · '+total));
  const guidePatch=/^\d{1,2}\.\d{1,2}$/.test(data.guidePatch)?' · патч гайда '+data.guidePatch:'';
  root.append(el('small','OP.GG'+guidePatch+' · период выборки отдельно не указан'));
  const names=x=>typeof x==='string'&&x.trim().length>0;
  const items=data.core?.items,trees=data.runes?.trees;
  if(Array.isArray(items)&&items.length&&items.every(i=>names(i?.name))&&data.core.games<=data.games&&statsLine(data.core)){
    const col=el('div');col.append(el('b','Предметы против соперника'),el('p',data.core.items.map(i=>i.name).join(' → ')),el('small','Победы со сборкой '+statsLine(data.core)));
    root.append(col);
  }
  if(Array.isArray(trees)&&trees.length&&trees.every(t=>Array.isArray(t)&&t.length>1&&t.every(names))&&data.runes.games<=data.games&&statsLine(data.runes)){
    const col=el('div');col.append(el('b','Руны против соперника'));
    for(const [tree,...names] of data.runes.trees)col.append(el('p',tree+' · '+names.join(' / ')));
    col.append(el('small','Победы с рунами '+statsLine(data.runes)));root.append(col);
  }
}
export function matchup(root,champ,role){
  root.className='versus';
  const bar=el('div'),label=el('label','Против кого играем?'),input=el('input'),reset=el('button','Сбросить');
  input.type='search';input.autocomplete='off';input.placeholder='Имя чемпиона';
  input.setAttribute('aria-label','Против кого играем?');input.maxLength=48;
  label.append(input);reset.type='button';reset.hidden=true;
  const results=el('div'),report=el('section'),info=el('div'),tactic=el('div'),caption=el('h3');
  results.className='rivals';
  results.setAttribute('aria-label','Найденные соперники');
  results.setAttribute('role','group');
  results.onkeydown=e=>{
    if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
    const key=e.key;
    if(!['Escape','ArrowDown','ArrowRight','ArrowUp','ArrowLeft','Home','End'].includes(key))return;
    e.preventDefault();e.stopPropagation();
    if(key==='Escape')return reset.click();
    if(key==='ArrowUp'||key==='ArrowLeft')return (e.target.previousElementSibling||input).focus();
    if(key==='Home')return results.firstElementChild.focus();
    if(key==='End')return results.lastElementChild.focus();
    (e.target.nextElementSibling||e.target).focus();
  };
  report.className='pairReport';report.hidden=caption.hidden=true;
  info.setAttribute('role','status');
  report.append(info,tactic);bar.append(label,reset);root.append(bar,results,report,caption);
  let generation=0,selected;
  function clear(){
    generation++;selected=null;reset.hidden=caption.hidden=report.hidden=true;
    results.replaceChildren();info.replaceChildren();tactic.replaceChildren();
  }
  function select(other){
    clear();selected=other.id;tactic.hidden=false;
    input.value=other.name;reset.hidden=report.hidden=caption.hidden=false;
    caption.textContent='↓ Базовый гайд · '+champ.name+' · '+labels[role]+' · все соперники';
    info.textContent='Загружаем статистику OP.GG…';
    const turn=generation,patch=sharedRoster.catalog?.patch;
    const active=()=>turn===generation&&root.isConnected;
    pairData(champ.id,role,other.id,patch).then(data=>{
      if(active())pairReport(info,data,champ,other,role,patch,active);
    }).catch(()=>{if(active())info.textContent='OP.GG не вернул статистику этой пары. Ниже доступен базовый гайд.'});
    kit(other.id,patch).then(({c,patch})=>{
      if(!active())return;
      const tip=counterplay(c);
      const lines=riotTips(c,'enemytips').slice(0,tip?1:2);
      if(tip)tactic.append(el('b','Контригра · '+tip.title),el('p',tip.line),el('small','Совет LoLRoll · умения Riot '+patch));
      if(lines.length)tactic.append(el('b','Против чемпиона · Riot '+patch),...lines.map(text=>el('p',text)));
      tactic.hidden=!tip&&!lines.length;
    }).catch(()=>{if(active())tactic.textContent='Riot · описание умений соперника недоступно.'});
  }
  function search(){
    clear();
    const q=normalizeName(input.value);
    reset.hidden=!input.value;
    if(!q)return;
    const list=findChampions(q).filter(c=>c.id!==champ.id&&defaults.has(c.id));
    const rank=c=>[c.id,c.name,aliases[c.id]].some(s=>s&&normalizeName(s)===q)?0:c.roles.includes(role)?1:2;
    list.sort((a,b)=>rank(a)-rank(b));
    for(const c of list.slice(0,6)){
      const btn=el('button',c.name);btn.type='button';btn.dataset.rival=c.id;
      const portrait=el('img');portrait.alt='';portrait.src=basePortrait(c);
      portrait.onerror=()=>portrait.remove();
      btn.prepend(portrait);
      btn.onclick=()=>{select(c);reset.focus({preventScroll:true})};
      results.append(btn);
    }
    if(!list.length)results.append(el('small','Соперник не найден'));
  }
  input.oninput=search;
  input.onfocus=()=>{if(selected)input.select()};
  reset.onclick=()=>{clear();input.value='';input.focus({preventScroll:true})};
  input.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==='Escape'&&input.value){e.stopPropagation();e.preventDefault();reset.click()}
    if(e.key==='Enter'||e.key==='ArrowDown'){
      e.preventDefault();
      const first=results.querySelector('button');
      if(e.key==='Enter')first?.click();else first?.focus();
    }
  };
}
