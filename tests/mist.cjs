const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
(async()=>{
  const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{channel:'chrome'});
  try{
    for(const entry of ['index.html','intensa-emozione/index.html','LolRoll.html']){
      const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1366,height:768}});
      const errors=[],assets=[];
      page.on('pageerror',err=>errors.push(err.message));
      page.on('request',req=>{if(req.url().includes('/mist'))assets.push(req.url())});
      await page.route('https://**/*',r=>r.abort());
      await page.goto(pathToFileURL(path.resolve(entry)).href);
      const fog=page.locator('#sky .mist'),toggle=page.locator('#motion');
      await toggle.waitFor();
      assert.equal(await toggle.getAttribute('aria-pressed'),'false');
      assert.equal(await fog.count(),1);
      assert.equal(await fog.isVisible(),false);
      assert.deepEqual(assets,[]);
      await toggle.click();
      for(const [width,height] of [[1366,768],[390,844]]){
        await page.setViewportSize({width,height});
        const metrics=await fog.evaluate(async el=>{
          const mask=getComputedStyle(el).maskImage;
          const images=[mask,getComputedStyle(el,'::before').backgroundImage];
          const sizes=await Promise.all(images.map(async url=>{
            const img=new Image();
            img.src=url.slice(5,-2);
            await img.decode();
            return img.naturalWidth;
          }));
          const flows=el.getAnimations({subtree:true}).filter(a=>a.animationName==='mistFlow');
          const x=p=>new DOMMatrix(getComputedStyle(el,p).transform).m41;
          const positions=t=>{
            for(const a of flows){a.pause();a.currentTime=t}
            return [x('::before'),x('::after')];
          };
          const start=positions(2000),end=positions(3000);
          return {sizes,n:flows.length,speed:end.map((x,i)=>x-start[i]),fixed:getComputedStyle(el.parentElement).position,
            embedded:images.every(url=>url.includes('data:image/webp')),overflow:document.documentElement.scrollWidth>innerWidth};
        });
        assert.equal(metrics.n,2);
        assert.equal(metrics.fixed,'fixed');
        assert.equal(metrics.overflow,false);
        assert.equal(metrics.embedded,entry==='LolRoll.html');
        assert.deepEqual(metrics.sizes,[width>height?836:316,768]);
        assert(metrics.speed[0]>0&&metrics.speed[1]>metrics.speed[0]);
      }
      await toggle.click();
      assert.equal(await fog.isVisible(),false);
      assert.equal(await fog.evaluate(el=>el.getAnimations({subtree:true}).length),0);
      assert.deepEqual(errors,[]);
      console.log('PASS',entry);
      await page.close();
    }
  }finally{await browser.close()}
})();
