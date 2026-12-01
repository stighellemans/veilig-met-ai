
// PDF-anonimiseerder • AGPL-3.0-or-later.
'use strict';
const $=id=>document.getElementById(id);
const labels=['Voornaam en achternaam','Geboortedatum','Adres'];
const queuedFiles=[];
let fileDragDepth=0;
let docs=[],busy=false,epoch=0,extraCount=0,active=null,zipCache=null;
let wasmPromise,modelPromise;const workers=new Map(),urls=new Set();
const makeURL=blob=>{const u=URL.createObjectURL(blob);urls.add(u);return u;};
function release(u){if(u){URL.revokeObjectURL(u);urls.delete(u);}}
function asset(name){return fetch(chrome.runtime.getURL('engine/'+name)).then(r=>{if(!r.ok)throw Error('Lokaal onderdeel ontbreekt.');return r;});}
function wasm(){return wasmPromise??=asset('mupdf.wasm').then(r=>r.arrayBuffer());}
function models(){return modelPromise??=Promise.all(['ocrBin','ocrNld','ocrEng'].map(n=>asset(n+'.b64').then(r=>r.text()))).then(([core,nld,eng])=>({core,nld,eng}));}
async function request(payload){
 const generation=epoch, [binary,input]=await Promise.all([wasm(),payload.file.arrayBuffer()]);const ocr=['run','pictureOcr'].includes(payload.job)?await models():null;if(generation!==epoch)throw Error();
 return new Promise((resolve,reject)=>{const w=new Worker(chrome.runtime.getURL('engine/worker.js'));workers.set(w,reject);
  function end(){w.terminate();workers.delete(w);}
  w.onmessage=e=>{end();if(e.data.ok)resolve(e.data.result);else reject(new Error(e.data.message));};
  w.onerror=e=>{e.preventDefault();end();reject(new Error('De lokale PDF-engine kon niet starten. Open de HTML in een recente desktopbrowser.'));};
  const {file,...job}=payload;w.postMessage({...job,binary,input,ocr},[input]);
 });
}
const inlineFiles=new WeakMap();
let inserting=false,linked=false,destination='',sourceText=false;
let reviewedOutputs=null,insertHelpRequested=false;
function reviewIsCurrent(){
 return linked&&!busy&&!queuedFiles.length&&docs.length>0&&reviewedOutputs?.length===docs.length&&
  docs.every((d,i)=>d.out&&d.out===reviewedOutputs[i]);
}
// Keep the action reachable so a click or Enter can lead to the missing prerequisite.
function nextInsertStep(){
 if(busy||queuedFiles.length)return {text:'De analyse loopt. Wacht tot de bestanden klaar zijn.'};
 if(!docs.length)return {text:'Voeg eerst een bestand toe of plak tekst in de werkruimte.',target:$('pick')};
 if($('field1').value.trim()&&!parseBirthDate($('field1').value))return {text:'Vul een geldige geboortedatum in of maak het veld leeg.',target:$('field1')};
 if(parseAddress($('field2').value).mode==='invalid')return {text:'Vul een volledig adres in of maak het veld leeg.',target:$('field2')};
 if(typeof namenlijst!=='undefined'&&namenlijst.blocked())return {text:'Open de Namenlijst om de analyse te hervatten.',target:$('rosterOpen')};
 const failed=docs.findIndex(d=>d.issue);
 if(failed>=0)return {text:'De verwerking van een bestand is gestopt. Bekijk de foutmelding bij dat bestand.',target:$('list').children[failed].querySelector('.error')};
 const pending=docs.findIndex(d=>d.draft);
 if(pending>=0)return {text:'Open ‘Bekijken en aanpassen’, bekijk de beelden en kies ‘Doorvoeren’.',target:$('list').children[pending].querySelector('[data-view]')};
 if(docs.some(d=>!d.out))return {text:'De analyse start automatisch. Wacht tot de bestanden klaar zijn.'};
 return {text:'Kijk de inhoud na en kies ‘Ja’ boven de invoegknop.',target:$('reviewYes')};
}
function updateInsertHelp(attempt=false){
 if(attempt)insertHelpRequested=true;
 if(!linked||inserting||reviewIsCurrent())insertHelpRequested=false;
 const step=insertHelpRequested?nextInsertStep():null,hint=$('insertHint');
 const message=step?.text||'';
 if(hint.textContent!==message)hint.textContent=message;
 $('reviewChoice').classList.toggle('prompted',step?.target===$('reviewYes'));
 if(attempt&&step?.target){
  if(step.target===$('field1'))validBirthDateInput();
  step.target.focus();
 }
}
$('reviewChoice').onchange=()=>{
 reviewedOutputs=$('reviewYes').checked?docs.map(d=>d.out):null;
 paint();
};
function formValues(){
 const fields=[...$('fields').querySelectorAll('input,textarea')].filter(x=>x.value.trim()).map(x=>({value:x.value.trim(),label:x.getAttribute('aria-label'),kind:({field0:'full',field1:'dob',field2:'address'})[x.id]||'extra'}));
 for(const option of $('privacySettings').querySelectorAll('[data-detector]:checked')){
  fields.push({kind:'automatic',value:option.dataset.detector,label:option.parentElement.textContent.trim()});
 }
 return fields;
}
const hits=d=>d.infos.reduce((s,p)=>s+p.hits.length,0);
const ready=d=>!!d.out;
function el(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e;}
function action(label,fn,cls='small'){const b=el('button',cls,label);b.addEventListener('click',fn);return b;}
function field(label,extra=false){const k=extra?'extra'+(++extraCount):'field'+labels.indexOf(label),d=el('div',extra||k==='field2'?'field wide':'field'),l=el('label','',label),wrap=el('div',extra?'extra':'');
 l.htmlFor=k;const input=el(k==='field2'?'textarea':'input');input.id=k;input.setAttribute('aria-label',label);input.autocomplete='off';input.spellcheck=false;input.setAttribute('autocorrect','off');input.setAttribute('autocapitalize','off');
 input.addEventListener('input',()=>invalidateAll());wrap.append(input);if(extra){const remove=iconAction('trash',label+' verwijderen',()=>{d.remove();invalidateAll();});wrap.append(remove);}
 d.append(l,wrap);
 if(k==='field1'){
  input.placeholder='dd/mm/jjjj';
  const hint=el('p','fieldError','Vul een geldige datum in, bijvoorbeeld 07/04/1986.');
  hint.id='birthDateError';hint.hidden=true;d.append(hint);
  input.setAttribute('aria-describedby',hint.id);
  input.addEventListener('blur',()=>validBirthDateInput());
  input.addEventListener('input',()=>{hint.hidden=true;input.removeAttribute('aria-invalid');});
 }
 if(k==='field2'){
  input.rows=2;input.placeholder='Bijv. Atelierstraat 12 bus 3, 9000 Gent';
  const hint=el('p','addressHint');hint.id='addressHint';d.append(hint);input.setAttribute('aria-describedby',hint.id);
  input.addEventListener('input',validAddressInput);
 }
 $('fields').append(d);return input;
}
const names={pdf:'PDF',docx:'Word',pptx:'PowerPoint',txt:'Tekst',image:'Afbeelding'};
let pasted=0;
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
  const {hits}=values.length?await request({job:'pictureOcr',file:new Blob([ctx.getImageData(0,0,w,h).data]),values,width:w,height:h}):{hits:[]};
  if(phase==='apply'&&hits.length)throw Error('Een opgegeven waarde is nog leesbaar in de afbeelding. Pas de zwarte vakken aan.');
  const png=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Het beeld kon niet als PNG worden opgeslagen.')),'image/png'));
  return {bytes:new Uint8Array(await png.arrayBuffer()),hits,width:w,height:h};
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
 return {key,label,width:r.width,height:r.height,blob:new Blob([r.bytes],{type:'image/png'}),boxes,seen:false};
}
const simpleInfo=()=>({hits:[]});
async function inspectDocument(d){
 const f=d.file;
 switch(d.kind){
  case 'pdf': return (await request({job:'info',file:f})).infos;
  case 'docx': await wordPackage.inspect(f);return (await request({job:'info',file:f,word:true})).infos;
  case 'pptx': return (await wordPackage.slides(f)).list.map(simpleInfo);
  case 'txt': await plainText(f);break;
  case 'image': {if(/\.svg$/i.test(f.name))d.picture=await rasterSvg(f);await withBitmap(d.picture||f,img=>{if(img.naturalWidth*img.naturalHeight>32000000)throw Error('De afbeelding is te groot voor lokale verwerking.');});break;}
 }
 return [simpleInfo()];
}
async function analyzeDocument(d,fields,check){
 const base={infos:d.sourceInfos.map(p=>({...p,hits:[]})),targets:[]};
 if(d.kind==='txt'){
  const {result,hits,marks}=wordPackage.redactText(await plainText(d.file),fields);
  base.blob=new Blob([result],{type:'text/plain;charset=utf-8'});base.infos[0].hits=hits;base.peek=marks;
 }else if(d.kind==='image'){
  const r=await analyzePicture(d.picture||d.file,fields);base.targets=[pictureTarget(r,'Afbeelding','image')];base.infos[0].hits=r.hits;
 }else if(d.kind==='pdf'){
  const visual=[];
  for(const [page,p] of base.infos.entries()){
   const required=!!(p.images||p.paths);if(required)visual.push(page);
   base.targets.push({key:'page'+page,page,label:'Pagina '+(page+1),boxes:[],seen:!required,bounds:p.bounds});
  }
  const r=await request({job:'run',file:d.file,values:fields,reviewed:visual});check();
  base.infos=r.infos;base.blob=new Blob([r.bytes],{type:'application/pdf'});
 }else{
  const r=await wordPackage.run(d.file,fields,check,d.kind==='pptx');
  base.blob=r.blob;base.targets=r.targets;base.peek=r.previewParts;
  if(d.kind==='docx'){base.infos=(await request({job:'info',file:r.blob,word:true})).infos;check();}
  base.infos[0].hits=r.hits;
 }
 check();return base;
}
async function applyDocument(d,check){
 const draft=d.draft;if(!draft.targets.every(t=>t.seen))throw Error('Bekijk eerst alle beelden in dit bestand.');
 if(d.kind==='pdf'){
  if(!draft.targets.some(t=>t.boxes.length))return draft.blob;
  const marks={};
  for(const t of draft.targets){const [x,y,X,Y]=t.bounds;marks[t.page]=t.boxes.map(({rect:[a,b,c,f]})=>[x+a*(X-x),y+b*(Y-y),x+c*(X-x),y+f*(Y-y)]);}
  const r=await request({job:'run',file:d.file,values:d.fields,marks,reviewed:draft.targets.map(t=>t.page)});check();
  d.infos=r.infos;return new Blob([r.bytes],{type:'application/pdf'});
 }
 const archive=d.kind==='image'?null:await JSZip.loadAsync(await draft.blob.arrayBuffer());
 const written=new Map();
 for(const t of draft.targets){
  const r=await processPicture(t.blob,d.fields,'apply',t.boxes.map(b=>b.rect));check();
  if(!archive)return new Blob([r.bytes],{type:'image/png'});
  archive.file(t.key,r.bytes,{createFolders:false});written.set(t.key,await crypto.subtle.digest('SHA-256',r.bytes));
 }
 const blob=await archive.generateAsync({type:'blob',mimeType:draft.blob.type,compression:'DEFLATE'});check();
 const saved=await wordPackage.inspect(blob,d.kind==='pptx');
 for(const [path,expected] of written){
  const actual=await crypto.subtle.digest('SHA-256',await saved.zip.file(path).async('uint8array'));
  if(!new Uint8Array(actual).every((v,i)=>v===new Uint8Array(expected)[i]))throw Error('De opgeslagen beeldpixels konden niet worden bevestigd.');
 }
 return blob;
}
let fieldVersion=0,autoTimer=0,autoPending=false;
function queueAnalysis(delay=450){
 clearTimeout(autoTimer);autoPending=false;
 autoTimer=setTimeout(()=>{autoTimer=0;autoPending=true;drainAnalysis();},delay);
}
function drainAnalysis(){
 if(!autoPending||busy||$('dialog').open)return;
 autoPending=false;
 if(($('field1').value.trim()&&!parseBirthDate($('field1').value))||!validAddressInput())return;
 if(docs.some(d=>!d.loading&&!d.loadIssue&&!d.issue&&!d.out&&!d.draft))run();
}
function clearResult(d){
 d.copyMessage='';
 const review=d.draft||d.reviewed;
 if(review){
  d.savedBoxes=new Map(review.targets.map(t=>[t.key,{manual:t.boxes.filter(b=>!b.auto).map(b=>({...b,rect:b.rect.slice()})),dismissed:[...(t.dismissed||[])]}]));
  d.seenTargets=new Set(review.targets.filter(t=>t.seen).map(t=>t.key));
 }
 d.out=null;d.draft=null;d.reviewed=null;d.peek=null;d.ran=false;d.issue=d.loadIssue||'';
 d.infos=(d.sourceInfos||[]).map(p=>({...p,hits:[]}));zipCache=null;
}
function invalidateAll(){fieldVersion++;docs.forEach(clearResult);if($('dialog').open)closeViewer();$('notice').textContent='';paint();queueAnalysis();}
function paint(){
 const list=$('list');list.replaceChildren();
 const exports=namedOutputs(docs);
 for(const d of docs){
  const tag=d.loading?'Inlezen…':d.running?'Bezig…':d.issue?'Gestopt':d.draft?'Beeldcontrole':d.out?'Klaar':'Ingelezen';
  const row=el('article','item'),head=el('div','rowhead');
  head.append(el('span','name',d.out?exports[docs.indexOf(d)].name:d.file.name),el('span','tag '+(d.issue?'warn':d.out?'good':''),tag));row.append(head);
  if(d.infos.length){
   let detail=names[d.kind];if(d.kind==='pdf'||d.kind==='pptx')detail+=' · '+d.infos.length+(d.kind==='pptx'?(d.infos.length===1?' dia':' dia’s'):(d.infos.length===1?' pagina':' pagina’s'));
   if(d.out||d.draft)detail+=' · '+hits(d)+(hits(d)===1?' treffer':' treffers');
   if(d.draft){const left=d.draft.targets.filter(t=>!t.seen).length;if(left)detail+=' · '+left+(left===1?' beeld te controleren':' beelden te controleren');}
   const manual=(d.draft||d.reviewed)?.targets.reduce((n,t)=>n+t.boxes.filter(b=>!b.auto).length,0)||0;
   if(manual)detail+=' · '+manual+(manual===1?' handmatig vak':' handmatige vakken');
   row.append(el('p','',detail));
  }
  if(d.out&&inlineFiles.has(d.file)){
   const preview=el('div','insertPreview');preview.setAttribute('aria-label','Gecontroleerde tekst');row.append(preview);
   const out=d.out;out.text().then(text=>{if(d.out===out)preview.textContent=text;});
  }
  if(d.issue){const error=el('p','error',d.issue);error.tabIndex=-1;row.append(error);}
  const buttons=el('div','itemactions');
  if(d.issue&&!d.loadIssue&&!d.draft){
   const retry=action('Opnieuw proberen',()=>{d.issue='';paint();queueAnalysis(0);});
   retry.disabled=busy;buttons.append(retry);
  }
  if(d.infos.length){
   const editable=d.kind==='pdf'||d.kind==='image'||!!(d.draft||d.reviewed);
   const view=action(editable?'Bekijken en aanpassen':'Bekijken',()=>openDocument(d));view.dataset.view='';view.disabled=busy;buttons.append(view);
  }
  const label=d.kind==='image'?'PNG downloaden':(names[d.kind]||'Bestand')+' downloaden',one=action(label,()=>downloadDocument(d));
  one.disabled=!d.out;one.setAttribute('aria-label',label+' – '+d.file.name);buttons.append(one);
  const copy=iconAction('copy',(d.kind==='image'?'PNG':d.kind==='txt'?'Tekstbestand':names[d.kind]||'Bestand')+' kopiëren'+' – '+d.file.name,()=>copyDocument(d));
  copy.disabled=!d.out;buttons.append(copy);
  const rm=iconAction('trash','Verwijderen – '+d.file.name,()=>{docs=docs.filter(v=>v!==d);zipCache=null;paint();});
  rm.disabled=busy;buttons.append(rm);row.append(buttons);
  const feedback=el('p','copyFeedback',d.out?d.copyMessage||'':'');
  feedback.setAttribute('role','status');row.append(feedback);list.append(row);
 }
 const count=docs.length,all=count>0&&docs.every(ready),pending=docs.some(d=>d.draft);
 $('reviewBatch').hidden=docs.filter(d=>d.draft).length<2;
 $('reviewBatch').disabled=busy;
 $('download').disabled=busy||!all;$('download').textContent=count>1?'ZIP downloaden':count?(docs[0].kind==='image'?'PNG':names[docs[0].kind]||'Bestand')+' downloaden':'Downloaden';
 $('status').textContent=busy?'Bezig met lokale verwerking…':pending?'Beeldcontrole staat open.':all?(linked?'':'Klaar om te downloaden of te kopiëren.'):count?'':'Voeg bestanden toe of plak tekst.';
 if(linked&&destination==='Gemini Notebook'){
  const sources=docs.some(d=>!inlineFiles.has(d.file));
  $('insert').textContent=sources?'Bronnen toevoegen aan Gemini Notebook':sourceText?'Invoegen in brontekst':'Invoegen in Gemini Notebook';
 }
 if(!reviewIsCurrent())reviewedOutputs=null;
 $('reviewYes').checked=!!reviewedOutputs;
 $('reviewNo').checked=!reviewedOutputs;
 const canAnswer=linked&&!inserting&&!busy&&all&&!queuedFiles.length;
 $('reviewYes').disabled=$('reviewNo').disabled=!canAnswer;
 $('insert').disabled=!linked||inserting;
 $('insert').toggleAttribute('data-pending',linked&&!reviewIsCurrent());
 updateInsertHelp();
 $('skip').disabled=!linked||inserting||(!count&&!queuedFiles.length);
 $('pick').disabled=busy;
}
async function addFiles(files){
 if(inserting)return;
 for(const file of files)queuedFiles.push(file);
 if(busy||!queuedFiles.length)return;const gen=epoch;busy=true;$('notice').textContent='';zipCache=null;
 try{while(queuedFiles.length&&gen===epoch){
  const file=queuedFiles.shift(),d={file,infos:[],loading:true};docs.push(d);paint();
  try{d.kind=formatOf(file);const infos=await inspectDocument(d);if(gen!==epoch)return;d.sourceInfos=infos;d.infos=infos;}
  catch(e){if(gen!==epoch)return;d.issue=d.loadIssue=e.message||'Dit bestand kon niet worden ingelezen.';}
  d.loading=false;
 }}finally{if(gen===epoch){busy=false;paint();queueAnalysis();}}
}
function validAddressInput(){
 const field=$('field2'),info=parseAddress(field.value),hint=$('addressHint');
 const valid=info.mode!=='invalid';
 if(!valid)hint.textContent='Vul een straatnaam of een postcode met gemeente in. Een los nummer kan bij Extra waarde.';
 else if(info.mode==='literal')hint.textContent='Dit adres wordt alleen als volledige invoer gezocht.';
 else if(info.mode==='postal')hint.textContent='De postcode en gemeente worden samen gezocht.';
 else if(info.mode==='street')hint.textContent='Zoekt ook straat en huisnummer'+(info.unit?' met of zonder de opgegeven bus':'')+(info.zip&&info.city?', en postcode met gemeente':'')+'.';
 else hint.textContent='';
 field.setAttribute('aria-invalid',String(!valid));hint.classList.toggle('fieldError',!valid);return valid;
}
function validBirthDateInput(){
 const input=$('field1'),valid=!input.value.trim()||!!parseBirthDate(input.value);
 $('birthDateError').hidden=valid;
 input.setAttribute('aria-invalid',String(!valid));return valid;
}
async function run(){
 if (!await namenlijst.sync() || busy) return;
 if(!validBirthDateInput()||!validAddressInput())return;
 clearTimeout(autoTimer);autoTimer=0;autoPending=false;
 const gen=epoch,version=fieldVersion,fields=[...formValues(),...namenlijst.fields()],current=()=>gen===epoch&&version===fieldVersion;
 const check=()=>{if(!current())throw Error();};
 busy=true;zipCache=null;$('notice').textContent='';paint();
 try{
  for(const d of docs){
   if(!current())break;
   if(d.loadIssue||d.out||d.draft||d.issue)continue;
   d.fields=fields;d.running=true;d.issue='';paint();
   try{
    const result=await analyzeDocument(d,fields,check);check();
    d.infos=result.infos;d.peek=result.peek;d.ran=true;
    if(!result.targets.length){d.out=result.blob;continue;}
    for(const t of result.targets){
     const saved=d.savedBoxes?.get(t.key);
     if(saved){
      t.dismissed=new Set(saved.dismissed);
      const adjusted=new Set([...t.dismissed,...saved.manual.map(b=>b.origin).filter(Boolean)]);
      t.boxes=t.boxes.filter(b=>!adjusted.has(b.origin)).concat(saved.manual);
     }
     t.seen=t.seen||!!d.seenTargets?.has(t.key);
    }
    d.draft=result;
    if(result.targets.every(t=>t.seen)){
     const blob=await applyDocument(d,check);check();commitResult(d,blob);
    }
   }catch(e){if(current())d.issue=e.message||'De analyse kon niet worden voltooid.';}
   finally{d.running=false;}
  }
 }finally{
  if(gen===epoch){
   busy=false;paint();
   if(queuedFiles.length)await addFiles([]);
   drainAnalysis();
  }
 }
}
function commitResult(d,blob){
 d.out=blob;d.reviewed=d.draft;d.draft=null;d.savedBoxes=null;d.seenTargets=null;zipCache=null;
}
async function openDocument(d){
 const gen=epoch,version=fieldVersion;
 if(!d.draft&&!d.reviewed&&!d.out&&!d.issue)await run();
 if(gen!==epoch||version!==fieldVersion||!docs.includes(d))return;
 openStream([d]);
}
function reset(){insertHelpRequested=false;resetSettings();epoch++;fieldVersion++;clearTimeout(autoTimer);autoTimer=0;autoPending=false;pasted=0;pastedImages=0;++pasteRequest;queuedFiles.length=0;clearFileDrag();for(const [w,reject] of workers){w.terminate();reject(Error());}workers.clear();closeViewer();docs=[];zipCache=null;busy=false;extraCount=0;$('fields').replaceChildren();labels.forEach(l=>field(l));$('files').value='';$('pasteHint').textContent='';$('notice').textContent='';for(const u of [...urls])release(u);paint();}
function save(blob,name){const link=el('a'),u=makeURL(blob);link.download=name;link.href=u;document.body.append(link);link.click();link.remove();setTimeout(()=>release(u),30000);}
const crcTable=Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(bytes){let n=0xffffffff;for(const b of bytes)n=(n>>>8)^crcTable[(n^b)&255];return (n^0xffffffff)>>>0;}
const nameEncoder=new TextEncoder();
function outputName(doc,copy=1){
 const sourceName=doc.file.name;
 const safeName=sourceName.replace(/[:/\\\u0000-\u001f\u007f]/g,'_');
 const extension=(/\.(?:png|jpe?g|bmp|webp|gif|svg)$/i.test(safeName)?'.png':safeName.match(/\.(?:pdf|docx|pptx|txt)$/i)?.[0])||'.pdf';
 const originalStem=safeName.replace(/\.(?:pdf|docx|pptx|txt|png|jpe?g|bmp|webp|gif|svg)$/i,'').replace(/_anoniem$/i,'');
 const fields=doc.fields||[];
 const filenameFields=$('matchFilenames').checked?fields:fields.filter(f=>f.kind==='automatic');
 const stem=$('neutralNames').checked?'Document':wordPackage.redactFileStem(originalStem,filenameFields);
 const suffix=(copy===1?'':' ('+copy+')')+'_anoniem'+extension;
 const limit=255-nameEncoder.encode(suffix).length;
 let prefix=stem;
 if(nameEncoder.encode(stem).length>limit){
  let bytes=0;prefix='';
  for(const char of stem){bytes+=nameEncoder.encode(char).length;if(bytes>limit)break;prefix+=char;}
 }
 return prefix+suffix;
}
function namedOutputs(documents){
 const key=name=>name.normalize('NFC').toLowerCase();
 const preferred=documents.map(d=>outputName(d));
 const reserved=new Set(preferred.map(key)),copies=new Map();
 return documents.map((doc,i)=>{
  let name=preferred[i];const group=key(name);let copy=copies.get(group)||1;
  if(copies.has(group)){
   do{name=outputName(doc,++copy);}while(reserved.has(key(name)));
   reserved.add(key(name));
  }
  copies.set(group,copy);return {name,blob:doc.out};
 });
}
function downloadDocument(d){
 const index=docs.indexOf(d);
 if(index<0||!ready(d))return;
 const entry=namedOutputs(docs)[index];
 save(entry.blob,entry.name);
}
async function makeZip(items){
 const parts=[],central=[];let size=0,centralSize=0;if(items.length>=65535)throw Error();
 for(const {name:filename,blob} of items){
  const bytes=new Uint8Array(await blob.arrayBuffer()),name=nameEncoder.encode(filename),crc=crc32(bytes),start=size;
  function header(centralDir){const len=centralDir?46:30,buf=new Uint8Array(len+name.length),v=new DataView(buf.buffer),u16=(k,n)=>v.setUint16(k,n,true),u32=(k,n)=>v.setUint32(k,n,true);let k=centralDir?6:4;
   u32(0,centralDir?0x02014b50:0x04034b50);if(centralDir)u16(4,20);u16(k,20);u16(k+2,0x0800);u16(k+8,0x21);u32(k+10,crc);u32(k+14,bytes.length);u32(k+18,bytes.length);u16(k+22,name.length);if(centralDir)u32(42,start);buf.set(name,len);return buf;}
  const file=header(false),entry=header(true);parts.push(file,blob);central.push(entry);size+=file.length+blob.size;centralSize+=entry.length;if(size+centralSize>0xffffffff)throw Error();
 }const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,items.length,true);v.setUint16(10,items.length,true);v.setUint32(12,centralSize,true);v.setUint32(16,size,true);return new Blob([...parts,...central,end],{type:'application/zip'});
}
function showSettings(open){
 $('privacySettings').hidden=!open;
 $('settingsToggle').setAttribute('aria-expanded',String(open));
}
$('settingsToggle').onclick=()=>showSettings($('privacySettings').hidden);
$('privacySettings').addEventListener('keydown',e=>{
 if(e.key==='Escape'){showSettings(false);$('settingsToggle').focus();}
});
function resetSettings(){
 showSettings(false);
}
for(const option of $('privacySettings').querySelectorAll('[data-detector]'))option.onchange=invalidateAll;
$('matchFilenames').onchange=$('neutralNames').onchange=()=>{reviewedOutputs=null;zipCache=null;paint();};
$('download').onclick=async()=>{
 if(!docs.length||!docs.every(ready))return;
 const gen=epoch;
 try{
  if(docs.length===1){downloadDocument(docs[0]);return;}
  const entries=namedOutputs(docs),archive=zipCache||await makeZip(entries);
  const current=namedOutputs(docs);
  if(gen!==epoch||entries.length!==docs.length||!current.every((d,i)=>d.blob===entries[i].blob&&d.name===entries[i].name))return;
  zipCache=archive;save(archive,'documenten_anoniem.zip');
 }catch{$('notice').textContent='De download kon niet worden opgebouwd. Probeer een kleinere werkruimte.';}
};
$('pick').onclick=()=>$('files').click();$('files').onchange=()=>{addFiles([...$('files').files]);$('files').value='';};
function isFileDrag(transfer){
 return transfer && (Array.from(transfer.types).includes('Files') || Array.from(transfer.items||[]).some(item=>item.kind==='file') || transfer.files.length>0);
}
function clearFileDrag(){
 fileDragDepth=0;
 document.body.classList.remove('file-drag');
}
window.addEventListener('dragenter',event=>{
 if(!isFileDrag(event.dataTransfer))return;
 event.preventDefault();
 fileDragDepth++;
 document.body.classList.add('file-drag');
},true);
window.addEventListener('dragover',event=>{
 if(!isFileDrag(event.dataTransfer))return;
 event.preventDefault();
 event.dataTransfer.dropEffect='copy';
},true);
window.addEventListener('dragleave',()=>{
 if(fileDragDepth>0 && --fileDragDepth===0)clearFileDrag();
},true);
window.addEventListener('drop',event=>{
 clearFileDrag();
 if(!isFileDrag(event.dataTransfer))return;
 event.preventDefault();
 const files=Array.from(event.dataTransfer.files);
 if(!files.length)return;
 if($('dialog').open)closeViewer();
 addFiles(files);
},true);
window.addEventListener('dragend',clearFileDrag,true);
window.addEventListener('blur',clearFileDrag);
let view=null,selection=null,gesture=null;

