'use strict';
// Both the service worker and the content script use this exact-origin allowlist.
globalThis.VeiligDiensten = (() => {
 const services = [
  ['ChatGPT', ['chatgpt.com'], ['#prompt-textarea', '#mobile-composer-prompt', 'textarea[aria-label*="ChatGPT" i]', 'textarea[placeholder*="ChatGPT" i]', '.ProseMirror[contenteditable="true"][aria-label*="ChatGPT" i]', '.ProseMirror[contenteditable="true"][aria-label*="prompt" i]', '.ProseMirror[contenteditable="true"][aria-label*="bericht" i]', '.ProseMirror[contenteditable="true"][aria-label*="message" i]', '[data-testid*="composer" i] .ProseMirror[contenteditable="true"]', 'form .ProseMirror[contenteditable="true"]', 'form:has([data-testid="send-button"]) [contenteditable="true"]', '[data-testid="composer"] [contenteditable="true"]', '[data-testid="composer"] textarea']],
  ['Claude', ['claude.ai'], ['[data-testid="chat-input"] [contenteditable="true"]', '[contenteditable="true"].ProseMirror', 'fieldset [contenteditable="true"][role="textbox"]']],
  ['Gemini', ['gemini.google.com'], ['rich-textarea .ql-editor[contenteditable="true"]', '.ql-editor.textarea[contenteditable="true"]']],
  ['Gemini Notebook', ['notebooklm.google.com','notebook.google.com'], ['textarea.query-box-input', 'chat-panel textarea', 'chat-panel [contenteditable="true"]','textarea[aria-label*="chat" i]','textarea[placeholder*="typing" i]', 'textarea[placeholder*="typen" i]']],
  ['Grok', ['grok.com'], ['[contenteditable="true"].tiptap', 'textarea[aria-label*="Grok" i]', 'textarea[placeholder*="ask" i]']],
  ['Copilot', ['copilot.microsoft.com','copilot.com'], ['textarea#userInput','textarea#user-input','[data-testid="composer-input"]', 'textarea[placeholder*="Copilot" i]','[contenteditable="true"][aria-label*="Copilot" i]']],
  ['Perplexity', ['perplexity.ai','www.perplexity.ai'], ['[contenteditable="true"].composer-editable','[data-lexical-editor="true"][contenteditable="true"]','textarea[placeholder*="Ask" i]']],
  ['Le Chat', ['chat.mistral.ai'], ['[data-testid="chat-input"]', '[contenteditable="true"].ProseMirror','textarea[placeholder*="message" i]']],
  ['DeepSeek', ['chat.deepseek.com'], ['textarea#chat-input','textarea[placeholder*="DeepSeek" i]']]
 ];
 const hosts = new Map();
 for (const [name, domains, selectors] of services) {
  for (const domain of domains) hosts.set('https://' + domain, {name, selectors, notebook:name === 'Gemini Notebook'});
 }
 return {forURL(url) {try {return hosts.get(new URL(url).origin);} catch {return undefined;}}};
})();

