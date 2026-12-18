// === OS-CORE.JS PART 1 (v0.1.1 FAST VFS + DIRECTORY CACHE) ===
let zCounter = 10, windows = {}, activeWinId = null, db = null, currentWpUrl = null;
let driveRootHandle = null, savedDriveHandle = null, ffVirtualFiles = null;
let dirHandleCache = {};
let currentWorkspace = 1;
const GRID_PAD = 16, CELL_W = 94, CELL_H = 94;
const OS_SUBFOLDERS = ['saves', 'websm', 'roms', 'html games'];

function el(tag, attrs, children) {
  const node = document.createElement(tag);
  if (attrs) Object.keys(attrs).forEach(k => {
    if (k === 'style') node.style.cssText = attrs[k];
    else if (k === 'className') node.className = attrs[k];
    else if (k.startsWith('on')) node[k] = attrs[k];
    else node.setAttribute(k, attrs[k]);
  });
  if (children) (Array.isArray(children) ? children : [children]).forEach(c => {
    if (c == null) return;
    node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  });
  return node;
}

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

function snapToGrid(rawX, rawY, deskW, deskH) {
  const maxCol = Math.max(0, Math.floor((deskW - GRID_PAD - 82) / CELL_W));
  const maxRow = Math.max(0, Math.floor((deskH - GRID_PAD - 84) / CELL_H));
  const col = Math.max(0, Math.min(maxCol, Math.round((rawX - GRID_PAD) / CELL_W)));
  const row = Math.max(0, Math.min(maxRow, Math.round((rawY - GRID_PAD) / CELL_H)));
  return { x: GRID_PAD + col * CELL_W, y: GRID_PAD + row * CELL_H };
}

const req = indexedDB.open('PocketOS_DB', 3);
req.onupgradeneeded = e => {
  const d = e.target.result;
  if (!d.objectStoreNames.contains('apps')) d.createObjectStore('apps', { keyPath: 'id' });
  if (!d.objectStoreNames.contains('apps_meta')) d.createObjectStore('apps_meta', { keyPath: 'id' });
  if (!d.objectStoreNames.contains('assets')) d.createObjectStore('assets', { keyPath: 'id' });
};
req.onsuccess = e => {
  db = e.target.result;
  migrateLegacyApps(() => {
    loadSavedWallpaper();
    checkSavedDriveHandle();
    if (typeof renderLauncherGrid === 'function') renderLauncherGrid();
    renderDesktopIcons();
  });
};

function migrateLegacyApps(done) {
  const tx = db.transaction(['apps', 'apps_meta'], 'readwrite');
  const metaStore = tx.objectStore('apps_meta');
  metaStore.count().onsuccess = ev => {
    if (ev.target.result > 0) { done(); return; }
    tx.objectStore('apps').openCursor().onsuccess = curEv => {
      const cursor = curEv.target.result;
      if (cursor) {
        const { id, name, emoji, bg } = cursor.value;
        metaStore.put({ id, name, emoji: emoji || '🎮', bg });
        cursor.continue();
      }
    };
  };
  tx.oncomplete = done;
  tx.onerror = done;
}

async function ensureOSStructure(selectedHandle) {
  let osDir = selectedHandle;
  if (selectedHandle.name.toLowerCase() !== 'os') {
    osDir = await selectedHandle.getDirectoryHandle('OS', { create: true });
  }
  for (const sub of OS_SUBFOLDERS) {
    await osDir.getDirectoryHandle(sub, { create: true });
  }
  await (await osDir.getDirectoryHandle('saves', { create: true })).getDirectoryHandle('game_saves', { create: true });
  dirHandleCache = {};
  return osDir;
}

async function mountLocalDrive() {
  if (!window.showDirectoryPicker) {
    document.getElementById('ffDirImport').click();
    return false;
  }
  try {
    const picked = await window.showDirectoryPicker({ mode: 'readwrite' });
    const osHandle = await ensureOSStructure(picked);
    driveRootHandle = osHandle;
    savedDriveHandle = osHandle;
    ffVirtualFiles = null;
    if (db) db.transaction('assets', 'readwrite').objectStore('assets').put({ id: 'drive_handle', handle: osHandle });
    updateDriveBadge();
    syncStateToDrive();
    if (typeof refreshDriveExplorer === 'function') refreshDriveExplorer();
    return true;
  } catch (err) { return false; }
}

function handleFirefoxDirMount(files) {
  if (!files || !files.length) return;
  ffVirtualFiles = {};
  Array.from(files).forEach(f => {
    let rel = f.webkitRelativePath || f.name;
    const parts = rel.split('/');
    if (parts.length > 1) parts.shift();
    if (parts[0] && parts[0].toLowerCase() === 'os') parts.shift();
    ffVirtualFiles[parts.join('/')] = f;
  });
  driveRootHandle = { name: 'OS (Read-Only)', _isFirefoxFallback: true };
  updateDriveBadge();
  if (typeof refreshDriveExplorer === 'function') refreshDriveExplorer();
}

async function ensureDriveReady() {
  if (driveRootHandle) return true;
  if (savedDriveHandle) {
    try {
      const perm = await savedDriveHandle.requestPermission({ mode: 'readwrite' });
      if (perm === 'granted') {
        driveRootHandle = await ensureOSStructure(savedDriveHandle);
        updateDriveBadge();
        return true;
      }
    } catch (e) {}
  }
  return await mountLocalDrive();
}

async function checkSavedDriveHandle() {
  if (!db) return;
  db.transaction('assets').objectStore('assets').get('drive_handle').onsuccess = async e => {
    const rec = e.target.result;
    if (!rec || !rec.handle) return;
    savedDriveHandle = rec.handle;
    try {
      const perm = await rec.handle.queryPermission({ mode: 'readwrite' });
      if (perm === 'granted') {
        driveRootHandle = await ensureOSStructure(rec.handle);
        updateDriveBadge();
      } else {
        const btn = document.getElementById('driveStatusBtn');
        if (btn) {
          btn.textContent = '💾 Reconnect OS';
          btn.onclick = async () => {
            if (await ensureDriveReady() && typeof refreshDriveExplorer === 'function') refreshDriveExplorer();
          };
        }
      }
    } catch (err) {}
  };
}

