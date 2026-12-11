// 写真の並べ方（wall と rhythm）。grid は CSS だけなので何もしない。設定値は templates/*.css の変数から読む。
// 守ること: 一度置いた写真は動かさない。位置は width/height 属性から計算し、画像の読み込みを待たない。
// 全部を並べ直すのは「幅」が変わった時だけ（スマホのアドレスバーの出入りは高さだけの変化なので何もしない）。
(function () {
  var t = document.body.dataset.template;
  var uls = Array.from(document.querySelectorAll('.tiles'));
  function ratio(img) { // 幅 ÷ 高さ
    var w = +img.getAttribute('width') || img.naturalWidth, h = +img.getAttribute('height') || img.naturalHeight;
    return w && h ? w / h : 1;
  }
  function px(v) { return parseFloat(v) || 0; }

  // wall: いちばん短い列の下に足していく。足す時は新しい分だけ計算する
  function wall(ul, fresh) {
    var s = ul._wall, lis = Array.from(ul.children);
    if (!lis.length) return;
    if (!s || fresh || s.cw !== ul.clientWidth) {
      var cs = getComputedStyle(ul), n = +cs.getPropertyValue('--cols') || 2, gap = px(cs.getPropertyValue('--gap'));
      var pl = px(cs.paddingLeft), w = (ul.clientWidth - pl - px(cs.paddingRight) - gap * (n - 1)) / n;
      s = ul._wall = { cw: ul.clientWidth, n: n, gap: gap, left: pl, w: w, hs: Array(n).fill(0), done: 0,
        extra: lis[0].querySelector('.cap').offsetHeight + px(getComputedStyle(lis[0]).paddingBottom) };
    }
    for (; s.done < lis.length; s.done++) {
      var li = lis[s.done], k = s.hs.indexOf(Math.min.apply(0, s.hs)), h = Math.round(s.w / ratio(li.querySelector('img')));
      li.style.width = s.w + 'px';
      li.style.left = s.left + k * (s.w + s.gap) + 'px';
      li.style.top = s.hs[k] + 'px';
      li.style.height = h + s.extra + 'px';
      s.hs[k] += h + s.extra;
    }
    ul.style.height = Math.max.apply(0, s.hs) + 'px';
    ul.classList.add('ready');
  }
  function rhythm(ul) {
    var lis = Array.from(ul.children), cs = getComputedStyle(ul), pat = cs.getPropertyValue('--rows').replace(/["']/g, '').trim().split(/\s+/).map(Number);
    var gap = px(cs.columnGap), W = ul.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight);
    for (var i = 0, r = 0; i < lis.length; r++) {
      var n = pat[r % pat.length];
      var rs = lis.slice(i, i + n).map(function (li) { return ratio(li.querySelector('img')); });
      if (n === 1 && rs[0] < 1) continue; // 縦長は全幅にしない
      var sum = rs.reduce(function (a, b) { return a + b; }, 0);
      if (rs.length < n) sum *= n / rs.length; // 最後の段は引き伸ばさない
      var room = W - gap * (n - 1) - 1;
      rs.forEach(function (x, k) { lis[i + k].style.width = room * x / sum + 'px'; });
      i += rs.length;
    }
    ul.classList.add('ready');
  }
  function place(ul, fresh) { if (!ul.isConnected) return; if (t === 'wall') wall(ul, fresh); else if (t === 'rhythm') rhythm(ul); }

  // 画面のいちばん上に見えている写真（並べ直しや、戻った時の目印）
  function anchor() {
    var lis = document.querySelectorAll('body > .feedpage:not(.off) [data-feed] > li');
    for (var i = 0; i < lis.length; i++) {
      var b = lis[i].getBoundingClientRect();
      if (b.bottom > 60) return { li: lis[i], top: b.top };
    }
  }

  // ---- 並び。訪れるたびに変わる（同じ訪問の間は同じ）。黒・白・ナチュラルの中に、差し色を 8〜10 点に 1 点
  var ss = function (k, v) { try { if (v === undefined) return JSON.parse(sessionStorage.getItem(k)); sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  var visit = (function () {
    var v = ss('mix'), nav = (performance.getEntriesByType('navigation')[0] || {}).type, at = ss('feed:' + location.pathname);
    var old = v && Date.now() - v.t > 30 * 60e3;
    if (!v || (nav === 'navigate' && old && !ss('feed:resume')) // 30 分以上たってから、また来た
      || (nav === 'reload' && document.querySelector('[data-mix]') && (!at || at.y < 200))) v = { s: Math.random() * 4294967296 >>> 0 }; // 先頭で読み込み直した
    function stamp() { v.t = Date.now(); ss('mix', v); }
    stamp();
    addEventListener('pagehide', stamp);
    document.addEventListener('visibilitychange', function () { if (document.hidden) stamp(); });
    return v.s;
  })();
  function rng(a) { // 同じ種なら同じ並びになる乱数
    return function () { a = a + 0x6D2B79F5 | 0; var x = Math.imul(a ^ a >>> 15, 1 | a); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
  }
  function order(lis) {
    var rand = rng(visit), N = lis.length, out = [];
    var all = lis.map(function (li) {
      var m = li.dataset.m.split('|');
      return { li: li, cat: m[0], brand: m[1], tone: m[2][0], scene: m[2][1] === 's', fresh: Date.now() - Date.parse(m[3]) < 14 * 864e5 };
    });
    var boost = all.filter(function (x) { return x.fresh; }).length < N / 2; // ほとんどが新着の間は、新着を特別扱いしない
    all.forEach(function (x) { x.k = rand() * (x.fresh && boost ? .35 : 1); });
    all.sort(function (a, b) { return a.k - b.k; });
    var accent = all.filter(function (x) { return x.tone === 'c'; }), base = all.filter(function (x) { return x.tone !== 'c'; });
    var gap = Math.min(9, N / Math.max(accent.length, 1)), beat = gap * (.25 + rand() * .4), next = beat;
    function pick(pool) { // 上から 40 点のうち、直前の数点と種類・ブランド・色がいちばん重ならない物
      var best = 0, low = Infinity;
      for (var j = 0; j < Math.min(40, pool.length); j++) {
        var x = pool[j], cost = j * .04;
        for (var d = 1; d <= 5 && d <= out.length; d++) {
          var y = out[out.length - d], w = (6 - d) / 5;
          cost += w * ((x.cat === y.cat) * 3 + (x.brand === y.brand) * 4 + (x.tone === y.tone) * 1.2 + (x.scene && y.scene) * 1.5);
        }
        if (cost < low) { low = cost; best = j; }
      }
      return pool.splice(best, 1)[0];
    }
    for (var i = 0; i < N; i++) {
      var pop = accent.length && (i >= next || !base.length);
      if (pop) { beat += gap; next = beat + (gap > 4 ? rand() * 2 - 1 : 0); }
      out.push(pick(pop ? accent : base));
    }
    return out.map(function (x) { return x.li; });
  }
  function mix(main) { // 1 ページ目の分だけ置き、残りは ul._rest に（feed.js が足していく）
    var ul = main && main.querySelector('[data-mix]'), tpl = main && main.querySelector('template');
    if (!ul || ul._rest) return;
    var n = ul.children.length, lis = order(Array.from(ul.children).concat(tpl ? Array.from(tpl.content.children) : []));
    ul.replaceChildren.apply(ul, lis.slice(0, n));
    lis.slice(0, 8).forEach(function (li) { li.querySelector('img').loading = 'eager'; });
    ul._rest = lis.slice(n);
  }
  window.goodnorm = { place: place, anchor: anchor, mix: mix, visit: visit };

  mix(document.querySelector('.feedpage'));

  uls.forEach(function (ul) { place(ul, true); });
  if (t !== 'wall' && t !== 'rhythm') return;
  var width = document.documentElement.clientWidth, queued = false;
  addEventListener('resize', function () {
    if (queued || document.documentElement.clientWidth === width) return;
    queued = true;
    requestAnimationFrame(function () {
      queued = false; width = document.documentElement.clientWidth;
      var a = scrollY > 0 && anchor();
      document.querySelectorAll('.tiles').forEach(function (ul) { place(ul, true); });
      if (a) scrollBy(0, a.li.getBoundingClientRect().top - a.top); // 見ていた写真をそのままの位置に
    });
  });
})();
