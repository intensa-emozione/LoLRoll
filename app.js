'use strict';
const $ = id => document.getElementById(id);
const paths = {
  up:'M5 14l7-7 7 7M12 7v14M5 3h14',
  tune:'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  reset:'M4 10a8 8 0 1 1 1.6 7M4 4v6h6',
  patch:'M5 2h11l4 4v16H5z M15 2v5h5 M8 11h8M8 15h8M8 19h5',
  sale:'M3 3h10l9 9-10 10-9-9ZM8 7a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z',
  player:'M12 12a5 5 0 1 1 0-10 5 5 0 1 1 0 10ZM3 22a9 8 0 0 1 18 0Z',
  stats:'M3 19V9h4v10zM10 19V3h4v16zM17 19v-7h4v7z',
  back:'M20 12H4M11 5l-7 7 7 7',
  blade:'M5 19l5-5M4 13l7 7M8 12l10-10 4 0 0 4-10 10M3 19l2 2-2 2-2-2z',
  nova:'M12 1l2.5 8.5L23 12l-8.5 2.5L12 23l-2.5-8.5L1 12l8.5-2.5zM12 9v6M9 12h6',
  motion:'M3 8h4M1 12h5M3 16h4M10 5l11 7-11 7z',
  still:'M4 4l16 16M10 5l11 7-3 2M10 10v9l5-3M1 12h5M3 16h4',
  party:'M8 13a4 4 0 1 1 0-8 4 4 0 1 1 0 8ZM1 21a7 7 0 0 1 14 0M15 5a4 4 0 0 1 0 8M17 15q5 1 5 6',
  link:'M10 14l4-4M7 12l-2 2a4 4 0 0 0 6 6l3-3M17 12l2-2a4 4 0 0 0-6-6l-3 3',
  edit:'M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4M13 21h8',
  cards:'M5 18 2 6l12-3 1 4M9 8h12v13H9z M15 11l2.5 3.5L15 18l-2.5-3.5z',
  history:'M3 5v5h5M3 10a9 9 0 1 1 1 7M12 7v5l4 2',
  sound:'M3 9h4l5-4v14l-5-4H3z M16 9q3 3 0 6M19 6q6 6 0 12',
  silent:'M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5',
  close:'M5 5l14 14M19 5 5 19',
  image:'M3 4h18v16H3zM3 17l5-5 4 4 4-5 5 6M10 8a1 1 0 1 1-2 0 1 1 0 0 1 2 0',
  dice:'M12 1 23 12 12 23 1 12z M12 6v1M6.5 11.5v1M12 11.5v1M17.5 11.5v1M12 17v1',
  0:'M2 6h3c6 0 8 12 14 12h3m-4-4 4 4-4 4M2 18h3q2 0 4-3M15 9q2-3 4-3h3m-4-4 4 4-4 4',
  1:'M3 20V3h17l-4 4H7v9zM11 20h9v-9M12 12h1v1h-1z',
  2:'M12 22Q11 11 4 2q6 3 8 10 2-7 8-10-7 10-8 20zM9 20Q7 14 2 10q5 1 7 5M15 20q2-6 7-10-5 1-7 5',
  3:'M3 12V3h9M12 21h9v-9M3 17 17 3h4v4L7 21H3z',
  4:'M21 4v17H4l4-4h9V8zM13 4H4v9M11 11h1v1h-1z',
  5:'M12 2l3 4-3 4-3-4zM1 7l8 3-2 6-2-5zM23 7l-8 3 2 6 2-5zM12 12l2 7-2 3-2-3z'
};
function icon(id){
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(id==='dice'?2.3:1.75)+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[id]+'"/></svg>';
}
document.querySelectorAll('[data-icon]').forEach(b=>b.insertAdjacentHTML('afterbegin',icon(b.dataset.icon)));
if(location.protocol==='file:')$('patchOpen').hidden=true;
const roleButtons=Array.from($('roles').children);
const labels=roleButtons.map(button=>button.querySelector('span').textContent);
const defaults=new Map(champions.map(c=>[c.id,{...c}]));
const packedPortraits=new Set(champions.filter(c=>c.picture).map(c=>c.id));
function validName(name){return typeof name==='string'&&name.trim().length>0&&name.length<=28&&!/[<>&]/.test(name)}
if(typeof sharedRoster!=='undefined')sharedRoster.restore();
champions.sort((a,b)=>a.name.localeCompare(b.name,'ru'));
const lookup=new Map(champions.map(c=>[c.id,c]));
const adminPage=location.pathname.endsWith("/intensa-emozione/")||location.pathname.endsWith("/intensa-emozione/index.html");
const systemMotion=matchMedia('(prefers-reduced-motion: reduce)');
let motionOverride=null;
try{
  const savedMotion=localStorage.getItem('lolroll-motion');
  if(savedMotion==='on'||savedMotion==='off')motionOverride=savedMotion==='on';
}catch{}
function motionEnabled(){return motionOverride??!systemMotion.matches}
function showMotion(){
  const enabled=motionEnabled();
  document.documentElement.classList.toggle('still',!enabled);
  $('motion').innerHTML=icon(enabled?'motion':'still');
  $('motion').title=enabled?'Выключить анимации':'Включить анимации';
  $('motion').setAttribute('aria-pressed',String(enabled));
  if(!enabled)document.querySelectorAll('.spark,.fireworks').forEach(el=>el.remove());
}
$('motion').onclick=()=>{
  motionOverride=!motionEnabled();
  showMotion();
  try{localStorage.setItem('lolroll-motion',motionOverride?'on':'off')}catch{}
};
systemMotion.addEventListener('change',()=>{if(motionOverride===null)showMotion()});
showMotion();

