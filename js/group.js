// Groep: de profielen en uitslagen (js/profiles.js) delen met andere laptops en telefoons, als online ranglijst.
// Wie de groepscode heeft, ziet alles en mag meeschrijven; zonder code is een groep niet te vinden (firestore.rules).
//
// Firestore: groups/<code> { created, ownerUid }, met daaronder
//   games/<id van het potje> { json (uitslag), at, by, updated } en names/<n-naam> { name, by, updated }
// Het bord werkt altijd met de kopie in de browser. Wat daar verandert staat in d.out tot het online is, dus zonder
// internet spelen kan gewoon. sync(): eerst d.out versturen, dan alles ophalen; online is daarna de baas.
// Firebase zelf (laden, anoniem inloggen): js/online-maps.js.
const Group = (() => {
  const $ = (id) => document.getElementById(id);
  const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // zonder I, O, 0 en 1; zelfde als in firestore.rules
  const WAIT_MS = 15000, MAX_GAMES = 1000;
  const show = (code) => `${code.slice(0, 4)}-${code.slice(4)}`;
  const tidy = (text) => String(text).toUpperCase().split("").filter((c) => CHARS.includes(c)).join("").slice(0, 8);
  const stamp = () => firebase.firestore.FieldValue.serverTimestamp();
  const doc = (code) => OnlineMaps.db.collection("groups").doc(code);

  let state = "rust"; // rust | bezig | goed | fout
  let error = "", last = 0, running = false, again = false, timer = 0;

  // Zonder internet blijft Firestore eindeloos wachten: dan liever opgeven en later nog eens
  const within = (promise) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), WAIT_MS))]);
  const explain = (err) => (err?.code === "permission-denied" ? "De database laat groepen nog niet toe (firestore.rules publiceren)"
    : err?.message === "onbekend" ? "Deze groep bestaat niet" : "Geen verbinding, het bord probeert het later opnieuw");

  // ---------- Versturen en ophalen ----------
  async function push(code, out) {
    const ref = doc(code), jobs = [];
    const send = (kind, key, op, job) => jobs.push(job.then(() => Profiles.sent(code, kind, key, op)));
    for (const [id, op] of Object.entries(out.games)) {
      const g = ref.collection("games").doc(id);
      send("games", id, op, op.v ? g.set({ json: JSON.stringify(op.v), at: op.v.at, by: OnlineMaps.uid, updated: stamp() }) : g.delete());
    }
    for (const [key, op] of Object.entries(out.names)) {
      const n = ref.collection("names").doc(`n-${encodeURIComponent(key)}`);
      send("names", key, op, op.v ? n.set({ name: op.v, by: OnlineMaps.uid, updated: stamp() }) : n.delete());
    }
    const bad = (await Promise.allSettled(jobs)).find((r) => r.status === "rejected");
    if (bad) throw bad.reason;
  }
  async function pull(code) {
    const ref = doc(code), from = { source: "server" }; // nooit de lege tussenopslag van Firestore zelf: die zou alles wissen
    const [games, names] = await Promise.all([ref.collection("games").orderBy("at", "desc").limit(MAX_GAMES).get(from), ref.collection("names").get(from)]);
    Profiles.replace(code, names.docs.map((d) => d.data().name), games.docs.map((d) => { try { return { ...JSON.parse(d.data().json), id: Number(d.id) }; } catch { return null; } }));
  }
  async function sync() {
    const code = Profiles.code;
    if (!code) return;
    if (running) { again = true; return; }
    running = true; state = "bezig"; render();
    try {
      await within(OnlineMaps.init());
      let failed = null;
      try { await within(push(code, Profiles.out())); } catch (err) { failed = err; } // ophalen mag dan nog wel
      await within(pull(code));
      if (failed) throw failed;
      state = "goed"; last = Date.now();
    } catch (err) { console.warn("Groep niet bijgewerkt:", err); state = "fout"; error = explain(err); }
    running = false;
    if (again || (Profiles.code && Profiles.code !== code)) { again = false; soon(); }
    render();
  }
  function soon(ms = 2000) { clearTimeout(timer); timer = setTimeout(sync, ms); }

  // ---------- Groep maken, meedoen, verlaten ----------
  async function create() {
    await within(OnlineMaps.init());
    const code = [...crypto.getRandomValues(new Uint8Array(8))].map((n) => CHARS[n % CHARS.length]).join("");
    await within(doc(code).set({ created: stamp(), ownerUid: OnlineMaps.uid }));
    return code;
  }
  async function find(code) {
    await within(OnlineMaps.init());
    if (!(await within(doc(code).get({ source: "server" }))).exists) throw new Error("onbekend");
    return code;
  }
  async function enter(how) {
    busy(true);
    try { Profiles.join(await how()); note(""); state = "rust"; Stats.showAll(); sync(); } catch (err) { console.warn("Groep:", err); note(explain(err).replace(", het bord probeert het later opnieuw", "")); }
    busy(false);
    render();
  }

  // ---------- Venster (knop bovenin de statistieken, alleen in het hoofdmenu) ----------
  const box = $("screen-group"), input = $("group-input"), leave = $("group-leave"), open = $("st-group");
  let qrFor = "", sure = 0;
  const note = (text) => { $("group-note").textContent = text; };
  const busy = (on) => { $("group-new").disabled = on; input.disabled = on; $("group-join").disabled = on || tidy(input.value).length < 8; if (on) note("Even geduld…"); };
  function render() {
    const code = Profiles.code;
    open.textContent = code ? show(code) : "Online delen";
    open.title = code ? "Groep: code, QR en verlaten" : "Deel de ranglijst met een groep";
    if (code) open.dataset.state = state; else delete open.dataset.state;
    $("group-out").hidden = Boolean(code);
    $("group-in").hidden = !code;
    if (code) {
      $("group-code").textContent = show(code);
      note(state === "fout" ? error : state === "goed" ? `Bijgewerkt om ${new Date(last).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })}` : "Bijwerken…");
      if (qrFor !== code && typeof QRCode !== "undefined") {
        qrFor = code;
        $("group-qr").replaceChildren();
        new QRCode($("group-qr"), { text: new URL(`index.html#groep=${code}`, location.href).href, width: 512, height: 512, correctLevel: QRCode.CorrectLevel.M });
      }
    }
    Stats.refresh();
  }
  function setOpen(on) {
    if (on) { note(""); render(); box.classList.remove("no-fade"); if (Profiles.code && state !== "goed") soon(0); }
    box.classList.toggle("hidden", !on);
  }
  open.addEventListener("click", () => setOpen(true));
  $("group-close").addEventListener("click", () => setOpen(false));
  box.addEventListener("click", (e) => { if (e.target === box) setOpen(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
  input.addEventListener("input", () => { $("group-join").disabled = tidy(input.value).length < 8; });
  $("group-new").addEventListener("click", () => enter(create));
  $("group-form").addEventListener("submit", (e) => { e.preventDefault(); const code = tidy(input.value); if (code.length === 8) enter(() => find(code)); });
  leave.addEventListener("click", () => { // twee keer tikken
    clearTimeout(sure);
    if (!leave.classList.contains("sure")) {
      leave.classList.add("sure"); leave.textContent = "Zeker weten?";
      sure = setTimeout(calmLeave, 3000);
      return;
    }
    calmLeave();
    Profiles.leave(); note(""); render();
  });
  function calmLeave() { leave.classList.remove("sure"); leave.textContent = "Groep verlaten"; }

  // ---------- Begin ----------
  Profiles.onChange = () => soon(); // nieuwe naam of uitslag
  window.addEventListener("online", () => soon());
  open.hidden = !OnlineMaps.available();
  render();
  if (Profiles.code) soon(1500);
  // QR-code of link van een ander: venster met de code alvast ingevuld
  const link = /^#groep=([\w-]+)/.exec(location.hash);
  if (link) {
    history.replaceState(null, "", location.pathname + location.search);
    input.value = show(tidy(link[1]));
    busy(false);
    Stats.setOpen(true);
    Stats.showAll();
    setOpen(true);
    if (Profiles.code && Profiles.code !== tidy(link[1])) note("Je zit al in een groep. Verlaat die eerst om bij een andere te komen");
  }

  return { sync, soon, render, get state() { return state; } };
})();
