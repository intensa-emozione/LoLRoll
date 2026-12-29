'use strict';
// A single clock for the rail, the room reels, the camera and the trails.
const spinMs=8200;
function travel(t){
  if(t<=0)return {position:0,speed:0};
  if(t>=1)return {position:1,speed:0};
  const ramp=.22, brake=.57, distance=1-(ramp+brake)/2;
  const area=(time,len)=>(time-len*Math.sin(Math.PI*time/len)/Math.PI)/2;
  const velocity=x=>(1-Math.cos(Math.PI*x))/2;
  if(t<ramp)return {position:area(t,ramp)/distance,speed:velocity(t/ramp)};
  if(t>1-brake)return {position:1-area(1-t,brake)/distance,speed:velocity((1-t)/brake)};
  return {position:(t-ramp/2)/distance,speed:1};
}

// Snapshot fields are selectors, never URLs. v2 snapshots have no effect fields.
const sounds=new Map([
  ['patokin',{file:'legendary.mp3',bytes:211112,title:'Легендарный звук'}]
]);
const presets=new Map([
  ['user-b75eaf3c-77a7-4408-8e56-b92422fe14d5',{legendary:true,profile:'ember',audio:'patokin'}]
]);
const validClip=path=>typeof path==='string'&&/^sound\/[a-f0-9-]{36}\.wav$/.test(path);
function effectFor(c,role){
  if(c.id==='Garen'&&role===1)return {legendary:true,profile:'ember',sparks:1,audio:''};
  const settings=typeof c.legendary==='boolean'?c:presets.get(c.id);
  if(!settings?.legendary)return null;
  const custom=settings.audio==='custom'&&validClip(settings.sound);
  return {legendary:true,profile:['sun','aurora'].includes(settings.profile)?settings.profile:'ember',
    sparks:[0,1,2].includes(settings.sparks)?settings.sparks:1,
    audio:custom?'custom':sounds.has(settings.audio)?settings.audio:'',
    sound:custom?settings.sound:undefined};
}
const buffers=new Map();
let playing;
function stopClip(){
  if(playing){playing.stop();playing=null}
}
function prepareClip(effect){
  if(!effect?.audio||!prefs.sound||!context)return;
  const custom=effect.audio==='custom',name=custom?effect.sound:effect.audio;
  if(buffers.has(name))return buffers.get(name).ready;
  const asset=sounds.get(name);
  if(custom){
    if(!validClip(name)||typeof sharedRoster==='undefined')return;
  }else if(!asset||!/^[-a-z0-9]+\.mp3$/.test(asset.file)||asset.bytes>1024*1024)return;
  const ctx=context,limit=custom?576044:asset.bytes;
  const url=custom?sharedRoster.api+'/'+name:(adminPage?'../':'')+'assets/audio/'+asset.file;
  if(buffers.size>=12)buffers.delete(buffers.keys().next().value);
  const record={};buffers.set(name,record);
  record.ready=fetch(url,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(6000)})
    .then(async res=>{
      if(!res.ok||Number(res.headers.get('Content-Length'))>limit)throw Error();
      const bytes=await res.arrayBuffer(),head=new Uint8Array(bytes);
      if(custom){
        if(res.headers.get('Content-Type')?.split(';')[0]!=='audio/wav'||bytes.byteLength>limit||
          String.fromCharCode(...head.slice(0,4))!=='RIFF'||String.fromCharCode(...head.slice(8,12))!=='WAVE')throw Error();
      }else if(bytes.byteLength!==asset.bytes||
        !(String.fromCharCode(...head.slice(0,3))==='ID3'||(head[0]===255&&(head[1]&224)===224)))throw Error();
      const buffer=await ctx.decodeAudioData(bytes);
      if(buffer.duration<=0||buffer.duration>12)throw Error();
      record.buffer=buffer;
    }).catch(()=>buffers.delete(name));
  return record.ready;
}
function playClip(effect){
  if(!prefs.sound||!context||!effect?.audio)return false;
  const buffer=buffers.get(effect.audio==='custom'?effect.sound:effect.audio)?.buffer;
  if(!buffer)return false;
  stopClip();
  const source=context.createBufferSource();
  source.buffer=buffer;source.connect(mix());
  source.onended=()=>{if(playing===source)playing=null};
  playing=source;source.start();return true;
}

