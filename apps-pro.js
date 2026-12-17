// === APPS-PRO.JS PART 1 ===
let drivePathStack = [];

function openDriveExplorer() {
  const pathBar = el('div', { id: 'drivePathBar', className: 'toolbar-row', style: 'background:#13151a;' });
  const quickFolders = [
    ['saves', '💾 saves'],
    ['websm', '⚡ websm'],
    ['roms', '🕹️ roms'],
    ['html games', '🎮 html games']
  ].map(([folder, label]) => el('button', {
    className: 'btn-dark',
    style: 'text-align:left; padding:6px 8px;',
    onclick: () => { drivePathStack = [folder]; refreshDriveExplorer(); }
  }, label));

  const leftTree = el('div', { id: 'driveSidebar', style: 'width:175px; background:#15171c; border-right:1px solid #2d3139; padding:8px; display:flex; flex-direction:column; gap:5px; font-size:12px;' }, [
    el('button', { className: 'btn-sm', onclick: mountLocalDrive }, '📂 Mount / Change OS'),
    el('button', { className: 'btn-dark', onclick: createDriveFolder }, '+ New Folder'),
    el('div', { style: 'height:1px; background:#2d3139; margin:4px 0;' }),
    el('b', { style: 'font-size:11px; color:#94a3b8; padding-left:2px;' }, 'QUICK JUMP (OS:\\)'),
    ...quickFolders,
    el('div', { style: 'height:1px; background:#2d3139; margin:4px 0;' }),
    el('div', { style: 'color:#94a3b8; font-size:10.5px; line-height:1.4;' }, 'Click 📌 next to any game or file to create a Desktop Shortcut. HTML & WASM games auto-save to OS:\\saves\\game_saves\\!')
  ]);
  const filePane = el('div', { id: 'driveFilePane', style: 'flex:1; overflow-y:auto; background:#111318;' });
  createWindow('drive', 'OS Drive Explorer (OS:\\)', 720, 440, [pathBar, el('div', { style: 'flex:1; display:flex; overflow:hidden;' }, [leftTree, filePane])]);
  refreshDriveExplorer();
}

async function getCurrentDriveDir() {
  let dir = driveRootHandle;
  for (const name of drivePathStack) dir = await dir.getDirectoryHandle(name, { create: true });
  return dir;
}

async function createDriveFolder() {
  if (!driveRootHandle) return alert('Mount your OS folder first.');
  if (driveRootHandle._isFirefoxFallback) return alert('Firefox fallback mount is read-only.');
  const name = prompt('New folder name:');
  if (!name || !name.trim()) return;
  try {
    const dir = await getCurrentDriveDir();
    await dir.getDirectoryHandle(name.trim(), { create: true });
    refreshDriveExplorer();
  } catch (err) { alert('Could not create folder: ' + err.message); }
}

function togglePinDriveFile(e, relPath, defaultName, defaultEmoji) {
  e.stopPropagation();
  let list = getPinnedDriveFiles();
  const existingIdx = list.findIndex(x => x.path === relPath);
  if (existingIdx !== -1) {
    list.splice(existingIdx, 1);
  } else {
    const label = prompt('Desktop shortcut name:', defaultName);
    if (label === null) return;
    const icon = prompt('Shortcut emoji icon (e.g. ⛏️, 🌳, 🕹️, 🎮, 🎬):', defaultEmoji);
    list.push({
      path: relPath,
      name: label.trim() || defaultName,
      emoji: (icon && icon.trim()) ? icon.trim() : defaultEmoji
    });
  }
  localStorage.setItem('pocket_pinned_drive', JSON.stringify(list));
  refreshDriveExplorer();
  renderDesktopIcons();
}