function updateDriveBadge() {
  const btn = document.getElementById('driveStatusBtn');
  if (!btn || !driveRootHandle) return;
  btn.textContent = '💾 OS:\\ Mounted';
  btn.classList.add('mounted');
  btn.onclick = () => openDriveExplorer();
}

async function resolveDriveFile(relPath) {
  if (!driveRootHandle) throw new Error('OS Drive not mounted');
  const clean = relPath.split('/').filter(Boolean).join('/');
  if (driveRootHandle._isFirefoxFallback && ffVirtualFiles) {
    if (ffVirtualFiles[clean]) return ffVirtualFiles[clean];
    throw new Error('File not found in Firefox mount: ' + clean);
  }
  const parts = clean.split('/');
  const folderKey = parts.slice(0, -1).join('/');
  let dir = dirHandleCache[folderKey];
  if (!dir) {
    dir = driveRootHandle;
    for (let i = 0; i < parts.length - 1; i++) {
      dir = await dir.getDirectoryHandle(parts[i]);
    }
    dirHandleCache[folderKey] = dir;
  }
  const fh = await dir.getFileHandle(parts[parts.length - 1]);
  return await fh.getFile();
}

async function writeDriveFile(subFolder, fileName, data) {
  if (!driveRootHandle || driveRootHandle._isFirefoxFallback) return false;
  try {
    let dir = driveRootHandle;
    if (subFolder) {
      for (const seg of subFolder.split('/').filter(Boolean)) dir = await dir.getDirectoryHandle(seg, { create: true });
    }
    const fh = await dir.getFileHandle(fileName, { create: true });
    const writable = await fh.createWritable();
    await writable.write(data);
    await writable.close();
    return true;
  } catch (err) { return false; }
}

const syncStateToDrive = debounce(async () => {
  if (!driveRootHandle || driveRootHandle._isFirefoxFallback) return;
  const dump = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k.startsWith('pocket_')) dump[k] = localStorage.getItem(k);
  }
  await writeDriveFile('saves', 'os_state.json', JSON.stringify(dump));
}, 1500);

const _origSetItem = localStorage.setItem.bind(localStorage);
localStorage.setItem = function(k, v) {
  _origSetItem(k, v);
  if (k && k.startsWith('pocket_')) syncStateToDrive();
};

function buildGameSaveHook(gameKey, savedJsonStr) {
  const safeKey = JSON.stringify(gameKey);
  const initialData = savedJsonStr || 'null';
  const sOpen = '<' + 'script>';
  const sClose = '</' + 'script>';
  return sOpen + `(function(){
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = function() { return Promise.resolve({}); };
    }
    const GAME_KEY = ${safeKey};
    const SAVED = ${initialData};
    if (SAVED && SAVED.ls) {
      try { Object.keys(SAVED.ls).forEach(k => localStorage.setItem(k, SAVED.ls[k])); } catch(e) {}
    }
    let syncTimer = null;
    function scheduleSync() {
      clearTimeout(syncTimer);
      syncTimer = setTimeout(pushSaveSnapshot, 3000);
    }
    async function pushSaveSnapshot() {
      try {
        const ls = {};
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          ls[k] = localStorage.getItem(k);
        }
        const idbDump = {};
        if (indexedDB.databases) {
          const dbs = await indexedDB.databases();
          for (const info of dbs) {
            if (!info.name || info.name === 'PocketOS_DB') continue;
            idbDump[info.name] = await dumpSingleDB(info.name);
          }
        }
        window.parent.postMessage({ type: 'POCKET_GAME_SAVE', gameKey: GAME_KEY, payload: { ls, idb: idbDump } }, '*');
      } catch(e) {}
    }
    function dumpSingleDB(dbName) {
      return new Promise(res => {
        const r = indexedDB.open(dbName);
        r.onsuccess = () => {
          const d = r.result;
          const stores = Array.from(d.objectStoreNames);
          if (!stores.length) { d.close(); res({}); return; }
          const out = {};
          const tx = d.transaction(stores, 'readonly');
          stores.forEach(s => {
            const st = tx.objectStore(s);
            out[s] = { keyPath: st.keyPath, autoIncrement: st.autoIncrement, entries: [] };
            st.openCursor().onsuccess = ce => {
              const cur = ce.target.result;
              if (cur) {
                let val = cur.value;
                if (val instanceof ArrayBuffer) val = { __ab: Array.from(new Uint8Array(val)) };
                else if (ArrayBuffer.isView(val)) val = { __u8: Array.from(new Uint8Array(val.buffer)) };
                out[s].entries.push({ k: cur.key, v: val });
                cur.continue();
              }
            };
          });
          tx.oncomplete = () => { d.close(); res(out); };
          tx.onerror = () => { d.close(); res(out); };
        };
        r.onerror = () => res({});
      });
    }
    async function hydrateIDB(idbDump) {
      if (!idbDump) return;
      for (const dbName of Object.keys(idbDump)) {
        const stores = idbDump[dbName];
        const storeNames = Object.keys(stores);
        if (!storeNames.length) continue;
        await new Promise(res => {
          const r = indexedDB.open(dbName, 1);
          r.onupgradeneeded = () => {
            const d = r.result;
            storeNames.forEach(s => {
              if (!d.objectStoreNames.contains(s)) {
                d.createObjectStore(s, { keyPath: stores[s].keyPath || undefined, autoIncrement: !!stores[s].autoIncrement });
              }
            });
          };
          r.onsuccess = () => {
            const d = r.result;
            const valid = storeNames.filter(s => d.objectStoreNames.contains(s));
            if (!valid.length) { d.close(); res(); return; }
            const tx = d.transaction(valid, 'readwrite');
            valid.forEach(s => {
              const st = tx.objectStore(s);
              (stores[s].entries || []).forEach(item => {
                let v = item.v;
                if (v && v.__ab) v = new Uint8Array(v.__ab).buffer;
                else if (v && v.__u8) v = new Uint8Array(v.__u8);
                try { stores[s].keyPath ? st.put(v) : st.put(v, item.k); } catch(e) {}
              });
            });
            tx.oncomplete = () => { d.close(); res(); };
            tx.onerror = () => { d.close(); res(); };
          };
          r.onerror = () => res();
        });
      }
    }
    if (SAVED && SAVED.idb) hydrateIDB(SAVED.idb);
    const origSet = localStorage.setItem.bind(localStorage);
    localStorage.setItem = function(k, v) { origSet(k, v); scheduleSync(); };
    const origTx = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function(names, mode) {
      const tx = origTx.apply(this, arguments);
      if (mode === 'readwrite') tx.addEventListener('complete', scheduleSync);
      return tx;
    };
    window.addEventListener('message', ev => {
      if (ev.data && ev.data.type === 'POCKET_FORCE_SAVE') pushSaveSnapshot();
    });
  })();` + sClose;
}

