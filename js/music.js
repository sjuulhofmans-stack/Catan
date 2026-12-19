// Menumuziek: speelt (in een lus) zolang je in het menu/instellingen/lobby bent,
// fadet weg zodra een potje start. Browsers blokkeren geluid tot de eerste klik
// of toets; dan begint hij vanzelf.
const Music = (() => {
  const VOLUME = 0.5;
  const FADE_MS = 1500;
  const audio = new Audio("assets/music/lost-voices.mp3");
  audio.loop = true;
  audio.preload = "auto";
  audio.volume = 0;

  let wanted = false; // hoort er nu muziek te spelen?
  let fadeTimer = 0;

  // setInterval i.p.v. rAF: loopt ook door (trager) als het tabblad verborgen is
  function fadeTo(target, ms, done) {
    clearInterval(fadeTimer);
    const from = audio.volume, t0 = performance.now();
    fadeTimer = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      audio.volume = from + (target - from) * k;
      if (k >= 1) { clearInterval(fadeTimer); if (done) done(); }
    }, 30);
  }

  function tryPlay() {
    if (!wanted) return;
    audio.play().then(() => {
      removeUnlock();
      fadeTo(VOLUME, FADE_MS);
    }).catch(() => addUnlock()); // autoplay geblokkeerd: wacht op de eerste klik/toets
  }

  function onUnlock() { tryPlay(); }
  function addUnlock() {
    document.addEventListener("pointerdown", onUnlock, true);
    document.addEventListener("keydown", onUnlock, true);
  }
  function removeUnlock() {
    document.removeEventListener("pointerdown", onUnlock, true);
    document.removeEventListener("keydown", onUnlock, true);
  }

  return {
    start() {
      if (wanted) return;
      wanted = true;
      tryPlay();
    },
    stop() {
      wanted = false;
      removeUnlock();
      fadeTo(0, FADE_MS, () => { if (!wanted) audio.pause(); });
    },
    get playing() { return !audio.paused; },
    audio,
  };
})();
