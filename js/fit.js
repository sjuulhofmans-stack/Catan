// Schermen (menu, instellingen, lobby) en de hoofdkolom van de editor passen altijd op één scherm, zonder scrollen.
// Past de inhoud niet, dan krimpt alles in dat vak naar verhouding: menuschermen (.mm-screen) via --fit, waar hun
// maat --m mee rekent; de editorkolom met CSS zoom op de kinderen (zoom meet niet in elke browser hetzelfde).
// Werkt vanzelf: bij een andere venstermaat, nieuwe inhoud (spelers, slots, QR) en geladen plaatjes.
// (De scenariolijst in de editor mag wel scrollen en doet hier niet aan mee.)
(function () {
  const screens = [...document.querySelectorAll(".screen, .ed-view-main")];
  let queued = false;

  function flowKids(s) {
    return [...s.children].filter((k) => {
      const cs = getComputedStyle(k);
      return cs.display !== "none" && cs.position !== "absolute" && cs.position !== "fixed";
    });
  }

  function fitMenu(s) {
    s.style.removeProperty("--fit");
    let fit = 1;
    for (let i = 0; i < 5; i++) {
      const kids = flowKids(s), cs = getComputedStyle(s);
      if (!kids.length || !s.clientHeight) return;
      const row = cs.flexDirection === "row";
      const gaps = (parseFloat(row ? cs.columnGap : cs.rowGap) || 0) * (kids.length - 1);
      const hs = kids.map((k) => k.getBoundingClientRect().height);
      const ws = kids.map((k) => Math.max(k.getBoundingClientRect().width, k.scrollWidth));
      const sum = (a) => a.reduce((x, y) => x + y, 0) + gaps;
      const h = row ? Math.max(...hs) : sum(hs), w = row ? sum(ws) : Math.max(...ws);
      const availH = s.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const availW = s.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (h <= availH + 2 && w <= availW + 2) return; // 2 px speling: clientWidth/-Height zijn afgerond
      fit = Math.max(0.3, fit * Math.min(availH / h, availW / w) * 0.995);
      s.style.setProperty("--fit", fit.toFixed(4));
    }
  }

  function fitOne(s) {
    if (s.classList.contains("mm-screen")) { fitMenu(s); return; }
    const kids = flowKids(s);
    if (!kids.length) return;
    kids.forEach((k) => { k.style.zoom = ""; });

    const cs = getComputedStyle(s);
    const gap = parseFloat(cs.rowGap) || 0;
    const availH = s.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - gap * (kids.length - 1);
    const availW = s.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    // scrollWidth telt niet mee met de zoom (wordt juist groter als de zoom kleiner wordt): zelf omrekenen
    const size = (z) => {
      let h = 0, w = 0;
      for (const k of kids) {
        const r = k.getBoundingClientRect();
        h += r.height;
        w = Math.max(w, r.width, k.scrollWidth * z);
      }
      return [h, w];
    };
    let [h, w] = size(1);
    if (!h || !w) return; // vak staat uit (bijv. editor toont de scenario's)
    // 2 px speling: clientWidth/-Height zijn afgerond, breedtes niet (anders krimpt het om een halve pixel)
    if (h <= availH + 2 && w <= availW + 2) return;
    let z = Math.min(1, availH / h, availW / w);
    // Niet alles krimpt evenredig mee (vaste minima, clamp()): een paar keer bijstellen
    for (let i = 0; i < 4 && z < 1; i++) {
      z = Math.max(0.3, z * 0.99); // klein beetje marge tegen afronding
      kids.forEach((k) => { k.style.zoom = String(z); });
      [h, w] = size(z);
      const over = Math.max(h / availH, w / availW);
      if (over <= 1.002) break;
      z /= over;
    }
  }

  function fitAll() {
    queued = false;
    screens.forEach(fitOne);
  }

  function queue() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(fitAll);
  }

  window.addEventListener("resize", queue);
  document.fonts?.ready.then(queue);
  const mo = new MutationObserver(queue);
  screens.forEach((s) => {
    // alleen class/hidden: de zoom zelf (style) mag geen nieuwe meting starten
    mo.observe(s, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "hidden"] });
    s.addEventListener("load", queue, true); // logo, QR-plaatjes
  });
  queue();

  window.FitScreens = { refresh: queue };
})();