window.addEventListener('message', async e => {
  if (!e.data || e.data.type !== 'POCKET_GAME_SAVE' || !e.data.gameKey) return;
  const safeName = e.data.gameKey.replace(/[^a-zA-Z0-9_-]/g, '_') + '.json';
  await writeDriveFile('saves/game_saves', safeName, JSON.stringify(e.data.payload));
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', async e => {
    if (!e.data || e.data.type !== 'VFS_READ' || !e.ports[0]) return;
    try {
      const file = await resolveDriveFile(e.data.path);
      const buffer = await file.arrayBuffer();
      const ext = e.data.path.split('.').pop().toLowerCase();
      let hookScript = null;
      if (ext === 'html' || ext === 'htm') {
        const parts = e.data.path.split('/').filter(Boolean);
        const gameKey = (parts[parts.length - 1].toLowerCase() === 'index.html' && parts.length > 1)
          ? parts[parts.length - 2]
          : parts[parts.length - 1];
        let savedJson = null;
        try {
          const saveFile = await resolveDriveFile('saves/game_saves/' + gameKey.replace(/[^a-zA-Z0-9_-]/g, '_') + '.json');
          savedJson = await saveFile.text();
        } catch (err) {}
        hookScript = buildGameSaveHook(gameKey, savedJson);
      }
      e.ports[0].postMessage({ buffer, type: file.type, hookScript }, [buffer]);
    } catch (err) {
      e.ports[0].postMessage({ error: err.message || 'Not found' });
    }
  });
}
// === END OS-CORE.JS PART 1 ===
// === OS-CORE.JS PART 2 ===
function loadSavedWallpaper() {
  if (!db) return;
  db.transaction('assets').objectStore('assets').get('wallpaper').onsuccess = e => {
    const rec = e.target.result;
    if (!rec || !rec.data) return;
    if (currentWpUrl) { URL.revokeObjectURL(currentWpUrl); currentWpUrl = null; }
    if (rec.data instanceof Blob) {
      currentWpUrl = URL.createObjectURL(rec.data);
      document.body.style.backgroundImage = 'url(' + currentWpUrl + ')';
    } else if (typeof rec.data === 'string') {
      document.body.style.backgroundImage = 'url(' + rec.data + ')';
    }
  };
}

// Live 60 FPS GPU Wallpapers (Matrix Rain, 3D Starfield, Synthwave Grid)
let liveWpAnim = null;
function setLiveWallpaper(mode) {
  localStorage.setItem('pocket_live_wp', mode);
  initLiveWallpaper();
}

