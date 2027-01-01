// Online kaarten: openbare lijst in Firestore (collectie "maps").
// Firebase (compat-SDK, gewone scripts) wordt pas geladen als de lijst of het uploaden nodig is.
// Elke browser logt anoniem in (eigen uid, bewaard door Firebase): je bewerkt en verwijdert je eigen
// kaarten; beheerders (admins/<uid> in Firestore) mogen alles verwijderen. Regels: firestore.rules.
const OnlineMaps = (() => {
  const SDK = "https://www.gstatic.com/firebasejs/10.14.1/";
  const PARTS = ["firebase-app-compat.js", "firebase-auth-compat.js", "firebase-firestore-compat.js"];
  const LIMIT = 300;

  let ready = null;   // Promise na init
  let db = null;
  let uid = null;
  let admin = false;

  const available = () => Boolean(window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.projectId);

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error(`kon ${src} niet laden`));
      document.head.append(s);
    });
  }

  function init() {
    if (!available()) return Promise.reject(new Error("niet ingesteld"));
    if (ready) return ready;
    ready = (async () => {
      if (!window.firebase?.firestore) for (const p of PARTS) await loadScript(SDK + p); // na elkaar: auth/firestore hangen aan app
      const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(window.FIREBASE_CONFIG);
      db = app.firestore();
      const auth = app.auth();
      const user = auth.currentUser || await new Promise((resolve) => {
        const off = auth.onAuthStateChanged((u) => { off(); resolve(u); });
      }) || (await auth.signInAnonymously()).user;
      uid = user.uid;
      try { admin = (await db.collection("admins").doc(uid).get()).exists; } catch { admin = false; }
    })();
    ready.catch(() => { ready = null; }); // mislukt (geen netwerk): volgende keer opnieuw
    return ready;
  }

  function parse(doc) {
    const d = doc.data();
    let map = null;
    try { map = JSON.parse(d.mapJson); } catch { return null; }
    if (!map || !Array.isArray(map.tiles)) return null;
    const time = (t) => (t && t.toMillis ? t.toMillis() : 0);
    return {
      id: doc.id, name: d.name, author: d.author, map,
      created: time(d.created), updated: time(d.updated),
      mine: d.ownerUid === uid,
    };
  }

  // Nieuwste eerst
  async function list() {
    await init();
    const snap = await db.collection("maps").orderBy("created", "desc").limit(LIMIT).get();
    return snap.docs.map(parse).filter(Boolean);
  }

  // Zelfde naam van dezelfde maker (browser) = bijwerken, anders nieuw. Geeft { id, updated }.
  async function upload({ name, author, map, land, w, h }) {
    await init();
    const now = firebase.firestore.FieldValue.serverTimestamp();
    const data = {
      name: name.slice(0, 32), nameLower: name.trim().toLowerCase().slice(0, 32),
      author: author.slice(0, 24), mapJson: JSON.stringify(map),
      ownerUid: uid, updated: now, land, w, h,
    };
    const mine = await db.collection("maps").where("ownerUid", "==", uid).get();
    const same = mine.docs.find((d) => d.data().nameLower === data.nameLower);
    if (same) {
      await same.ref.set({ ...data, created: same.data().created });
      return { id: same.id, updated: true };
    }
    const ref = await db.collection("maps").add({ ...data, created: now });
    return { id: ref.id, updated: false };
  }

  async function remove(id) {
    await init();
    await db.collection("maps").doc(id).delete();
  }

  return {
    available, init, list, upload, remove,
    get db() { return db; }, // ook voor de groepen (js/group.js)
    get uid() { return uid; },
    get isAdmin() { return admin; },
  };
})();
