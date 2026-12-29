// Public, versioned Riot files only. The same kit applies to every position.
const cdn='https://ddragon.leagueoflegends.com/';
const cache=new Map();
const version=x=>typeof x==='string'&&/^\d{1,2}\.\d{1,2}\.\d{1,2}$/.test(x);
async function json(path){
  const res=await fetch(cdn+path,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(6500)});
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
      if(c?.id!==id||!Array.isArray(c.spells)||c.spells.length!==4||!c.passive||data.version!==patch)throw Error('champion');
      return {patch,c};
    }).catch(e=>{if(cache.get(key)===job)cache.delete(key);throw e});
    cache.set(key,job);
  }
  return cache.get(key);
}
function clean(s){
  if(typeof s!=='string')return '';
  const text=s.replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/\s+/g,' ').trim();
  return /[{}@]|%[a-z]\w*%|&\w+;|\b(?:undefined|null)\b/i.test(text)?'':text;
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
const late=[
  '',
  'Перед выходом на боковую линию проверьте, успеете ли вернуться к следующему объекту.',
  'Перед дракой за объект проверьте доступность Кары и договоритесь, когда остановить урон.',
  'Сначала вытолкните центральную волну, затем смещайтесь к союзникам по пути с обзором.',
  'В бою атакуйте ближайшую безопасную цель. Меняйте позицию между атаками.',
  'Перед выходом за обзором дождитесь союзника. Оставьте путь к отступлению.'
];
function advice(c,role){
  if(examples[c.id])return examples[c.id];
  const basic=c.spells.slice(0,3);
  const control=basic.findIndex(s=>/оглуша|обездвижива|подбрасыва|сковыва|очаровыва/i.test(clean(s.description)));
  const shield=basic.findIndex(s=>/получает щит|накладывает щит|защищает.+щитом/i.test(clean(s.description)));
  const long=basic.map((s,i)=>[i,s.cooldown?.[0]]).filter(([,n])=>Number.isFinite(n)&&n>=10&&n<=40).sort((a,b)=>b[1]-a[1])[0];
  const range=c.stats?.attackrange;
  const edge=control>=0?'В наборе есть контроль на '+('QWE'[control])+'. Согласуйте с союзником, кто начинает.':
    shield>=0?'Щит на '+('QWE'[shield])+' позволяет смягчить ответный урон во время размена.':
    range>=500?'Базовая дальность атаки '+range+' позволяет размениваться с дистанции против бойцов ближнего боя.':'';
  const risk=long?'На первом ранге базовая перезарядка '+('QWE'[long[0]])+' — '+long[1]+' с. После применения оставьте себе путь отхода.':
    range<=200?'Для автоатаки нужно подойти близко. Не тратьте все средства сближения до начала драки.':'';
  const early=role===2?'Наметьте маршрут к линии с контролем у союзников. Проверьте здоровье перед выходом из леса.':
    control>=0?'Ищите момент для '+('QWE'[control])+', когда соперник останавливается ради добивания миньона.':
    range>=500?'Во время добивания врагом миньона сделайте одну безопасную атаку и отойдите.':
    'Для короткого размена дождитесь, пока соперник потратит ключевое умение на волну.';
  return [edge,risk,early,late[role]];
}
export async function showKit(root,id,role,patch){
  const {c,patch:actual}=await kit(id,patch);
  if(!root.isConnected)return;
  const title=el('h3','Умения · Riot Data Dragon '+actual);
  const stats=el('div');stats.className='baseStats';
  for(const [key,name] of [['hp','Здоровье'],['attackdamage','Атака'],['armor','Броня'],['spellblock','Сопротивление магии'],['attackrange','Дальность'],['movespeed','Скорость']]){
    const v=c.stats?.[key];
    if(Number.isFinite(v)&&v>0&&v<10000)stats.append(el('span',name+' '+v.toLocaleString('ru-RU')));
  }
  const list=el('div');list.className='skillSet';
  [c.passive,...c.spells].forEach((data,i)=>list.append(skill(data,i,cdn+'cdn/'+actual+'/img/',c.partype)));
  const tips=el('div');tips.className='tactics';
  advice(c,role).forEach((line,i)=>{
    if(!line)return;
    const p=el('p');p.append(el('b',['Сильная сторона','Уязвимость','В начале','В конце'][i]),line);tips.append(p);
  });
  root.replaceChildren(title,stats,list,el('h3','Тактика · советы LoLRoll'),tips);
}

