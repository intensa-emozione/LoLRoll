export function setup({overrides,canEditEffects,reload,publish,notify}){
document.body.insertAdjacentHTML('beforeend',`<dialog id="editor" aria-labelledby="editTitle">
  <div class="bar"><h2 id="editTitle">Редактор</h2><button id="exitEdit" data-icon="close" aria-label="Закрыть"></button></div>
  <section id="browse">
    <div class="bar"><input id="find" type="search" placeholder="Поиск по имени…" aria-label="Найти чемпиона в редакторе"><button id="add">+ Добавить</button></div>
    <p id="publicStatus" role="status">Изменения будут видны всем игрокам.</p>
    <div id="entries"></div>
    <button id="leave" type="button">Выйти из режима редактора</button>
  </section>
  <form id="form" hidden>
    <div id="identity">
      <div id="portrait"></div>
      <div>
        <label for="nickname">Имя чемпиона</label>
        <input id="nickname" maxlength="28" required autocomplete="off">
        <button type="button" id="replace" data-icon="image">Выбрать портрет</button>
        <button type="button" id="restorePhoto">Исходный портрет</button>
      </div>
    </div>
    <input type="file" id="customPic" hidden accept="image/png,image/webp,image/jpeg">
    <fieldset id="lanes"><legend>Роли</legend></fieldset>
    <fieldset><legend>Тип боя</legend>
      <label><input type="radio" name="range" value="melee" required>Ближний</label>
      <label><input type="radio" name="range" value="ranged">Дальний</label>
    </fieldset>
    <fieldset><legend>Основной урон</legend>
      <label><input type="radio" name="damage" value="AD" required>AD</label>
      <label><input type="radio" name="damage" value="AP">AP</label>
    </fieldset>
    <fieldset id="effects"><legend>Раскрытие карточки</legend>
      <label><input id="legendary" type="checkbox">Легендарная</label>
      <label>Эффект<select id="profile"><option value="ember">Пламя</option><option value="sun">Солнце</option></select></label>
      <label>Звук<select id="clip"><option value="">Обычный</option></select></label>
      <p id="effectsNote"></p>
    </fieldset>
    <div id="notice" role="alert"></div>
    <div class="bar"><button type="button" id="cancel">Назад</button><button type="button" id="restore"></button><button id="save">Опубликовать</button></div>
  </form>
</dialog>`);
$('library').insertAdjacentHTML('afterend',`<button id="config" aria-label="Редактор чемпионов" title="Редактор чемпионов" data-icon="edit"><span>Редактор</span></button>`);
for(const b of document.querySelectorAll('#config,#editor [data-icon]'))b.insertAdjacentHTML('afterbegin',icon(b.dataset.icon));
for(const [id,sound] of sounds)$('clip').add(new Option(sound.title,id));
$('effectsNote').textContent=canEditEffects
  ?'Эффект не меняет вероятность выпадения. Новые звуки добавляются в сборку сайта.'
  :'Просмотр. Для изменения редкости требуется обновление сервера.';
function effectControls(){
  $('legendary').disabled=busy||!canEditEffects;
  $('profile').disabled=$('clip').disabled=$('legendary').disabled||!$('legendary').checked;
}
$('legendary').onchange=effectControls;
const maxFile=10*1024*1024;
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
let editing, pendingPhoto, tempUrl, busy=false;
const descriptions={melee:'Ближний',ranged:'Дальний'};
const choices=labels.slice(1).map((text,i)=>'<label><input type="checkbox" name="role" value="'+(i+1)+'">'+text+'</label>');
$('lanes').insertAdjacentHTML('beforeend',choices.join(''));

function showEntries(){
  const q=normalizeName($('find').value);
  const items=champions.filter(c=>[c.id,c.name,aliases[c.id]].some(s=>s&&normalizeName(s).includes(q)));
  $('entries').innerHTML=items.map(c=>`<button class="row" data-id="${c.id}">${art(c)}
    <span>${c.name}<small>${c.roles.map(i=>labels[i]).join(' · ')} · ${descriptions[c.range]} · ${c.damage}</small></span>${icon('edit')}</button>`).join('')||'<p>Никого не нашли</p>';
}
function cleanup(){
  if(tempUrl)URL.revokeObjectURL(tempUrl);
  tempUrl=undefined;pendingPhoto=undefined;
}
function browse(){
  cleanup();
  $('form').hidden=true;$('browse').hidden=false;
  $('editTitle').textContent='Редактор';
  showEntries();
}

$('config').disabled=spinning;
$('leave').onclick=()=>location.replace('../');
$('config').onclick=async()=>{
  if(spinning)return;
  $('find').value='';browse();$('editor').showModal();$('entries').scrollTop=0;
  $('publicStatus').textContent='Получаем актуальный список…';
  lockForm(true);
  try{
    await reload();showEntries();
    $('publicStatus').textContent='Изменения будут видны всем игрокам.';
  }catch(e){$('editor').close();notify(e.message)}
  finally{lockForm(false)}
};
$('find').oninput=()=>{showEntries();$('entries').scrollTop=0};
$('exitEdit').onclick=()=>{if(!busy)$('editor').close()};
$('editor').oncancel=e=>{if(busy||!$('form').hidden){e.preventDefault();if(!busy)browse()}};
$('editor').onclose=cleanup;
$('entries').onclick=e=>{
  const id=e.target.closest('button')?.dataset.id;
  if(id)openForm(lookup.get(id));
};
$('add').onclick=()=>openForm({id:'user-'+crypto.randomUUID(),art:3,name:'',roles:[],range:'melee',damage:'AD'});
$('cancel').onclick=()=>{if(!busy)browse()};
function openForm(c){
  cleanup();
  editing=c;
  $('browse').hidden=true;$('form').hidden=false;
  $('editTitle').textContent=lookup.has(c.id)?'Изменить чемпиона':'Новый чемпион';
  const effect=effectFor(c);
  $('legendary').checked=!!effect;
  $('profile').value=effect?.profile||'ember';
  $('clip').value=effect?.audio||'';
  effectControls();
  $('nickname').value=c.name;
  $('notice').textContent='';
  $('restore').hidden=!overrides.has(c.id);
  $('restore').textContent=defaults.has(c.id)?'Сбросить':'Удалить';
  $('restorePhoto').hidden=!c.image;
  $('portrait').innerHTML=art(c);
  for(const field of $('form').querySelectorAll('[name]')){
    field.checked=field.name==='role'?c.roles.includes(+field.value):field.value===c[field.name];
  }
  $('editor').scrollTop=0;
  $('nickname').focus();
}
$('replace').onclick=()=>$('customPic').click();
function lockForm(value){
  busy=value;
  for(const b of $('editor').querySelectorAll('button,input'))b.disabled=value;
  effectControls();
}
$('customPic').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  lockForm(true);
  try{
    const blob=await thumbnail(file);
    cleanup();pendingPhoto=blob;
    tempUrl=URL.createObjectURL(blob);
    $('portrait').innerHTML=art(editing,tempUrl);
    $('restorePhoto').hidden=false;
    $('notice').textContent='';
  }catch{$('notice').textContent='Выберите исправный PNG, JPEG или WebP до 10 МБ.'}
  finally{lockForm(false)}
};
$('restorePhoto').onclick=()=>{
  cleanup();pendingPhoto=null;
  $('portrait').innerHTML=art(defaults.get(editing.id)||{id:editing.id,art:3});$('restorePhoto').hidden=true;
};