async function refreshDriveExplorer() {
  const bar = document.getElementById('drivePathBar');
  const pane = document.getElementById('driveFilePane');
  if (!bar || !pane) return;

  bar.innerHTML = '';
  bar.appendChild(el('button', { className: 'btn-dark', style: 'padding:3px 8px;', onclick: () => { drivePathStack = []; refreshDriveExplorer(); } }, '💾 OS:\\'));
  drivePathStack.forEach((seg, idx) => {
    bar.appendChild(el('span', { style: 'color:#64748b;' }, '/'));
    bar.appendChild(el('button', { className: 'btn-dark', style: 'padding:3px 8px;', onclick: () => { drivePathStack = drivePathStack.slice(0, idx + 1); refreshDriveExplorer(); } }, seg));
  });

  pane.innerHTML = '';
  if (!driveRootHandle) {
    pane.appendChild(el('div', { style: 'padding:30px; text-align:center; color:#94a3b8; font-size:13px;' }, [
      el('p', null, 'Select your OS folder (or any folder to auto-create OS\\saves, websm, roms, and html games).'),
      el('button', { className: 'btn-sm', onclick: mountLocalDrive }, '📂 Mount OS Folder')
    ]));
    return;
  }

  try {
    const entries = [];
    if (driveRootHandle._isFirefoxFallback && ffVirtualFiles) {
      const prefix = drivePathStack.length ? drivePathStack.join('/') + '/' : '';
      const seenDirs = new Set();
      Object.keys(ffVirtualFiles).forEach(fullPath => {
        if (!fullPath.startsWith(prefix)) return;
        const rest = fullPath.slice(prefix.length);
        if (!rest) return;
        const slash = rest.indexOf('/');
        if (slash === -1) {
          entries.push({ name: rest, kind: 'file', ffFile: ffVirtualFiles[fullPath] });
        } else {
          const dName = rest.slice(0, slash);
          if (!seenDirs.has(dName)) { seenDirs.add(dName); entries.push({ name: dName, kind: 'directory' }); }
        }
      });
    } else {
      const dir = await getCurrentDriveDir();
      for await (const [name, handle] of dir.entries()) entries.push({ name, handle, kind: handle.kind });
    }

    entries.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : (a.kind === 'directory' ? -1 : 1)));

    if (drivePathStack.length > 0) {
      pane.appendChild(el('div', { className: 'drive-row', onclick: () => { drivePathStack.pop(); refreshDriveExplorer(); } }, [el('span', null, '⬆️'), el('b', null, '.. (Up one level)')]));
    }
    if (!entries.length) {
      pane.appendChild(el('div', { style: 'padding:20px; color:#64748b; font-size:12.5px;' }, 'Folder is empty.'));
      return;
    }

    const pinnedPaths = new Set(getPinnedDriveFiles().map(x => x.path));

    entries.forEach(item => {
      const icon = item.kind === 'directory' ? '📁' : getFileIcon(item.name);
      const relPath = [...drivePathStack, item.name].join('/');
      const isPinned = pinnedPaths.has(relPath);
      const dotIdx = item.name.lastIndexOf('.');
      const baseName = dotIdx > 0 ? item.name.slice(0, dotIdx) : item.name;
      const suggestedName = (item.name.toLowerCase() === 'index.html' && drivePathStack.length > 0)
        ? drivePathStack[drivePathStack.length - 1]
        : baseName;

      const rowBtns = [];
      if (item.kind === 'file') {
        rowBtns.push(el('button', {
          className: 'btn-dark' + (isPinned ? ' active-mode' : ''),
          style: 'padding:2px 7px; font-size:11px; margin-left:auto;',
          title: isPinned ? 'Unpin from Desktop' : 'Pin Shortcut to Desktop',
          onclick: ev => togglePinDriveFile(ev, relPath, suggestedName, icon)
        }, '📌'));
      }
      if (!driveRootHandle._isFirefoxFallback) {
        rowBtns.push(el('button', {
          className: 'btn-dark',
          style: 'padding:2px 7px; font-size:11px;' + (item.kind === 'directory' ? 'margin-left:auto;' : ''),
          onclick: async ev => {
            ev.stopPropagation();
            if (!confirm('Delete "' + item.name + '"?')) return;
            const dir = await getCurrentDriveDir();
            await dir.removeEntry(item.name, { recursive: true });
            refreshDriveExplorer();
          }
        }, '✕'));
      }

      pane.appendChild(el('div', { className: 'drive-row', onclick: () => openDriveEntry(item) }, [
        el('span', { style: 'font-size:16px;' }, icon),
        el('span', { style: 'flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;' }, item.name),
        ...rowBtns
      ]));
    });
  } catch (err) {
    pane.appendChild(el('div', { style: 'padding:20px; color:#f87171;' }, 'Read error: ' + err.message));
  }
}

