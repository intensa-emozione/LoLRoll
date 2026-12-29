const {randomUUID,createHash}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
module.exports=function isolatedWorker(workerDir,snapshot,checkKey,clock=Date,publicKey,voice){
  const files=new Map();
  const env={DISCORD_PUBLIC_KEY:publicKey,OWNER_DIGEST:createHash('sha256').update(checkKey).digest('hex'),BUCKET:{
    async get(key){return files.get(key)},
    async put(key,value,{onlyIf}={}){
      const current=files.get(key);
      if(onlyIf&&(onlyIf.etagMatches!==current?.etag||onlyIf.etagDoesNotMatch==='*'&&current))return null;
      const item={body:value,etag:randomUUID(),json:async()=>JSON.parse(value)};
      files.set(key,item);return item;
    },
    async delete(key){files.delete(key)}
  }};
  if(voice)Object.assign(env,{DISCORD_BOT_TOKEN:true,DISCORD_UNWRAP_KEY:true});
  env.BUCKET.put('changes.json',JSON.stringify(snapshot));
  const read=name=>fs.readFileSync(path.join(workerDir,name),'utf8');
  const source=read('worker.mjs').replace(/^import .*cloudflare:workers.*$/m,'')
    .replace('export default {','const worker={');
  return new Function('env','Date','voice',source+'\nconst BASE='+read('base.json')+';\n'+read('rooms.js')+'\n'+(fs.existsSync(path.join(workerDir,'discord.js'))?read('discord.js'):'')+'\nif(voice)voiceRoster=voice;if(typeof botWebhook===\'function\')worker.webhook=botWebhook;return worker;')(env,clock,voice);
}

module.exports.wave=function wave(samples){
  const b=Buffer.alloc(44+samples*2);
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
  b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);
  b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);
  return b;
};