function initLiveWallpaper() {
  cancelAnimationFrame(liveWpAnim);
  const can = document.getElementById('liveBgCanvas');
  if (!can) return;
  const mode = localStorage.getItem('pocket_live_wp') || 'none';
  if (mode === 'none') {
    can.style.display = 'none';
    return;
  }
  can.style.display = 'block';
  const ctx = can.getContext('2d');
  const resize = () => { can.width = window.innerWidth; can.height = window.innerHeight; };
  resize();
  window.addEventListener('resize', resize);

  if (mode === 'matrix') {
    const cols = Math.floor(can.width / 16);
    const drops = Array(cols).fill(1);
    let last = 0;
    const draw = ts => {
      liveWpAnim = requestAnimationFrame(draw);
      if (document.getElementById('lockScreen')?.classList.contains('active') || document.getElementById('panicScreen')?.classList.contains('active')) return;
      if (ts - last < 45) return;
      last = ts;
      ctx.fillStyle = 'rgba(7, 10, 14, 0.12)';
      ctx.fillRect(0, 0, can.width, can.height);
      ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--accent') || '#10b981';
      ctx.font = '14px monospace';
      for (let i = 0; i < drops.length; i++) {
        const ch = String.fromCharCode(0x30A0 + Math.random() * 96);
        ctx.fillText(ch, i * 16, drops[i] * 16);
        if (drops[i] * 16 > can.height && Math.random() > 0.975) drops[i] = 0;
        drops[i]++;
      }
    };
    draw(0);
  } else if (mode === 'stars') {
    const stars = Array.from({ length: 140 }, () => ({
      x: (Math.random() - 0.5) * can.width,
      y: (Math.random() - 0.5) * can.height,
      z: Math.random() * can.width
    }));
    const draw = () => {
      liveWpAnim = requestAnimationFrame(draw);
      if (document.getElementById('lockScreen')?.classList.contains('active') || document.getElementById('panicScreen')?.classList.contains('active')) return;
      ctx.fillStyle = 'rgba(7, 9, 13, 0.35)';
      ctx.fillRect(0, 0, can.width, can.height);
      const cx = can.width / 2, cy = can.height / 2;
      ctx.fillStyle = '#e2e8f0';
      stars.forEach(s => {
        s.z -= 4;
        if (s.z <= 1) { s.x = (Math.random() - 0.5) * can.width; s.y = (Math.random() - 0.5) * can.height; s.z = can.width; }
        const sx = (s.x / s.z) * cx + cx;
        const sy = (s.y / s.z) * cy + cy;
        const r = Math.max(0.5, (1 - s.z / can.width) * 2.5);
        ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
      });
    };
    draw();
  } else if (mode === 'grid') {
    let offset = 0;
    const draw = () => {
      liveWpAnim = requestAnimationFrame(draw);
      if (document.getElementById('lockScreen')?.classList.contains('active') || document.getElementById('panicScreen')?.classList.contains('active')) return;
      ctx.clearRect(0, 0, can.width, can.height);
      const horizon = can.height * 0.52;
      const accent = getComputedStyle(document.body).getPropertyValue('--accent') || '#0ea5e9';
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 1;
      for (let x = -can.width; x < can.width * 2; x += 65) {
        ctx.beginPath(); ctx.moveTo(can.width / 2 + (x - can.width / 2) * 0.15, horizon); ctx.lineTo(x, can.height); ctx.stroke();
      }
      offset = (offset + 0.8) % 32;
      for (let y = horizon; y < can.height; y += 32) {
        const py = y + offset;
        ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(can.width, py); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };
    draw();
  }
}

// Taskbar Pin/Unpin Customization
const TASKBAR_ITEMS = [
  ['tb_spot', '🔍 Spotlight Search'],
  ['tb_ws', '🖥️ Virtual Workspaces (1/2/3)'],
  ['driveStatusBtn', '💾 Mount OS Button'],
  ['tb_drive', '📁 OS Drive Explorer'],
  ['tb_emu', '🕹️ Retro Emulator'],
  ['tb_media', '🎬 Pocket Theater'],
  ['tb_settings', '⚙️ Settings Gear'],
  ['tb_lock', '🔒 Lock Screen'],
  ['tb_panic', '🛡️ Panic Cover'],
  ['tb_min', '🗕 Show Desktop']
];

function getHiddenTaskbarIds() {
  return JSON.parse(localStorage.getItem('pocket_tb_hidden') || '[]');
}

function toggleTaskbarItem(id) {
  let hidden = getHiddenTaskbarIds();
  if (hidden.includes(id)) hidden = hidden.filter(x => x !== id);
  else hidden.push(id);
  localStorage.setItem('pocket_tb_hidden', JSON.stringify(hidden));
  applyTaskbarPrefs();
}

function applyTaskbarPrefs() {
  const hidden = new Set(getHiddenTaskbarIds());
  TASKBAR_ITEMS.forEach(([id]) => {
    const node = document.getElementById(id);
    if (node) node.classList.toggle('tb-hidden', hidden.has(id));
  });
}

// Virtual Workspaces (1, 2, 3)
function switchWorkspace(ws) {
  currentWorkspace = ws;
  [1, 2, 3].forEach(n => {
    const btn = document.getElementById('wsBtn_' + n);
    if (btn) btn.classList.toggle('active', n === ws);
  });
  Object.keys(windows).forEach(id => {
    const wEl = document.getElementById('win_' + id);
    if (wEl) wEl.classList.toggle('ws-hidden', windows[id].ws !== ws);
  });
  if (activeWinId && windows[activeWinId]?.ws !== ws) activeWinId = null;
  updateTaskbar();
}

// Spotlight Command Launcher (Alt + Space)
let spotItems = [], spotSelIdx = 0;

function openSpotlight() {
  closeMenus();
  const wrap = document.getElementById('spotlightWrap');
  const inp = document.getElementById('spotInput');
  wrap.classList.add('open');
  inp.value = '';
  spotSelIdx = 0;
  renderSpotlight();
  setTimeout(() => inp.focus(), 30);
}

function closeSpotlight() {
  document.getElementById('spotlightWrap').classList.remove('open');
}

function renderSpotlight() {
  const q = (document.getElementById('spotInput')?.value || '').trim();
  const low = q.toLowerCase();
  const box = document.getElementById('spotResults');
  if (!box) return;
  spotItems = [];

  if (q && /^[0-9+\-*/().\s^%]+$/.test(q) && /[+\-*/^%]/.test(q)) {
    try {
      const val = Function('"use strict";return(' + q.replace(/\^/g, '**') + ')')();
      if (typeof val === 'number' && !isNaN(val)) {
        spotItems.push({
          icon: '🧮', title: '= ' + val, tag: 'Copy Result',
          fn: () => { navigator.clipboard?.writeText(String(val)); closeSpotlight(); }
        });
      }
    } catch (e) {}
  }

  BASE_SHORTCUTS.forEach(sc => {
    if (!low || sc.name.toLowerCase().includes(low)) {
      spotItems.push({ icon: sc.emoji, title: sc.name, tag: 'App', fn: () => { closeSpotlight(); sc.fn(); } });
    }
  });

  getPinnedDriveFiles().forEach(df => {
    if (!low || df.name.toLowerCase().includes(low) || df.path.toLowerCase().includes(low)) {
      spotItems.push({
        icon: df.emoji || '🎮', title: df.name, tag: 'OS:\\ Shortcut',
        fn: () => { closeSpotlight(); if (typeof launchDrivePath === 'function') launchDrivePath(df.path); }
      });
    }
  });

  const bms = JSON.parse(localStorage.getItem('pocket_bookmarks') || '[]');
  bms.forEach(bm => {
    if (low && (bm.title.toLowerCase().includes(low) || bm.url.toLowerCase().includes(low))) {
      spotItems.push({
        icon: '🔖', title: bm.title, tag: 'Bookmark',
        fn: () => { closeSpotlight(); window.open(bm.url, '_blank', 'noopener'); }
      });
    }
  });

  const finalize = () => {
    box.innerHTML = '';
    if (spotSelIdx >= spotItems.length) spotSelIdx = 0;
    spotItems.slice(0, 14).forEach((item, idx) => {
      const row = el('div', {
        className: 'spot-row' + (idx === spotSelIdx ? ' sel' : ''),
        onclick: item.fn
      }, [
        el('span', { style: 'font-size:16px;' }, item.icon),
        el('span', { style: 'font-weight:600;' }, item.title),
        el('span', { className: 'spot-tag' }, item.tag)
      ]);
      box.appendChild(row);
    });
  };

  if (db && low.length > 0) {
    db.transaction('apps_meta').objectStore('apps_meta').getAll().onsuccess = e => {
      e.target.result.forEach(app => {
        if (app.name.toLowerCase().includes(low)) {
          spotItems.push({
            icon: app.emoji || '🎮', title: app.name, tag: 'Hub Game',
            fn: () => { closeSpotlight(); launchAppWin(app); }
          });
        }
      });
      finalize();
    };
  } else {
    finalize();
  }
}

function handleSpotlightKey(e) {
  if (e.key === 'Escape') { closeSpotlight(); return; }
  if (e.key === 'ArrowDown') { e.preventDefault(); spotSelIdx = (spotSelIdx + 1) % Math.max(1, Math.min(14, spotItems.length)); renderSpotlight(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); spotSelIdx = (spotSelIdx - 1 + Math.min(14, spotItems.length)) % Math.max(1, Math.min(14, spotItems.length)); renderSpotlight(); }
  else if (e.key === 'Enter' && spotItems[spotSelIdx]) { e.preventDefault(); spotItems[spotSelIdx].fn(); }
}

// Profile & Lock Screen
function loadProfile() {
  const name = localStorage.getItem('pocket_user_name') || 'User';
  const avatar = localStorage.getItem('pocket_user_avatar') || '🧑‍💻';
  const pin = localStorage.getItem('pocket_user_pin') || '';
  document.getElementById('smName').textContent = name;
  document.getElementById('smAvatar').textContent = avatar;
  document.getElementById('lockName').textContent = name;
  document.getElementById('lockAvatar').textContent = avatar;
  const pinBox = document.getElementById('pinInput');
  pinBox.style.display = pin ? 'block' : 'none';
  pinBox.value = '';
  document.getElementById('lockErr').textContent = '';
}

function lockOS() {
  closeMenus();
  closeSpotlight();
  loadProfile();
  document.querySelectorAll('video, audio').forEach(m => m.pause());
  document.getElementById('lockScreen').classList.add('active');
  if (localStorage.getItem('pocket_user_pin')) setTimeout(() => document.getElementById('pinInput').focus(), 50);
}

function attemptUnlock() {
  const savedPin = localStorage.getItem('pocket_user_pin') || '';
  const entered = document.getElementById('pinInput').value;
  if (!savedPin || entered === savedPin) {
    document.getElementById('lockScreen').classList.remove('active');
    document.getElementById('pinInput').value = '';
    document.getElementById('lockErr').textContent = '';
  } else {
    document.getElementById('lockErr').textContent = 'Incorrect PIN';
    document.getElementById('pinInput').value = '';
  }
}

let lastActivity = Date.now();
['mousemove', 'keydown', 'mousedown', 'touchstart'].forEach(ev =>
  window.addEventListener(ev, () => { lastActivity = Date.now(); }, { passive: true })
);
setInterval(() => {
  const mins = Number(localStorage.getItem('pocket_idle_mins') || '0');
  if (mins > 0 && !document.getElementById('lockScreen').classList.contains('active')) {
    if (Date.now() - lastActivity > mins * 60000) lockOS();
  }
}, 5000);

// Custom SVG Vector Icons + Desktop Grid
const SVG_ICONS = {
  drive: '<svg viewBox="0 0 24 24"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
  hub: '<svg viewBox="0 0 24 24"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/></svg>',
  emu: '<svg viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="4"/><path d="M6 12h4M8 10v4M15 11h.01M18 13h.01"/></svg>',
  media: '<svg viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="m10 8 5 3-5 3V8zM8 21h8M12 17v4"/></svg>',
  code: '<svg viewBox="0 0 24 24"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>',
  notes: '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>',
  paint: '<svg viewBox="0 0 24 24"><path d="M18.37 2.63 14 7l-1.59-1.59a2 2 0 0 0-2.82 0L8 7l9 9 1.59-1.59a2 2 0 0 0 0-2.82L17 10l4.37-4.37a2.12 2.12 0 1 0-3-3Z"/><path d="M9 8c-2 3-4 3.5-7 4l8 10c2-1 6-5 6-7"/></svg>',
  bm: '<svg viewBox="0 0 24 24"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>',
  clip: '<svg viewBox="0 0 24 24"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>',
  calc: '<svg viewBox="0 0 24 24"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="11" x2="8" y2="11"/><line x1="12" y1="11" x2="12" y2="11"/><line x1="16" y1="11" x2="16" y2="11"/><line x1="8" y1="16" x2="8" y2="16"/><line x1="12" y1="16" x2="16" y2="16"/></svg>',
  monitor: '<svg viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
  settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>'
};

const BASE_SHORTCUTS = [
  { id: 'drive', name: 'OS Drive', emoji: '💾', svg: SVG_ICONS.drive, bg: 'linear-gradient(135deg, #10b981, #047857)', fn: () => openDriveExplorer() },
  { id: 'hub', name: 'App Hub', emoji: '🚀', svg: SVG_ICONS.hub, bg: 'linear-gradient(135deg, #0ea5e9, #2563eb)', fn: () => openLauncher() },
  { id: 'emu', name: 'Emulator', emoji: '🕹️', svg: SVG_ICONS.emu, bg: 'linear-gradient(135deg, #8b5cf6, #5b21b6)', fn: () => openEmulator() },
  { id: 'media', name: 'Theater', emoji: '🎬', svg: SVG_ICONS.media, bg: 'linear-gradient(135deg, #f43f5e, #be123c)', fn: () => openMedia() },
  { id: 'code', name: 'Code IDE', emoji: '⚡', svg: SVG_ICONS.code, bg: 'linear-gradient(135deg, #06b6d4, #0284c7)', fn: () => openSandbox() },
  { id: 'notes', name: 'Notepad', emoji: '📝', svg: SVG_ICONS.notes, bg: 'linear-gradient(135deg, #f59e0b, #d97706)', fn: () => openNotes() },
  { id: 'paint', name: 'Paint', emoji: '🎨', svg: SVG_ICONS.paint, bg: 'linear-gradient(135deg, #ec4899, #9333ea)', fn: () => openPaint() },
  { id: 'bm', name: 'Bookmarks', emoji: '🔖', svg: SVG_ICONS.bm, bg: 'linear-gradient(135deg, #6366f1, #4338ca)', fn: () => openBookmarks() },
  { id: 'clip', name: 'Clipboard', emoji: '📋', svg: SVG_ICONS.clip, bg: 'linear-gradient(135deg, #14b8a6, #0d9488)', fn: () => openClipVault() },
  { id: 'calc', name: 'Calculator', emoji: '🧮', svg: SVG_ICONS.calc, bg: 'linear-gradient(135deg, #22c55e, #15803d)', fn: () => openCalc() },
  { id: 'monitor', name: 'Tasks', emoji: '📊', svg: SVG_ICONS.monitor, bg: 'linear-gradient(135deg, #3b82f6, #1d4ed8)', fn: () => openMonitor() },
  { id: 'settings', name: 'Settings', emoji: '⚙️', svg: SVG_ICONS.settings, bg: 'linear-gradient(135deg, #64748b, #334155)', fn: () => openSettings() }
];

function getPinnedIds() { return JSON.parse(localStorage.getItem('pocket_pinned_apps') || '[]'); }
function getPinnedDriveFiles() { return JSON.parse(localStorage.getItem('pocket_pinned_drive') || '[]'); }

function togglePinApp(e, appId) {
  e.stopPropagation();
  let pinned = getPinnedIds();
  if (pinned.includes(appId)) pinned = pinned.filter(id => id !== appId);
  else pinned.push(appId);
  localStorage.setItem('pocket_pinned_apps', JSON.stringify(pinned));
  if (typeof renderLauncherGrid === 'function') renderLauncherGrid();
  renderDesktopIcons();
}

function renderDesktopIcons() {
  const desk = document.getElementById('desktop');
  const ghost = document.getElementById('snapGhost');
  document.querySelectorAll('.icon').forEach(node => node.remove());
  const savedPos = JSON.parse(localStorage.getItem('pocket_icon_pos') || '{}');

  const drawList = items => {
    const frag = document.createDocumentFragment();
    items.forEach((sc, idx) => {
      const col = Math.floor(idx / 6);
      const row = idx % 6;
      const pos = savedPos[sc.id] || { x: GRID_PAD + col * CELL_W, y: GRID_PAD + row * CELL_H };
      const box = el('div', { className: 'icon-box', style: 'background:' + sc.bg });
      if (sc.svg) box.innerHTML = sc.svg;
      else box.textContent = sc.emoji;

      const iconEl = el('div', {
        className: 'icon',
        style: 'left:' + pos.x + 'px; top:' + pos.y + 'px;'
      }, [box, el('span', null, sc.name)]);

      let startX = 0, startY = 0, origX = 0, origY = 0, moved = false;
      iconEl.onmousedown = e => {
        if (e.button !== 0) return;
        e.stopPropagation(); closeMenus();
        startX = e.clientX; startY = e.clientY;
        origX = iconEl.offsetLeft; origY = iconEl.offsetTop;
        moved = false;

        const onMove = ev => {
          const dx = ev.clientX - startX, dy = ev.clientY - startY;
          if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
            moved = true; iconEl.classList.add('dragging'); ghost.style.display = 'block';
          }
          if (moved) {
            const rawX = Math.max(0, Math.min(desk.clientWidth - 82, origX + dx));
            const rawY = Math.max(0, Math.min(desk.clientHeight - 86, origY + dy));
            iconEl.style.left = rawX + 'px'; iconEl.style.top = rawY + 'px';
            const snapped = snapToGrid(rawX, rawY, desk.clientWidth, desk.clientHeight);
            ghost.style.left = snapped.x + 'px'; ghost.style.top = snapped.y + 'px';
          }
        };

        const onUp = () => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          iconEl.classList.remove('dragging');
          ghost.style.display = 'none';
          if (moved) {
            const snapped = snapToGrid(iconEl.offsetLeft, iconEl.offsetTop, desk.clientWidth, desk.clientHeight);
            iconEl.style.left = snapped.x + 'px'; iconEl.style.top = snapped.y + 'px';
            const allPos = JSON.parse(localStorage.getItem('pocket_icon_pos') || '{}');
            allPos[sc.id] = snapped;
            localStorage.setItem('pocket_icon_pos', JSON.stringify(allPos));
          } else sc.fn();
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      };
      frag.appendChild(iconEl);
    });
    desk.appendChild(frag);
  };

  const driveShortcuts = getPinnedDriveFiles().map(df => ({
    id: 'drv_' + df.path, name: df.name, emoji: df.emoji || '🎮',
    bg: 'linear-gradient(135deg, #f97316, #c2410c)',
    fn: () => { if (typeof launchDrivePath === 'function') launchDrivePath(df.path); }
  }));

  const pinnedIds = getPinnedIds();
  if (db && pinnedIds.length) {
    db.transaction('apps_meta').objectStore('apps_meta').getAll().onsuccess = e => {
      const metaMap = {};
      e.target.result.forEach(a => metaMap[a.id] = a);
      const pinnedShortcuts = pinnedIds.filter(id => metaMap[id]).map(id => ({
        id: 'pin_' + id, name: metaMap[id].name, emoji: metaMap[id].emoji || '🎮',
        bg: metaMap[id].bg || 'linear-gradient(135deg, #14b8a6, #0f766e)',
        fn: () => launchAppWin(metaMap[id])
      }));
      drawList([...BASE_SHORTCUTS, ...pinnedShortcuts, ...driveShortcuts]);
    };
  } else drawList([...BASE_SHORTCUTS, ...driveShortcuts]);
}