function getFileIcon(name) {
  const ext = name.split('.').pop().toLowerCase();
  if (['html', 'htm', 'txt'].includes(ext)) return '🎮';
  if (['mp4', 'webm', 'mkv'].includes(ext)) return '🎬';
  if (['mp3', 'wav', 'ogg'].includes(ext)) return '🎵';
  if (['nes', 'sfc', 'smc', 'gba', 'gb', 'n64', 'nds', 'zip'].includes(ext)) return '🕹️';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) return '🖼️';
  if (ext === 'pdf') return '📕';
  return '📄';
}

async function openDriveEntry(item) {
  if (item.kind === 'directory') { drivePathStack.push(item.name); refreshDriveExplorer(); return; }
  const relPath = [...drivePathStack, item.name].join('/');
  await launchDrivePath(relPath);
}

async function launchDrivePath(relPath) {
  if (!(await ensureDriveReady())) return;
  const fileName = relPath.split('/').pop();
  const ext = fileName.split('.').pop().toLowerCase();
  const customMeta = getPinnedDriveFiles().find(x => x.path === relPath);
  const winTitle = customMeta ? customMeta.name : fileName;

  try {
    if (['html', 'htm'].includes(ext)) {
      const slashIdx = location.pathname.lastIndexOf('/');
      const baseDir = slashIdx > 0 ? location.pathname.slice(0, slashIdx) : '';
      const vfsUrl = location.origin + baseDir + '/vfs/' + relPath.split('/').map(encodeURIComponent).join('/');
      const frame = el('iframe', { src: vfsUrl, style: 'width:100%; height:100%; border:none; background:#000;', allow: 'fullscreen; pointer-lock; gamepad; cross-origin-isolated' });
      createWindow('vfs_' + btoa(encodeURIComponent(relPath)).slice(0, 12), winTitle, 740, 470, frame, true, () => { frame.src = 'about:blank'; });
      setTimeout(() => frame.focus(), 120);
      return;
    }

    const file = await resolveDriveFile(relPath);
    if (ext === 'txt') {
      const txt = await file.text();
      if (txt.trim().startsWith('<')) {
        const gameKey = fileName.replace(/\.txt$/i, '');
        let savedJson = null;
        try {
          const sf = await resolveDriveFile('saves/game_saves/' + gameKey.replace(/[^a-zA-Z0-9_-]/g, '_') + '.json');
          savedJson = await sf.text();
        } catch (e) {}
        const frame = el('iframe', { style: 'width:100%; height:100%; border:none; background:#000;', allow: 'fullscreen; pointer-lock; gamepad' });
        createWindow('txtgame_' + Date.now(), winTitle, 700, 450, frame, true, () => { frame.srcdoc = ''; });
        frame.srcdoc = buildGameSaveHook(gameKey, savedJson) + txt;
      } else {
        openFileViewer(); loadViewerFile(file);
      }
    } else if (['mp4', 'webm', 'mp3', 'wav', 'ogg'].includes(ext)) {
      openMedia(); loadMediaFiles([file]);
    } else if (['nes', 'sfc', 'smc', 'gba', 'gb', 'gbc', 'n64', 'z64', 'nds'].includes(ext)) {
      openEmulator(); loadRomFile(file);
    } else {
      openFileViewer(); loadViewerFile(file);
    }
  } catch (err) {
    alert('Could not open "' + relPath + '": ' + err.message);
  }
}
// === END APPS-PRO.JS PART 1 ===
// === APPS-PRO.JS PART 2 ===
// 2. RETRO CONSOLE EMULATOR CORE (Checks OS/roms/emulatorjs/ or OS/websm/emulatorjs/)
let currentRomUrl = null;

