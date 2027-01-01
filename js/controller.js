// Telefoonkant. Er liggen twee telefoons naast het bord: "links" (spelers tl + bl) en "rechts" (tr + br).
// Beide liggen in de lengte met de onderkant naar de onderste spelers.
// Het bord bepaalt de fase en stuurt "state"-berichten:
//   phase "roll"   -> knop "Dobbelen"
//   gold           -> gouden dobbelsteen: kies een steen om opnieuw te gooien, of laat ze liggen
//   phase "rolled" -> knop "Beurt eindigen", pas actief na lockMs (5 s)
// Is een speler aan jouw kant aan de beurt, dan toont deze telefoon het wapenschild + knop,
// gedraaid naar die speler (bovenste spelers: ondersteboven). Anders: "Nog niet aan de beurt",
// tweemaal, zodat beide spelers aan deze kant het kunnen lezen. Wisselen = in elkaar overvloeien.
// Verbinden, opnieuw verbinden en het joinscherm: js/phone-link.js.
const SIDE_OF_SEAT = { tl: "links", bl: "links", tr: "rechts", br: "rechts" };
const $ = (id) => document.getElementById(id);

let ui = { phase: "waiting", player: null, unlockAt: 0 };
let countdownTimer = null;
let goldPick = null; // gouden dobbelsteen: "red" of "yellow" aangetikt, null = laten liggen

// Weergavestatus van het beurtscherm
let showingTurn = false;
let shownSeat = null;
let rot = 0;    // draaiing van het beurtscherm (veelvoud van 180)
let spins = 0;  // de zeshoek tolt bij elke nieuwe speler een stukje door

function onMessage(msg) {
  switch (msg.type) {
    case "welcome":
      render();
      break;
    case "state":
      ui = { phase: msg.phase, player: msg.player, unlockAt: Date.now() + (msg.lockMs || 0), setup: msg.setup || null, wait: msg.wait?.button ?? null, winner: msg.winner?.name ?? null, shared: msg.diceMode === "one",
        gold: msg.gold && { ...msg.gold, until: Date.now() + msg.gold.ms } };
      if (!ui.gold) goldPick = null;
      render();
      break;
  }
}

function isTopSeat(seat) { return seat === "tl" || seat === "tr"; }

function render() {
  const p = ui.player;
  // Zonder stoel (oud bord) of met één gedeelde dobbeltelefoon mag deze telefoon altijd bedienen
  const mine = Boolean(p) && (ui.shared || !p.seat || SIDE_OF_SEAT[p.seat] === PhoneLink.side);

  if (mine) renderTurn(p);
  else renderWait(p);

  $("screen-turn").classList.toggle("show", mine);
  $("screen-wait").classList.toggle("show", !mine);
  showingTurn = mine;
}

function renderTurn(p) {
  const inner = $("turn-inner");
  const hex = $("turn-hex");
  // Gedeelde telefoon gaat van hand tot hand: niet ondersteboven draaien
  const target = !ui.shared && isTopSeat(p.seat) ? 180 : 0;

  if (!showingTurn) {
    // Scherm komt net tevoorschijn: meteen goed draaien, zonder animatie
    rot = target;
    inner.style.transition = "none";
    hex.style.transition = "none";
    inner.style.transform = `rotate(${rot}deg)`;
    hex.style.transform = `rotate(${spins * 120}deg)`;
    void inner.offsetWidth;
    inner.style.transition = "";
    hex.style.transition = "";
  } else if (p.seat !== shownSeat) {
    // Volgende speler aan dezelfde kant: zeshoek tolt, scherm draait mee als die aan de overkant zit
    if (((rot % 360) + 360) % 360 !== target) rot += 180;
    spins += 1;
    inner.style.transform = `rotate(${rot}deg)`;
    hex.style.transform = `rotate(${spins * 120}deg)`;
  }
  shownSeat = p.seat;

  hex.querySelector(".hex-fill").setAttribute("fill", p.color);
  fitText($("turn-name"), p.name);
  renderButton();
}

function renderWait(p) {
  clearTimeout(countdownTimer);
  const titles = document.querySelectorAll("#screen-wait .wait-title");
  const whos = document.querySelectorAll("#screen-wait .wait-who");
  titles.forEach((t) => { t.innerHTML = p ? "Nog niet<br>aan de beurt" : "Het spel<br>begint zo"; });
  whos.forEach((w) => {
    const chip = w.querySelector(".chip");
    chip.style.background = p ? p.color : "transparent";
    chip.hidden = !p;
    w.querySelector(".who-text").textContent = p ? `${p.name} is aan zet` : (PhoneLink.side ? `Telefoon ${PhoneLink.side}` : "");
  });
  document.querySelector("#screen-wait .seal .hex-fill").setAttribute("fill", p ? p.color : "#2b302e");
  shownSeat = null;
}

