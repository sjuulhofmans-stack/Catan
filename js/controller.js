// Telefoonkant. Er liggen twee telefoons naast het bord: "links" (spelers tl + bl) en "rechts" (tr + br).
// Beide liggen in de lengte met de onderkant naar de onderste spelers.
// Het bord bepaalt de fase en stuurt "state"-berichten:
//   phase "roll"   -> knop "Dobbelen"
//   phase "rolled" -> knop "Beurt eindigen", pas actief na lockMs (5 s)
// Is een speler aan jouw kant aan de beurt, dan toont deze telefoon het wapenschild + knop,
// gedraaid naar die speler (bovenste spelers: ondersteboven). Anders: "Nog niet aan de beurt",
// tweemaal, zodat beide spelers aan deze kant het kunnen lezen. Wisselen = in elkaar overvloeien.
const PREFIX = "hexbord-";
const SIDE_OF_SEAT = { tl: "links", bl: "links", tr: "rechts", br: "rechts" };
const $ = (id) => document.getElementById(id);

let peer = null;
let conn = null;
let mySide = null;
let ui = { phase: "waiting", player: null, unlockAt: 0 };
let countdownTimer = null;
let roomFull = false;

// Weergavestatus van het beurtscherm
let showingTurn = false;
let shownSeat = null;
let rot = 0;    // draaiing van het beurtscherm (veelvoud van 180)
let spins = 0;  // de zeshoek tolt bij elke nieuwe speler een stukje door

function setStatus(text) { $("status").textContent = text; }

function showJoin() {
  $("step-join").hidden = false;
  $("step-joined").hidden = true;
  $("btn-join").disabled = false;
}

// Bord weg (herladen, vastgelopen, potje later verder): 10 minuten lang elke 5 s opnieuw proberen met dezelfde code
let retryUntil = 0, retryTimer = null;
function retryLater() {
  if (Date.now() > retryUntil) return false;
  setStatus("Het bord is even weg. Opnieuw verbinden…");
  clearTimeout(retryTimer);
  retryTimer = setTimeout(join, 5000);
  return true;
}

function join() {
  clearTimeout(retryTimer);
  const code = $("code").value.trim().toUpperCase();
  if (code.length !== 4) { setStatus("Vul een code van 4 letters in."); return; }
  if (typeof Peer === "undefined") { setStatus("PeerJS kon niet laden. Is er internet?"); return; }

  setStatus("Verbinden…");
  roomFull = false;
  $("btn-join").disabled = true;
  clearInterval(heartbeat);
  peer?.destroy();
  peer = new Peer();

  peer.on("open", () => {
    // Na opnieuw verbinden het liefst dezelfde kant terug (metadata side)
    const c = conn = peer.connect(PREFIX + code, { reliable: true, metadata: mySide ? { side: mySide } : undefined });
    c.on("open", () => {
      setStatus("Verbonden");
      lastFromBoard = Date.now();
      retryUntil = Date.now() + 10 * 60000;
      clearInterval(heartbeat);
      heartbeat = setInterval(beat, 2000);
    });
    c.on("data", (msg) => { lastFromBoard = Date.now(); retryUntil = lastFromBoard + 10 * 60000; if (msg?.type !== "pong") onMessage(msg); });
    c.on("close", () => {
      if (c !== conn) return; // oude verbinding na opnieuw verbinden
      clearInterval(heartbeat);
      if (!roomFull) setStatus("Verbinding verbroken.");
      showJoin();
      if (!roomFull) retryLater();
    });
  });

  peer.on("error", (err) => {
    setStatus(err.type === "peer-unavailable" ? "Room niet gevonden. Klopt de code?" : `Fout: ${err.type}`);
    showJoin();
    if (err.type !== "browser-incompatible") retryLater();
  });

  keepScreenAwake();
}

// Hartslag (zoals de hosttelefoon): elke 2 s een ping, het bord antwoordt. 8 s niets gehoord (scherm uit,
// wifi weg) = opnieuw verbinden. Zo laat het bord een weggevallen telefoon ook los en kan een nieuwe scannen.
let heartbeat = null, lastFromBoard = 0;
const SILENT_MS = 8000;
function beat() {
  if (Date.now() - lastFromBoard > SILENT_MS) { setStatus("Opnieuw verbinden…"); join(); return; }
  if (conn?.open) conn.send({ type: "ping" });
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && heartbeat && Date.now() - lastFromBoard > SILENT_MS) join();
});

function onMessage(msg) {
  switch (msg.type) {
    case "welcome":
      mySide = msg.side;
      $("step-join").hidden = true;
      $("step-joined").hidden = false;
      setStatus("");
      render();
      break;
    case "full":
      roomFull = true; // de melding niet laten overschrijven als het bord de verbinding sluit
      clearInterval(heartbeat);
      setStatus("Deze room is al vol.");
      showJoin();
      break;
    case "state":
      ui = { phase: msg.phase, player: msg.player, unlockAt: Date.now() + (msg.lockMs || 0), setup: msg.setup || null, treasureRoads: msg.treasureRoads || 0, metroWait: Boolean(msg.metroWait), winner: msg.winner?.name ?? null, shared: msg.diceMode === "one" };
      render();
      break;
  }
}

// Donkere of lichte tekst, afhankelijk van de spelerskleur
function textOn(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.6 ? "#1a1a1a" : "#ffffff";
}

function isTopSeat(seat) { return seat === "tl" || seat === "tr"; }

function render() {
  const p = ui.player;
  // Zonder stoel (oud bord) of met één gedeelde dobbeltelefoon mag deze telefoon altijd bedienen
  const mine = Boolean(p) && (ui.shared || !p.seat || SIDE_OF_SEAT[p.seat] === mySide);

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
    w.querySelector(".who-text").textContent = p ? `${p.name} is aan zet` : (mySide ? `Telefoon ${mySide}` : "");
  });
  document.querySelector("#screen-wait .seal .hex-fill").setAttribute("fill", p ? p.color : "#2b302e");
  shownSeat = null;
}

function renderButton() {
  clearTimeout(countdownTimer);
  const btn = $("btn-action");
  if (ui.winner) {
    setButtonText(btn, "Beurt eindigen", `${ui.winner} wint!`);
    btn.disabled = true;
  } else if (ui.metroWait) {
    setButtonText(btn, ui.phase === "roll" ? "Dobbelen" : "Beurt eindigen", "host plaatst eerst de metropool");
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
    } else if (ui.treasureRoads > 0) {
      // Schat: eerst de gratis straten bouwen (host)
      setButtonText(btn, "Beurt eindigen", `host bouwt eerst ${ui.treasureRoads === 2 ? "2 straten" : "1 straat"}`);
      btn.disabled = true;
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

$("btn-action").addEventListener("click", () => {
  if (!conn?.open) return;
  if (ui.phase === "roll" || ui.phase === "startroll") conn.send({ type: "roll" });
  else if (ui.phase === "rolled" || ui.phase === "setup") conn.send({ type: "endTurn" });
  $("btn-action").disabled = true; // wacht op de nieuwe status van het bord
  navigator.vibrate?.(40);
});

// Scherm niet laten uitgaan tijdens het spel
async function keepScreenAwake() {
  try { await navigator.wakeLock?.request("screen"); } catch { /* niet ondersteund: geen probleem */ }
}

$("btn-join").addEventListener("click", join);
$("code").addEventListener("keydown", (e) => { if (e.key === "Enter") join(); });

// Code uit de QR-link: meteen joinen
const roomFromUrl = new URLSearchParams(location.search).get("room");
if (roomFromUrl) {
  $("code").value = roomFromUrl;
  join();
}
