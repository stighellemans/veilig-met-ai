'use strict';
importScripts('diensten.js');
const reviewURL = chrome.runtime.getURL('controle.html');
const key = id => 'review:' + id;

async function focusTab(id) {
 const tab = await chrome.tabs.update(id, {active:true});
 await chrome.windows.update(tab.windowId, {focused:true});
}
async function isWorkspace(id) {
 return (await chrome.runtime.getContexts({tabIds:[id],documentUrls:[reviewURL]})).length > 0;
}
async function openReview(origin, link, reuse) {
 if (reuse) {
  const records = await chrome.storage.session.get(null);
  for (const [k,record] of Object.entries(records)) {
   if (!k.startsWith('review:') || record.window !== origin.windowId) continue;
   if (link ? record.doc !== link.doc || record.conversation !== link.conversation : !record.standalone) continue;
   const id = Number(k.slice(7));
   if (!await isWorkspace(id)) continue;
   await focusTab(id);
   return {ok:true,reused:true};
  }
 }
 const tab = await chrome.tabs.create({windowId:origin.windowId,openerTabId:origin.id,url:'about:blank'});
 try {
  await chrome.storage.session.set({[key(tab.id)]:{window:origin.windowId,...(link || {standalone:true})}});
  await chrome.tabs.update(tab.id,{url:reviewURL});
  return {ok:true};
 } catch (e) {await chrome.tabs.remove(tab.id).catch(()=>{});throw e;}
}
async function openFromToolbar(tab) {
 if (await isWorkspace(tab.id)) return;
 const response = await chrome.tabs.sendMessage(tab.id,{op:'workspace'},{frameId:0}).catch(()=>null);
 if (!response?.ok) await openReview(tab,null,true);
}
chrome.action.onClicked.addListener(openFromToolbar);

async function route(m,s) {
 const service = VeiligDiensten.forURL(s.url);
 if (m.op === 'standalone' && s.frameId === 0 && s.tab && service) return openReview(s.tab,null,true);
 if (m.op === 'open' && s.frameId === 0 && s.tab && service && typeof m.token === 'string') {
  return openReview(s.tab,{tab:s.tab.id,doc:s.documentId,token:m.token,service:service.name,conversation:m.conversation},m.empty === true);
 }
 if (s.url !== reviewURL || s.frameId !== 0 || !s.tab) throw Error('Ongeldige werkruimte.');
 const link = (await chrome.storage.session.get(key(s.tab.id)))[key(s.tab.id)];
 if (!link || link.standalone) {
  if (m.op === 'load') return {ok:true,standalone:true,files:[]};
  throw Error('Deze zelfstandige werkruimte heeft geen gekoppelde chat.');
 }
 if (m.op === 'load' || m.op === 'apply') {
  const result = await chrome.tabs.sendMessage(link.tab,{...m,token:link.token},{documentId:link.doc});
  return {...result,service:link.service};
 }
 if (m.op === 'finish') {
  await focusTab(link.tab);await chrome.tabs.remove(s.tab.id);return {ok:true};
 }
 throw Error('Onbekende handeling.');
}
chrome.runtime.onMessage.addListener((m,s,reply) => {
 if (s.id !== chrome.runtime.id) return;
 route(m,s).then(reply,e=>reply({ok:false,error:/Receiving end|No tab|No document|connection/i.test(e.message)?'Het oorspronkelijke tabblad is gesloten of herladen. Je kunt het resultaat hier downloaden.':e.message}));return true;
});
chrome.tabs.onRemoved.addListener(async id => {
 const k=key(id),link=(await chrome.storage.session.get(k))[k];
 if (!link) return;
 await chrome.storage.session.remove(k);
 if (!link.standalone) await chrome.tabs.sendMessage(link.tab,{op:'discard',token:link.token},{documentId:link.doc}).catch(()=>{});
});
