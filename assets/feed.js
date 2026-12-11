// 一覧の動き。JS が無い環境やクローラーは、普通のリンク（分類・次のページ）をたどって全ページに行ける。
// 1. 無限スクロール: 次のページを先に取っておき、画面 3 つ分手前で足す。失敗したらやり直す
// 2. 続きから: 商品ページから戻ったら、見ていた写真の位置から再開する
// 3. 分類の移動: スマホは左右のスワイプ（指に付いてくる）、タップでも読み込み直さずに切り替わる
(function () {
  var G = window.goodnorm, nav = document.querySelector('.cats');
  var get = function (k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch (e) { return null; } };
  var set = function (k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  var key = function (li) { return li.querySelector('a.ph').getAttribute('href'); };
  var tabs = Array.from(nav.querySelectorAll('a'));
  var plain = function (ev) { return !ev.defaultPrevented && !ev.button && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey; };

  function center(i, smooth) { // 選ばれている分類を見える位置に
    var a = tabs[i]; if (!a) return;
    nav.scrollTo({ left: a.offsetLeft - nav.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2, behavior: smooth ? 'smooth' : 'auto' });
  }
  var here = tabs.findIndex(function (a) { return a.getAttribute('aria-current'); });
  center(here);

  if (!document.querySelector('[data-feed]')) { // 商品ページなど: ロゴや分類から一覧に戻る時も、続きから
    document.addEventListener('click', function (ev) {
      var a = ev.target.closest('.top a');
      if (a && a.pathname === get('feed:last')) set('feed:resume', a.pathname);
    });
    return;
  }

  function load(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw r.status; return r.text(); })
      .then(function (t) { return new DOMParser().parseFromString(t, 'text/html'); });
  }

  // ---- 1. 無限スクロール（分類ごとに 1 つ）
  var feeds = {}, active;
  function Feed(main, path, title) {
    var f = this;
    f.main = main; f.path = path; f.title = title; f.y = 0;
    f.ul = main.querySelector('[data-feed]'); f.pager = main.querySelector('.pager'); f.more = main.querySelector('[data-next]');
    f.added = []; f.have = {}; f.fails = 0;
    Array.from(f.ul.children).forEach(function (li) { f.have[key(li)] = 1; });
    f.pager.addEventListener('click', function (ev) {
      if (ev.target.closest('[data-next]') && plain(ev)) { ev.preventDefault(); f.fails = 0; f.step(); }
    });
  }
  // 一度に 24 点足すとスクロールが引っかかるので、4 点ずつ足す。now = まとめて足す（戻った時）
  Feed.prototype.append = function (doc, url, now) {
    var f = this, lis = Array.from(doc.querySelectorAll('[data-feed] > li')).filter(function (li) {
      var fresh = !f.have[key(li)]; // サイトの更新と重なった時の重複を防ぐ
      f.have[key(li)] = 1;
      return fresh;
    });
    function some() {
      var frag = document.createDocumentFragment();
      lis.splice(0, now ? lis.length : 4).forEach(function (li) {
        var img = li.querySelector('img');
        img.decoding = 'async'; if (now) img.loading = 'lazy';
        frag.appendChild(document.adoptNode(li));
      });
      f.ul.appendChild(frag);
      G.place(f.ul);
      if (lis.length) return new Promise(function (ok) { setTimeout(ok, 32); }).then(some);
      f.added.push(url);
      var next = doc.querySelector('[data-next]');
      if (next) f.more.href = next.getAttribute('href'); else { f.more.remove(); f.more = null; }
    }
    return some();
  };
  Feed.prototype.prefetch = function () {
    if (!this.more) return;
    if (!this.ready || this.ready.url !== this.more.href) { this.ready = { url: this.more.href, p: load(this.more.href) }; this.ready.p.catch(function () {}); }
    return this.ready;
  };
  Feed.prototype.step = function () {
    var f = this;
    if (f !== active || f.busy || !f.more || f.more.getBoundingClientRect().top > innerHeight * 4) return;
    var r = f.prefetch(); f.busy = true;
    r.p.then(function (doc) {
      return f.append(doc, r.url);
    }).then(function () {
      f.busy = false; f.ready = null; f.fails = 0;
      if (f === active) { f.prefetch(); requestAnimationFrame(function () { f.step(); }); }
    }, function () {
      f.busy = false; f.ready = null;
      if (++f.fails <= 4) setTimeout(function () { f.step(); }, 500 * Math.pow(2, f.fails));
    });
  };
  function step() { if (!restoring) active.step(); }

  // ---- 2. 続きから
  var restoring = false;
  function save() {
    if (restoring) return;
    var a = G.anchor();
    set('feed:' + active.path, { y: scrollY, id: a && key(a.li), top: a && a.top, urls: active.added });
    set('feed:last', active.path);
  }
  addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', function () { if (document.hidden) save(); });
  document.addEventListener('click', function (ev) { if (ev.target.closest('[data-feed]')) save(); });

  active = feeds[here] = new Feed(document.querySelector('.feedpage'), location.pathname, document.title);
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  var entry = performance.getEntriesByType('navigation')[0], s = get('feed:' + active.path);
  var back = (entry && entry.type !== 'navigate') || get('feed:resume') === active.path;
  try { sessionStorage.removeItem('feed:resume'); } catch (e) {}

  function start() {
    restoring = false;
    active.prefetch();
    addEventListener('scroll', step, { passive: true });
    addEventListener('resize', step);
    addEventListener('online', function () { active.fails = 0; step(); });
    step();
    (window.requestIdleCallback || function (fn) { setTimeout(fn, 600); })(around);
  }
  if (!back || !s || !s.y) start();
  else {
    restoring = true;
    active.main.style.minHeight = s.y + innerHeight + 'px';
    scrollTo(0, s.y);
    var moved = false, stop = function () { moved = true; };
    addEventListener('wheel', stop, { passive: true, once: true }); addEventListener('touchmove', stop, { passive: true, once: true });
    Promise.all(s.urls.map(function (u) { return load(u).catch(function () { return null; }); })).then(function (docs) {
      var f = feeds[here];
      for (var i = 0; i < docs.length && docs[i] && f.more; i++) f.append(docs[i], s.urls[i], true);
      f.main.style.minHeight = '';
      var a = s.id && f.ul.querySelector('a.ph[href="' + s.id + '"]');
      if (!moved) { if (a) scrollBy(0, a.closest('li').getBoundingClientRect().top - s.top); else scrollTo(0, s.y); }
      start();
    });
  }

  // ---- 3. 分類の移動
  if (here < 0) return;
  var cur = here, pending = {}, pane = null, sliding = false, calm = matchMedia('(prefers-reduced-motion: reduce)');
  function feed(i) { // 分類 i の一覧（まだなら取りに行く）
    if (feeds[i]) return Promise.resolve(feeds[i]);
    if (!pending[i]) {
      pending[i] = load(tabs[i].href).then(function (doc) {
        var m = document.adoptNode(doc.querySelector('.feedpage'));
        m.querySelectorAll('img').forEach(function (img, k) { img.decoding = 'async'; if (k > 7) img.loading = 'lazy'; });
        return (feeds[i] = new Feed(m, tabs[i].pathname, doc.title));
      });
      pending[i].catch(function () { delete pending[i]; });
    }
    return pending[i];
  }
  function around() { // 両隣を先に読んでおく
    var c = navigator.connection;
    if (here < 0 || (c && c.saveData)) return;
    [cur + 1, cur - 1].forEach(function (i) { if (tabs[i]) feed(i).catch(function () {}); });
  }
  function mark(i) {
    tabs.forEach(function (a, k) { if (k === i) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    center(i, !calm.matches);
  }
  // 隣の一覧を、その分類で見ていた位置のまま横に置く
  function open(i, dir) {
    close();
    var f = feeds[i], el = document.createElement('div');
    el.className = 'pane';
    el.style.top = active.main.offsetTop + scrollY - (f ? f.y : 0) + 'px';
    el.style.minHeight = innerHeight + (f ? f.y : 0) + 'px';
    pane = { i: i, dir: dir, el: el };
    active.main.after(el);
    move(0);
    var fill = function (f) { if (pane && pane.el === el) { el.appendChild(f.main); G.place(f.ul); } };
    if (f) fill(f); else feed(i).then(fill, function () {});
  }
  function close() {
    if (!pane) return;
    pane.el.remove(); pane = null;
  }
  function move(dx) {
    active.main.style.transform = dx ? 'translate3d(' + dx + 'px,0,0)' : '';
    if (pane) pane.el.style.transform = 'translate3d(' + (dx + pane.dir * innerWidth) + 'px,0,0)';
  }
  function slide(to, ms) { // to まで滑らせる
    var els = [active.main].concat(pane ? pane.el : []);
    if (calm.matches) ms = 0;
    void active.main.offsetWidth;
    els.forEach(function (el) { el.style.transition = ms ? 'transform ' + ms + 'ms cubic-bezier(.22,.8,.3,1)' : ''; });
    move(to || 0.01);
    return new Promise(function (ok) { setTimeout(function () { els.forEach(function (el) { el.style.transition = ''; }); ok(); }, ms); });
  }
  function commit(i, how) {
    var f = feeds[i], old = active;
    save();
    old.y = scrollY; move(0);
    old.main.replaceWith(f.main); close();
    f.main.style.transform = '';
    G.place(f.ul);
    active = f; cur = i;
    scrollTo(0, f.y);
    document.title = f.title;
    if (how) history[how + 'State'](null, '', f.path);
    f.fails = 0; f.prefetch(); step(); around();
  }
  function go(i, how) { // 分類 i へ。how = push（タップ） / replace（スワイプ） / なし（戻る）
    if (sliding || i === cur) return;
    sliding = true; mark(i);
    var dir = i > cur ? 1 : -1, phone = innerWidth < 760;
    feed(i).then(function () {
      if (!phone) return;
      if (!pane || pane.i !== i) open(i, dir);
      return slide(-dir * innerWidth, 260);
    }).then(function () { commit(i, how); sliding = false; }, function () { location.href = tabs[i].href; });
  }

  document.querySelector('.top').addEventListener('click', function (ev) {
    var a = ev.target.closest('a');
    if (!a || !plain(ev)) return;
    var i = tabs.findIndex(function (t) { return t.pathname === a.pathname; });
    if (i < 0) return;
    ev.preventDefault();
    if (i === cur) scrollTo({ top: 0, behavior: calm.matches || scrollY > innerHeight * 6 ? 'auto' : 'smooth' });
    else go(i, 'push');
  });
  addEventListener('popstate', function () {
    var i = tabs.findIndex(function (t) { return t.pathname === location.pathname; });
    if (i < 0 || sliding) location.reload(); else go(i);
  });

  // スワイプ。縦のスクロールはブラウザーに任せ、横だけ受け取る（touch-action: pan-y）
  var g = null, ended = 0;
  document.addEventListener('pointerdown', function (ev) {
    g = null;
    if (ev.pointerType !== 'touch' || !ev.isPrimary || sliding || restoring || !ev.target.closest('.feedpage')) return;
    if (ev.clientX < 24 || ev.clientX > innerWidth - 24) return; // 画面の端は「戻る」操作
    g = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, lx: ev.clientX, lt: ev.timeStamp, v: 0, on: false };
  });
  document.addEventListener('pointermove', function (ev) {
    if (!g || ev.pointerId !== g.id) return;
    var dx = ev.clientX - g.x, dy = ev.clientY - g.y;
    if (!g.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { g = null; return; }
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      g.on = true; g.x = ev.clientX; dx = 0;
    }
    var dt = ev.timeStamp - g.lt;
    if (dt > 0) { g.v = .6 * (ev.clientX - g.lx) / dt + .4 * g.v; g.lx = ev.clientX; g.lt = ev.timeStamp; }
    var dir = dx < 0 ? 1 : -1, i = cur + dir;
    if (!dx) return;
    if (!tabs[i]) { close(); move(dx * .25); return; } // 端は軽く引っ張れるだけ
    if (!pane || pane.i !== i) open(i, dir);
    move(dx);
    g.dx = dx;
  });
  function release(ev) {
    if (!g || ev.pointerId !== g.id) return;
    var d = g; g = null;
    if (!d.on) return;
    ended = Date.now();
    var dx = ev.clientX - d.x, fresh = ev.timeStamp - d.lt < 80, v = fresh ? d.v : 0;
    if (ev.type === 'pointercancel') dx = d.dx || 0;
    var flick = Math.abs(v) > .35 && Math.abs(dx) > 24;
    var ok = pane && Math.sign(dx) === -pane.dir && (flick ? Math.sign(v) === -pane.dir : Math.abs(dx) > innerWidth * .35);
    if (ok) go(pane.i, 'replace');
    else { sliding = true; slide(0, 220).then(function () { close(); active.main.style.transform = ''; sliding = false; step(); }); }
  }
  document.addEventListener('pointerup', release);
  document.addEventListener('pointercancel', release);
  document.addEventListener('click', function (ev) { // スワイプの終わりを、商品を押したことにしない
    if (Date.now() - ended < 400) { ev.preventDefault(); ev.stopPropagation(); }
  }, true);
})();
