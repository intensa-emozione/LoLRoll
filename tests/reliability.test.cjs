const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const r=require('../reliability.js');

test('backoff and Retry-After support seconds, HTTP dates and bounded exponential growth',()=>{
  const now=1700000000000;
  const response=(status,header)=>({status,headers:{get:()=>header}});
  const error=r.responseError(response(429,'120'),'quota',now);
  assert.equal(error.retryAt,now+120000);
  assert.equal(r.retryAt(error,1,30000,900000,now,()=>0),now+120000);
  const longer=r.responseError(response(503,new Date(now+7200000).toUTCString()),'busy',now);
  assert.equal(r.retryAt(longer,30,30000,900000,now,()=>0),now+7200000);
  assert.equal(r.retryAt(new Error(),30,30000,900000,now,()=>0),now+900000);
  assert.equal(r.responseError(response(429,'bad'),'quota',now).retryAt,0);
});
test('patch comparison uses numeric versions rather than lexical strings',()=>{
  assert.equal(r.comparePatch('17.1.1','16.24'),1);
  assert.equal(r.comparePatch('17.10','17.9'),1);
  assert.equal(r.comparePatch('17.1','17.1.1'),0);
  assert.equal(r.comparePatch('garbage','17.1'),null);
});
test('fallback abort-signal composition and timeout work without native helpers',async()=>{
  const originalAny=AbortSignal.any,originalTimeout=AbortSignal.timeout;
  try{
    AbortSignal.any=undefined;AbortSignal.timeout=undefined;
    const controller=new AbortController(),signal=r.any([controller.signal,r.timeout(20)]);
    assert.equal(signal.aborted,false);
    controller.abort('closed');assert.equal(signal.reason,'closed');
    await new Promise(resolve=>setTimeout(resolve,30));
    const timeout=r.timeout(5);
    await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(timeout.aborted,true);assert.equal(timeout.reason.name,'TimeoutError');
  }finally{AbortSignal.any=originalAny;AbortSignal.timeout=originalTimeout}
});
test('storage lease fallback coalesces overlapping readers and releases after completion',async()=>{
  const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  function instance(){
    const context={module:{exports:{}},localStorage:storage,navigator:{},AbortController,AbortSignal,DOMException,setTimeout,clearTimeout,Date,Math};
    vm.runInNewContext(fs.readFileSync(require.resolve('../reliability.js'),'utf8'),context);
    return context.module.exports;
  }
  const a=instance(),b=instance();let release,entered=0;
  const hold=new Promise(resolve=>{release=resolve});
  const first=a.exclusive('test',async()=>{entered++;await hold});
  assert.equal(await b.exclusive('test',()=>{entered++}),false);
  release();assert.equal(await first,true);
  assert.equal(await b.exclusive('test',()=>{entered++}),true);
  assert.equal(entered,2);
});
