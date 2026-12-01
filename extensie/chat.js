(()=>{
'use strict';
const service=VeiligDiensten.forURL(location.href);
if (!service) return;
const jobs=new Map(),approved=new WeakSet();
let fieldRoute=location.href,savedFields=[],conversation=crypto.randomUUID(),requestedPicker=null,transferring=false;
const visible=e=>e.isConnected&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
const nativePicker=e=>e instanceof HTMLInputElement&&e.type==='file';
const isEditor=e=>e instanceof HTMLTextAreaElement||e.isContentEditable;
function editor(){
 for (const selector of service.selectors) {
  const e=[...document.querySelectorAll(selector)].find(e=>isEditor(e)&&visible(e)&&!e.closest('[role="dialog"],dialog'));
  if(e)return e;
 }
}
const notebookPage=()=>service.notebook&&/\/notebook\/[^/]+/i.test(location.pathname);
function notebookTextField(t){
 if(!notebookPage()||!(t instanceof Element))return null;
 const el=t.closest('textarea,[contenteditable="true"]'),dialog=el?.closest('[role="dialog"],dialog,mat-dialog-container');
 if(!dialog||!visible(el))return null;
 const description=[dialog.textContent,dialog.ariaLabel,el.ariaLabel,el.getAttribute('placeholder')].join(' ');
 return /paste.{0,25}text|copied text|tekst.{0,20}plakken|plak.{0,30}tekst|gekopieerde tekst/i.test(description)?el:null;
}
function scopeReady(){return !!editor()||notebookPage();}
function notice(text){
 let n=document.getElementById('vt-message');if(!n){n=document.createElement('div');n.id='vt-message';n.setAttribute('role','alert');document.body.append(n);}n.textContent=text;clearTimeout(n.timer);n.timer=setTimeout(()=>n.remove(),8000);
}
function indicator(){
 if(!document.body)return;
 const existing=document.getElementById('vt-indicator'),linked=scopeReady();
 if(!linked&&service.name!=='ChatGPT'){existing?.remove();return;}
 const label=linked?'Veilig met AI · werkruimte openen':'Veilig met AI · zelfstandige werkruimte openen';
 if(existing){
  if(existing.title!==label){existing.title=label;existing.setAttribute('aria-label',label);}
  return;
 }
 const mark=document.createElement('button');mark.id='vt-indicator';mark.type='button';
 mark.title=label;mark.setAttribute('aria-label',mark.title);
 mark.addEventListener('click',()=>capture([], '', {empty:true}));
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d','M12 2.5 20 6v5.5c0 4.5-3.6 8.1-8 10-4.4-1.9-8-5.5-8-10V6z M8 11.5l2.6 2.6 5.3-5.3');svg.append(path);mark.append(svg);document.body.append(mark);
}
let scheduled=false;
function scheduleIndicator(){
 if(!scheduled){scheduled=true;requestAnimationFrame(()=>{scheduled=false;indicator();});}
}
new MutationObserver(scheduleIndicator).observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['id','contenteditable','placeholder','role']});
document.addEventListener('DOMContentLoaded',indicator,{once:true});
window.addEventListener('pageshow',indicator);
indicator();
const value=e=>e instanceof HTMLTextAreaElement?e.value:e.innerText;
async function capture(files,text,{empty=false,picker=null,dropTarget=null,sourceField=null}={}){
 const ed=sourceField||editor();
 if(!ed&&!notebookPage()){
  if(!empty||service.name!=='ChatGPT')return {ok:false};
  try{
   const reply=await chrome.runtime.sendMessage({op:'standalone'});
   if(reply?.ok)return reply;
  }catch{/* The extension may have just been reloaded. */}
  notice('Ververs dit tabblad om de werkruimte te openen.');return {ok:false};
 }
 // File drags can also expose the original filename or path as plain text.
 if(files.length)text='';
 if(!empty&&!files.length&&!text.trim()){notice('Kies een lokaal bestand of kopieer platte tekst.');return {ok:false};}
 if(fieldRoute!==location.href){savedFields=[];fieldRoute=location.href;conversation=crypto.randomUUID();}
 const token=crypto.randomUUID(),sel=getSelection();
 const caret=ed instanceof HTMLTextAreaElement?[ed.selectionStart,ed.selectionEnd]:ed&&sel?.rangeCount&&ed.contains(sel.anchorNode)&&ed.contains(sel.focusNode)?sel.getRangeAt(0).cloneRange():null;
 const scheme=getComputedStyle(ed||document.body).colorScheme;
 jobs.set(token,{files,text,ed,caret,picker,dropTarget,sourceField,initial:ed?value(ed):'',fields:savedFields,route:location.href,scheme:['light','dark'].includes(scheme)?scheme:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light',offered:new Set()});
 try{
  const reply=await chrome.runtime.sendMessage({op:'open',token,empty,conversation});
  if(!reply?.ok)throw Error();
  if(reply.reused)jobs.delete(token);
  return {ok:true};
 }catch{jobs.delete(token);notice('De lokale werkruimte kon niet worden geopend.');return {ok:false};}
}
function stop(e){e.preventDefault();e.stopImmediatePropagation();}
function uploadDialog(element){
 const dialog=element?.closest?.('[role="dialog"],dialog,mat-dialog-container');
 return dialog&&/upload|bijlage|bestand|attach|source|bron|fichier|datei/i.test(dialog.textContent+' '+dialog.getAttribute('aria-label'));
}
function eligiblePicker(t){
 if(!nativePicker(t)||t.disabled||t.hasAttribute('capture')||/avatar|profile|camera|feedback/i.test([t.id,t.name,t.getAttribute('aria-label')].join(' ')))return false;
 const modal=t.closest('[role="dialog"],dialog,mat-dialog-container');
 if(modal&&!uploadDialog(t))return false;
 return true;
}
function intercept(e){
 if(approved.has(e))return;
 const ed=editor();if(!ed&&!notebookPage())return;
 const t=e.composedPath()[0];
 if(nativePicker(t)&&eligiblePicker(t)){
  if(e.type==='click'||e.type==='vt-local-picker'){
   stop(e);if(requestedPicker){requestedPicker(t);return;}
   const local=document.createElement('input');local.type='file';local.multiple=t.multiple;local.accept=t.accept;
   local.onchange=()=>capture([...local.files],'',{picker:t});local.click();return;
  }
  if(e.type==='change'||e.type==='input'){const files=[...t.files];stop(e);t.value='';if(files.length)capture(files,'',{picker:t});return;}
 }
 const sourceField=notebookTextField(t);
 const atEditor=sourceField||ed&&(ed===t||ed.contains(t)||t===document.body||t===document.documentElement);
 if(e.type==='paste'&&atEditor){stop(e);capture([...(e.clipboardData?.files||[])],e.clipboardData?.getData('text/plain')||'',{sourceField});return;}
 if(e.type==='beforeinput'){
  if(atEditor&&['insertFromPaste','insertFromPasteAsQuotation','insertFromDrop'].includes(e.inputType)){
   stop(e);capture([...(e.dataTransfer?.files||[])],e.dataTransfer?.getData('text/plain')||e.data||'',{sourceField});
  }
  return;
 }
 const dt=e.dataTransfer;if(!dt||!['dragenter','dragover','drop'].includes(e.type))return;
 const types=Array.from(dt.types),external=types.includes('Files')||atEditor&&types.includes('text/plain');
 if(!external||t?.closest?.('[role="dialog"],dialog,mat-dialog-container')&&!uploadDialog(t)&&!atEditor)return;
 stop(e);if(e.type==='drop')capture([...dt.files],dt.getData('text/plain'),{dropTarget:t,sourceField});else dt.dropEffect='copy';
}
for(const type of ['paste','beforeinput','dragenter','dragover','drop','click','vt-local-picker','input','change'])window.addEventListener(type,intercept,true);
function insertText(e,j,text){
 if(!text)return;
 if(!e)throw Error('Open het chatvak om de gecontroleerde tekst in te voegen.');
 const before=value(e),same=e===j.ed&&before===j.initial;e.focus();
 if(e instanceof HTMLTextAreaElement){const [a,b]=same&&Array.isArray(j.caret)?j.caret:[before.length,before.length];e.setSelectionRange(a,b);}
 else{const sel=getSelection(),r=document.createRange();if(same&&j.caret?.startContainer&&e.contains(j.caret.commonAncestorContainer)){sel.removeAllRanges();sel.addRange(j.caret);}
  else{r.selectNodeContents(e);r.collapse(false);sel.removeAllRanges();sel.addRange(r);}}
 if(!document.execCommand('insertText',false,text)||!value(e).replace(/\s+/g,' ').includes(text.replace(/\s+/g,' ').trim()))throw Error(service.name+' kon de gecontroleerde tekst niet bevestigen.');
}
function attachmentOccurrences(name){
 // A filename in an error notification, hidden template or file input isn't a draft attachment.
 const rejected='[role="alert"],[aria-live="assertive"],[data-type="error"],[data-state="error"],[hidden],script,style';
 const usable=el=>el&&!el.closest(rejected)&&visible(el);
 let count=0;
 const root=document.body;
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 for(let node=walker.nextNode();node;node=walker.nextNode()){
  if(node.nodeValue.includes(name)&&usable(node.parentElement))count++;
 }
 return count+[...root.querySelectorAll('[aria-label],[title],[alt]')].filter(el=>
  [el.ariaLabel,el.title,el.alt].some(label=>label?.includes(name))&&usable(el)).length;
}
function accepts(input,file){
 const rules=input.accept.toLowerCase().split(',').map(s=>s.trim());
 return rules.some(s=>!s||s==='*/*'||s===file.type||s==='.'+file.name.split('.').pop()||s.endsWith('/*')&&file.type.startsWith(s.slice(0,-1)));
}
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function labeledButton(root,pattern){
 return [...root.querySelectorAll('button,[role="button"],[role="menuitem"],label')].find(b=>visible(b)&&!b.disabled&&[b.ariaLabel,b.title,b.innerText].some(v=>pattern.test((v||'').trim())));
}
async function notebookPicker(file,route){
 const candidates=()=>[...document.querySelectorAll('input[type="file"]')].find(p=>eligiblePicker(p)&&accepts(p,file));
 const dialog=()=>[...document.querySelectorAll('[role="dialog"],dialog,mat-dialog-container')].find(d=>visible(d)&&uploadDialog(d));
 if(!dialog()){
  const add=labeledButton(document,/^(?:add\s+|\+\s*)?(?:add (?:a )?sources?|bron(?:nen)? toevoegen|toevoegen van bronnen)$/i);
  if(!add)return null;
  add.click();
  for(let i=0;i<24&&!dialog()&&!candidates()&&location.href===route;i++)await pause(75);
 }
 if(location.href!==route)return null;
 if(candidates())return candidates();
 const modal=dialog();
 if(!modal)return null;
 const local=labeledButton(modal,/^(?:upload (?:a |local )?(?:files?|sources?)|choose files?|select files?|bestanden? (?:kiezen|uploaden|selecteren)|upload bestanden?|browse files?)$/i);
 if(!local)return null;
 // Capture a lazily created native picker without opening a second OS dialog.
 let input;
 requestedPicker=p=>{if(accepts(p,file))input=p;};
 try{
  local.click();
  for(let i=0;i<20&&!input&&!candidates()&&location.href===route;i++)await pause(75);
  return input||candidates();
 }finally{requestedPicker=null;}
}
async function insert(j,m){
 if(j.route!==location.href||!scopeReady())throw Error('Het oorspronkelijke gesprek is gewijzigd. Je kunt het resultaat hier downloaden.');
 if(j.done)return {ok:true};
 if(transferring)throw Error('De overdracht loopt al.');
 transferring=true;
 try{
  if(m.text&&j.sourceField&&(!j.sourceField.isConnected||!visible(j.sourceField)))throw Error('Het veld voor de brontekst is gesloten. Je kunt de tekst hier kopiëren.');
  if(m.text&&j.sourceField&&m.files.length)throw Error('Voeg de brontekst en de bestandsbronnen elk vanuit hun eigen veld in. Je kunt hier ook downloaden.');
  if(m.text&&!j.sourceField&&!editor())throw Error('Het chatvak is niet beschikbaar. Je kunt de tekst hier kopiëren.');
  const e=editor();
  const guest=service.name==='ChatGPT'&&e?.id==='mobile-composer-prompt'&&[...document.querySelectorAll('a,button')].some(b=>b.offsetWidth&&/^(aanmelden|log in|sign in|se connecter)$/i.test(b.textContent.trim()));
  if(guest&&m.files.some(f=>!f.type.startsWith('image/')))throw Error('Meld je aan bij ChatGPT om documentbijlagen toe te voegen. Je kunt het bestand hier downloaden.');
  if(j.offered.size)throw Error('Er is al een bijlage aangeboden. Bekijk het oorspronkelijke tabblad voordat je opnieuw begint.');
  const all=[...document.querySelectorAll('input[type=file]')].filter(eligiblePicker);
  const near=e?.closest('form')||e?.parentElement;
  const picks=[j.picker,...all.filter(i=>near?.contains(i)),...all].filter(i=>i&&eligiblePicker(i));
  for(const file of m.files){
   if(location.href!==j.route)throw Error('Het oorspronkelijke gesprek is gewijzigd.');
   let picker=picks.find(p=>accepts(p,file)&&(p===j.picker||p.isConnected));
   const dropped=j.dropTarget?.isConnected?j.dropTarget:null;
   const target=service.notebook?(dropped&&(uploadDialog(dropped)||dropped.closest?.('source-panel,[data-dropzone]'))?dropped:null):dropped||editor();
   if(service.notebook&&!picker&&!target)picker=await notebookPicker(file,j.route);
   if(location.href!==j.route)throw Error('Het oorspronkelijke gesprek is gewijzigd.');
   if(!picker&&!target)throw Error('Open in '+service.name+' de lokale bestandskiezer voor een bron, of download het resultaat hier.');
   const dt=new DataTransfer();dt.items.add(file);
   const before=attachmentOccurrences(file.name);
   j.offered.add(file.name);
   if(picker){
    picker.files=dt.files;
    for(const type of ['input','change']){const event=new Event(type,{bubbles:true,composed:true});approved.add(event);picker.dispatchEvent(event);}
   }else{
    for(const type of ['dragenter','dragover','drop']){const event=new DragEvent(type,{bubbles:true,cancelable:true,composed:true,dataTransfer:dt});approved.add(event);target.dispatchEvent(event);}
   }
   for(let k=0;k<100&&attachmentOccurrences(file.name)<=before&&location.href===j.route;k++)await new Promise(r=>setTimeout(r,100));
   if(attachmentOccurrences(file.name)<=before)throw Error(service.name+' heeft de bijlage niet bevestigd. Bekijk het oorspronkelijke tabblad. Je kunt hier ook downloaden.');
  }
  if(location.href!==j.route)throw Error('Het oorspronkelijke gesprek is gewijzigd.');
  insertText(j.sourceField||editor(),j,m.text);fieldRoute=j.route;savedFields=m.fields;j.done=true;return {ok:true};
 }finally{transferring=false;}
}
chrome.runtime.onMessage.addListener((m,s,reply)=>{
 if(s.id!==chrome.runtime.id)return;
 if(m.op==='workspace'){capture([], '', {empty:true}).then(reply);return true;}
 const j=jobs.get(m.token);if(!j){reply({ok:false,error:'De oorspronkelijke invoer is verlopen.'});return;}
 if(m.op==='load'){reply({ok:true,files:j.files,text:j.text,scheme:j.scheme,fields:j.fields,sourceText:!!j.sourceField});return;}
 if(m.op==='discard'){jobs.delete(m.token);reply({ok:true});return;}
 if(m.op==='apply'){insert(j,m).then(reply,e=>reply({ok:false,error:e.message}));return true;}
});
})();

