const botApp='1586730993048490066';
const rollSite='https://intensa-emozione.github.io/LoLRoll/';
const roleNames=['','Топ','Лес','Мид','Бот','Поддержка'];
const snowflake=value=>typeof value==='string' && /^\d{16,20}$/.test(value);
const botText=content=>({type:10,content});
const botRow=(...components)=>({type:1,components});
const noMentions={parse:[]};
const botNotice=content=>({type:4,data:{flags:64,content,allowed_mentions:noMentions}});
const outdated='Панель обновилась. Используйте её актуальные кнопки.';
async function discordInteraction(request,ctx){
  if(request.method!=='POST')return new Response(null,{status:405});
  const key=env.DISCORD_PUBLIC_KEY;
  const stamp=request.headers.get('x-signature-timestamp');
  const signature=request.headers.get('x-signature-ed25519');
  const reject=()=>new Response(null,{status:401});
  if(!/^[a-f0-9]{64}$/i.test(key||'') || !/^\d{10}$/.test(stamp||'') ||
     Math.abs(Date.now()/1000-Number(stamp))>180 || !/^[a-f0-9]{128}$/i.test(signature||''))return reject();
  if(Number(request.headers.get('content-length'))>131072)return reject();
  const raw=await request.text();
  if(raw.length>131072)return reject();
  const bytes=hex=>Uint8Array.from(hex.match(/../g),n=>parseInt(n,16));
  const publicKey=await crypto.subtle.importKey('raw',bytes(key),'Ed25519',false,['verify']);
  if(!await crypto.subtle.verify('Ed25519',publicKey,bytes(signature),new TextEncoder().encode(stamp+raw)))return reject();
  let i;try{i=JSON.parse(raw)}catch{return reject()}
  if(!i)return reject();
  if((i.type!==1||i.application_id)&&i.application_id!==botApp)return reject();
  if(i.type===1)return Response.json({type:1});
  if(![2,3,5].includes(i.type)||!snowflake(i.id)||!snowflake(i.member?.user?.id)||
     !snowflake(i.guild_id)||!snowflake(i.channel_id)||i.member.user.bot)return reject();
  const asyncEdit=!!(ctx?.waitUntil&&i.token);
  const work=botDispatch(i,asyncEdit).catch(()=>botNotice('Не удалось обновить панель. Повторите действие.'));
  if(!ctx?.waitUntil || !i.token)return Response.json(await work);
  // Acknowledge slow storage operations before Discord's 3-second deadline.
  let timer;
  const first=await Promise.race([work,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),1750)})]);
  clearTimeout(timer);
  if(first){
    if(first.finish)ctx.waitUntil(first.finish().catch(()=>{}));
    return Response.json({type:first.type,data:first.data});
  }

  const command=i.type===2;
  ctx.waitUntil(work.then(async response=>{
    const follow=!command && response.type===4;
    const sent=await botWebhook(i,follow,response.data);
    if(sent&&response.finish)await response.finish();
  }).catch(()=>{}));
  return Response.json({type:command?5:6});
}

async function botWebhook(i,follow,data){
  const created=Number((BigInt(i.id)>>22n)+1420070400000n);
  for(let n=0;n<3;n++){
    if(Date.now()-created>890000)return false;
    const url='https://discord.com/api/v10/webhooks/'+botApp+'/'+encodeURIComponent(i.token);
    const res=await fetch(follow?url:url+'/messages/@original',{
      method:follow?'POST':'PATCH',redirect:'error',signal:AbortSignal.timeout(4500),
      headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
    });
    if(res.status!==429)return res.ok;
    const delay=Number(res.headers.get('retry-after')??(await res.json()).retry_after);
    if(!Number.isFinite(delay)||delay<0||delay>8)return false;
    await new Promise(resolve=>setTimeout(resolve,delay*1000+100));
  }
  return false;
}