function openEmulator() {
  const sysSel = el('select', { id: 'emuCoreSel', className: 'btn-dark' }, [
    ['gba', 'Game Boy Advance (.gba)'], ['nes', 'NES (.nes)'], ['snes', 'Super Nintendo (.sfc/.smc)'],
    ['gb', 'Game Boy / Color (.gb/.gbc)'], ['n64', 'Nintendo 64 (.n64/.z64)'], ['nds', 'Nintendo DS (.nds)']
  ].map(([val, lbl]) => el('option', { value: val }, lbl)));

  const bar = el('div', { className: 'toolbar-row' }, [
    el('button', { className: 'btn-sm', onclick: () => document.getElementById('romImport').click() }, '🕹️ Load ROM File'),
    sysSel,
    el('span', { id: 'emuStatus', style: 'font-size:11.5px; color:#94a3b8; margin-left:auto;' }, 'Auto-uses OS:\\roms\\emulatorjs\\ if present')
  ]);
  const stage = el('div', { id: 'emuStage', style: 'flex:1; background:#000; display:flex; align-items:center; justify-content:center; color:#64748b; font-size:13px;' }, 'Select a ROM (.gba, .nes, .snes, .n64, .nds)');
  createWindow('emu', 'Retro Console Emulator', 640, 480, [bar, stage], true, () => {
    if (currentRomUrl) { URL.revokeObjectURL(currentRomUrl); currentRomUrl = null; }
    stage.innerHTML = '';
  });
}

async function loadRomFile(file) {
  if (!file) return;
  const stage = document.getElementById('emuStage'), sel = document.getElementById('emuCoreSel');
  if (!stage) return;

  const ext = file.name.split('.').pop().toLowerCase();
  const extMap = { nes: 'nes', sfc: 'snes', smc: 'snes', gba: 'gba', gb: 'gb', gbc: 'gb', n64: 'n64', z64: 'n64', nds: 'nds' };
  const core = extMap[ext] || (sel ? sel.value : 'gba');
  if (sel) sel.value = core;

  if (currentRomUrl) URL.revokeObjectURL(currentRomUrl);
  currentRomUrl = URL.createObjectURL(file);

  let dataPath = 'https://emulatorjs.org';
  if (driveRootHandle && !driveRootHandle._isFirefoxFallback) {
    const slashIdx = location.pathname.lastIndexOf('/');
    const baseDir = slashIdx > 0 ? location.pathname.slice(0, slashIdx) : '';
    for (const folder of ['roms', 'websm']) {
      try {
        const sub = await driveRootHandle.getDirectoryHandle(folder);
        await sub.getDirectoryHandle('emulatorjs');
        dataPath = location.origin + baseDir + '/vfs/' + folder + '/emulatorjs/';
        break;
      } catch (e) {}
    }
  }

  const sOpen = '<' + 'script>';
  const sLoader = '<' + 'script src="' + dataPath + 'loader.js">';
  const sClose = '</' + 'script>';
  const html = '<!DOCTYPE html><html><body style="margin:0;background:#000;overflow:hidden;">' +
    '<div id="game" style="width:100vw;height:100vh;"></div>' +
    sOpen + 'EJS_player="#game";EJS_core="' + core + '";EJS_gameUrl="' + currentRomUrl + '";EJS_pathtodata="' + dataPath + '";' + sClose +
    sLoader + sClose + '</body></html>';

  stage.innerHTML = '';
  const frame = el('iframe', { style: 'width:100%; height:100%; border:none;', allow: 'fullscreen; gamepad; autoplay' });
  stage.appendChild(frame);
  frame.srcdoc = html;
  setTimeout(() => frame.focus(), 150);
}

