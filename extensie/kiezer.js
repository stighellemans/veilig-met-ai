// Some web apps click a file input before mounting it. Put it in the capture
// path for that synchronous call, then restore the app's DOM immediately.
(()=>{
 'use strict';
 const click=HTMLElement.prototype.click,show=HTMLInputElement.prototype.showPicker;
 function inDocument(input,run){
  if(input.isConnected||!document.documentElement)return run();
  const parent=input.parentNode,next=input.nextSibling;
  document.documentElement.append(input);
  try{return run();}finally{
   if(input.parentNode===document.documentElement){
    if(parent)parent.insertBefore(input,next?.parentNode===parent?next:null);else input.remove();
   }
  }
 }
 Object.defineProperty(HTMLInputElement.prototype,'click',{
  configurable:true,writable:true,value:function(){
   if(this.type!=='file')return click.call(this);
   return inDocument(this,()=>click.call(this));
  }
 });
 if(show)Object.defineProperty(HTMLInputElement.prototype,'showPicker',{
  configurable:true,writable:true,value:function(){
   if(this.type!=='file')return show.call(this);
   return inDocument(this,()=>{
    if(this.dispatchEvent(new Event('vt-local-picker',{bubbles:true,composed:true,cancelable:true})))return show.call(this);
   });
  }
 });
})();