// Pair statistics are independent of the regular role guide and its sample.
const pairs=new Map();
function pairData(id,role,opponent,patch){
  const key=[id,role,opponent,patch].join(':');
  const hit=pairs.get(key);
  if(hit?.until>Date.now())return hit.job;
  const params=new URLSearchParams({id,role,opponent});
  const job=fetch(sharedRoster.api+'/matchups?'+params,{
    credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(9500)
  }).then(async response=>{
    if(!response.ok)throw Error('OP.GG');
    const data=await response.json();
    if(data?.id!==id||data.role!==role||data.opponent!==opponent)throw Error('pair');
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
function counterplay(c,role){
  const basic=c.spells.slice(0,3);
  const control=basic.findIndex(s=>/оглуша|обездвижива|подбрасыва|сковыва|очаровыва/i.test(clean(s.description)));
  const mobility=basic.findIndex(s=>/рывок|прыгает|совершает прыжок/i.test(clean(s.description)));
  const index=control>=0?control:mobility>=0?mobility:basic.reduce((best,s,i)=>
    (s.cooldown?.[0]||0)>(basic[best].cooldown?.[0]||0)?i:best,0);
  const [key,line]=specific[c.id]||['QWE'[index],control>=0?
    'Держите способ уклонения до попытки контроля. Если враг промахнулся, используйте этот момент для короткого размена.':
    mobility>=0?'Сначала дождитесь перемещения врага. Направляйте контроль к месту его приземления.':
    'Следите за применением этого умения. Оцените, успеете ли вы выйти из размена до следующего применения.'];
  const spell=c.spells['QWER'.indexOf(key)];
  const cd=numbers(spell?.cooldown);
  const context=['','Оставьте за собой путь к башне, прежде чем начинать длинный размен.',
    'Перед встречей в реке проверьте, кто из игроков на соседних линиях подойдёт первым.',
    'Смещайтесь к той стороне реки, где у вас есть обзор.',
    'Держитесь на расстоянии, с которого союзник сможет прикрыть ваш отход.',
    'Заранее выберите позицию для прикрытия своего стрелка.'][role];
  return {title:key+' · '+clean(spell.name)+(cd?' · перезарядка '+cd+'\u00a0с':''),
    line:line+' '+context,description:clean(spell.description)};
}
function statsLine(row){
  const n=row?.games,w=row?.wins;
  if(!Number.isSafeInteger(n)||n<1||!Number.isSafeInteger(w)||w<0||w>n)return '';
  return (100*w/n).toLocaleString('ru-RU',{maximumFractionDigits:2})+'% · '+n.toLocaleString('ru-RU')+' игр'+(n<200?' · малая выборка':'');
}
function pairReport(root,data,champ){
  root.replaceChildren();
  const total=statsLine(data);
  if(!total){root.append(el('small','OP.GG · нет подтверждённой выборки этой пары на выбранной роли.'));return}
  root.append(el('strong','Победы · '+champ.name+' · '+total));
  const patch=/^\d{1,2}\.\d{1,2}$/.test(data.guidePatch)?' · патч гайда '+data.guidePatch:'';
  root.append(el('small','OP.GG'+patch+' · период выборки отдельно не указан'));
  if(data.core?.items?.length&&statsLine(data.core)){
    const col=el('div');col.append(el('b','Предметы против соперника'),el('p',data.core.items.map(i=>i.name).join(' → ')),el('small','Победы со сборкой '+statsLine(data.core)));
    root.append(col);
  }
  if(data.runes?.trees?.length&&statsLine(data.runes)){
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
  results.className='rivals';report.className='pairReport';report.hidden=caption.hidden=true;
  info.setAttribute('role','status');
  report.append(info,tactic);bar.append(label,reset);root.append(bar,results,report,caption);
  let generation=0,selected;
  function clear(){
    generation++;selected=null;reset.hidden=caption.hidden=report.hidden=true;
    results.replaceChildren();info.replaceChildren();tactic.replaceChildren();
  }
  function select(other){
    clear();selected=other.id;
    input.value=other.name;reset.hidden=report.hidden=caption.hidden=false;
    caption.textContent='↓ Базовый гайд · '+champ.name+' · '+labels[role]+' · все соперники';
    info.textContent='Загружаем статистику OP.GG…';
    const turn=generation,patch=sharedRoster.catalog?.patch;
    const active=()=>turn===generation&&root.isConnected;
    pairData(champ.id,role,other.id,patch).then(data=>{
      if(active())pairReport(info,data,champ);
    }).catch(()=>{if(active())info.textContent='OP.GG не вернул статистику этой пары. Ниже доступен базовый гайд.'});
    kit(other.id,patch).then(({c,patch})=>{
      if(!active())return;
      const tip=counterplay(c,role);
      tactic.append(el('b','Контригра · '+tip.title),el('p',tip.line),el('small','Совет LoLRoll · умения Riot '+patch));
      if(tip.description)tactic.append(el('p',tip.description));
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
