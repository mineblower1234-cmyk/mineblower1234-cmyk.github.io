let zCounter = 10, windows = {}, activeWinId = null, db = null, currentWpUrl = null;
let driveRootHandle = null, savedDriveHandle = null;
const GRID_PAD = 16, CELL_W = 94, CELL_H = 94;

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

async function mountLocalDrive() {
  if (!window.showDirectoryPicker) return alert('Directory mounting is not supported in this browser.');
  try {
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    driveRootHandle = handle;
    savedDriveHandle = handle;
    if (db) db.transaction('assets', 'readwrite').objectStore('assets').put({ id: 'drive_handle', handle });
    updateDriveBadge();
    if (typeof refreshDriveExplorer === 'function') refreshDriveExplorer();
    return true;
  } catch (err) { return false; }
}

async function ensureDriveReady() {
  if (driveRootHandle) return true;
  if (savedDriveHandle) {
    try {
      const perm = await savedDriveHandle.requestPermission({ mode: 'readwrite' });
      if (perm === 'granted') {
        driveRootHandle = savedDriveHandle;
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
        driveRootHandle = rec.handle;
        updateDriveBadge();
      } else {
        const btn = document.getElementById('driveStatusBtn');
        if (btn) {
          btn.textContent = '💾 Reconnect: ' + rec.handle.name;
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
  btn.textContent = '💾 Drive:\\ (' + driveRootHandle.name + ')';
  btn.classList.add('mounted');
  btn.onclick = () => openDriveExplorer();
}

async function resolveDriveFile(relPath) {
  if (!driveRootHandle) throw new Error('Drive not mounted');
  const parts = relPath.split('/').filter(Boolean);
  let dir = driveRootHandle;
  for (let i = 0; i < parts.length - 1; i++) dir = await dir.getDirectoryHandle(parts[i]);
  const fh = await dir.getFileHandle(parts[parts.length - 1]);
  return await fh.getFile();
}

async function writeDriveFile(subFolder, fileName, data) {
  if (!driveRootHandle) return false;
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

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', async e => {
    if (!e.data || e.data.type !== 'VFS_READ' || !e.ports[0]) return;
    try {
      const file = await resolveDriveFile(e.data.path);
      const buffer = await file.arrayBuffer();
      e.ports[0].postMessage({ buffer, type: file.type }, [buffer]);
    } catch (err) {
      e.ports[0].postMessage({ error: err.message || 'Not found' });
    }
  });
}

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

const BASE_SHORTCUTS = [
  { id: 'drive', name: 'Drive Explorer', emoji: '💾', bg: 'linear-gradient(135deg, #10b981, #047857)', fn: () => openDriveExplorer() },
  { id: 'hub', name: 'App & Game Hub', emoji: '🚀', bg: 'linear-gradient(135deg, #0ea5e9, #2563eb)', fn: () => openLauncher() },
  { id: 'emu', name: 'Retro Emulator', emoji: '🕹️', bg: 'linear-gradient(135deg, #8b5cf6, #5b21b6)', fn: () => openEmulator() },
  { id: 'media', name: 'Pocket Theater', emoji: '🎬', bg: 'linear-gradient(135deg, #f43f5e, #be123c)', fn: () => openMedia() },
  { id: 'code', name: 'Code & MD IDE', emoji: '⚡', bg: 'linear-gradient(135deg, #06b6d4, #0284c7)', fn: () => openSandbox() },
  { id: 'notes', name: 'Notepad', emoji: '📝', bg: 'linear-gradient(135deg, #f59e0b, #d97706)', fn: () => openNotes() },
  { id: 'paint', name: 'Paint Studio', emoji: '🎨', bg: 'linear-gradient(135deg, #ec4899, #9333ea)', fn: () => openPaint() },
  { id: 'bm', name: 'Bookmarks', emoji: '🔖', bg: 'linear-gradient(135deg, #6366f1, #4338ca)', fn: () => openBookmarks() },
  { id: 'clip', name: 'Clipboard Vault', emoji: '📋', bg: 'linear-gradient(135deg, #14b8a6, #0d9488)', fn: () => openClipVault() },
  { id: 'calc', name: 'Calculator', emoji: '🧮', bg: 'linear-gradient(135deg, #22c55e, #15803d)', fn: () => openCalc() },
  { id: 'monitor', name: 'Task Manager', emoji: '📊', bg: 'linear-gradient(135deg, #3b82f6, #1d4ed8)', fn: () => openMonitor() },
  { id: 'settings', name: 'Settings', emoji: '⚙️', bg: 'linear-gradient(135deg, #64748b, #334155)', fn: () => openSettings() }
];

function getPinnedIds() {
  return JSON.parse(localStorage.getItem('pocket_pinned_apps') || '[]');
}

function getPinnedDriveFiles() {
  return JSON.parse(localStorage.getItem('pocket_pinned_drive') || '[]');
}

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
      const iconEl = el('div', {
        className: 'icon',
        style: 'left:' + pos.x + 'px; top:' + pos.y + 'px;'
      }, [
        el('div', { className: 'icon-box', style: 'background:' + sc.bg }, sc.emoji),
        el('span', null, sc.name)
      ]);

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
            moved = true;
            iconEl.classList.add('dragging');
            ghost.style.display = 'block';
          }
          if (moved) {
            const rawX = Math.max(0, Math.min(desk.clientWidth - 82, origX + dx));
            const rawY = Math.max(0, Math.min(desk.clientHeight - 86, origY + dy));
            iconEl.style.left = rawX + 'px';
            iconEl.style.top = rawY + 'px';
            const snapped = snapToGrid(rawX, rawY, desk.clientWidth, desk.clientHeight);
            ghost.style.left = snapped.x + 'px';
            ghost.style.top = snapped.y + 'px';
          }
        };

        const onUp = () => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          iconEl.classList.remove('dragging');
          ghost.style.display = 'none';
          if (moved) {
            const snapped = snapToGrid(iconEl.offsetLeft, iconEl.offsetTop, desk.clientWidth, desk.clientHeight);
            iconEl.style.left = snapped.x + 'px';
            iconEl.style.top = snapped.y + 'px';
            const allPos = JSON.parse(localStorage.getItem('pocket_icon_pos') || '{}');
            allPos[sc.id] = snapped;
            localStorage.setItem('pocket_icon_pos', JSON.stringify(allPos));
          } else {
            sc.fn();
          }
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      };
      frag.appendChild(iconEl);
    });
    desk.appendChild(frag);
  };

  const driveShortcuts = getPinnedDriveFiles().map(df => ({
    id: 'drv_' + df.path,
    name: df.name,
    emoji: df.emoji || '🎮',
    bg: 'linear-gradient(135deg, #f97316, #c2410c)',
    fn: () => { if (typeof launchDrivePath === 'function') launchDrivePath(df.path); }
  }));

  const pinnedIds = getPinnedIds();
  if (db && pinnedIds.length) {
    db.transaction('apps_meta').objectStore('apps_meta').getAll().onsuccess = e => {
      const metaMap = {};
      e.target.result.forEach(a => metaMap[a.id] = a);
      const pinnedShortcuts = pinnedIds.filter(id => metaMap[id]).map(id => ({
        id: 'pin_' + id,
        name: metaMap[id].name,
        emoji: metaMap[id].emoji || '🎮',
        bg: metaMap[id].bg || 'linear-gradient(135deg, #14b8a6, #0f766e)',
        fn: () => launchAppWin(metaMap[id])
      }));
      drawList([...BASE_SHORTCUTS, ...pinnedShortcuts, ...driveShortcuts]);
    };
  } else {
    drawList([...BASE_SHORTCUTS, ...driveShortcuts]);
  }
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
  document.title = active ? fakeTab : 'Pocket OS v8.1';
  if (active) {
    minimizeAll();
    document.querySelectorAll('video, audio').forEach(m => m.pause());
    const ytFrame = document.getElementById('ytEmbedFrame');
    if (ytFrame) ytFrame.src = 'about:blank';
  }
}