// Coordinates are local to the waterfall in the original valley, not the viewport.
function startWaterfall(canvas){
  if(!canvas||!window.IntersectionObserver)return;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const rand=(a,b)=>a+(b-a)*Math.random();
  const streams=Array.from({length:124},(_,i)=>({
    lower:i%2,phase:Math.random(),duration:rand(1.05,1.52),length:rand(.06,.19),
    offset:rand(-18,18),width:rand(.75,3.8),shine:i%3!==0
  }));
  const spray=Array.from({length:46},(_,i)=>({
    lower:i%4!==0,phase:Math.random(),duration:rand(.75,1.65),
    dx:rand(-48,48),rise:rand(14,48),size:rand(9,24)
  }));
  function brush(color){
    const stamp=document.createElement('canvas');
    stamp.width=stamp.height=48;
    const c=stamp.getContext('2d'),g=c.createRadialGradient(24,24,0,24,24,24);
    g.addColorStop(0,color);g.addColorStop(.38,color+'ab');g.addColorStop(1,color+'00');
    c.fillStyle=g;c.fillRect(0,0,48,48);
    return stamp;
  }
  const light=brush('#a1ebff'),shade=brush('#043559');
  const drift=f=>1-Math.exp(-4*f);
  const fall=f=>f*(.25+.75*f);
  function paint(time){
    ctx.clearRect(0,0,144,392);
    for(const s of streams){
      // A soft streak stretches between two positions on the same accelerating arc.
      const t=(time/s.duration+s.phase)%1,tail=Math.max(0,t-s.length);
      const start=s.lower?155:16,drop=s.lower?166:144;
      const bend=s.lower?12:17,base=(s.lower?76:56)+s.offset;
      const wave=time*3+s.offset;
      const x0=base+bend*drift(tail)+.9*Math.sin(12*tail+wave);
      const x1=base+bend*drift(t)+.9*Math.sin(12*t+wave);
      const r=s.width*(1-.38*t);
      ctx.setTransform(2*r,0,x1-x0,drop*(fall(t)-fall(tail)),x0-r,start+drop*fall(tail));
      ctx.globalAlpha=Math.sin(t*Math.PI)*(s.shine ? .49 : .52);
      ctx.drawImage(s.shine?light:shade,0,0,1,1);
    }
    ctx.resetTransform();
    for(const s of spray){
      const t=(time/s.duration+s.phase)%1,k=s.lower?1:.47;
      const x=(s.lower?87:74)+s.dx*t*k;
      const y=(s.lower?323:163)-s.rise*t*(2-1.28*t)*k;
      const r=s.size*(.6+t)*k;
      ctx.globalAlpha=.105*Math.sin(t*Math.PI);
      ctx.drawImage(light,x-r,y-r,2*r,2*r);
    }
  }

  let visible=false,frame=0,last=0;
  function tick(now){
    if(now-last>=1000/30-1){paint(now/1000);last=now}
    frame=requestAnimationFrame(tick);
  }
  function update(){
    cancelAnimationFrame(frame);
    if(visible&&!document.hidden&&motionEnabled())frame=requestAnimationFrame(tick);
  }
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;update()}).observe(canvas);
  document.addEventListener('visibilitychange',update);
}
startWaterfall(document.querySelector('#sky .waterfall'));

