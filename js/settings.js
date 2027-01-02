// Instellingenpagina: aantal spelers, plaatsen, namen, kleuren, timer (keuzeknoppen) en puntendoel (teller).
// Regels worden afgedwongen door de bediening zelf, zodat de instellingen altijd geldig zijn:
// - kleuren zijn uniek (een gekozen kleur wisselt met wie hem had)
// - bij 2 spelers zitten ze altijd schuin tegenover elkaar
// Elke wijziging wordt meteen bewaard (render), ook wie via Kiezen naar de kaarteditor gaat houdt namen en regels.
const Settings = (() => {
  const PHONE = matchMedia("(max-aspect-ratio: 4/5) and (max-width: 600px), (max-height: 500px) and (min-aspect-ratio: 4/5)"); // smal naamvak: alleen de kleur als voorbeeldnaam
  const COLORS = [
    { id: "wit", label: "Wit", hex: "#f1f1f1" },
    { id: "blauw", label: "Blauw", hex: "#2f6fff" },
    { id: "rood", label: "Rood", hex: "#e63946" },
    { id: "oranje", label: "Oranje", hex: "#ff8c1a" },
  ];
  const SEATS = [
    { id: "tl", label: "Linksboven" },
    { id: "tr", label: "Rechtsboven" },
    { id: "bl", label: "Linksonder" },
    { id: "br", label: "Rechtsonder" },
  ];
  const OPPOSITE = { tl: "br", br: "tl", tr: "bl", bl: "tr" };
  const DEFAULT_ACTIVE = { 2: ["tl", "br"], 3: ["tl", "tr", "br"], 4: ["tl", "tr", "bl", "br"] };
  const POINTS_MIN = 10;
  const POINTS_MAX = 30;
  const DANGERS = ["tsunami", "supervulkaan", "kraken", "tornado", "koopschip", "dorpsfeest"]; // speciale evenementen: Uit en Aan (#<naam>-mode in index.html), standaard aan
  const LEVELS = ["makkelijk", "gewoon", "moeilijk"]; // samenwerken (#coop-level)
  const STORAGE_KEY = "hexbord-settings";
  const CM_MIN = 30, CM_MAX = 300, CM_DEFAULT = 98; // beeldhoogte op tafel (tafel is 98 cm breed)

  const $ = (id) => document.getElementById(id);
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const colorById = (id) => COLORS.find((c) => c.id === id);

  function defaults() {
    return {
      playerCount: 4,
      seats: {
        tl: { active: true, name: "", color: "rood" },
        tr: { active: true, name: "", color: "blauw" },
        bl: { active: true, name: "", color: "wit" },
        br: { active: true, name: "", color: "oranje" },
      },
      host: "tl", // wie de hosttelefoon bedient (bouwen aangeven); altijd precies één actieve speler
      timer: { enabled: false, seconds: 120 },
      targetPoints: POINTS_MIN,
      scale: { real: false, cm: CM_DEFAULT },
      tsunami: true, // af en toe spoelt een golf vier kusttegels over (js/tsunami.js)
      supervulkaan: true, // elke derde uitbarsting van een vulkaan is een superuitbarsting (js/supervulkaan.js)
      kraken: true,       // wie dubbel gooit stuurt de Kraken op de boten van een ander af (js/kraken.js)
      tornado: true,      // af en toe brengt een tornado drie grondstoffen naar een bewoonde tegel (js/tornado.js)
      koopschip: true,    // af en toe legt er een ronde lang een schip aan om 1 tegen 1 te ruilen (js/koopschip.js)
      dorpsfeest: true,   // wie vijf worpen niets krijgt, krijgt een feest en een kaart naar keuze (js/feest.js)
      coopLevel: "gewoon", // samenwerken: "makkelijk", "gewoon" of "moeilijk" (js/samen.js)
      expansion: "basis", // "basis" of "bb" (Burchten en Barbaren: steden, ridders, Noormannen)
    };
  }
  const EXP_POINTS = { basis: 10, bb: 13 }; // puntendoel springt hierheen bij het wisselen van uitbreiding

  // Tegelmaat: "Passend" = eiland vult de schermhoogte; "9 cm" = echte tegelmaat, waarvoor het bord
  // moet weten hoe hoog het beeld op tafel is (fullscreen gemeten, in cm)
  function fixScale(s) {
    const sc = s.scale || {};
    s.scale = { real: !!sc.real, cm: clamp(Math.round(Number(sc.cm)) || CM_DEFAULT, CM_MIN, CM_MAX) };
  }

  // Host moet een actieve speler zijn; anders de eerste actieve (in de volgorde van SEATS)
  function fixHost(s) {
    if (!s.seats[s.host]?.active) s.host = SEATS.find((x) => s.seats[x.id].active)?.id ?? "tl";
  }

  // Vorige instellingen terughalen (alleen als ze nog geldig zijn)
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORAGE_KEY));
      const seats = s && s.seats && SEATS.map((x) => s.seats[x.id]);
      const colorsOk = seats && seats.every((x) => x && colorById(x.color)) &&
        new Set(seats.map((x) => x.color)).size === COLORS.length;
      const activeCount = seats && seats.filter((x) => x.active).length;
      if (colorsOk && [2, 3, 4].includes(s.playerCount) && activeCount === s.playerCount && s.timer) {
        if (s.playerCount === 2 && !SEATS.every((x) => s.seats[x.id].active === s.seats[OPPOSITE[x.id]].active)) {
          return defaults();
        }
        s.targetPoints = clamp(Number(s.targetPoints) || POINTS_MIN, POINTS_MIN, POINTS_MAX);
        fixHost(s);
        fixScale(s);
        s.expansion = s.expansion === "bb" ? "bb" : "basis";
        for (const k of DANGERS) s[k] = s[k] !== false;
        if (!LEVELS.includes(s.coopLevel)) s.coopLevel = "gewoon";
        return s;
      }
    } catch { /* geen of kapotte opslag */ }
    return defaults();
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* opslag geblokkeerd */ }
  }

  let state = load();

  // ---------- Acties ----------
  function setCount(n) {
    state.playerCount = n;
    for (const seat of SEATS) state.seats[seat.id].active = DEFAULT_ACTIVE[n].includes(seat.id);
    render();
  }

  function sitAt(seatId) { // 2 spelers: kies een diagonaal paar
    for (const seat of SEATS) state.seats[seat.id].active = seat.id === seatId || seat.id === OPPOSITE[seatId];
    render();
  }

  function makeEmpty(seatId) { // 3 spelers: deze hoek blijft leeg
    for (const seat of SEATS) state.seats[seat.id].active = seat.id !== seatId;
    render();
  }

  function setColor(seatId, colorId) {
    const other = SEATS.find((s) => state.seats[s.id].color === colorId);
    if (other) state.seats[other.id].color = state.seats[seatId].color; // wisselen
    state.seats[seatId].color = colorId;
    render();
  }

  // Naam uit de lijst (js/profiles.js); zit die naam al op een andere plek, dan wisselen de namen (net als bij de kleuren)
  function pickName(seatId) {
    const seated = SEATS.filter((s) => state.seats[s.id].active).map((s) => ({ name: state.seats[s.id].name, hex: colorById(state.seats[s.id].color).hex }));
    Profiles.openPicker(`Wie zit er ${SEATS.find((s) => s.id === seatId).label.toLowerCase()}?`, seated, (name) => {
      const other = SEATS.find((s) => s.id !== seatId && Profiles.same(state.seats[s.id].name, name));
      if (other) state.seats[other.id].name = state.seats[seatId].name;
      state.seats[seatId].name = name;
      render();
    }, state.seats[seatId].name);
  }

  // ---------- Weergave ----------
  function escapeHtml(text) {
    return text.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }

  // Vier vaste vakken in een vierkant (CSS-grid in .seat-map), elk even groot: niets schuift over elkaar
  function renderSeats() {
    for (const seat of SEATS) {
      const el = document.querySelector(`.seat[data-seat="${seat.id}"]`);
      const s = state.seats[seat.id];
      const color = colorById(s.color);
      el.classList.toggle("active", s.active);
      el.style.setProperty("--seat-color", color.hex);

      // 3 spelers: kruisje = deze hoek leeg maken
      const empty = state.playerCount === 3 && s.active
        ? `<button type="button" class="seat-x" data-action="empty" aria-label="Leeg maken" title="Leeg maken">×</button>` : "";

      el.innerHTML = `
        <div class="seat-head"><span class="seat-pos">${seat.label}</span>${empty}</div>
        ${s.active ? `
          <div class="seat-namebox">
            <input class="seat-name" type="text" maxlength="16" placeholder="${PHONE.matches ? color.label : `Naam (${color.label})`}" value="${escapeHtml(s.name)}" aria-label="Naam ${seat.label.toLowerCase()}">
            <button type="button" class="seat-pick" data-action="names" title="Kies uit de namen" aria-label="Kies een naam voor ${seat.label.toLowerCase()}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7"/></svg></button>
          </div>
          <div class="seat-foot">
            <div class="swatches">
              ${COLORS.map((c) => `<button type="button" class="swatch${c.id === s.color ? " selected" : ""}"
                data-color="${c.id}" style="--c:${c.hex}" title="${c.label}" aria-label="${c.label}"></button>`).join("")}
            </div>
            <label class="seat-host" title="Deze speler bedient de hosttelefoon (bouwen)"><input type="radio" name="host" value="${seat.id}"${state.host === seat.id ? " checked" : ""}><span>Host</span></label>
          </div>` : state.playerCount === 2
          ? `<button type="button" class="mm-btn seat-sit" data-action="sit">Hier zitten</button>`
          : `<p class="seat-empty">Vrije plek</p>`}
      `;
    }

    $("seat-hint").textContent = {
      2: "Jullie zitten schuin tegenover elkaar.",
      3: "Met × kies je welke hoek vrij blijft.",
      4: "",
    }[state.playerCount];
  }

  const TIMER_OPTIONS = [60, 120, 180, 300];

  function render() {
    fixHost(state); // na het wisselen van spelers/plaatsen blijft er altijd één host aangevinkt
    document.querySelectorAll("#player-count button").forEach((b) =>
      b.classList.toggle("selected", Number(b.dataset.count) === state.playerCount));
    renderSeats();
    // Timer: oude waarden (bijv. 0:45) naar de dichtstbijzijnde keuze
    if (!TIMER_OPTIONS.includes(state.timer.seconds)) {
      state.timer.seconds = TIMER_OPTIONS.reduce((a, b) => (Math.abs(b - state.timer.seconds) < Math.abs(a - state.timer.seconds) ? b : a));
    }
    const sec = state.timer.enabled ? state.timer.seconds : 0;
    document.querySelectorAll("#timer-mode button").forEach((b) => b.classList.toggle("selected", Number(b.dataset.sec) === sec));
    $("target-points-value").textContent = state.targetPoints;
    $("points-down").disabled = state.targetPoints <= POINTS_MIN;
    $("points-up").disabled = state.targetPoints >= POINTS_MAX;
    document.querySelectorAll("#tile-scale button").forEach((b) => b.classList.toggle("selected", (b.dataset.real === "1") === state.scale.real));
    $("screen-cm-value").textContent = `${state.scale.cm} cm`;
    $("cm-down").disabled = !state.scale.real || state.scale.cm <= CM_MIN;
    $("cm-up").disabled = !state.scale.real || state.scale.cm >= CM_MAX;
    $("scale-stepper").classList.toggle("off", !state.scale.real);
    // Uitbreiding: bij Burchten en Barbaren doen de ontwikkelingskaarten niet mee
    document.querySelectorAll("#expansion button").forEach((b) => b.classList.toggle("selected", b.dataset.exp === state.expansion));
    for (const k of DANGERS) {
      $(`${k}-mode`).querySelectorAll("button").forEach((b) => b.classList.toggle("selected", (b.dataset.on === "1") === state[k]));
      $(`${k}-mode`).closest(".mm-event").classList.toggle("off", !state[k]); // plaatje grijs
    }
    document.querySelectorAll("#coop-level button").forEach((b) => b.classList.toggle("selected", b.dataset.level === state.coopLevel));
    const bb = state.expansion === "bb" && !document.body.classList.contains("menu-coop"); // samenwerken is altijd het basisspel
    $("screen-settings").classList.toggle("exp-bb", bb);
    $("btn-devcards").disabled = bb;
    save();
  }

  function setExpansion(exp) {
    if (exp === state.expansion || !(exp in EXP_POINTS)) return;
    state.expansion = exp;
    state.targetPoints = EXP_POINTS[exp];
    render();
  }

  // ---------- Koppelen ----------
  function mount() {
    document.querySelectorAll("#player-count button").forEach((b) =>
      b.addEventListener("click", () => setCount(Number(b.dataset.count))));

    const map = $("seat-map");
    map.addEventListener("click", (e) => {
      const seatEl = e.target.closest(".seat");
      if (!seatEl) return;
      const seatId = seatEl.dataset.seat;
      const action = e.target.closest("[data-action]")?.dataset.action;
      const colorId = e.target.closest("[data-color]")?.dataset.color;
      if (action === "sit") sitAt(seatId);
      if (action === "empty") makeEmpty(seatId);
      if (action === "names") pickName(seatId);
      if (colorId) setColor(seatId, colorId);
    });
    map.addEventListener("change", (e) => {
      if (e.target.name === "host") { state.host = e.target.value; save(); }
    });
    map.addEventListener("input", (e) => {
      if (!e.target.classList.contains("seat-name")) return;
      state.seats[e.target.closest(".seat").dataset.seat].name = e.target.value; // geen render: focus blijft
      save();
    });

    $("timer-mode").addEventListener("click", (e) => {
      const b = e.target.closest("[data-sec]");
      if (!b) return;
      const sec = Number(b.dataset.sec);
      state.timer.enabled = sec > 0;
      if (sec > 0) state.timer.seconds = sec;
      render();
    });
    $("expansion").addEventListener("click", (e) => {
      const b = e.target.closest("[data-exp]");
      if (b) setExpansion(b.dataset.exp);
    });
    $("coop-level").addEventListener("click", (e) => {
      const level = e.target.closest("[data-level]")?.dataset.level;
      if (level) { state.coopLevel = level; render(); }
    });
    for (const k of DANGERS) {
      const set = (on) => { state[k] = on; render(); };
      $(`${k}-mode`).addEventListener("click", (e) => {
        const b = e.target.closest("[data-on]");
        if (b) set(b.dataset.on === "1");
      });
      $(`${k}-mode`).closest(".mm-event").querySelector(".mm-ev-pic").addEventListener("click", () => set(!state[k])); // tikken op het plaatje wisselt ook
    }
    const step = (d) => { state.targetPoints = clamp(state.targetPoints + d, POINTS_MIN, POINTS_MAX); render(); };
    $("points-down").addEventListener("click", () => step(-1));
    $("points-up").addEventListener("click", () => step(1));

    $("tile-scale").addEventListener("click", (e) => {
      const b = e.target.closest("[data-real]");
      if (!b) return;
      state.scale.real = b.dataset.real === "1";
      render();
    });
    // Beeldhoogte: per cm, ingedrukt houden loopt steeds sneller door
    const stepCm = (d) => { state.scale.cm = clamp(state.scale.cm + d, CM_MIN, CM_MAX); render(); };
    for (const [id, d] of [["cm-down", -1], ["cm-up", 1]]) {
      let timer = 0;
      const stop = () => clearTimeout(timer);
      $(id).addEventListener("pointerdown", (e) => {
        if ($(id).disabled || e.button !== 0) return;
        stepCm(d);
        let wait = 450;
        const again = () => { stepCm(d); wait = Math.max(50, wait * 0.8); timer = setTimeout(again, wait); };
        timer = setTimeout(again, wait);
      });
      ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => $(id).addEventListener(ev, stop));
      $(id).addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); stepCm(d); } });
    }

    render();
  }

  // Wat het spel nodig heeft
  function getConfig() {
    fixHost(state);
    save();
    return {
      host: state.host,
      players: SEATS.filter((s) => state.seats[s.id].active).map((s) => {
        const st = state.seats[s.id];
        const c = colorById(st.color);
        return { seat: s.id, name: st.name.trim() || c.label, colorId: c.id, color: c.hex };
      }),
      timer: { ...state.timer },
      targetPoints: clamp(state.targetPoints, POINTS_MIN, POINTS_MAX),
      expansion: state.expansion,
      coopLevel: state.coopLevel,
      tsunami: state.tsunami,
      supervulkaan: state.supervulkaan,
      tornado: state.tornado,
      koopschip: state.koopschip,
      dorpsfeest: state.dorpsfeest,
      kraken: state.kraken,
    };
  }

  // Tegelmaat voor het bord (main.js newBoard): { real, cm } = echte maat aan/uit, beeldhoogte op tafel
  const tileScale = () => ({ ...state.scale });

  // Samenwerken kan niet met z'n tweeën
  const needThree = () => { if (state.playerCount < 3) setCount(3); };

  return { mount, render, needThree, getConfig, tileScale, COLORS, SEATS };
})();
