(async()=>{
 const call=async message=>{const reply=await chrome.runtime.sendMessage(message);if(!reply?.ok)throw Error(reply?.error||'De verbinding met het oorspronkelijke tabblad is verbroken.');return reply;};
 const id=crypto.randomUUID().slice(0,8);
 let previousFields=[];
 $('skip').onclick=()=>transfer(true);
 $('insert').onclick=()=>transfer(false);
 try{
  const packet=await call({op:'load'});
  if(packet.scheme)document.documentElement.style.colorScheme=packet.scheme;
  linked=!packet.standalone;
  previousFields=packet.fields||[];
  if(linked){
   destination=packet.service;sourceText=!!packet.sourceText;
   $('insert').textContent='Invoegen in '+destination;
   document.querySelector('.actionRow').classList.add('linked');
   $('reviewChoice').hidden=false;$('aiTransfer').hidden=false;
  }else{$('download').classList.add('primary');}
  for(const item of previousFields){
   const core={full:'field0',dob:'field1',address:'field2'}[item.kind];
   if(core)$(core).value=item.value;
   else if(item.kind==='extra')field('Extra waarde '+(extraCount+1),true).value=item.value;
  }
  validAddressInput();
  if(packet.text)addText(packet.text);
  await addFiles(packet.files);paint();
 }catch(e){$('notice').textContent=e.message;}

 async function transfer(original){
  if(inserting||!linked)return;
  const originals=[...docs.map(d=>d.file),...queuedFiles];
  if(original&&!originals.length)return;
  if(!original&&!reviewIsCurrent()){updateInsertHelp(true);return;}
  inserting=true;$('reset').disabled=true;paint();
  const main=document.querySelector('main');main.inert=true;
  try{
   const text=[],files=[];
   if(original){
    for(const file of originals){
     if(inlineFiles.has(file))text.push(inlineFiles.get(file));
     else files.push(file);
    }
   }else{
    for(const [i,d] of docs.entries()){
     if(inlineFiles.has(d.file))text.push(await d.out.text());
     else{
      const ext=d.kind==='image'?'png':d.kind;
      files.push(new File([d.out],'Document-'+id+'-'+(i+1)+'_anoniem.'+ext,{type:fileTypes[ext]}));
     }
    }
    if(!reviewIsCurrent())throw Error('De inhoud is gewijzigd. Kijk de nieuwe versie na.');
   }
   const fields=original?previousFields:formValues().filter(v=>v.kind!=='automatic');
   await call({op:'apply',text:text.join('\n\n'),files,fields});
   linked=false;
   await call({op:'finish'});
  }catch(e){$('notice').textContent=e.message;}
  finally{main.inert=false;inserting=false;$('reset').disabled=false;paint();}
 }

})();
