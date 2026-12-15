// トップの特集の横スクロール: 矢印で 1 枚ずつ送る（指やトラックパッドではそのまま横に流せる）
document.querySelectorAll(".fcar").forEach(function (c) {
  var t = c.querySelector(".fctrack");
  if (!t) return;
  var cards = [].slice.call(t.querySelectorAll(".fcs"));
  c.querySelectorAll(".fcb").forEach(function (b) {
    b.addEventListener("click", function () {
      var base = cards[0].offsetLeft, x = t.scrollLeft, i = 0;
      cards.forEach(function (s, k) { if (Math.abs(s.offsetLeft - base - x) < Math.abs(cards[i].offsetLeft - base - x)) i = k; });
      i = Math.max(0, Math.min(cards.length - 1, i + Number(b.dataset.d)));
      t.scrollTo({ left: cards[i].offsetLeft - base, behavior: "smooth" });
    });
  });
});
