// 오프라인 저장(서비스 워커): 한 번 열면 앱 파일과 음성 파일을 휴대폰에 보관해 인터넷 없이 실행합니다.
// 앱을 고친 뒤 올릴 때는 VERSION 숫자를 올리면 휴대폰이 새 파일로 바꿉니다.
const VERSION = 'v11';
const CACHE = `scoreboard-${VERSION}`;
const SHELL = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'src/engine.js', 'src/stats.js', 'src/data.js', 'src/voice.js', 'src/shotclock.js', 'src/theme.js',
  'src/app/main.js', 'src/app/views.js', 'src/app/db.js', 'src/app/speaker.js', 'src/app/mascot.js', 'src/app/fireworks.js',
  'vendor/three.module.min.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png',
  'audio/clips.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // cache: 'reload' = 휴대폰 브라우저가 잠깐 보관해 둔 예전 파일(최대 10분)을 쓰지 않고 서버에서 새로 받음.
    // 이게 없으면 새 버전을 설치할 때 예전 파일과 새 파일이 섞여 일부 기능이 사라질 수 있음 (2026-12-21 v10)
    const fresh = (u) => new Request(u, { cache: 'reload' });
    await cache.addAll(SHELL.map(fresh));
    const clips = await (await cache.match('audio/clips.json')).json();
    await cache.addAll(Object.keys(clips).map((k) => fresh(`audio/${k}.mp3`)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

// 보관해 둔 파일을 먼저 씀(당구장에 인터넷이 없어도 바로 열림). 없으면 인터넷에서 받아 보관.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  })());
});
