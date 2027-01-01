'use strict';
(()=>{
  const viewport=window.visualViewport;
  if(!viewport||!matchMedia('(pointer: coarse)').matches)return;

  const root=document.documentElement;
  const textField='input:not([type=button],[type=checkbox],[type=file],[type=radio],[type=range],[type=reset],[type=submit]),textarea';
  let frame=0,previousHeight=0,checkFocus=false;

  function update(){
    frame=0;
    // Keyboard and browser chrome can resize only the visual viewport.
    // Leave intentional zooming to the browser.
    const height=Math.floor(viewport.height);
    const cropped=Math.abs(viewport.scale-1)<.02&&window.innerHeight-height>=60;
    if(!cropped){
      if(root.classList.contains('keyboardViewport')){
        root.classList.remove('keyboardViewport');
        root.style.removeProperty('--dialog-visible-height');
        root.style.removeProperty('--dialog-visible-top');
      }
    }else{
      const top=Math.max(0,Math.round(viewport.offsetTop));
      root.style.setProperty('--dialog-visible-height',height+'px');
      root.style.setProperty('--dialog-visible-top',top+'px');
      root.classList.add('keyboardViewport');
      const active=document.activeElement;
      if((checkFocus||height!==previousHeight)&&active?.matches(textField)&&active.closest('dialog[open],.sectionPage')){
        const rect=active.getBoundingClientRect();
        if(rect.top<top+8||rect.bottom>top+height-8){
          if(active.closest('.sectionPage'))window.scrollBy(0,rect.top-top-height/3);
          else active.scrollIntoView({block:'nearest',inline:'nearest'});
        }
      }
    }
    previousHeight=height;
    checkFocus=false;
  }
  function schedule(){
    if(!frame)frame=requestAnimationFrame(update);
  }

  viewport.addEventListener('resize',schedule);
  viewport.addEventListener('scroll',schedule);
  window.addEventListener('resize',schedule);
  window.addEventListener('pageshow',schedule);
  document.addEventListener('focusin',()=>{checkFocus=true;schedule()});
  schedule();
})();