// A hover belongs to one local viewer instance. It never mutates document results.
let currentPeek=null;
function hidePeek(){
 if(!currentPeek)return;
 const {node,overlay}=currentPeek;currentPeek=null;
 node.classList.remove('peeking');overlay?.remove();
}
function onPeek(node,show){
 node.addEventListener('pointerenter',e=>{
  if(!view||gesture||e.buttons||!['mouse','pen'].includes(e.pointerType))return;
  hidePeek();const active={node,overlay:null};currentPeek=active;
  node.classList.add('peeking');
  Promise.resolve(show?.(active)).catch(()=>{if(currentPeek===active)hidePeek();});
 });
 node.addEventListener('pointerleave',()=>{if(currentPeek?.node===node)hidePeek();});
}
function showValue(active,value){
 const label=el('span','peekValue');
 // Generated content stays out of normal text selection and clipboard text.
 label.dataset.value=value;label.setAttribute('aria-hidden','true');
 $('dialog').append(label);active.overlay=label;
 const r=active.node.getBoundingClientRect(),b=label.getBoundingClientRect(),dialog=$('dialog').getBoundingClientRect();
 const left=Math.max(dialog.left+4,Math.min(r.left,dialog.right-b.width-4));
 const top=Math.max(dialog.top+4,Math.min(r.top+(r.height-b.height)/2,dialog.bottom-b.height-4));
 Object.assign(label.style,{left:left+'px',top:top+'px'});
}
function peekText(parent,text,marks=[]){
 const p=el('p','streamText');let pos=0;
 for(const {start,mask,value} of marks){
  if(start<pos||text.slice(start,start+mask.length)!==mask)continue;
  const span=el('span','peekText',mask);onPeek(span,a=>showValue(a,value));
  p.append(text.slice(pos,start),span);pos=start+mask.length;
 }
 p.append(text.slice(pos));parent.append(p);
}
function relativeRect(r,b){
 return r.map((v,i)=>{const a=i%2;return Math.max(0,Math.min(1,(v-b[a])/(b[a+2]-b[a])));});
}
function positionRect(node,[x,y,X,Y]){
 Object.assign(node.style,{left:x*100+'%',top:y*100+'%',width:(X-x)*100+'%',height:(Y-y)*100+'%'});
}
async function peekPdf(active,f,zone){
 // Only the cropped pixels of this match ever enter the DOM.
 const blob=await (f.peekSource??=f.preview.original().catch(e=>{f.peekSource=null;throw e;}));
 if(currentPeek!==active)return;
 const bitmap=await createImageBitmap(blob);
 try{
  if(currentPeek!==active||!f.loaded)return;
  const [x,y,X,Y]=zone.rect,w=bitmap.width,h=bitmap.height;
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.ceil((X-x)*w));canvas.height=Math.max(1,Math.ceil((Y-y)*h));
  const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,x*w,y*h,(X-x)*w,(Y-y)*h,0,0,canvas.width,canvas.height);
  ctx.fillStyle='black';
  for(const other of f.preview.zones){
   if(other===zone)continue;
   const [l,t,r,b]=other.rect;
   if(l<X&&r>x&&t<Y&&b>y)ctx.fillRect((l-x)/(X-x)*canvas.width,(t-y)/(Y-y)*canvas.height,(r-l)/(X-x)*canvas.width,(b-t)/(Y-y)*canvas.height);
  }
  active.node.append(canvas);active.overlay=canvas;
 }finally{bitmap.close();}
}
function drawPeekZones(f){
 for(const zone of f.preview?.zones||[]){
  const [x,y,X,Y]=zone.rect;if(!(X>x&&Y>y))continue;
  const node=el('div','peekZone'+(zone.value!==undefined?' peekWord':''));
  positionRect(node,zone.rect);onPeek(node,active=>zone.value!==undefined?showValue(active,zone.value):peekPdf(active,f,zone));
  f.layer.append(node);
 }
}
async function wordPagePreview(blob,targets){
 const masks=targets.filter(t=>t.boxes.length);if(!masks.length)return blob;
 const zip=await JSZip.loadAsync(blob);
 for(const t of masks){
  const png=await withBitmap(t.blob,async image=>{
   const canvas=document.createElement('canvas'),w=canvas.width=image.naturalWidth,h=canvas.height=image.naturalHeight;
   const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);ctx.fillStyle='black';
   for(const {rect:[x,y,X,Y]} of t.boxes){const l=Math.floor(x*w),top=Math.floor(y*h);ctx.fillRect(l,top,Math.ceil(X*w)-l,Math.ceil(Y*h)-top);}
   return new Promise((resolve,reject)=>canvas.toBlob(data=>data?resolve(data):reject(Error()),'image/png'));
  });
  zip.file(t.key,png,{createFolders:false});
 }
 return zip.generateAsync({type:'blob',mimeType:blob.type});
}
async function wordPeekPages(blob,parts){
 if(!parts?.size)return [];
 try{
  const {blob:reference,token,values}=await wordPackage.wordReference(blob,parts);
  const pages=await request({job:'wordPeekMap',word:true,file:blob,reference,token,masks:values.map(v=>v.mask)});
  return pages.map(page=>page.map(h=>({rect:relativeRect(h.rect,h.bounds),value:values[h.id].value})));
 }catch{return [];}
}
$('dialog').addEventListener('pointerdown',hidePeek,true);
$('scroller').addEventListener('scroll',hidePeek,{passive:true});
window.addEventListener('blur',hidePeek);
window.addEventListener('resize',hidePeek);
$('dialog').addEventListener('copy',hidePeek,true);
$('dialog').addEventListener('contextmenu',hidePeek,true);
document.addEventListener('visibilitychange',()=>{if(document.hidden)hidePeek();});

