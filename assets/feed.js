// 無限スクロール: 「次のページ」リンク（クロール可能な通常リンク）を、画面の下に来たら読み込んで足す。
// JS が無い環境やクローラーは、リンクをたどって全ページに行ける。
(function () {
  var grid = document.querySelector('[data-feed]');
  var more = document.querySelector('[data-next]');
  if (!grid || !more || !('IntersectionObserver' in window)) return;
  var busy = false;
  var io = new IntersectionObserver(function (es) {
    if (!es[0].isIntersecting || busy || !more) return;
    busy = true;
    fetch(more.href).then(function (r) { return r.text(); }).then(function (t) {
      var doc = new DOMParser().parseFromString(t, 'text/html');
      doc.querySelectorAll('[data-feed] > li').forEach(function (li) { grid.appendChild(li); });
      var next = doc.querySelector('[data-next]');
      if (next) { more.href = next.getAttribute('href'); io.unobserve(more); io.observe(more); } else { io.disconnect(); more.remove(); more = null; }
      busy = false;
    }).catch(function () { busy = false; });
  }, { rootMargin: '800px 0px' });
  io.observe(more);
})();