// 3. SPLIT-SCREEN MULTI-FILE CODE & MARKDOWN IDE
let ideFiles = [
  { name: 'index.html', code: '<h1>Hello Pocket OS Beta v0.1.0!</h1>\n<button onclick="console.log(\'Clicked!\')">Test Console</button>' },
  { name: 'style.css', code: 'body { font-family: sans-serif; background: #0f172a; color: #f8fafc; padding: 20px; }\nh1 { color: #38bdf8; }' },
  { name: 'app.js', code: 'console.log("IDE Ready");' },
  { name: 'notes.md', code: '# Markdown Live Preview\n\nWrite **bold**, *italic*, or inline code.' }
];
let activeIdeIdx = 0;

function openSandbox() {
  const topBar = el('div', { id: 'ideTabsBar', className: 'toolbar-row', style: 'background:#13151a;' });
  const editor = el('textarea', {
    id: 'ideEditor', className: 'code-area', style: 'width:50%; border-right:1px solid #333; font-family:monospace; font-size:13px;',
    oninput: e => {
      ideFiles[activeIdeIdx].code = e.target.value;
      if (ideFiles[activeIdeIdx].name.endsWith('.md')) runIdePreview();
    }
  });
  const previewFrame = el('iframe', { id: 'ideFrame', style: 'flex:1; border:none; background:#fff;', allow: 'fullscreen; pointer-lock' });
  const mdView = el('div', { id: 'ideMdView', className: 'md-preview', style: 'display:none;' });
  const consoleOut = el('div', { id: 'ideConsole', className: 'ide-console' }, 'Console ready...\n');
  const rightPane = el('div', { style: 'width:50%; display:flex; flex-direction:column; overflow:hidden;' }, [previewFrame, mdView, consoleOut]);

  createWindow('code', 'Multi-File Code & Markdown IDE', 740, 460, [topBar, el('div', { style: 'flex:1; display:flex; overflow:hidden;' }, [editor, rightPane])], false, () => { previewFrame.srcdoc = ''; });
  renderIdeTabs();
  runIdePreview();
}

function renderIdeTabs() {
  const bar = document.getElementById('ideTabsBar'), ed = document.getElementById('ideEditor');
  if (!bar || !ed) return;
  bar.innerHTML = '';

  ideFiles.forEach((f, idx) => {
    bar.appendChild(el('button', {
      className: 'btn-dark' + (idx === activeIdeIdx ? ' active-mode' : ''),
      style: 'padding:3px 8px; font-size:11.5px;',
      onclick: () => { activeIdeIdx = idx; renderIdeTabs(); runIdePreview(); }
    }, f.name));
  });

  bar.appendChild(el('button', {
    className: 'btn-dark', style: 'padding:3px 7px; font-size:11.5px;',
    onclick: () => {
      const n = prompt('New filename (e.g. script.js or readme.md):');
      if (!n || !n.trim()) return;
      ideFiles.push({ name: n.trim(), code: '' });
      activeIdeIdx = ideFiles.length - 1;
      renderIdeTabs();
    }
  }, '+'));

  bar.appendChild(el('button', { className: 'btn-sm', style: 'margin-left:auto;', onclick: runIdePreview }, '▶ Run'));
  bar.appendChild(el('button', { className: 'btn-sm', style: 'background:#10b981;', onclick: saveIdeToDrive }, '💾 Save to OS:\\saves'));
  ed.value = ideFiles[activeIdeIdx].code;
}

