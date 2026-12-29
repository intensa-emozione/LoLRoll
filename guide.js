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
