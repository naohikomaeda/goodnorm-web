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

  if (!document.querySelector('[data-feed]')) { // 商品ページなど: 分類から一覧に戻る時も、続きから（ロゴはトップの先頭へ）
    document.addEventListener('click', function (ev) {
      var a = ev.target.closest('.cats a');
      if (a && a.pathname === get('feed:last')) set('feed:resume', a.pathname);
    });
    if (here >= 0) pageSwipe(document.querySelector('main')); // 特集のように、分類の並びにあるが一覧ではないページ
    return;
  }

  function sideways(el, top) { // el から top までに、横にスクロールできる箱があるか
    for (; el && el !== top && el.nodeType === 1; el = el.parentElement) {
      var o = getComputedStyle(el).overflowX;
      if ((o === 'auto' || o === 'scroll') && el.scrollWidth > el.clientWidth + 1) return true;
    }
    return false;
  }

  // 一覧でない分類のページ（特集）: 横スワイプで隣の分類へ。指に付いてきて、越えたら読み込んで移る
  function pageSwipe(m) {
    if (!m) return;
    var n = tabs.length, s = null, calm2 = matchMedia('(prefers-reduced-motion: reduce)');
    var nbr = function (d) { return n < 3 ? here + d : (here + d + n) % n; };
    function put(px, ms) {
      m.style.transition = ms ? 'transform ' + ms + 'ms cubic-bezier(.2,.75,.25,1)' : '';
      m.style.transform = px ? 'translate3d(' + px + 'px,0,0)' : '';
    }
    document.addEventListener('pointerdown', function (ev) {
      s = null;
      if (ev.pointerType !== 'touch' || !ev.isPrimary || innerWidth >= 760 || ev.clientX < 20 || ev.clientX > innerWidth - 20) return;
      if (sideways(ev.target, m)) return; // 商品写真など、横にめくれる物の上では、その物をめくる
      s = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, on: false, px: 0, t: ev.timeStamp };
    }, { passive: true });
    document.addEventListener('pointermove', function (ev) {
      if (!s || ev.pointerId !== s.id) return;
      var dx = ev.clientX - s.x, dy = ev.clientY - s.y;
      if (!s.on) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { s = null; return; }
        if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy) * 1.1) return;
        s.on = true; s.x = ev.clientX; s.t = ev.timeStamp; dx = 0;
      }
      s.px = dx; put(dx);
    }, { passive: true });
    function up(ev) {
      if (!s || ev.pointerId !== s.id) return;
      var d = s; s = null;
      if (!d.on) return;
      var v = d.px / Math.max(1, ev.timeStamp - d.t), i = nbr(d.px < 0 ? 1 : -1);
      if (tabs[i] && (Math.abs(d.px) > innerWidth * .3 || (Math.abs(v) > .25 && Math.abs(d.px) > 14))) {
        put((d.px < 0 ? -1 : 1) * innerWidth, calm2.matches ? 0 : 220);
        tabs.forEach(function (a, k) { if (k === i) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
        setTimeout(function () { location.href = tabs[i].href; }, calm2.matches ? 0 : 200);
      } else put(0, 220);
    }
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
    addEventListener('pageshow', function (ev) { if (ev.persisted) put(0); }); // 戻ってきた時は元の位置に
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
    f.ul = main.querySelector('[data-feed]'); G.mix(main); f.rest = f.ul._rest; f.pager = main.querySelector('.pager'); f.more = main.querySelector('[data-next]');
    f.added = []; f.have = {}; f.fails = 0;
    Array.from(f.ul.children).forEach(function (li) { f.have[key(li)] = 1; });
    f.pager.addEventListener('click', function (ev) {
      if (ev.target.closest('[data-next]') && plain(ev)) { ev.preventDefault(); f.fails = 0; f.step(); }
    });
  }
  // 一度に 24 点足すとスクロールが引っかかるので、4 点ずつ足す。now = まとめて足す（戻った時）
  Feed.prototype.append = function (doc, url, now) {
    var f = this, next = doc.querySelector('[data-next]');
    return f.add(Array.from(doc.querySelectorAll('[data-feed] > li')).filter(function (li) {
      var fresh = !f.have[key(li)]; // サイトの更新と重なった時の重複を防ぐ
      f.have[key(li)] = 1;
      return fresh;
    }), now, function () {
      f.added.push(url);
      if (next) f.more.href = next.getAttribute('href'); else f.end();
    });
  };
  Feed.prototype.take = function (n, now) { // 混ぜてある残り（layout.js の mix）から n 点
    var f = this;
    return f.add(f.rest.splice(0, n), now, function () { if (!f.rest.length) f.end(); });
  };
  Feed.prototype.end = function () { if (this.more) this.more.remove(); this.more = null; };
  Feed.prototype.add = function (lis, now, done) {
    var f = this;
    function some() {
      var frag = document.createDocumentFragment();
      lis.splice(0, now ? lis.length : 4).forEach(function (li) {
        var img = li.querySelector('img');
        img.decoding = 'async'; img.loading = now ? 'lazy' : 'eager';
        frag.appendChild(document.adoptNode(li));
      });
      f.ul.appendChild(frag);
      G.place(f.ul);
      if (lis.length) return new Promise(function (ok) { setTimeout(ok, 32); }).then(some);
      done();
    }
    return some();
  };
  Feed.prototype.prefetch = function () {
    if (!this.more || this.rest) return;
    if (!this.ready || this.ready.url !== this.more.href) { this.ready = { url: this.more.href, p: load(this.more.href) }; this.ready.p.catch(function () {}); }
    return this.ready;
  };
  Feed.prototype.step = function () {
    var f = this;
    if (f !== active || f.busy || !f.more || f.more.getBoundingClientRect().top > innerHeight * 4) return;
    var r = f.prefetch(); f.busy = true;
    (r ? r.p.then(function (doc) { return f.append(doc, r.url); }) : Promise.resolve(f.take(24))).then(function () {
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
    set('feed:' + active.path, { y: scrollY, id: a && key(a.li), top: a && a.top, urls: active.added, n: active.ul.children.length, visit: G.visit });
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
  if (!back || !s || !s.y || s.visit !== G.visit) start();
  else {
    restoring = true;
    active.main.style.minHeight = s.y + innerHeight + 'px';
    scrollTo(0, s.y);
    var moved = false, stop = function () { moved = true; };
    addEventListener('wheel', stop, { passive: true, once: true }); addEventListener('touchmove', stop, { passive: true, once: true });
    Promise.all(s.urls.map(function (u) { return load(u).catch(function () { return null; }); })).then(function (docs) {
      var f = feeds[here];
      if (f.rest && f.more && s.n > f.ul.children.length) f.take(s.n - f.ul.children.length, true);
      else for (var i = 0; i < docs.length && docs[i] && f.more; i++) f.append(docs[i], s.urls[i], true);
      f.main.style.minHeight = '';
      var a = s.id && f.ul.querySelector('a.ph[href="' + s.id + '"]');
      if (!moved) { if (a) scrollBy(0, a.closest('li').getBoundingClientRect().top - s.top); else scrollTo(0, s.y); }
      start();
    });
  }

  // ---- 3. 分類の移動
  // 両隣の一覧を、画面の左右の外に先に描いておく（.off = 画面と同じ大きさの箱）。
  // スワイプ中は横にずらすだけ。終わりは「箱」と「本文」の役を入れ替えるだけで、組み立て直さない。
  if (here < 0) return;
  var cur = here, pending = {}, x = 0, anim = null, calm = matchMedia('(prefers-reduced-motion: reduce)');
  var phone = function () { return innerWidth < 760; };
  var idle = window.requestIdleCallback ? function (fn) { requestIdleCallback(fn, { timeout: 800 }); } : function (fn) { setTimeout(fn, 120); };

  // 分類は輪になっている: 右端の次は「すべて」、「すべて」の前は右端
  function nb(d) { return tabs.length < 3 ? cur + d : (cur + d + tabs.length) % tabs.length; }
  var tapped = null; // タップで移る時の向き（並び順のとおり。輪の近い方にはしない）
  function dirTo(i) { return tapped && tapped.i === i ? tapped.dir : i === nb(1) ? 1 : i === nb(-1) ? -1 : i > cur ? 1 : -1; }
  function feed(i) { // 分類 i の一覧（まだなら取りに行く）
    if (feeds[i]) return Promise.resolve(feeds[i]);
    if (!pending[i]) {
      pending[i] = load(tabs[i].href).then(function (doc) {
        var m = document.adoptNode(doc.querySelector('.feedpage'));
        m.querySelectorAll('img').forEach(function (img, k) { if (k > 7) { img.decoding = 'async'; img.loading = 'lazy'; } });
        return (feeds[i] = new Feed(m, tabs[i].pathname, doc.title));
      });
      pending[i].catch(function () { delete pending[i]; });
    }
    return pending[i];
  }
  function shift(m, px, ms) {
    m.style.transition = ms ? 'transform ' + ms + 'ms cubic-bezier(.2,.75,.25,1)' : '';
    m.style.willChange = px === null ? '' : 'transform';
    m.style.transform = px === null ? '' : 'translate3d(' + px + 'px,0,0)';
  }
  function stow(f) { // 箱にする（見ていた位置のまま）
    f.main.classList.add('off'); f.main.setAttribute('aria-hidden', 'true'); // inert は中身全部の見た目を計算し直して重いので使わない
  }
  function mount(i) { // 分類 i を画面の外に置いておく
    var f = feeds[i];
    if (!f || i === cur || f.main.isConnected) return;
    stow(f); side(i, 0);
    active.main.after(f.main);
    G.place(f.ul);
    f.main.scrollTop = f.y;
  }
  function side(i, ms) { if (feeds[i]) shift(feeds[i].main, x + dirTo(i) * innerWidth, ms); }
  function around() { // 両隣を描いておく。その先は取っておくだけ
    var c = navigator.connection;
    if (!phone() || (c && c.saveData)) return;
    var at = cur, list = [nb(1), nb(-1), nb(2), nb(-2)].filter(function (i) { return tabs[i]; });
    (function next() {
      var i = list.shift();
      if (i === undefined || at !== cur) return;
      feed(i).then(function () { idle(function () {
        if (at !== cur) return;
        if (x || anim || g) { setTimeout(function () { list.unshift(i); next(); }, 300); return; } // 動いている間は何もしない
        if (i === nb(1) || i === nb(-1)) mount(i);
        next();
      }); }, next);
    })();
  }
  function mark(i) {
    if (tabs[i].getAttribute('aria-current')) return;
    tabs.forEach(function (a, k) { if (k === i) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    center(i, !calm.matches);
  }
  function move(px, ms, only) { // 全体を px の位置に
    x = px;
    shift(active.main, px, ms);
    (only === undefined ? [nb(-1), nb(1)] : [only]).forEach(function (i) { side(i, ms); });
  }
  function settle(px, ms, only, done) { // px まで滑らせてから done。途中で触られたら、その場で done して続きを受け取る
    if (calm.matches) ms = 0;
    void active.main.offsetWidth;
    move(px, ms, only);
    var id = setTimeout(end, ms);
    function end() { clearTimeout(id); anim = null; done(); }
    anim = { end: end, only: only };
  }
  function rest() { // 定位置に戻す（重ね合わせの層も外す）
    x = 0; tapped = null; shift(active.main, null);
    [nb(-1), nb(1)].forEach(function (i) { side(i, 0); });
  }
  function commit(i, how) {
    var f = feeds[i], old = active;
    save();
    old.y = scrollY;
    if (!f.main.isConnected) { active.main.after(f.main); G.place(f.ul); }
    f.main.classList.remove('off'); f.main.removeAttribute('aria-hidden');
    stow(old);
    active = f; cur = i;
    rest();
    scrollTo(0, f.y);
    old.main.scrollTop = old.y;
    Object.keys(feeds).forEach(function (k) { k = +k; if (k !== cur && (!phone() || (k !== nb(1) && k !== nb(-1)))) feeds[k].main.remove(); });
    mark(i);
    if (how) history[how + 'State'](null, '', f.path);
    document.title = f.title;
    f.fails = 0;
    setTimeout(function () { idle(function () { if (active === f) { f.prefetch(); step(); around(); } }); }, 250);
  }
  var want = -1; // 最後に選んだ分類。先に選んだ分類の読み込みが後から届いても、そちらへは移らない（12-20 外部レビュー P2）
  function go(i, how, v) { // 分類 i へ。how = push（タップ） / replace（スワイプ） / なし（戻る）
    want = i;
    if (anim) anim.end();
    if (i === cur) return;
    mark(i);
    if (!v) tapped = { i: i, dir: i > cur ? 1 : -1 };
    var dir = dirTo(i), W = innerWidth;
    if (!phone()) return feed(i).then(function () { if (want === i) commit(i, how); }, function () { if (want === i) location.href = tabs[i].href; });
    var ms = v ? Math.max(170, Math.min(300, (W - Math.abs(x)) / Math.max(Math.abs(v), .9))) : 280, slid = false, got = !!feeds[i];
    var both = function () { if (slid && got && i !== cur && want === i) commit(i, how); };
    if (got) mount(i);
    if (got && !x) side(i, 0);
    settle(-dir * W, ms, i, function () { slid = true; both(); });
    if (!got) feed(i).then(function () { got = true; both(); }, function () { if (want === i) location.href = tabs[i].href; });
  }

  document.querySelector('.top').addEventListener('click', function (ev) {
    var a = ev.target.closest('a');
    if (!a || !plain(ev)) return;
    var i = tabs.findIndex(function (t) { return t.pathname === a.pathname; });
    if (i < 0) return;
    ev.preventDefault();
    if (i === cur && !anim) scrollTo({ top: 0, behavior: calm.matches || scrollY > innerHeight * 6 ? 'auto' : 'smooth' });
    else {
      if (a.matches('.logo') && feeds[i]) { feeds[i].y = 0; feeds[i].main.scrollTop = 0; } // ロゴはいつも先頭へ
      go(i, 'push');
    }
  });
  addEventListener('popstate', function () {
    var i = tabs.findIndex(function (t) { return t.pathname === location.pathname; });
    if (i < 0) location.reload(); else go(i);
  });

  // スワイプ。縦のスクロールはブラウザーに任せ、横だけ受け取る（touch-action: pan-y）
  var g = null, ended = 0;
  function drag(px) {
    var i = nb(px < 0 ? 1 : -1);
    if (!tabs[i]) { mark(cur); return move(px * .25); } // 端は軽く引っ張れるだけ
    if (feeds[i] && !feeds[i].main.isConnected) mount(i);
    move(px);
    mark(Math.abs(px) > innerWidth / 2 ? i : cur); // 半分を越えたら、上の分類名も切り替える
  }
  document.addEventListener('pointerdown', function (ev) {
    if (ev.pointerType !== 'touch' || !ev.isPrimary || restoring || !ev.target.closest('.feedpage')) { if (!ev.isPrimary && g && g.on) finish(0, true); g = null; return; }
    var base = 0;
    if (anim) { // 滑っている途中で触られた。今の位置から続ける
      var i = anim.only, m = feeds[i] && feeds[i].main, at = m && m.isConnected ? m.getBoundingClientRect().left : 0;
      var now = active.main.getBoundingClientRect().left;
      anim.end();
      base = i === cur ? at : now; // 移り終えた一覧か、戻りかけの一覧の位置
      if (base) move(base);
    }
    if (!base && (ev.clientX < 20 || ev.clientX > innerWidth - 20)) { g = null; return; } // 画面の端は「戻る」操作
    if (!base && sideways(ev.target, ev.target.closest('.feedpage'))) { g = null; return; } // 特集の帯など、横にめくれる物の上では、その物をめくる
    g = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, base: base, px: base, on: false, log: [[ev.timeStamp, ev.clientX]] };
  }, { passive: true });
  document.addEventListener('pointermove', function (ev) {
    if (!g || ev.pointerId !== g.id) return;
    if (G.held) { if (g.base) finish(0, true); g = null; return; } // 長押しのメニューが開いた（menu.js）
    var dx = ev.clientX - g.x, dy = ev.clientY - g.y;
    if (!g.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { if (g.base) finish(0, true); g = null; return; }
      if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy) * 1.1) return;
      g.on = true; g.x = ev.clientX; dx = 0;
    }
    g.log.push([ev.timeStamp, ev.clientX]);
    while (g.log.length > 2 && ev.timeStamp - g.log[0][0] > 90) g.log.shift();
    g.px = g.base + dx;
    drag(g.px);
  }, { passive: true });
  function finish(v, back, again) { // 指を離した後。v = 速さ（px/ms）。again = 滑っている途中からの続き
    var px = x, flick = Math.abs(v) > .25 && Math.abs(px) > 14, to = again && flick ? v : px, i = nb(to < 0 ? 1 : -1);
    var ok = !back && px && tabs[i] && (flick ? Math.sign(v) === Math.sign(to) : Math.abs(px) > innerWidth * .3);
    if (ok) return go(i, 'replace', v || .1);
    mark(cur);
    if (px) settle(0, 220, undefined, function () { rest(); step(); });
  }
  function release(ev) {
    if (!g || ev.pointerId !== g.id) return;
    var d = g, first = d.log[0], last = d.log[d.log.length - 1]; g = null;
    if (!d.on) { if (d.base) finish(0, true); return; }
    ended = Date.now();
    var v = ev.timeStamp - last[0] < 80 && last[0] > first[0] ? (last[1] - first[1]) / (last[0] - first[0]) : 0;
    finish(v, false, !!d.base);
  }
  document.addEventListener('pointerup', release);
  document.addEventListener('pointercancel', release);
  document.addEventListener('dragstart', function (ev) { if (g) ev.preventDefault(); });
  document.addEventListener('click', function (ev) { // スワイプの終わりを、商品を押したことにしない
    if (Date.now() - ended < 120) { ev.preventDefault(); ev.stopPropagation(); }
  }, true);
})();
