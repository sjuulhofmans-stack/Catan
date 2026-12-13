// Lobby aan de bordkant: opent een PeerJS-room en beheert de telefoon-slots.
// De bordpagina is de "server"; telefoons verbinden met peer-id PREFIX + roomcode.
// Slots: "links" en "rechts" (dobbeltelefoons) en "host" (hosttelefoon, host.html: joint met metadata { role: "host" }).
const Lobby = (() => {
  const PREFIX = "hexbord-";
  const SIDES = ["links", "rechts"];
  const ROLES = [...SIDES, "host"];
  const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // zonder I en O (verwarring met 1/0)

  let peer = null;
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
    createPeer();
  }

  function createPeer() {
    const code = randomCode();
    peer = new Peer(PREFIX + code);
    peer.on("open", () => handlers.onRoom(code));
    peer.on("connection", onConnection);
    peer.on("disconnected", () => { if (peer && !peer.destroyed) peer.reconnect(); });
    peer.on("error", (err) => {
      if (err.type === "unavailable-id") { peer.destroy(); createPeer(); return; } // code bezet: nieuwe
      handlers.onStatus(`Verbindingsfout: ${err.type}`);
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
        try { old.close(); } catch {}
      }
      // Dobbeltelefoon die opnieuw verbindt, vraagt zijn oude kant terug. Is die nog bezet door een
      // verbinding die al even stil is (dezelfde telefoon, weggevallen), dan neemt hij die plek over.
      const want = conn.metadata?.side;
      if (!wantsHost && openSides.includes(want) && slots[want]?.pinging && Date.now() - slots[want].lastSeen > 4000) {
        const old = slots[want];
        old.side = null;
        slots[want] = null;
        try { old.close(); } catch {}
      }
      const side = wantsHost ? "host"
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
    peer?.destroy();
    peer = null;
  }

  return { SIDES, ROLES, open, close, broadcast, send, markStarted, getSlots, setSides };
})();
