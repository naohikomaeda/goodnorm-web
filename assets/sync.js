// goodnorm のアカウント（Issue #130）: Google でログインした人だけ、保存したアイテム・旅マップの保存とマイ旅程をサーバーと同期する。
// ログインしない人は今までどおり端末の中（localStorage）だけ。サーバーに送るのは決まったキーの値だけ
//
// 同期の決まり（12-20 外部レビューの P1 ①〜④ を直した。テストは ops/sync_test.mjs）
// - キーごとに「最後にサーバーと合わせた値と時刻」（基準）を端末に持つ。基準からの変化で、端末とサーバーのどちらが変わったかを見る
//   - 端末だけ変わった → 端末の値を送る（消した・空にした、も 1 回の変更として送る）
//   - サーバーだけ変わった → サーバーの値を採る
//   - 両方変わった → 保存（ID の並び）は基準からの足し引きを両方に当てる。旅程は新しく書いた方
// - 送る時は「基準の時刻」を添え、サーバーがその後に変わっていたら 409 で今の値が返る。合わせ直して送り直す
// - 端末の保存は「どのアカウントの物か」を覚える。別のアカウントでログインしたら混ぜずに入れ替える
//   ログアウトでは、送り切ってから端末の保存を消す（同じブラウザーで次に使う人に見せない）
//   初めてログインした時だけ、ログイン前の端末の保存をアカウントに足す
// - 送るのは書いてから 0.6 秒後。ページを離れる時は待たずに送る（keepalive）。失敗したら間を空けて送り直す
(function () {
  var KEYS = /^(likes|gn-guide-(saved|trip)-[a-z0-9-]{1,32})$/, T = 'gn-sync-t:', B = 'gn-sync-b:', OWN = 'gn-sync-owner';
  var me = false, mail = 'none', ask = false, wait = {}, busy = {}, again = {}, tries = {};
  var raw = Storage.prototype.setItem, ls = window.localStorage;
  function nv(v) { return v == null ? 'null' : v; }
  function parse(v) { try { return JSON.parse(v); } catch (e) { return null; } }
  function base(k) { var b = parse(ls.getItem(B + k)); return b && typeof b.v === 'string' && typeof b.t === 'number' ? b : null; }
  function setBase(k, v, t) { raw.call(ls, B + k, JSON.stringify({ v: v, t: t })); }
  function isList(k) { return k === 'likes' || k.indexOf('gn-guide-saved-') === 0; }
  function count(t) { return t && Array.isArray(t.days) ? [].concat.apply([], t.days).length : 0; }
  function syncedKeys() { var o = []; for (var i = 0; i < ls.length; i++) { var k = ls.key(i); if (KEYS.test(k)) o.push(k); } return o; }
  // 端末の保存を消す（ログアウト・別のアカウント）。keep なら値は残し、アカウントとの結び付きだけ外す（アカウントの削除）
  function forget(keep) {
    syncedKeys().forEach(function (k) { if (!keep) ls.removeItem(k); ls.removeItem(T + k); ls.removeItem(B + k); });
    ls.removeItem(OWN);
  }
  // 両方が変わった保存: 基準から消した物は消し、足した物は足す（端末の並びを先に）
  function merge3(b, l, s) {
    b = Array.isArray(b) ? b : []; l = Array.isArray(l) ? l : []; s = Array.isArray(s) ? s : [];
    var goneL = b.filter(function (x) { return l.indexOf(x) < 0; }), goneS = b.filter(function (x) { return s.indexOf(x) < 0; });
    var o = l.filter(function (x) { return goneS.indexOf(x) < 0; });
    s.forEach(function (x) { if (o.indexOf(x) < 0 && goneL.indexOf(x) < 0) o.push(x); });
    return JSON.stringify(o);
  }
  // 初めて合わせる時（この端末でこのアカウントに初めてログインした）: 保存は両方を足す。旅程はアカウントに有る方を採る
  function first(k, L, S) {
    var a = parse(L), b = parse(S);
    if (isList(k)) return merge3([], a, b);
    return count(b) ? S : L;
  }
  // キー 1 つを合わせる。srv はサーバーの {v, t}（無ければ null）。端末の値が変わったら true
  function resolve(k, srv) {
    var L = nv(ls.getItem(k)), S = srv ? srv.v : 'null', st = srv ? srv.t : 0, b = base(k), m;
    if (!b) m = first(k, L, S);
    else {
      var dl = L !== b.v, ds = st !== b.t;
      if (!dl && !ds) return false;
      if (!dl) m = S;
      else if (!ds) m = L;
      else m = isList(k) ? merge3(parse(b.v), parse(L), parse(S)) : (+(ls.getItem(T + k) || 0) > st ? L : S);
    }
    setBase(k, S, st);  // 今サーバーにある値を見た
    var ch = m !== L;
    if (ch) raw.call(ls, k, m);
    if (m !== S) put(k);
    return ch;
  }
  function send(k, keep) {
    clearTimeout(wait[k]); delete wait[k];
    if (!me) return Promise.resolve();
    if (busy[k]) { again[k] = 1; return busy[k]; }
    var v = nv(ls.getItem(k)), b = base(k);
    busy[k] = fetch('/api/state', { method: 'PUT', credentials: 'same-origin', keepalive: !!keep, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: k, value: v, base: b ? b.t : 0 }) })
      .then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }); })
      .then(function (x) {
        busy[k] = null;
        if (x.s === 200 && x.j.ok) { tries[k] = 0; setBase(k, v, x.j.t); }
        else if (x.s === 409 && x.j.cur !== undefined) { tries[k] = 0; resolve(k, x.j.cur); return; }
        else if (x.s === 400 || x.s === 413) { return; }  // 形が合わない値は送り直しても通らない（画面の側で上限を守る）
        else throw new Error('status ' + x.s);
        if (again[k] || nv(ls.getItem(k)) !== v) { again[k] = 0; put(k); }
      })
      .catch(function () {
        busy[k] = null;
        var n = tries[k] = (tries[k] || 0) + 1;  // 届かなかった: 2・4・8…秒（最長 1 分）あけて送り直す。値は端末に残っていて、次に開いた時も送る
        wait[k] = setTimeout(function () { send(k); }, Math.min(60000, 1000 * Math.pow(2, n)));
      });
    return busy[k];
  }
  function put(k) { clearTimeout(wait[k]); wait[k] = setTimeout(function () { send(k); }, 600); }
  function flush(keep) { return Promise.all(Object.keys(wait).map(function (k) { return send(k, keep); })); }
  // ページを離れる・隠れる時は待たずに送る
  addEventListener('pagehide', function () { flush(true); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') flush(true); });
  // 端末に書いた時刻を覚えておき、ログイン中ならサーバーにも送る
  Storage.prototype.setItem = function (k, v) {
    raw.call(this, k, v);
    if (this === ls && KEYS.test(k)) { raw.call(ls, T + k, String(Date.now())); if (me) put(k); }
  };
  function sync(u) {
    var own = ls.getItem(OWN);
    if (own && own !== u) forget(false);  // 前に別のアカウントが使っていた端末: その人の保存は混ぜない
    raw.call(ls, OWN, u);
    return fetch('/api/state', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (j) {
      var s = j.state || {}, keys = Object.keys(s).filter(function (k) { return KEYS.test(k); }), changed = false;
      syncedKeys().forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
      keys.forEach(function (k) { if (resolve(k, s[k] || null)) changed = true; });
      // 画面は読み込み時の保存で描いているので、合わせて変わった時は読み直す。
      // 止めるのは「読み直した直後のページ」の 1 回だけ（無限に読み直さない）。印はそのページで外すので、同じタブの 2 回目以降の同期でも
      // 読み直す（#156 3: 印がタブの間ずっと残り、ほかの端末の変更を取り込んでも古い画面のままで、古い画面から上書きしうる）
      var just = +(sessionStorage.getItem('gn-synced') || 0), now = Date.now();
      sessionStorage.removeItem('gn-synced');
      if (changed && !(now - just < 15000)) { sessionStorage.setItem('gn-synced', String(now)); location.reload(); }
    });
  }
  function post(url, method, keepLocal) {
    // 送りかけの変更を送り切ってから（最長 3 秒）
    var done = Promise.race([flush(false), new Promise(function (r) { setTimeout(r, 3000); })]);
    return done.then(function () { return fetch(url, { method: method, credentials: 'same-origin' }); }).then(function () {
      me = false; forget(keepLocal); sessionStorage.removeItem('gn-synced'); location.reload();
    });
  }
  // メニュー（本体の #sheet・旅マップの #gmenu）の一番上にログイン・ログアウト
  function menu() {
    var ul = document.querySelector('#sheet ul, #gmenu ul');
    if (!ul || ul.querySelector('.acct')) return;
    var li = document.createElement('li'); li.className = 'acct';
    var back = encodeURIComponent(location.pathname + location.hash);
    // ログインは小さなカプセル、右に「アカウントを作成」。どちらも Google の画面へ（初めての人はそこで作られる）
    var g = '/api/auth/google?back=' + back;
    li.innerHTML = me
      ? '<div class="acr"><a class="pill" href="#" data-out>ログアウト</a><button type="button" class="acx" data-del>アカウントを削除</button></div>'
        + '<div class="acr"><span></span><button type="button" class="acx" data-outall>ほかの端末からもログアウト</button></div>'
        + mailRow()
        + '<p class="acn">Google でログイン中。保存と旅程はほかの端末でも見られます。ログアウトすると、この端末からは保存と旅程が消えます（もう一度ログインすると戻ります）。</p>'
      : '<div class="acr"><a class="pill on" href="' + g + '">ログイン</a><a class="acx" href="' + g + '&new=1">アカウントを作成</a></div>'
        + '<p class="acn">Google アカウントで。保存と旅程を、スマホと PC など別の端末でも見られます。メールアドレスは、アカウントの管理と大切なお知らせに使います。</p>';
    // 旅マップのメニューは一番下にログイン（12-22 前田さん）。本体のメニューは今まで通り一番上
    var at = document.getElementById('gacct');
    if (at) {
      // 旅マップは右上の人のアイコンの中に「無料アカウントを作成」と「ログイン」（12-28 前田さん）。行き先は本体と同じ。12-28 改: 押す所は 1 つ「Google で続ける」（作成とログインは同じ Google の画面）。G は Google の正式のロゴ。見た目は旅マップ側の CSS
      if (!me) li.innerHTML = '<a class="acgo" href="' + g + '"><svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.570-4.220-13.470-9.910l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>Google で続ける</a>';
      at.replaceWith(li);
    } else ul.insertBefore(li, ul.firstChild);
    li.addEventListener('click', function (ev) {
      var mt = ev.target.closest('[data-mail]');
      if (mt) { ev.preventDefault(); setMail(mt.getAttribute('data-mail') === 'on').then(function () { li.remove(); menu(); }); return; }
      if (ev.target.closest('[data-out]')) { ev.preventDefault(); post('/api/auth/logout', 'POST', false); }
      if (ev.target.closest('[data-outall]') && confirm('この端末を含め、ログインしているすべての端末からログアウトします。よろしいですか？')) post('/api/auth/logout?all=1', 'POST', false);
      if (ev.target.closest('[data-del]') && confirm('アカウントと、サーバーに保存した内容を削除します。この端末の保存は残ります。よろしいですか？')) post('/api/me', 'DELETE', true);
    });
  }
  // お知らせのメール（#396）。メールアドレスがある人は受け取る・止めるの切り替え、無い既存の人は Google の確認を通って記録する
  function mailRow() {
    var back = encodeURIComponent(location.pathname + location.hash);
    if (mail === 'none') return '<div class="acr"><span class="acm">季節のお便り（メール）</span><a class="acx" href="/api/auth/google?mail=1&back=' + back + '">受け取りを希望する</a></div>';
    return '<div class="acr"><span class="acm">季節のお便り: ' + (mail === 'on' ? '受け取る' : '受け取らない') + '</span><button type="button" class="acx" data-mail="' + (mail === 'on' ? 'off' : 'on') + '">' + (mail === 'on' ? '止める' : '受け取る') + '</button></div>';
  }
  function setMail(on) {
    return fetch('/api/mail', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on: on }) })
      .then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j && j.mail) mail = j.mail; });
  }
  // ログイン中の人に 1 回だけ出すお知らせ（#396）。新規登録の直後は「お知らせのメール」の選択、既存の人はメールアドレスの扱いの変更
  function notice(kind) {
    if (document.getElementById('gn-mailn')) return;
    var d = document.createElement('dialog'); d.id = 'gn-mailn'; d.className = 'mailn'; d.tabIndex = -1; d.autofocus = true;  // 開いた時は面に焦点を置く（リンクに枠を出さない。Tab で移れば枠が出る）
    var back = encodeURIComponent(location.pathname + location.hash);
    // 編集部から読者への招待状（2027-01-01 前田さん）: 角丸・枠線・影なし、見出しは特集と同じ明朝、閉じるは右上
    var head = '<div class="mt"><span class="mlogo">goodnorm</span><button type="button" class="mx" data-no aria-label="閉じる"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>';
    d.innerHTML = kind === 'new'
      ? head + '<h2 class="mh">暮らしと旅の、<br>季節のお便り。</h2>'
        + '<p class="md">新しい特集、旅先で出会った場所、暮らしの中で見つけた素敵なものをお届けします。</p>'
        + '<button type="button" class="mp" data-yes>お便りを受け取る</button><button type="button" class="ml" data-no>今は受け取らない</button>'
        + '<p class="mf">配信設定はいつでも変更できます。</p>'
      : head + '<h2 class="mh">メールアドレスの取り扱いについて</h2>'
        + '<p class="md">今後、新しい特集や旅の情報をお届けするため、希望される方のメールアドレスを取得する機能を追加します。</p>'
        + '<p class="md">メールの受け取りは任意です。登録しなくても、これまでどおり保存や旅程作成の機能をご利用いただけます。</p>'
        + '<p class="md"><a class="mk" href="/privacy/">プライバシーポリシーの変更内容</a></p>'
        + '<a class="mp" href="/api/auth/google?mail=1&back=' + back + '">メールの受け取りを希望する</a><button type="button" class="ml" data-no>今は登録しない</button>';
    d.addEventListener('click', function (e) {
      if (e.target.closest('[data-yes]')) { setMail(true).then(function () { d.close(); d.remove(); }); }
      if (e.target.closest('[data-no]')) {
        if (kind === 'old') fetch('/api/mail', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notice: 'later' }) });
        d.close(); d.remove();
      }
    });
    document.body.appendChild(d); d.showModal(); d.focus();
  }
  var css = document.createElement('style');
  css.textContent = '.acct{padding:14px 0 4px}.acct .acr{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 2px}.acct .acr+.acr{margin-top:8px}'
    + '.acct .pill{display:inline-block;padding:6px 18px;border:1px solid currentColor;border-radius:999px;font-size:13px;line-height:1.4;letter-spacing:.04em;text-decoration:none;color:inherit}.acct .pill.on{background:var(--ac,#111);border-color:var(--ac,#111);color:var(--aci,#fff)}'
    + '.acct .acx{border:0;background:none;padding:0;font:inherit;font-size:12px;color:#767676;text-decoration:underline;cursor:pointer}'
    + '.acct .acn{display:block;margin:10px 2px 18px;font-size:12px;line-height:1.7;color:#767676}.acct .acm{font-size:13px}'
    + '.mailn{width:min(92vw,440px);max-width:none;border:0;border-radius:0;box-shadow:none;padding:24px 36px 24px;background:#fff;color:#111;font-size:14px;line-height:1.9}.mailn::backdrop{background:rgba(0,0,0,.35)}.mailn:focus{outline:0}'
    + '.mailn .mt{display:flex;align-items:center;justify-content:space-between;margin:0 -10px 28px 0}.mailn .mlogo{font-size:20px;font-weight:600;letter-spacing:-.01em}'
    + '.mailn .mx{display:flex;align-items:center;justify-content:center;width:40px;height:40px;border:0;background:none;padding:0;color:#111;cursor:pointer}.mailn .mx svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round}'
    + '.mailn .mh{margin:0 0 16px;font-family:"Hiragino Mincho ProN","Yu Mincho","YuMincho","Noto Serif JP",serif;font-size:24px;font-weight:500;line-height:1.55;letter-spacing:.04em}'
    + '.mailn .md{margin:0 0 14px;color:#555}.mailn .mk{color:#767676;font-size:13px}'
    + '.mailn .mp{display:flex;align-items:center;justify-content:center;width:100%;min-height:52px;margin-top:22px;border:0;border-radius:0;background:#111;color:#fff;font:inherit;font-size:15px;letter-spacing:.04em;text-decoration:none;cursor:pointer}'
    + '.mailn .ml{display:block;width:100%;margin-top:4px;padding:14px 0;border:0;background:none;font:inherit;font-size:14px;color:#555;cursor:pointer}'
    + '.mailn .mf{margin:2px 0 0;text-align:center;font-size:12px;color:#767676}';
  document.head.appendChild(css);
  // ログイン直後だけ callback が置く目印（signup / login）。GA4 に 1 回送って消す（KPI: 登録者数・#267）
  var ev = (document.cookie.match(/(?:^|;\s*)gn_ev=(signup|login)/) || [])[1];
  if (ev) {
    document.cookie = 'gn_ev=; Path=/; Secure; SameSite=Lax; Max-Age=0';
    var send = function () { try { if (window.gtag && localStorage.getItem('gn_internal') !== '1') gtag('event', ev === 'signup' ? 'sign_up' : 'login', { method: 'Google' }); } catch (e) {} };
    if (document.readyState === 'complete') send(); else addEventListener('load', send);
  }
  // ログインした端末にだけ目印の Cookie がある。無い人（ほとんどの閲覧）は /api を呼ばない＝ Functions の無料枠を使わない
  if (!/(?:^|;\s*)gn_in=1/.test(document.cookie)) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', menu); else menu(); return; }
  fetch('/api/me', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : { in: false }; })
    .then(function (j) {
      me = !!j.in && typeof j.u === 'string' && !!j.u;
      if (me) { mail = ['none', 'off', 'on'].indexOf(j.mail) >= 0 ? j.mail : 'none'; ask = j.ask === true; }
      menu();
      // 新規登録の直後（メールアドレスあり・まだ OFF）は受け取るかを 1 回だけ聞く。既存の人で、まだお知らせを見ていない人にはお知らせ（#396）。
      // 同期を先に始め、お知らせが失敗しても同期は止めない
      var done = me ? sync(j.u) : null;
      try { if (me && ev === 'signup' && mail === 'off') notice('new'); else if (me && ask) notice('old'); } catch (e) {}
      return done;
    })
    .catch(function () {}); // /api が無い所（旅マップ単体のプレビュー）では何もしない
  if (window.__gnSyncTest) window.__gnSyncTest({ flush: flush, post: post, menu: menu });  // ops/sync_test.mjs から操作するためだけ（本番では無い）
})();
