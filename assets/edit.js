// 写真の編集モード（/edit/ から入る。ふだんは読み込まれない）。
// 一覧を見ながら、1 枚目の写真をタップで選び替える。最後の写真の次は「非表示」（紹介から外す）。選んだ結果はこのブラウザーの中にだけあり、
// 「まとめてコピー」したものを site/pick.py に渡すと本番に反映される。
(function () {
  var KEY = 'edit:picks', all = {}, picks = {};
  var HIDE = '-', base = function (src) { return src.split('/').pop(); };
  function hidden() { return Object.keys(picks).filter(function (id) { return picks[id] === HIDE; }); }
  try { picks = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}

  var css = document.createElement('style');
  css.textContent = '.t{position:relative}.edpick{position:absolute;top:0;right:0;min-width:60px;height:52px;padding:6px 6px 0 0;border:0;background:none;display:flex;justify-content:flex-end;align-items:flex-start;cursor:pointer;font:inherit;touch-action:manipulation;-webkit-user-select:none;user-select:none}'
    + '.edpick span{padding:5px 11px;border-radius:99px;background:rgba(255,255,255,.92);box-shadow:0 0 0 1px rgba(0,0,0,.14);color:#111;font-size:12px;font-weight:600;font-variant-numeric:tabular-nums}.edpick.on span{background:#111;color:#fff}.edpick.hide span{background:#b00;color:#fff}li.edhide .t a.ph img{opacity:.25}'
    + '.edbar{position:fixed;left:0;right:0;bottom:0;z-index:15;display:flex;align-items:center;gap:8px;padding:10px 12px calc(10px + env(safe-area-inset-bottom));background:#111;color:#fff;font-size:13px}.edbar b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;font-weight:500;white-space:nowrap}.edbar button{min-height:40px;padding:0 13px;border:1px solid rgba(255,255,255,.4);border-radius:99px;background:none;color:#fff;font:inherit;white-space:nowrap;cursor:pointer}.edbar [data-ed=copy]{border-color:#fff;background:#fff;color:#111;font-weight:600}.edbar :disabled{opacity:.35}body{padding-bottom:72px}';
  document.head.appendChild(css);
  var bar = document.createElement('div');
  bar.className = 'edbar';
  bar.innerHTML = '<b></b><button data-ed="reset">戻す</button><button data-ed="copy">まとめてコピー</button><button data-ed="end">終了</button>';
  document.body.appendChild(bar);

  function count() { return Object.keys(picks).length; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(picks)); } catch (e) {} label(); }
  function label(text) {
    var h = hidden().length;
    bar.querySelector('b').textContent = text || '変更 ' + count() + (h ? '（非表示 ' + h + '）' : ' 点');
    bar.querySelectorAll('[data-ed=copy],[data-ed=reset]').forEach(function (b) { b.disabled = !count(); });
  }
  function idOf(li) { var a = li.querySelector('a.ph'); return a && a.pathname.split('/')[2]; }

  function show(li, k) { // k 枚目の写真にする（k が写真の数と同じなら非表示）。下の写真は、高さの差だけずらす（列は動かさない）
    var list = all[idOf(li)], hide = k === list.length;
    li.classList.toggle('edhide', hide);
    li.querySelector('.edpick').classList.toggle('hide', hide);
    if (hide) { var bt = li.querySelector('.edpick'); bt.firstChild.textContent = '非表示'; bt.classList.remove('on'); bt._k = k; return; }
    var p = list[k], img = li.querySelector('a.ph img'), btn = li.querySelector('.edpick'), ul = li.parentNode, s = ul._wall;
    btn.firstChild.textContent = k + 1 + '/' + list.length;
    btn.classList.toggle('on', k > 0);
    btn._k = k;
    if (img.getAttribute('src') === p[0]) return;
    img.loading = 'eager';
    img.setAttribute('width', p[1]); img.setAttribute('height', p[2]);
    img.src = p[0];
    if (s && li.style.left) {
      var h = Math.round(s.w * p[2] / p[1]) + s.extra, d = h - parseFloat(li.style.height);
      li.style.height = h + 'px';
      for (var n = li.nextElementSibling; n; n = n.nextElementSibling) if (n.style.left === li.style.left) n.style.top = parseFloat(n.style.top) + d + 'px';
      s.hs[Math.round((parseFloat(li.style.left) - s.left) / (s.w + s.gap))] += d;
      ul.style.height = Math.max.apply(0, s.hs) + 'px';
    }
  }
  function dress(li) { // 切り替えのボタンを付ける（写真が 1 枚でも「非表示」を選べる）
    var id = idOf(li), list = all[id];
    if (!list || li.querySelector('.edpick')) return;
    var b = document.createElement('button');
    b.className = 'edpick'; b.type = 'button'; b.setAttribute('aria-label', '次の写真にする');
    b.appendChild(document.createElement('span'));
    li.querySelector('.t').appendChild(b);
    show(li, picks[id] === HIDE ? list.length : Math.max(0, list.findIndex(function (p) { return p[0] === picks[id]; })));
  }
  function dressAll() { document.querySelectorAll('.tiles > li').forEach(dress); }

  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('.edpick');
    if (b) {
      var li = b.closest('li'), id = idOf(li), list = all[id], k = (b._k + 1) % (list.length + 1);
      if (k === list.length) picks[id] = HIDE; else if (k) picks[id] = list[k][0]; else delete picks[id];
      document.querySelectorAll('.tiles > li').forEach(function (x) { if (idOf(x) === id) show(x, k); }); // 隣の分類にある同じ商品も
      if (k + 1 < list.length) new Image().src = list[k + 1][0];
      save();
      return;
    }
    var a = ev.target.closest('[data-ed]');
    if (!a) return;
    if (a.dataset.ed === 'copy') {
      var ph = Object.keys(picks).filter(function (id) { return picks[id] !== HIDE; }).map(function (id) { return base(picks[id]); });
      var text = [ph.length ? 'goodnorm の写真をこれに変えて公開して\n' + ph.join('\n') : '',
        hidden().length ? 'goodnorm の紹介から外して\n' + hidden().map(function (id) { return '非表示 ' + id; }).join('\n') : ''].filter(Boolean).join('\n\n');
      var done = function () { label('コピーしました'); setTimeout(function () { label(); }, 3000); };
      var ng = function () { prompt('これをコピーしてください', text); };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, ng); else ng();
    } else if (a.dataset.ed === 'reset') {
      if (!confirm('選んだ写真をすべて元に戻しますか？')) return;
      picks = {}; save();
      document.querySelectorAll('.edpick').forEach(function (x) { show(x.closest('li'), 0); });
    } else {
      try { localStorage.removeItem('edit'); } catch (e) {}
      location.reload();
    }
  });

  label('読み込み中…');
  fetch('/edit/photos.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (d) {
    all = d;
    Object.keys(picks).forEach(function (id) { // 反映が済んだ物・もう無い写真は、選んだ物から外す
      if (picks[id] === HIDE) { if (!all[id]) delete picks[id]; return; }
      var k = (all[id] || []).findIndex(function (p) { return p[0] === picks[id]; });
      if (k < 1) delete picks[id];
    });
    save();
    dressAll();
    new MutationObserver(function (ms) { if (ms.some(function (m) { return m.addedNodes.length && !m.target.closest('.t,.edbar'); })) dressAll(); }).observe(document.body, { childList: true, subtree: true });
  }, function () { label('読み込めませんでした'); });
})();
