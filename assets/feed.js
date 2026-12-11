// 無限スクロール。「次のページ」は普通のリンクなので、JS が無い環境やクローラーはたどって全ページに行ける。
// - 次のページは先に取っておき、画面 3 つ分手前で足す（待たせない）
// - 失敗したら間を置いてやり直し、それでもだめならリンクを押せば続きが出る
// - 商品ページから戻ったら、見ていた写真の位置から再開する
(function () {
  var ul = document.querySelector('[data-feed]'), G = window.goodnorm, path = location.pathname;
  var get = function (k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch (e) { return null; } };
  var set = function (k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  if (!ul) { // 商品ページなど: ロゴや分類から一覧に戻る時も、続きから
    document.addEventListener('click', function (ev) {
      var a = ev.target.closest('.top a');
      if (a && a.pathname === get('feed:last')) set('feed:resume', a.pathname);
    });
    return;
  }
  var more = document.querySelector('[data-next]'), added = [], have = {}, ready = null, busy = false, fails = 0;
  var key = function (li) { return li.querySelector('a.ph').getAttribute('href'); };
  Array.from(ul.children).forEach(function (li) { have[key(li)] = 1; });

  function load(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw r.status; return r.text(); })
      .then(function (t) { return new DOMParser().parseFromString(t, 'text/html'); });
  }
  function append(doc, url, lazy) {
    var f = document.createDocumentFragment();
    doc.querySelectorAll('[data-feed] > li').forEach(function (li) {
      if (have[key(li)]) return; // 更新と重なった時の重複を防ぐ
      have[key(li)] = 1;
      var img = li.querySelector('img');
      img.decoding = 'async'; if (lazy) img.loading = 'lazy';
      f.appendChild(document.adoptNode(li));
    });
    ul.appendChild(f);
    G.place(ul);
    added.push(url);
    var next = doc.querySelector('[data-next]');
    if (next) more.href = next.getAttribute('href'); else { more.remove(); more = null; }
  }
  function prefetch() {
    if (!more) return null;
    if (!ready || ready.url !== more.href) { ready = { url: more.href, p: load(more.href) }; ready.p.catch(function () {}); }
    return ready;
  }
  function near() { return more && more.getBoundingClientRect().top < innerHeight * 4; }
  function step() {
    if (busy || !near()) return;
    var r = prefetch(); busy = true;
    r.p.then(function (doc) {
      append(doc, r.url); busy = false; fails = 0; ready = null; prefetch();
      requestAnimationFrame(step);
    }, function () {
      busy = false; ready = null;
      if (++fails <= 4) setTimeout(step, 500 * Math.pow(2, fails));
    });
  }
  function start() {
    if (!more) return;
    prefetch();
    new IntersectionObserver(step, { rootMargin: '0px 0px 300% 0px' }).observe(document.querySelector('.pager'));
    addEventListener('scroll', step, { passive: true });
    addEventListener('online', function () { fails = 0; step(); });
    document.querySelector('.pager').addEventListener('click', function (ev) {
      if (ev.target.closest('[data-next]') && !ev.metaKey && !ev.ctrlKey) { ev.preventDefault(); fails = 0; step(); }
    });
    step();
  }

  // 見ていた位置を覚えておく
  var restoring = false;
  function save() {
    if (restoring) return;
    var a = G.anchor();
    set('feed:' + path, { y: scrollY, id: a && key(a.li), top: a && a.top, urls: added });
    set('feed:last', path);
  }
  addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', function () { if (document.hidden) save(); });
  ul.addEventListener('click', save);

  // 戻ってきた時だけ再開する（新しく開いた時は先頭から）
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  var nav = performance.getEntriesByType('navigation')[0], s = get('feed:' + path);
  var back = (nav && nav.type !== 'navigate') || get('feed:resume') === path;
  try { sessionStorage.removeItem('feed:resume'); } catch (e) {}
  if (!back || !s || !s.y) return start();
  restoring = true;
  document.querySelector('.feedpage').style.minHeight = s.y + innerHeight + 'px';
  scrollTo(0, s.y);
  var moved = false, stop = function () { moved = true; };
  addEventListener('wheel', stop, { passive: true, once: true }); addEventListener('touchmove', stop, { passive: true, once: true });
  Promise.all(s.urls.map(function (u) { return load(u).catch(function () { return null; }); })).then(function (docs) {
    for (var i = 0; i < docs.length && docs[i] && more; i++) append(docs[i], s.urls[i], true);
    document.querySelector('.feedpage').style.minHeight = '';
    var a = s.id && ul.querySelector('a.ph[href="' + s.id + '"]');
    if (!moved) { if (a) scrollBy(0, a.closest('li').getBoundingClientRect().top - s.top); else scrollTo(0, s.y); }
    restoring = false; start();
  });
})();
