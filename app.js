/* ───────────────────────────────────────────────────────────
   app.js — منطق اپ Socioshades
   بخش‌ها: ۱) تنظیمات و ابزارها  ۲) بارگذاری و ایندکس محتوا  ۳) آیکون‌ها
           ۴) اجزای نمایش  ۵) صفحه‌ها  ۶) مسیریابی  ۷) نسخه‌ی جدید (service worker)
   محتوای اپ داخل پوشه‌ی data است؛ برای افزودن مطلب این فایل را عوض نکن.
   ─────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  /* ═══ ۱) تنظیمات و ابزارها ═══════════════════════════════════ */
  var DATA_FILES = ['config', 'analyses', 'concepts', 'theorists', 'practices', 'sources'];
  var FAV_KEY = 'socioshades:v1:favorites';

  /* حالت توسعه فقط روی کامپیوتر خودت (localhost) یا شبکه‌ی خانگی روشن می‌شود.
     روی لینک اینترنتی منتشرشده هرگز روشن نمی‌شود، پس پیش‌نویس‌ها به کاربر نشان داده نمی‌شوند. */
  var DEV = (function () {
    var h = location.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1' ||
      /^192\.168\./.test(h) || /^10\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h);
  })();

  var $main = document.getElementById('main');
  var $tabs = document.getElementById('tabs');
  var S = null;           // ایندکس محتوا
  var CHECK = null;       // نتیجه‌ی اعتبارسنجی

  function safeUrl(u) { u = String(u == null ? '' : u).trim(); return /^https?:\/\//i.test(u) ? u : ''; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  /* متن ساده با **تأکید** */
  function rich(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>'); }
  function fa(n) { return String(n).replace(/\d/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[d]; }); }
  function arr(x) { return Array.isArray(x) ? x : []; }
  function norm(s) {
    return String(s || '').replace(/[ً-ٰٟـ]/g, '')
      .replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[‌‏‎]/g, ' ')
      .replace(/[۰-۹]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(d); })
      .replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); })
      .toLowerCase().replace(/\s+/g, ' ').trim();
  }

  /* ذخیره‌سازی محلی (اگر مرورگر اجازه نداد، فقط در حافظه‌ی موقت) */
  var memStore = {};
  var store = {
    get: function (k) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return memStore[k] || null; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { memStore[k] = v; } }
  };
  function getFavs() { var f = store.get(FAV_KEY); return Array.isArray(f) ? f : []; }
  function isFav(key) { return getFavs().some(function (f) { return f.k === key; }); }
  function toggleFav(key) {
    var list = getFavs(), i = -1;
    list.forEach(function (f, n) { if (f.k === key) i = n; });
    if (i >= 0) list.splice(i, 1); else list.unshift({ k: key, t: Date.now() });
    store.set(FAV_KEY, list);
    return i < 0;
  }

  /* ═══ ۲) بارگذاری و ایندکس محتوا ═════════════════════════════ */
  function loadAll() {
    return Promise.all(DATA_FILES.map(function (n) {
      return fetch('./data/' + n + '.json', { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error(n + ' ' + r.status);
        return r.json();
      });
    })).then(function (list) {
      var d = {};
      DATA_FILES.forEach(function (n, i) { d[n] = list[i]; });
      return d;
    });
  }

  var COL = { analysis: 'analyses', concept: 'concepts', theorist: 'theorists', practice: 'practices' };
  var TYPE_FA = { analysis: 'تحلیل', concept: 'مفهوم', theorist: 'نظریه‌پرداز', practice: 'تمرین' };

  function buildIndex(raw) {
    var idx = { raw: raw, config: raw.config || {}, items: {}, byId: {}, sources: {}, cats: {}, rev: {} };
    function visible(it) { return DEV || it.status === 'published'; }
    Object.keys(COL).forEach(function (type) {
      idx.items[type] = []; idx.byId[type] = {};
      arr(raw[COL[type]] && raw[COL[type]].items).forEach(function (it) {
        if (it && it.id && visible(it)) { idx.items[type].push(it); idx.byId[type][it.id] = it; }
      });
    });
    arr(raw.sources && raw.sources.items).forEach(function (s) { idx.sources[s.id] = s; });
    arr(idx.config.categories).forEach(function (c) { idx.cats[c.id] = c; });

    /* پیوندهای معکوس: هر پیوند فقط یک‌طرفه نوشته می‌شود و طرف مقابلش خودکار ساخته می‌شود */
    var r = idx.rev = { conceptAnalyses: {}, conceptPractices: {}, conceptConcepts: {}, theoristConcepts: {}, analysisAnalyses: {} };
    function add(map, key, id) { (map[key] = map[key] || []); if (map[key].indexOf(id) < 0) map[key].push(id); }
    idx.items.analysis.forEach(function (a) {
      arr(a.concepts).forEach(function (c) { add(r.conceptAnalyses, c, a.id); });
      arr(a.related_analyses).forEach(function (o) { add(r.analysisAnalyses, o, a.id); });
    });
    idx.items.practice.forEach(function (p) { arr(p.concepts).forEach(function (c) { add(r.conceptPractices, c, p.id); }); });
    idx.items.concept.forEach(function (c) {
      arr(c.related_concepts).forEach(function (o) { add(r.conceptConcepts, o, c.id); });
      arr(c.theorists).forEach(function (t) { add(r.theoristConcepts, t, c.id); });
    });
    return idx;
  }
  /* فقط مواردی که موجود و قابل‌نمایش‌اند */
  function pick(type, ids) {
    return arr(ids).map(function (id) { return S.byId[type][id]; }).filter(Boolean);
  }
  function uniq(list) { var seen = {}; return list.filter(function (x) { if (seen[x.id]) return false; seen[x.id] = 1; return true; }); }
  function cat(id) { return S.cats[id]; }

  /* ═══ ۳) آیکون‌ها (خطی رنگی؛ بخش طلایی با کلاس acc) ═════════ */
  var ICONS = {
    home: '<path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4v-5h-6v5H5a1 1 0 0 1-1-1z"/><circle class="acc" cx="12" cy="11" r="1.6"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle class="acc" cx="12" cy="12" r="3.2"/>',
    library: '<rect x="4" y="4" width="4.5" height="16" rx="1"/><rect class="acc" x="10" y="4" width="4.5" height="16" rx="1"/><path d="m16.5 6.5 3.4-.9 1.9 13.6-3.4.9z"/>',
    practice: '<path d="M4 20l1-4L16.5 4.5a1.8 1.8 0 0 1 2.5 0l.5.5a1.8 1.8 0 0 1 0 2.5L8 19z"/><path class="acc" d="m14.5 6.5 3 3"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10C19.5 15.4 12 20 12 20z"/><path class="acc" d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10C19.5 15.4 12 20 12 20z" stroke="none"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/><circle class="acc" cx="11" cy="11" r="2.2"/>',
    back: '<path d="M9 5l7 7-7 7"/>',
    chev: '<path d="M15 5l-7 7 7 7"/>',
    people: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c.5-3.4 2.8-5 5.5-5s5 1.6 5.5 5"/><circle class="acc" cx="17" cy="9.5" r="2.4"/><path d="M16 14.2c2.5.1 4.2 1.6 4.6 4.4"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 10 18.7l1-1"/>',
    family: '<circle cx="8" cy="7" r="2.6"/><circle cx="16.5" cy="8" r="2.2"/><path d="M3.5 19v-3.5A3.5 3.5 0 0 1 7 12h2a3.5 3.5 0 0 1 3.5 3.5V19z"/><circle class="acc" cx="16.5" cy="8" r="2.2"/><path d="M14.5 13.2c2.8-.4 5 1 5 3.8V19"/>',
    work: '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v1.5M3.5 13h17"/><rect class="acc" x="10.5" y="11.5" width="3" height="3" rx=".8"/>',
    consumption: '<path d="M5 8h14l-1.2 11a1 1 0 0 1-1 .9H7.2a1 1 0 0 1-1-.9z"/><path d="M9 8V7a3 3 0 0 1 6 0v1"/><circle class="acc" cx="12" cy="13.5" r="1.6"/>',
    culture: '<path d="M4 18.5h16M6 18.5V10m4 8.5V10m4 8.5V10m4 8.5V10M3.5 10 12 5l8.5 5z"/><circle class="acc" cx="12" cy="8.3" r="1"/>',
    network: '<circle cx="6" cy="6.5" r="2.2"/><circle cx="18" cy="8" r="2.2"/><circle cx="12" cy="17.5" r="2.2"/><path d="m7.7 8 3 7.7M16.5 9.8l-3.3 5.9M8.2 6.8l7.6.9"/><circle class="acc" cx="12" cy="17.5" r="2.2"/>',
    relations: '<path d="M3.5 12h5l2-4 3 8 2-4h5"/><circle class="acc" cx="12" cy="12" r="1.3"/>',
    inequality: '<path d="M5 20V12m5 8V8m5 12V4m5 16v-5"/><circle class="acc" cx="15" cy="4" r="1.5"/>',
    book: '<path d="M4 5.5C7 4.5 9.5 5 12 7c2.5-2 5-2.5 8-1.5V18c-3-1-5.5-.5-8 1.5C9.5 17.5 7 17 4 18z"/><path class="acc" d="M12 7v12.5"/>',
    star: '<path d="m12 4 2.4 5 5.4.7-4 3.8 1 5.4L12 16.2 7.2 19l1-5.4-4-3.8 5.4-.7z"/>'
  };
  function ico(name, cls) {
    return '<svg class="ico ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (ICONS[name] || ICONS.book) + '</svg>';
  }

  /* ═══ ۴) اجزای نمایش ═════════════════════════════════════════ */
  function hrefOf(type, id) { return '#/' + type + '/' + id; }
  function draftBadge(it) { return DEV && it.status !== 'published' ? ' <span class="badge draft">پیش‌نویس</span>' : ''; }
  function titleOf(type, it) { return type === 'concept' ? it.title_fa : type === 'theorist' ? it.name_fa : it.title; }

  function imgTag(it, eager) {
    var im = it.image;
    if (im && im.src) {
      return '<img src="' + esc(im.src) + '" alt="' + esc(im.alt || '') + '" width="400" height="300"' + (eager ? '' : ' loading="lazy"') + ' decoding="async">';
    }
    return '<div class="ph"><img src="./icons/icon-192.png" alt=""></div>';
  }
  function thumb(it) { return '<div class="thumb">' + imgTag(it) + '</div>'; }

  function analysisCard(a, i) {
    var cats = arr(a.categories).map(cat).filter(Boolean).map(function (c) { return '<span class="badge">' + esc(c.title) + '</span>'; }).join(' ');
    return '<a class="card" style="--i:' + (i || 0) + '" href="' + hrefOf('analysis', a.id) + '">' + thumb(a) +
      '<div class="body"><div class="chips" style="gap:6px;margin-bottom:6px">' + cats + draftBadge(a) + '</div>' +
      '<div class="title">' + esc(a.title) + '</div><p class="snippet">' + esc(a.summary) + '</p></div></a>';
  }
  function miniCard(type, it) {
    var sub = type === 'concept' ? '<p class="snippet">' + esc(it.title_en || '') + '</p>'
      : '<p class="snippet fa">' + esc(it.years || '') + '</p>';
    return '<a class="card mini" href="' + hrefOf(type, it.id) + '">' + thumb(it) +
      '<div class="body"><div class="title">' + esc(titleOf(type, it)) + draftBadge(it) + '</div>' + sub + '</div></a>';
  }
  function chip(type, it) {
    return '<a class="chip ' + type + '" href="' + hrefOf(type, it.id) + '"><span class="dot"></span>' + esc(titleOf(type, it)) + '</a>';
  }
  function chipsOf(type, list) { return list.length ? '<div class="chips">' + list.map(function (x) { return chip(type, x); }).join('') + '</div>' : ''; }

  function favBtn(type, id) {
    var on = isFav(type + ':' + id);
    return '<button class="fav" type="button" data-fav="' + type + ':' + id + '" aria-pressed="' + on + '">' + ico('heart') +
      '<span>' + (on ? 'ذخیره شد' : 'ذخیره') + '</span></button>';
  }
  function backBtn() { return '<button class="back" type="button" data-back>' + ico('back') + 'بازگشت</button>'; }

  /* مسیر مطالعه: هر مرحله {label, html, current} */
  function pathBlock(steps) {
    steps = steps.filter(function (s) { return s.current || s.html; });
    if (steps.length < 2) return '';
    return '<section class="path section" aria-labelledby="path-h"><h2 id="path-h">مسیر مطالعه</h2><ol>' +
      steps.map(function (s) {
        return '<li' + (s.current ? ' class="current" aria-current="step"' : '') + '><div class="step-label">' + esc(s.label) + '</div>' +
          (s.current ? '<div class="current-name">' + esc(s.name) + '</div>' : s.html) + '</li>';
      }).join('') + '</ol></section>';
  }

  /* منابع علمی */
  function authorsStr(list) {
    list = arr(list);
    if (list.length <= 1) return list.join('');
    if (list.length === 2) return list[0] + ' and ' + list[1];
    return list.slice(0, -1).join(', ') + ', and ' + list[list.length - 1];
  }
  function biblio(s) {
    var year = s.year_edition || s.year_first_published || s.year_written;
    var t = esc(s.title) + (s.title_en ? ' [' + esc(s.title_en) + ']' : '');
    var out = esc(authorsStr(s.authors)) + '. ' + esc(year) + '. ';
    if (s.type === 'chapter') {
      out += '“' + t + '.” In <em>' + esc(s.container) + '</em>';
      if (arr(s.editors).length) out += ', edited by ' + esc(authorsStr(s.editors));
      if (s.pages) out += ', pp. ' + esc(s.pages);
      out += '.';
    } else {
      out += '<em>' + t + '</em>.';
    }
    if (s.translator) out += ' Translated by ' + esc(s.translator) + '.';
    if (s.edition) out += ' ' + esc(s.edition) + '.';
    if (s.publisher) out += ' ' + esc(s.publisher) + '.';
    if (s.isbn) out += ' ISBN ' + esc(s.isbn) + '.';
    return out;
  }
  function biblioMeta(s) {
    var m = [];
    if (s.year_written) m.push('سال نگارش: ' + fa(s.year_written));
    if (s.year_first_published) m.push('انتشار اولیه: ' + fa(s.year_first_published));
    if (s.year_edition) m.push('سال ویراست مورداستفاده: ' + fa(s.year_edition));
    return m.join(' · ');
  }
  /* refs: آرایه‌ای از شناسه یا {id, role, locator, locator_verified} */
  function sourcesBlock(refs, heading) {
    var rows = arr(refs).map(function (r) {
      var o = typeof r === 'string' ? { id: r } : r;
      var s = S.sources[o.id];
      return s ? { s: s, o: o } : null;
    }).filter(Boolean);
    if (!rows.length) return '';
    return '<section class="section" aria-labelledby="src-h"><h2 id="src-h">' + esc(heading || 'منابع علمی') + '</h2><ul class="sources">' +
      rows.map(function (x) {
        var role = x.o.role === 'primary' ? '<span class="role">منبع اصلی</span>' : x.o.role === 'supplementary' ? '<span class="role">منبع تکمیلی</span>' : '';
        var loc = '';
        if (x.o.locator && (x.o.locator_verified || DEV)) {
          loc = '<div class="biblio-meta">محل ارجاع: ' + esc(x.o.locator) + (x.o.locator_verified ? '' : ' <span class="badge draft">تطبیق‌نشده</span>') + '</div>';
        }
        var todo = DEV && x.s.todo ? '<div class="todo">' + esc(x.s.todo) + '</div>' : '';
        return '<li>' + role + '<div class="biblio ltr">' + biblio(x.s) + '</div>' +
          (biblioMeta(x.s) ? '<div class="biblio-meta">' + biblioMeta(x.s) + '</div>' : '') + loc + todo +
          (safeUrl(x.s.url) ? '<div class="biblio-meta"><a href="' + esc(safeUrl(x.s.url)) + '" rel="noopener" target="_blank">پیوند منبع</a></div>' : '') + '</li>';
      }).join('') + '</ul></section>';
  }

  function emptyBlock(title, text) {
    return '<div class="empty"><img src="./icons/icon-192.png" alt=""><h2>' + esc(title) + '</h2><p>' + esc(text) + '</p>' +
      '<a class="cta alt" href="#/">رفتن به صفحه‌ی اصلی</a></div>';
  }

  /* ═══ ۵) صفحه‌ها ═════════════════════════════════════════════ */
  var views = {};

  /* انتخاب روزانه‌ی مطالب صفحه‌ی اصلی؛ همه‌ی کارت‌ها یک مسیر فکری واحد می‌سازند */
  function dayIndex() {
    var d = new Date(), start = new Date(d.getFullYear(), 0, 0);
    return Math.floor((d - start) / 86400000);
  }
  function featured() {
    var day = dayIndex(), A = S.items.analysis, C = S.items.concept, T = S.items.theorist;
    var f = { analysis: null, concept: null, theorist: null, practice: null };
    if (A.length) f.analysis = A[day % A.length];
    if (f.analysis) f.concept = pick('concept', f.analysis.concepts)[0] || null;
    else if (C.length) f.concept = C[day % C.length];
    if (f.concept) {
      f.theorist = pick('theorist', f.concept.theorists)[0] || null;
      f.practice = pick('practice', S.rev.conceptPractices[f.concept.id])[0] || null;
    } else if (!f.analysis && T.length) {
      f.theorist = T[day % T.length];
    }
    return f;
  }

  views.home = function () {
    var app = S.config.app || {};
    var f = featured();
    var has = f.analysis || f.concept || f.theorist;
    var h = '<div class="intro"><h1>' + esc(app.intro_fa || '') + '</h1><div class="en">' + esc(app.tagline_en || '') + '</div></div>';

    if (!has) {
      h += '<div class="section">' + '<div class="empty"><img src="./icons/icon-192.png" alt="">' +
        '<h2>نخستین تحلیل‌ها در راه است</h2>' +
        '<p>در حال آماده‌سازی تحلیل‌ها، مفاهیم و نظریه‌پردازان هستیم. تا آن زمان می‌توانی با بخش‌های اپ آشنا شوی.</p>' +
        '<a class="cta alt" href="#/about">درباره‌ی Socioshades</a></div></div>';
    } else {
      if (f.analysis) {
        h += '<section class="section"><a class="question-card" href="' + hrefOf('analysis', f.analysis.id) + '">' +
          '<div class="kicker">پرسش اجتماعی امروز</div><p>' + esc(f.analysis.question) + '</p>' +
          '<span class="cta">ادامه‌ی تحلیل ' + ico('chev') + '</span></a></section>';
        h += '<div class="today-label">تحلیل منتخب</div>' + analysisCard(f.analysis);
      }
      if (f.concept || f.theorist) {
        h += '<div class="today-label">' + (f.analysis ? 'همین مسیر را دنبال کن' : 'مطلب منتخب') + '</div><div class="grid2">';
        if (f.concept) h += '<div><div class="kicker">مفهوم مرتبط</div>' + miniCard('concept', f.concept) + '</div>';
        if (f.theorist) h += '<div><div class="kicker">نظریه‌پرداز مرتبط</div>' + miniCard('theorist', f.theorist) + '</div>';
        h += '</div>';
      }
      if (f.practice) {
        h += '<div class="today-label">تمرین تفکر مرتبط</div>' +
          '<a class="card" href="' + hrefOf('practice', f.practice.id) + '"><div class="body">' +
          '<div class="title">' + esc(f.practice.title) + draftBadge(f.practice) + '</div>' +
          '<p class="snippet">' + esc(f.practice.situation) + '</p>' +
          '<span class="cta alt" style="margin-top:10px">امتحان کن ' + ico('chev') + '</span></div></a>';
      }
    }

    h += '<div class="today-label">بخش‌های اصلی</div><div class="sections3">' +
      secLink('#/analyses', 'eye', 'سواد اجتماعی', 'تحلیل پدیده‌های روزمره') +
      secLink('#/library/concepts', 'library', 'کتابخانه‌ی مفاهیم', 'تعریف، مثال و نظریه‌پرداز') +
      secLink('#/library/theorists', 'people', 'نظریه‌پردازان', 'اندیشه‌ها و ارتباط‌شان با امروز') + '</div>';
    return { html: h, title: '' };
  };
  function secLink(href, icon, title, sub) {
    return '<a class="sec-link" href="' + href + '"><span class="ico-wrap">' + ico(icon) + '</span><span><b>' + esc(title) + '</b><small>' + esc(sub) + '</small></span>' +
      '<span class="chev">' + ico('chev') + '</span></a>';
  }

  views.analyses = function (p, q) {
    var cur = q.cat || '';
    var all = S.items.analysis;
    var list = cur ? all.filter(function (a) { return arr(a.categories).indexOf(cur) >= 0; }) : all;
    var usedCats = [];
    arr(S.config.categories).forEach(function (c) {
      if (all.some(function (a) { return arr(a.categories).indexOf(c.id) >= 0; })) usedCats.push(c);
    });
    var h = '<h1>سواد اجتماعی</h1><p class="lead">تحلیل پدیده‌های روزمره با مفاهیم و نظریه‌های جامعه‌شناسی.</p>';
    if (usedCats.length > 1) {
      h += '<div class="filters" role="group" aria-label="دسته‌بندی">' +
        '<a class="chip' + (!cur ? ' on' : '') + '" href="#/analyses">همه</a>' +
        usedCats.map(function (c) { return '<a class="chip' + (cur === c.id ? ' on' : '') + '" href="#/analyses?cat=' + c.id + '">' + ico(c.icon) + esc(c.title) + '</a>'; }).join('') + '</div>';
    }
    h += '<div class="stack section">';
    if (!list.length) {
      h += '<div class="empty"><img src="./icons/icon-192.png" alt=""><h2>' + (all.length ? 'مطلبی در این دسته نیست' : 'تحلیل‌ها به‌زودی می‌رسند') + '</h2>' +
        '<p>' + (all.length ? 'دسته‌ی دیگری را امتحان کن.' : 'اولین تحلیل‌های سواد اجتماعی در حال آماده‌سازی است.') + '</p></div>';
    } else h += list.map(function (a, i) { return analysisCard(a, i); }).join('');
    return { html: h + '</div>', title: 'سواد اجتماعی' };
  };

  views.analysis = function (p) {
    var a = S.byId.analysis[p[0]];
    if (!a) return notFound();
    var concepts = pick('concept', a.concepts);
    var theorists = uniq([].concat.apply([], concepts.map(function (c) { return pick('theorist', c.theorists); })));
    var relatedA = uniq(pick('analysis', a.related_analyses).concat(pick('analysis', S.rev.analysisAnalyses[a.id])));
    var practices = uniq([].concat.apply([], concepts.map(function (c) { return pick('practice', S.rev.conceptPractices[c.id]); })));
    var photo = a.photo && a.photo.src && a.photo.alt && a.photo.photographer && (a.photo.source_url || a.photo.source_name) && a.photo.license ? a.photo : null;

    var h = backBtn();
    if (photo) {
      h += '<figure><div class="hero photo"><img src="' + esc(photo.src) + '" alt="' + esc(photo.alt) + '" width="900" height="506" decoding="async"></div>' +
        '<figcaption>تصویر: ' + esc(photo.photographer) + ' — ' + (safeUrl(photo.source_url) ? '<a href="' + esc(safeUrl(photo.source_url)) + '" rel="noopener" target="_blank">' + esc(photo.source_name) + '</a>' : esc(photo.source_name)) + ' (' + esc(photo.license) + ')</figcaption></figure>';
    } else {
      h += '<div class="hero">' + imgTag(a, true) + '</div>';
    }
    h += '<div class="title-row"><div><div class="chips" style="gap:6px">' +
      arr(a.categories).map(cat).filter(Boolean).map(function (c) { return '<span class="badge">' + esc(c.title) + '</span>'; }).join('') + draftBadge(a) + '</div>' +
      '<h1>' + esc(a.title) + '</h1></div>' + favBtn('analysis', a.id) + '</div>';
    h += '<div class="callout gold"><h3>پرسش اجتماعی</h3><p>' + esc(a.question) + '</p></div>';
    h += '<div class="prose section">' + arr(a.body).map(function (t) { return '<p>' + rich(t) + '</p>'; }).join('') + '</div>';
    h += pathBlock([
      { label: 'مسئله‌ی روزمره', current: true, name: a.title },
      { label: 'مفهوم مرتبط', html: chipsOf('concept', concepts) },
      { label: 'نظریه‌پرداز مرتبط', html: chipsOf('theorist', theorists) },
      { label: 'ادامه‌ی مسیر', html: chipsOf('analysis', relatedA) + chipsOf('practice', practices) }
    ]);
    h += sourcesBlock(a.sources);
    return { html: h, title: a.title };
  };

  views.library = function (p) {
    var tab = p[0] === 'theorists' ? 'theorists' : 'concepts';
    var list = S.items[tab === 'concepts' ? 'concept' : 'theorist'];
    var h = '<h1>کتابخانه</h1><p class="lead">مفاهیم کلیدی و نظریه‌پردازان جامعه‌شناسی.</p>' +
      '<div class="tabs-seg" role="tablist">' +
      '<a href="#/library/concepts" role="tab" aria-current="' + (tab === 'concepts') + '">مفاهیم</a>' +
      '<a href="#/library/theorists" role="tab" aria-current="' + (tab === 'theorists') + '">نظریه‌پردازان</a></div>';
    if (!list.length) {
      h += '<div class="empty"><img src="./icons/icon-192.png" alt=""><h2>به‌زودی</h2><p>' +
        (tab === 'concepts' ? 'مفاهیم کتابخانه در حال آماده‌سازی‌اند.' : 'معرفی نظریه‌پردازان در حال آماده‌سازی است.') + '</p></div>';
    } else {
      h += '<input class="field" type="search" id="lib-filter" placeholder="' + (tab === 'concepts' ? 'جستجو در مفاهیم…' : 'جستجو در نظریه‌پردازان…') + '" aria-label="فیلتر فهرست" autocomplete="off">' +
        '<div class="grid2 section" id="lib-grid">' + list.map(function (it) {
          var type = tab === 'concepts' ? 'concept' : 'theorist';
          return '<div data-q="' + esc(norm(titleOf(type, it) + ' ' + (it.title_en || it.name_en || ''))) + '">' + miniCard(type, it) + '</div>';
        }).join('') + '</div><p class="note" id="lib-none" hidden>موردی پیدا نشد.</p>';
    }
    return { html: h, title: 'کتابخانه', after: function () {
      var inp = document.getElementById('lib-filter'); if (!inp) return;
      inp.addEventListener('input', function () {
        var q = norm(inp.value), shown = 0;
        Array.prototype.forEach.call(document.querySelectorAll('#lib-grid > div'), function (el) {
          var ok = !q || el.getAttribute('data-q').indexOf(q) >= 0; el.hidden = !ok; if (ok) shown++;
        });
        document.getElementById('lib-none').hidden = shown > 0;
      });
    } };
  };

  views.concept = function (p) {
    var c = S.byId.concept[p[0]];
    if (!c) return notFound();
    var theorists = pick('theorist', c.theorists);
    var relatedC = uniq(pick('concept', c.related_concepts).concat(pick('concept', S.rev.conceptConcepts[c.id])));
    var analyses = pick('analysis', S.rev.conceptAnalyses[c.id]);
    var practices = pick('practice', S.rev.conceptPractices[c.id]);
    var h = backBtn() + '<div class="hero">' + imgTag(c, true) + '</div>';
    h += '<div class="title-row"><div><div class="kicker">مفهوم' + draftBadge(c) + '</div><h1>' + esc(c.title_fa) + '</h1>' +
      (c.title_en ? '<div class="sub-en">' + esc(c.title_en) + '</div>' : '') + '</div>' + favBtn('concept', c.id) + '</div>';
    h += '<section class="section prose"><h2>تعریف</h2><p>' + rich(c.definition) + '</p>';
    if (arr(c.parts).length) {
      h += '<h3 style="margin-top:14px">' + esc(c.parts_title || '') + '</h3><ol class="parts">' +
        c.parts.map(function (x) { return '<li><h3>' + esc(x.title) + '</h3><p>' + rich(x.text) + '</p></li>'; }).join('') + '</ol>';
      if (c.parts_note) h += '<p class="note" style="margin-top:8px">' + esc(c.parts_note) + '</p>';
    }
    h += '</section>';
    h += '<section class="section"><h2>مثال ملموس</h2><div class="callout"><p>' + rich(c.example) + '</p></div></section>';
    if (c.caution) h += '<section class="section"><div class="callout gold"><h3>نکته‌ی دقت</h3><p>' + rich(c.caution) + '</p></div></section>';
    h += pathBlock([
      { label: 'مسئله‌های روزمره', html: chipsOf('analysis', analyses) },
      { label: 'این مفهوم', current: true, name: c.title_fa },
      { label: 'نظریه‌پرداز مرتبط', html: chipsOf('theorist', theorists) },
      { label: 'ادامه‌ی مسیر', html: chipsOf('concept', relatedC) + chipsOf('practice', practices) }
    ]);
    h += sourcesBlock(c.sources);
    return { html: h, title: c.title_fa };
  };

  views.theorist = function (p) {
    var t = S.byId.theorist[p[0]];
    if (!t) return notFound();
    var concepts = pick('concept', S.rev.theoristConcepts[t.id]);
    var analyses = uniq([].concat.apply([], concepts.map(function (c) { return pick('analysis', S.rev.conceptAnalyses[c.id]); })));
    var practices = uniq([].concat.apply([], concepts.map(function (c) { return pick('practice', S.rev.conceptPractices[c.id]); })));
    var h = backBtn() + '<div class="hero">' + imgTag(t, true) + '</div>';
    h += '<div class="title-row"><div><div class="kicker">نظریه‌پرداز' + draftBadge(t) + '</div><h1>' + esc(t.name_fa) + '</h1>' +
      '<div class="sub-en">' + esc(t.name_en || '') + (t.years ? ' · <span dir="rtl">' + esc(t.years) + '</span>' : '') + '</div></div>' + favBtn('theorist', t.id) + '</div>';
    h += '<section class="section prose"><p>' + rich(t.intro) + '</p></section>';
    h += '<section class="section"><h2>اندیشه‌های اصلی</h2><ul class="ideas prose">' + arr(t.ideas).map(function (x) { return '<li>' + rich(x) + '</li>'; }).join('') + '</ul></section>';
    if (t.contemporary) h += '<section class="section"><h2>ارتباط با زندگی معاصر</h2><div class="callout"><p>' + rich(t.contemporary) + '</p></div></section>';
    h += pathBlock([
      { label: 'مسئله‌های روزمره', html: chipsOf('analysis', analyses) },
      { label: 'مفاهیم مرتبط', html: chipsOf('concept', concepts) },
      { label: 'این نظریه‌پرداز', current: true, name: t.name_fa },
      { label: 'ادامه‌ی مسیر', html: chipsOf('practice', practices) }
    ]);
    h += sourcesBlock(t.works, 'آثار مهم');
    if (arr(t.sources).length) h += sourcesBlock(t.sources, 'منابع بیشتر');
    return { html: h, title: t.name_fa };
  };

  views.practice = function (p) {
    if (p[0]) {
      var x = S.byId.practice[p[0]];
      if (!x) return notFound();
      var concepts = pick('concept', x.concepts);
      var h = backBtn() + '<div class="title-row"><div><div class="kicker">تمرین تفکر جامعه‌شناختی' + draftBadge(x) + '</div><h1>' + esc(x.title) + '</h1></div>' + favBtn('practice', x.id) + '</div>';
      h += '<div class="situation section"><div class="kicker">موقعیت</div><p>' + rich(x.situation) + '</p></div>';
      h += '<div class="question"><div class="kicker">پرسش</div><p>' + rich(x.question) + '</p></div>';
      h += '<details class="reveal"><summary>پاسخ تحلیلی را ببین</summary><div class="answer prose"><p>' + rich(x.answer) + '</p></div></details>';
      h += pathBlock([
        { label: 'تمرین', current: true, name: x.title },
        { label: 'مفهوم مرتبط', html: chipsOf('concept', concepts) },
        { label: 'نظریه‌پرداز مرتبط', html: chipsOf('theorist', uniq([].concat.apply([], concepts.map(function (c) { return pick('theorist', c.theorists); })))) }
      ]);
      h += sourcesBlock(x.sources);
      return { html: h, title: x.title };
    }
    var list = S.items.practice;
    var out = '<h1>تمرین تفکر</h1><p class="lead">موقعیت‌ها و پرسش‌های کوتاه برای دیدن مفاهیم جامعه‌شناسی در زندگی روزمره. نمره‌ای در کار نیست و پاسخ «درست» واحدی وجود ندارد.</p><div class="stack section">';
    if (!list.length) out += '<div class="empty"><img src="./icons/icon-192.png" alt=""><h2>تمرین‌ها به‌زودی می‌رسند</h2><p>موقعیت‌های تأمل‌برانگیز در حال آماده‌سازی‌اند.</p></div>';
    else out += list.map(function (it) {
      return '<a class="card" href="' + hrefOf('practice', it.id) + '"><div class="body"><div class="title">' + esc(it.title) + draftBadge(it) + '</div>' +
        '<p class="snippet">' + esc(it.situation) + '</p></div></a>';
    }).join('');
    return { html: out + '</div>', title: 'تمرین تفکر' };
  };

  views.favorites = function () {
    var favs = getFavs(), groups = { analysis: [], concept: [], theorist: [], practice: [] };
    favs.forEach(function (f) {
      var parts = f.k.split(':'), it = S.byId[parts[0]] && S.byId[parts[0]][parts[1]];
      if (it) groups[parts[0]].push(it);
    });
    var total = groups.analysis.length + groups.concept.length + groups.theorist.length + groups.practice.length;
    var h = '<h1>موردعلاقه‌ها</h1><p class="lead">مطالبی که ذخیره کرده‌ای. این فهرست فقط روی همین دستگاه نگه‌داری می‌شود.</p>';
    if (!total) {
      return { html: h + '<div class="section"><div class="empty"><img src="./icons/icon-192.png" alt=""><h2>هنوز چیزی ذخیره نکرده‌ای</h2><p>روی هر تحلیل، مفهوم یا نظریه‌پرداز دکمه‌ی «ذخیره» را بزن تا اینجا بیاید.</p>' +
        '<a class="cta alt" href="#/analyses">شروع با سواد اجتماعی</a></div></div>', title: 'موردعلاقه‌ها' };
    }
    ['analysis', 'concept', 'theorist', 'practice'].forEach(function (type) {
      if (!groups[type].length) return;
      var heads = { analysis: 'تحلیل‌ها', concept: 'مفاهیم', theorist: 'نظریه‌پردازان', practice: 'تمرین‌ها' };
      h += '<section class="section"><h2>' + heads[type] + '</h2>' + '<div class="stack">' + groups[type].map(function (it) {
        return '<div class="result-row" style="display:flex;align-items:center;gap:10px"><a style="flex:1;color:inherit" href="' + hrefOf(type, it.id) + '">' +
          '<b>' + esc(titleOf(type, it)) + '</b>' + draftBadge(it) + '</a>' + favBtn(type, it.id) + '</div>';
      }).join('') + '</div></section>';
    });
    return { html: h, title: 'موردعلاقه‌ها' };
  };

  views.search = function () {
    var h = '<h1>جستجو</h1><input class="field" type="search" id="q" placeholder="مثلاً: بیگانگی، سلیقه، دورکیم…" aria-label="عبارت جستجو" autocomplete="off" style="margin-top:12px"><div id="results" class="section" aria-live="polite"></div>';
    return { html: h, title: 'جستجو', after: function () {
      var inp = document.getElementById('q'), out = document.getElementById('results'), timer;
      inp.focus();
      function text(type, it) {
        var base = [titleOf(type, it), it.title_en, it.name_en, it.summary, it.question, it.definition, it.intro, it.situation, it.example].concat(arr(it.body), arr(it.ideas));
        arr(it.parts).forEach(function (x) { base.push(x.title, x.text); });
        return norm(base.join(' '));
      }
      var corpus = [];
      Object.keys(COL).forEach(function (type) { S.items[type].forEach(function (it) { corpus.push({ type: type, it: it, t: text(type, it) }); }); });
      function run() {
        var q = norm(inp.value);
        if (!q) { out.innerHTML = '<p class="note">یک واژه بنویس تا در تحلیل‌ها، مفاهیم، نظریه‌پردازان و تمرین‌ها بگردیم.</p>'; return; }
        var words = q.split(' ');
        var found = corpus.filter(function (c) { return words.every(function (w) { return c.t.indexOf(w) >= 0; }); });
        if (!found.length) { out.innerHTML = '<div class="empty"><h2>نتیجه‌ای پیدا نشد</h2><p>واژه‌ی دیگری را امتحان کن.</p></div>'; return; }
        var html = '';
        ['analysis', 'concept', 'theorist', 'practice'].forEach(function (type) {
          var g = found.filter(function (c) { return c.type === type; });
          if (!g.length) return;
          html += '<div class="result-group"><h2>' + TYPE_FA[type] + (type === 'analysis' ? '‌ها' : type === 'concept' ? '‌ها' : type === 'theorist' ? '‌ها' : '‌ها') + ' <span class="note">(' + fa(g.length) + ')</span></h2>' +
            g.map(function (c) {
              var sub = c.it.summary || c.it.intro || c.it.situation || (c.it.definition ? c.it.definition.slice(0, 90) + '…' : '');
              return '<a class="result-row" href="' + hrefOf(type, c.it.id) + '"><b>' + esc(titleOf(type, c.it)) + '</b>' + draftBadge(c.it) + '<small>' + esc(sub) + '</small></a>';
            }).join('') + '</div>';
        });
        out.innerHTML = html;
      }
      run();
      inp.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(run, 150); });
    } };
  };

  views.about = function () {
    var app = S.config.app || {}, links = S.config.links || {};
    var buttons = [['telegram', 'تلگرام'], ['instagram', 'اینستاگرام'], ['youtube', 'یوتیوب']].filter(function (x) { return safeUrl(links[x[0]]); })
      .map(function (x) { return '<a class="cta alt" href="' + esc(safeUrl(links[x[0]])) + '" rel="noopener" target="_blank">' + ico('link') + x[1] + '</a>'; }).join('');
    var h = '<div class="intro"><h1>درباره‌ی Socioshades</h1></div><div class="section" style="text-align:center"><img src="./icons/icon-192.png" alt="" width="88" height="88" style="margin:0 auto;border-radius:22px"><p class="en ltr" style="text-align:center;color:var(--blue-dark);font-weight:500;margin-top:10px">' + esc(app.tagline_en || '') + '</p></div>' +
      '<div class="prose section">' + arr(S.config.about_fa).map(function (t) { return '<p>' + rich(t) + '</p>'; }).join('') + '</div>';
    if (buttons) h += '<section class="section"><h2>ما را دنبال کن</h2><div class="links-row">' + buttons + '</div></section>';
    h += '<section class="section"><p class="note">' + esc(app.name || '') + '</p></section>';
    return { html: h, title: 'درباره' };
  };

  views.check = function () {
    if (!DEV) return notFound();
    var e = CHECK.errors, w = CHECK.warnings;
    var h = '<h1>بررسی محتوا</h1><p class="lead">این صفحه فقط در حالت توسعه دیده می‌شود.</p>' +
      '<h2 class="section">' + fa(e.length) + ' خطا</h2><ul class="report">' + (e.map(function (m) { return '<li class="e">✗ ' + esc(m) + '</li>'; }).join('') || '<li>خطایی نیست ✓</li>') + '</ul>' +
      '<h2 class="section">' + fa(w.length) + ' هشدار</h2><ul class="report">' + (w.map(function (m) { return '<li class="w">! ' + esc(m) + '</li>'; }).join('') || '<li>هشداری نیست ✓</li>') + '</ul>';
    return { html: h, title: 'بررسی محتوا' };
  };

  function notFound() {
    return { html: '<div class="section">' + emptyBlock('این صفحه پیدا نشد', 'ممکن است نشانی اشتباه باشد یا این مطلب هنوز منتشر نشده باشد.') + '</div>', title: 'پیدا نشد' };
  }

  /* ═══ ۶) مسیریابی ════════════════════════════════════════════ */
  var NAV = [
    { id: 'home', href: '#/', icon: 'home', label: 'خانه' },
    { id: 'analyses', href: '#/analyses', icon: 'eye', label: 'سواد اجتماعی' },
    { id: 'library', href: '#/library/concepts', icon: 'library', label: 'کتابخانه' },
    { id: 'practice', href: '#/practice', icon: 'practice', label: 'تمرین' },
    { id: 'favorites', href: '#/favorites', icon: 'heart', label: 'موردعلاقه‌ها' }
  ];
  var ROUTE_TAB = { '': 'home', analyses: 'analyses', analysis: 'analyses', library: 'library', concept: 'library', theorist: 'library', practice: 'practice', favorites: 'favorites' };

  function renderTabs(active) {
    $tabs.innerHTML = '<div class="tabs-inner">' + NAV.map(function (n) {
      return '<a class="tab" href="' + n.href + '"' + (n.id === active ? ' aria-current="page"' : '') + '>' + ico(n.icon) + '<span>' + n.label + '</span></a>';
    }).join('') + '</div>';
  }
  function parseHash() {
    var raw = (location.hash || '#/').replace(/^#\/?/, ''), qs = {};
    var qi = raw.indexOf('?');
    if (qi >= 0) {
      raw.slice(qi + 1).split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) qs[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); });
      raw = raw.slice(0, qi);
    }
    var parts = raw.split('/').filter(Boolean).map(decodeURIComponent);
    return { name: parts[0] || '', params: parts.slice(1), query: qs };
  }
  function render() {
    if (!S) return;
    var r = parseHash();
    var view = views[r.name || 'home'];
    var res = view ? view(r.params, r.query) : notFound();
    $main.innerHTML = res.html;
    document.title = (res.title ? res.title + ' | ' : '') + 'Socioshades';
    renderTabs(ROUTE_TAB[r.name] || null);
    $main.className = '';
    void $main.offsetWidth;                 // برای تکرار انیمیشن ورود صفحه
    $main.className = 'view';
    window.scrollTo(0, 0);
    if (res.after) res.after();
  }

  /* رویدادهای عمومی: ذخیره، بازگشت، خطای تصویر */
  document.addEventListener('click', function (e) {
    var fav = e.target.closest && e.target.closest('[data-fav]');
    if (fav) {
      var on = toggleFav(fav.getAttribute('data-fav'));
      fav.setAttribute('aria-pressed', on);
      fav.querySelector('span').textContent = on ? 'ذخیره شد' : 'ذخیره';
      if (parseHash().name === 'favorites' && !on) setTimeout(render, 250);
      return;
    }
    if (e.target.closest && e.target.closest('[data-back]')) {
      if (history.length > 1) history.back(); else location.hash = '#/';
    }
  });
  document.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'IMG' && !t.dataset.failed && t.parentElement && !t.closest('.brand') && t.getAttribute('src') !== './icons/icon-192.png') {
      t.dataset.failed = '1';
      t.src = './icons/icon-192.png'; t.removeAttribute('width'); t.removeAttribute('height');
      t.parentElement.classList.add('ph');
    }
  }, true);
  window.addEventListener('hashchange', render);

  /* ═══ شروع ══════════════════════════════════════════════════ */
  document.getElementById('search-btn').innerHTML = ico('search');
  renderTabs('home');

  loadAll().then(function (raw) {
    CHECK = window.SocioValidate ? window.SocioValidate.validate(raw) : { errors: [], warnings: [] };
    if (CHECK.errors.length) console.warn('[Socioshades] خطا در محتوا:', CHECK.errors);
    S = buildIndex(raw);
    if (DEV) {
      var bar = document.getElementById('dev-bar');
      bar.hidden = false;
      bar.innerHTML = 'حالت توسعه: پیش‌نویس‌ها نمایش داده می‌شوند · ' + fa(CHECK.errors.length) + ' خطا، ' + fa(CHECK.warnings.length) + ' هشدار · <a href="#/check">گزارش</a>';
    }
    render();
  }).catch(function (err) {
    console.error(err);
    $main.innerHTML = '<div class="net-error"><h2>بارگذاری محتوا انجام نشد</h2><p class="note">اتصال اینترنت را بررسی کن و دوباره تلاش کن. اگر قبلاً اپ را باز کرده بودی، بعد از اتصال دوباره‌ی اینترنت محتوا ذخیره می‌شود.</p>' +
      '<button class="cta alt" type="button" onclick="location.reload()">تلاش دوباره</button></div>';
  });

  /* ═══ ۷) به‌روزرسانی و کار آفلاین (service worker) ═══════════ */
  if ('serviceWorker' in navigator && (!DEV || /[?&]sw=1/.test(location.search))) {
    var userAsked = false;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./service-worker.js').then(function (reg) {
        function offer(worker) {
          var bar = document.getElementById('update-bar');
          bar.hidden = false;
          document.getElementById('update-btn').onclick = function () { userAsked = true; worker.postMessage('SKIP_WAITING'); };
        }
        if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
        reg.addEventListener('updatefound', function () {
          var nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', function () {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) offer(nw);
          });
        });
        document.addEventListener('visibilitychange', function () { if (!document.hidden) reg.update().catch(function () {}); });
      }).catch(function () { /* بدون service worker هم اپ کار می‌کند */ });
      navigator.serviceWorker.addEventListener('controllerchange', function () { if (userAsked) location.reload(); });
    });
  }
})();
