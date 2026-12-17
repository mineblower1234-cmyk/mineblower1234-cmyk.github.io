// === START APPS.JS PART 1 ===
// 1. SETTINGS, PROFILE, IDLE LOCK, PANIC STEALTH & STREAMING BACKUP
function openSettings() {
  const uName = localStorage.getItem('pocket_user_name') || 'User';
  const uAvatar = localStorage.getItem('pocket_user_avatar') || '🧑‍💻';
  const uPin = localStorage.getItem('pocket_user_pin') || '';
  const idleMins = localStorage.getItem('pocket_idle_mins') || '0';
  const pKey = localStorage.getItem('pocket_panic_key') || 'Backquote';
  const pTab = localStorage.getItem('pocket_panic_tab') || 'Unit 4 Notes - Google Docs';

  const avSel = el('select', { id: 'profAv', className: 'btn-dark', onchange: saveProfile },
    ['🧑‍💻', '👾', '🦊', '🚀', '🐉', '⚡', '🎮', '🛡️'].map(a => {
      const o = el('option', { value: a }, a);
      if (a === uAvatar) o.selected = true;
      return o;
    })
  );
  const nameIn = el('input', { id: 'profName', className: 'in-dark', value: uName, placeholder: 'Username', style: 'flex:1;', oninput: saveProfile });
  const pinIn = el('input', { id: 'profPin', className: 'in-dark', value: uPin, maxlength: '8', placeholder: 'PIN (optional)', style: 'width:105px;', oninput: saveProfile });

  const idleSel = el('select', { className: 'btn-dark', onchange: e => localStorage.setItem('pocket_idle_mins', e.target.value) },
    [['0', 'Idle Lock: Off'], ['2', '2 mins'], ['5', '5 mins'], ['10', '10 mins']].map(([v, lbl]) => {
      const o = el('option', { value: v }, lbl);
      if (v === idleMins) o.selected = true;
      return o;
    })
  );

  const pKeySel = el('select', { className: 'btn-dark', onchange: e => localStorage.setItem('pocket_panic_key', e.target.value) },
    [['Backquote', 'Key: ` (Backquote)'], ['DoubleEsc', 'Double-Tap Esc'], ['AltP', 'Alt + P']].map(([v, lbl]) => {
      const o = el('option', { value: v }, lbl);
      if (v === pKey) o.selected = true;
      return o;
    })
  );

  const pTabIn = el('input', { className: 'in-dark', value: pTab, placeholder: 'Fake Tab Title on Panic', style: 'flex:1;', oninput: e => localStorage.setItem('pocket_panic_tab', e.target.value) });
  const pTitleIn = el('input', { id: 'editPTitle', className: 'in-dark', value: document.getElementById('panicTitle').textContent, oninput: savePanicText });
  const pBodyIn = el('textarea', { id: 'editPBody', className: 'in-dark', style: 'height:58px; resize:none;', oninput: savePanicText }, document.getElementById('panicBody').textContent);

  const wrap = el('div', { style: 'padding:14px; display:flex; flex-direction:column; gap:10px; font-size:12.5px; overflow-y:auto; flex:1;' }, [
    el('b', null, '1. User Profile, PIN & Auto-Lock:'),
    el('div', { style: 'display:flex; gap:6px;' }, [avSel, nameIn, pinIn]),
    el('div', { style: 'display:flex; gap:6px; align-items:center;' }, [idleSel, pKeySel]),
    el('b', null, '2. OS Color Theme:'),
    el('div', { style: 'display:flex; gap:6px; flex-wrap:wrap;' }, [
      el('button', { className: 'btn-dark', onclick: () => setTheme('') }, 'Midnight'),
      el('button', { className: 'btn-dark', onclick: () => setTheme('theme-cyber') }, 'Cyberpunk'),
      el('button', { className: 'btn-dark', onclick: () => setTheme('theme-matrix') }, 'Matrix'),
      el('button', { className: 'btn-dark', onclick: () => setTheme('theme-sunset') }, 'Sunset')
    ]),
    el('b', null, '3. HD Wallpaper (Blob IndexedDB) & Grid:'),
    el('div', { style: 'display:flex; gap:6px; flex-wrap:wrap;' }, [
      el('button', { className: 'btn-sm', onclick: () => document.getElementById('wpImport').click() }, 'Upload Wallpaper...'),
      el('button', { className: 'btn-dark', onclick: clearWallpaper }, 'Reset BG'),
      el('button', { className: 'btn-dark', onclick: resetIconPositions }, 'Reset Icons')
    ]),
    el('b', null, '4. Panic Cover Stealth & Notes:'),
    el('div', { style: 'display:flex; gap:6px;' }, [pTabIn]),
    pTitleIn,
    pBodyIn,
    el('b', null, '5. Full System + Hub Backup (.json):'),
    el('div', { style: 'display:flex; gap:6px;' }, [
      el('button', { id: 'expBakBtn', className: 'btn-sm', style: 'flex:1; background:#10b981;', onclick: exportBackup }, '↓ Export Full Backup'),
      el('button', { className: 'btn-dark', style: 'flex:1;', onclick: () => document.getElementById('bakImport').click() }, '↑ Restore Backup')
    ])
  ]);
  createWindow('settings', 'Settings & User Profile', 440, 510, wrap);
}

function saveProfile() {
  localStorage.setItem('pocket_user_name', document.getElementById('profName').value || 'User');
  localStorage.setItem('pocket_user_avatar', document.getElementById('profAv').value);
  localStorage.setItem('pocket_user_pin', document.getElementById('profPin').value);
  loadProfile();
}
function setTheme(cls) { document.body.className = cls; localStorage.setItem('pocket_os_theme', cls); }
function savePanicText() {
  const t = document.getElementById('editPTitle').value, b = document.getElementById('editPBody').value;
  document.getElementById('panicTitle').textContent = t;
  document.getElementById('panicBody').textContent = b;
  localStorage.setItem('pocket_panic_title', t);
  localStorage.setItem('pocket_panic_body', b);
}