function resetIconPositions() {
  localStorage.removeItem('pocket_icon_pos');
  renderDesktopIcons();
}

function updateClock() {
  const now = new Date();
  const t = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dStr = now.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
  document.getElementById('clock').textContent = t;
  document.getElementById('wTime').textContent = t;
  document.getElementById('wDate').textContent = dStr;
  document.getElementById('lockClock').textContent = t;
  document.getElementById('lockDate').textContent = dStr;
}
setInterval(updateClock, 1000);
updateClock();

const wTodoEl = document.getElementById('wTodo');
wTodoEl.value = localStorage.getItem('pocket_wtodo') || '';
wTodoEl.oninput = debounce(() => localStorage.setItem('pocket_wtodo', wTodoEl.value), 300);
function toggleWidget() { document.getElementById('deskWidget').classList.toggle('hide'); }

const savedTheme = localStorage.getItem('pocket_os_theme');
if (savedTheme) document.body.className = savedTheme;
if (localStorage.getItem('pocket_panic_title')) document.getElementById('panicTitle').textContent = localStorage.getItem('pocket_panic_title');
if (localStorage.getItem('pocket_panic_body')) document.getElementById('panicBody').textContent = localStorage.getItem('pocket_panic_body');

function togglePanic() {
  const p = document.getElementById('panicScreen');
  const active = p.classList.toggle('active');
  const fakeTab = localStorage.getItem('pocket_panic_tab') || 'Unit 4 Notes - Google Docs';
  document.title = active ? fakeTab : 'Pocket OS Beta v0.1.0';
  if (active) {
    minimizeAll();
    document.querySelectorAll('video, audio').forEach(m => m.pause());
    const ytFrame = document.getElementById('ytEmbedFrame');
    if (ytFrame) ytFrame.src = 'about:blank';
  }
}

