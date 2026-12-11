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
  window.goodnorm = { place: place, anchor: anchor };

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