function setWallpaper(file) {
  if (!file || !db) return;
  db.transaction('assets', 'readwrite').objectStore('assets').put({ id: 'wallpaper', data: file }).onsuccess = loadSavedWallpaper;
}
function clearWallpaper() {
  if (currentWpUrl) { URL.revokeObjectURL(currentWpUrl); currentWpUrl = null; }
  document.body.style.backgroundImage = '';
  if (db) db.transaction('assets', 'readwrite').objectStore('assets').delete('wallpaper');
}

function exportBackup() {
  const btn = document.getElementById('expBakBtn');
  if (btn) btn.textContent = 'Building backup...';
  const lsDump = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    lsDump[k] = localStorage.getItem(k);
  }
  const parts = ['{"_pocketBackupV5":true,"localStorage":' + JSON.stringify(lsDump) + ',"apps":['];
  if (!db) {
    parts.push(']}');
    triggerBlobDownload(parts, btn);
    return;
  }
  let first = true;
  const tx = db.transaction(['apps', 'apps_meta'], 'readonly');
  const metaMap = {};
  tx.objectStore('apps_meta').getAll().onsuccess = me => {
    me.target.result.forEach(m => metaMap[m.id] = m);
    tx.objectStore('apps').openCursor().onsuccess = ce => {
      const cursor = ce.target.result;
      if (cursor) {
        const full = Object.assign({}, metaMap[cursor.value.id] || {}, cursor.value);
        parts.push((first ? '' : ',') + JSON.stringify(full));
        first = false;
        cursor.continue();
      } else {
        parts.push(']}');
        triggerBlobDownload(parts, btn);
      }
    };
  };
}
function triggerBlobDownload(parts, btn) {
  const url = URL.createObjectURL(new Blob(parts, { type: 'application/json' }));
  const a = document.createElement('a');
  a.download = 'pocket-os-v7.0-backup.json';
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  if (btn) btn.textContent = '↓ Export Full Backup';
}

async function restoreBackup(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    const lsData = data._pocketBackupV5 ? (data.localStorage || {}) : data;
    Object.keys(lsData).forEach(k => localStorage.setItem(k, lsData[k]));
    if (data._pocketBackupV5 && Array.isArray(data.apps) && db) {
      for (let i = 0; i < data.apps.length; i++) {
        const app = data.apps[i];
        await new Promise(res => {
          const tx = db.transaction(['apps', 'apps_meta'], 'readwrite');
          tx.objectStore('apps').put({ id: app.id, name: app.name, code: app.code });
          tx.objectStore('apps_meta').put({ id: app.id, name: app.name, emoji: app.emoji || '🎮', bg: app.bg });
          tx.oncomplete = res;
          tx.onerror = res;
        });
      }
    }
    alert('Full backup restored!');
    loadProfile(); renderDesktopIcons(); renderLauncherGrid();
  } catch (err) {
    alert('Invalid backup file.');
  }
}

// 2. OPTIMIZED APP & GAME HUB (300+ GAMES SAFE)
let hubLimit = 60;

function openLauncher() {
  hubLimit = 60;
  const bar = el('div', { className: 'toolbar-row' }, [
    el('button', { className: 'btn-sm', onclick: () => document.getElementById('usbImport').click() }, '+ Import .HTML / .TXT'),
    el('span', { id: 'importProg', style: 'font-size:11px; color:#fbbf24; font-weight:600;' }, ''),
    el('input', {
      id: 'hubSearch', className: 'in-dark', placeholder: 'Search apps...', style: 'margin-left:auto;',
      oninput: debounce(() => { hubLimit = 60; renderLauncherGrid(); }, 180)
    })
  ]);
  const grid = el('div', { id: 'hubGrid', className: 'app-grid' });
  createWindow('hub', 'App & Game Hub', 560, 400, [bar, grid]);
  renderLauncherGrid();
}

async function handleImport(files) {
  const list = Array.from(files);
  const prog = document.getElementById('importProg');
  for (let i = 0; i < list.length; i++) {
    if (prog) prog.textContent = 'Importing ' + (i + 1) + ' / ' + list.length + '...';
    const f = list[i];
    const code = await f.text();
    const id = Date.now() + '_' + i + '_' + Math.random().toString(36).slice(2, 5);
    const name = f.name.replace(/\.(html|htm|txt)$/i, '');
    await new Promise(resolve => {
      const tx = db.transaction(['apps', 'apps_meta'], 'readwrite');
      tx.objectStore('apps').put({ id, name, code });
      tx.objectStore('apps_meta').put({ id, name, emoji: '🎮' });
      tx.oncomplete = resolve;
      tx.onerror = resolve;
    });
    if (i % 10 === 0) await new Promise(r => setTimeout(r, 0));
  }
  if (prog) {
    prog.textContent = 'Done (' + list.length + ' added)!';
    setTimeout(() => { if (prog) prog.textContent = ''; }, 3000);
  }
  renderLauncherGrid();
}

function customizeApp(e, appMeta) {
  e.stopPropagation();
  const newName = prompt('Rename app:', appMeta.name);
  if (newName === null) return;
  const newEmoji = prompt('Choose emoji icon:', appMeta.emoji || '🎮');
  appMeta.name = newName.trim() || appMeta.name;
  if (newEmoji && newEmoji.trim()) appMeta.emoji = newEmoji.trim();
  db.transaction('apps_meta', 'readwrite').objectStore('apps_meta').put(appMeta).onsuccess = () => {
    renderLauncherGrid();
    renderDesktopIcons();
  };
}