let lastEscTime = 0;
window.addEventListener('keydown', e => {
  if (e.altKey && e.code === 'Space') {
    e.preventDefault();
    const wrap = document.getElementById('spotlightWrap');
    wrap.classList.contains('open') ? closeSpotlight() : openSpotlight();
    return;
  }
  if (e.altKey && e.code === 'Digit1') { e.preventDefault(); switchWorkspace(1); return; }
  if (e.altKey && e.code === 'Digit2') { e.preventDefault(); switchWorkspace(2); return; }
  if (e.altKey && e.code === 'Digit3') { e.preventDefault(); switchWorkspace(3); return; }

  const pMode = localStorage.getItem('pocket_panic_key') || 'Backquote';
  if (pMode === 'Backquote' && e.code === 'Backquote') { e.preventDefault(); togglePanic(); return; }
  if (pMode === 'AltP' && e.altKey && e.code === 'KeyP') { e.preventDefault(); togglePanic(); return; }
  if (pMode === 'DoubleEsc' && e.code === 'Escape') {
    const now = Date.now();
    if (now - lastEscTime < 450) { e.preventDefault(); togglePanic(); }
    lastEscTime = now;
    return;
  }
  if (e.altKey && e.code === 'KeyL') { e.preventDefault(); lockOS(); return; }

  const tag = document.activeElement ? document.activeElement.tagName : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  if (activeWinId === 'calc' && typeof handleCalcBtn === 'function') {
    if (e.key.length === 1 && '0123456789+-*/().'.includes(e.key)) { e.preventDefault(); handleCalcBtn(e.key); }
    else if (e.key === 'Enter' || e.key === '=') { e.preventDefault(); handleCalcBtn('EQ'); }
    else if (e.key === 'Backspace') { e.preventDefault(); handleCalcBtn('DEL'); }
    else if (e.key === 'Delete') { e.preventDefault(); handleCalcBtn('CLR'); }
    return;
  }

  const vid = document.getElementById('osVid');
  const mediaWin = document.getElementById('win_media');
  if (!vid || !mediaWin || mediaWin.classList.contains('min') || (typeof theaterMode !== 'undefined' && theaterMode !== 'usb')) return;

  if (e.code === 'Space') { e.preventDefault(); vid.paused ? vid.play() : vid.pause(); }
  else if (e.code === 'ArrowRight' || e.code === 'KeyL') { vid.currentTime = Math.min(vid.duration || 0, vid.currentTime + 10); }
  else if (e.code === 'ArrowLeft' || e.code === 'KeyJ') { vid.currentTime = Math.max(0, vid.currentTime - 10); }
  else if (e.code === 'ArrowUp') { e.preventDefault(); vid.volume = Math.min(1, +(vid.volume + 0.1).toFixed(2)); }
  else if (e.code === 'ArrowDown') { e.preventDefault(); vid.volume = Math.max(0, +(vid.volume - 0.1).toFixed(2)); }
  else if (e.code === 'KeyM') { vid.muted = !vid.muted; }
  else if (e.code === 'KeyF') { if (vid.requestFullscreen) vid.requestFullscreen(); }
});

