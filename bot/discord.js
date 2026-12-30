const botApp='1586730993048490066';
const rollSite='https://intensa-emozione.github.io/LoLRoll/';
const roleNames=['','Топ','Лес','Мид','Бот','Поддержка'];
const snowflake=value=>typeof value==='string' && /^\d{16,20}$/.test(value);
const botText=content=>({type:10,content});
const botRow=(...components)=>({type:1,components});
const noMentions={parse:[]};
const botNotice=content=>({type:4,data:{flags:64,content,allowed_mentions:noMentions}});
const outdated='Панель обновилась. Используйте её актуальные кнопки.';
async function discordInteraction(request,ctx,catalogCtx){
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
  const work=botDispatch(i,catalogCtx).catch(()=>botNotice('Не удалось обновить панель. Повторите действие.'));
  if(!ctx?.waitUntil || !i.token)return Response.json(await work);
  // Acknowledge slow storage operations before Discord's 3-second deadline.
  let timer;
  const first=await Promise.race([work,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),1750)})]);
  clearTimeout(timer);
  if(first){
    return Response.json({type:first.type,data:first.data});
  }

  const command=i.type===2;
  ctx.waitUntil(work.then(async response=>{
    const follow=!command && response.type===4;
    await botWebhook(i,follow,response.data);
  }).catch(()=>{}));
  return Response.json({type:command?5:6});
}