function renderLauncherGrid() {
  const grid = document.getElementById('hubGrid'); if (!grid || !db) return;
  const q = (document.getElementById('hubSearch')?.value || '').toLowerCase();
  const pinned = getPinnedIds();
  db.transaction('apps_meta').objectStore('apps_meta').getAll().onsuccess = e => {
    grid.innerHTML = '';
    const filtered = e.target.result.filter(a => a.name.toLowerCase().includes(q));
    const slice = filtered.slice(0, hubLimit);
    const frag = document.createDocumentFragment();
    slice.forEach(app => {
      const isPinned = pinned.includes(app.id);
      const card = el('div', { className: 'app-card', onclick: () => launchAppWin(app) }, [
        el('span', { className: 'card-act', style: 'left:4px;' + (isPinned ? 'color:var(--accent);' : ''), title: 'Pin to Desktop', onclick: ev => togglePinApp(ev, app.id) }, '📌'),
        el('span', { className: 'card-act', style: 'left:24px;', title: 'Rename / Icon', onclick: ev => customizeApp(ev, app) }, '✏️'),
        el('span', { className: 'card-act', style: 'right:4px;', title: 'Delete', onclick: ev => delApp(ev, app.id) }, '✕'),
        el('div', { style: 'font-size:26px; margin-bottom:6px;' }, app.emoji || '🎮'),
        el('b', null, app.name)
      ]);
      frag.appendChild(card);
    });
    if (filtered.length > hubLimit) {
      frag.appendChild(el('button', {
        className: 'btn-sm',
        style: 'grid-column: 1 / -1; padding: 10px;',
        onclick: () => { hubLimit += 60; renderLauncherGrid(); }
      }, 'Load More (' + (filtered.length - hubLimit) + ' remaining of ' + filtered.length + ')'));
    }
    grid.appendChild(frag);
  };
}

function delApp(e, id) {
  e.stopPropagation();
  const pinned = getPinnedIds().filter(pid => pid !== id);
  localStorage.setItem('pocket_pinned_apps', JSON.stringify(pinned));
  const tx = db.transaction(['apps', 'apps_meta'], 'readwrite');
  tx.objectStore('apps').delete(id);
  tx.objectStore('apps_meta').delete(id);
  tx.oncomplete = () => {
    renderLauncherGrid();
    renderDesktopIcons();
  };
}

function launchAppWin(appMeta) {
  db.transaction('apps').objectStore('apps').get(appMeta.id).onsuccess = e => {
    const fullApp = e.target.result;
    if (!fullApp) return alert('Game code not found.');
    const frame = el('iframe', {
      style: 'width:100%; height:100%; border:none; background:#000;',
      allow: 'fullscreen; pointer-lock; display-capture'
    });
    createWindow('app_' + appMeta.id, appMeta.name, 660, 430, frame, true, () => {
      frame.srcdoc = '';
    });
    frame.srcdoc = fullApp.code;
    setTimeout(() => frame.focus(), 100);
  };
}

// 3. BOOKMARK & CLIPBOARD VAULTS + TASK MANAGER
function openBookmarks() {
  const titleIn = el('input', { id: 'bmTitle', className: 'in-dark', placeholder: 'Site Name', style: 'width:130px;' });
  const urlIn = el('input', { id: 'bmUrl', className: 'in-dark', placeholder: 'https://...', style: 'flex:1;', onkeydown: e => { if (e.key === 'Enter') addBookmark(); } });
  const bar = el('div', { className: 'toolbar-row' }, [titleIn, urlIn, el('button', { className: 'btn-sm', onclick: addBookmark }, '+ Save')]);
  const list = el('div', { id: 'bmList', style: 'padding:10px; display:flex; flex-direction:column; gap:6px; overflow-y:auto; flex:1;' });
  createWindow('bm', 'Bookmark & Link Vault', 460, 340, [bar, list]);
  renderBookmarks();
}
function addBookmark() {
  const t = document.getElementById('bmTitle').value.trim();
  let u = document.getElementById('bmUrl').value.trim();
  if (!u) return;
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  const items = JSON.parse(localStorage.getItem('pocket_bookmarks') || '[]');
  items.unshift({ id: Date.now(), title: t || u, url: u });
  localStorage.setItem('pocket_bookmarks', JSON.stringify(items));
  document.getElementById('bmTitle').value = '';
  document.getElementById('bmUrl').value = '';
  renderBookmarks();
}
function renderBookmarks() {
  const list = document.getElementById('bmList'); if (!list) return;
  list.innerHTML = '';
  const items = JSON.parse(localStorage.getItem('pocket_bookmarks') || '[]');
  if (!items.length) {
    list.appendChild(el('div', { style: 'color:#64748b; text-align:center; padding:20px; font-size:12.5px;' }, 'No saved links yet.'));
    return;
  }
  items.forEach(bm => {
    list.appendChild(el('div', { style: 'display:flex; align-items:center; gap:8px; background:#22252d; padding:7px 10px; border-radius:6px; border:1px solid #333842;' }, [
      el('div', { style: 'flex:1; overflow:hidden;' }, [
        el('div', { style: 'font-size:13px; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;' }, bm.title),
        el('div', { style: 'font-size:11px; color:#94a3b8; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;' }, bm.url)
      ]),
      el('a', { href: bm.url, target: '_blank', rel: 'noopener', className: 'btn-sm', style: 'text-decoration:none;' }, 'Open ↗'),
      el('button', { className: 'btn-dark', style: 'padding:4px 8px;', onclick: () => {
        localStorage.setItem('pocket_bookmarks', JSON.stringify(items.filter(x => x.id !== bm.id)));
        renderBookmarks();
      } }, '✕')
    ]));
  });
}

