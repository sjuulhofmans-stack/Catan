// Menumuziek: speelt (in een lus) zolang je in het menu/instellingen/lobby bent,
// fadet weg zodra een potje start. Browsers blokkeren geluid tot de eerste klik
// of toets; dan begint hij vanzelf. Speakerknop (.btn-music) zet hem aan/uit
// (onthouden in localStorage "hexbord-muziek").
const Music = (() => {
  const VOLUME = 0.5;
  const FADE_MS = 1500;
  const KEY = "hexbord-muziek";
  const audio = new Audio("assets/music/lost-voices.mp3");
  audio.loop = true;
  audio.preload = "auto";
  audio.volume = 0;

  let wanted = false; // hoort er nu muziek te spelen (menu)?
  let muted = false;
  try { muted = localStorage.getItem(KEY) === "0"; } catch { /* opslag geblokkeerd */ }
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

  function fadeOut() {
    fadeTo(0, FADE_MS, () => { if (!wanted || muted) audio.pause(); });
  }

  function tryPlay() {
    if (!wanted || muted) return;
    audio.play().then(() => {
      removeUnlock();
      if (wanted && !muted) fadeTo(VOLUME, FADE_MS);
    }).catch(() => addUnlock()); // autoplay geblokkeerd: wacht op de eerste klik/toets
  }

  // Eerste klik/toets: muziek starten, behalve als die klik de speakerknop zelf is
  function onUnlock(e) {
    if (e.target && e.target.closest && e.target.closest(".btn-music")) return;
    tryPlay();
  }
  function addUnlock() {
    document.addEventListener("pointerdown", onUnlock, true);
    document.addEventListener("keydown", onUnlock, true);
  }
  function removeUnlock() {
    document.removeEventListener("pointerdown", onUnlock, true);
    document.removeEventListener("keydown", onUnlock, true);
  }

  function updateButtons() {
    document.querySelectorAll(".btn-music").forEach((b) => {
      b.classList.toggle("muted", muted);
      b.setAttribute("aria-pressed", String(!muted));
      b.setAttribute("aria-label", b.title = muted ? "Muziek aan" : "Muziek uit");
    });
  }

  function setMuted(on) {
    muted = on;
    try { localStorage.setItem(KEY, on ? "0" : "1"); } catch { /* opslag geblokkeerd */ }
    updateButtons();
    if (on) { removeUnlock(); fadeOut(); }
    else tryPlay();
  }

  document.querySelectorAll(".btn-music").forEach((b) => b.addEventListener("click", () => setMuted(!muted)));
  updateButtons();

  return {
    start() {
      if (wanted) return;
      wanted = true;
      tryPlay();
    },
    stop() {
      wanted = false;
      removeUnlock();
      fadeOut();
    },
    setMuted,
    get muted() { return muted; },
    get playing() { return !audio.paused; },
    audio,
  };
})();