// Gouden dobbelsteen: de twee stenen van de worp; de gekozen steen wordt goud
const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] }; // vakjes van 3 × 3
function renderGold() {
  $("turn-inner").classList.toggle("asks-gold", Boolean(ui.gold));
  if (!ui.gold) return;
  document.querySelectorAll(".gold .die").forEach((b) => {
    const n = ui.gold[b.dataset.die];
    b.replaceChildren(...PIPS[n].map((c) => {
      const i = document.createElement("i");
      i.style.gridArea = `${Math.ceil(c / 3)} / ${((c - 1) % 3) + 1}`;
      return i;
    }));
    b.classList.toggle("on", goldPick === b.dataset.die);
    b.setAttribute("aria-pressed", goldPick === b.dataset.die);
    b.setAttribute("aria-label", `${b.dataset.die === "red" ? "Rode" : "Gele"} steen: ${n}`);
  });
}

function renderButton() {
  clearTimeout(countdownTimer);
  renderGold();
  const btn = $("btn-action");
  if (ui.gold) {
    const left = Math.ceil((ui.gold.until - Date.now()) / 1000);
    setButtonText(btn, goldPick ? "Gooi opnieuw" : "Laten liggen", left > 0 ? `nog ${left} s` : "");
    btn.disabled = left <= 0;
    if (left > 0) countdownTimer = setTimeout(renderButton, 200);
  } else if (ui.winner) {
    setButtonText(btn, "Beurt eindigen", `${ui.winner} wint!`);
    btn.disabled = true;
  } else if (ui.wait) {
    // Het bord zegt waarom het nog even wacht (busyReason in main.js)
    setButtonText(btn, ui.phase === "roll" ? "Dobbelen" : "Beurt eindigen", ui.wait);
    btn.disabled = true;
  } else if (ui.phase === "roll") {
    setButtonText(btn, "Dobbelen", "tik om te gooien");
    btn.disabled = false;
  } else if (ui.phase === "startroll") {
    setButtonText(btn, "Dobbelen", "wie begint? hoogste worp");
    btn.disabled = false;
  } else if (ui.phase === "setup") {
    // Opbouw: de host zet dorp + straat; pas daarna de beurt doorgeven
    const s = ui.setup;
    const nd = s?.needDorp ?? s?.need ?? 1, ns = s?.needStad ?? 0, n = s?.need ?? 1;
    const what = [nd && (nd === 2 ? "2 dorpen" : "dorp"), ns && "stad", n === 2 ? "2 straten" : "straat"].filter(Boolean).join(" + ");
    setButtonText(btn, "Beurt eindigen", s?.ready ? "klaar? geef de beurt door" : `host zet ${what}`);
    btn.disabled = !s?.ready;
  } else if (ui.phase === "rolled") {
    const left = Math.ceil((ui.unlockAt - Date.now()) / 1000);
    if (left > 0) {
      setButtonText(btn, "Beurt eindigen", `nog ${left} s`);
      btn.disabled = true;
      countdownTimer = setTimeout(renderButton, 200);
    } else {
      setButtonText(btn, "Beurt eindigen", "klaar? geef de beurt door");
      btn.disabled = false;
    }
  } else {
    setButtonText(btn, "Wachten…", "");
    btn.disabled = true;
  }
}

// Tekst op één regel; past hij niet, dan krimpt de letter (niet het vak)
function fitText(el, text) {
  if (el.textContent === text && el.dataset.fitW === String(el.clientWidth)) return;
  el.textContent = text;
  el.style.fontSize = "";
  let size = parseFloat(getComputedStyle(el).fontSize);
  while (el.scrollWidth > el.clientWidth && size > 12) {
    size -= 1;
    el.style.fontSize = `${size}px`;
  }
  el.dataset.fitW = String(el.clientWidth);
}

function setButtonText(btn, label, sub) {
  btn.querySelector(".btn-sub").textContent = sub;
  fitText(btn.querySelector(".btn-label"), label);
}

window.addEventListener("resize", () => {
  if (showingTurn && ui.player) {
    fitText($("turn-name"), ui.player.name);
    renderButton();
  }
});

document.querySelectorAll(".gold .die").forEach((b) => b.addEventListener("click", () => {
  if (!ui.gold) return;
  goldPick = goldPick === b.dataset.die ? null : b.dataset.die;
  navigator.vibrate?.(20);
  renderButton();
}));

$("btn-action").addEventListener("click", () => {
  if (ui.gold) {
    if (!PhoneLink.send({ type: "gold", die: goldPick })) return;
    ui.gold = goldPick = null;
    renderButton();
    $("btn-action").disabled = true; // wacht op de nieuwe status van het bord
    navigator.vibrate?.(40);
    return;
  }
  const type = { roll: "roll", startroll: "roll", rolled: "endTurn", setup: "endTurn" }[ui.phase];
  if (!type || !PhoneLink.send({ type })) return;
  $("btn-action").disabled = true; // wacht op de nieuwe status van het bord
  navigator.vibrate?.(40);
});

PhoneLink.start({ onMessage });