async function botWebhook(i,follow,data){
  const created=Number((BigInt(i.id)>>22n)+1420070400000n);
  const url='https://discord.com/api/v10/webhooks/'+botApp+'/'+encodeURIComponent(i.token);
  const body=JSON.stringify(data);
  for(let n=0;n<3;n++){
    if(Date.now()-created>890000)return false;
    if(n&&!follow&&i.guild_id&&i.channel_id){
      // A newer round or reset can win while a timed-out edit is in transit.
      const current=await env.BUCKET.get('discord/'+i.guild_id+'/'+i.channel_id);
      if(!current||(await current.json()).last!==i.id)return false;
    }
    let res;
    try{
      res=await fetch(follow?url:url+'/messages/@original',{
        method:follow?'POST':'PATCH',redirect:'error',signal:AbortSignal.timeout(4500),
        headers:{'Content-Type':'application/json'},body
      });
    }catch{if(follow)return false}
    if(res?.ok)return true;
    // Only retry ambiguous failures for idempotent edits. Never duplicate a follow-up.
    if(n===2||(res?.status!==429&&(follow||res?.status<500)))return false;
    const delay=res?.status===429?Number(res.headers.get('retry-after')??(await res.json()).retry_after):0.25*(n+1);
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

const roleMarks=['','🛡️','🌲','🔮','🏹','💠'];
const botWindow=6*3600000,shareWindow=30*60000;
const goldPick=p=>(p.champ.id==='Garen'&&p.role===1)||
  (p.champ.legendary??(p.champ.id==='user-b75eaf3c-77a7-4408-8e56-b92422fe14d5'));
const botBox=(components,gold=false)=>({type:17,accent_color:gold?0xf6c15f:0x26c8b7,components});
const botPlayer=({id})=>({id});
function botLine(pick){
  const {champ,role,id}=pick;
  const name=champ.name.replace(/[\\`*_~|<>[\]()@#\r\n]/g,' ');
  const url=rollSite+'?catalog=1&champion='+encodeURIComponent(champ.id)+'&role='+role;
  return '**<@'+id+'>** — '+roleMarks[role]+' **'+roleNames[role]+'** · **['+name+']('+url+')**'+(goldPick(pick)?' ✦':'');
}
function botPanel(r){
  const panel=(parts,gold=false)=>({flags:32768,allowed_mentions:noMentions,components:[botBox(parts,gold)]});
  if(r.closed)return panel([botText('## 🏁 Сеанс закрыт\n-# Новый сеанс — /lol')]);
  const prefix='lr:'+r.nonce+':'+r.rev+':';
  const result=r.picks.length>0;
  const title='## '+(result?'🏆 Раунд '+(r.round||1):'🎲 Состав')+
    '\n👑 Ведущий **<@'+r.players[0].id+'>**'+
    (r.voice==='lost'?'\n-# Голосовой состав недоступен · выберите друзей или играйте соло':'');
  const body=result?r.picks.map(botLine).join('\n'):
    r.players.length===1?'**Соло** · можно добавить до 4 друзей':
    '**Команда · '+r.players.length+'/5**  '+r.players.map(p=>'**<@'+p.id+'>**').join(' ');
  const selector={type:5,custom_id:prefix+'users',min_values:0,max_values:4,
    placeholder:r.voice==='auto'?'Выбрать вручную':'Добавить друзей'};
  if(r.players.length>1)selector.default_values=r.players.slice(1).map(p=>({id:p.id,type:'user'}));
  const parts=[botText(title),{type:14,divider:true,spacing:1},botText(body)];
  if(result)parts.push(botText('-# Имя чемпиона открывает карточку'));
  parts.push(botRow(selector));
  const roll={type:2,style:result?1:3,emoji:{name:'🎲'},label:result?'Крутить ещё':'Крутить',custom_id:prefix+'roll'};
  const close={type:2,style:4,label:'Закрыть',custom_id:prefix+'close'};
  if(result){
    parts.push(botRow(roll),botRow(
      {type:2,style:5,emoji:{name:'📚'},label:'Чемпионы / Контрпики',url:rollSite+'?catalog=1'},
      {type:2,style:5,emoji:{name:'👤'},label:'Профиль игрока',url:rollSite+'?profile=1'},
      {type:2,style:5,emoji:{name:'🫛'},label:'Дуо на бот',url:rollSite+'?duo=1'}
    ),botRow({...close,emoji:{name:'🛑'}}));
  }else{
    parts.push(botRow(roll,{type:2,style:5,label:'Сайт',url:rollSite},close));
  }
  return panel(parts,r.picks.some(goldPick));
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
// Suppress duplicate work only inside this isolate, after authorization. The
// conditional write still decides races across isolates and with close/reset.
const activeRolls=new Set();
// A signed invocation of the previous global command can migrate only its
// own Discord ID. Never create duplicates or overwrite another command.
async function renameRollCommand(id){
  if(!snowflake(id)||!voiceEnabled())return false;
  const url='https://discord.com/api/v10/applications/'+botApp+'/commands/'+id;
  const token=await voiceKey();
  async function command(method){
    const res=await fetch(url,{method,headers:{Authorization:'Bot '+token,'Content-Type':'application/json'},
      redirect:'error',signal:AbortSignal.timeout(4500),body:method==='PATCH'?JSON.stringify({name:'lol'}):undefined});
    if(!res.ok)return null;
    const cmd=await res.json();
    return cmd.id===id&&cmd.application_id===botApp&&cmd.type===1&&!cmd.guild_id?cmd:null;
  }
  const old=await command('GET');
  if(old?.name==='lol')return true;
  if(old?.name!=='lolroll')return false;
  return (await command('PATCH'))?.name==='lol';
}
async function botDispatch(i,ctx){
  const user=i.member.user,command=i.type===2;
  if(command&&i.data?.name==='lolroll'&&i.data.type===1){
    const ok=await renameRollCommand(i.data.id);
    return botNotice(ok?'Команда обновлена. Запустите /lol.':'Обновление команды временно недоступно.');
  }
  if(command&&i.data?.name!=='lol')return botNotice('Используйте /lol');
  const mode=command&&i.data.options?.find(option=>option.name==='mode')?.value;
  if(mode==='help')return botNotice('Команда /lol открывает панель в этом канале. '+
    'Ведущий может играть соло, собрать команду из голосового канала или выбрать до четырёх друзей вручную. '+
    'Нажмите «Крутить», чтобы раздать чемпионов и роли. '+
    'Если панель удалили, ведущий может создать новую командой /lol mode:reset.');
  const key='discord/'+i.guild_id+'/'+i.channel_id;
  const obj=await env.BUCKET.get(key);
  let r=obj?await obj.json():null;
  const active=r?.edition===169&&Date.now()-r.updated<botWindow;
  const oldShare=r?.share;
  const now=Date.now();

  if(command){
    if(r?.closed&&r.nonce===i.id)return botNotice(outdated);
    if(active&&r.nonce===i.id)return r.rev===0?{type:4,data:botPanel(r)}:botNotice(outdated);
    if(active&&!(r.players[0].id===user.id&&mode==='reset')){
      return botNotice('Уже открыто · '+(r.message?'https://discord.com/channels/'+i.guild_id+'/'+i.channel_id+'/'+r.message:
        'Панель выше в этом канале. Если её удалили, ведущий может вызвать /lol mode:reset.'));
    }
    r={edition:169,nonce:i.id,rev:0,players:[botPlayer(user)],picks:[]};
    if(voiceEnabled()){
      const people=await voiceRoster(i);
      if(people)r.players=people;
      r.voice=people?'auto':'lost';
    }
  }else{
    if(!active)return botNotice('Откройте свежую панель через /lol.');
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
    if(op==='close'){
      // A conditional tombstone releases this channel without racing a new session.
      r={closed:true,nonce:r.nonce,rev:r.rev};
    }else if(op==='users'){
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
      if(activeRolls.has(prefix))return botNotice('Раздача уже идёт.');
      activeRolls.add(prefix);
      try{
        const previous=r.picks.length?r.picks:r.previous||[];
        if(r.voice==='auto'||!r.voice&&voiceEnabled()){
          const people=voiceEnabled()?await voiceRoster(i):null;
          if(!people)return botNotice('Не удалось обновить состав. Подождите несколько секунд или выберите игроков вручную. Для соло выберите только себя.');
          r.players=people;
          r.voice='auto';
        }else if(r.voice==='lost')r.voice='manual';
        const picks=botDeal(r.players,await rosterMap(ctx),previous);
        if(!picks)return botNotice('Недостаточно разных чемпионов и ролей.');
        delete r.previous;
        // The text panel never needs portraits, sounds, stats or other card metadata.
        r.picks=picks.map(({id,role,champ})=>({id,role,champ:{id:champ.id,name:champ.name,legendary:champ.legendary}}));
        r.share=crypto.randomUUID().replaceAll('-','');
        const snapshot={expires:Date.now()+shareWindow,picks:picks.map(p=>({id:p.champ.id,role:p.role}))};
        await env.BUCKET.put('discord-result/'+r.share,JSON.stringify(snapshot));
        r.round=(r.round||0)+1;
        return await savePanel();
      }finally{activeRolls.delete(prefix)}
    }else return botNotice(outdated);
  }
  return savePanel();
  async function savePanel(){
    if(!command)r.rev++;
    r.updated=Date.now();r.last=i.id;
    const saved=await env.BUCKET.put(key,JSON.stringify(r),{onlyIf:obj?{etagMatches:obj.etag}:{etagDoesNotMatch:'*'}});
    if(!saved){
      if(r.share&&oldShare!==r.share)await env.BUCKET.delete('discord-result/'+r.share);
      return botNotice(outdated);
    }
    if(oldShare&&oldShare!==r.share)await env.BUCKET.delete('discord-result/'+oldShare).catch(()=>{});
    return {type:command?4:7,data:botPanel(r)};
  }
}