function openClipVault() {
  const inp = el('input', { id: 'clipIn', className: 'in-dark', placeholder: 'Save text, code snippet, or URL...', style: 'flex:1;', onkeydown: e => { if (e.key === 'Enter') addClip(); } });
  const bar = el('div', { className: 'toolbar-row' }, [inp, el('button', { className: 'btn-sm', onclick: addClip }, '+ Save Snippet')]);
  const list = el('div', { id: 'clipList', style: 'padding:10px; display:flex; flex-direction:column; gap:6px; overflow-y:auto; flex:1;' });
  createWindow('clip', 'Clipboard & Snippet Vault', 440, 330, [bar, list]);
  renderClips();
}
function addClip() {
  const txt = document.getElementById('clipIn').value.trim();
  if (!txt) return;
  const items = JSON.parse(localStorage.getItem('pocket_clips') || '[]');
  items.unshift({ id: Date.now(), text: txt });
  localStorage.setItem('pocket_clips', JSON.stringify(items));
  document.getElementById('clipIn').value = '';
  renderClips();
}
function renderClips() {
  const list = document.getElementById('clipList'); if (!list) return;
  list.innerHTML = '';
  const items = JSON.parse(localStorage.getItem('pocket_clips') || '[]');
  items.forEach(c => {
    const copyBtn = el('button', { className: 'btn-sm', onclick: () => {
      navigator.clipboard.writeText(c.text);
      copyBtn.textContent = 'Copied!';
      setTimeout(() => copyBtn.textContent = 'Copy', 1000);
    } }, 'Copy');
    list.appendChild(el('div', { style: 'display:flex; align-items:center; gap:8px; background:#22252d; padding:7px 10px; border-radius:6px;' }, [
      el('div', { style: 'flex:1; font-size:12px; font-family:monospace; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; user-select:text;' }, c.text),
      copyBtn,
      el('button', { className: 'btn-dark', style: 'padding:4px 8px;', onclick: () => {
        localStorage.setItem('pocket_clips', JSON.stringify(items.filter(x => x.id !== c.id)));
        renderClips();
      } }, '✕')
    ]));
  });
}

function openMonitor() {
  const wrap = el('div', { style: 'padding:12px; display:flex; flex-direction:column; gap:8px; font-size:12.5px; overflow-y:auto; flex:1;' }, [
    el('div', { style: 'background:#15181e; padding:8px; border-radius:6px; border:1px solid #2d3139;' }, [
      el('b', null, 'Active Windows: '), el('span', { id: 'monCount' }, '0'),
      ' | ', el('b', null, 'Storage Keys: '), String(localStorage.length)
    ]),
    el('div', { id: 'monList', style: 'display:flex; flex-direction:column; gap:6px;' })
  ]);
  createWindow('monitor', 'Task Manager', 340, 280, wrap);
  refreshMonitor();
}
function refreshMonitor() {
  const list = document.getElementById('monList'); if (!list) return;
  document.getElementById('monCount').textContent = Object.keys(windows).length;
  list.innerHTML = '';
  Object.keys(windows).forEach(id => {
    list.appendChild(el('div', { style: 'display:flex; justify-content:space-between; align-items:center; background:#22252d; padding:6px 10px; border-radius:5px;' }, [
      el('span', null, windows[id].title),
      el('button', { className: 'btn-sm', style: 'background:#ef4444; padding:2px 8px;', onclick: () => { closeWin(id); refreshMonitor(); } }, 'End Task')
    ]));
  });
}
// === END APPS.JS PART 1 ===
// === START APPS.JS PART 2 ===
// 4. POCKET THEATER (TAB MIRROR + YOUTUBE EMBED + USB PLAYER + LOOP + VISUALIZER)
let mediaTracks = [], mediaIdx = 0, mirrorStream = null, theaterMode = 'mirror', vidFit = 'contain', loopTrack = false;
let audioCtx = null, analyser = null, vizAnim = null, currentSubUrl = null;