function closeViewer(){
 hidePeek();
 if(gesture)cancelGesture();
 if(view){
  view.near.disconnect();view.visible.disconnect();
  for(const frame of view.frames.values())unloadFrame(frame);
  view=null;
 }
 selection=null;active=null;
 if($('dialog').open)$('dialog').close();
 $('stream').replaceChildren();$('viewTitle').textContent='';$('streamStatus').textContent='';drainAnalysis();
}
function unloadFrame(f){
 if(f.loading||gesture?.frame===f)return;
 if(currentPeek&&f.frame.contains(currentPeek.node))hidePeek();
 f.peekSource=null;f.layer.replaceChildren();
 f.loaded=false;f.image.removeAttribute('src');f.image.hidden=true;
 f.layer.hidden=true;release(f.url);f.url=null;
 if(!f.failed){f.status.textContent='Beeld laden…';f.status.hidden=false;}
}
function noteVisible(f){
 if(f.visible&&f.loaded&&f.target&&!f.target.seen){f.target.seen=true;updateStreamActions();}
}
async function pump(s){
 if(s.loading||s!==view)return;
 s.loading=true;
 try{
  while(view===s){
   const wanted=[...s.frames.values()].find(f=>f.near&&!f.loaded&&!f.failed&&!f.loading);
   if(!wanted)break;
   const f=wanted;f.loading=true;
   try{
    const blob=await f.load();
    if(view!==s||!f.near)continue;
    f.url=makeURL(blob);f.image.src=f.url;await f.image.decode();
    if(view!==s||!f.near)continue;
    f.frame.style.aspectRatio=f.image.naturalWidth+'/'+f.image.naturalHeight;
    f.loaded=true;f.image.hidden=false;f.layer.hidden=!f.target&&!f.preview?.zones.length;f.status.hidden=true;
    renderBoxes(f);noteVisible(f);
   }catch{
    if(view===s&&f.near){f.failed=true;f.status.textContent='Dit beeld kon niet worden geopend. Sluit het voorbeeld en probeer opnieuw.';f.status.hidden=false;updateStreamActions();}
   }finally{
    f.loading=false;if(view!==s||!f.near||f.failed)unloadFrame(f);
   }
  }
 }finally{s.loading=false;}
}
function addFrame(s,parent,doc,target,label,load,ratio,preview){
 const frame=el('div','streamFrame');frame.style.aspectRatio=ratio||'3/2';
 const image=el('img'),layer=el('div','rectLayer'),status=el('span','frameStatus','Beeld laden…');
 image.alt=label;image.draggable=false;image.hidden=true;layer.hidden=true;
 if(target){layer.tabIndex=0;layer.setAttribute('aria-label','Zwarte vakken op '+label);}
 if(!target)layer.classList.add('peekOnly');
 frame.append(image,layer,status);parent.append(frame);
 const f={frame,image,layer,status,doc,target,load,preview,near:false,visible:false,loaded:false};
 s.frames.set(frame,f);s.near.observe(frame);s.visible.observe(frame);
 if(target)layer.onpointerdown=e=>beginGesture(e,f);
}
function section(parent,label){
 const node=el('section','streamPage');if(label)node.append(el('h4','',label));parent.append(node);return node;
}
function picture(s,parent,d,target,label){
 addFrame(s,parent,d,target,label,()=>target.blob,target.width&&target.height?target.width+'/'+target.height:'');
}
async function buildPages(s,doc,parent,batch){
 const review=doc.draft||doc.reviewed,targets=review?.targets||[],blob=doc.out||review?.blob||doc.picture||doc.file;
 const targetByKey=new Map(targets.map(t=>[t.key,t]));
 if(doc.kind==='pptx'){
  const deck=await wordPackage.slides(blob),used=new Set();
  for(let i=0;i<deck.list.length;i++){
   const slide=await wordPackage.slideView(deck,i,doc.peek);if(view!==s)return;
   const card=section(parent,'Dia '+(i+1)+' van '+deck.list.length);
   if(slide.text)peekText(card,slide.text,slide.marks);
   for(const [index,key] of slide.images.entries()){
    const t=targetByKey.get(key),label='Afbeelding '+(index+1)+' op dia '+(i+1);
    card.append(el('p','imageLabel','Afbeelding '+(index+1)));
    if(t){used.add(t);picture(s,card,doc,t,label);}
    else addFrame(s,card,doc,null,label,()=>deck.src.zip.file(key).async('blob'));
   }
  }
  for(const t of targets)if(!used.has(t))picture(s,section(parent,t.label),doc,t,t.label);
  return;
 }
 if(doc.kind==='txt'){
  const text=await plainText(blob);if(view===s)peekText(section(parent,''),text,doc.peek);return;
 }
 if(doc.kind==='image'){
  const t=targets[0],card=section(parent,'');
  if(t)picture(s,card,doc,t,'Afbeelding');else addFrame(s,card,doc,null,'Afbeelding',()=>blob);return;
 }
 if(!batch||doc.kind==='pdf'){
  let pageBlob=doc.kind==='pdf'&&review?review.blob:blob;
  if(doc.kind==='docx'&&doc.draft&&targets.length)pageBlob=await wordPagePreview(blob,targets);
  const wordZones=doc.kind==='docx'?await wordPeekPages(pageBlob,doc.peek):[];
  if(view!==s)return;
  if(doc.kind==='docx'&&doc.peek?.size&&!wordZones.length)parent.append(el('p','streamText','Voor deze Word-opmaak konden de tekstmarkeringen niet exact aan de pagina worden gekoppeld.'));
  const hasPending=targets.some(t=>!t.seen);
  for(const [i,info] of doc.infos.entries()){
   const t=targetByKey.get('page'+i);
   if(batch&&doc.kind==='pdf'&&hasPending&&t?.seen)continue;
   const label='Pagina '+(i+1)+' van '+doc.infos.length,box=t?.bounds||info.bounds;
   const ratio=box?(box[2]-box[0])+'/'+(box[3]-box[1]):'210/297';
   const preview=doc.kind==='docx'?{zones:wordZones[i]||[]}:
    {zones:(info.hits||[]).flatMap(h=>(h.rects||[]).map(r=>({rect:relativeRect(r,box)}))),
     original:async()=>new Blob([(await request({job:'render',file:doc.file,page:i})).png],{type:'image/png'})};
   addFrame(s,section(parent,label),doc,t,label,async()=>{
    const r=await request({job:'render',file:pageBlob,word:doc.kind==='docx',page:i,manualGeometry:!!t&&doc.kind==='pdf'});
    if(r.glyphs)preview.glyphs=r.glyphs.map(g=>relativeRect(g,box));
    return new Blob([r.png],{type:'image/png'});
   },ratio,preview);
  }
 }
 if(doc.kind==='docx')for(const t of targets)picture(s,section(parent,t.label),doc,t,t.label);
}
function updateStreamActions(){
 if(!view)return;
 const drafts=view.items.filter(d=>d.draft),targets=drafts.flatMap(d=>d.draft.targets);
 const pending=targets.filter(t=>!t.seen).length,failed=view.error||[...view.frames.values()].some(f=>f.failed);
 $('eraseBox').disabled=selection===null||busy;
 $('reviewFooter').hidden=!drafts.length;
 $('streamStatus').textContent=failed?'Het voorbeeld is onvolledig. Sluit het en open het opnieuw.':pending?'Nog '+pending+(pending===1?' beeld':' beelden')+' te bekijken.':'Alle beelden bekeken.';
 $('reviewApply').disabled=!drafts.length||!view.built||failed||pending>0||busy;
}
async function openStream(items,batch=false){
 if(!items.length)return;
 if(view)closeViewer();
 const root=$('scroller'),s={items,frames:new Map(),built:false,error:false};
 view=s;active=items[0];
 s.near=new IntersectionObserver(entries=>{
  if(view!==s)return;
  for(const e of entries){const f=s.frames.get(e.target);f.near=e.isIntersecting;if(!f.near)unloadFrame(f);}pump(s);
 },{root,rootMargin:'650px 0px'});
 s.visible=new IntersectionObserver(entries=>{
  if(view!==s)return;
  for(const e of entries){const f=s.frames.get(e.target);f.visible=e.isIntersecting&&e.intersectionRect.height>0;if(f.visible)noteVisible(f);}
 },{root,threshold:[0,.01]});
 const editable=items.some(d=>(d.draft||d.reviewed)?.targets.length);
 $('eraseBox').hidden=!editable;$('fingerDraw').hidden=!editable||!matchMedia('(any-pointer: coarse)').matches;
 $('fingerDraw').setAttribute('aria-pressed','false');root.classList.remove('fingerDraw');
 const kind=items.length===1?active.kind:'';
 const notes=[];
 if(items.some(d=>hits(d)))notes.push('Beweeg over een markering om de oorspronkelijke waarde te zien.');
 if(editable)notes.push('Teken een zwart vak. Versleep het vak of een hoek om het aan te passen.');
 if(kind==='pptx')notes.push('Vereenvoudigd diavoorbeeld.');
 if(kind==='docx'&&!batch){notes.push('De opmaak van het Word-voorbeeld kan afwijken.');if(editable)notes.push('De bewerkbare afbeeldingen staan onder de pagina’s.');}
 $('streamHelp').textContent=notes.join(' ');
 $('viewTitle').textContent=items.length===1?(active.out?namedOutputs(docs)[docs.indexOf(active)].name:active.file.name):'Beelden controleren';
 $('streamZoom').value='100';zoomStream();$('dialog').showModal();root.scrollTo(0,0);updateStreamActions();
 for(const d of items){
  if(view!==s)return;
  const parent=el('div','streamDoc');if(items.length>1)parent.append(el('h3','',d.file.name));$('stream').append(parent);
  try{await buildPages(s,d,parent,batch);}catch{if(view!==s)return;s.error=true;parent.append(el('p','streamText','Dit document kon niet volledig worden weergegeven.'));}
 }
 if(view===s){s.built=true;updateStreamActions();}
}
function zoomStream(){
 const value=$('streamZoom').value;$('stream').style.setProperty('--scale',Number(value)/100);$('zoomValue').value=value+'%';
}
$('streamZoom').oninput=zoomStream;
$('fingerDraw').onclick=()=>{$('fingerDraw').setAttribute('aria-pressed',String($('scroller').classList.toggle('fingerDraw')));};
$('close').onclick=closeViewer;$('dialog').oncancel=e=>{e.preventDefault();closeViewer();};
function renderBoxes(f){
 f.layer.replaceChildren();drawPeekZones(f);
 // A PDF glyph is removed as a whole. Preview the actual footprint while dragging.
 if(f.preview?.glyphs&&f.target?.boxes.length){
  const marks=f.target.boxes.map(b=>b.rect);
  for(const r of f.preview.glyphs){
   if(!marks.some(b=>b[0]<r[2]&&b[2]>r[0]&&b[1]<r[3]&&b[3]>r[1]))continue;
   if(marks.some(b=>b[0]<=r[0]&&b[1]<=r[1]&&b[2]>=r[2]&&b[3]>=r[3]))continue;
   const edge=el('div','glyphEdge');positionRect(edge,r);f.layer.append(edge);
  }
 }
 for(const [i,box] of (f.target?.boxes||[]).entries()){
  const chosen=selection?.frame===f&&selection.index===i;
  const node=el('div','redactBox'+(chosen?' selected':'')),[x,y,X,Y]=box.rect;node.dataset.index=i;
  Object.assign(node.style,{left:x*100+'%',top:y*100+'%',width:(X-x)*100+'%',height:(Y-y)*100+'%'});
  if(box.auto)onPeek(node);
  if(chosen)for(const corner of ['nw','ne','sw','se']){const handle=el('i','handle '+corner);handle.dataset.corner=corner;node.append(handle);}
  f.layer.append(node);
 }
}
function redraw(target){
 if(!view||!target)return;
 for(const f of view.frames.values())if(f.loaded&&f.target===target)renderBoxes(f);
}
function edited(f){
 f.doc.copyMessage='';
 f.target.seen=true;
 if(f.doc.out){f.doc.draft=f.doc.reviewed;f.doc.reviewed=null;f.doc.out=null;zipCache=null;}
 f.doc.issue='';paint();updateStreamActions();
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function point(e,f){
 const r=f.layer.getBoundingClientRect();
 return [clamp((e.clientX-r.left)/r.width,0,1),clamp((e.clientY-r.top)/r.height,0,1)];
}
function beginGesture(e,f){
 if(!f.loaded||busy||gesture||e.button!==0)return;
 if(e.pointerType==='touch'&&!$('scroller').classList.contains('fingerDraw'))return;
 e.preventDefault();const pos=point(e,f),node=e.target.closest('[data-index]'),boxes=f.target.boxes;
 const previous=selection?.frame.target,index=node?Number(node.dataset.index):boxes.length;
 if(!node)boxes.push({rect:[...pos,...pos],auto:false});
 selection={frame:f,index};
 gesture={frame:f,index,id:e.pointerId,start:pos,before:boxes[index].rect.slice(),mode:e.target.dataset.corner||(node?'move':'draw')};
 f.layer.focus({preventScroll:true});f.layer.setPointerCapture(e.pointerId);
 if(previous!==f.target)redraw(previous);redraw(f.target);updateStreamActions();
}
function updateGesture(e){
 if(!gesture||e.pointerId!==gesture.id)return;
 const {frame,index,start:[a,b],before:[l,t,r,f],mode}=gesture,[x,y]=point(e,frame);
 const box=frame.target.boxes[index];
 if(mode==='draw')box.rect=[Math.min(x,a),Math.min(y,b),Math.max(x,a),Math.max(y,b)];
 else if(mode==='move'){const dx=clamp(x-a,-l,1-r),dy=clamp(y-b,-t,1-f);box.rect=[l+dx,t+dy,r+dx,f+dy];}
 else{const ox=mode.endsWith('w')?r:l,oy=mode.startsWith('n')?f:t;box.rect=[Math.min(ox,x),Math.min(oy,y),Math.max(ox,x),Math.max(oy,y)];}
 redraw(frame.target);
}
function cancelGesture(){
 if(!gesture)return;
 const {frame,index,mode,before}=gesture,boxes=frame.target.boxes;
 if(mode==='draw'){boxes.splice(index,1);selection=null;}else boxes[index].rect=before;
 gesture=null;redraw(frame.target);updateStreamActions();
}
$('scroller').onpointermove=updateGesture;
$('scroller').onpointerup=e=>{
 if(!gesture||e.pointerId!==gesture.id)return;
 const {frame,index,start,mode,before}=gesture;
 if(start.some((v,i)=>Math.abs(v-point(e,frame)[i])>.00001))updateGesture(e);
 const box=frame.target.boxes[index],r=box.rect,area=frame.layer.getBoundingClientRect();
 if((r[2]-r[0])*area.width<2||(r[3]-r[1])*area.height<2){cancelGesture();return;}
 gesture=null;if(r.some((v,i)=>v!==before[i])){box.auto=false;edited(frame);}
 redraw(frame.target);updateStreamActions();
};
$('scroller').onpointercancel=e=>{if(gesture?.id===e.pointerId)cancelGesture();};
function erase(){
 if(!selection||busy||gesture)return;
 const {frame,index}=selection,target=frame.target,box=target.boxes[index];if(!box)return;
 if(box.origin)(target.dismissed??=new Set()).add(box.origin);
 target.boxes.splice(index,1);selection=null;edited(frame);redraw(target);
}
$('eraseBox').onclick=erase;
$('dialog').onkeydown=e=>{if((e.key==='Delete'||e.key==='Backspace')&&selection&&!gesture){e.preventDefault();erase();}};
$('reviewApply').onclick=async()=>{
 if(!view||gesture||busy||$('reviewApply').disabled)return;
 const items=view.items.filter(d=>d.draft);
 if(!items.length||items.some(d=>d.draft.targets.some(t=>!t.seen)))return;
 const gen=epoch,version=fieldVersion,check=()=>{if(gen!==epoch||version!==fieldVersion)throw Error();};
 busy=true;closeViewer();zipCache=null;paint();
 try{for(const d of items){
  if(version!==fieldVersion)break;
  d.running=true;d.issue='';paint();
  try{const blob=await applyDocument(d,check);check();commitResult(d,blob);}
  catch(e){if(gen!==epoch||version!==fieldVersion)return;d.issue=e.message||'De beeldcontrole kon niet worden doorgevoerd.';}
  finally{d.running=false;}
 }}finally{if(gen===epoch){busy=false;paint();if(queuedFiles.length)await addFiles([]);drainAnalysis();}}
};

setIcon($('eraseBox'),'trash','Geselecteerd vak verwijderen');
function setIcon(button,name,label){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
 const paths=name==='trash'?['M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7M14 10v7']:['M8 8h12v13H8z','M16 8V3H3v13h5'];
 for(const shape of paths){const p=document.createElementNS(ns,'path');p.setAttribute('d',shape);svg.append(p);}
 button.replaceChildren(svg);button.classList.add('iconButton');button.setAttribute('aria-label',label);button.title=label;
}
function iconAction(icon,label,fn){const b=action('',fn,'small');setIcon(b,icon,label);return b;}
const fileTypes={
 pdf:'application/pdf',
 docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',
 txt:'text/plain',png:'image/png'
};
const clipboardNameType='application/vnd.anonimiseerder.filename+json';
function attachmentHelp(d){
 const platform=navigator.userAgentData?.platform||navigator.platform||'';
 const folder=/Mac|iPhone|iPad/i.test(platform)?(/iPhone|iPad/i.test(platform)?'Bestanden':'Finder'):/Win/i.test(platform)?'Verkenner':'je bestandsbeheerder';
 const label=d.kind==='image'?'PNG':names[d.kind];
 return 'Klik op ‘'+label+' downloaden’, kopieer het gedownloade bestand in '+folder+' en plak het als bijlage.';
}
function copyNotice(d,message){
 d.copyMessage=message;
 const feedback=$('list').children[docs.indexOf(d)]?.querySelector('.copyFeedback');
 if(feedback)feedback.textContent=message;
}
async function copyDocument(d){
 const index=docs.indexOf(d);if(index<0||!d.out)return;
 copyNotice(d,'');
 const {name,blob}=namedOutputs(docs)[index];
 const ext=d.kind==='image'?'png':d.kind,type=fileTypes[ext];
 const file=new File([blob],name,{type});
 const hint=attachmentHelp(d),data={};
 if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined'){
  copyNotice(d,'Je browser kan dit bestand hier niet kopiëren. '+hint);return;
 }
 const supports=t=>typeof ClipboardItem.supports==='function'&&ClipboardItem.supports(t);
 // A native PNG can be pasted as a picture. Plain text would turn a .txt attachment into inline text.
 const native=ext!=='txt'&&(supports(type)||ext==='png');
 const webType='web '+type,hasWeb=supports(webType)&&supports('web '+clipboardNameType);
 if(native)data[type]=file;
 if(hasWeb){
  data[webType]=file;
  data['web '+clipboardNameType]=new Blob([JSON.stringify({name})],{type:clipboardNameType});
 }
 if(!native&&!hasWeb){copyNotice(d,'Deze browser ondersteunt .'+ext+' niet als klembordbestand. '+hint);return;}
 try{
  await navigator.clipboard.write([new ClipboardItem(data,{presentationStyle:'attachment'})]);
  if(d.out!==blob||!docs.includes(d))return;
  copyNotice(d,ext.toUpperCase()+' gekopieerd.');
 }catch{
  if(d.out===blob&&docs.includes(d))copyNotice(d,'Kopiëren is niet gelukt. '+hint);
 }
}
async function readClipboardFile(item){
 const types=item.types;
 const ext=Object.keys(fileTypes).find(k=>types.includes('web '+fileTypes[k]))||
  ['pdf','docx','pptx'].find(k=>types.includes(fileTypes[k]));
 if(!ext)return null;
 const type=fileTypes[ext],webType='web '+type;
 const blob=await item.getType(types.includes(webType)?webType:type);
 let candidate=blob.name;
 if(types.includes('web '+clipboardNameType)){
  try{
   const meta=await item.getType('web '+clipboardNameType);
   if(meta.size<=2048){
    const info=JSON.parse(await meta.text());
    if(typeof info?.name==='string')candidate=info.name;
   }
  }catch{/* The MIME type still identifies the file if its optional filename is invalid. */}
 }
 const valid=typeof candidate==='string'&&candidate.toLowerCase().endsWith('.'+ext)&&!/[\x00-\x1f\x7f/\\:]/.test(candidate)&&nameEncoder.encode(candidate).length<=255;
 return new File([blob],valid?candidate:'Geplakt bestand.'+ext,{type});
}

