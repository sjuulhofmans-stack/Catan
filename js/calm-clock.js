// Rustige klok voor de sfeerlagen (bootjes, zeeleven, tegelleven, weer, mist): die bewegen langzaam, dus 30 beelden
// per seconde is genoeg. De lagen zijn verdeeld over twee beurten die elkaar afwisselen: op een scherm van 60 Hz
// tekent elk beeld maar de helft van de lagen, zodat de GPU nooit alles tegelijk hoeft te doen.
// Gebruik als requestAnimationFrame: id = CalmClock.next(fn, beurt 0/1); CalmClock.cancel(id).
const CalmClock = (() => {
  const EVERY = 31; // ms tussen twee tekenbeurten van dezelfde laag (iets onder 1000/30 vanwege afronding)
  const jobs = new Map(); // id → { fn, turn }
  const lastRun = [-1e9, -1e9];
  let serial = 0, raf = 0, prev = 0, held = false;

  function tick(now) {
    raf = 0;
    if (held) return;
    const gap = now - prev;
    prev = now;
    let due = [0, 1].filter((t) => now - lastRun[t] >= EVERY && [...jobs.values()].some((j) => j.turn === t));
    // Allebei aan de beurt: om en om, maar niet als het scherm zelf al traag is (dan zouden ze nog trager worden)
    if (due.length > 1 && gap < 25) due = [lastRun[0] <= lastRun[1] ? 0 : 1];
    const run = [...jobs].filter(([, j]) => due.includes(j.turn));
    for (const t of due) lastRun[t] = now;
    for (const [id] of run) jobs.delete(id);
    if (run.length || jobs.size) raf = requestAnimationFrame(tick);
    for (const [, j] of run) {
      try { j.fn(now); } catch (err) { console.error(err); } // één kapotte laag zet de andere niet stil
    }
  }

  function next(fn, turn = 0) {
    const id = ++serial;
    jobs.set(id, { fn, turn });
    if (!raf && !held) raf = requestAnimationFrame(tick);
    return id;
  }

  // Sfeer even stil tijdens een zware animatie (superknal): alle lagen blijven staan en lopen daarna gewoon door
  function hold(on) {
    held = on;
    if (!on && !raf && jobs.size) raf = requestAnimationFrame(tick);
  }

  return { next, hold, cancel: (id) => { jobs.delete(id); } };
})();
