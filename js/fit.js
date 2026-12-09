// Schermen (menu, instellingen, lobby) passen altijd op één scherm, zonder scrollen.
// Past de inhoud niet, dan krimpt alles in dat scherm naar verhouding (CSS zoom op de kinderen).
// Werkt vanzelf: bij een andere venstermaat, nieuwe inhoud (spelers, slots, QR) en geladen plaatjes.
(function () {
  const screens = [...document.querySelectorAll(".screen")];
  let queued = false;

  function fitOne(s) {
    const kids = [...s.children].filter((k) => {
      const cs = getComputedStyle(k);
      return cs.display !== "none" && cs.position !== "absolute" && cs.position !== "fixed";
    });
    if (!kids.length) return;
    kids.forEach((k) => { k.style.zoom = ""; });

    const cs = getComputedStyle(s);
    const gap = parseFloat(cs.rowGap) || 0;
    const availH = s.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - gap * (kids.length - 1);
    const availW = s.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    let h = 0, w = 0;
    for (const k of kids) {
      const r = k.getBoundingClientRect();
      h += r.height;
      w = Math.max(w, r.width, k.scrollWidth);
    }
    const f = Math.min(1, availH / h, availW / w);
    if (f < 1) {
      const z = String(Math.max(0.3, f * 0.99)); // klein beetje marge tegen afronding
      kids.forEach((k) => { k.style.zoom = z; });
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
