// Local OOXML package editing. The original archive is never used as the output archive.
const wordPackage=(()=>{
 const W='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
 const R='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 const PKG='http://schemas.openxmlformats.org/package/2006/relationships';
 const CT='http://schemas.openxmlformats.org/package/2006/content-types';
 const A='http://schemas.openxmlformats.org/drawingml/2006/main';
 const M='http://schemas.openxmlformats.org/officeDocument/2006/math';
 const P='http://schemas.openxmlformats.org/presentationml/2006/main';
 const pptMime='application/vnd.openxmlformats-officedocument.presentationml.presentation';
 const wordMime='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
 const mainType='application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
 const xml=new XMLSerializer();
 const xmlParts=new Set('styles stylesWithEffects settings webSettings fontTable numbering header footer footnotes endnotes theme slide slideMaster slideLayout notesSlide notesMaster handoutMaster presProps viewProps tableStyles themeOverride'.split(' '));
 const stories=new Set('officeDocument header footer footnotes endnotes numbering slide slideMaster slideLayout notesSlide notesMaster handoutMaster'.split(' '));
 const ignored=new Set('commentAuthors authors tags comments commentsExtended commentsExtensible commentsIds commentsUserData people person customXml customXmlProps glossaryDocument attachedTemplate thumbnail printerSettings'.split(' '));
 const removeWord=new Set(('del moveFrom commentRangeStart commentRangeEnd commentReference annotationRef bookmarkStart bookmarkEnd '+ 
  'fldChar instrText delInstrText delText docVars mailMerge dataBinding recipientData attachedTemplate printerSettings '+ 
  'rsids proofErr permStart permEnd moveFromRangeStart moveFromRangeEnd moveToRangeStart moveToRangeEnd '+ 
  'customXmlInsRangeStart customXmlInsRangeEnd customXmlDelRangeStart customXmlDelRangeEnd smartTagPr customXmlPr').split(' '));
 const unsafe='Dit Office-bestand bevat een onderdeel dat niet veilig kan worden geanonimiseerd. Sla een kopie op als PDF en voeg die toe.';
 const malformed='Dit bestand kon niet als Office-document worden gelezen.';
 const fail=(message=unsafe)=>{throw new Error(message);};
 const elems=node=>Array.from(node.getElementsByTagName('*'));
 const childPath=(part,relPath)=>{
  if(!relPath||/[\\?#\u0000-\u001f]/.test(relPath)||/^[a-z][\w+.-]*:/i.test(relPath))fail();
  const path=(relPath.startsWith('/')?'':part.substring(0,part.lastIndexOf('/')+1))+decodeURIComponent(relPath);
  const parts=[];for(const piece of path.split('/')){if(!piece||piece==='.')continue;if(piece==='..'){if(!parts.length)fail();parts.pop();}else parts.push(piece);}
  return parts.join('/');
 };
 const dir=p=>p.slice(0,p.lastIndexOf('/')+1);
 const relFile=p=>dir(p)+'_rels/'+p.slice(dir(p).length)+'.rels';
 const isRel=a=>a.namespaceURI===R||a.namespaceURI==='urn:schemas-microsoft-com:office:office'&&a.localName==='relid';
 function parse(data){
  const utf16=data[0]===255&&data[1]===254?'utf-16le':data[0]===254&&data[1]===255?'utf-16be':'utf-8';
  const text=new TextDecoder(utf16,{fatal:true}).decode(data);
  if(/<!DOCTYPE|<!ENTITY/i.test(text))fail(malformed);
  const doc=new DOMParser().parseFromString(text,'application/xml');
  if(doc.getElementsByTagNameNS('*','parsererror').length)fail(malformed);
  const walk=doc.createTreeWalker(doc,NodeFilter.SHOW_COMMENT|NodeFilter.SHOW_PROCESSING_INSTRUCTION),remove=[];
  while(walk.nextNode())remove.push(walk.currentNode);for(const n of remove)n.remove();
  return doc;
 }
 async function archive(blob,ppt=false){
  const base=ppt?'ppt/presentation.xml':'word/document.xml';
  if(blob.size>128*1024*1024)fail('Dit Office-bestand is te groot om lokaal te verwerken.');
  const data=await blob.arrayBuffer();
  if(new Uint8Array(data)[0]!==80)fail('Beveiligd of ongeldig Office-bestand. Voeg een onbeveiligde kopie toe.');
  let zip;try{zip=await JSZip.loadAsync(data);}catch{fail(malformed);}
  const files=Object.values(zip.files).filter(e=>!e.dir);
  if(files.length>4000||files.some(e=>e._data.uncompressedSize>80*1024*1024)||files.reduce((a,e)=>a+e._data.uncompressedSize,0)>220*1024*1024)fail('Dit Office-bestand is te groot om lokaal te verwerken.');
  const entry=name=>zip.file(name)||fail(malformed);
  const read=async name=>parse(await entry(name).async('uint8array'));
  const types=await read('[Content_Types].xml'),overrides=new Map(),defaults=new Map();
  for(const n of types.documentElement.children){if(n.localName==='Override')overrides.set(decodeURIComponent(n.getAttribute('PartName')).slice(1),n.getAttribute('ContentType'));else if(n.localName==='Default')defaults.set(n.getAttribute('Extension').toLowerCase(),n.getAttribute('ContentType'));}
  const type=name=>overrides.get(name)||defaults.get(name.split('.').at(-1).toLowerCase());
  if(type(base)!==(ppt?pptMime+'.main+xml':mainType)||!zip.file(base))fail('Kies een gewoon .docx- of .pptx-bestand zonder macro’s.');
  return {zip,read,type};
 }
 // Keep offsets in original Word text, including formatting boundaries and combining characters.
 function ranges(text,rules,filename=false){
  if(!text||!rules.length)return [];
  let folded='';const starts=[],ends=[];
  for(const m of text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)){
   for(const ch of m[0].normalize('NFKC')){
    if(/\s/u.test(ch)&&folded.endsWith(' ')){ends[ends.length-1]=m.index+m[0].length;continue;}
    const c=/\s/u.test(ch)?' ':ch;folded+=c;
    for(let k=0;k<c.length;k++){starts.push(m.index);ends.push(m.index+m[0].length);}
   }
  }
  return intervals(folded,rules,0,false,filename).map(h=>({a:starts[h.a],b:ends[h.b-1],values:[...h.owners]}));
 }
 function textStory(doc,rules,apply,marks){
  let text='';const slots=[];
  const visit=doc.createTreeWalker(doc,NodeFilter.SHOW_ELEMENT);
  while(visit.nextNode()){
   const e=visit.currentNode,ns=e.namespaceURI,k=e.localName;
   if((ns===W||ns===A)&&['p','tab','br','cr','ptab'].includes(k)){text+=' ';continue;}
   if(ns===W&&k==='noBreakHyphen'){text+='‑';continue;}
   if((ns===W||ns===A||ns===M)&&k==='t'){slots.push({e,a:text.length,b:text.length+e.textContent.length});text+=e.textContent;}
  }
  const hits=ranges(text,rules);
  if(apply&&hits.length){
   let i=0;for(const [node,slot] of slots.entries()){
    while(i<hits.length&&hits[i].b<=slot.a)i++;
    let pos=slot.a,out='';
    for(let j=i;j<hits.length&&hits[j].a<slot.b;j++){
     const hit=hits[j],a=Math.max(hit.a,slot.a),b=Math.min(hit.b,slot.b);if(b<=a)continue;
     out+=text.slice(pos,a);
     if(hit.a===a){
      const mask=replacement(rules);
      if(marks)marks.push({node,start:out.length,mask,value:text.slice(hit.a,hit.b)});
      out+=mask;
     }
     pos=b;
    }
    if(pos!==slot.a)slot.e.textContent=out+text.slice(pos,slot.b);
   }
  }
  return {hits,text};
 }
 function replacement(rules){return intervals('XXX',rules,0,true).length?'███':'XXX';}
 // Keep ordinary page counters live in headers and footers. Other fields retain their displayed text.
 function pageFields(doc,rules){
  const keep=new Set(),stack=[];
  const safe=code=>/^\s*(?:PAGE|NUMPAGES|SECTION|SECTIONPAGES)(?:\s+\\\*\s+(?:MERGEFORMAT|Arabic|Roman|alphabetic))*\s*$/i.test(code)&&!ranges(code,rules).length;
  for(const e of elems(doc)){
   if(e.namespaceURI!==W)continue;
   if(e.localName==='fldSimple'&&safe(e.getAttributeNS(W,'instr')||'')){keep.add(e);continue;}
   if(e.localName==='instrText'){if(stack.length&&!stack.at(-1).separated){stack.at(-1).code+=e.textContent;stack.at(-1).nodes.push(e);}continue;}
   if(e.localName!=='fldChar')continue;
   const kind=e.getAttributeNS(W,'fldCharType');
   if(kind==='begin'){stack.push({nodes:[e],code:'',separated:false});continue;}
   if(!stack.length)continue;
   const field=stack.at(-1);field.nodes.push(e);
   if(kind==='separate')field.separated=true;
   if(kind==='end'){stack.pop();if(safe(field.code)){for(const n of field.nodes){keep.add(n);if(n.localName==='fldChar')n.replaceChildren();}}}
  }
  return keep;
 }
 function scrub(doc,rules,preservePageFields){
  // Office stores an SVG and a legacy bitmap for the same picture. Use the primary
  // picture, then drop the fallback relationship and the original SVG at export.
  for(const svg of Array.from(doc.getElementsByTagNameNS('*','svgBlip'))){
   const primary=svg.getAttributeNS(R,'embed'),ext=svg.parentElement,blip=ext?.parentElement?.parentElement;
   if(!primary||ext.localName!=='ext'||blip?.localName!=='blip'||blip.namespaceURI!==A)fail();
   blip.setAttributeNS(R,'r:embed',primary);ext.remove();
  }
  const keep=preservePageFields?pageFields(doc,rules):new Set();
  for(const e of elems(doc)){
   if(!e.isConnected)continue;
   const k=e.localName,ns=e.namespaceURI;
   if(ns===W&&['altChunk','object','subDoc','binData','pictMovie','control','contentPart'].includes(k)||['OLEObject','embeddedFont','blipFill3D','ink','script','model3d','svgBlip'].includes(k))fail();
   if(!keep.has(e)&&(ns===W&&(removeWord.has(k)||k.endsWith('PrChange')||['numberingChange','cellIns','cellDel','cellMerge'].includes(k))||['dataBinding','people','signatureLine','docId'].includes(k))){e.remove();continue;}
   if(!keep.has(e)&&ns===W&&['ins','moveTo','fldSimple','customXml','smartTag'].includes(k)){e.replaceWith(...Array.from(e.childNodes));continue;}
   if(ns===W&&k==='r'&&Array.from(e.firstElementChild?.children||[]).some(x=>x.namespaceURI===W&&['vanish','webHidden','specVanish'].includes(x.localName)&&!['0','false','off'].includes(x.getAttributeNS(W,'val')))){e.remove();continue;}
   for(const a of Array.from(e.attributes)){
    if(a.namespaceURI==='http://www.w3.org/2000/xmlns/')continue;
    const attr=a.localName;
    if(['author','initials','userId','email','dateUtc','providerId','descr','description','title','tooltip'].includes(attr)||/^rsid/i.test(attr)){e.removeAttributeNode(a);continue;}
    if(['docPr','cNvPr'].includes(k)&&attr==='name'){a.value='Afbeelding';continue;}
    if(ns===P&&k==='cSld'&&attr==='name'){a.value=replaced(a.value,rules);continue;}
    if(!isRel(a)&&!a.namespaceURI?.includes('/xmlns')&&ranges(a.value,rules).length){
     if(['val','label','name'].includes(attr)&&['tag','alias','lvlText','name','listItem','textpath'].includes(k))a.value=replaced(a.value,rules);
     else if(!/^[-+.\d]+$/.test(a.value))fail('Een opgegeven waarde staat ook in een interne Office-instelling. Sla een kopie op als PDF om die veilig te anonimiseren.');
    }
   }
  }
 }
 function replaced(text,rules){
  let value=text;for(const h of ranges(text,rules).reverse())value=value.slice(0,h.a)+replacement(rules)+value.slice(h.b);return value;
 }
 const relationNodes=d=>Array.from(d.documentElement.children).filter(r=>r.namespaceURI===PKG&&r.localName==='Relationship');
 function newXml(ns,root){return document.implementation.createDocument(ns,root);}
 function addNode(doc,ns,k,attrs){
  const el=doc.createElementNS(ns,k);for(const [key,v] of Object.entries(attrs))el.setAttribute(key,v);doc.documentElement.append(el);
 }
 async function run(file,fields,check,ppt){
  const base=ppt?'ppt/presentation.xml':'word/document.xml',mime=ppt?pptMime:wordMime;
  const targets=[],previewParts=new Map();
  const input=await archive(file,ppt),output=new JSZip(),types=newXml(CT,'Types'),root=newXml(PKG,'Relationships'),rules=searchRules(fields);
  const hits=[],queued=[{path:base,kind:'officeDocument'}],seen=new Set(),images=new Map();
  
  addNode(types,CT,'Default',{Extension:'rels',ContentType:'application/vnd.openxmlformats-package.relationships+xml'});
  const inputRoot=await input.read('_rels/.rels');
  const main=relationNodes(inputRoot).filter(r=>r.getAttribute('Type')===R+'/officeDocument'&&r.getAttribute('TargetMode')!=='External'&&childPath('',r.getAttribute('Target'))===base);
  if(main.length!==1)fail(malformed);
  addNode(root,PKG,'Relationship',{Id:'rId1',Type:R+'/officeDocument',Target:base});
  const write=(name,data,type)=>{output.file(name,data,{createFolders:false});if(type)addNode(types,CT,'Override',{PartName:'/'+name,ContentType:type});};
  write('_rels/.rels',xml.serializeToString(root));
  for(let i=0;i<queued.length;i++){
   check();const {path,kind}=queued[i];if(seen.has(path))continue;seen.add(path);
   const doc=await input.read(path);
   if(kind==='officeDocument'&&(ppt?(doc.documentElement.namespaceURI!==P||doc.documentElement.localName!=='presentation'):(doc.documentElement.namespaceURI!==W||doc.documentElement.localName!=='document'||!doc.getElementsByTagNameNS(W,'body').length)))fail(malformed);
   scrub(doc,rules,!fields.some(f=>/^\d+$/.test(f.value.trim())));
   if(stories.has(kind)){const marks=[],story=textStory(doc,rules,true,marks);if(marks.length)previewParts.set(path,marks);hits.push(...story.hits.map(h=>({value:h.values[0],values:h.values})));if(textStory(doc,rules,false).hits.length)fail();}
   const refs=new Map();
   for(const e of elems(doc)){
    for(const attr of Array.from(e.attributes))if(isRel(attr)){const values=refs.get(attr.value)||[];values.push(attr);refs.set(attr.value,values);}
    if(e.childElementCount===0&&e.textContent.trim()&&ranges(e.textContent,rules).length)fail();
   }
   const relPath=relFile(path),outRels=newXml(PKG,'Relationships');
   if(input.zip.file(relPath))for(const r of relationNodes(await input.read(relPath))){
    const type=r.getAttribute('Type'),kind=type.split('/').at(-1),id=r.getAttribute('Id'),ref=refs.get(id)||[],target=r.getAttribute('Target');
    refs.delete(id);
    if(ignored.has(kind)||kind==='hyperlink'){
     for(const a of ref)a.ownerElement.removeAttributeNode(a);
     continue;
    }
    if(r.getAttribute('TargetMode')==='External')fail('Dit Office-bestand gebruikt extern gekoppelde inhoud. Sluit die in het bestand in of sla het als PDF op.');
    const part=childPath(path,target);
    if(kind==='image'){
     if(!ref.length)continue;
     if(!['image/png','image/jpeg','image/webp','image/bmp','image/gif','image/svg+xml'].includes(input.type(part)))fail('Dit Office-bestand gebruikt een afbeeldingstype dat niet veilig kan worden bewerkt. Sla het op als PDF.');
     if(!images.has(part)){
      const source=input.zip.file(part)||fail(malformed),result=await analyzePicture(await source.async('blob'),fields,input.type(part));check();
      const name=(ppt?'ppt':'word')+'/media/image'+(images.size+1)+'.png';
      const slide=path.match(/^ppt\/slides\/slide(\d+)\.xml$/);
      const section=slide?'Dia '+slide[1]+' · ':path.includes('/slideMaster')?'Diamodel · ':path.includes('/slideLayout')?'Dia-indeling · ':'';
      targets.push(pictureTarget(result,section+'Afbeelding '+(images.size+1),name));images.set(part,name);write(name,result.bytes,'image/png');
      hits.push(...result.hits);
     }
     addNode(outRels,PKG,'Relationship',{Id:id,Type:R+'/image',Target:'/'+images.get(part)});continue;
    }
    if(!xmlParts.has(kind)||!part.startsWith(ppt?'ppt/':'word/')||!part.endsWith('.xml'))fail();
    if(!ref.length&&['header','footer'].includes(kind))continue;
    if(ranges(part.replace(/[/.]/g,' '),rules).length)fail();
    if(!input.type(part)?.endsWith('+xml'))fail(malformed);
    queued.push({path:part,kind});addNode(outRels,PKG,'Relationship',{Id:id,Type:type,Target:'/'+part});
   }
   if(refs.size)fail('Een koppeling in het Word-document is onvolledig. Sla een nieuwe kopie op als .docx of PDF.');
   if(outRels.documentElement.childElementCount)write(relPath,xml.serializeToString(outRels));
   write(path,xml.serializeToString(doc),input.type(path));
  }

  write('[Content_Types].xml',xml.serializeToString(types));
  const blob=await output.generateAsync({type:'blob',mimeType:mime,compression:'DEFLATE'});check();
  // Reopen the new archive, validate story text and relationships independently of the in-memory edit.
  const saved=await archive(blob,ppt);
  for(const {path,kind} of queued){
   const doc=await saved.read(path);if(stories.has(kind)&&textStory(doc,rules,false).hits.length)fail();
   if(saved.zip.file(relFile(path)))for(const r of relationNodes(await saved.read(relFile(path))))if(!saved.zip.file(childPath(path,r.getAttribute('Target'))))fail(malformed);
  }
  return {blob,hits,targets,previewParts};
 }
 function markedTextNodes(doc){
  return Array.from(doc.getElementsByTagNameNS('*','t')).filter(e=>[W,A,M].includes(e.namespaceURI));
 }
 // Make the geometric reference from the sanitized package. Its temporary tags contain only indices.
 // The returned blob is consumed exclusively by the preview worker.
 async function wordReference(blob,parts){
  const archive=await JSZip.loadAsync(blob),values=[],token='VQ'+crypto.randomUUID().slice(0,8)+'Q';
  for(const [path,marks] of parts){
   const entry=archive.file(path);if(!entry)continue;
   const doc=parse(await entry.async('uint8array')),nodes=markedTextNodes(doc);
   for(const mark of [...marks].reverse()){
    const n=nodes[mark.node],text=n?.textContent;
    if(!n||text.slice(mark.start,mark.start+mark.mask.length)!==mark.mask)throw Error('Geen exacte vindplaats.');
    const i=values.push(mark)-1;
    n.textContent=text.slice(0,mark.start)+token+i+'Z'+text.slice(mark.start+mark.mask.length);
   }
   archive.file(path,xml.serializeToString(doc));
  }
  return {blob:await archive.generateAsync({type:'blob',mimeType:wordMime}),token,values};
 }
 async function slides(blob){
  const src=await archive(blob,true),pres='ppt/presentation.xml',doc=await src.read(pres);
  const links=new Map(relationNodes(await src.read(relFile(pres))).map(r=>[r.getAttribute('Id'),r]));
  const list=Array.from(doc.getElementsByTagNameNS(P,'sldId')).map(n=>{
   const r=links.get(n.getAttributeNS(R,'id'));if(!r||r.getAttribute('TargetMode')==='External')fail(malformed);
   return childPath(pres,r.getAttribute('Target'));
  });if(!list.length)fail(malformed);
  return {list,src};
 }
 async function slideView({list,src},index,parts){
  const path=list[index],doc=await src.read(path),marks=[],offsets=new Map(),paragraphs=[];
  let length=0;
  for(const p of doc.getElementsByTagNameNS(A,'p')){
   let line='';
   for(const t of p.getElementsByTagNameNS(A,'t')){offsets.set(t,length+line.length);line+=t.textContent;}
   if(line){paragraphs.push(line);length+=line.length+1;}
  }
  const text=paragraphs.join('\n'),source=parts?.get(path);
  if(source){
   const nodes=markedTextNodes(doc);
   for(const mark of source){
    const offset=offsets.get(nodes[mark.node]);if(offset!==undefined)marks.push({...mark,start:offset+mark.start});
   }
  }
  const images=[];if(src.zip.file(relFile(path))){
   const rels=relationNodes(await src.read(relFile(path)));
   for(const ref of doc.getElementsByTagNameNS(A,'blip')){
    const r=rels.find(v=>v.getAttribute('Id')===ref.getAttributeNS(R,'embed'));
    if(r&&r.getAttribute('TargetMode')!=='External'){
     const target=childPath(path,r.getAttribute('Target'));
     if(['image/png','image/jpeg','image/webp','image/bmp','image/gif','image/svg+xml'].includes(src.type(target)))images.push(target);
    }
   }
  }
  return {text,images,marks};
 }
 // Filenames often use separators instead of spaces. Keep the offsets in the original stem.
 function redactFileStem(stem,fields){
  const variants=[];
  for(const f of fields){
   if(f.kind==='dob'){
    const date=parseBirthDate(f.value);if(!date)continue;
    const d=String(date.day).padStart(2,'0'),m=String(date.month).padStart(2,'0');
    variants.push(d+m+date.year,date.year+m+d);
   }else if(['full','given','family','birth'].includes(f.kind)){
    // Match an entire hyphenated name written with filename separators, without deriving single names.
    for(const token of segments(f.value))if(/[-‐‑‒–]/u.test(token))variants.push(token.replace(/[-‐‑‒–]/gu,' '));
   }
  }
  const rules=searchRules([...fields,...variants.map(value=>({kind:'extra',value}))]);
  const hits=ranges(stem,rules,true);
  const words=stem.replace(/(?<=\d)_(?=\d)/gu,'-').replace(/_/gu,' ');
  hits.push(...ranges(words,rules,true));
  let spaced='';const offsets=[0];
  for(const m of stem.matchAll(/./gsu)){
   const ch=m[0],i=m.index;
   if(/\p{Lu}/u.test(ch)&&/\p{Ll}$/u.test(stem.slice(0,i))){spaced+=' ';offsets.push(i);}
   spaced+=/[._‐‑‒–—-]/u.test(ch)?' ':ch;
   for(let k=1;k<=ch.length;k++)offsets.push(i+k);
  }
  for(const h of ranges(spaced,rules,true))hits.push({a:offsets[h.a],b:offsets[h.b]});
  const merged=[];
  for(const hit of hits.sort((x,y)=>x.a-y.a||y.b-x.b)){
   const previous=merged.at(-1);
   if(previous&&previous.b>=hit.a)previous.b=Math.max(previous.b,hit.b);
   else merged.push({...hit});
  }
  let result=stem;
  for(const h of merged.reverse())result=result.slice(0,h.a)+replacement(rules)+result.slice(h.b);
  return result||'Document';
 }
 function redactText(text,fields){
  const rules=searchRules(fields),hits=ranges(text,rules);
  const result=replaced(text,rules);if(ranges(result,rules).length)fail('De tekst kon niet volledig geanonimiseerd worden.');
  let shift=0;const mask=replacement(rules);
  const marks=hits.map(({a,b})=>{const start=a+shift;shift+=mask.length-(b-a);return {start,mask,value:text.slice(a,b)};});
  return {result,marks,hits:hits.map(h=>({values:h.values,value:h.values[0]}))};
 }
 return {run,inspect:archive,slides,slideView,wordReference,redactText,redactFileStem};
})();