function openMedia() {
  const topBar = el('div', { className: 'toolbar-row', style: 'background:#13151a;' }, [
    el('button', { id: 'tabBtn_mirror', className: 'btn-dark active-mode', onclick: () => setTheaterMode('mirror') }, '📺 Live Tab Mirror'),
    el('button', { id: 'tabBtn_yt', className: 'btn-dark', onclick: () => setTheaterMode('yt') }, '▶️ YouTube Embed'),
    el('button', { id: 'tabBtn_usb', className: 'btn-dark', onclick: () => setTheaterMode('usb') }, '🎬 USB Media'),
    el('button', { className: 'btn-dark', style: 'margin-left:auto;', title: 'Picture-in-Picture', onclick: togglePiP }, '⧉ PiP'),
    el('button', { className: 'btn-dark', title: 'Fit / Fill', onclick: toggleVidFit }, '⤢ Fit'),
    el('button', { className: 'btn-sm', onclick: fullTheater }, '⛶ Full')
  ]);

  const mirrorBar = el('div', { id: 'bar_mirror', className: 'toolbar-row' }, [
    el('button', { className: 'btn-sm', style: 'background:#10b981;', onclick: startTabMirror }, '📡 Capture Tab / Window'),
    el('button', { className: 'btn-dark', onclick: stopMirrorStream }, '⏹ Stop'),
    el('span', { id: 'mirrorStatus', style: 'font-size:11.5px; color:#94a3b8; margin-left:auto;' }, 'Ready — select Chrome tab + audio')
  ]);

  const ytBar = el('div', { id: 'bar_yt', className: 'toolbar-row', style: 'display:none;' }, [
    el('input', { id: 'ytUrlIn', className: 'in-dark', placeholder: 'Paste YouTube URL or Video ID...', style: 'flex:1;', onkeydown: e => { if (e.key === 'Enter') loadYouTube(); } }),
    el('button', { className: 'btn-sm', onclick: loadYouTube }, 'Load Video')
  ]);

  const spdSel = el('select', { className: 'btn-dark', title: 'Speed', onchange: e => { document.getElementById('osVid').playbackRate = Number(e.target.value); } },
    ['0.5', '1', '1.25', '1.5', '2'].map(s => {
      const o = el('option', { value: s }, s + 'x');
      if (s === '1') o.selected = true;
      return o;
    })
  );

  const usbBar = el('div', { id: 'bar_usb', className: 'toolbar-row', style: 'display:none;' }, [
    el('button', { className: 'btn-sm', onclick: () => document.getElementById('mediaImport').click() }, '+ Media'),
    el('button', { className: 'btn-dark', onclick: () => document.getElementById('subImport').click() }, '💬 .SRT/.VTT'),
    el('button', { id: 'loopBtn', className: 'btn-dark', title: 'Loop Track', onclick: () => {
      loopTrack = !loopTrack;
      document.getElementById('loopBtn').classList.toggle('active-mode', loopTrack);
      document.getElementById('osVid').loop = loopTrack;
    } }, '🔁'),
    spdSel,
    el('span', { id: 'mName', style: 'font-size:11.5px; color:#94a3b8; margin-left:auto; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:160px;' })
  ]);

  const filterBar = el('div', { className: 'toolbar-row', style: 'padding:4px 10px; font-size:11px; color:#94a3b8; background:#15171d;' }, [
    el('span', null, '☀️'),
    el('input', { id: 'vBright', type: 'range', min: '50', max: '180', value: '100', style: 'width:65px;', oninput: applyVidFilter }),
    el('span', null, '◐'),
    el('input', { id: 'vCont', type: 'range', min: '50', max: '180', value: '100', style: 'width:65px;', oninput: applyVidFilter }),
    el('button', { className: 'btn-dark', style: 'padding:2px 6px; font-size:10.5px;', onclick: resetVidFilter }, 'Reset'),
    el('span', { style: 'margin-left:auto;' }, 'Space, J/L ±10s, ↑/↓ Vol, F Full')
  ]);

  const mirrorVid = el('video', { id: 'mirrorVid', autoplay: '', playsinline: '', controls: '', style: 'flex:1; width:100%; height:100%; object-fit:contain; outline:none;' });
  const ytFrame = el('iframe', { id: 'ytEmbedFrame', style: 'display:none; flex:1; width:100%; height:100%; border:none;', allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen', allowfullscreen: '' });
  const osVid = el('video', {
    id: 'osVid', controls: '',
    style: 'flex:1; width:100%; height:100%; object-fit:contain; outline:none;',
    onended: () => { if (!loopTrack) playMedia(mediaIdx + 1); },
    ontimeupdate: saveMediaProgress,
    onplay: initAudioVisualizer
  });
  const vizCanvas = el('canvas', { id: 'vizCan', width: '320', height: '60', style: 'position:absolute; bottom:44px; left:10px; pointer-events:none; opacity:0.85;' });
  const vidWrap = el('div', { style: 'flex:1; position:relative; display:flex; overflow:hidden;' }, [osVid, vizCanvas]);
  const mList = el('div', { id: 'mList', style: 'width:165px; background:#15171c; border-left:1px solid #2d3139; overflow-y:auto; padding:6px; font-size:12px;' });
  const usbStage = el('div', { id: 'usbStage', style: 'display:none; flex:1; width:100%; height:100%; overflow:hidden;' }, [vidWrap, mList]);
  const stage = el('div', { id: 'theaterStage', style: 'flex:1; display:flex; overflow:hidden; background:#000; position:relative;' }, [mirrorVid, ytFrame, usbStage]);

  createWindow('media', 'Pocket Theater', 670, 450, [topBar, mirrorBar, ytBar, usbBar, filterBar, stage], false, () => {
    stopMirrorStream();
    cancelAnimationFrame(vizAnim);
    osVid.pause();
    osVid.src = '';
    ytFrame.src = 'about:blank';
  });
  setTheaterMode(theaterMode);
  renderMediaList();
}

function setTheaterMode(mode) {
  theaterMode = mode;
  ['mirror', 'yt', 'usb'].forEach(m => {
    const btn = document.getElementById('tabBtn_' + m);
    const bar = document.getElementById('bar_' + m);
    if (btn) btn.classList.toggle('active-mode', m === mode);
    if (bar) bar.style.display = m === mode ? 'flex' : 'none';
  });
  if (document.getElementById('mirrorVid')) document.getElementById('mirrorVid').style.display = mode === 'mirror' ? 'block' : 'none';
  if (document.getElementById('ytEmbedFrame')) document.getElementById('ytEmbedFrame').style.display = mode === 'yt' ? 'block' : 'none';
  if (document.getElementById('usbStage')) document.getElementById('usbStage').style.display = mode === 'usb' ? 'flex' : 'none';
}

async function startTabMirror() {
  const st = document.getElementById('mirrorStatus');
  try {
    stopMirrorStream();
    mirrorStream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 60 } }, audio: true });
    document.getElementById('mirrorVid').srcObject = mirrorStream;
    const track = mirrorStream.getVideoTracks()[0];
    if (st) st.textContent = 'LIVE: ' + (track.label || 'Tab Stream');
    track.onended = () => { if (st) st.textContent = 'Stream ended.'; mirrorStream = null; };
  } catch (err) {
    if (st) st.textContent = 'Cancelled/Blocked (' + err.name + ')';
  }
}

function stopMirrorStream() {
  if (mirrorStream) { mirrorStream.getTracks().forEach(t => t.stop()); mirrorStream = null; }
  const mv = document.getElementById('mirrorVid'); if (mv) mv.srcObject = null;
  const st = document.getElementById('mirrorStatus'); if (st) st.textContent = 'Stopped.';
}

