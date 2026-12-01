const normal = s=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();
const word = c=>!!c&&/[\p{L}\p{M}\p{N}_]/u.test(c);
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const particles=new Set("aan af bij de den der des di du el het in la le op ten ter te tot uit van von voor d l 't ’t t".split(' '));
const titles=new Set(['dr','dokter','prof','mr','mevr','dhr','ir','ing']);
const segments=s=>s.normalize('NFC').trim().split(/\s+/u).map(t=>t.replace(/^[,.;:()]+|[,.;:()]+$/gu,'')).filter(t=>/^\p{L}[\p{L}\p{M}]*(?:['’ʼ‐‑‒–-][\p{L}\p{M}]+)*$/u.test(t));
const useful=s=>[...s.replace(/\P{L}/gu,'')].length>=2&&!particles.has(normal(s))&&!titles.has(normal(s));
const initial=s=>[...s][0]?.toLocaleUpperCase('nl-BE')||'';
const nameLiteral=s=>esc(s.normalize('NFKC').trim().replace(/\s+/gu,' ')).replace(/['’ʼ]/g,"['’ʼ]").replace(/[-‐‑‒–]/g,'[-‐‑‒–]');
const dutchMonths=[
 ['januari','jan'],['februari','feb'],['maart','mrt'],['april','apr'],
 ['mei'],['juni','jun'],['juli','jul'],['augustus','aug'],
 ['september','sept','sep'],['oktober','okt'],['november','nov'],['december','dec']
];
function parseBirthDate(value){
 const text=normal(value).replace(/[‐‑‒–]/gu,'-');
 let day,month,year;
 const numeric=text.match(/^(\d{1,2})\s*([./-])\s*(\d{1,2})\s*\2\s*(\d{4})$/);
 const iso=text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
 const named=text.match(/^(\d{1,2}) ([a-z]+)\.? (\d{4})$/);
 if(numeric){day=+numeric[1];month=+numeric[3];year=numeric[4];}
 else if(iso){day=+iso[3];month=+iso[2];year=iso[1];}
 else if(named){day=+named[1];month=dutchMonths.findIndex(forms=>forms.includes(named[2]))+1;year=named[3];}
 else return null;
 const leap=+year%4===0&&(+year%100!==0||+year%400===0);
 const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
 return +year>0&&month>=1&&month<=12&&day>=1&&day<=days[month-1]?{day,month,year}:null;
}
function birthDatePattern({day,month,year}){
 const flexible=n=>n<10?'0?'+n:String(n);
 const d=flexible(day),m=flexible(month),names=dutchMonths[month-1].join('|');
 const numeric=d+' ?([./‐‑‒–-]) ?'+m+' ?\\1 ?'+year;
 const iso=year+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
 return '(?:'+numeric+'|'+iso+'|'+d+' (?:'+names+')\\.? '+year+')';
}
const addressDash='[-‐‑‒–—]';
const unitLabel='(?:bus|bte\\.?|bo[iî]te|box|appartement|app\\.?|apt\\.?)';
const unitSep='(?:\\s*/\\s*|\\s*,?\\s*'+unitLabel+'\\s*[.:#]?\\s*)';
const unitId='(?:[a-z]{1,2}\\d+|\\d+[a-z]{0,2}|[a-z])(?:[.\\/-][a-z0-9]+)*';
const suffix='(?:bis|ter|quater|[a-z])';
const houseId='\\d{1,5}(?:\\s*(?:'+addressDash+'\\s*)?'+suffix+')?';
const streetNumber='(?:(?:huis(?:nr\\.?|nummer)|n(?:r\\.?|ummer|[°ºo]\\.?))\\s*)?';
const addressSep='(?:\\s*[,;·]\\s*|\\s+'+addressDash+'\\s+|\\s+)';
const countryPrefix='(?:(?:BE|B)\\s*'+addressDash+'\\s*)?';
const cityText="[\\p{L}\\p{M}'’ʼ.\\-‐‑– ]+";
const numberEnd='(?![\\p{L}\\p{M}\\p{N}_]|\\s*'+addressDash+'\\s*[\\p{L}\\p{N}])';
const unitEnd='(?![\\p{L}\\p{M}\\p{N}_]|[./-][a-z0-9])';
const moreUnit='(?!\\s*/\\s*[\\p{L}\\p{N}]|\\s*,?\\s*'+unitLabel+'(?=[\\s.:#=\\d])\\s*[.:#=]?\\s*[\\p{L}\\p{N}])';
const previousUnit=new RegExp(unitSep+unitId+'[\\s,;·–-]+$','iu');
const moreSuffix='(?!\\s+(?!B\\s*'+addressDash+'\\s*\\d{4})(?:bis|ter|quater|[a-z])(?![\\p{L}\\p{M}\\p{N}_]))';
const compact=s=>s.normalize('NFKC').replace(/\s+/gu,' ').trim();
const addressAccents=['aàáâä','cç','eèéêë','iìíîï','oòóôö','uùúûü','yÿ'];
const spellChar=c=>{
 const group=addressAccents.find(g=>g.includes(c.toLowerCase()));
 return group?'['+group+']':esc(c);
};
function spellAddress(s){
 return [...s].map(c=>/\s/u.test(c)?'\\s+':/['’ʼ]/u.test(c)?"['’ʼ]":/[-‐‑‒–—]/u.test(c)?addressDash:spellChar(c)).join('');
}
function streetPattern(street){
 let s=street,prefix='',ending='';
 const french=/^(avenue|av\.|boulevard|bd\.|chauss[ée]e|ch[ée]e\.|place|pl\.)\s+/iu.exec(s);
 if(french){
  const forms=/^av/i.test(french[1])?'(?:avenue|av\\.?)':/^b/i.test(french[1])?'(?:boulevard|bd\\.?)':/^ch/i.test(french[1])?'(?:chauss[ée]e|ch[ée]e\\.?)':'(?:place|pl\\.?)';
  prefix=forms+'\\s+';s=s.slice(french[0].length);
 }else{
  const saint=/^(sint|st\.?)(?:\s*[-‐‑‒–]\s*|\s+)/iu.exec(s);
  if(saint){prefix='(?:sint|st\\.?)(?:\\s*'+addressDash+'\\s*|\\s+)';s=s.slice(saint[0].length);}
 }
 for(const [full,abbr] of [['steenweg','stwg'],['straat','str'],['laan','ln'],['plein','pl']]){
  const m=new RegExp('(?:'+full+'|'+abbr+'\\.?)$','iu').exec(s);
  if(m){ending='(?:'+full+'|'+abbr+'\\.?)';s=s.slice(0,m.index);break;}
 }
 return prefix+spellAddress(s)+ending;
}
function parseAddress(value){
 let raw=value.normalize('NFKC').trim().replace(/\r\n?/gu,'\n');
 if(!raw)return {mode:'empty'};
 if(!/\p{L}/u.test(raw)||new RegExp('^(?:'+unitLabel+'\\s*)?'+unitId+'$','iu').test(compact(raw)))return {mode:'invalid'};
 if(raw.length>350)return {mode:'literal'};
 // A postal line may precede the street line on printed labels.
 const lines=raw.split(/[,;\n]+/u).map(compact).filter(Boolean);
 if(lines.length===2&&new RegExp('^'+countryPrefix+'\\d{4}\\s+'+cityText+'$','iu').test(lines[0])&&/\d/u.test(lines[1]))raw=lines[1]+', '+lines[0];
 let s=compact(raw),country='',city='',zip='';
 const tail=s.match(/(?:[\s,;]+)(België|Belgie|Belgique|Belgien|Belgium)$/iu);
 if(tail){country=tail[1];s=s.slice(0,tail.index).trim();}
 const postal=new RegExp('(?:^|[\\s,;]+)'+countryPrefix+'([1-9]\\d{3})[\\s,]+('+cityText+')$','iu').exec(s);
 if(postal){zip=postal[1];city=postal[2].trim();s=s.slice(0,postal.index).trim();}
 else if(/[,;\n]/u.test(raw)&&/[\p{L}].*\d/u.test(s)&&/[,;]\s*[1-9]\d{3}$/u.test(s)){
  const code=/[,;]\s*([1-9]\d{3})$/u.exec(s);zip=code[1];s=s.slice(0,code.index).trim();
 }else{
  const cityOnly=new RegExp('[,;]\\s*('+cityText+')$','u').exec(s);
  if(cityOnly&&/\p{L}/u.test(s.slice(0,cityOnly.index))&&/\d/u.test(s.slice(0,cityOnly.index))&&!new RegExp('^'+unitLabel+'\\s+','iu').test(cityOnly[1])){city=cityOnly[1].trim();s=s.slice(0,cityOnly.index).trim();}
 }
 if(!s&&zip)return {mode:'postal',zip,city,country};
 let unit='';
 const bus=new RegExp(unitSep+'('+unitId+')$','iu').exec(s);
 if(bus&&/\d/u.test(s.slice(0,bus.index))){unit=bus[1];s=s.slice(0,bus.index).trim();}
 const normalOrder=new RegExp('^(.+?)(?:\\s*,\\s*|\\s+|(?<=\\.)(?=\\d))'+streetNumber+'('+houseId+')$','iu').exec(s);
 const inverse=new RegExp('^('+houseId+')(?:\\s*,\\s*|\\s+)(.+)$','iu').exec(s);
 let street,number;
 if(normalOrder){street=normalOrder[1];number=normalOrder[2];}
 else if(inverse){number=inverse[1];street=inverse[2];}
 else return {mode:'literal'};
 if(!/\p{L}/u.test(street)||!/^['’\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}'’ʼ.\s\-‐‑‒–—]*$/u.test(street))return {mode:'literal'};
 return {mode:'street',street,number,unit,city,zip,country};
}
function addressRules(value,add){
 const p=parseAddress(value);
 if(p.mode==='invalid')throw Error('Vul bij Adres een straatnaam of een postcode met gemeente in.');
 if(p.mode==='empty')return;
 if(p.mode==='literal'){add(esc(compact(value)));return;}
 const locality=p.city?(p.zip?countryPrefix+p.zip+'[\\s,]+':'')+spellAddress(p.city):'';
 const country=p.country?'(?:'+addressSep+'(?:Belgi[eë]|Belgique|Belgien|Belgium))?':'';
 const joinFields='[\\s,;|·]+',colon='\\s*[:=]\\s*';
 const postalLabel='(?:postcode|postnummer|code postal)'+colon;
 const cityLabel='(?:gemeente|woonplaats|plaats|commune|ville)'+colon;
 const postalFields=start=>'('+start+postalLabel+')('+countryPrefix+p.zip+')('+joinFields+cityLabel+')('+spellAddress(p.city)+')';
 if(p.zip&&p.city){
  add(locality+country,p.mode==='postal'?'address':'postalPart');
  add(postalFields('\\b'),p.mode==='postal'?'addressFields':'postalFields');
 }
 if(p.mode==='postal')return;
 const [,digits,letter]=p.number.match(/^(\d+)(.*)$/u);
 const house=esc(digits)+(letter?'\\s*(?:'+addressDash+'\\s*)?'+esc(letter.replace(/[-‐‑‒–—\s]/gu,'')):'')+numberEnd;
 const box=unitSep+(p.unit?esc(p.unit):unitId)+unitEnd;
 const ending='(?:'+box+')?'+moreUnit+(!letter?moreSuffix:'');
 const street=streetPattern(p.street),join='(?:\\s*,\\s*|\\s*'+streetNumber+')';
 const building=street+join+house+ending;
 // If a different postal code is printed immediately after the building, avoid a partial hit.
 const otherPostal='(?![\\s,;]+(?:'+addressDash+'\\s*)?'+countryPrefix+'[1-9]\\d{3}(?![\\p{L}\\p{N}]))';
 add(building+(p.zip?otherPostal:''));
 if(locality){add(building+addressSep+locality+country);add(locality+addressSep+building);}
 if(p.zip){
  if(p.city)add(building+addressSep+spellAddress(p.city)+country);
  const end='(?![\\p{L}\\p{N}])'+(p.city?'(?!\\s+'+spellAddress(p.city)+'[\\p{L}\\p{M}\\p{N}])':'');
  add(building+addressSep+countryPrefix+p.zip+end);
 }
 const front=house+ending+'(?:\\s*,\\s*|\\s+)'+street+'(?:'+box+')?'+moreUnit;
 const anotherNumber='(?!\\s*,?\\s*'+streetNumber+'\\d)';
 add(front+anotherNumber+(p.zip?otherPostal:''));
 if(locality)add(front+addressSep+locality+country);
 // Printed forms often keep their labels between the values. Capture them separately.
 const buildingFields='(\\b(?:straat(?:naam)?|rue)'+colon+')('+street+')('+joinFields+'(?:huisnummer|huisnr\\.?|nummer|nr\\.?|numéro|n[°ºo])'+colon+')('+house+')';
 const unitFields='(?:('+joinFields+unitLabel+'\\s*[:=]?\\s*)('+(p.unit?esc(p.unit):unitId)+unitEnd+'))?';
 const form=buildingFields+unitFields+moreUnit+(!letter?moreSuffix:'');
 add(form+(p.zip?'(?!'+joinFields+postalLabel+'[1-9]\\d{3})':''),'addressFields');
 if(p.zip&&p.city)add(form+postalFields(joinFields),'addressFields');
}

const registryGap = '[ \\t]*(?:[./‐‑‒–—-][ \\t]*)?';
const registryPattern = ['\\d{2}', '\\d{2}', '\\d{2}', '\\d{3}', '\\d{2}'].join(registryGap);

const registryToken = new RegExp('(?<![\\p{L}\\p{N}+])' + registryPattern + '(?![\\p{L}\\p{N}])', 'gu');
const printedRegistry = /^\d{2}\D+\d{2}\D+\d{2}\D+\d{3}\D+\d{2}$/u;
const ibanToken = /\bBE(?:[ -]?\d){14}(?!\d)/giu;

function validRegistryNumber(raw) {
 const digits = raw.replace(/\D/g, '');
 const month = Number(digits.slice(2, 4)), day = Number(digits.slice(4, 6));
 const serial = Number(digits.slice(6, 9));
 // The register also issues numbers for incomplete dates, with a zero month or day.
 if (month > 12 || day > 31 || serial < 1 || serial > 998) return false;
 const prefix = digits.slice(0, 9), check = Number(digits.slice(9));
 const after2000 = 97 - Number('2' + prefix) % 97 === check;
 if (!after2000 && 97 - Number(prefix) % 97 !== check) return false;
 if (!month || !day) return true;
 const year = (after2000 ? 2000 : 1900) + Number(digits.slice(0, 2));
 return day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function* phoneIntervals(text) {
 if (!/[0+]/u.test(text) || !/\d{2}/u.test(text)) return;
 // Keep other identifier switches independent, including when a group resembles a local number.
 // Equal-length masks preserve offsets for PDF glyphs, Office text runs and filenames.
 text = text.replace(ibanToken, token => ' '.repeat(token.length)).replace(registryToken, token =>
  validRegistryNumber(token) || printedRegistry.test(token) ? ' '.repeat(token.length) : token);
 for (const match of libphonenumber.searchPhoneNumbersInText(text, 'BE')) {
  const part = text.slice(match.startsAt, match.endsAt);
  if (/^\(?\s*(?:0|\+)/u.test(part)) yield [match.startsAt, match.endsAt];
 }
 // A PDF table may put two contact numbers in one long run of digits and spaces.
 // Recover complete Belgian numbers even when the international matcher skips that run.
 const domestic = /(?<![\p{L}\p{M}\p{N}+])0(?:4[5-9]\d(?:[ ./‐‑–-]?\d){6}|[1-9](?:[ ./‐‑–-]?\d){7})(?![\p{L}\p{M}\p{N}]|[./‐‑–-]\d)/gu;
 for (const match of text.matchAll(domestic)) {
  const a = match.index, b = a + match[0].length;
  if (/\d[./‐‑–-]$/u.test(text.slice(Math.max(0, a - 2), a))) continue;
  if (libphonenumber.isValidPhoneNumber(match[0], 'BE')) yield [a, b];
 }
}

function searchRules(fields){
 fields=fields.map(f=>typeof f==='string'?{value:f,kind:'extra'}:f);
 const rules=new Map();
 const add=(source,sensitive,owners,style='word')=>{
  if(!source)return;const key=source+'|'+sensitive+'|'+style;let item=rules.get(key);
  if(!item){item={re:new RegExp(source,'gu'+(sensitive?'':'i')),owners:new Set(),style};rules.set(key,item);}
  owners.forEach(i=>item.owners.add(i));
 };
 for(const [i,f] of fields.entries())if(f.kind==='automatic'){
  if(f.value==='email'||f.value==='auto')add("[a-z0-9_%+.-]+@[a-z0-9-]+(?:\\.[a-z0-9-]+)+",false,[i],'extra');
  if(f.value==='iban'||f.value==='auto')add("BE(?:[ -]?\\d){14}(?![ -]?\\d)",false,[i],'belgianIban');
  if(f.value==='rrn')add(registryPattern,true,[i],'registry');
  if(f.value==='phone')rules.set('phone',{owners:new Set([i]),style:'phone'});
 }
 let givens=[],families=[],fulls=[];
 function meaningfulWords(s){return segments(s).filter(w=>!particles.has(normal(w))&&!titles.has(normal(w)));}
 fields.forEach((f,i)=>{
  const s=f.value.normalize('NFKC').trim().replace(/\s+/gu,' ');if(!s)return;
  if(f.kind==='automatic')return;
  if(f.kind==='address'){
   addressRules(f.value,(pattern,style='address')=>add(pattern,false,[i],style));return;
  }
  if(f.kind==='dob'){
   const date=parseBirthDate(s);
   if(!date)throw Error('Vul een geldige geboortedatum met een viercijferig jaar in.');
   add(birthDatePattern(date),false,[i],'extra');return;
  }
  if(f.kind==='roster'){
   for(const w of segments(s))if(useful(w))add(nameLiteral(w),false,[i]);
   for(const [given,family] of f.pairs){
    const g=nameLiteral(given),fName=nameLiteral(family),sep='(?:\\s*[,;]\\s*|\\s+)';
    add(g+sep+fName,false,[i]);add(fName+sep+g,false,[i]);
    for(const part of [given,family])if(meaningfulWords(part).some(useful))add(nameLiteral(part),false,[i]);
    fulls.push([{s:given,i},{s:family,i}]);
   }
   if(!f.pairs.length&&segments(s).some(useful))add(nameLiteral(s),false,[i]);
   return;
  }
  if(f.kind==='extra'){add(esc(s),false,[i],'extra');return;}
  const ws=segments(s);
  if(!/^\s*\p{L}\.?\s*$/u.test(s)&&ws.length)add(nameLiteral(s),false,[i]);
  for(const w of ws)if(useful(w))add(nameLiteral(w),false,[i]);
  if(f.kind==='given')givens.push({s,i});if(f.kind==='family'||f.kind==='birth')families.push({s,i});
  if(f.kind==='full'){
   let a='',b='';if(/,\s+/u.test(s)){[b,a]=s.split(',').map(s=>s.trim());}
   else{const chunks=s.split(' ').filter(z=>!titles.has(normal(z.replace(/\.$/,''))));if(chunks.length>=2){let k=chunks.length-1;while(k>0&&particles.has(normal(chunks[k-1])))k--;a=chunks.slice(0,k).join(' ');b=chunks.slice(k).join(' ');}}
   if(a&&b){fulls.push([{s:a,i},{s:b,i}]);for(const part of [a,b])if(meaningfulWords(part).some(useful))add(nameLiteral(part),false,[i]);}
  }
 });
 function pair(g,f){
  const given=meaningfulWords(g.s),fam=meaningfulWords(f.s);if(!given.length||!fam.length)return;
  const owners=[g.i,f.i],gseq=given.map(initial),fseq=fam.map(initial);
  if(gseq.length>8||fseq.length>8)return;
  const seqs=new Set([gseq[0],gseq.join('')]);
  const famTokens=segments(f.s),familyForms=new Set([f.s,...fam.filter(useful)]);
  const familyInitials=new Set([fseq[0],fseq.join(''),famTokens.map(initial).join('')]);
  if(famTokens[0]&&particles.has(normal(famTokens[0])))familyInitials.add(initial(famTokens[0]));
  for(const gcode of seqs){
   // A single initial is only meaningful together with a family name or family initial.
   const gparts=[...gcode].map(esc);const prefix=gparts.join('\\. ?');
   for(const family of familyForms){if(!meaningfulWords(family).some(useful))continue;
    // Scoped case handling: find the whole variant case-insensitively, validate the initial(s) separately.
    add(prefix+'(?:\\. ?| )'+nameLiteral(family),false,owners,'prefix:'+gcode);
   }
   for(const tail of familyInitials){const code=gcode+tail;if([...code].length<2||[...code].length>12)continue;
    add(esc(code),true,owners,'initials');add([...code].map(esc).join('\\. ?')+'\\.?',true,owners,'initials');}
  }
 }
 for(const [g,f] of fulls){pair(g,f);for(const s of families)pair(g,s);for(const n of givens)pair(n,f);}
 for(const g of givens)for(const f of families)pair(g,f);
 return [...rules.values()];
}
function intervals(str,rules,minLength=0,firstOnly=false,filename=false){
 const hits=[];for(const {re,owners,style} of rules){
  if(style==='phone'){
   for(const [a,b] of phoneIntervals(str)){
    if(b-a<minLength)continue;
    hits.push({a,b,owners:[...owners]});if(firstOnly)return hits;
   }
   continue;
  }
  re.lastIndex=0;let m;while((m=re.exec(str))){
  const a=m.index,b=a+m[0].length;if(!m[0].length)break;if(m[0].length<minLength)continue;
  if(word([...m[0]][0])&&word([...str.slice(Math.max(0,a-2),a)].at(-1))||word([...m[0]].at(-1))&&word(String.fromCodePoint(str.codePointAt(b)||0)))continue;
  if(style==='registry'&&!validRegistryNumber(m[0]))continue;
  if(style==='belgianIban'){
   const iban=m[0].replace(/[ -]/g,'').toUpperCase();
   if(BigInt(iban.slice(4)+'1114'+iban.slice(2,4))%97n!==1n)continue;
  }
  const left=str.slice(Math.max(0,a-80),a);
  if((style==='postalPart'||style==='postalFields')&&(/\b\d{1,6}(?:[-./\d]*\d)?\s*(?:bis|ter|quater|[a-z])?[\s,;·–-]+$/iu.test(left)||previousUnit.test(left)))continue;
  if(style==='postalPart'&&/^[,;]\s*[\p{L}'’][\p{L}\p{M}'’ .-]{1,75}\s+\d{1,5}\b/u.test(str.slice(b,b+90)))continue;
  if(style==='address'&&/\b(?:oude|nieuwe|grote|kleine|lange|korte|hoge|lage|eerste|tweede|derde)[\s-]+$/iu.test(left))continue;
  if(style==='addressFields'||style==='postalFields'){
   let offset=a;
   for(let i=1;i<m.length;i++){
    const part=m[i]||'';
    if(i%2===0&&part){hits.push({a:offset,b:offset+part.length,owners:[...owners]});if(firstOnly)return hits;}
    offset+=part.length;
   }
   continue;
  }
  if(!filename&&!['extra','registry','belgianIban'].includes(style)&&(/[\p{L}\p{M}]['’ʼ‐‑‒–-]$/u.test(str.slice(Math.max(0,a-4),a))||/^['’ʼ‐‑‒–-][\p{L}\p{M}]/u.test(str.slice(b,b+4))))continue;
  if(style==='initials'&&(word(String.fromCodePoint(str.codePointAt(b)||0))||/^\. ?\p{Lu}(?:\.|\b)/u.test(str.slice(b))||/\p{Lu}\. ?$/u.test(str.slice(Math.max(0,a-4),a))))continue;
  if(style.startsWith('prefix:')){const code=style.slice(7),head=m[0].match(new RegExp('^(?:\\p{L}\\.? ?){'+[...code].length+'}','u'));if(!head||head[0].replace(/[. ]/g,'')!==code)continue;}
  hits.push({a,b,owners:[...owners]});if(firstOnly)return hits;
 }}
 hits.sort((x,y)=>x.a-y.a||y.b-x.b);const merged=[];for(const h of hits){const last=merged.at(-1);if(last&&h.a<last.b){last.b=Math.max(last.b,h.b);for(const i of h.owners)last.owners.add(i);}else merged.push({a:h.a,b:h.b,owners:new Set(h.owners)});}
 return merged;
}