// One transparent canvas per active scene, capped at CSS pixel resolution.
function camera(scene){
  const canvas=document.createElement('canvas');
  canvas.className='trails';canvas.setAttribute('aria-hidden','true');
  scene.append(canvas);
  const ctx=canvas.getContext('2d');
  let rays=[],lastSpeed,painted=false;
  function resize(){
    const w=Math.min(1800,scene.clientWidth),h=Math.min(850,scene.clientHeight);
    if(!ctx||(rays.length&&w===canvas.width&&h===canvas.height))return;
    if(w!==canvas.width)canvas.width=w;
    if(h!==canvas.height)canvas.height=h;
    // Keep the gradients in local coordinates; translation, length and
    // intensity change each frame, but the palette and ray directions don't.
    rays=Array.from({length:w<620?54:114},(_,i)=>{
      const angle=i*2.39996,dx=Math.cos(angle)*w*.67,dy=Math.sin(angle)*h*.72;
      const length=.04+.18*(i%7)/6,x=dx*length,y=dy*length;
      const gradient=ctx.createLinearGradient(0,0,x,y);
      const color=i%4?'94,245,255':'255,211,122';
      gradient.addColorStop(0,'rgba('+color+',0)');
      gradient.addColorStop(.88,'rgb('+color+')');
      gradient.addColorStop(1,'rgba('+color+',0)');
      return {dx,dy,x,y,gradient,width:.6+i%3*.55};
    });
  }
  resize();
  const observer=new ResizeObserver(resize);observer.observe(scene);
  return {
    frame({speed,position}){
      const level=speed.toFixed(3);
      if(level!==lastSpeed){scene.style.setProperty('--speed',level);lastSpeed=level}
      if(!ctx||(!painted&&speed<.04))return;
      const w=canvas.width,h=canvas.height;
      ctx.resetTransform();
      ctx.clearRect(0,0,w,h);
      painted=speed>=.04;
      if(!painted)return;
      for(let i=0;i<rays.length;i++){
        const {dx,dy,x,y,gradient,width}=rays[i];
        const u=(i*.618+position*(5+i%6))%1;
        const r=.21+u*.88;
        ctx.setTransform(speed,0,0,speed,w/2+dx*r,h/2+dy*r);
        ctx.globalAlpha=speed*.96*.91*Math.sin(Math.PI*u);
        ctx.strokeStyle=gradient;ctx.lineWidth=width/speed;
        ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(x,y);ctx.stroke();
      }
    },
    close(){observer.disconnect();canvas.remove();scene.style.removeProperty('--speed')}
  };
}
function burst(target,effect){
  if(!motionEnabled())return;
  const count=effect?([0,48,72][effect.sparks]??48):20;
  const radius=Math.min(270,target.clientHeight*.78);
  for(let i=0;i<count;i++){
    const spark=document.createElement('i'),angle=i*2.39996;
    spark.className='spark';
    spark.style.color=pick(effect?.profile==='aurora'?['#59ffe0','#abaaff','#eed8ff']:effect?['#ffad38','#fff6b8','#ff6b20']:['#7dfaf0','#ffe29c']);
    target.append(spark);
    const x=Math.cos(angle)*radius,y=Math.sin(angle)*radius*.84;
    const move=k=>'translate('+x*k+'px,'+y*k+'px) rotate('+angle+'rad)';
    spark.animate([{opacity:0,transform:move(.19)},{opacity:1,offset:.24,transform:move(.52)},
      {opacity:0,transform:move(.73+Math.random()*.55)}],
      {duration:(effect?1000:550)+Math.random()*550,easing:'ease-out'}).onfinish=()=>spark.remove();
  }
}