const prefsKey='rift-roll-1';
function readPrefs(){
  const saved=JSON.parse(localStorage.getItem(prefsKey))||{};
  const prefs={role:0,excluded:[],history:[],sound:saved.sound!==false,range:'',damage:''};
  if(Number.isInteger(saved.role)&&labels[saved.role])prefs.role=saved.role;
  if(['melee','ranged'].includes(saved.range))prefs.range=saved.range;
  if(['AD','AP'].includes(saved.damage))prefs.damage=saved.damage;
  if(Array.isArray(saved.excluded))prefs.excluded=saved.excluded.filter(id=>lookup.has(id));
  if(Array.isArray(saved.history))prefs.history=saved.history.filter(entry=>
    lookup.has(entry?.id)&&Number.isInteger(entry.r)&&entry.r>0&&labels[entry.r]&&
    Number.isFinite(entry.time)&&Math.abs(entry.time)<=8.64e15).slice(0,50);
  return prefs;
}
let prefs;
try{prefs=readPrefs()}catch{prefs={role:0,excluded:[],history:[],sound:true,range:'',damage:''}}
const excluded=new Set(prefs.excluded);
if(excluded.size===champions.length)excluded.clear();
let spinning=false, pool=[], eligible=[], context, visible=[];
// A background tab must never write an old copy of another tab's results.
let memoryOnly=false;
function persist(section,entry){
  let latest;
  try{if(!memoryOnly)latest=readPrefs()}catch{}
  latest??={...prefs};
  if(section==='history')prefs.history=latest.history=entry?[entry,...latest.history].slice(0,50):[];
  if(section==='sound')latest.sound=prefs.sound;
  if(section==='pool')latest.excluded=prefs.excluded=[...excluded];
  if(section==='filters'||section==='pool'){
    const {role,range,damage}=prefs;
    Object.assign(latest,{role,range,damage});
  }
  try{localStorage.setItem(prefsKey,JSON.stringify(latest));memoryOnly=false}
  catch{
    if(!memoryOnly){
      const warning='Настройки сохраняются только до закрытия страницы';
      if(typeof sharedRoster!=='undefined')sharedRoster.notify(warning);
      else{
        const toast=$('toast');
        toast.textContent=warning;toast.hidden=false;
        setTimeout(()=>toast.hidden=true,6500);
      }
    }
    memoryOnly=true;
  }
}
window.addEventListener('storage',e=>{
  if(!memoryOnly&&(e.key===prefsKey||e.key===null))try{prefs.history=readPrefs().history}catch{}
});
function soundState(){
  $('sound').innerHTML=icon(prefs.sound?'sound':'silent');
  $('sound').title=prefs.sound?'Выключить звук':'Включить звук';
  $('sound').setAttribute('aria-pressed',prefs.sound);
}
// One mix bus. Lift quiet stems and smoothly limit peaks before the destination.
let mixer;
function mix(){
  if(mixer?.context===context)return mixer;
  const limiter=context.createWaveShaper();
  limiter.curve=Float32Array.from({length:4097},(_,i)=>{
    const x=i/2048-1;
    return Math.abs(x)<.55?x:Math.sign(x)*(.55+.38*Math.tanh((Math.abs(x)-.55)/.38));
  });
  mixer=context.createGain();mixer.gain.value=1.48;
  mixer.connect(limiter).connect(context.destination);
  return mixer;
}
function initAudio(intro=true){
  if(!prefs.sound)return;
  try{context??=new AudioContext();context.resume().catch(()=>{});if(intro)prepareIntro()}catch{}
}
function tone(hz,duration=.08,volume=.05,delay=0){
  if(!prefs.sound||!context)return;
  const t=context.currentTime+delay, osc=context.createOscillator(), gain=context.createGain();
  osc.frequency.value=hz;
  gain.gain.setValueAtTime(0,t);
  gain.gain.linearRampToValueAtTime(volume,t+.008);
  gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
  osc.connect(gain).connect(mix());
  osc.start(t);osc.stop(t+duration);
}
$('sound').onclick=()=>{
  prefs.sound=!prefs.sound;soundState();persist('sound');
  if(!prefs.sound&&context){stopIntro();stopSparkle();stopClip();context.close().catch(()=>{});context=null}
  initAudio();tone(660,.25);
  document.dispatchEvent(new Event('lolroll:audio'));
};
soundState();
for(let i=0;i<80;i++){
  const dot=document.createElement('i'), size=Math.random()*2+.7;
  dot.style.cssText=`left:${Math.random()*100}%;top:${Math.random()*100}%;width:${size}px;height:${size}px;animation-delay:-${Math.random()*12}s`;
  $('sky').append(dot);
}
const pick=items=>items[Math.floor(Math.random()*items.length)];
const filterButtons=[...$('filters').querySelectorAll('button')];
function matches(c,{range,damage,role}){
  return c.roles.length>0&&(!range||range===c.range)&&(!damage||damage===c.damage)&&(!role||c.roles.includes(role));
}
const plurals=new Intl.PluralRules('ru');
roleButtons.forEach((b,r)=>{
  b.onclick=()=>{
    if(spinning||prefs.role===r)return;
    prefs.role=r;refreshPool();preview();persist('filters');selectSound();
  };
});
for(const b of filterButtons){
  b.onclick=()=>{
    if(spinning)return;
    const [key,value]=Object.entries(b.dataset)[0];
    prefs[key]=prefs[key]===value?'':value;
    refreshPool();preview();persist('filters');selectSound();
  };
}
$('clearFilters').onclick=()=>{
  if(spinning)return;
  Object.assign(prefs,{role:0,damage:'',range:''});
  refreshPool();preview();persist('filters');selectSound();
  roleButtons[0].focus({preventScroll:true});
};
function selectSound(){
  initAudio();tone(493,.13,.025);tone(740,.2,.018,.055);
}
function refreshPool(){
  pool=champions.filter(c=>c.roles.length&&!excluded.has(c.id));
  if(!pool.length){pool=champions.filter(c=>c.roles.length);excluded.clear()}
  if(!pool.some(c=>matches(c,prefs))){prefs.range='';prefs.damage=''}
  eligible=labels.map(()=>[]);
  for(const c of pool){
    if((prefs.range&&prefs.range!==c.range)||(prefs.damage&&prefs.damage!==c.damage))continue;
    eligible[0].push(c);
    for(const role of c.roles)eligible[role].push(c);
  }
  if(!eligible[prefs.role]?.length)prefs.role=0;
  for(const b of filterButtons){
    const [key,value]=Object.entries(b.dataset)[0];
    const active=prefs[key]===value;
    b.setAttribute('aria-pressed',active);
    const filter={...prefs,[key]:value};
    b.disabled=!pool.some(c=>matches(c,filter));
    b.title=b.disabled?'Нет подходящих чемпионов':active?'Нажмите ещё раз, чтобы снять фильтр':b.textContent;
  }
  roleButtons.forEach((b,r)=>{
    b.setAttribute('aria-pressed',String(prefs.role===r));
    b.title=labels[r]+' · '+eligible[r].length;
    b.disabled=!eligible[r].length;
  });
  const n=eligible[prefs.role].length;
  $('clearFilters').hidden=!(prefs.role||prefs.range||prefs.damage);
  $('poolSize').textContent=n+' '+({one:'чемпион',few:'чемпиона',many:'чемпионов'})[plurals.select(n)]+' в пуле';
  $('amount').setAttribute('aria-label','Настроить пул рулетки · '+$('poolSize').textContent);
}
function basePortrait(c){
  if(c.image)return sharedRoster.photo(c.image);
  if(c.riotPortrait)return 'https://ddragon.leagueoflegends.com/cdn/img/champion/loading/'+c.id+'_0.jpg?v='+c.riotPatch;
  if(!c.picture)return '';
  return window.bundled?.[c.id]||(adminPage?'../':'')+'assets/champions/'+c.id+(c.id==='Fiddlesticks'?'.png':'.jpg');
}
function packedPortrait(c){
  if(!packedPortraits.has(c.id))return '';
  return window.bundled?.[c.id]||(adminPage?'../':'')+'assets/champions/'+c.id+(c.id==='Fiddlesticks'?'.png':'.jpg');
}
function automaticPortrait(c){
  const skin=typeof sharedRoster==='undefined'?null:sharedRoster.art(c.id);
  if(!skin)return '';
  const [num,patch]=skin;
  return 'https://ddragon.leagueoflegends.com/cdn/img/champion/loading/'+c.id+'_'+num+'.jpg?v='+patch;
}
function roulettePortrait(c){
  return c.image?sharedRoster.photo(c.image):automaticPortrait(c)||packedPortrait(c);
}
document.addEventListener('error',event=>{
  if(event.target.matches?.('img.autoPortrait'))event.target.hidden=true;
},true);
function art(c,src){
  const url=src??roulettePortrait(c);
  const local=packedPortrait(c),a=c.art;
  if(url&&(src!=null||c.image||url===local)){
    return '<div class="art portrait" style="background-image:url('+url+')"></div>';
  }
  const fallback=local?'class="art portrait" style="background-image:url('+local+')"':
    'class="art sheet'+(a>5?2:1)+'" style="background-position:'+a%3*50+'% '+Math.floor(a%6/3)*100+'%"';
  const picture=url?'<img class="autoPortrait" src="'+url+'" alt="" decoding="async">':'';
  return '<div '+fallback+'>'+picture+'</div>';
}
function face(item){
  if(!item)return $('mystery').innerHTML;
  if(item.filler)return '<div class="sigil"><span>✦</span></div>';
  if(item.seal)return '<div class="seal"><span>✦</span></div>';
  const {c,r}=item;
  return art(c)+`<div class="caption"><b ${c.name.length>9?'style="font-size:.108em"':''}>${c.name}</b><small>${icon(r)}${labels[r]}</small></div>`;
}
const slots=Array.from({length:7},()=>{
  const el=document.createElement('div');$('deck').append(el);return el;
});
let sequence=[],position=3;
function paint(pos,previewOnly=false){
  position=pos;
  const base=Math.round(pos);
  for(let i=base-3;i<=base+3;i++){
    const slot=slots[(i+7)%7], d=i-pos, x=Math.abs(d), item=sequence[i];
    // The two outer preview slots are fully transparent. Hydrate them on the first moving frame.
    if(previewOnly&&x>=3){slot.style.opacity=0;continue}
    if(slot.item!==item||!slot.firstChild){
      slot.innerHTML=face(item);slot.item=item;
    }
    const cls='card'+(item?.seal?' sealed':'')+(!item?' back':'')+(i===base?' focus':'');
    if(slot.className!==cls)slot.className=cls;
    // Keep the next faces ready, but skip transform and filter work while
    // the two outside slots are fully transparent.
    if(x>=2.5){slot.style.opacity=0;continue}
    const depth=Math.sqrt(.14+d*d)-Math.sqrt(.14);
    const scale=1-.14*depth;
    const edge=Math.max(0,Math.min(1,(2.5-x)*2));
    slot.style.transform=`translate3d(${d*(1.01-.047*depth)}em,${.048*depth}em,0) perspective(4em) rotateY(${-d*9}deg) rotateZ(${d*3.3}deg) scale(${scale})`;
    slot.style.opacity=edge*edge*(3-2*edge);
    const z=6-Math.abs(i-base);
    if(slot.layer!==z){slot.layer=z;slot.style.zIndex=z}
    slot.style.filter='brightness('+Math.max(.58,1-.2*depth)+')';
  }
}
function sample(avoid){
  const options=eligible[prefs.role];
  if(options.length===1)return {filler:true};
  const recent=sequence.slice(-4).map(item=>item?.c).filter(Boolean);
  if(avoid)recent.push(avoid);
  const unique=options.filter(c=>!recent.includes(c));
  const distinct=unique.filter(c=>c.picture||c.image||!recent.some(prev=>prev.art===c.art));
  const others=options.filter(c=>c!==sequence.at(-1)?.c&&c!==avoid);
  const c=pick([distinct,unique,others,options.filter(c=>c!==avoid),options].find(group=>group.length));
  return {c,r:prefs.role||pick(c.roles)};
}
function preview(){
  clearReveal();
  const initial=['Syndra','Aatrox',null,'Ashe','Warwick'];
  sequence=[];
  for(let i=0;i<7;i++){
    const c=lookup.get(initial[i-1]);
    const r=[0,3,1,0,4,2][i];
    sequence.push(i===3?null:(!prefs.role&&!prefs.range&&!prefs.damage&&!excluded.size&&c?.roles.includes(r)?{c,r}:sample()));
  }
  $('spin').querySelector('span').textContent='Крутить';
  $('announcement').textContent='';
  paint(3,true);
}
const runes=[...document.querySelectorAll('.rune')];
const runePicks={blade:['Garen',1],nova:['user-b75eaf3c-77a7-4408-8e56-b92422fe14d5',4]};
let armed=null,firstTap=null,tappedAt=0;
function armRune(button){
  firstTap=null;
  armed=button;
  for(const rune of runes)rune.setAttribute('aria-pressed',String(rune===button));
}
function missingCard(){
  $('announcement').textContent=$('resultTag').textContent='Карта не загружена';
}
for(const button of runes){
  button.onkeydown=e=>{if(e.repeat)e.preventDefault()};
  button.onblur=()=>{firstTap=null};
  button.onclick=()=>{
    if(spinning||document.querySelector('dialog[open]'))return;
    const now=performance.now();
    if(firstTap!==button||now-tappedAt>700){
      firstTap=button;tappedAt=now;return;
    }
    const next=armed===button?null:button;
    armRune(null);
    if(next&&!lookup.has(runePicks[next.dataset.icon][0]))return missingCard();
    if($('resultTag').textContent==='Карта не загружена')$('resultTag').textContent='League of Legends';
    armRune(next);
    if(next&&motionEnabled())next.querySelector('svg').animate(
      [{transform:'scale(1)'},{transform:'scale(1.38)'},{transform:'scale(1)'}],
      {duration:420,easing:'ease-out'});
  };
}
function clearReveal(){
  document.querySelector('.rollScene .fireworks')?.remove();
  $('stage').classList.remove('won');
  delete $('stage').dataset.legend;
  $('soloGuide').replaceChildren();
  $('resultTag').textContent='League of Legends';
  $('stage').querySelectorAll('i').forEach(el=>el.remove());
}
async function spin(){
  if(spinning||document.querySelector('dialog[open]'))return;
  const secret=armed&&runePicks[armed.dataset.icon];
  armRune(null);
  if(secret&&!lookup.has(secret[0]))return missingCard();
  spinning=true;$('home').disabled=true;
  if($('config'))$('config').disabled=true;
  initAudio(motionEnabled());
  const r=secret?.[1]||prefs.role||pick([1,2,3,4,5].filter(n=>eligible[n].length));
  const c=secret?lookup.get(secret[0]):pick(eligible[r]);
  const end=43, effect=effectFor(c,r);
  stopSparkle();stopClip();
  const ready=prepareClip(effect);
  const onAudio=()=>prepareClip(effect);
  document.addEventListener('lolroll:audio',onAudio);
  sequence=sequence.slice(position-3,position+4);
  while(sequence.length<=end+3){
    sequence.push(sequence.length===end?{c,r,seal:!!effect}:sample(sequence.length<end?c:null));
  }
  $('spin').disabled=true;
  $('spin').querySelector('span').textContent='Подготовка…';
  $('filters').inert=$('roles').inert=true;
  $('clearFilters').disabled=$('amount').disabled=$('hub').disabled=$('patchOpen').disabled=$('duo').disabled=$('stats').disabled=$('discounts').disabled=$('past').disabled=true;
  await matchups.collapse($('soloGuide'));
  clearReveal();
  const quick=!motionEnabled();
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  if(quick&&ready)await Promise.race([ready,delay(1200)]);
  $('stage').classList.add('rolling');
  if(!quick){
    // The first hidden slot is index 6. Only wait for the leading cards and
    // intro; later faces have several seconds to decode during acceleration.
    const sources=new Set(sequence.slice(6).map(item=>item?.c&&roulettePortrait(item.c)).filter(Boolean));
    const leading=prefs.sound&&introBuffer?[introBuffer]:[];
    const warm=(url,priority)=>{
      const img=new Image();
      img.fetchPriority=priority;img.src=url;
      return img.decode().catch(()=>{});
    };
    const queue=[...sources];
    for(const url of queue.splice(0,3))leading.push(warm(url,'high'));
    await Promise.race([Promise.all(leading),delay(550)]);
    // Let audio and the visible edge finish before starting the rest.
    const deck=sequence;
    async function preload(){
      while(queue.length&&deck===sequence&&spinning&&motionEnabled())await warm(queue.shift(),'low');
    }
    for(let i=0;i<4;i++)preload();
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  }
  if(!quick)startIntro();
  $('spin').querySelector('span').textContent='Выбор…';
  const lens=quick?null:camera($('stage'));
  let start,tick=3;
  function animate(now){
    start??=now;
    const t=quick||!motionEnabled()?1:Math.min(1,(now-start)/spinMs);
    const frame=travel(t),pos=3+(end-3)*frame.position;
    if(t===1)sequence[end]={c,r};
    paint(pos);
    lens?.frame(frame);
    if(Math.round(pos)!==tick&&t<1){
      tick=Math.round(pos);tone(720+tick*6,.075,.026);
      if(tick===end-1)sweep(370,740,.54,.035);
      if(tick===end&&effect)sweep(88,260,.81,.065);
    }
    if(t<1){requestAnimationFrame(animate);return}
    lens?.close();
    document.removeEventListener('lolroll:audio',onAudio);
    if(effect)$('stage').dataset.legend=effect.profile;
    spinning=false;$('home').disabled=false;
    if($('config'))$('config').disabled=false;
    $('stage').classList.remove('rolling');
    $('stage').classList.add('won');
    persist('history',{id:c.id,r,time:Date.now(),legendary:!!effect});
    $('clearFilters').disabled=$('amount').disabled=$('hub').disabled=$('patchOpen').disabled=$('duo').disabled=$('spin').disabled=$('stats').disabled=$('discounts').disabled=$('past').disabled=false;
    $('filters').inert=$('roles').inert=false;
    $('spin').querySelector('span').textContent='Ещё раз';
    const tag=effect?'Легендарный чемпион':'Ваш чемпион';
    $('announcement').textContent=tag+' · '+c.name+', '+labels[r];
    $('resultTag').textContent=tag;
    matchups.guide($('soloGuide'),c,r);
    stopIntro();
    if(!playClip(effect)){
      const root=[0,293.66,329.63,392,440,349.23][r];
      [1,1.25,1.5,2,3].forEach((v,i)=>tone(root*v,1.1,.053-i*.007,i*.082));
      sweep(root/2,root/4,.75,.07);
    }
    if(!effect?.audio)sparkleSound();
    fireworks($('stage').parentElement);
    burst($('stage'),effect);
    pages.resume();
  }
  requestAnimationFrame(animate);
}
$('spin').onclick=spin;
function sweep(from,to,len,volume){
  if(!prefs.sound||!context)return;
  const t=context.currentTime,osc=context.createOscillator(),gain=context.createGain();
  osc.frequency.setValueAtTime(from,t);
  osc.frequency.exponentialRampToValueAtTime(to,t+len);
  gain.gain.setValueAtTime(0,t);
  gain.gain.linearRampToValueAtTime(volume,t+len*.28);
  gain.gain.exponentialRampToValueAtTime(.0001,t+len);
  osc.connect(gain).connect(mix());osc.start(t);osc.stop(t+len);
}
document.addEventListener('keydown',e=>{
  if(document.body.dataset.page!=='roulette')return;
  if(e.target.closest('.rune'))return;
  if(e.target.closest('button')&&e.target!==$('spin')&&e.target.matches(':focus-visible'))return;
  if(e.code==='Space'&&!e.target.closest?.('.buildGuide')&&!document.querySelector('dialog[open]')&&!e.altKey&&!e.ctrlKey&&!e.metaKey){
    e.preventDefault();if(!e.repeat)spin();
  }
});
refreshPool();preview();

