// 写真の縦横比に合わせた並べ方（wall と rhythm）。HTML の順番は変えない。grid は CSS だけなので何もしない。
// JavaScript が無い時も CSS だけで 2 列以上に並ぶ。設定値は templates/*.css の変数から読む。
(function () {
  var t = document.body.dataset.template;
  if (t !== 'wall' && t !== 'rhythm') return;
  function ratio(img) { // 幅 ÷ 高さ
    var w = img.naturalWidth || +img.getAttribute('width'), h = img.naturalHeight || +img.getAttribute('height');
    return w && h ? w / h : 1;
  }
  function wall(ul, lis) {
    ul.classList.add('ready');
    var n = +getComputedStyle(ul).getPropertyValue('--cols') || 2, hs = Array(n).fill(0);
    lis.forEach(function (li) { li.style.gridArea = ''; });
    lis.forEach(function (li) { // いちばん短い列に入れる
      var k = hs.indexOf(Math.min.apply(0, hs)), pad = parseFloat(getComputedStyle(li).paddingBottom);
      li.style.gridColumn = k + 1; li.style.gridRow = '1 / span 1';
      var h = Math.ceil(li.firstElementChild.getBoundingClientRect().height + pad);
      li.style.gridRow = hs[k] + 1 + ' / span ' + h; hs[k] += h;
    });
  }
  function rhythm(ul, lis) {
    var cs = getComputedStyle(ul), pat = cs.getPropertyValue('--rows').replace(/["']/g, '').trim().split(/\s+/).map(Number);
    var gap = parseFloat(cs.columnGap), W = ul.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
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
  }
  var queued = false;
  function run() {
    queued = false;
    document.querySelectorAll('.tiles').forEach(function (ul) { (t === 'wall' ? wall : rhythm)(ul, Array.from(ul.children)); });
  }
  function queue() { if (!queued) { queued = true; requestAnimationFrame(run); } }
  run();
  addEventListener('resize', queue);
  addEventListener('load', queue, true); // 画像・CSS の読み込みも拾う
  if (document.fonts) document.fonts.ready.then(queue);
  var mo = new MutationObserver(queue); // 無限スクロールで足された時
  document.querySelectorAll('.tiles').forEach(function (ul) { mo.observe(ul, { childList: true }); });
})();