async function commit(c,photo){
  if(busy)return;
  if(c&&!confirm('Опубликовать изменения для всех игроков?'))return;
  lockForm(true);$('notice').textContent='Публикуем…';
  try{
    const encoded=photo?await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(photo);
    }):photo;
    const entry=c?{id:c.id,name:c.name,range:c.range,damage:c.damage,roles:c.roles}:null;
    if(entry&&canEditEffects){
      entry.legendary=$('legendary').checked;
      if(entry.legendary){
        entry.profile=$('profile').value;
        entry.audio=$('clip').value;
      }
    }
    await publish({id:editing.id,entry,photo:encoded});
    browse();selectSound();
    $('publicStatus').textContent='Опубликовано. Открытые страницы проверяют обновления каждые 30 секунд.';
  }catch(e){$('notice').textContent=e.message||'Ошибка публикации. Попробуйте ещё раз.'}
  finally{lockForm(false)}
}
$('restore').onclick=()=>{
  const base=defaults.get(editing.id);
  if(confirm(base?'Вернуть исходные данные и портрет для всех игроков?':'Удалить этого чемпиона для всех игроков?'))commit(null,null);
};
$('form').onsubmit=e=>{
  e.preventDefault();
  const data=new FormData($('form')), name=$('nickname').value.trim(),roles=data.getAll('role').map(Number);
  if(!validName(name)||!normalizeName(name)||!/^[\p{L}\p{N}][\p{L}\p{N} .’'–-]*$/u.test(name))return $('notice').textContent='Допустимы буквы, цифры, пробелы, дефисы, точки и апострофы.';
  if(champions.some(c=>c.id!==editing.id&&[c.name,c.id,aliases[c.id]].some(s=>s&&normalizeName(s)===normalizeName(name))))
    return $('notice').textContent='Такое имя уже занято.';
  if(!roles.length)return $('notice').textContent='Выберите хотя бы одну роль.';
  commit({...editing,name,roles,range:data.get('range'),damage:data.get('damage')},pendingPhoto);
};

}
