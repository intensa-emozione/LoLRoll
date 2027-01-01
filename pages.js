'use strict';
// A single document keeps the roulette, sound settings and roster alive across pages.
const pages=(()=>{
  const nav={profile:'hub',patch:'patchOpen',catalog:'stats',roulette:'solo',duo:'duo',sales:'discounts'};
  const offline=location.protocol==='file:';
  const owner=document.body.classList.contains('ownerPage');
  const start=owner?'roulette':'menu';
  const originalTitle=document.title;
  const screens=new Map();
  const main=document.querySelector('main');
  const snapshot=new URLSearchParams(location.search).has('result');
  let active,sequence=0,waiting=false;

  function register(name,element,enter,leave){
    element.hidden=true;
    if(!element.isConnected)main.before(element);
    screens.set(name,{element,enter,leave});
  }
  function route(){
    if(offline)return ['catalog','roulette'].find(key=>location.hash==='#'+key)||start;
    const q=new URLSearchParams(location.search);
    if(q.get('catalog')==='1')return 'catalog';
    if(location.hash)return start;
    return ['profile','duo','patch','sales','roulette'].find(k=>q.get(k)==='1')||
      (q.get('draft')==='1'?'catalog':start);
  }
  function address(name){
    const url=new URL(location.href);
    url.hash='';
    if(offline){
      if(name!=='menu')url.hash=name;
      return url;
    }
    for(const key of [...Object.keys(nav),'draft','champion','role'])url.searchParams.delete(key);
    if(name!=='menu')url.searchParams.set(name,'1');
    return url;
  }
  function render(name,focus){
    const old=screens.get(active);
    if(old){
      old.leave();
      old.element.hidden=true;
    }
    active=name;
    document.body.dataset.page=name;
    document.body.classList.toggle('landing',name==='menu');
    main.hidden=name!=='roulette';
    for(const [key,id] of Object.entries(nav)){
      $(id).hidden=key===name||(offline&&['profile','sales','patch'].includes(key));
    }
    document.title=name==='menu'?originalTitle:$(nav[name]).textContent.trim()+' · LoLRoll';
    const page=screens.get(name);
    if(page){
      page.element.hidden=false;
      page.element.scrollTop=0;
      page.enter();
    }
    window.scrollTo(0,0);
    if(focus&&!focus.hidden)focus.focus({preventScroll:true});
    else if(name==='roulette')$('spin').focus({preventScroll:true});
    else if(name==='patch'||name==='sales')page.element.querySelector('.pageBack').focus({preventScroll:true});
  }
  async function navigate(name,mode='push',focus){
    const ticket=++sequence;
    if(name==='profile'||name==='sales'){
      try{
        await import('./player.js?v=1160');
      }catch{
        if(ticket!==sequence)return;
        if(mode!=='push'){
          history.replaceState(null,'',address(start));
          render(start);
        }
        sharedRoster.notify('Не удалось открыть раздел. Проверьте соединение.');
        return;
      }
    }
    if(ticket!==sequence)return;
    if(spinning||document.querySelector('dialog[open]')){
      if(mode==='restore')waiting=true;
      return;
    }
    if(mode==='push')history.pushState({fromPage:active},'',address(name));
    if(mode==='replace')history.replaceState(null,'',address(name));
    render(name,focus);
  }
  function back(){
    if(history.state?.fromPage)history.back();
    else navigate(start,'replace',$(nav[active]));
  }
  if(!snapshot){
    for(const [name,id] of Object.entries(nav)){
      $(id).onclick=()=>navigate(name);
    }
    $('home').onclick=()=>navigate('menu','push',$(nav[active]));
    for(const id of ['amount','past','spin','config']){
      $(id)?.addEventListener('click',()=>sequence++);
    }
    document.addEventListener('click',e=>{
      if(e.target.closest('.pageBack'))back();
    });
    document.addEventListener('keydown',e=>{
      if(e.key!=='Escape'||e.defaultPrevented||e.isComposing||document.querySelector('dialog[open]'))return;
      if(e.target.type==='search'&&e.target.value)return;
      if(screens.has(active)){
        e.preventDefault();
        back();
      }
    });
    function restore(){
      if(spinning||document.querySelector('dialog[open]')){
        waiting=true;
        return;
      }
      waiting=false;
      const name=route();
      if(!offline&&name==='catalog'&&new URLSearchParams(location.search).has('draft')){
        const url=new URL(location.href);
        url.searchParams.delete('draft');
        url.searchParams.set('catalog','1');
        history.replaceState(history.state,'',url);
      }
      navigate(name,'restore',active&&$(nav[active]));
    }
    window.addEventListener('popstate',restore);
    document.addEventListener('close',()=>{if(waiting)restore()},true);
    document.addEventListener('DOMContentLoaded',()=>{if(!sequence)restore()});
  }
  return {register,resume(){if(waiting)restore()}};
})();