// The RU realm can differ from the global asset version. Only cache this realm's response.
(()=>{
  const node=$('ruPatch'),key='lolroll:realm:ru:1',ttl=30*60*1000;
  if(!node||location.protocol==='file:')return;
  let timer;
  function cached(){
    try{
      const data=JSON.parse(localStorage.getItem(key));
      if(typeof data?.patch==='string'&&/^\d{1,2}\.\d{1,2}$/.test(data.patch)
        &&Number.isSafeInteger(data.at)&&data.at>0&&data.at<=Date.now())return data;
    }catch{}
  }
  function show(data,stale){
    node.textContent='Данные RU: '+(data?data.patch+(stale?' (кэш)':''):'—');
    if(data)reliability.noteRealm(data.patch);
    node.title=data?'Riot Data Dragon · RU · проверено '+new Date(data.at).toLocaleString('ru-RU'):'Riot Data Dragon · нет данных RU';
  }
  async function check(){
    clearTimeout(timer);
    let data=cached();
    const remaining=data?data.at+ttl-Date.now():0;
    show(data,remaining<=0);
    if(remaining>0){timer=setTimeout(check,remaining);return}
    if(document.hidden){document.addEventListener('visibilitychange',check,{once:true});return}
    try{
      const response=await fetch('https://ddragon.leagueoflegends.com/realms/ru.json',{
        credentials:'omit',referrerPolicy:'no-referrer',cache:'no-cache',signal:reliability.timeout(6000)
      });
      if(!response.ok)throw Error();
      const realm=await response.json();
      const parts=typeof realm?.v==='string'&&/^(\d{1,2}\.\d{1,2})\.\d{1,3}$/.exec(realm.v);
      if(!parts||realm.l!=='ru_RU')throw Error();
      data={patch:parts[1],at:Date.now()};
      try{localStorage.setItem(key,JSON.stringify(data))}catch{}
      show(data,false);
      timer=setTimeout(check,ttl);
    }catch{timer=setTimeout(check,5*60*1000)}
  }
  check();
})();
