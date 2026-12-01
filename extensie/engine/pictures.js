function formatOf(file){
 const ext=file.name.split('.').at(-1).toLowerCase();
 if(['png','jpg','jpeg','webp','bmp','gif','svg'].includes(ext))return 'image';
 if(['pdf','docx','pptx','txt'].includes(ext))return ext;
 if(['ppt','pptm','pps','ppsx'].includes(ext))throw Error('Sla deze presentatie in PowerPoint op als .pptx en voeg die kopie toe.');
 if(['doc','docm','dot','dotm','dotx','rtf'].includes(ext))throw Error('Sla dit bestand in Word op als .docx en voeg die kopie toe.');
 throw Error('Kies PDF, DOCX, PPTX, TXT of een stilstaande afbeelding (PNG, JPEG, WebP, BMP, GIF of SVG).');
}
async function plainText(blob){
 if(blob.size>12*1024*1024)throw Error('Dit tekstbestand is te groot voor lokale analyse.');
 const data=new Uint8Array(await blob.arrayBuffer()),utf=data[0]===255&&data[1]===254?'utf-16le':data[0]===254&&data[1]===255?'utf-16be':'utf-8';
 try{const t=new TextDecoder(utf,{fatal:true}).decode(data);if(t.includes('\0'))throw Error();return t;}
 catch{throw Error('Sla dit tekstbestand op als UTF-8 of als UTF-16 met een bytevolgordemarkering.');}
}
async function rasterSvg(file){
 if(file.size>12*1024*1024)throw Error('Deze vectorafbeelding is te groot om lokaal te verwerken.');
 const source=await file.text();
 if(/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(source))throw Error('Deze SVG bevat externe of actieve inhoud.');
 const doc=new DOMParser().parseFromString(source,'image/svg+xml'),root=doc.documentElement;
 if(root.localName!=='svg'||root.namespaceURI!=='http://www.w3.org/2000/svg'||doc.getElementsByTagNameNS('*','parsererror').length)throw Error('De SVG-afbeelding is ongeldig.');
 const allowed=new Set('svg g defs symbol use path rect circle ellipse line polyline polygon text tspan textPath linearGradient radialGradient stop clipPath mask pattern marker style title desc metadata'.split(' '));
 const reject=()=>{throw Error('Deze SVG gebruikt externe inhoud, animatie of een niet-ondersteund effect. Voeg een statische PNG toe.');};
 for(const e of [root,...root.querySelectorAll('*')]){
  if(!e.isConnected)continue;if(e.localName==='metadata'){e.remove();continue;}
  if(!allowed.has(e.localName)||e.namespaceURI!==root.namespaceURI)reject();
  const styles=[e.localName==='style'?e.textContent:''];
  for(const a of Array.from(e.attributes)){
   if(/^on/i.test(a.localName)||a.localName==='base')reject();
   if(a.localName==='href'&&!a.value.startsWith('#'))reject();
   if(a.localName==='style'||/url\s*\(/i.test(a.value))styles.push(a.value);
  }
  for(const v of styles){if(/@|\\|\/\*/.test(v)||/url\s*\(/i.test(v.replace(/url\(\s*['"]?#[\w.:_-]+['"]?\s*\)/gi,'')))reject();}
 }
 const data=new Blob([new XMLSerializer().serializeToString(root)],{type:'image/svg+xml'}),url=URL.createObjectURL(data),img=new Image();
 try{
  img.src=url;await img.decode();
  const w=img.naturalWidth,h=img.naturalHeight;
  if(!w||!h)throw Error('De vectorafbeelding heeft geen bruikbaar formaat.');
  const scale=Math.min(3072/Math.max(w,h),Math.max(1,1200/Math.max(w,h)));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('De SVG kon niet lokaal worden omgezet.')),'image/png'));
 }finally{URL.revokeObjectURL(url);}
}
function animatedGif(b){
 const skip=i=>{while(i<b.length){const count=b[i++];if(!count)return i;i+=count;}throw Error('Dit GIF-bestand is onvolledig.');};
 let i=13+(b[10]&128?3*(2<<(b[10]&7)):0),frames=0;
 while(i<b.length){
  const kind=b[i++];if(kind===0x3b&&frames===1)return false;
  if(kind===0x21){i=skip(i+1);continue;}
  if(kind!==0x2c||i+9>b.length)break;
  if(++frames>1)return true;
  const flags=b[i+8];i+=9+(flags&128?3*(2<<(flags&7)):0);i=skip(i+1);
 }
 throw Error('Dit GIF-bestand kon niet worden gelezen.');
}
async function withBitmap(blob,callback){
 const url=URL.createObjectURL(blob),img=new Image();
 try{img.src=url;await img.decode();return await callback(img);}
 finally{URL.revokeObjectURL(url);}
}
async function processPicture(blob,values,phase,marks=[]){
 return withBitmap(blob,async img=>{
  const w=img.naturalWidth,h=img.naturalHeight;
  if(!w||!h||w*h>32000000)throw Error('Dit beeld is te groot of heeft ongeldige afmetingen.');
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);ctx.fillStyle='#000';
  for(const r of marks){
   if(r.length!==4||!r.every(v=>Number.isFinite(v)&&v>=0&&v<=1)||r[0]>=r[2]||r[1]>=r[3])throw Error('Een zwart vak heeft ongeldige afmetingen.');
   const x=Math.floor(r[0]*w),y=Math.floor(r[1]*h);ctx.fillRect(x,y,Math.ceil(r[2]*w)-x,Math.ceil(r[3]*h)-y);
  }
  const {hits,reliable}=values.length?await request({job:'pictureOcr',file:new Blob([ctx.getImageData(0,0,w,h).data]),values,width:w,height:h}):{hits:[]};
  if(phase==='apply'&&hits.length)throw Error('Een opgegeven waarde is nog leesbaar in de afbeelding. Pas de zwarte vakken aan.');
  const png=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Het beeld kon niet als PNG worden opgeslagen.')),'image/png'));
  return {bytes:new Uint8Array(await png.arrayBuffer()),hits,reliable,width:w,height:h};
 });
}
async function analyzePicture(file,fields,mime=file.type){
 if(file.size>128*1024*1024)throw Error('De afbeelding is te groot voor lokale verwerking.');
 if(mime==='image/svg+xml')file=await rasterSvg(file);
 const bytes=new Uint8Array(await file.arrayBuffer()),u=new DataView(bytes.buffer);
 const tag=i=>String.fromCharCode(...bytes.subarray(i,i+4));
 let animated=false;
 if(bytes[0]===137&&tag(1).startsWith('PNG')){
  for(let i=8;i+12<=bytes.length;){const n=u.getUint32(i);if(tag(i+4)==='acTL')animated=true;i+=12+n;}
 }else if(tag(0)==='RIFF'&&tag(8)==='WEBP'){
  for(let i=12;i+8<=bytes.length;){const n=u.getUint32(i+4,true);if(['ANIM','ANMF'].includes(tag(i)))animated=true;i+=8+n+(n%2);}
 }else if(tag(0)==='GIF8'){animated=animatedGif(bytes);}
 else if(!((bytes[0]===255&&bytes[1]===216)||(bytes[0]===66&&bytes[1]===77)))throw Error('Dit afbeeldingstype kan niet als stilstaand beeld worden gecontroleerd.');
 if(animated)throw Error('Deze afbeelding bevat meerdere frames. Voeg de afzonderlijke frames als stilstaande afbeeldingen toe.');
 const type=bytes[0]===137?'image/png':bytes[0]===255?'image/jpeg':bytes[0]===71?'image/gif':bytes[0]===66?'image/bmp':'image/webp';
 return processPicture(new Blob([file],{type}),fields,'inspect');
}
function pictureTarget(r,label,key){
 const boxes=r.hits.flatMap(h=>h.rects.map(rect=>({rect:[...rect],auto:true,origin:rect.join(',')})));
 return {key,label,reliable:!!r.reliable,width:r.width,height:r.height,blob:new Blob([r.bytes],{type:'image/png'}),boxes,seen:false};
}
const simpleInfo=()=>({hits:[]});