function runIdePreview() {
  const frame = document.getElementById('ideFrame'), mdView = document.getElementById('ideMdView'), con = document.getElementById('ideConsole');
  if (!frame || !mdView) return;

  const cur = ideFiles[activeIdeIdx];
  if (cur.name.endsWith('.md')) {
    frame.style.display = 'none';
    mdView.style.display = 'block';
    mdView.innerHTML = renderSimpleMarkdown(cur.code);
    return;
  }

  mdView.style.display = 'none';
  frame.style.display = 'block';
  if (con) con.textContent = '';

  const htmlFile = ideFiles.find(f => f.name.endsWith('.html'))?.code || '';
  const cssCode = ideFiles.filter(f => f.name.endsWith('.css')).map(f => f.code).join('\n');
  const jsCode = ideFiles.filter(f => f.name.endsWith('.js')).map(f => f.code).join('\n');

  const sOpen = '<' + 'script>';
  const sClose = '</' + 'script>';
  const hook = sOpen +
    '["log","warn","error"].forEach(m=>{const o=console[m];console[m]=(...a)=>{window.parent.postMessage({type:"IDE_LOG",level:m,msg:a.map(x=>typeof x==="object"?JSON.stringify(x):String(x)).join(" ")},"*");o.apply(console,a);};});' +
    'window.onerror=(msg,u,line)=>window.parent.postMessage({type:"IDE_LOG",level:"error",msg:msg+" (Line "+line+")"},"*");' +
    sClose;

  frame.srcdoc = '<!DOCTYPE html><html><head><style>' + cssCode + '</style>' + hook + '</head><body>' + htmlFile + sOpen + jsCode + sClose + '</body></html>';
}

window.addEventListener('message', e => {
  if (!e.data || e.data.type !== 'IDE_LOG') return;
  const con = document.getElementById('ideConsole');
  if (!con) return;
  con.appendChild(el('div', { style: 'color:' + (e.data.level === 'error' ? '#f87171' : e.data.level === 'warn' ? '#fbbf24' : '#34d399') }, '[' + e.data.level.toUpperCase() + '] ' + e.data.msg));
  con.scrollTop = con.scrollHeight;
});

function renderSimpleMarkdown(md) {
  const lines = md.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').split('\n');
  return lines.map(line => {
    if (line.startsWith('### ')) return '<h3>' + line.slice(4) + '</h3>';
    if (line.startsWith('## ')) return '<h2>' + line.slice(3) + '</h2>';
    if (line.startsWith('# ')) return '<h1>' + line.slice(2) + '</h1>';
    if (line.startsWith('- ')) return '• ' + line.slice(2) + '<br>';
    return line.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>') + '<br>';
  }).join('');
}

