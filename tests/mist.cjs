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
      page.on('request',req=>{if(/\/(mist|water-mask)/.test(req.url()))assets.push(req.url())});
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
            return [x('::before'),x('::after'),new DOMMatrix(getComputedStyle(el.querySelector('.haze')).transform).m41];
          };
          const start=positions(2000),end=positions(3000);
          return {sizes,n:flows.length,speed:end.map((x,i)=>x-start[i]),fixed:getComputedStyle(el.parentElement).position,
            embedded:images.every(url=>url.includes('data:image/webp')),overflow:document.documentElement.scrollWidth>innerWidth};
        });
        assert.equal(metrics.n,3);
        assert.equal(metrics.fixed,'fixed');
        assert.equal(metrics.overflow,false);
        assert.equal(metrics.embedded,entry==='LolRoll.html');
        assert.deepEqual(metrics.sizes,[width>height?836:316,768]);
        assert(metrics.speed[2]>0&&metrics.speed[0]>metrics.speed[2]&&metrics.speed[1]>metrics.speed[0]);
        const water=page.locator('#sky .waterfall');
        if(width>height){
          await water.waitFor({state:'visible'});
          const geometry=await water.evaluate(async el=>{
            const image=new Image();
            image.src=getComputedStyle(el).maskImage.slice(5,-2);
            await image.decode();
            const r=el.getBoundingClientRect();
            const unit=Math.max(innerWidth/1672,innerHeight/941);
            return [image.width===el.width,image.height===el.height,
              Math.abs(r.x-(innerWidth/2-676*unit))<1,Math.abs(r.y-(innerHeight/2-82.5*unit))<1];
          });
          assert(geometry.every(Boolean));
          await page.waitForFunction(()=>{
            const c=document.querySelector('.waterfall'),ctx=c.getContext('2d');
            return [30,180,285].every(y=>ctx.getImageData(0,y,144,72).data.some(v=>v>0));
          });
          const first=await water.evaluate(el=>el.toDataURL());
          await page.waitForFunction(prev=>document.querySelector('.waterfall').toDataURL()!==prev,first);
        }else assert.equal(await water.isVisible(),false);
      }
      await page.setViewportSize({width:1280,height:800});
      await page.locator('.waterfall').waitFor({state:'visible'});
      await toggle.click();
      assert.equal(await page.locator('.waterfall').isVisible(),false);
      assert.equal(await fog.isVisible(),false);
      assert.equal(await fog.evaluate(el=>el.getAnimations({subtree:true}).length),0);
      assert.deepEqual(errors,[]);
      console.log('PASS',entry);
      await page.close();
    }
  }finally{await browser.close()}
})();
