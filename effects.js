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
function effectFor(c){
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
  source.buffer=buffer;source.connect(context.destination);
  source.onended=()=>{if(playing===source)playing=null};
  playing=source;source.start();return true;
}

// One transparent canvas per active scene, capped at CSS pixel resolution.
function camera(scene){
  const canvas=document.createElement('canvas');
  canvas.className='trails';canvas.setAttribute('aria-hidden','true');
  scene.append(canvas);
  const ctx=canvas.getContext('2d');
  function resize(){
    canvas.width=Math.min(1800,scene.clientWidth);
    canvas.height=Math.min(850,scene.clientHeight);
  }
  resize();
  const observer=new ResizeObserver(resize);observer.observe(scene);
  return {
    frame({speed,position}){
      scene.style.setProperty('--speed',speed.toFixed(3));
      scene.style.setProperty('--distance',position.toFixed(4));
      if(!ctx)return;
      const w=canvas.width,h=canvas.height;
      ctx.clearRect(0,0,w,h);
      if(speed<.04)return;
      ctx.globalAlpha=speed*.96;
      for(let i=0;i<(w<620?54:114);i++){
        const angle=i*2.39996,dx=Math.cos(angle)*w*.67,dy=Math.sin(angle)*h*.72;
        const u=(i*.618+position*(5+i%6))%1;
        const r=.21+u*.88,len=(.04+.18*(i%7)/6)*speed;
        const x=w/2+dx*r,y=h/2+dy*r;
        const g=ctx.createLinearGradient(x,y,x+dx*len,y+dy*len);
        const color=i%4?'94,245,255':'255,211,122';
        g.addColorStop(0,'rgba('+color+',0)');
        g.addColorStop(.88,'rgba('+color+','+(.91*Math.sin(Math.PI*u))+')');
        g.addColorStop(1,'rgba('+color+',0)');
        ctx.strokeStyle=g;ctx.lineWidth=.6+i%3*.55;
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+dx*len,y+dy*len);ctx.stroke();
      }
    },
    close(){observer.disconnect();canvas.remove();scene.style.removeProperty('--speed');scene.style.removeProperty('--distance')}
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

let introBuffer, introSource, introTicket=0;
function prepareIntro(){
  if(!prefs.sound||!context||introBuffer)return;
  const ctx=context;
  introBuffer=fetch(window.rollIntro||(adminPage?'../':'')+'assets/audio/start.wav',{signal:AbortSignal.timeout(4500)})
    .then(r=>{if(!r.ok)throw Error();return r.arrayBuffer()})
    .then(bytes=>ctx.decodeAudioData(bytes)).catch(()=>{introBuffer=null});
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
  const source=ctx.createBufferSource(),gain=ctx.createGain();
  gain.gain.value=.36;
  source.buffer=buffer;source.connect(gain);gain.connect(ctx.destination);
  source.onended=()=>{if(introSource===source)introSource=null};
  introSource=source;source.start(0,elapsed);
}
