const CACHE_NAME = 'pocket-os-beta-0.1.0';
const ASSETS = ['./', './index.html', './style.css', './os-core.js', './apps.js', './apps-pro.js', './manifest.json'];

const MIME_TYPES = {
  html: 'text/html', htm: 'text/html', css: 'text/css', js: 'application/javascript', mjs: 'application/javascript',
  json: 'application/json', wasm: 'application/wasm', data: 'application/octet-stream', bin: 'application/octet-stream',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', mp4: 'video/mp4', webm: 'video/webm',
  txt: 'text/plain', md: 'text/markdown', pdf: 'application/pdf', xml: 'application/xml',
  nes: 'application/octet-stream', sfc: 'application/octet-stream', smc: 'application/octet-stream',
  gba: 'application/octet-stream', n64: 'application/octet-stream', nds: 'application/octet-stream', zip: 'application/zip'
};

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const vfsIdx = url.pathname.indexOf('/vfs/');
  if (vfsIdx !== -1) {
    const relPath = decodeURIComponent(url.pathname.slice(vfsIdx + 5));
    e.respondWith(serveFromClientVFS(relPath));
    return;
  }
  e.respondWith(caches.match(e.request).then(cached => cached || fetch(e.request)));
});

async function serveFromClientVFS(relPath) {
  const allClients = await self.clients.matchAll({ type: 'window' });
  if (!allClients.length) return new Response('Pocket OS host window not active.', { status: 503 });

  return new Promise(resolve => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(new Response('VFS Read Timeout', { status: 504 })), 15000);

    channel.port1.onmessage = ev => {
      clearTimeout(timer);
      const res = ev.data;
      if (!res || res.error) {
        resolve(new Response(res ? res.error : 'File not found', { status: 404 }));
        return;
      }
      const ext = relPath.split('.').pop().toLowerCase();
      const mime = res.type || MIME_TYPES[ext] || 'application/octet-stream';
      const headers = new Headers({
        'Content-Type': mime,
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
        'Cross-Origin-Resource-Policy': 'same-origin'
      });

      // Inject Eaglercraft/WASM IndexedDB + localStorage Save Interceptor into HTML entry pages
      if ((ext === 'html' || ext === 'htm') && res.hookScript) {
        const htmlText = new TextDecoder().decode(res.buffer);
        const injected = res.hookScript + htmlText;
        resolve(new Response(injected, { status: 200, headers }));
        return;
      }

      resolve(new Response(res.buffer, { status: 200, headers }));
    };

    allClients[0].postMessage({ type: 'VFS_READ', path: relPath }, [channel.port2]);
  });
}
