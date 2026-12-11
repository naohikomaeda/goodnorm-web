// 写真の長押しメニュー（お気に入り・LINE・シェア）と、お気に入りの一覧。
// シェアで送るのは、いつも goodnorm の商品ページの URL（楽天のリンクは送らない）。
// お気に入りは、このブラウザーの中（localStorage）にだけ持つ。値は商品 ID の配列で、新しい順。
(function () {
  var G = window.goodnorm || {}, KEY = 'likes', HOLD = 420, calm = matchMedia('(prefers-reduced-motion: reduce)');
  var svg = function (d) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>'; };
  var HEART = svg('<path d="M12 20.3 4.6 13a4.9 4.9 0 0 1 7-6.9l.4.4.4-.4a4.9 4.9 0 0 1 7 6.9z"/>');
  var LINE = svg('<path d="M12 4c5 0 9 3.2 9 7.1 0 3.4-4.2 6.4-8.2 9.2-.5.3-.9 0-.8-.6l.2-1.5C7.2 18.2 3 15 3 11.1 3 7.2 7 4 12 4z"/>');
  var SHARE = svg('<path d="M12 15V4m0 0L8 8m4-4 4 4M5 13v6h14v-6"/>');

  function likes() { try { var a = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function liked(id) { return likes().indexOf(id) >= 0; }
  function toggle(id) {
    var a = likes(), on = a.indexOf(id) < 0;
    a = a.filter(function (x) { return x !== id; });
    if (on) a.unshift(id);
    try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) { toast('このブラウザーでは保存できません'); return; }
    toast(on ? 'お気に入りに入れました' : 'お気に入りから外しました');
    refresh();
  }
  function url(id) { return location.origin + '/p/' + id + '/'; }
  function lineUrl(id) { return 'https://social-plugins.line.me/lineit/share?url=' + encodeURIComponent(url(id)); }
  function share(p) {
    if (navigator.share) return navigator.share({ title: p.name, url: url(p.id) }).catch(function (e) { if (e.name !== 'AbortError') copy(p); });
    copy(p);
  }
  function copy(p) {
    var ng = function () { prompt('この URL をコピーしてください', url(p.id)); };
    if (navigator.clipboard) navigator.clipboard.writeText(url(p.id)).then(function () { toast('URL をコピーしました'); }, ng); else ng();
  }
  var bar, hide;
  function toast(text) {
    if (!bar) { bar = document.createElement('div'); bar.className = 'toast'; bar.setAttribute('role', 'status'); document.body.appendChild(bar); }
    bar.textContent = text; bar.classList.add('on');
    clearTimeout(hide); hide = setTimeout(function () { bar.classList.remove('on'); }, 1800);
  }

  // ---- メニュー（写真を手前に浮かせ、下に項目を出す）
  var dlg, now, shareLabel = navigator.share ? 'シェア' : 'URL をコピー';
  function buttons(id, page) { // 商品ページ（page）では、名前を変えずハートの塗りだけで示す
    var on = liked(id);
    return '<button type="button" data-act="like" aria-pressed="' + on + '">' + HEART + '<span>' + (on && !page ? 'お気に入りから外す' : 'お気に入り') + '</span></button>'
      + '<a data-act="line" target="_blank" rel="noopener" href="' + lineUrl(id) + '">' + LINE + '<span>LINE で送る</span></a>'
      + '<button type="button" data-act="share">' + SHARE + '<span>' + shareLabel + '</span></button>';
  }
  function act(ev, p) { // 押された項目を実行。実行したら true
    var b = ev.target.closest('[data-act]');
    if (!b) return false;
    if (b.dataset.act === 'like') toggle(p.id);
    if (b.dataset.act === 'share') share(p);
    return true;
  }
  function product(ph) { // 一覧の写真 → 商品
    var m = /\/p\/([^/]+)\//.exec(ph.getAttribute('href')), img = ph.querySelector('img');
    return m && img && { id: m[1], name: img.alt, img: img };
  }
  function block(ev) { ev.preventDefault(); }
  function open(ph) {
    var p = product(ph);
    if (!p) return;
    if (!dlg) {
      dlg = document.createElement('dialog'); dlg.className = 'hold'; dlg.setAttribute('aria-label', '商品のメニュー');
      document.body.appendChild(dlg);
      dlg.addEventListener('click', function (ev) { act(ev, now); dlg.close(); });
      dlg.addEventListener('close', function () {
        document.documentElement.classList.remove('held'); document.removeEventListener('touchmove', block); dlg.textContent = '';
      });
    }
    now = p;
    dlg.innerHTML = '<div class="hmenu">' + buttons(p.id) + '</div>';
    var pic = document.createElement('img'), menu = dlg.firstChild, r = p.img.getBoundingClientRect();
    pic.src = p.img.currentSrc || p.img.src; pic.alt = p.name; pic.className = 'hpic';
    dlg.insertBefore(pic, menu);
    document.documentElement.classList.add('held');
    document.addEventListener('touchmove', block, { passive: false }); // 開いた指をそのまま動かしても、裏を動かさない
    dlg.showModal();
    var W = document.documentElement.clientWidth, H = innerHeight, gap = 12, mh = menu.offsetHeight, mw = menu.offsetWidth;
    var k = Math.min(1.12, (W - gap * 2) / r.width, (H - mh - gap * 3) / r.height), w = r.width * k, h = r.height * k;
    var clamp = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };
    var left = clamp(r.left + (r.width - w) / 2, gap, W - w - gap), top = clamp(r.top + (r.height - h) / 2, gap, H - h - mh - gap * 2);
    pic.style.cssText = 'left:' + left + 'px;top:' + top + 'px;width:' + w + 'px;height:' + h + 'px';
    menu.style.left = clamp(left + (left + w / 2 > W / 2 ? w - mw : 0), gap, W - mw - gap) + 'px';
    menu.style.top = top + h + gap + 'px';
    if (!calm.matches && pic.animate) {
      pic.animate([{ transform: 'translate(' + (r.left - left) + 'px,' + (r.top - top) + 'px) scale(' + 1 / k + ')' }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' });
      menu.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing: 'ease-out' });
    }
    if (navigator.vibrate) try { navigator.vibrate(8); } catch (e) {}
  }

  // ---- 長押し。指が動いたら（スクロール・スワイプなら）取りやめる
  var press = null, eat = false, touch = false;
  function drop() { if (press) { clearTimeout(press.t); press.ph.classList.remove('pressing'); press = null; } }
  document.addEventListener('pointerdown', function (ev) {
    drop(); eat = false; touch = ev.pointerType === 'touch';
    var ph = ev.target.closest('a.ph');
    if (!touch || !ev.isPrimary || !ph || (dlg && dlg.open)) return;
    press = { ph: ph, x: ev.clientX, y: ev.clientY, t: setTimeout(function () {
      drop(); eat = true; G.held = true; open(ph);
    }, HOLD) };
    ph.classList.add('pressing');
  }, { passive: true });
  document.addEventListener('pointermove', function (ev) {
    if (press && (ev.isPrimary === false || Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > 8)) drop();
  }, { passive: true });
  ['pointerup', 'pointercancel'].forEach(function (t) { document.addEventListener(t, function () { drop(); G.held = false; }); });
  addEventListener('scroll', drop, { passive: true });
  addEventListener('pagehide', function () { drop(); if (dlg && dlg.open) dlg.close(); });
  document.addEventListener('contextmenu', function (ev) { if (touch && ev.target.closest('a.ph')) ev.preventDefault(); }); // Android の標準メニュー
  document.addEventListener('dragstart', function (ev) { if (touch && ev.target.closest('a.ph')) ev.preventDefault(); });
  document.addEventListener('click', function (ev) { // 長押しで離した指を、押したことにしない
    if (eat) { eat = false; ev.preventDefault(); ev.stopPropagation(); }
  }, true);

  // ---- 商品ページのボタン
  var acts = document.querySelector('.acts'), me = acts && { id: acts.dataset.id, name: acts.dataset.name };
  if (acts) acts.addEventListener('click', function (ev) { act(ev, me); });

  // ---- お気に入りの一覧（/likes/）
  var list = document.querySelector('[data-likes]'), shown = null;
  function refresh() {
    var a = likes(), top = document.querySelector('.like');
    if (top) top.classList.toggle('on', a.length > 0);
    if (acts) acts.innerHTML = buttons(me.id, true);
    if (!list || shown === a.join()) return;
    shown = a.join();
    var all = document.querySelector('template').content;
    list.textContent = '';
    a.forEach(function (id) {
      var ph = all.querySelector('a.ph[href="/p/' + CSS.escape(id) + '/"]'); // 掲載をやめた商品は出ない
      if (ph) list.appendChild(document.importNode(ph.closest('li'), true));
    });
    list._wall = null; list.style.height = '';
    document.querySelector('.nolikes').hidden = list.children.length > 0;
    if (list.children.length) G.place(list, true);
  }
  refresh();
  addEventListener('pageshow', refresh);
  addEventListener('storage', function (ev) { if (ev.key === KEY) refresh(); });

  try { // 写真の編集モード（/edit/ から入った人だけ）
    if (localStorage.getItem('edit')) document.head.appendChild(document.createElement('script')).src = document.currentScript.src.replace('menu.js', 'edit.js');
  } catch (e) {}
})();
