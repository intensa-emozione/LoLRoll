'use strict';
const aliases={MonkeyKing:'Wukong',Nunu:'Nunu and Willump',Renata:'Renata Glasc'};
const normalizeName=name=>name.toLowerCase().replaceAll('ё','е').replace(/[^a-zа-я0-9]/g,'');
function identify(name){
  const filename=name.split(/[\\/]/).pop();
  if(!/\.(jpe?g|png|webp)$/i.test(filename)||filename.startsWith('.'))return;
  const key=normalizeName(filename.replace(/(_\d+(_.*)?)?\.[^.]+$/,''));
  return champions.find(c=>[c.id,c.name,aliases[c.id]].some(n=>n&&normalizeName(n)===key))?.id;
}
const ready=new Promise(resolve=>{
  try{
    const open=indexedDB.open('rift-roll',1);
    open.onerror=open.onblocked=()=>resolve();
    open.onupgradeneeded=()=>open.result.createObjectStore('pictures');
    open.onsuccess=()=>{
      database=open.result;
      const cursor=database.transaction('pictures').objectStore('pictures').openCursor();
      cursor.onerror=()=>resolve();
      cursor.onsuccess=()=>{
        const record=cursor.result;
        if(!record){
          redraw();
          if($('panel').open&&!$('catalog').hidden)renderList();
          resolve();
          return;
        }
        if(lookup.has(record.key)&&record.value instanceof Blob){
          portraits.set(record.key,URL.createObjectURL(record.value));
        }
        record.continue();
      };
    };
  }catch{resolve()}
});
function showStatus(message){
  $('feedback').textContent=message;
  if($('panel').open&&!$('catalog').hidden)$('uploads').open=true;
}
async function saveImages(images){
  await ready;
  for(const [id,file] of images){
    const old=portraits.get(id);
    if(old)URL.revokeObjectURL(old);
    if(file)portraits.set(id,URL.createObjectURL(file));else portraits.delete(id);
  }
  redraw();
  if($('panel').open&&!$('catalog').hidden)renderList();
  const saved=await new Promise(resolve=>{
    try{
      const t=database.transaction('pictures','readwrite');
      t.oncomplete=()=>resolve(true);
      t.onabort=()=>resolve(false);
      const store=t.objectStore('pictures');
      for(const [id,file] of images){
        if(file)store.put(file,id);else store.delete(id);
      }
    }catch{resolve(false)}
  });
  if(!saved)showStatus('Не удалось сохранить изменения. Они действуют до закрытия страницы.');
  else if(images.size===1&&images.values().next().value===null)$('feedback').textContent='';
  return saved;
}
const maxFile=10*1024*1024, maxBatch=200*1024*1024;
async function thumbnail(blob){
  if(!blob.size||blob.size>maxFile)throw Error();
  const bytes=new Uint8Array(await blob.slice(0,12).arrayBuffer());
  const head=String.fromCharCode(...bytes);
  if(!head.startsWith('\x89PNG')&&!head.startsWith('\xff\xd8\xff')&&head.slice(8,12)!=='WEBP')throw Error();
  const image=await createImageBitmap(blob);
  try{
    const scale=Math.min(1,768/Math.max(image.width,image.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.width*scale));
    canvas.height=Math.max(1,Math.round(image.height*scale));
    const ctx=canvas.getContext('2d');
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(),'image/webp',.93));
  }finally{image.close()}
}
let importing=false;
async function importFiles(files,singleId){
  if(importing||!files.length)return;
  importing=true;
  $('pickFolder').disabled=$('pickFiles').disabled=true;
  const images=new Map();
  let skipped=0, size=0;
  async function add(id,file){
    if(!id||images.has(id)||file.size>maxFile||size+file.size>maxBatch){skipped++;return}
    size+=file.size;
    try{images.set(id,await thumbnail(file))}catch{skipped++}
    if(!singleId)showStatus('Обработано портретов — '+images.size);
  }
  try{
    if(!singleId)showStatus('Проверяем файлы…');
    for(const file of files){
      if(!singleId&&/\.zip$/i.test(file.name)){
        if(file.size>maxBatch){skipped++;continue}
        try{
          let sum=size;
          const entries=fflate.unzipSync(new Uint8Array(await file.arrayBuffer()),{
            filter:entry=>{
              if(entry.name.endsWith('/'))return false;
              if(!identify(entry.name)||entry.originalSize>maxFile||sum+entry.originalSize>maxBatch){
                skipped++;return false;
              }
              sum+=entry.originalSize;
              return true;
            }
          });
          for(const [name,bytes] of Object.entries(entries))await add(identify(name),new Blob([bytes]));
        }catch{skipped++}
      }else await add(singleId||identify(file.name),file);
    }
    if(!images.size){
      showStatus(singleId?'Не удалось открыть портрет. Выберите PNG, JPEG или WebP до 10 МБ.':'Подходящих портретов нет. Проверьте имена, формат и размер файлов.');
    }else if(await saveImages(images)){
      if(!singleId||$('uploads').open)showStatus('Загружено — '+images.size+'. Пропущено — '+skipped+'.');
    }
  }finally{
    importing=false;
    $('pickFolder').disabled=$('pickFiles').disabled=false;
  }
}
$('pickFolder').hidden=!('webkitdirectory' in $('folder'));
$('pickFolder').onclick=()=>$('folder').click();
$('pickFiles').onclick=()=>$('batch').click();
for(const key of ['photo','folder','batch']){
  $(key).onchange=e=>{
    const files=Array.from(e.target.files);
    e.target.value='';
    importFiles(files,key==='photo'?photoId:null);
  };
}