function loadYouTube() {
  const raw = (document.getElementById('ytUrlIn')?.value || '').trim();
  if (!raw) return;
  let vidId = '';
  const m = raw.match(/(?:v=|\/embed\/|\/shorts\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  if (m) vidId = m[1];
  else if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) vidId = raw;
  const frame = document.getElementById('ytEmbedFrame');
  if (frame && vidId) frame.src = 'https://youtube-nocookie.com' + vidId + '?autoplay=1&rel=0';
  else alert('Invalid YouTube URL or 11-character Video ID.');
}

function applyVidFilter() {
  const b = document.getElementById('vBright')?.value || 100;
  const c = document.getElementById('vCont')?.value || 100;
  const f = 'brightness(' + b + '%) contrast(' + c + '%)';
  ['mirrorVid', 'osVid', 'ytEmbedFrame'].forEach(id => {
    const node = document.getElementById(id); if (node) node.style.filter = f;
  });
}
function resetVidFilter() {
  if (document.getElementById('vBright')) document.getElementById('vBright').value = 100;
  if (document.getElementById('vCont')) document.getElementById('vCont').value = 100;
  applyVidFilter();
}
function toggleVidFit() {
  vidFit = vidFit === 'contain' ? 'cover' : 'contain';
  ['mirrorVid', 'osVid'].forEach(id => { const node = document.getElementById(id); if (node) node.style.objectFit = vidFit; });
}
async function togglePiP() {
  const activeVid = theaterMode === 'mirror' ? document.getElementById('mirrorVid') : document.getElementById('osVid');
  if (!activeVid) return;
  try {
    if (document.pictureInPictureElement) await document.exitPictureInPicture();
    else if (activeVid.requestPictureInPicture) await activeVid.requestPictureInPicture();
  } catch (e) {}
}
function fullTheater() {
  const stage = document.getElementById('theaterStage');
  if (stage && stage.requestFullscreen) stage.requestFullscreen();
}

function loadMediaFiles(files) {
  Array.from(files).forEach(f => mediaTracks.push({ name: f.name, url: URL.createObjectURL(f), isAudio: f.type.startsWith('audio/') }));
  setTheaterMode('usb');
  renderMediaList();
  if (mediaTracks.length) playMedia(mediaTracks.length - files.length);
}
function renderMediaList() {
  const list = document.getElementById('mList'); if (!list) return;
  list.innerHTML = '';
  mediaTracks.forEach((t, i) => {
    list.appendChild(el('div', {
      style: 'display:flex; align-items:center; gap:4px; padding:6px; border-radius:4px; cursor:pointer; margin-bottom:4px; background:' + (i === mediaIdx ? '#1e3a5f' : '#22252d')
    }, [
      el('span', { style: 'flex:1; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;', onclick: () => playMedia(i) }, (i + 1) + '. ' + t.name),
      el('span', { style: 'color:#888; font-size:10px; padding:0 3px;', onclick: () => {
        URL.revokeObjectURL(mediaTracks[i].url);
        mediaTracks.splice(i, 1);
        renderMediaList();
      } }, '✕')
    ]));
  });
}
function playMedia(i) {
  if (i < 0 || i >= mediaTracks.length) return;
  mediaIdx = i;
  const v = document.getElementById('osVid'); if (!v) return;
  v.src = mediaTracks[i].url;
  const savedTime = parseFloat(localStorage.getItem('pocket_vid_pos_' + mediaTracks[i].name) || '0');
  v.onloadedmetadata = () => { if (savedTime > 5 && savedTime < v.duration - 5) v.currentTime = savedTime; };
  v.play();
  document.getElementById('mName').textContent = mediaTracks[i].name;
  renderMediaList();
}
function saveMediaProgress() {
  const v = document.getElementById('osVid'), track = mediaTracks[mediaIdx];
  if (!v || !track || !v.duration) return;
  if (Math.floor(v.currentTime) % 3 === 0) localStorage.setItem('pocket_vid_pos_' + track.name, String(v.currentTime));
}
function initAudioVisualizer() {
  const v = document.getElementById('osVid'), can = document.getElementById('vizCan');
  const track = mediaTracks[mediaIdx];
  if (!v || !can) return;
  can.style.display = (track && track.isAudio) ? 'block' : 'none';
  if (!track || !track.isAudio) return;
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const src = audioCtx.createMediaElementSource(v);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);
      analyser.connect(audioCtx.destination);
    }
    const ctx = can.getContext('2d');
    const data = new Uint8Array(analyser.frequencyBinCount);
    const draw = () => {
      if (!document.getElementById('vizCan')) return;
      vizAnim = requestAnimationFrame(draw);
      analyser.getByteFrequencyData(data);
      ctx.clearRect(0, 0, can.width, can.height);
      const bw = can.width / data.length;
      data.forEach((val, idx) => {
        const h = (val / 255) * can.height;
        ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--accent') || '#0ea5e9';
        ctx.fillRect(idx * bw, can.height - h, bw - 2, h);
      });
    };
    cancelAnimationFrame(vizAnim);
    draw();
  } catch (e) {}
}
function loadSubtitleFile(file) {
  if (!file) return;
  const v = document.getElementById('osVid'); if (!v) return;
  const r = new FileReader();
  r.onload = e => {
    let text = e.target.result;
    if (file.name.toLowerCase().endsWith('.srt')) {
      text = 'WEBVTT\n\n' + text.replace(/\r+/g, '').replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
    }
    if (currentSubUrl) URL.revokeObjectURL(currentSubUrl);
    currentSubUrl = URL.createObjectURL(new Blob([text], { type: 'text/vtt' }));
    v.querySelectorAll('track').forEach(t => t.remove());
    v.appendChild(el('track', { kind: 'subtitles', label: file.name, srclang: 'en', src: currentSubUrl, default: '' }));
  };
  r.readAsText(file);
}

// 5. USB FILE & PDF VIEWER (WITH BLOB CLEANUP)
let currentViewerUrl = null;
function openFileViewer() {
  const bar = el('div', { className: 'toolbar-row' }, [
    el('button', { className: 'btn-sm', onclick: () => document.getElementById('docImport').click() }, '📂 Open File (.txt, .pdf, image...)'),
    el('span', { id: 'docName', style: 'font-size:12px; color:#94a3b8; margin-left:auto;' }, 'No file loaded')
  ]);
  const stage = el('div', { id: 'docStage', style: 'flex:1; display:flex; overflow:hidden; background:#121418;' });
  createWindow('files', 'USB File & PDF Viewer', 560, 400, [bar, stage], false, () => {
    if (currentViewerUrl) { URL.revokeObjectURL(currentViewerUrl); currentViewerUrl = null; }
  });
}
function loadViewerFile(file) {
  if (!file) return;
  const stage = document.getElementById('docStage'), label = document.getElementById('docName');
  if (!stage) return;
  if (label) label.textContent = file.name;
  stage.innerHTML = '';
  if (currentViewerUrl) { URL.revokeObjectURL(currentViewerUrl); currentViewerUrl = null; }

  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    currentViewerUrl = URL.createObjectURL(file);
    stage.appendChild(el('embed', { src: currentViewerUrl, type: 'application/pdf', style: 'width:100%; height:100%; border:none;' }));
  } else if (file.type.startsWith('image/')) {
    currentViewerUrl = URL.createObjectURL(file);
    stage.appendChild(el('div', { style: 'flex:1; display:flex; align-items:center; justify-content:center; overflow:auto; padding:10px;' },
      el('img', { src: currentViewerUrl, style: 'max-width:100%; max-height:100%; object-fit:contain;' })
    ));
  } else {
    file.text().then(txt => {
      const ta = el('textarea', { className: 'code-area', readOnly: true, style: 'font-family:monospace;' });
      ta.value = txt;
      stage.appendChild(ta);
    });
  }
}

