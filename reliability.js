'use strict';
// Bounded browser retries/cache coordination for public data only. No account IDs or credentials.
const reliability=(()=>{
  function read(key,max=1024*1024){
    try{
      const value=localStorage.getItem(key);
      if(value&&value.length<=max)return JSON.parse(value);
    }catch{}
  }
  function write(key,value){
    try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}
  }
  function timeout(ms){
    if(typeof AbortSignal.timeout==='function')return AbortSignal.timeout(ms);
    const controller=new AbortController();
    setTimeout(()=>controller.abort(new DOMException('Timeout','TimeoutError')),ms);
    return controller.signal;
  }
  function any(signals){
    if(typeof AbortSignal.any==='function')return AbortSignal.any(signals);
    const controller=new AbortController();
    const listeners=new Map();
    function abort(signal){
      for(const [source,listener] of listeners)source.removeEventListener('abort',listener);
      listeners.clear();
      controller.abort(signal.reason);
    }
    for(const signal of signals){
      if(signal.aborted){abort(signal);break}
      const listener=()=>abort(signal);
      listeners.set(signal,listener);
      signal.addEventListener('abort',listener,{once:true});
    }
    return controller.signal;
  }
  function responseError(response,message='Сервис временно недоступен.',now=Date.now()){
    const header=response.headers.get('Retry-After');
    const retry=header&&(/^[0-9]+$/.test(header)?now+Number(header)*1000:Date.parse(header));
    return Object.assign(Error(message),{status:response.status,retryAt:Number.isFinite(retry)&&retry>now?retry:0});
  }
  function retryAt(error,attempt,base=30000,max=900000,now=Date.now(),random=Math.random){
    const delay=Math.min(max,Math.max(base,error?.status===429?60000:0)*2**Math.min(10,Math.max(0,attempt-1)));
    // A longer Retry-After always takes precedence over the local capped backoff.
    return Math.max(now+delay+Math.floor(delay*0.15*random()),error?.retryAt||0);
  }
  function comparePatch(a,b){
    const parts=value=>typeof value==='string'&&/^\d{1,3}\.\d{1,3}(?:\.\d{1,3})?$/.test(value)?value.split('.').slice(0,2).map(Number):null;
    const x=parts(a),y=parts(b);
    return x&&y?Math.sign(x[0]-y[0]||x[1]-y[1]):null;
  }
  let realmPatch='';
  function noteRealm(patch){
    if(comparePatch(patch,patch)===null||realmPatch===patch)return;
    realmPatch=patch;
    document.dispatchEvent(new Event('lolroll:realm'));
  }
  function newerPatch(candidate,reference){
    return comparePatch(candidate,reference)===1;
  }
  // Web Locks provides atomic same-origin coordination on supported browsers.
  // LocalStorage lease is a bounded best-effort fallback; storage-disabled tabs stay independent.
  async function exclusive(name,fn){
    let entered=false;
    if(globalThis.navigator?.locks){
      try{
        return await navigator.locks.request(name,{ifAvailable:true},async lock=>{
          if(!lock)return false;
          entered=true;await fn();return true;
        });
      }catch(error){if(entered)throw error}
    }
    const key=name+':lease',now=Date.now(),old=read(key,2000);
    if(Number.isFinite(old?.until)&&old.until>now&&old.until<=now+30000)return false;
    const token=String(Math.random())+':'+now;
    const stored=write(key,{token,until:now+25000});
    if(stored&&read(key,2000)?.token!==token)return false;
    try{await fn();return true}
    finally{if(stored&&read(key,2000)?.token===token)try{localStorage.removeItem(key)}catch{}}
  }
  const timerDelay=deadline=>Math.max(0,Math.min(2147483647,deadline-Date.now()));
  return {read,write,timeout,any,responseError,retryAt,comparePatch,newerPatch,noteRealm,get realmPatch(){return realmPatch},exclusive,timerDelay};
})();
if(typeof module==='object'&&module.exports)module.exports=reliability;
