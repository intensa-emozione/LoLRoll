'use strict';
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
$('config').onclick=()=>{
  $('find').value='';browse();$('editor').showModal();$('entries').scrollTop=0;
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
  $('nickname').value=c.name;
  $('notice').textContent='';
  $('restore').hidden=!lookup.has(c.id);
  $('restore').textContent=defaults.has(c.id)?'Сбросить':'Удалить';
  $('restorePhoto').hidden=!portraits.has(c.id);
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
  for(const b of $('editor').querySelectorAll('button'))b.disabled=value;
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
  $('portrait').innerHTML=art(editing,basePortrait(editing));$('restorePhoto').hidden=true;
};
function saveRoster(){
  champions.sort((a,b)=>a.name.localeCompare(b.name,'ru'));
  const changes=champions.filter(c=>JSON.stringify(c)!==JSON.stringify(defaults.get(c.id)));
  try{localStorage.setItem('lolroll-edits',JSON.stringify(changes))}
  catch{alert('Браузер не сохранил правки. Они действуют до закрытия страницы.')}
  refreshPool();persist();preview();selectSound();browse();
}
async function commit(c,photo){
  if(busy)return;
  if(importing){$('notice').textContent='Дождитесь окончания загрузки портретов.';return}
  lockForm(true);
  try{
    if(photo!==undefined){
      const saved=await saveImages(new Map([[editing.id,photo]]));
      if(!saved)alert('Изменение портрета действует до закрытия страницы.');
    }
    const id=editing.id;
    if(c){
      if(!lookup.has(id)){champions.push(c);lookup.set(id,c)}
      else Object.assign(editing,c);
    }else{
      champions.splice(champions.indexOf(editing),1);
      lookup.delete(id);excluded.delete(id);
      prefs.history=prefs.history.filter(row=>row.id!==id);
    }
    saveRoster();
  }finally{lockForm(false)}
}
$('restore').onclick=()=>{
  const base=defaults.get(editing.id);
  if(confirm(base?'Вернуть исходные данные и портрет?':'Удалить чемпиона и его результаты из истории?'))commit(base,null);
};
$('form').onsubmit=e=>{
  e.preventDefault();
  const data=new FormData($('form')), name=$('nickname').value.trim(),roles=data.getAll('role').map(Number);
  if(!validName(name)||!normalizeName(name))return $('notice').textContent='Укажите имя без символов <, > и &.';
  if(champions.some(c=>c.id!==editing.id&&[c.name,c.id,aliases[c.id]].some(s=>s&&normalizeName(s)===normalizeName(name))))
    return $('notice').textContent='Такое имя уже занято.';
  if(!roles.length)return $('notice').textContent='Выберите хотя бы одну роль.';
  commit({...editing,name,roles,range:data.get('range'),damage:data.get('damage')},pendingPhoto);
};