// Shared result accent, behind the reels. Animate only transform and opacity.
function fireworks(scene){
  if(!motionEnabled()||document.hidden)return;
  scene.querySelector('.fireworks')?.remove();
  const layer=document.createElement('div');
  layer.className='fireworks';layer.setAttribute('aria-hidden','true');
  scene.append(layer);
  const narrow=innerWidth<620;
  for(let side=0;side<2;side++){
    const bloom=document.createElement('div');
    bloom.className='bloom';
    layer.append(bloom);
    const delay=side*210;
    bloom.animate([{transform:'scale(.1)',opacity:0},{opacity:.78,offset:.12},
      {transform:'scale(1.6)',opacity:0}],{delay,duration:740,fill:'both',easing:'ease-out'});
    const n=narrow?13:19;
    for(let i=0;i<n;i++){
      const ray=document.createElement('span');
      ray.className='ray';
      ray.style.color=(side+i)%3?'#ffe19a':'#63ffeb';
      ray.style.left=side?'82%':'18%';
      ray.style.top=side?'18%':'8%';
      layer.append(ray);
      const a=i*2.39996+side,reach=(.56+.44*(i%4)/3)*Math.min(134,innerWidth*.14);
      const fly=(t,y,k)=>'translate3d('+Math.cos(a)*reach*t+'px,'+
        (Math.sin(a)*reach*t+y)+'px,0) rotate('+a+'rad) scaleX('+k+')';
      ray.animate([{transform:fly(0,0,.2),opacity:0},
        {transform:fly(.35,0,1.3),opacity:1,offset:.14},
        {transform:fly(.84,6,.6),opacity:.86,offset:.55},
        {transform:fly(1,26,.1),opacity:0}],
        {delay:delay+i%3*15,duration:920+i%5*60,fill:'both',easing:'ease-out'});
    }
  }
  setTimeout(()=>layer.remove(),1450);
}
// A quiet filtered crackle in the existing Web Audio finish chord.
let sparkleBuffer,sparkleSource;
function stopSparkle(){
  if(sparkleSource){sparkleSource.stop();sparkleSource=null}
}
function sparkleSound(){
  if(!prefs.sound||!context||context.state!=='running'||document.hidden)return;
  stopSparkle();
  if(!sparkleBuffer){
    const rate=24000;
    sparkleBuffer=context.createBuffer(1,rate,rate);
    const wave=sparkleBuffer.getChannelData(0);
    for(let i=0;i<20;i++){
      const start=i?Math.floor((.08+.81*Math.random())*rate):0;
      const length=i?760:2900;
      const level=i ? .12*(1-start/rate):.55;
      let low=0;
      for(let j=0;j<length;j++){
        low+=(Math.random()*2-1-low)*(i ? .55 : .18);
        wave[start+j]+=low*level*Math.min(1,j/30)*(1-j/length)**4;
      }
    }
  }
  const src=context.createBufferSource(),gain=context.createGain();
  src.buffer=sparkleBuffer;gain.gain.value=.22;
  src.connect(gain);gain.connect(mix());
  src.onended=()=>{if(sparkleSource===src)sparkleSource=null};
  sparkleSource=src;src.start();
}

let introBuffer, introSource, introTicket=0;
function prepareIntro(){
  if(!prefs.sound||!context||introBuffer)return;
  const ctx=context;
  const path=(adminPage?'../':'')+'assets/audio/start.';
  async function decode(url){
    const r=await fetch(url,{priority:'high',signal:AbortSignal.timeout(4500)});
    if(!r.ok)throw Error();
    return ctx.decodeAudioData(await r.arrayBuffer());
  }
  // Both sources have identical PCM. Keep WAV for offline and legacy decoders.
  introBuffer=(window.rollIntro?decode(window.rollIntro):decode(path+'flac').catch(error=>{
    if(!prefs.sound||ctx!==context||error.name==='TimeoutError')throw error;
    return decode(path+'wav?v=167');
  })).catch(()=>{introBuffer=null});
}
function stopIntro(){
  introTicket++;
  if(introSource){introSource.stop();introSource=null}
}
async function startIntro(offset=0){
  stopIntro();
  if(!prefs.sound||!context||offset>.9)return;
  prepareIntro();
  const ticket=introTicket,ctx=context,at=performance.now();
  const buffer=await introBuffer;
  const elapsed=offset+(performance.now()-at)/1000;
  if(!buffer||ctx!==context||ctx.state!=='running'||ticket!==introTicket||elapsed>.9)return;
  // The intro file already includes the volume adjustment and fade.
  const source=ctx.createBufferSource();
  source.buffer=buffer;source.connect(mix());
  source.onended=()=>{if(introSource===source)introSource=null};
  introSource=source;source.start(0,elapsed,Math.min(buffer.duration,spinMs/1000)-elapsed);
}
