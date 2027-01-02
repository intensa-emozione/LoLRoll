// Run from the project root after replacing a valley background. No runtime canvas.
const {chromium}=require('playwright');
const {readFileSync,writeFileSync}=require('node:fs');

async function bake(source){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
  if(source){
    const img=new Image();
    img.src=source;
    await img.decode();
    canvas.width=img.width/2;canvas.height=Math.round(img.height/2);
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const field=ctx.getImageData(0,0,canvas.width,canvas.height),pixels=field.data;
    for(let i=0;i<pixels.length;i+=4){
      const x=(i/4%canvas.width+.5)/canvas.width,y=(Math.floor(i/4/canvas.width)+.5)/canvas.height;
      const u=(x-.5)*img.width/1672+.5;
      // The blue-green light in the ravines falls off sharply along the ridgelines.
      // Keep dark silhouettes, gold details, sky, flags and waterfall stationary.
      const light=Math.min(pixels[i+1],pixels[i+2],(pixels[i+1]-pixels[i])*2.4);
      const inner=smooth((u-.198)/.08)*smooth((.845-u)/.12);
      const floor=.432+.089*Math.abs(u-.57);
      const mask=inner*smooth((y-floor)/.13)*smooth((.967-y)/.155)*smooth((light-53)/112);
      pixels[i]=pixels[i+1]=pixels[i+2]=255;
      pixels[i+3]=Math.round(31*mask)*8;
    }
    ctx.putImageData(field,0,0);
  }else{
    // Tileable fractal density with two displaced coordinates for curling edges.
    const w=canvas.width=768,h=canvas.height=448;
    const field=ctx.createImageData(w,h),pixels=field.data;
    let seed=1704;
    const table=Float32Array.from({length:65536},()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2147483648-1));
    function noise(x,y,n){
      const a=Math.floor(x),b=Math.floor(y),tx=smooth(x-a),ty=smooth(y-b);
      const v=(dx,dy)=>table[((b+dy)&255)*256+((a+dx)&(n-1))];
      return (v(0,0)*(1-tx)+v(1,0)*tx)*(1-ty)+(v(0,1)*(1-tx)+v(1,1)*tx)*ty;
    }
    function cloud(x,y){
      let sum=0;
      for(let n=4,k=.64;n<=256;n*=2,k*=.56)sum+=k*noise(x*n,y*n,n);
      return sum;
    }
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const x=i/w,y=j/h*1.52;
      const a=cloud(x,y),b=cloud(x+.37,y+5);
      const density=cloud(x+.082*b,y+.123*a+14)+.3*a;
      const edge=smooth(j/(h*.18))*smooth((h-j-1)/(h*.2));
      const k=(j*w+i)*4;
      const rgb=density>0?[131,226,229]:[2,34,62];
      pixels.set(rgb,k);
      pixels[k+3]=4*Math.round(edge*Math.min(1,Math.abs(density)*1.32)*(density>0?24:27));
    }
    ctx.putImageData(field,0,0);
  }
  return canvas.toDataURL('image/webp',.88).split(',')[1];
}
(async()=>{
  const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{channel:'chrome'});
  try{
    const page=await browser.newPage();
    for(const suffix of ['', '-portrait',null]){
      const source=suffix===null?null:'data:image/webp;base64,'+readFileSync('assets/valley'+suffix+'.webp','base64');
      const name=suffix===null?'mist':'mist-mask'+suffix;
      writeFileSync('assets/'+name+'.webp',await page.evaluate(bake,source),'base64');
    }
  }finally{await browser.close()}
})();
