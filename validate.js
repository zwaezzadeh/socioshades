/* ───────────────────────────────────────────────────────────
   validate.js — بررسی خودکار فایل‌های محتوا (data/*.json)
   • شناسه‌ی تکراری، ارجاع به شناسه‌ی ناموجود، فیلد خالی و ... را پیدا می‌کند.
   • هم داخل مرورگر (صفحه‌ی #/check در حالت توسعه) و هم با Node کار می‌کند:
       node validate.js
   ─────────────────────────────────────────────────────────── */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SocioValidate = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STATUSES = ['draft', 'published'];
  var PREFIX = { analyses: 'analysis-', concepts: 'concept-', theorists: 'theorist-', practices: 'practice-', sources: 'src-' };

  function arr(x) { return Array.isArray(x) ? x : []; }
  function blank(v) { return v === undefined || v === null || (typeof v === 'string' && !v.trim()); }

  function validate(data) {
    var errors = [], warnings = [];
    function err(msg) { errors.push(msg); }
    function warn(msg) { warnings.push(msg); }

    var cfg = data.config || {};
    var catIds = {};
    arr(cfg.categories).forEach(function (c) {
      if (blank(c.id)) return err('config: یک دسته‌بندی بدون id وجود دارد.');
      if (catIds[c.id]) err('config: شناسه‌ی دسته‌بندی تکراری است → ' + c.id);
      catIds[c.id] = true;
    });

    var ids = {};   // ids[collection][id] = item
    ['analyses', 'concepts', 'theorists', 'practices', 'sources'].forEach(function (col) {
      ids[col] = {};
      var items = data[col] && data[col].items;
      if (!Array.isArray(items)) return err(col + '.json: باید یک آرایه‌ی "items" داشته باشد.');
      items.forEach(function (it, i) {
        var where = col + '.json (مورد ' + (i + 1) + (it && it.id ? '، ' + it.id : '') + ')';
        if (!it || blank(it.id)) return err(where + ': فیلد id خالی است.');
        if (ids[col][it.id]) err(col + '.json: شناسه‌ی تکراری → ' + it.id);
        ids[col][it.id] = it;
        if (it.id.indexOf(PREFIX[col]) !== 0) warn(where + ': پیشنهاد می‌شود id با «' + PREFIX[col] + '» شروع شود.');
        if (col !== 'sources' && STATUSES.indexOf(it.status) < 0) err(where + ': status باید draft یا published باشد.');
      });
    });

    function need(item, col, fields) {
      fields.forEach(function (f) {
        var v = item[f];
        if (blank(v) || (Array.isArray(v) && !v.length)) err(col + ': «' + f + '» در ' + item.id + ' خالی است.');
      });
    }
    function checkRefs(item, col, field, target, optionalObjects) {
      arr(item[field]).forEach(function (r) {
        var id = (r && typeof r === 'object') ? r.id : r;
        if (!ids[target][id]) err(col + ': ' + item.id + ' در «' + field + '» به شناسه‌ی ناموجود اشاره می‌کند → ' + id);
        if (id === item.id && col === target) err(col + ': ' + item.id + ' به خودش ارجاع داده است.');
        // ارجاع منتشرشده به پیش‌نویس
        var t = ids[target][id];
        if (t && item.status === 'published' && t.status === 'draft' && target !== 'sources')
          warn(col + ': ' + item.id + ' (published) به ' + id + ' (draft) پیوند دارد؛ در نسخه‌ی عادی این پیوند دیده نمی‌شود.');
      });
    }
    function checkImage(item, col) {
      var im = item.image;
      if (im && !blank(im.src) && blank(im.alt)) err(col + ': تصویر ' + item.id + ' متن جایگزین (alt) ندارد.');
      var ph = item.photo;
      if (ph && !blank(ph.src)) {
        ['alt', 'photographer', 'license'].forEach(function (f) {
          if (blank(ph[f])) err(col + ': عکس ' + item.id + ' فیلد «' + f + '» ندارد (بدون اطلاعات مجوز عکس نمایش داده نمی‌شود).');
        });
        if (blank(ph.source_name) && blank(ph.source_url)) err(col + ': عکس ' + item.id + ' باید source_name یا source_url داشته باشد.');
      }
    }

    arr(data.analyses && data.analyses.items).forEach(function (a) {
      need(a, 'analyses', ['title', 'question', 'summary', 'body']);
      arr(a.categories).forEach(function (c) { if (!catIds[c]) err('analyses: ' + a.id + ' به دسته‌ی ناموجود اشاره می‌کند → ' + c); });
      if (!arr(a.categories).length) warn('analyses: ' + a.id + ' دسته‌بندی ندارد.');
      checkRefs(a, 'analyses', 'concepts', 'concepts');
      checkRefs(a, 'analyses', 'related_analyses', 'analyses');
      checkRefs(a, 'analyses', 'sources', 'sources');
      if (!arr(a.concepts).length) warn('analyses: ' + a.id + ' مفهوم مرتبط ندارد (مسیر مطالعه ناقص می‌شود).');
      checkImage(a, 'analyses');
    });
    arr(data.concepts && data.concepts.items).forEach(function (c) {
      need(c, 'concepts', ['title_fa', 'definition', 'example']);
      checkRefs(c, 'concepts', 'theorists', 'theorists');
      checkRefs(c, 'concepts', 'related_concepts', 'concepts');
      checkRefs(c, 'concepts', 'sources', 'sources');
      if (!arr(c.theorists).length) warn('concepts: ' + c.id + ' نظریه‌پرداز مرتبط ندارد.');
      if (!arr(c.sources).length) warn('concepts: ' + c.id + ' منبع علمی ندارد.');
      checkImage(c, 'concepts');
    });
    arr(data.theorists && data.theorists.items).forEach(function (t) {
      need(t, 'theorists', ['name_fa', 'intro', 'ideas']);
      checkRefs(t, 'theorists', 'works', 'sources');
      checkRefs(t, 'theorists', 'sources', 'sources');
      checkImage(t, 'theorists');
    });
    arr(data.practices && data.practices.items).forEach(function (p) {
      need(p, 'practices', ['title', 'situation', 'question', 'answer']);
      checkRefs(p, 'practices', 'concepts', 'concepts');
      checkRefs(p, 'practices', 'sources', 'sources');
    });
    var used = {};
    ['analyses', 'concepts', 'theorists', 'practices'].forEach(function (col) {
      arr(data[col] && data[col].items).forEach(function (it) {
        ['sources', 'works'].forEach(function (f) {
          arr(it[f]).forEach(function (r) { used[(r && r.id) || r] = true; });
        });
      });
    });
    arr(data.sources && data.sources.items).forEach(function (s) {
      var where = 'sources: ' + s.id;
      need(s, 'sources', ['type', 'authors', 'title']);
      if (['book', 'chapter', 'article'].indexOf(s.type) < 0) err(where + ': type باید book، chapter یا article باشد.');
      if (blank(s.year_written) && blank(s.year_first_published) && blank(s.year_edition)) err(where + ': حداقل یکی از سال‌ها لازم است.');
      if (s.type === 'chapter' && blank(s.container)) err(where + ': برای فصل، فیلد container لازم است.');
      if (!used[s.id]) warn(where + ': هیچ جا به این منبع ارجاع داده نشده.');
    });

    return { errors: errors, warnings: warnings };
  }

  return { validate: validate };
});

/* اجرا با Node:  node validate.js */
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  var fs = require('fs'), path = require('path');
  var names = ['config', 'analyses', 'concepts', 'theorists', 'practices', 'sources'];
  var data = {}, bad = false;
  names.forEach(function (n) {
    try { data[n] = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', n + '.json'), 'utf8')); }
    catch (e) { console.log('✗ ' + n + '.json خوانده نشد یا JSON معتبر نیست: ' + e.message); bad = true; }
  });
  if (!bad) {
    var r = module.exports.validate(data);
    r.errors.forEach(function (m) { console.log('✗ خطا: ' + m); });
    r.warnings.forEach(function (m) { console.log('! هشدار: ' + m); });
    console.log('\n' + r.errors.length + ' خطا، ' + r.warnings.length + ' هشدار');
    bad = r.errors.length > 0;
  }
  process.exit(bad ? 1 : 0);
}