function toggleStart(e) {
  e.stopPropagation();
  document.getElementById('ctxMenu').style.display = 'none';
  document.getElementById('startMenu').classList.toggle('open');
}
function openCtx(e) {
  if (e.target.id !== 'desktop' && e.target.id !== 'liveBgCanvas') return;
  e.preventDefault();
  document.getElementById('startMenu').classList.remove('open');
  const m = document.getElementById('ctxMenu');
  m.style.display = 'flex';
  m.style.left = Math.min(window.innerWidth - 235, e.clientX) + 'px';
  m.style.top = Math.min(window.innerHeight - 330, e.clientY) + 'px';
}
function closeMenus() {
  document.getElementById('startMenu').classList.remove('open');
  document.getElementById('ctxMenu').style.display = 'none';
}

function createWindow(id, title, w, h, bodyNode, isIframe, onClose) {
  if (windows[id]) {
    switchWorkspace(windows[id].ws);
    const existing = document.getElementById('win_' + id);
    existing.classList.remove('min');
    focusWin(id);
    return;
  }
  const win = el('div', { id: 'win_' + id, className: 'win' });
  win.style.width = Math.min(w, window.innerWidth - 40) + 'px';
  win.style.height = Math.min(h, window.innerHeight - 60) + 'px';
  const offset = (Object.keys(windows).length % 6) * 22;
  win.style.top = (24 + offset) + 'px';
  win.style.left = (110 + offset) + 'px';
  win.style.zIndex = ++zCounter;

  const tChildren = [el('b', null, title)];
  if (isIframe) {
    tChildren.push(el('button', {
      className: 'btn-dark',
      style: 'padding:2px 8px; font-size:11px;',
      title: 'Force Save Game World/Data to OS/saves/game_saves/',
      onclick: () => {
        const f = document.querySelector('#win_' + id + ' iframe');
        if (f && f.contentWindow) f.contentWindow.postMessage({ type: 'POCKET_FORCE_SAVE' }, '*');
      }
    }, '💾 Save'));
    tChildren.push(el('button', {
      className: 'btn-sm',
      style: 'padding:2px 8px; font-size:11px;',
      onclick: () => fullFrame(id)
    }, '⛶ Fullscreen'));
  }
  tChildren.push(el('div', { className: 'w-btns' }, [
    el('button', { className: 'w-btn w-min', title: 'Minimize', onclick: () => minWin(id) }),
    el('button', { className: 'w-btn w-max', title: 'Maximize', onclick: () => maxWin(id) }),
    el('button', { className: 'w-btn w-cls', title: 'Close', onclick: () => closeWin(id) })
  ]));

  const titlebar = el('div', {
    className: 'titlebar',
    onmousedown: e => startDrag(e, id),
    ondblclick: () => maxWin(id)
  }, tChildren);

  const body = el('div', { className: 'win-body' }, bodyNode);
  win.appendChild(titlebar);
  win.appendChild(body);
  win.onmousedown = () => focusWin(id);
  document.getElementById('desktop').appendChild(win);

  windows[id] = { title, onClose, ws: currentWorkspace };
  updateTaskbar();
  focusWin(id);
}