let lastEscTime = 0;
window.addEventListener('keydown', e => {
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
  if (e.target.id !== 'desktop') return;
  e.preventDefault();
  document.getElementById('startMenu').classList.remove('open');
  const m = document.getElementById('ctxMenu');
  m.style.display = 'flex';
  m.style.left = Math.min(window.innerWidth - 225, e.clientX) + 'px';
  m.style.top = Math.min(window.innerHeight - 330, e.clientY) + 'px';
}
function closeMenus() {
  document.getElementById('startMenu').classList.remove('open');
  document.getElementById('ctxMenu').style.display = 'none';
}

function createWindow(id, title, w, h, bodyNode, isIframe, onClose) {
  if (windows[id]) {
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

  windows[id] = { title, onClose };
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
function minimizeAll() { Object.keys(windows).forEach(id => minWin(id)); }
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
  Object.keys(windows).forEach(id => {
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
    snapSide = 'left';
    wGhost.style.display = 'block';
    wGhost.style.left = '6px';
    wGhost.style.width = (desk.clientWidth / 2 - 9) + 'px';
  } else if (e.clientX >= desk.clientWidth - 14) {
    snapSide = 'right';
    wGhost.style.display = 'block';
    wGhost.style.left = (desk.clientWidth / 2 + 3) + 'px';
    wGhost.style.width = (desk.clientWidth / 2 - 9) + 'px';
  } else {
    snapSide = null;
    wGhost.style.display = 'none';
  }
});
window.addEventListener('mouseup', () => {
  if (dragId && snapSide) {
    const wEl = document.getElementById('win_' + dragId);
    const desk = document.getElementById('desktop');
    wEl.style.top = '0px';
    wEl.style.height = desk.clientHeight + 'px';
    wEl.style.width = Math.floor(desk.clientWidth / 2) + 'px';
    wEl.style.left = snapSide === 'left' ? '0px' : Math.floor(desk.clientWidth / 2) + 'px';
  }
  document.getElementById('winSnapGhost').style.display = 'none';
  dragId = null; snapSide = null;
});
