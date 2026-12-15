// Beurtwissel-animatie: een lichtkomeet in de kleur van de volgende speler vliegt in een boog over
// het bord van het vak van de vorige speler naar dat van de volgende. Bij aankomst: lichtring,
// vonkenregen en een banier "<naam> is aan de beurt" aan de kant van die speler
// (voor de spelers aan de overkant op z'n kop, net als hun vak).
const TurnFx = (() => {
  const FLIGHT = 1.15;     // s
  const RING = 0.9;        // s
  const BANNER_MS = 2600;
  const GOLD = [243, 210, 122]; // staart, vonken en ring in goud; de kern van de komeet in de spelerskleur

  let canvas, ctx, banner, raf = 0, last = 0;
  let comet = null;        // { from, to, ctrl, t, color, rgb, onArrive }
  let rings = [];          // { x, y, t, rgb }
  let sparks = [];         // { x, y, vx, vy, life, age, size, rgb }
  let bannerTimer = 0;

  function init(el) {
    canvas = el;
    ctx = canvas.getContext("2d");
    banner = document.createElement("div");
    banner.className = "turn-banner";
    // Mahonie plaquette met gouden inlegrand (gekozen uit https://claude.ai/artifact/VUmookmVdBcTagUE1Na5nB, variant 1)
    banner.innerHTML = `<span class="turn-banner-chip"><span></span></span><span class="turn-banner-texts"><span class="turn-banner-name"></span><span class="turn-banner-sub">is aan de beurt</span></span>`;
    canvas.after(banner);
    window.addEventListener("resize", resize);
    sleep();
  }

  // Alleen een schermvullend canvas zolang er iets vliegt: 0×0 geeft het (GPU-)geheugen vrij
  let awake = false;
  function wake() { if (!awake) { awake = true; resize(); } }
  function sleep() { awake = false; if (canvas) canvas.width = canvas.height = 0; }

  function resize() {
    if (!canvas || !awake) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function rgbOf(hex) {
    const n = parseInt(hex.replace("#", ""), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function panelCenter(seat) {
    const p = document.querySelector(`.player-panel[data-seat="${seat}"]`);
    if (!p || p.hidden) return null;
    // midden van de zeshoek met naam en punten (de hoek zelf is L-vormig)
    const r = (p.querySelector(".pc-score") || p).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, panel: p };
  }

  // fromSeat mag leeg zijn (begin van het spel): dan alleen de aankomst
  function play({ fromSeat, toSeat, color, name, onArrive }) {
    if (!canvas) return;
    const to = panelCenter(toSeat);
    if (!to) { onArrive?.(); return; }
    const rgb = rgbOf(color);
    const from = fromSeat && fromSeat !== toSeat ? panelCenter(fromSeat) : null;
    const arrive = () => {
      rings.push({ x: to.x, y: to.y, t: 0, rgb: GOLD, max: 210 });
      rings.push({ x: to.x, y: to.y, t: -0.1, rgb, max: 150 });
      burst(to.x, to.y, GOLD, 40);
      burst(to.x, to.y, rgb, 16);
      to.panel.classList.remove("turn-arrive");
      void to.panel.offsetWidth;
      to.panel.classList.add("turn-arrive");
      showBanner(toSeat, name, color);
      onArrive?.();
    };
    if (from) {
      // Boog over het midden van het bord
      const cx = innerWidth / 2, cy = innerHeight / 2;
      const ctrl = { x: cx + (cx - (from.x + to.x) / 2) * 0.35, y: cy + (cy - (from.y + to.y) / 2) * 0.35 };
      comet = { from, to, ctrl, t: 0, rgb, onArrive: arrive, emit: 0 };
    } else {
      comet = null;
      arrive();
    }
    kick();
  }

  function showBanner(seat, name, color) {
    banner.className = `turn-banner seat-${seat}`;
    banner.style.setProperty("--c", color);
    banner.querySelector(".turn-banner-name").textContent = name;
    void banner.offsetWidth;
    banner.classList.add("show");
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => banner.classList.remove("show"), BANNER_MS);
  }

  function burst(x, y, rgb, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 220;
      sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.6 + Math.random() * 0.7, age: 0, size: 1.5 + Math.random() * 3, rgb });
    }
  }

  function kick() {
    if (raf) return;
    wake();
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const bez = (a, c, b, t) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * c + t * t * b;

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.globalCompositeOperation = "lighter";

    // Komeet
    if (comet) {
      comet.t = Math.min(1, comet.t + dt / FLIGHT);
      const e = ease(comet.t);
      const { from, to, ctrl, rgb } = comet;
      const x = bez(from.x, ctrl.x, to.x, e), y = bez(from.y, ctrl.y, to.y, e);
      // Vonkjes achter de kop
      comet.emit += dt * 140;
      while (comet.emit >= 1) {
        comet.emit--;
        const a = Math.random() * Math.PI * 2, sp = 10 + Math.random() * 40;
        sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.4 + Math.random() * 0.6, age: 0, size: 1 + Math.random() * 2.6, rgb: Math.random() < 0.5 ? GOLD : rgb });
      }
      // Staart: gouden gloeiende lijn langs de laatste posities, smal en doorzichtig naar achteren
      comet.trail = comet.trail || [];
      comet.trail.push({ x, y });
      if (comet.trail.length > 30) comet.trail.shift();
      const tr = comet.trail;
      ctx.lineCap = "round";
      for (let i = 1; i < tr.length; i++) {
        const k = i / tr.length;
        ctx.strokeStyle = `rgba(${GOLD},${(k * 0.6).toFixed(3)})`;
        ctx.lineWidth = 3 + k * 24;
        ctx.beginPath();
        ctx.moveTo(tr[i - 1].x, tr[i - 1].y);
        ctx.lineTo(tr[i].x, tr[i].y);
        ctx.stroke();
      }
      // Kop: witte kern, spelerskleur, gouden gloed
      const R = 64;
      const g = ctx.createRadialGradient(x, y, 0, x, y, R);
      g.addColorStop(0, `rgba(255,255,255,1)`);
      g.addColorStop(0.15, `rgba(${rgb},0.95)`);
      g.addColorStop(0.4, `rgba(${GOLD},0.55)`);
      g.addColorStop(1, `rgba(${GOLD},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, R, 0, Math.PI * 2);
      ctx.fill();
      if (comet.t >= 1) {
        const done = comet.onArrive;
        comet = null;
        done();
      }
    }

    // Vonken
    sparks = sparks.filter((s) => (s.age += dt) < s.life);
    for (const s of sparks) {
      s.vx *= 1 - dt * 2.2;
      s.vy *= 1 - dt * 2.2;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const k = 1 - s.age / s.life;
      ctx.fillStyle = `rgba(${s.rgb},${(k * 0.9).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size * (0.4 + 0.6 * k), 0, Math.PI * 2);
      ctx.fill();
    }

    // Lichtringen bij aankomst
    rings = rings.filter((r) => (r.t += dt / RING) < 1);
    for (const r of rings) {
      if (r.t < 0) continue; // tweede ring start iets later
      const k = 1 - r.t;
      ctx.strokeStyle = `rgba(${r.rgb},${(k * 0.9).toFixed(3)})`;
      ctx.lineWidth = 2 + 10 * k;
      ctx.beginPath();
      ctx.arc(r.x, r.y, 30 + ease(r.t) * (r.max ?? 190), 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.globalCompositeOperation = "source-over";
    if (comet || sparks.length || rings.length) raf = requestAnimationFrame(frame);
    else { raf = 0; sleep(); }
  }

  function stop() {
    comet = null;
    sparks = [];
    rings = [];
    clearTimeout(bannerTimer);
    banner?.classList.remove("show");
    document.querySelectorAll(".turn-arrive").forEach((p) => p.classList.remove("turn-arrive"));
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    sleep();
  }

  return { init, play, stop };
})();
