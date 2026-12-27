// Updatemenu: knop rechtsboven in het startmenu, paneel schuift van rechts over het scherm.
// Inhoud: js/updates-data.js. Nooit scrollen (projectregel): de versies worden over bladzijden verdeeld,
// zoveel als er op dit scherm passen. Bladeren: knoppen, pijltjestoetsen, muiswiel.
(() => {
  const $ = (id) => document.getElementById(id);
  const layer = $("updates"), list = $("up-list"), btn = $("btn-updates"), menu = $("screen-menu");
  const items = [];
  let pages = [], page = 0, isOpen = false;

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
      items.push(li);
    });
  }

  // Verdeel de versies over bladzijden; de bovenste versie die je zag blijft in beeld
  function layout() {
    const first = pages[page] ? pages[page][0] : 0;
    items.forEach((li) => { li.hidden = false; li.style.zoom = ""; });
    const room = list.clientHeight, gap = parseFloat(getComputedStyle(list).rowGap) || 0;
    pages = [];
    let used = Infinity;
    items.forEach((li, i) => {
      let h = li.getBoundingClientRect().height;
      if (h > room) { li.style.zoom = String(room / h * 0.98); h = room; } // heel laag scherm
      if (used + gap + h > room) { pages.push([]); used = h; }
      else used += gap + h;
      pages[pages.length - 1].push(i);
    });
    show(pages.findIndex((p) => p.includes(first)));
  }

  function show(n) {
    page = Math.max(0, Math.min(pages.length - 1, n));
    items.forEach((li, i) => { li.hidden = !pages[page].includes(i); });
    $("up-page").textContent = `${page + 1} / ${pages.length}`;
    $("up-first").disabled = $("up-newer").disabled = page === 0;
    $("up-last").disabled = $("up-older").disabled = page === pages.length - 1;
  }

  function setOpen(on) {
    if (on === isOpen) return;
    isOpen = on;
    if (on) {
      if (!items.length) build();
      page = 0;
      layout();
    }
    layer.classList.toggle("open", on);
    layer.inert = !on;
    menu.inert = on; // Tab blijft in het paneel
    (on ? $("up-close") : btn).focus({ preventScroll: true });
  }

  btn.addEventListener("click", () => setOpen(true));
  $("up-close").addEventListener("click", () => setOpen(false));
  layer.addEventListener("click", (e) => { if (e.target === layer) setOpen(false); });
  $("up-first").addEventListener("click", () => show(0));
  $("up-newer").addEventListener("click", () => show(page - 1));
  $("up-older").addEventListener("click", () => show(page + 1));
  $("up-last").addEventListener("click", () => show(pages.length - 1));

  document.addEventListener("keydown", (e) => {
    if (!isOpen) return;
    if (e.key === "Escape") setOpen(false);
    if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "PageDown") show(page + 1);
    if (e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "PageUp") show(page - 1);
    if (e.key === "Home") show(0);
    if (e.key === "End") show(pages.length - 1);
  });

  let wheelAt = 0;
  layer.addEventListener("wheel", (e) => {
    if (e.ctrlKey || !e.deltaY || performance.now() - wheelAt < 250) return; // één bladzijde per draai
    wheelAt = performance.now();
    show(page + Math.sign(e.deltaY));
  }, { passive: true });

  window.addEventListener("resize", () => { if (isOpen) layout(); });
  document.fonts?.addEventListener("loadingdone", () => { if (isOpen) layout(); });
})();