// 6. MULTI-TAB NOTEPAD (DEBOUNCED AUTO-SAVE + .TXT EXPORT)
let activeNoteTab = 0;
function getNotesData() {
  const legacy = localStorage.getItem('pocket_os_note');
  let tabs = JSON.parse(localStorage.getItem('pocket_note_tabs') || 'null');
  if (!tabs) {
    tabs = [{ title: 'Note 1', body: legacy || '' }, { title: 'Scratchpad', body: '' }];
    localStorage.setItem('pocket_note_tabs', JSON.stringify(tabs));
  }
  return tabs;
}
function openNotes() {
  const tabsBar = el('div', { id: 'noteTabsBar', className: 'toolbar-row', style: 'background:#13151a;' });
  const saveNoteDebounced = debounce(val => {
    const tabs = getNotesData();
    tabs[activeNoteTab].body = val;
    localStorage.setItem('pocket_note_tabs', JSON.stringify(tabs));
  }, 250);
  const ta = el('textarea', {
    id: 'noteEditor', className: 'code-area', placeholder: 'Auto-saving notes...',
    oninput: e => saveNoteDebounced(e.target.value)
  });
  createWindow('notes', 'Multi-Tab Notepad', 440, 320, [tabsBar, ta]);
  renderNoteTabs();
}
function renderNoteTabs() {
  const bar = document.getElementById('noteTabsBar'), ed = document.getElementById('noteEditor');
  if (!bar || !ed) return;
  const tabs = getNotesData();
  if (activeNoteTab >= tabs.length) activeNoteTab = 0;
  bar.innerHTML = '';
  tabs.forEach((t, i) => {
    bar.appendChild(el('button', {
      className: 'btn-dark' + (i === activeNoteTab ? ' active-mode' : ''),
      style: 'padding:3px 8px; font-size:11.5px;',
      ondblclick: () => {
        const n = prompt('Rename tab:', t.title);
        if (n && n.trim()) { tabs[i].title = n.trim(); localStorage.setItem('pocket_note_tabs', JSON.stringify(tabs)); renderNoteTabs(); }
      },
      onclick: () => { activeNoteTab = i; renderNoteTabs(); }
    }, t.title));
  });
  bar.appendChild(el('button', {
    className: 'btn-dark', style: 'padding:3px 7px; font-size:11.5px;', title: 'New Tab',
    onclick: () => {
      tabs.push({ title: 'Note ' + (tabs.length + 1), body: '' });
      activeNoteTab = tabs.length - 1;
      localStorage.setItem('pocket_note_tabs', JSON.stringify(tabs));
      renderNoteTabs();
    }
  }, '+'));
  bar.appendChild(el('button', {
    className: 'btn-sm', style: 'margin-left:auto; background:#10b981; padding:3px 8px; font-size:11.5px;',
    onclick: () => {
      const cur = tabs[activeNoteTab];
      const url = URL.createObjectURL(new Blob([cur.body], { type: 'text/plain' }));
      const a = document.createElement('a');
      a.download = cur.title.replace(/[^a-z0-9_-]/gi, '_') + '.txt';
      a.href = url;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    }
  }, '↓ .TXT'));
  ed.value = tabs[activeNoteTab].body;
}

// 7. PAINT STUDIO, CODE RUNNER, SCIENTIFIC CALC, TIMER, TERMINAL
let pErase = false, pDraw = false;
window.addEventListener('mouseup', () => { pDraw = false; });

