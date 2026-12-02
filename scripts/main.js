/* ==========================================================================
   三只猫书屋 · meow-novel
   原生 JS，无依赖。所有偏好都只存在访客本地（localStorage）。
   ========================================================================== */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var root = document.documentElement;
  var body = document.body;

  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      localStorage.setItem(key, value);
    } catch (e) { /* 隐私模式忽略 */ }
    return null;
  }
  function readJSON(key, fallback) {
    try { return JSON.parse(store(key)) || fallback; } catch (e) { return fallback; }
  }
  function writeJSON(key, value) {
    try { store(key, JSON.stringify(value)); } catch (e) { /* ignore */ }
  }
  function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

  /* 界面文案：由模板注入 window.MEOW_I18N，缺省回退中文 */
  var I18N = window.MEOW_I18N || {};
  var FALLBACK = {
    lang: 'zh',
    wordPrefix: '约 ', wordSuffix: ' 字', readTime: '约 {n} 分钟', chapterLabel: '章节',
    resumePrefix: '上次读到', resumeGo: '继续',
    tocEmpty: '没有拿到目录，先回书籍主页看看。',
    shelfRemove: '把《{name}》移出书架', shelfAdd: '加入书架', shelfSaved: '已在书架',
    saveLabel: '收藏', savedLabel: '已收藏', copied: '已复制',
    clearConfirm: '把书架上的书全部拿下来？',
    searchLoading: '正在读取站点订阅源…',
    searchHint: '输入关键词，从 {n} 个章节里捞出来。',
    searchFound: '找到 {n} 个相关章节',
    searchNone: '没有找到，换个关键词试试。',
    searchNoFeed: '没有拿到订阅源，暂时搜不了。可以先去「书籍索引」翻书。'
  };
  function t(key, vars) {
    var out = I18N[key];
    if (typeof out !== 'string' || !out) out = FALLBACK[key] || key;
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        out = out.split('{' + k + '}').join(vars[k]);
      });
    }
    return out;
  }

  /* ---------------------------------------------------------------------
     1. 三只猫配色
     --------------------------------------------------------------------- */
  var CATS = ['orange', 'mint', 'ink'];
  var THEME_COLORS = { orange: '#FFF8E7', mint: '#F7FBF1', ink: '#16130F' };

  function setCat(cat, persist) {
    if (CATS.indexOf(cat) === -1) return;
    root.setAttribute('data-cat', cat);
    $$('.cat-chip').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-cat-btn') === cat);
      btn.setAttribute('aria-pressed', btn.getAttribute('data-cat-btn') === cat ? 'true' : 'false');
    });
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && THEME_COLORS[cat]) meta.setAttribute('content', THEME_COLORS[cat]);
    if (persist) store('meow-cat', cat);
  }

  function initCat() {
    var saved = store('meow-cat');
    setCat(saved && CATS.indexOf(saved) > -1 ? saved : (root.getAttribute('data-cat') || 'orange'), false);
    $$('.cat-chip').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setCat(btn.getAttribute('data-cat-btn'), true);
      });
    });
  }

  /* ---------------------------------------------------------------------
     2. 移动端菜单 / 返回顶部 / 导航高亮
     --------------------------------------------------------------------- */
  function initNav() {
    var toggle = $('#menuToggle');
    var nav = $('#siteNav');
    if (toggle) {
      toggle.addEventListener('click', function () {
        var open = body.classList.toggle('nav-open');
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    }
    if (nav) {
      nav.addEventListener('click', function (e) {
        if (e.target.closest('a')) {
          body.classList.remove('nav-open');
          if (toggle) toggle.setAttribute('aria-expanded', 'false');
        }
      });
    }
    window.addEventListener('resize', function () {
      if (window.innerWidth > 860) {
        body.classList.remove('nav-open');
        if (toggle) toggle.setAttribute('aria-expanded', 'false');
      }
    });

    var path = location.pathname.replace(/index\.html$/, '');
    $$('.nav-link').forEach(function (link) {
      var href = link.getAttribute('href');
      if (!href) return;
      var linkPath = href.replace(location.origin, '').replace(/index\.html$/, '');
      if (linkPath === '/' ? (path === '/' || path === '') : path.indexOf(linkPath) === 0) {
        link.classList.add('is-active');
      }
    });

    var toTop = $('#toTop');
    if (toTop) {
      toTop.addEventListener('click', function () {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      var onScroll = function () {
        toTop.hidden = window.scrollY < 600;
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }
  }

  /* ---------------------------------------------------------------------
     3. 站内搜索（读取站点 RSS / Atom）
     --------------------------------------------------------------------- */
  var feedCache = null;
  var feedFailed = false;

  function loadFeed() {
    if (feedCache) return Promise.resolve(feedCache);
    if (feedFailed) return Promise.resolve([]);
    var urls = ['/atom.xml', '/feed.xml', '/rss.xml', '/index.xml', '/feed'];
    var tryOne = function (i) {
      if (i >= urls.length) return Promise.resolve([]);
      return fetch(urls[i], { credentials: 'omit' })
        .then(function (res) {
          if (!res.ok) throw new Error('http');
          return res.text();
        })
        .then(function (text) {
          var doc = new DOMParser().parseFromString(text, 'text/xml');
          if (doc.querySelector('parsererror')) throw new Error('xml');
          var items = Array.prototype.slice.call(doc.querySelectorAll('entry, item'));
          var entries = items.map(function (item) {
            var linkNode = item.querySelector('link');
            var href = linkNode ? (linkNode.getAttribute('href') || linkNode.textContent || '') : '';
            var dateNode = item.querySelector('updated, published, pubDate');
            return {
              title: (item.querySelector('title') ? item.querySelector('title').textContent : '').trim(),
              link: href.trim(),
              date: dateNode ? dateNode.textContent.trim().slice(0, 10) : ''
            };
          }).filter(function (e) { return e.title && e.link; });
          if (!entries.length) throw new Error('empty');
          feedCache = entries;
          return entries;
        })
        .catch(function () { return tryOne(i + 1); });
    };
    return tryOne(0).then(function (entries) {
      if (!entries.length) feedFailed = true;
      return entries;
    });
  }

  function initSearch() {
    var modal = $('#searchModal');
    if (!modal) return;
    var openBtn = $('#searchToggle');
    var closeBtn = $('#searchClose');
    var input = $('#searchInput');
    var results = $('#searchResults');
    var hint = $('#searchHint');
    var data = [];

    function render(keyword) {
      var kw = keyword.trim();
      results.innerHTML = '';
      if (!kw) {
        hint.textContent = data.length ? t('searchHint', { n: data.length }) : t('searchLoading');
        return;
      }
      if (!data.length) {
        hint.textContent = t('searchNoFeed');
        return;
      }
      var hits = data.filter(function (item) {
        return item.title.toLowerCase().indexOf(kw.toLowerCase()) > -1;
      }).slice(0, 30);
      hint.textContent = hits.length ? t('searchFound', { n: hits.length }) : t('searchNone');
      hits.forEach(function (item) {
        var a = document.createElement('a');
        a.className = 'search-result';
        a.href = item.link;
        var t = document.createElement('span');
        t.className = 'search-result-title';
        t.textContent = item.title;
        var m = document.createElement('span');
        m.className = 'search-result-meta';
        m.textContent = item.date || t('chapterLabel');
        a.appendChild(t);
        a.appendChild(m);
        results.appendChild(a);
      });
    }

    function open() {
      modal.hidden = false;
      body.classList.add('lock');
      setTimeout(function () { input.focus(); }, 30);
      if (!data.length) {
        loadFeed().then(function (entries) {
          data = entries;
          render(input.value);
        });
      }
    }
    function close() {
      modal.hidden = true;
      body.classList.remove('lock');
    }

    if (openBtn) openBtn.addEventListener('click', open);
    if (closeBtn) closeBtn.addEventListener('click', close);
    modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !modal.hidden) close();
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        open();
      }
    });
    if (input) input.addEventListener('input', function () { render(input.value); });

  }

  /* ---------------------------------------------------------------------
     4. 阅读设置（字号 / 行距 / 字体）
     --------------------------------------------------------------------- */
  function initReaderSettings() {
    var reader = $('#chapterBody');
    if (!reader) return;

    var baseStyle = getComputedStyle(root);
    var defaults = {
      size: parseFloat(baseStyle.getPropertyValue('--reader-size-base')) || 18,
      lh: parseFloat(baseStyle.getPropertyValue('--reader-lh-base')) || 1.9,
      font: 'serif'
    };
    var saved = readJSON('meow-reader', {});
    var conf = {
      size: clamp(parseFloat(saved.size) || defaults.size, 14, 30),
      lh: parseFloat(saved.lh) || defaults.lh,
      font: saved.font || defaults.font
    };

    function apply() {
      reader.style.fontSize = conf.size.toFixed(1) + 'px';
      reader.style.lineHeight = conf.lh;
      root.setAttribute('data-reader-font', conf.font);
      $$('[data-lh]').forEach(function (b) {
        b.classList.toggle('is-active', parseFloat(b.getAttribute('data-lh')) === conf.lh);
      });
      $$('[data-font-family]').forEach(function (b) {
        b.classList.toggle('is-active', b.getAttribute('data-font-family') === conf.font);
      });
      writeJSON('meow-reader', conf);
    }

    $$('[data-font-step]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        conf.size = clamp(conf.size + parseFloat(btn.getAttribute('data-font-step')), 14, 30);
        apply();
      });
    });
    $$('[data-lh]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        conf.lh = parseFloat(btn.getAttribute('data-lh'));
        apply();
      });
    });
    $$('[data-font-family]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        conf.font = btn.getAttribute('data-font-family');
        apply();
      });
    });

    apply();
    updateWordCount();
  }

  function updateWordCount() {
    var reader = $('#chapterBody');
    var target = $('#wordCount');
    if (!reader || !target || body.getAttribute('data-words') !== 'on') return;
    var text = (reader.innerText || '').replace(/\s+/g, '');
    var count = text.length;
    target.textContent = t('wordPrefix') + count.toLocaleString(I18N.lang === 'en' ? 'en-US' : 'zh-CN') + t('wordSuffix');
    var time = $('#readTime');
    if (time) time.textContent = t('readTime', { n: Math.max(1, Math.round(count / 400)) });
  }

  /* ---------------------------------------------------------------------
     5. 阅读进度条 + 进度记忆
     --------------------------------------------------------------------- */
  function initProgress() {
    if (!body.classList.contains('is-post')) return;
    var article = $('#chapter');
    var fill = $('#readProgressFill');
    if (!article || !fill) return;

    function metrics() {
      var top = article.offsetTop;
      var height = article.offsetHeight;
      var viewH = window.innerHeight;
      var start = top;
      var end = top + height - viewH * 0.75;
      var total = Math.max(1, end - start);
      return { start: start, total: total, end: end };
    }

    function onScroll() {
      var m = metrics();
      var p = clamp((window.scrollY - m.start) / m.total, 0, 1);
      fill.style.width = (p * 100).toFixed(1) + '%';
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    onScroll();

    if (body.getAttribute('data-remember') !== 'on') return;

    var path = location.pathname;
    var store_ = readJSON('meow-progress', {});
    var toast = $('#resumeToast');
    var percentEl = $('#resumePercent');
    var saved = store_[path];

    if (saved && saved.p > 0.06 && saved.p < 0.96) {
      if (toast && percentEl) {
        percentEl.textContent = Math.round(saved.p * 100) + '%';
        toast.hidden = false;
        var go = $('#resumeGo');
        var close = $('#resumeClose');
        if (go) go.addEventListener('click', function () {
          var m = metrics();
          window.scrollTo({ top: m.start + m.total * saved.p, behavior: 'smooth' });
          toast.hidden = true;
        });
        if (close) close.addEventListener('click', function () { toast.hidden = true; });
        setTimeout(function () { if (!toast.hidden) toast.hidden = true; }, 12000);
      }
    }

    var tick = null;
    window.addEventListener('scroll', function () {
      if (tick) return;
      tick = setTimeout(function () {
        tick = null;
        var m = metrics();
        var p = clamp((window.scrollY - m.start) / m.total, 0, 1);
        var map = readJSON('meow-progress', {});
        map[path] = { p: p, t: Date.now() };
        var keys = Object.keys(map);
        if (keys.length > 120) {
          keys.sort(function (a, b) { return (map[a].t || 0) - (map[b].t || 0); });
          keys.slice(0, keys.length - 100).forEach(function (k) { delete map[k]; });
        }
        writeJSON('meow-progress', map);
      }, 700);
    }, { passive: true });
  }

  /* ---------------------------------------------------------------------
     6. 章节目录 / 上一章下一章 / 键盘翻章
     --------------------------------------------------------------------- */
  function initBookNav() {
    if (!body.classList.contains('is-post')) return;
    var article = $('#chapter');
    if (!article) return;

    var bookLink = article.getAttribute('data-book-link') || '';
    var bookName = article.getAttribute('data-book-name') || '';
    var drawer = $('#tocDrawer');
    var mask = $('#tocMask');
    var list = $('#tocList');
    var tocName = $('#tocBookName');
    var prevBtn = $('#prevChapter');
    var nextBtn = $('#nextChapter');
    var dockPrev = $('#dockPrev');
    var dockNext = $('#dockNext');
    var endNext = $('#endNext');
    var chapters = [];

    if (tocName && bookName) tocName.textContent = '《' + bookName + '》';
    var backBook = $('#tocBackBook');
    if (backBook && bookLink) backBook.href = bookLink;

    function normalize(path) {
      return decodeURI(path).replace(/\/index\.html$/, '/').replace(/\/$/, '');
    }

    function setLink(el, item, labelFallback) {
      if (!el) return;
      var titleEl = el.querySelector('.nav-card-title');
      if (item) {
        el.href = item.href;
        el.hidden = false;
        el.classList.remove('is-disabled');
        if (titleEl) titleEl.textContent = item.title;
      } else {
        el.hidden = true;
        el.classList.add('is-disabled');
        if (titleEl && labelFallback) titleEl.textContent = labelFallback;
      }
    }

    function applyChapters(items) {
      chapters = items;
      var here = normalize(location.pathname);
      var idx = -1;
      items.forEach(function (item, i) {
        if (normalize(item.href) === here) idx = i;
      });

      var prev = idx > -1 ? items[idx + 1] : null;   // 更早的一章
      var next = idx > -1 ? items[idx - 1] : null;   // 更新的一章

      setLink(prevBtn, prev, t('firstChapter'));
      setLink(nextBtn, next, t('latestChapter'));
      if (dockPrev) {
        dockPrev.href = prev ? prev.href : bookLink || '/';
        dockPrev.classList.toggle('is-disabled', !prev);
      }
      if (dockNext) {
        dockNext.href = next ? next.href : bookLink || '/';
        dockNext.classList.toggle('is-disabled', !next);
      }
      if (endNext) {
        endNext.href = next ? next.href : bookLink || '/';
        var span = endNext.lastChild;
        if (span && span.nodeType === 3) { /* keep */ }
        if (!next) {
          endNext.innerHTML = '<svg class="icon"><use href="#i-book"></use></svg>' + t('backToBook');
        }
      }

      renderToc(items, idx);

      var kb = body.getAttribute('data-keyboard') === 'on';
      if (kb) {
        document.addEventListener('keydown', function (e) {
          var tag = (e.target.tagName || '').toLowerCase();
          if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
          if (e.metaKey || e.ctrlKey || e.altKey) return;
          if (e.key === 'ArrowLeft' && prev) location.href = prev.href;
          if (e.key === 'ArrowRight' && next) location.href = next.href;
        });
      }
    }

    function renderToc(items, currentIdx) {
      if (!list) return;
      list.innerHTML = '';
      if (!items.length) {
        var empty = document.createElement('li');
        empty.className = 'search-empty';
        empty.textContent = t('tocEmpty');
        list.appendChild(empty);
        return;
      }
      items.forEach(function (item, i) {
        var li = document.createElement('li');
        var a = document.createElement('a');
        a.className = 'toc-link' + (i === currentIdx ? ' is-current' : '');
        a.href = item.href;
        var num = document.createElement('span');
        num.className = 'toc-num';
        num.textContent = String(items.length - i);
        var title = document.createElement('span');
        title.textContent = item.title;
        a.appendChild(num);
        a.appendChild(title);
        li.appendChild(a);
        list.appendChild(li);
      });
      var current = list.querySelector('.is-current');
      if (current) setTimeout(function () {
        current.scrollIntoView({ block: 'center' });
      }, 200);
    }

    function openToc() {
      if (!drawer) return;
      drawer.classList.add('is-open');
      drawer.setAttribute('aria-hidden', 'false');
      if (mask) mask.hidden = false;
      body.classList.add('lock');
    }
    function closeToc() {
      if (!drawer) return;
      drawer.classList.remove('is-open');
      drawer.setAttribute('aria-hidden', 'true');
      if (mask) mask.hidden = true;
      body.classList.remove('lock');
    }

    ['#tocBtn', '#dockToc', '#endToc', '#tocBackBook'].forEach(function (sel) {
      var el = $(sel);
      if (!el) return;
      el.addEventListener('click', function (e) {
        if (sel === '#tocBackBook') return; // 交给链接跳转
        if (sel === '#endToc') {
          e.preventDefault();
          openToc();
          return;
        }
        openToc();
      });
    });
    [$('#tocClose'), mask].forEach(function (el) {
      if (el) el.addEventListener('click', closeToc);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeToc();
    });

    var filter = $('#tocFilter');
    if (filter) {
      filter.addEventListener('input', function () {
        var kw = filter.value.trim().toLowerCase();
        $$('.toc-link', list).forEach(function (a) {
          a.parentNode.hidden = kw && a.textContent.toLowerCase().indexOf(kw) === -1;
        });
      });
    }

    if (!bookLink) {
      renderToc([], -1);
      return;
    }

    fetch(bookLink, { credentials: 'same-origin' })
      .then(function (res) {
        if (!res.ok) throw new Error('http');
        return res.text();
      })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var nodes = $$('#chapterList .chapter-item a, .chapter-list .chapter-item a', doc);
        var origin = location.origin;
        var items = nodes.map(function (a) {
          var href = a.getAttribute('href') || '';
          var abs;
          try { abs = new URL(href, origin + bookLink).pathname; } catch (e) { abs = href; }
          var titleEl = a.querySelector('.ch-title');
          return {
            href: abs,
            title: (titleEl ? titleEl.textContent : a.textContent || '').replace(/\s+/g, ' ').trim()
          };
        }).filter(function (item) { return item.href; });
        applyChapters(items);
      })
      .catch(function () { applyChapters([]); });
  }

  /* ---------------------------------------------------------------------
     7. 我的书架
     --------------------------------------------------------------------- */
  var SHELF_KEY = 'meow-shelf';

  function getShelf() {
    var list = readJSON(SHELF_KEY, []);
    return Array.isArray(list) ? list : [];
  }

  function inShelf(link) {
    return getShelf().some(function (b) { return b.link === link; });
  }

  function toggleShelf(name, link) {
    var list = getShelf();
    var idx = -1;
    list.forEach(function (b, i) { if (b.link === link) idx = i; });
    if (idx > -1) list.splice(idx, 1);
    else list.unshift({ name: name, link: link, t: Date.now() });
    writeJSON(SHELF_KEY, list);
    renderShelf();
    syncShelfButtons();
    return idx === -1;
  }

  function renderShelf() {
    var strip = $('#myShelf');
    var grid = $('#shelfGrid');
    if (!strip || !grid) return;
    var list = getShelf();
    strip.hidden = list.length === 0;
    grid.innerHTML = '';
    list.forEach(function (book) {
      var card = document.createElement('a');
      card.className = 'shelf-card';
      card.href = book.link;
      var dot = document.createElement('span');
      dot.className = 'shelf-card-dot';
      var name = document.createElement('span');
      name.className = 'shelf-card-name';
      name.textContent = book.name;
      var del = document.createElement('button');
      del.className = 'shelf-card-del';
      del.type = 'button';
      del.setAttribute('aria-label', t('shelfRemove', { name: book.name }));
      del.innerHTML = '<svg class="icon"><use href="#i-close"></use></svg>';
      del.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        toggleShelf(book.name, book.link);
      });
      card.appendChild(dot);
      card.appendChild(name);
      card.appendChild(del);
      grid.appendChild(card);
    });
  }

  function syncShelfButtons() {
    var bookBtn = $('#bookShelfBtn');
    if (bookBtn) {
      var link = bookBtn.getAttribute('data-book-link');
      var saved = inShelf(link);
      bookBtn.classList.toggle('is-saved', saved);
      var span = bookBtn.querySelector('span');
      if (span) span.textContent = saved ? t('shelfSaved') : t('shelfAdd');
    }
    var chapterBtn = $('#shelfBtn');
    if (chapterBtn) {
      var article = $('#chapter');
      var bookLink = article ? article.getAttribute('data-book-link') : '';
      var saved2 = bookLink ? inShelf(bookLink) : false;
      chapterBtn.classList.toggle('is-saved', saved2);
      var label = chapterBtn.querySelector('span');
      if (label) label.textContent = saved2 ? t('savedLabel') : t('saveLabel');
    }
  }

  function initShelf() {
    if (body.getAttribute('data-shelf') !== 'on') return;
    renderShelf();
    syncShelfButtons();

    var bookBtn = $('#bookShelfBtn');
    if (bookBtn) {
      bookBtn.addEventListener('click', function () {
        var saved = toggleShelf(bookBtn.getAttribute('data-book-name'), bookBtn.getAttribute('data-book-link'));
        if (saved) {
          bookBtn.classList.add('is-saved');
          var span = bookBtn.querySelector('span');
          if (span) span.textContent = t('shelfSaved');
        }
      });
    }

    var chapterBtn = $('#shelfBtn');
    if (chapterBtn) {
      chapterBtn.addEventListener('click', function () {
        var article = $('#chapter');
        if (!article || !article.getAttribute('data-book-link')) return;
        toggleShelf(article.getAttribute('data-book-name'), article.getAttribute('data-book-link'));
      });
    }

    var clear = $('#clearShelf');
    if (clear) {
      clear.addEventListener('click', function () {
        if (window.confirm(t('clearConfirm'))) {
          writeJSON(SHELF_KEY, []);
          renderShelf();
          syncShelfButtons();
        }
      });
    }
  }

  /* ---------------------------------------------------------------------
     8. 列表页筛选 / 排序
     --------------------------------------------------------------------- */
  function initChapterFilter() {
    var input = $('#chapterFilter');
    if (!input) return;
    var items = $$('.chapter-item');
    var empty = $('#catalogEmpty');
    input.addEventListener('input', function () {
      var kw = input.value.trim().toLowerCase();
      var shown = 0;
      items.forEach(function (item) {
        var title = (item.getAttribute('data-title') || '').toLowerCase();
        var hit = !kw || title.indexOf(kw) > -1;
        item.hidden = !hit;
        if (hit) shown++;
      });
      if (empty) empty.hidden = shown !== 0;
    });
  }

  function initTagTools() {
    var grid = $('#tagGrid');
    if (!grid) return;
    var input = $('#tagFilter');
    var sort = $('#tagSort');
    var empty = $('#tagEmpty');
    var count = $('#tagCount');
    var cards = $$('.book-card', grid);

    function apply() {
      var kw = input ? input.value.trim().toLowerCase() : '';
      var mode = sort ? sort.value : 'default';
      var visible = [];

      cards.forEach(function (card) {
        var name = (card.getAttribute('data-name') || '').toLowerCase();
        var hit = !kw || name.indexOf(kw) > -1;
        card.hidden = !hit;
        if (hit) visible.push(card);
      });

      if (mode !== 'default') {
        visible.sort(function (a, b) {
          if (mode === 'count-desc' || mode === 'count-asc') {
            var d = parseInt(a.getAttribute('data-count'), 10) - parseInt(b.getAttribute('data-count'), 10);
            return mode === 'count-desc' ? -d : d;
          }
          return (a.getAttribute('data-name') || '').localeCompare(b.getAttribute('data-name') || '', 'zh-CN');
        });
        visible.forEach(function (card) { grid.appendChild(card); });
      } else {
        cards.forEach(function (card) { grid.appendChild(card); });
      }

      if (empty) empty.hidden = visible.length !== 0;
      if (count) count.textContent = t('bookCount', { n: visible.length });
    }

    if (input) input.addEventListener('input', apply);
    if (sort) sort.addEventListener('change', apply);
  }

  /* ---------------------------------------------------------------------
     9. 归档按年份分组
     --------------------------------------------------------------------- */
  function initArchive() {
    var list = $('#archiveList');
    if (!list) return;
    var items = $$('.archive-item', list);
    var lastYear = '';
    items.forEach(function (item) {
      var date = item.getAttribute('data-date') || '';
      var year = date.slice(0, 4);
      if (year && year !== lastYear) {
        lastYear = year;
        var li = document.createElement('li');
        li.className = 'archive-year';
        li.textContent = year;
        list.insertBefore(li, item);
      }
    });
  }

  /* ---------------------------------------------------------------------
     10. 书籍页小修
     --------------------------------------------------------------------- */
  function initBookPage() {
    var desc = $('.book-hero-desc');
    if (!desc) return;
    var intro = desc.querySelector('.prose-clamp');
    var fallback = $('#bookFallback');
    if (intro && fallback) fallback.hidden = true;
    if (intro && !intro.textContent.trim() && fallback) {
      intro.hidden = true;
      fallback.hidden = false;
    }
  }

  /* ---------------------------------------------------------------------
     11. 分享
     --------------------------------------------------------------------- */
  function initShare() {
    var btn = $('#shareBtn');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var data = { title: document.title, url: location.href };
      if (navigator.share) {
        navigator.share(data).catch(function () {});
        return;
      }
      var done = function () {
        var label = btn.querySelector('span');
        if (!label) return;
        var old = label.textContent;
        label.textContent = t('copied');
        setTimeout(function () { label.textContent = old; }, 1600);
      };
      if (navigator.clipboard) {
        navigator.clipboard.writeText(location.href).then(done).catch(function () {});
      } else {
        var input = document.createElement('input');
        input.value = location.href;
        document.body.appendChild(input);
        input.select();
        try { document.execCommand('copy'); done(); } catch (e) {}
        document.body.removeChild(input);
      }
    });
  }

  /* ---------------------------------------------------------------------
     启动
     --------------------------------------------------------------------- */
  function boot() {
    initCat();
    initNav();
    initSearch();
    initReaderSettings();
    initProgress();
    initBookNav();
    initShelf();
    initChapterFilter();
    initTagTools();
    initArchive();
    initBookPage();
    initShare();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