let pasteRequest=0,pastedImages=0;
function addText(value){
 if(!value.trim())return;
 const file=new File([value],'Geplakte tekst '+(++pasted)+'.txt',{type:'text/plain;charset=utf-8'});
 inlineFiles.set(file,value);addFiles([file]);
}
function pasteAvailable(){return !$('dialog').open&&!$('rosterDialog').open;}
function isTextField(target){return target instanceof Element&&(target.isContentEditable||!!target.closest('input,textarea'));}
function pasteContents(files,text){
 if(files.length){addFiles(files);return true;}
 if(text.trim()){addText(text);return true;}
 return false;
}
async function pasteClipboard(fromShortcut=false){
 const token=++pasteRequest;
 $('pasteHint').textContent='';
 const current=()=>token===pasteRequest&&pasteAvailable();
 try{
  const clipboard=navigator.clipboard,files=[],texts=[];
  if(clipboard?.read){
   const items=await clipboard.read();
   for(const item of items){
    const attachment=await readClipboardFile(item);
    if(!current())return;
    if(attachment){files.push(attachment);continue;}
    if(item.types.includes('text/plain')){
     const text=await (await item.getType('text/plain')).text();
     if(text.trim()){texts.push(text);continue;}
    }
    const type=item.types.find(t=>['image/png','image/jpeg','image/webp','image/bmp','image/gif','image/svg+xml'].includes(t));
    if(type){
     const blob=await item.getType(type);if(!current())return;
     const ext=({'image/jpeg':'jpg','image/svg+xml':'svg'})[type]||type.slice(6);
     files.push(new File([blob],'Geplakte afbeelding '+(++pastedImages)+'.'+ext,{type}));
    }
   }
  }else if(clipboard?.readText){texts.push(await clipboard.readText());}
  else throw Error();
  if(!current())return;
  if(files.length)addFiles(files);
  const text=texts.join('\n');if(text.trim())addText(text);
  if(!files.length&&!text.trim())$('pasteHint').textContent='Kopieer eerst een bestand, afbeelding of tekst.';
 }catch{
  if(current()){
   const shortcut=/Mac|iPhone|iPad/.test(navigator.platform)?'⌘V':'Ctrl+V';
   $('pasteHint').textContent=fromShortcut?'Het klembord kon niet worden gelezen. Gebruik ‘Plakken’ of kies het bestand.':'Gebruik '+shortcut+' of kies ‘Plakken’ in het menu van je browser.';
  }
 }
}
$('paste').onclick=()=>pasteClipboard();
// macOS handles Command+V natively. Also accept the Windows-style shortcut in the workspace.
window.addEventListener('keydown',e=>{
 if(!/Mac|iPhone|iPad/.test(navigator.platform)||!e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.repeat||e.key.toLowerCase()!=='v')return;
 if(!pasteAvailable()||isTextField(e.target)||e.defaultPrevented)return;
 e.preventDefault();$('paste').click();
});
window.addEventListener('paste',e=>{
 if(!pasteAvailable())return;
 const target=e.target;
 if(isTextField(target))return;
 const files=Array.from(e.clipboardData?.files||[]),text=e.clipboardData?.getData('text/plain')||'';
 if(!files.length&&!text.trim()){
  if(e.isTrusted&&typeof ClipboardItem!=='undefined'&&ClipboardItem.supports?.('web '+clipboardNameType)&&navigator.clipboard?.read){e.preventDefault();pasteClipboard(true);}
  return;
 }
 e.preventDefault();++pasteRequest;$('pasteHint').textContent='';pasteContents(files,text);
});
$('reviewBatch').onclick=()=>openStream(docs.filter(d=>d.draft),true);$('reset').onclick=reset;$('add').onclick=()=>field('Extra waarde '+(extraCount+1),true).focus();
window.addEventListener('pagehide',()=>{reset();});
reset();
namenlijst.init();


const optionKey='veiligmetai.instellingen.v1';
const settingInputs=[...$('privacySettings').querySelectorAll('input')];
const settingName=option=>option.dataset.detector||option.id;
function readSettings(){
 let saved;
 try{saved=JSON.parse(localStorage.getItem(optionKey))||{};}catch{return;}
 let detectionChanged=false,changed=false;
 for(const option of settingInputs){
  const value=saved[settingName(option)];
  const checked=typeof value==='boolean'?value:option.defaultChecked;
  if(option.checked===checked)continue;
  option.checked=checked;changed=true;
  if(option.dataset.detector)detectionChanged=true;
 }
 if(detectionChanged)invalidateAll();
 else if(changed){reviewedOutputs=null;zipCache=null;paint();}
}
function saveSettings(){
 const flags=Object.fromEntries(settingInputs.map(option=>[settingName(option),option.checked]));
 try{localStorage.setItem(optionKey,JSON.stringify(flags));}catch{/* The choices still apply to this workspace. */}
}
for(const option of settingInputs)option.addEventListener('change',saveSettings);
window.addEventListener('storage',e=>{if(e.key===optionKey||e.key===null)readSettings();});
readSettings();