function focusWin(id) {
  activeWinId = id;
  const wEl = document.getElementById('win_' + id);
  if (wEl) wEl.style.zIndex = ++zCounter;
  document.querySelectorAll('.task-tab').forEach(t => t.classList.toggle('active', t.dataset.id === id));
}
function minWin(id) {
  document.getElementById('win_' + id).classList.add('min');
  if (activeWinId === id) {
    activeWinId = null;
    document.querySelectorAll('.task-tab').forEach(t => t.classList.remove('active'));
  }
}
function maxWin(id) { document.getElementById('win_' + id).classList.toggle('max'); }
function minimizeAll() { Object.keys(windows).forEach(id => { if (windows[id].ws === currentWorkspace) minWin(id); }); }
function closeWin(id) {
  if (windows[id] && windows[id].onClose) windows[id].onClose();
  const wEl = document.getElementById('win_' + id);
  if (wEl) wEl.remove();
  delete windows[id];
  if (activeWinId === id) activeWinId = null;
  updateTaskbar();
}
function fullFrame(id) {
  const f = document.querySelector('#win_' + id + ' iframe');
  if (f && f.requestFullscreen) f.requestFullscreen();
}

function updateTaskbar() {
  const list = document.getElementById('taskList');
  list.innerHTML = '';
  Object.keys(windows).filter(id => windows[id].ws === currentWorkspace).forEach(id => {
    const tab = el('div', {
      className: 'task-tab' + (activeWinId === id ? ' active' : ''),
      onclick: () => {
        const wEl = document.getElementById('win_' + id);
        if (wEl.classList.contains('min')) { wEl.classList.remove('min'); focusWin(id); }
        else if (activeWinId === id) minWin(id);
        else focusWin(id);
      }
    }, windows[id].title);
    tab.dataset.id = id;
    list.appendChild(tab);
  });
}

let dragId = null, offX = 0, offY = 0, snapSide = null;
function startDrag(e, id) {
  if (e.target.tagName === 'BUTTON') return;
  const wEl = document.getElementById('win_' + id);
  if (wEl.classList.contains('max')) return;
  dragId = id; offX = e.clientX - wEl.offsetLeft; offY = e.clientY - wEl.offsetTop;
  snapSide = null;
}
window.addEventListener('mousemove', e => {
  if (!dragId) return;
  const wEl = document.getElementById('win_' + dragId);
  const desk = document.getElementById('desktop');
  const wGhost = document.getElementById('winSnapGhost');
  wEl.style.left = Math.max(0, e.clientX - offX) + 'px';
  wEl.style.top = Math.max(0, e.clientY - offY) + 'px';

  if (e.clientX <= 14) {
    snapSide = 'left'; wGhost.style.display = 'block'; wGhost.style.left = '6px';
    wGhost.style.width = (desk.clientWidth / 2 - 9) + 'px';
  } else if (e.clientX >= desk.clientWidth - 14) {
    snapSide = 'right'; wGhost.style.display = 'block'; wGhost.style.left = (desk.clientWidth / 2 + 3) + 'px';
    wGhost.style.width = (desk.clientWidth / 2 - 9) + 'px';
  } else {
    snapSide = null; wGhost.style.display = 'none';
  }
});
window.addEventListener('mouseup', () => {
  if (dragId && snapSide) {
    const wEl = document.getElementById('win_' + dragId);
    const desk = document.getElementById('desktop');
    wEl.style.top = '0px'; wEl.style.height = desk.clientHeight + 'px';
    wEl.style.width = Math.floor(desk.clientWidth / 2) + 'px';
    wEl.style.left = snapSide === 'left' ? '0px' : Math.floor(desk.clientWidth / 2) + 'px';
  }
  document.getElementById('winSnapGhost').style.display = 'none';
  dragId = null; snapSide = null;
});
// === END OS-CORE.JS PART 2 ===