async function saveIdeToDrive() {
  const cur = ideFiles[activeIdeIdx];
  const saved = await writeDriveFile('saves/ide', cur.name, cur.code);
  if (saved) alert('Saved "' + cur.name + '" to OS:\\saves\\ide\\!');
  else {
    const url = URL.createObjectURL(new Blob([cur.code], { type: 'text/plain' }));
    const a = document.createElement('a'); a.download = cur.name; a.href = url; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
}

// 4. SETTINGS UPGRADE (LIVE WALLPAPERS + TASKBAR ICON TOGGLES + OS STATE RESTORE)
const _origOpenSettings = typeof openSettings === 'function' ? openSettings : null;
if (_origOpenSettings) {
  openSettings = function() {
    _origOpenSettings();
    const winBody = document.querySelector('#win_settings .win-body > div');
    if (!winBody) return;

    const curLive = localStorage.getItem('pocket_live_wp') || 'none';
    const liveRow = el('div', { style: 'display:flex; gap:6px; flex-wrap:wrap;' }, [
      ['none', 'Static BG'],
      ['matrix', 'Matrix Rain'],
      ['stars', '3D Starfield'],
      ['grid', 'Synthwave Grid']
    ].map(([mode, lbl]) => el('button', {
      className: 'btn-dark' + (curLive === mode ? ' active-mode' : ''),
      onclick: ev => {
        setLiveWallpaper(mode);
        ev.target.parentElement.querySelectorAll('button').forEach(b => b.classList.remove('active-mode'));
        ev.target.classList.add('active-mode');
      }
    }, lbl)));

    const hiddenSet = new Set(getHiddenTaskbarIds());
    const tbGrid = el('div', { style: 'display:grid; grid-template-columns:1fr 1fr; gap:5px;' },
      TASKBAR_ITEMS.map(([id, label]) => {
        const cb = el('input', { type: 'checkbox', onchange: () => toggleTaskbarItem(id) });
        cb.checked = !hiddenSet.has(id);
        return el('label', { style: 'display:flex; align-items:center; gap:6px; background:#1c2028; padding:5px 8px; border-radius:5px; font-size:11.5px; cursor:pointer;' }, [cb, el('span', null, label)]);
      })
    );

    const restoreSyncBtn = el('button', {
      className: 'btn-dark',
      onclick: async () => {
        try {
          const f = await resolveDriveFile('saves/os_state.json');
          const dump = JSON.parse(await f.text());
          Object.keys(dump).forEach(k => localStorage.setItem(k, dump[k]));
          alert('Restored OS state from OS:\\saves\\os_state.json!');
          loadProfile(); applyTaskbarPrefs(); initLiveWallpaper(); renderDesktopIcons();
        } catch (err) {
          alert('No os_state.json found in OS:\\saves\\ yet (mount your OS folder first).');
        }
      }
    }, '🔄 Restore Auto-Synced OS State');

    winBody.appendChild(el('b', null, '6. Live 60 FPS GPU Wallpaper:'));
    winBody.appendChild(liveRow);
    winBody.appendChild(el('b', null, '7. Customize Taskbar Buttons (Show / Hide):'));
    winBody.appendChild(tbGrid);
    winBody.appendChild(restoreSyncBtn);
  };
}

// 5. ROUTE NOTEPAD, PAINT & FULL BACKUPS DIRECTLY INTO OS:\saves\
const _origRenderNoteTabs = typeof renderNoteTabs === 'function' ? renderNoteTabs : null;
if (_origRenderNoteTabs) {
  renderNoteTabs = function() {
    _origRenderNoteTabs();
    const bar = document.getElementById('noteTabsBar');
    if (!bar) return;
    bar.appendChild(el('button', {
      className: 'btn-sm', style: 'background:#0ea5e9; padding:3px 8px; font-size:11.5px; margin-left:4px;',
      onclick: async () => {
        const cur = getNotesData()[activeNoteTab];
        const fname = cur.title.replace(/[^a-z0-9_-]/gi, '_') + '.txt';
        const ok = await writeDriveFile('saves/notes', fname, cur.body);
        if (ok) alert('Saved "' + fname + '" to OS:\\saves\\notes\\!');
        else alert('Mount your OS folder first (or use ↓ .TXT).');
      }
    }, '💾 OS:\\saves'));
  };
}

const _origSavePaint = typeof savePaint === 'function' ? savePaint : null;
if (_origSavePaint) {
  savePaint = function() {
    const c = document.getElementById('pCan');
    if (!c) return;
    if (driveRootHandle && !driveRootHandle._isFirefoxFallback) {
      c.toBlob(async blob => {
        const fname = 'sketch-' + Date.now() + '.png';
        const ok = await writeDriveFile('saves/art', fname, blob);
        if (ok) alert('Saved "' + fname + '" to OS:\\saves\\art\\!');
        else _origSavePaint();
      });
    } else _origSavePaint();
  };
}

const _origTriggerBlobDownload = typeof triggerBlobDownload === 'function' ? triggerBlobDownload : null;
if (_origTriggerBlobDownload) {
  triggerBlobDownload = async function(parts, btn) {
    const blob = new Blob(parts, { type: 'application/json' });
    if (driveRootHandle && !driveRootHandle._isFirefoxFallback) {
      const ok = await writeDriveFile('saves', 'pocket-os-beta-0.1.0-backup.json', blob);
      if (ok) {
        if (btn) btn.textContent = '↓ Export Full Backup';
        alert('Full backup saved directly to OS:\\saves\\pocket-os-beta-0.1.0-backup.json!');
        return;
      }
    }
    _origTriggerBlobDownload(parts, btn);
  };
}
// === END APPS-PRO.JS PART 2 ===
