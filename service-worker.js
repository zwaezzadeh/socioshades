/* ───────────────────────────────────────────────────────────
   service-worker.js — کار آفلاین و به‌روزرسانی مطمئن

   ✱ هر بار چیزی در پروژه عوض کردی (کد، رنگ، فونت، تصویر، آیکون)،
     شماره‌ی زیر را یک عدد بالا ببر (مثلاً v1 ← v2) و پروژه را دوباره منتشر کن.
     فقط ویرایش فایل‌های data/*.json نیازی به بالا بردن شماره ندارد،
     چون محتوا «اول از اینترنت، اگر نبود از کش» خوانده می‌شود.
   ─────────────────────────────────────────────────────────── */
const CACHE_VERSION = 'v3';
const CACHE_NAME = 'socioshades-' + CACHE_VERSION;

/* فایل‌های ضروری: اگر یکی‌شان پیدا نشود نصب کامل نمی‌شود (برای همین فقط فایل‌های موجود را اینجا بگذار) */
const CORE_FILES = [
  './', './index.html', './style.css', './app.js', './validate.js', './manifest.json',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-192.png', './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png', './icons/icon.svg',
  './images/illustrations/analysis-work-meaning.svg', './images/illustrations/analysis-taste.svg',
  './images/illustrations/concept-alienation.svg', './images/illustrations/concept-anomie.svg',
  './images/illustrations/concept-cultural-capital.svg',
  './images/illustrations/theorist-marx.svg', './images/illustrations/theorist-durkheim.svg',
  './images/illustrations/theorist-bourdieu.svg',
  './images/photos/work-meaning.jpg', './images/photos/taste.jpg',
  './data/config.json', './data/analyses.json', './data/concepts.json',
  './data/theorists.json', './data/practices.json', './data/sources.json'
];

/* فونت‌ها اختیاری‌اند: اگر فایل در پوشه‌ی fonts باشد در کش می‌رود، اگر نباشد نادیده گرفته می‌شود */
const OPTIONAL_FILES = [
  './fonts/Vazirmatn-Regular.woff2', './fonts/Vazirmatn-Medium.woff2', './fonts/Vazirmatn-Bold.woff2',
  './fonts/Vazirmatn-Regular.ttf', './fonts/Vazirmatn-Medium.ttf', './fonts/Vazirmatn-Bold.ttf'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(CORE_FILES.map((u) => new Request(u, { cache: 'reload' })));
    await Promise.all(OPTIONAL_FILES.map(async (u) => {
      try {
        const res = await fetch(new Request(u, { cache: 'reload' }));
        if (res.ok) await cache.put(u, res);
      } catch (e) { /* فایل فونت نیست؛ مشکلی نیست */ }
    }));
  })());
});

/* با فعال شدن نسخه‌ی جدید، کش‌های قدیمی پاک می‌شوند */
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith('socioshades-') && n !== CACHE_NAME).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

/* وقتی کاربر دکمه‌ی «به‌روزرسانی» را زد */
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const res = await fetch(request.url, { cache: 'no-cache' });
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(request);
    if (hit) return hit;
    throw e;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.includes('/data/')) {            // محتوا: اول شبکه، بعد کش
    event.respondWith(networkFirst(req));
  } else if (req.mode === 'navigate') {              // باز کردن اپ: صفحه‌ی اصلی از کش
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match('./index.html')) || fetch(req);
    })());
  } else {                                           // بقیه‌ی فایل‌ها: اول کش
    event.respondWith(cacheFirst(req));
  }
});
