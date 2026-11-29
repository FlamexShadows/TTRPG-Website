// Spell list: light up the school you are reading in the sidebar.
// Clicking a school scrolls smoothly on its own (scroll-behavior: smooth in styles.css).
(function () {
  var links = Array.prototype.slice.call(document.querySelectorAll(".school-nav a"));
  var sections = links
    .map(function (a) { return document.querySelector(a.getAttribute("href")); })
    .filter(Boolean);
  var ticking = false;
  function mark() {
    ticking = false;
    var y = window.scrollY + 150;
    var current = null;
    // Schools sit two to a row, so take the first school of the lowest row above the line.
    sections.forEach(function (s) { if (s.offsetTop <= y && (!current || s.offsetTop > current.offsetTop)) current = s; });
    links.forEach(function (a) {
      a.classList.toggle("active", !!current && a.getAttribute("href") === "#" + current.id);
    });
  }
  window.addEventListener("scroll", function () {
    if (!ticking) { ticking = true; window.requestAnimationFrame(mark); }
  }, { passive: true });
  // Opening or closing a school moves the ones below it.
  sections.forEach(function (s) { s.addEventListener("toggle", mark); });
  // A school picked in the sidebar opens before the page scrolls to it.
  links.forEach(function (a) {
    a.addEventListener("click", function () {
      var s = document.querySelector(a.getAttribute("href"));
      if (s) s.open = true;
    });
  });
  // The same for an address like spells-complete.html#pyromancy.
  function openFromHash() {
    var id = window.location.hash.slice(1);
    var s = sections.filter(function (x) { return x.id === id; })[0];
    if (s && !s.open) {
      s.open = true;
      s.scrollIntoView();
    }
  }
  window.addEventListener("hashchange", openFromHash);
  openFromHash();
  mark();
})();
