// Scherm aan houden tijdens een potje: het bord (niemand raakt de beamerlaptop aan), de host en de dobbeltelefoons.
// De browser laat los zodra de pagina even niet te zien is, en een iPhone geeft het pas na een tik op het scherm.
// Daarom bij terugkomen én bij elke tik of toets opnieuw vragen, zolang het nodig is.
const KeepAwake = (() => {
  let wanted = false, lock = null, asking = false;

  async function ask() {
    if (!wanted || lock || asking || document.visibilityState !== "visible") return;
    asking = true;
    try {
      const got = await navigator.wakeLock?.request("screen");
      if (got && wanted) {
        lock = got;
        got.addEventListener("release", () => { if (lock === got) lock = null; });
      } else got?.release();
    } catch { /* kan niet: oude browser, batterijspaarstand, of er is nog niet getikt */ }
    asking = false;
  }

  function on() { wanted = true; ask(); }
  function off() { wanted = false; lock?.release(); lock = null; }

  for (const type of ["visibilitychange", "click", "keydown"]) document.addEventListener(type, ask, true);

  return { on, off, get active() { return Boolean(lock); } };
})();