// Voice membership only. Never connect to a voice server or subscribe to messages.
const voiceEnabled=()=>!!(env.DISCORD_BOT_TOKEN&&env.DISCORD_UNWRAP_KEY);
async function voiceKey(){
  const raw=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
  const key=await crypto.subtle.importKey('pkcs8',raw(env.DISCORD_UNWRAP_KEY),
    {name:'RSA-OAEP',hash:'SHA-256'},false,['decrypt']);
  return new TextDecoder().decode(await crypto.subtle.decrypt({name:'RSA-OAEP'},key,raw(env.DISCORD_BOT_TOKEN)));
}
async function voiceBudget(){
  const key='gateway/identify-window',now=Date.now();
  const entry=await env.BUCKET.get(key);
  const recent=entry?(await entry.json()).filter(t=>t>now-86400000):[];
  if(recent.length>=60)return false;
  const delay=(recent.at(-1)||0)+6500-now;
  if(delay>6500)return false;
  if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay));
  return !!await env.BUCKET.put(key,JSON.stringify([...recent,Date.now()]),{onlyIf:entry?
    {etagMatches:entry.etag}:{etagDoesNotMatch:'*'}});
}
function voiceTeam(guild,host){
  const states=guild.voice_states;
  if(guild.unavailable||!Array.isArray(states))return null;
  const me=states.find(s=>s.user_id===host.id);
  if(!me)return [botPlayer(host)];
  if(!snowflake(me.channel_id))return null;
  const players=[botPlayer(host)];
  for(const s of states){
    if(s.channel_id!==me.channel_id||players.some(p=>p.id===s.user_id))continue;
    const u=s.member?.user||guild.members?.find(m=>m.user?.id===s.user_id)?.user;
    if(!u||!snowflake(u.id)||u.id!==s.user_id)return null;
    if(!u.bot)players.push(botPlayer(u));
    if(players.length>5)return null;
  }
  return players;
}
async function voiceRoster(i){
  let socket,timer;
  try{
    if(!await voiceBudget())return null;
    const token=await voiceKey();
    const meta=await fetch('https://discord.com/api/v10/gateway/bot',{
      headers:{Authorization:'Bot '+token},redirect:'error',signal:AbortSignal.timeout(2500)
    });
    if(!meta.ok)return null;
    const {session_start_limit:limit,shards}=await meta.json();
    if(!(limit?.remaining>100)||shards!==1)return null;
    const response=await fetch('https://gateway.discord.gg/?v=10&encoding=json',{
      headers:{Upgrade:'websocket'},redirect:'error',signal:AbortSignal.timeout(3000)
    });
    socket=response.webSocket;
    if(!socket)return null;
    return await new Promise(resolve=>{
      let started=false,ready=false,done=false;
      const finish=value=>{done=true;resolve(value)};
      timer=setTimeout(()=>finish(null),5500);
      socket.addEventListener('close',()=>finish(null));
      socket.addEventListener('error',()=>finish(null));
      socket.addEventListener('message',e=>{
        if(done)return;
        try{
          const {op,t,d}=JSON.parse(e.data);
          if(op===10&&!started){
            if(!(d?.heartbeat_interval>6000))return finish(null);
            started=true;
            socket.send(JSON.stringify({op:2,d:{token,intents:129,
              properties:{os:'linux',browser:'OlegovRoll',device:'OlegovRoll'}}}));
          }else if(op===7||op===9)return finish(null);
          else if(op===1)socket.send(JSON.stringify({op:1,d:null}));
          else if(op===0&&t==='READY'){
            if(d.user?.id!==botApp||!d.guilds?.some(g=>g.id===i.guild_id))return finish(null);
            ready=true;
          }else if(ready&&op===0&&t==='GUILD_CREATE'&&d.id===i.guild_id)
            finish(voiceTeam(d,i.member.user));
        }catch{finish(null)}
      });
      socket.accept();
    });
  }catch{return null}
  finally{clearTimeout(timer);try{socket?.close(1000)}catch{}}
}

const botTitle="OlegovRoll'sBizzare";
const botOrigin='https://lolroll-roster-intensa.flutedaria128.chatgpt.site/';
const lanesBot=['','top','jungle','mid','adc','support'];
const laneIcon=['','🛡️','🌿','🔮','🏹','💠'];
const botWindow=6*3600000,shareWindow=30*60000;
const goldPick=p=>(p.champ.id==='Garen'&&p.role===1)||
  (p.champ.legendary??(p.champ.id==='user-b75eaf3c-77a7-4408-8e56-b92422fe14d5'));
