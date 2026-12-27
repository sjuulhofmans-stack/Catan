// Updatemenu: knop rechtsboven in het startmenu, paneel schuift van rechts over het scherm.
// Inhoud: js/updates-data.js. De lijst scrolt; na een stukje scrollen verschijnt de knop "Naar boven".
(() => {
  const $ = (id) => document.getElementById(id);
  const layer = $("updates"), list = $("up-list"), btn = $("btn-updates"), menu = $("screen-menu");
  let isOpen = false;

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  };

  function build() {
    const all = window.UPDATES;
    all.forEach((u, i) => {
      const li = el("li", "up-item");
      const head = el("div", "up-head");
      const date = new Date(u.d + "T12:00:00").toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" });
      head.append(el("b", "up-nr", "Versie " + (all.length - i)), el("span", "up-date", date));
      const points = el("ul", "up-points");
      u.p.forEach((t) => points.append(el("li", "", t)));
      li.append(head, el("h3", "", u.t), el("p", "", u.w), points);
      list.append(li);
    });
  }

  function setOpen(on) {
    if (on === isOpen) return;
    isOpen = on;
    if (on) {
      if (!list.children.length) build();
      list.scrollTop = 0;
    }
    layer.classList.toggle("open", on);
    layer.inert = !on;
    menu.inert = on; // Tab blijft in het paneel
    (on ? $("up-close") : btn).focus({ preventScroll: true });
  }

  btn.addEventListener("click", () => setOpen(true));
  $("up-close").addEventListener("click", () => setOpen(false));
  layer.addEventListener("click", (e) => { if (e.target === layer) setOpen(false); });

  // Knop "Naar boven": pas zichtbaar als je een stukje naar beneden bent
  const toTop = $("up-totop");
  list.addEventListener("scroll", () => toTop.classList.toggle("show", list.scrollTop > list.clientHeight / 2), { passive: true });
  toTop.addEventListener("click", () => {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
    list.focus({ preventScroll: true }); // de knop verdwijnt zo
  });

  document.addEventListener("keydown", (e) => { if (isOpen && e.key === "Escape") setOpen(false); });
})();
