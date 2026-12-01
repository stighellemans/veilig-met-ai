// SPDX-License-Identifier: AGPL-3.0-or-later
// Loaded only by the workspace.
const namenlijst = (() => {
  const legacyKey = 'veilig-toevoegen.leerlingenlijst.v1';
  const canRemember = true;
  async function getTemporary() {
    const items = await chrome.storage.session.get(key);
    return items[key] || '';
  }
  function setTemporary(text) {
    return text ? chrome.storage.session.set({[key]: text}) : chrome.storage.session.remove(key);
  }
  function watchTemporary(sync) {
    chrome.storage.session.onChanged.addListener(changes => { if (changes[key]) sync(); });
  }
  const key = legacyKey + '.opt-in.v2';
  const vaultKey = legacyKey + '.passkey.v1';
  const byId = id => document.getElementById(id);
  const locked = action => navigator.locks ? navigator.locks.request(key, action) : action();
  const equal = (a, b) => a && a.text === b.text && a.seal === b.seal && a.locked === b.locked;
  let active = {text: '', seal: '', locked: false};
  let invalidLine = 0, fields = [], editBase = null, pending = false, unavailable = false;
  const encoder = new TextEncoder();
  const aad = encoder.encode('Veilig met AI | namenlijst | v1');

  function columns(line, unwrap = true) {
    // Comma in a quoted cell is content. Only accept one or two name columns.
    const cells = line.match(/"(?:[^"]|"")*"|[^,;\t"]+|[,;\t]|"/gu)?.reduce((row, token) => {
      if (/^[,;\t]$/u.test(token)) row.push('');
      else row[row.length - 1] += token.replace(/^"([^"]*)"$/u, '$1');
      return row;
    }, ['']).map(cell => cell.trim().replace(/\s+/gu, ' ')) || [];
    if (unwrap && cells.length === 1 && /[,;\t]/u.test(cells[0])) return columns(cells[0], false);
    return cells;
  }

  function roster(text) {
    const result = [], seen = new Set();
    let first = true, headerKnown = false, givenFirst = false;
    const lines = text.normalize('NFC').split(/\r\n?|\n/u);
    for (let n = 0; n < lines.length; n++) {
      if (!lines[n].trim()) continue;
      const cells = columns(lines[n]);
      if (first) {
        first = false;
        const header = cells.map(cell => cell.toLocaleLowerCase('nl-BE'));
        const given = /^(voornaam|voornamen|given name|first name)$/u;
        const family = /^(achternaam|familienaam|naam|surname|last name)$/u;
        if (header.length === 2 && ((given.test(header[0]) && family.test(header[1])) ||
            (family.test(header[0]) && given.test(header[1])))) {
          headerKnown = true; givenFirst = given.test(header[0]); continue;
        }
      }
      const parts = cells.filter(Boolean);
      const invalid = cells.length > 2 || !parts.length || parts.some(cell =>
        !/^[\p{L}\p{M} '’ʼ.‐‑‒–-]+$/u.test(cell) || !segments(cell).length) || !parts.some(cell => segments(cell).some(useful));
      if (invalid) return {fields: result, error: n + 1};
      const value = parts.join(' ');
      const pairs = [];
      if (parts.length === 2) {
        pairs.push(givenFirst ? parts : [parts[1], parts[0]]);
        // Unlabelled spreadsheet columns are commonly pasted in either order.
        if (!headerKnown && /[\t;]/u.test(lines[n])) pairs.push([parts[0], parts[1]]);
      } else {
        const words = value.split(' ');
        let last = words.length - 1;
        while (last > 0 && particles.has(normal(words[last - 1]))) last--;
        if (last > 0 && !particles.has(normal(words[0]))) pairs.push([words.slice(0, last).join(' '), words.slice(last).join(' ')]);
        let head = 0;
        while (head < words.length - 1 && particles.has(normal(words[head]))) head++;
        if (head < words.length - 1 && (head > 0 || last === words.length - 1) && !particles.has(normal(words[head + 1]))) {
          pairs.push([words.slice(head + 1).join(' '), words.slice(0, head + 1).join(' ')]);
        }
      }
      const identity = pairs.length ? pairs.map(pair => pair.map(normal).join('\t')).sort().join('\n') : normal(value);
      if (!seen.has(identity)) {
        result.push({kind: 'roster', value, pairs, label: 'Namenlijst'});
        seen.add(identity);
      }
    }
    return {fields: result, error: 0};
  }

  const bytes = size => crypto.getRandomValues(new Uint8Array(size));
  function encode(buffer) {
    const data = new Uint8Array(buffer);
    let text = '';
    for (let i = 0; i < data.length; i += 8192) text += String.fromCharCode(...data.subarray(i, i + 8192));
    return btoa(text);
  }
  const decode = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));
  const usable = () => canRemember && location.hostname !== '127.0.0.1' &&
    !!window.PublicKeyCredential && !!crypto.subtle;

  async function keyFor(vault, create = false) {
    const salt = decode(vault.salt);
    const extensions = {prf: {eval: {first: salt}}};
    let secret;
    if (create) {
      const credential = await navigator.credentials.create({publicKey: {
        rp: {name: 'Veilig met AI'}, user: {id: bytes(32), name: 'Namenlijst', displayName: 'Namenlijst'},
        challenge: bytes(32), pubKeyCredParams: [{type: 'public-key', alg: -7}, {type: 'public-key', alg: -257}],
        authenticatorSelection: {residentKey: 'required', userVerification: 'required'},
        attestation: 'none', timeout: 60000, extensions
      }});
      vault.id = encode(credential.rawId);
      const prf = credential.getClientExtensionResults().prf;
      if (!prf?.enabled && !prf?.results?.first) throw Error('prf');
      secret = prf.results?.first;
    }
    if (!secret) {
      const credential = await navigator.credentials.get({publicKey: {
        challenge: bytes(32), allowCredentials: [{type: 'public-key', id: decode(vault.id)}],
        userVerification: 'required', timeout: 60000, extensions
      }});
      if (encode(credential.rawId) !== vault.id) throw Error('passkey');
      secret = credential.getClientExtensionResults().prf?.results?.first;
    }
    if (secret?.byteLength !== 32) throw Error('prf');
    try { return await crypto.subtle.importKey('raw', secret, 'AES-GCM', false, ['encrypt', 'decrypt']); }
    finally { new Uint8Array(secret).fill(0); }
  }

  async function seal(text, previous) {
    const vault = previous ? {v: 1, id: previous.id, salt: previous.salt} : {v: 1, salt: encode(bytes(32))};
    const cipher = await keyFor(vault, !previous);
    const iv = bytes(12);
    vault.iv = encode(iv);
    vault.data = encode(await crypto.subtle.encrypt({name: 'AES-GCM', iv, additionalData: aad}, cipher, encoder.encode(text)));
    return vault;
  }

  function savedVault() {
    const raw = canRemember && localStorage.getItem(vaultKey);
    if (!raw) return null;
    const vault = JSON.parse(raw);
    if (vault?.v !== 1 || !['iv','data','id','salt'].every(k => typeof vault[k] === 'string' && vault[k])) throw Error('vault');
    return vault;
  }
  const sessionRecord = (text, seal = '') => text ? JSON.stringify({v: 1, text, seal}) : '';
  async function read() {
    const vault = savedVault();
    let ram = await getTemporary();
    if (canRemember) {
      const old = localStorage.getItem(key) ?? localStorage.getItem(legacyKey);
      if (old !== null) {
        if (!vault) {
          ram = sessionRecord(old);
          await setTemporary(ram);
        }
        localStorage.removeItem(key);
        localStorage.removeItem(legacyKey);
      }
    }
    // Older session records contain the names directly.
    const record = ram.startsWith('{') ? JSON.parse(ram) : {text: ram, seal: ''};
    if (vault) return record.seal === vault.iv ? {text: record.text, seal: vault.iv, locked: false}
      : {text: '', seal: vault.iv, locked: true};
    return {text: record.seal ? '' : record.text, seal: '', locked: false};
  }
  function count(n) { return n === 1 ? '1 naam' : n + ' namen'; }
  function render(next) {
    const changed = !equal(active, next) || unavailable;
    unavailable = false;
    active = next;
    if (changed) {
      const parsed = roster(next.text);
      fields = parsed.fields;
      invalidLine = parsed.error;
      byId('rosterStatus').textContent = invalidLine ? 'Controleer regel ' + invalidLine + ' in de namenlijst.' : '';
    }
    byId('rosterCount').textContent = next.locked ? ' · Vergrendeld' : fields.length ? ' (' + fields.length + ')' : '';
    if (editBase && !equal(editBase, next)) byId('rosterMessage').textContent = 'De lijst is elders gewijzigd. Open ze opnieuw.';
    if (changed) {
      if (byId('dialog').open) closeViewer();
      invalidateAll();
    }
  }
  async function sync() {
    try {
      await locked(async () => render(await read()));
      return !active.locked && !invalidLine;
    } catch {
      if (!unavailable) { unavailable = true; invalidateAll(); }
      byId('rosterStatus').textContent = 'De namenlijst is onbereikbaar. Open ze opnieuw.';
      return false;
    }
  }
  function close() {
    byId('rosterDialog').close();
    byId('rosterNames').value = '';
    byId('rosterMessage').textContent = '';
    editBase = null;
  }
  function tally() {
    const parsed = roster(byId('rosterNames').value);
    byId('rosterTally').textContent = parsed.error ? '' : count(parsed.fields.length);
  }
  function showEditor() {
    editBase = active;
    const input = byId('rosterNames');
    input.value = active.text;
    byId('rosterRemember').checked = !!active.seal;
    tally();
    byId('rosterDialog').showModal();
    input.focus(); input.setSelectionRange(0, 0); input.scrollTop = 0;
  }
  async function unlock() {
    const vault = savedVault();
    const cipher = await keyFor(vault);
    const plain = await crypto.subtle.decrypt({name: 'AES-GCM', iv: decode(vault.iv), additionalData: aad}, cipher, decode(vault.data));
    const text = new TextDecoder('utf-8', {fatal: true}).decode(plain);
    new Uint8Array(plain).fill(0);
    if (roster(text).error) throw Error('vault');
    await setTemporary(sessionRecord(text, vault.iv));
    render({text, seal: vault.iv, locked: false});
  }
  async function store(text, remember) {
    const previous = savedVault();
    const next = remember && text ? await seal(text, previous) : null;
    const priorRam = await getTemporary();
    await setTemporary(sessionRecord(text, next?.iv));
    try {
      if (next) localStorage.setItem(vaultKey, JSON.stringify(next));
      else if (previous) localStorage.removeItem(vaultKey);
    } catch (error) {
      await setTemporary(priorRam);
      throw error;
    }
    render({text, seal: next?.iv || '', locked: false});
  }
  async function action(work) {
    if (pending) return;
    pending = true;
    byId('rosterStatus').textContent = '';
    byId('rosterSave').disabled = true;
    byId('rosterCancel').disabled = true;
    byId('rosterNames').readOnly = true;
    byId('rosterRemember').disabled = true;
    try {
      await locked(async () => { render(await read()); await work(); });
    } catch (error) {
      const msg = error.message === 'prf' ? 'Deze passkey ondersteunt geen versleuteling van de namenlijst.' :
        error.name === 'NotAllowedError' ? 'De passkey is niet gebruikt. Probeer opnieuw.' :
        'De namenlijst kon niet worden geopend of opgeslagen.';
      byId(byId('rosterDialog').open ? 'rosterMessage' : 'rosterStatus').textContent = msg;
    } finally {
      pending = false;
      byId('rosterSave').disabled = false; byId('rosterCancel').disabled = false;
      byId('rosterNames').readOnly = false;
      byId('rosterRemember').disabled = false;
    }
  }
  function init() {
    const editor = byId('rosterDialog');
    byId('rosterPreference').hidden = !usable();
    byId('rosterOpen').onclick = () => action(async () => {
      if (active.locked) await unlock();
      showEditor();
    });
    byId('rosterNames').oninput = () => {
      tally();
      if (equal(editBase, active)) byId('rosterMessage').textContent = '';
    };
    byId('rosterCancel').onclick = close;
    editor.oncancel = event => { event.preventDefault(); if (!pending) close(); };
    byId('rosterSave').onclick = () => action(async () => {
      if (!editBase || !equal(editBase, active)) return;
      const input = byId('rosterNames');
      const text = input.value.trim() ? input.value : '';
      const parsed = roster(text);
      if (parsed.error) {
        byId('rosterMessage').textContent = 'Controleer regel ' + parsed.error + '. Gebruik één persoon per regel.';
        input.focus();
        const pos = text.split('\n').slice(0, parsed.error - 1).reduce((n, line) => n + line.length + 1, 0);
        input.setSelectionRange(pos, pos + text.slice(pos).split('\n')[0].length);
        return;
      }
      const next = parsed.fields.length ? text : '';
      const remember = !!next && byId('rosterRemember').checked;
      if (next !== active.text || remember !== !!active.seal) await store(next, remember);
      close();
    });
    watchTemporary(sync);
    window.addEventListener('storage', event => {
      if (canRemember && (event.key === null || [key, legacyKey, vaultKey].includes(event.key))) sync();
    });
    window.addEventListener('pageshow', sync);
    window.addEventListener('pagehide', () => { if (editor.open) close(); });
    sync().then(ready => {
      if (ready && location.hash === '#namenlijst') byId('rosterOpen').click();
    });
  }
  return {init, sync, fields: () => fields, blocked: () => active.locked || !!invalidLine || unavailable};
})();
