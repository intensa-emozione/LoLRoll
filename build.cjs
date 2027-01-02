// Run with Node.js to rebuild the offline edition.
const fs = require('node:fs');
const read = path => fs.readFileSync(path, 'utf8').trim();
const data = (file,mime) => 'data:'+mime+';base64,'+fs.readFileSync('assets/'+file).toString('base64');
const css = read('style.css')
  .replace(/^@font-face\{[^}]*url\(https?:[^}]*\}/gm,'')
  .replaceAll('assets/mark.svg',data('mark.svg','image/svg+xml'))
  .replace('assets/relics.png',data('relics.png','image/png'))
  .replace('assets/relics2.png',data('relics2.png','image/png'))
  .replace(/assets\/(?:water-mask|valley-portrait|mist(?:-mask(?:-portrait)?)?)\.webp(?:\?v=1175)?/g,file=>data(file.slice(7).split('?')[0],'image/webp'))
  .replace('assets/valley.webp?v=1122',data('valley.webp','image/webp'))
  .replace('assets/cormorant-sc.woff2',data('cormorant-sc.woff2','font/woff2'))
  .replace('assets/almendra-sc.ttf',data('almendra-sc.ttf','font/ttf'))
  .replace('assets/spectral.woff2',data('spectral.woff2','font/woff2'));
const pictures = Object.fromEntries(fs.readdirSync('assets/champions').map(file=>[
  file.split('.')[0],data('champions/'+file,file.endsWith('.png')?'image/png':'image/jpeg')
]));
const bundle = `<script>window.bundled={};window.rollIntro='${data('audio/start.wav','audio/wav')}';
// Materialize a portrait only when a visible card needs it.
for(const [id,url] of Object.entries(${JSON.stringify(pictures)})){
  Object.defineProperty(window.bundled,id,{enumerable:true,configurable:true,get(){
    const [header,encoded]=url.split(',');
    const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(encoded):Uint8Array.from(atob(encoded),ch=>ch.charCodeAt(0));
    const value=URL.createObjectURL(new Blob([bytes],{type:header.slice(5,-7)}));
    Object.defineProperty(window.bundled,id,{enumerable:true,value});
    return value;
  }});
}
</script>`;
const html = read('index.html')
  .replaceAll('assets/sorcery-rune.png',data('sorcery-rune.png','image/png'))
  .replace(/<link rel="(?:preload|preconnect)"[^>]*>/g,'')
  .replaceAll('assets/mark.svg',data('mark.svg','image/svg+xml'))
  .replace(/<link rel="stylesheet" href="style.css[^"]*">/,()=>'<style>'+css+'</style>')
  .replace(/<script defer src="[^"]+"><\/script>/g,'')
  .replace('</body>',()=>bundle+['reliability.js','roster.js','effects.js','matchups.js','app.js','pages.js','viewport.js','panels.js']
    .map(file=>'<script>\n'+read(file)+'\n</script>').join('\n')+'\n</body>');
fs.writeFileSync('LolRoll.html',html.replace('</head>',()=>'<!--\n'+read('assets/OFL.txt')+'\n'+read('assets/cormorant-license.txt')+'\n'+read('assets/almendra-sc-license.txt')+'\n'+'\n-->\n</head>'));