function openPaint() {
  const bar = el('div', { className: 'toolbar-row' }, [
    el('input', { type: 'color', id: 'pCol', value: '#00ffcc', style: 'width:32px; height:26px; border:none; background:none; cursor:pointer;' }),
    el('input', { type: 'range', id: 'pSize', min: '1', max: '30', value: '4', style: 'width:75px;' }),
    el('button', { className: 'btn-dark', onclick: () => { pErase = false; } }, 'Brush'),
    el('button', { className: 'btn-dark', onclick: () => { pErase = true; } }, 'Eraser'),
    el('button', { className: 'btn-dark', onclick: clearPaint }, 'Clear'),
    el('button', { className: 'btn-sm', style: 'margin-left:auto; background:#10b981;', onclick: savePaint }, 'Save PNG')
  ]);
  const can = el('canvas', { id: 'pCan', width: '520', height: '320', style: 'width:100%; height:100%; cursor:crosshair;' });
  createWindow('paint', 'Paint Studio', 520, 390, [bar, el('div', { style: 'flex:1; background:#fff; position:relative;' }, can)]);
  const ctx = can.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, can.width, can.height); ctx.lineCap = 'round';
  const pos = e => { const r = can.getBoundingClientRect(); return { x: (e.clientX - r.left) * (can.width / r.width), y: (e.clientY - r.top) * (can.height / r.height) }; };
  can.onmousedown = e => { pDraw = true; const p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); };
  can.onmousemove = e => {
    if (!pDraw) return; const p = pos(e);
    ctx.lineWidth = document.getElementById('pSize').value;
    ctx.strokeStyle = pErase ? '#ffffff' : document.getElementById('pCol').value;
    ctx.lineTo(p.x, p.y); ctx.stroke();
  };
}
function clearPaint() { const c = document.getElementById('pCan'), ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
function savePaint() { const a = document.createElement('a'); a.download = 'sketch.png'; a.href = document.getElementById('pCan').toDataURL(); a.click(); }

function openSandbox() {
  const ta = el('textarea', { id: 'miniIn', className: 'code-area', style: 'width:50%; border-right:1px solid #333; font-family:monospace;' }, '<h1>Hello Pocket OS!</h1>');
  const out = el('iframe', { id: 'miniOut', allow: 'fullscreen; pointer-lock; display-capture', style: 'width:50%; border:none; background:#fff;' });
  const bar = el('div', { className: 'toolbar-row' }, [
    el('span', { style: 'font-size:12px; color:#94a3b8;' }, 'HTML/CSS/JS Scratchpad'),
    el('button', { className: 'btn-sm', style: 'margin-left:auto;', onclick: () => { out.srcdoc = ta.value; } }, '▶ Run')
  ]);
  createWindow('code', 'Code Runner', 540, 360, [bar, el('div', { style: 'flex:1; display:flex; overflow:hidden;' }, [ta, out])], false, () => { out.srcdoc = ''; });
  out.srcdoc = ta.value;
}

let cStr = '';
function openCalc() {
  const disp = el('div', { id: 'cDisp', style: 'background:#111; padding:12px; text-align:right; font-size:20px; font-family:monospace; overflow:hidden;' }, '0');
  const btns = [
    ['7', '7'], ['8', '8'], ['9', '9'], ['÷', '/'], ['√', 'Math.sqrt('],
    ['4', '4'], ['5', '5'], ['6', '6'], ['×', '*'], ['^', '**'],
    ['1', '1'], ['2', '2'], ['3', '3'], ['-', '-'], ['(', '('],
    ['C', 'CLR'], ['0', '0'], ['.', '.'], ['+', '+'], [')', ')'],
    ['sin', 'Math.sin('], ['cos', 'Math.cos('], ['π', 'Math.PI'], ['⌫', 'DEL'], ['=', 'EQ']
  ];
  const grid = el('div', { className: 'calc-grid' }, btns.map(([lbl, val]) =>
    el('button', { style: val === 'EQ' ? 'background:var(--accent); font-weight:700;' : '', onclick: () => handleCalcBtn(val) }, lbl)
  ));
  createWindow('calc', 'Scientific Calculator', 310, 340, [disp, grid]);
}
function handleCalcBtn(val) {
  const disp = document.getElementById('cDisp'); if (!disp) return;
  if (val === 'CLR') { cStr = ''; disp.textContent = '0'; }
  else if (val === 'DEL') { cStr = cStr.slice(0, -1); disp.textContent = cStr || '0'; }
  else if (val === 'EQ') {
    try { cStr = String(Function('"use strict";return(' + cStr + ')')()); disp.textContent = cStr; }
    catch (err) { disp.textContent = 'Err'; cStr = ''; }
  } else { cStr += val; disp.textContent = cStr; }
}

let tSec = 1500, tInt = null;
function openTimer() {
  const wrap = el('div', { style: 'flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:12px;' }, [
    el('div', { id: 'tDisp', style: 'font-size:34px; font-weight:bold; font-family:monospace;' }, '25:00'),
    el('div', { style: 'display:flex; gap:8px;' }, [
      el('button', { className: 'btn-sm', onclick: startTimer }, 'Start'),
      el('button', { className: 'btn-dark', onclick: pauseTimer }, 'Pause'),
      el('button', { className: 'btn-dark', onclick: resetTimer }, 'Reset')
    ])
  ]);
  createWindow('timer', 'Focus Timer', 270, 190, wrap);
}
function startTimer() { if (!tInt) tInt = setInterval(() => { if (tSec > 0) { tSec--; updT(); } else pauseTimer(); }, 1000); }
function pauseTimer() { clearInterval(tInt); tInt = null; }
function resetTimer() { pauseTimer(); tSec = 1500; updT(); }
function updT() { const d = document.getElementById('tDisp'); if (d) d.textContent = String(Math.floor(tSec / 60)).padStart(2, '0') + ':' + String(tSec % 60).padStart(2, '0'); }

function openTerminal() {
  const out = el('div', { id: 'tOut', className: 'term-out' }, 'Pocket OS v7.0 Terminal\nType \'help\' for commands.\n\n');
  const inp = el('input', {
    className: 'term-in', placeholder: 'Enter command...',
    onkeydown: e => { if (e.key === 'Enter') runCmd(inp); }
  });
  createWindow('term', 'Pocket Terminal', 430, 280, [out, inp]);
}
function runCmd(inp) {
  const cmd = inp.value.trim(); inp.value = '';
  const out = document.getElementById('tOut');
  out.textContent += '$ ' + cmd + '\n';
  const low = cmd.toLowerCase();
  if (low === 'help') out.textContent += 'Commands: help, clear, date, calc <math>, hub, theater, bookmarks, clips, files, notes, settings, lock, panic\n';
  else if (low === 'clear') out.textContent = '';
  else if (low === 'date') out.textContent += new Date().toString() + '\n';
  else if (low === 'hub') openLauncher();
  else if (low === 'theater') openMedia();
  else if (low === 'bookmarks') openBookmarks();
  else if (low === 'clips') openClipVault();
  else if (low === 'files') openFileViewer();
  else if (low === 'notes') openNotes();
  else if (low === 'settings') openSettings();
  else if (low === 'lock') lockOS();
  else if (low === 'panic') togglePanic();
  else if (low.startsWith('calc ')) {
    try { out.textContent += Function('"use strict";return(' + cmd.slice(5) + ')')() + '\n'; }
    catch (err) { out.textContent += 'Math error\n'; }
  } else if (cmd) out.textContent += 'Unknown command. Type help.\n';
  out.scrollTop = out.scrollHeight;
}
// === END APPS.JS PART 2 ===