const botBox=(components,gold=false)=>({type:17,accent_color:gold?0xf6c15f:0x26c8b7,components});
const botMedia=(url,description)=>({type:12,items:[{media:{url},description}]});
const divide=()=>({type:14,spacing:1});
function botPlayer(user){
  const avatar=/^(a_)?[0-9a-f]{32}$/.test(user.avatar)?user.avatar:null;
  return {id:user.id,avatar};
}
function botAvatar(p){
  return p.avatar?'https://cdn.discordapp.com/avatars/'+p.id+'/'+p.avatar+'.png?size=128':
    'https://cdn.discordapp.com/embed/avatars/'+((BigInt(p.id)>>22n)%6n)+'.png';
}
function botPanel(r,spinning=false){
  const prefix='lr:'+r.nonce+':'+r.rev+':';
  const link=(name,label,url)=>botRow({type:2,style:5,emoji:{name},label,url});
  const n=r.players.length;
  const title='## '+botTitle+'\n-# '+(r.voice==='lost'?'Выбор состава':n===1?'Соло':'Команда · '+n+' / 5')+'   •   Ведущий <@'+r.players[0].id+'>'+
    (r.voice==='lost'?'\nГолосовой состав недоступен. Выберите друзей или крутите соло.':
     r.voice==='auto'?'\n-# Состав по голосовому каналу · выбор друзей переключает на ручной режим.':
     r.voice==='manual'?'\n-# Ручной выбор · очистите список для соло.':'');
  const cards=[];
  const controls=[];
  const result=r.picks.length&&!spinning;
  if(spinning){
    cards.push(botBox([botText(title),botMedia(rollSite+'assets/discord/spin.gif','Вращение рулетки')]));
  }else{
    if(!result){
      const team=r.players.map((p,j)=>({type:9,components:[botText('**0'+(j+1)+'**  ·  <@'+p.id+'>')],
        accessory:{type:11,media:{url:botAvatar(p)},description:'Аватар игрока'}}));
      cards.push(botBox([botText(title),divide(),...team]));
    }else{
      cards.push(botText(title+'\n-# Ссылка на результат действует до 30 минут или до смены состава либо раунда.'));
      for(const pick of r.picks){
        const {id,champ:c,role}=pick;
        const gold=goldPick(pick);
        const pic=c.image?botOrigin+c.image:c.riotPortrait?'https://ddragon.leagueoflegends.com/cdn/img/champion/loading/'+c.id+'_0.jpg?v='+c.riotPatch:c.picture?rollSite+'assets/champions/'+c.id+(c.id==='Fiddlesticks'?'.png':'.jpg'):null;
        const content=[botText('### '+(gold?'✦ ':'')+c.name+'  ·  '+laneIcon[role]+' '+roleNames[role]+'\n<@'+id+'>'+(gold?'  ·  **Легендарный**':''))];
        if(pic)content.push(botMedia(pic,c.name+' · '+roleNames[role]));
        if(!c.id.startsWith('user-')){
          const slug=c.id==='MonkeyKing'?'wukong':c.id.toLowerCase();
          content.push(link('📊','OP.GG','https://op.gg/lol/champions/'+slug+'/build/'+lanesBot[role]));
        }
        cards.push(botBox(content,gold));
      }
    }
    const selector={type:5,custom_id:prefix+'users',min_values:0,max_values:4,
      placeholder:'Друзья · до 4 человек'};
    if(n>1)selector.default_values=r.players.slice(1).map(p=>({id:p.id,type:'user'}));
    controls.push(botRow(selector),divide());
  }
  controls.push(botRow({type:2,style:1,emoji:{name:result?'🔄':'🎲'},label:result?'Крутить ещё':'Крутить',
    custom_id:prefix+(spinning?'reveal':'roll')}));
  controls.push(link('🌐','Открыть сайт',rollSite+(result?'?result='+r.share:'')));
  cards.push(botBox(controls));
  return {flags:32768,allowed_mentions:noMentions,components:cards};
}
async function botSnapshot(request){
  const id=new URL(request.url).searchParams.get('id');
  if(!/^[a-f0-9]{32}$/.test(id||''))return reply({},404);
  const object=await env.BUCKET.get('discord-result/'+id);
  if(!object)return reply({},404);
  const data=await object.json();
  if(data.expires<=Date.now()){
    await env.BUCKET.delete('discord-result/'+id);
    return reply({},410);
  }
  return reply(data);
}
function botDeal(players,roster,previous){
  const rules=standardRules(),pool=available(roster,rules);
  const fresh=pool.filter(c=>!previous.some(p=>p.champ.id===c.id));
  const picks=assign(players,rules,fresh)||assign(players,rules,pool);
  if(!picks)return null;
  // A small custom pool may require reusing a champion. Permute the seats first.
  for(const p of picks){
    const repeat=(id,c)=>previous.some(old=>old.id===id&&old.champ.id===c.id);
    if(!repeat(p.id,p.champ))continue;
    const q=picks.find(q=>q!==p&&!repeat(p.id,q.champ)&&!repeat(q.id,p.champ));
    if(q)[p.id,q.id]=[q.id,p.id];
  }
  return players.map(({id})=>picks.find(p=>p.id===id));
}
async function botDispatch(i,animate){
  const user=i.member.user,command=i.type===2;
  if(command&&i.data?.name!=='lolroll')return botNotice('Используйте /lolroll');
  const key='discord/'+i.guild_id+'/'+i.channel_id;
  const obj=await env.BUCKET.get(key);
  let r=obj?await obj.json():null;
  const active=r?.edition===169&&Date.now()-r.updated<botWindow;
  const oldShare=r?.share;
  const now=Date.now();
  let spin=false;
  if(command){
    if(active&&r.nonce===i.id)return r.rev===0?{type:4,data:botPanel(r)}:botNotice(outdated);
    if(active&&!(r.players[0].id===user.id&&i.data.options?.[0]?.value==='reset')){
      return botNotice('Уже открыто · '+(r.message?'https://discord.com/channels/'+i.guild_id+'/'+i.channel_id+'/'+r.message:
        'Панель выше в этом канале. Если её удалили, ведущий может вызвать /lolroll mode:reset.'));
    }
    r={edition:169,nonce:i.id,rev:0,players:[botPlayer(user)],picks:[]};
    if(voiceEnabled()){
      const people=await voiceRoster(i);
      if(people)r.players=people;
      r.voice=people?'auto':'lost';
    }
  }else{
    if(!active)return botNotice('Откройте свежую панель через /lolroll.');
    const msg=i.message,binding=msg?.interaction_metadata?.id||msg?.interaction?.id;
    if(i.type!==3||!snowflake(msg?.id)||msg.channel_id!==i.channel_id||msg.author?.id!==botApp||
       (r.message?msg.id!==r.message:binding!==r.nonce))return botNotice(outdated);
    if(r.players[0].id!==user.id)return botNotice('Раундом управляет ведущий.');
    const prefix='lr:'+r.nonce+':'+r.rev+':';
    if(typeof i.data?.custom_id!=='string'||!i.data.custom_id.startsWith(prefix)||r.last===i.id)return botNotice(outdated);
    const op=i.data.custom_id.slice(prefix.length);
    if(op==='reveal'){
      if(!r.picks.length||now-r.updated<3200)return botNotice('Рулетка ещё вращается.');
      return {type:7,data:botPanel(r)};
    }
    r.message=msg.id;
    if(op==='users'){
      const {values=[],resolved}=i.data;
      if(!Array.isArray(values)||values.length>4)return botNotice('Выберите до четырёх друзей.');
      const ids=[...new Set(values)].filter(id=>id!==user.id);
      if(ids.some(id=>!snowflake(id)||resolved?.users?.[id]?.id!==id||resolved.users[id].bot||!resolved.members?.[id]))
        return botNotice('Выберите участников этого сервера без ботов.');
      if(r.picks.length)r.previous=r.picks.map(p=>({id:p.id,champ:{id:p.champ.id}}));
      r.voice='manual';
      r.players=[botPlayer(user),...ids.map(id=>botPlayer(resolved.users[id]))];
      r.picks=[];delete r.share;
    }else if(op==='roll'){
      const previous=r.picks.length?r.picks:r.previous||[];
      if(voiceEnabled()&&(!r.voice||r.voice==='auto')){
        const people=await voiceRoster(i);
        if(!people)return botNotice('Не удалось обновить состав. Подождите несколько секунд или выберите игроков вручную. Для соло выберите только себя.');
        r.players=people;
        r.voice='auto';
      }else if(r.voice==='lost')r.voice='manual';
      const picks=botDeal(r.players,await rosterMap(),previous);
      if(!picks)return botNotice('Недостаточно разных чемпионов и ролей.');
      delete r.previous;
      r.picks=picks;
      r.share=crypto.randomUUID().replaceAll('-','');
      const snapshot={expires:now+shareWindow,picks:picks.map(p=>({id:p.champ.id,role:p.role}))};
      await env.BUCKET.put('discord-result/'+r.share,JSON.stringify(snapshot));
      spin=animate;
    }else return botNotice(outdated);
    r.rev++;
  }
  r.updated=Date.now();r.last=i.id;
  const saved=await env.BUCKET.put(key,JSON.stringify(r),{onlyIf:obj?{etagMatches:obj.etag}:{etagDoesNotMatch:'*'}});
  if(!saved){
    if(r.share&&oldShare!==r.share)await env.BUCKET.delete('discord-result/'+r.share);
    return botNotice(outdated);
  }
  if(oldShare&&oldShare!==r.share)await env.BUCKET.delete('discord-result/'+oldShare).catch(()=>{});
  return {type:command?4:7,data:botPanel(r,spin),...(spin?{finish:async()=>{
    await new Promise(resolve=>setTimeout(resolve,3000));
    const live=await env.BUCKET.get(key);
    if(live?.etag===saved.etag)await botWebhook(i,false,botPanel(r));
  }}:{})};
}
