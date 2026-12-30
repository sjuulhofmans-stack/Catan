// Lobby aan de bordkant: opent een PeerJS-room en beheert de telefoon-slots.
// De bordpagina is de "server"; telefoons verbinden met peer-id PREFIX + roomcode.
// Slots: "links" en "rechts" (dobbeltelefoons) en "host" (hosttelefoon, host.html: joint met metadata { role: "host" }).
const Lobby = (() => {
  const PREFIX = "hexbord-";
  const SIDES = ["links", "rechts"];
  const ROLES = [...SIDES, "host"];
  const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // zonder I en O (verwarring met 1/0)

  const RETRY_MS = 3000; // server niet bereikbaar (geen internet): zo vaak opnieuw proberen

  let peer = null;
  let session = 0; // telt elke gesloten room (een nieuwe poging voor de oude code vervalt dan)
  let handlers = {};
  let started = false;
  let openSides = [...SIDES]; // dobbeltelefoons die mogen joinen (1 telefoon: alleen "links"; geen: geen)

  // Keuze in de lobby: welke dobbelplekken open staan. Al verbonden telefoons blijven verbonden.
  function setSides(list) {
    openSides = SIDES.filter((s) => list.includes(s));
  }
  const slots = Object.fromEntries(ROLES.map((s) => [s, null]));

  function randomCode() {
    let code = "";
    for (let i = 0; i < 4; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    return code;
  }

  function open(h) {
    handlers = h;
    started = false;
    if (typeof Peer === "undefined") {
      handlers.onStatus("PeerJS kon niet laden. Is er internet?");
      return;
    }
    createPeer(h.code);
  }

  // De server houdt een code na het sluiten nog ±1 minuut vast, behalve voor wie zich met hetzelfde token meldt.
  // Daarom één vast token per browser: dan krijgt dit bord zijn oude code meteen terug, ook na een crash.
  const TOKEN_KEY = "hexbord-room-token";
  let myToken = null;
  function token() {
    if (myToken) return myToken;
    try { myToken = localStorage.getItem(TOKEN_KEY); } catch { /* opslag geblokkeerd */ }
    if (!myToken) {
      myToken = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
      try { localStorage.setItem(TOKEN_KEY, myToken); } catch { /* opslag geblokkeerd */ }
    }
    return myToken;
  }

  // wanted = roomcode van een bewaard potje: telefoons die nog openstaan vinden het bord dan vanzelf terug.
  // Lukt dat een paar keer niet, dan een nieuwe code.
  function createPeer(wanted = null, tries = 4) {
    const code = wanted || randomCode(), mine = session;
    const me = peer = new Peer(PREFIX + code, { token: token() });
    peer.on("open", () => handlers.onRoom(code));
    peer.on("connection", onConnection);
    // Internet even weg: de verbonden telefoons merken niets, maar nieuwe kunnen er pas weer bij als de server de room kent.
    // Alleen de open room: destroy() meldt ook "disconnected", en opnieuw verbinden zou dan de oude code bezet houden
    peer.on("disconnected", () => setTimeout(() => { if (me === peer && me.disconnected && !me.destroyed) me.reconnect(); }, RETRY_MS));
    peer.on("error", (err) => {
      if (me !== peer) return; // room intussen gesloten
      if (err.type === "unavailable-id") { // code bezet: nieuwe
        peer = null;
        me.destroy();
        if (wanted && tries > 0) setTimeout(() => { if (mine === session) createPeer(wanted, tries - 1); }, 1500);
        else createPeer();
        return;
      }
      handlers.onStatus("Geen verbinding met de server. Is er internet? Opnieuw proberen…");
      // Ging het bij het openen al mis, dan geeft PeerJS het op: zelf een nieuwe poging
      setTimeout(() => { if (mine === session && me === peer && me.destroyed) createPeer(code, tries); }, RETRY_MS);
    });
  }

  function onConnection(conn) {
    conn.on("open", () => {
      const wantsHost = conn.metadata?.role === "host";
      // Een nieuwe hosttelefoon neemt de plek over: de oude is dan weggevallen (scherm uit, wifi weg),
      // vaak zonder dat de verbinding netjes sluit. Zo kun je altijd opnieuw scannen en verder spelen.
      if (wantsHost && slots.host) {
        const old = slots.host;
        old.side = null; // berichten en "close" van de oude verbinding tellen niet meer
        slots.host = null;
        // Eerst zeggen dat hij vervangen is, anders verbindt hij zelf opnieuw en pakt hij de plek weer terug
        try { old.send({ type: "replaced" }); } catch {}
        setTimeout(() => { try { old.close(); } catch {} }, 500);
      }
      // Dobbeltelefoon die opnieuw verbindt of herladen is (zelfde id): meteen zijn eigen plek terug. Anders vraagt hij zijn
      // oude kant; is die nog bezet door een verbinding die al even stil is (weggevallen), dan neemt hij hem over.
      const { side: want, id } = conn.metadata ?? {};
      const own = id && !wantsHost ? SIDES.find((s) => slots[s]?.metadata?.id === id) : null;
      const stale = !wantsHost && openSides.includes(want) && slots[want]?.pinging && Date.now() - slots[want].lastSeen > 4000 ? want : null;
      const back = own ?? stale;
      if (back) {
        const old = slots[back];
        old.side = null;
        slots[back] = null;
        try { old.send({ type: "replaced" }); } catch {} // staat dezelfde telefoon nog ergens open, dan niet om de plek vechten
        setTimeout(() => { try { old.close(); } catch {} }, 500);
      }
      const side = wantsHost ? "host"
        : back && openSides.includes(back) ? back
        : (openSides.includes(want) && !slots[want] ? want : openSides.find((s) => !slots[s]));
      if (!side) {
        conn.send({ type: "full" });
        setTimeout(() => conn.close(), 500);
        return;
      }
      conn.side = side;
      conn.lastSeen = Date.now();
      slots[side] = conn;
      conn.send({ type: "welcome", side, started });
      handlers.onSlots(getSlots());
      handlers.onJoin?.(side);
    });
    conn.on("data", (msg) => {
      conn.lastSeen = Date.now();
      // Alleen antwoorden zolang deze verbinding een plek heeft: een afgevallen telefoon hoort niets en verbindt opnieuw
      if (msg?.type === "ping") { conn.pinging = true; if (conn.side && conn.open) conn.send({ type: "pong" }); return; }
      if (conn.side) handlers.onMessage(conn.side, msg);
    });
    conn.on("close", () => {
      if (conn.side && slots[conn.side] === conn) {
        slots[conn.side] = null;
        handlers.onSlots(getSlots());
      }
    });
  }

  // Hartslag: een telefoon die pingt (de hosttelefoon) en 8 s stil is, is weggevallen. WebRTC meldt dat
  // zelf vaak nooit (tab dicht, scherm uit, wifi weg), dan zou het slot bezet blijven.
  const SILENT_MS = 8000;
  setInterval(() => {
    for (const s of ROLES) {
      const c = slots[s];
      if (!c?.pinging || Date.now() - c.lastSeen < SILENT_MS) continue;
      c.side = null;
      slots[s] = null;
      try { c.close(); } catch {}
      handlers.onSlots?.(getSlots());
    }
  }, 2000);

  function getSlots() {
    return Object.fromEntries(ROLES.map((s) => [s, Boolean(slots[s])]));
  }

  function broadcast(msg) {
    for (const conn of Object.values(slots)) if (conn && conn.open) conn.send(msg);
  }

  function send(role, msg) {
    const conn = slots[role];
    if (conn && conn.open) conn.send(msg);
  }

  function markStarted() {
    started = true; // de spelstatus zelf stuurt main.js via broadcast({ type: "state" })
  }

  function close() {
    for (const s of ROLES) { slots[s]?.close(); slots[s] = null; }
    session++;
    const old = peer;
    peer = null;
    old?.destroy();
  }

  return { SIDES, ROLES, open, close, broadcast, send, markStarted, getSlots, setSides };
})();
