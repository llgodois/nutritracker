// Arquivos do app: rede primeiro (até 3 s), cache como reserva. As APIs externas não passam por aqui.
const CACHE = 'nutritracker-v7';
const HEAVY = 'nutritracker-leitores-1'; // leitores de rótulo e de código de barras: baixados no primeiro uso e mantidos
const SHELL = [
  './', 'css/app.css', 'manifest.webmanifest', 'data/exercises.json', 'data/taco.json', 'data/pof.json', 'data/lanches.json', 'data/produtos.json',
  'js/theme.js', 'js/app.js', 'js/ui.js', 'js/db.js', 'js/calc.js', 'js/foods.js', 'js/exercises.js', 'js/charts.js',
  'js/view-food.js', 'js/view-recipes.js', 'js/view-weight.js', 'js/view-body.js', 'js/view-workout.js', 'js/rest.js', 'js/scanner.js', 'js/label-photo.js', 'js/label.js', 'js/ocr.js', 'js/ocr-worker.js', 'js/view-profile.js',
  'vendor/dexie.min.js', 'vendor/chart.umd.min.js', 'vendor/inter.woff2',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];
let slowUntil = 0; // rede pendurada: por 30 s usa direto o cache, em vez de esperar 3 s por arquivo
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('nutritracker-') && k !== CACHE && k !== HEAVY).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  if (/\/vendor\/(ocr|zxing)\//.test(request.url)) {
    e.respondWith(caches.open(HEAVY).then(async (c) => {
      const hit = await c.match(request);
      if (hit) return hit;
      const res = await fetch(request);
      if (res.ok) e.waitUntil(c.put(request, res.clone()).catch(() => {})); // sem espaço: só não fica offline
      return res;
    }));
    return;
  }
  const cached = () => caches.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true });
  // no-cache: confere com o servidor, para nunca misturar arquivos de versões diferentes do app
  const network = fetch(request, { cache: 'no-cache' }).then(async (res) => {
    if (res.ok) await (await caches.open(CACHE)).put(request.mode === 'navigate' ? './' : request, res.clone());
    return res;
  });
  e.waitUntil(network.catch(() => {}));
  e.respondWith((async () => {
    if (Date.now() < slowUntil) return (await cached()) || network;
    let answered = false; network.finally(() => { answered = true; }).catch(() => {});
    const slow = new Promise((ok) => setTimeout(() => { if (!answered) slowUntil = Date.now() + 30000; ok(); }, 3000));
    const first = await Promise.race([network.catch(() => null), slow]);
    return first || (await cached()) || network;
  })());
});
