// Run from the project root after replacing a valley background. Only the waterfall needs a runtime canvas.
const {chromium}=require('playwright');
const {readFileSync,writeFileSync}=require('node:fs');

async function bake({source,water}){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
  if(source){
    const img=new Image();
    img.src=source;
    await img.decode();
    if(water){
      // A small cutout in source coordinates, including the two spray plumes.
      canvas.width=144;canvas.height=392;
      ctx.drawImage(img,-160,-388);
      const mask=ctx.getImageData(0,0,144,392),p=mask.data;
      for(let i=0;i<p.length;i+=4){
        const x=i/4%144,y=Math.floor(i/576);
        const center=y<157?57+y*.093:77+(y-157)*.065;
        const radius=y<157?29:27+Math.max(0,y-232)*.37;
        const edge=smooth((radius-Math.abs(x-center))/10)*smooth((y-10)/13)*smooth((381-y)/47);
        const waterLight=smooth((p[i+1]-35)/79)*smooth((p[i+2]-p[i]-19)/37);
        p[i]=p[i+1]=p[i+2]=255;
        p[i+3]=Math.round(255*edge*waterLight);
      }
      ctx.putImageData(mask,0,0);
      return canvas.toDataURL('image/webp').split(',')[1];
    }
    const ridge=[[0,400],[348,383],[401,385],[459,336],[542,399],[616,396],[702,349],
      [771,408],[850,410],[943,431],[1015,426],[1073,410],[1160,427],[1242,444],[1280,427],[1370,444],[1672,444]];
    function horizon(x){
      const k=ridge.findIndex(([end])=>end>=x);
      const [x0,y0]=ridge[k-1],[x1,y1]=ridge[k];
      return y0+(y1-y0)*(x-x0)/(x1-x0);
    }
    canvas.width=img.width/2;canvas.height=Math.round(img.height/2);
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const field=ctx.getImageData(0,0,canvas.width,canvas.height),pixels=field.data;
    for(let i=0;i<pixels.length;i+=4){
      const x=(i/4%canvas.width+.5)/canvas.width,y=(Math.floor(i/4/canvas.width)+.5)/canvas.height;
      const u=(x-.5)*img.width/1672+.5;
      // Follow each ridge in the original 1672 x 941 landscape. The portrait
      // image is a centered crop. Cool light separates mist from trees and flags.
      const px=1672*u,py=941*y;
      const light=Math.min(pixels[i+1],pixels[i+2],(pixels[i+1]-pixels[i])*2.4);
      const inside=smooth((px-350)/45)*smooth((1370-px)/46);
      const far=inside*smooth((py-horizon(px))/32)*smooth((light-32)/93);
      const slopes=inside*smooth((py-427)/85)*smooth((light-25)/80);
      const left=smooth((180-px)/36)*smooth((py-472)/100);
      const base=smooth((px-148)/60)*smooth((py-593)/109);
      const right=smooth((px-1250)/100)*smooth((py-492)/95);
      const sides=Math.max(left,base,right)*smooth((light-34)/100);
      const mask=Math.max(far*.86,slopes*.87,sides*.9,smooth((light-53)/112)*inside*smooth((py-412)/125))
        *smooth((914-py)/106);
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
      writeFileSync('assets/'+name+'.webp',await page.evaluate(bake,{source}),'base64');
      if(suffix==='')writeFileSync('assets/water-mask.webp',await page.evaluate(bake,{source,water:true}),'base64');
    }
  }finally{await browser.close()}
})();
