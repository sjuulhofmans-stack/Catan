// Twintig bootjes uit de zeiltijd, van bovenaf getekend (canvas 2D). Geen motoren, geen elektriciteit.
// Lokaal assenstelsel: x = vooruit (boeg), y = stuurboord; eenheden = bordeenheden (1 = straal van een tegel).
// Gebruikt door js/boats.js (het bord) en boten.html (de catalogus).
// Een boot-object b heeft: type, pal, heading, sway, t (klok), furl (0 zeil op .. 1 opgerold),
// row (fase van de riemen), oarRest (0 roeien .. 1 riemen binnen), tack (±1, kant van het zeil), cargo, crates.
const BoatTypes = (() => {
  const SAIL = "#f2ecdd", SAIL2 = "#e8dec6", TAN = "#a95c3c", OCHRE = "#d6a452", DARK = "#3a2a1c";
  const WOOD = "#8b5a32", WOOD_D = "#4f321b", WOOD_L = "#c29462", GOLD = "#d9a93a", SKIN = "#e0b38a";
  const CARGO = ["#8a5a2b", "#eeeae0", "#e0b43c", "#b8613c", "#7c7f96"]; // hout, wol, graan, steen, erts
  const EDGE = "rgba(0,0,0,0.45)";

  // Romp: boeg op +L/2, spiegel op -L/2. full = plaats van de grootste breedte (-1..1),
  // bow/stern = halve breedte van voorsteven/spiegel als fractie, bowFill/sternFill = volheid.
  function hullPath(ctx, L, W, o = {}) {
    const h = W / 2, xb = L / 2, xs = -L / 2;
    const xm = ((o.full ?? 0.1) * L) / 2;
    const bb = h * (o.bow ?? 0), st = h * (o.stern ?? 0.65);
    const bf = o.bowFill ?? 0.55, sf = o.sternFill ?? 0.85;
    ctx.beginPath();
    ctx.moveTo(xb, -bb);
    ctx.bezierCurveTo(xb - (xb - xm) * 0.08, -Math.max(bb, h * bf), xm + (xb - xm) * 0.45, -h, xm, -h);
    ctx.bezierCurveTo(xm - (xm - xs) * 0.55, -h, xs + (xm - xs) * 0.05, -Math.max(st, h * sf), xs, -st);
    if (st > 0) ctx.lineTo(xs, st);
    ctx.bezierCurveTo(xs + (xm - xs) * 0.05, Math.max(st, h * sf), xm - (xm - xs) * 0.55, h, xm, h);
    ctx.bezierCurveTo(xm + (xb - xm) * 0.45, h, xb - (xb - xm) * 0.08, Math.max(bb, h * bf), xb, bb);
    ctx.closePath();
  }

  // Tekengereedschap per boot. Schaduwen vallen in beeld altijd naar rechtsonder (licht van linksboven).
  function kit(ctx, b) {
    const a = -(b.heading || 0) - (b.sway || 0);
    const sx = 0.5 * Math.cos(a) - Math.sin(a), sy = 0.5 * Math.sin(a) + Math.cos(a);
    const furl = b.furl || 0, t = b.t || 0, tack = b.tack || 1, sw = 1 - furl;
    const k = { ctx, furl, t, tack, sw };

    k.shadow = (h, path, alpha = 0.28) => {
      ctx.save();
      ctx.translate(sx * h, sy * h);
      path();
      ctx.fillStyle = `rgba(0,20,38,${alpha})`;
      ctx.fill();
      ctx.restore();
    };
    k.paint = (path, fill, stroke, lw = 0.004) => {
      path();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
    };
    k.hull = (L, W, o, fill, h = 0.014) => {
      const p = () => hullPath(ctx, L, W, o);
      k.shadow(h, p, 0.32);
      k.paint(p, fill, EDGE, 0.005);
    };
    k.inner = (L, W, o, fill, dx = 0, stroke) =>
      k.paint(() => { ctx.save(); ctx.translate(dx, 0); hullPath(ctx, L, W, o); ctx.restore(); }, fill, stroke, 0.003);
    k.planks = (L, W, o, dx, n, color = "rgba(60,30,10,0.2)") => {
      ctx.save();
      ctx.translate(dx, 0);
      hullPath(ctx, L, W, o);
      ctx.clip();
      ctx.strokeStyle = color;
      ctx.lineWidth = 0.0025;
      ctx.beginPath();
      for (let i = 1; i < n; i++) { const y = -W / 2 + (W * i) / n; ctx.moveTo(-L, y); ctx.lineTo(L, y); }
      ctx.stroke();
      ctx.restore();
    };
    k.line = (x1, y1, x2, y2, lw, color) => {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineWidth = lw;
      ctx.strokeStyle = color;
      ctx.lineCap = "round";
      ctx.stroke();
    };
    k.rect = (x, y, w, h, fill, stroke = EDGE, lift = 0) => {
      const p = () => { ctx.beginPath(); ctx.rect(x, y, w, h); };
      if (lift) k.shadow(lift, p, 0.25);
      k.paint(p, fill, stroke, 0.003);
    };
    k.circle = (x, y, r, fill, stroke, lift = 0) => {
      const p = () => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); };
      if (lift) k.shadow(lift, p, 0.25);
      k.paint(p, fill, stroke, 0.003);
    };
    k.ellipse = (x, y, rx, ry, fill, stroke = EDGE) =>
      k.paint(() => { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); }, fill, stroke, 0.003);
    k.mast = (x, y = 0, r = 0.008) => k.circle(x, y, r, WOOD_D, "rgba(0,0,0,0.6)");
    k.spar = (x1, y1, x2, y2, lw = 0.006) => k.line(x1, y1, x2, y2, lw, WOOD_D);
    k.bowsprit = (from, to) => k.spar(from, 0, to, 0, 0.006);

    // Razeil aan een ra dwars over het schip; bolt naar voren (wind van achteren)
    k.square = (x, span, belly, fill, o = {}) => {
      const bl = belly * (1 - furl * 0.94), h2 = span / 2;
      const p = () => { ctx.beginPath(); ctx.moveTo(x, -h2); ctx.quadraticCurveTo(x + bl * 2, 0, x, h2); ctx.closePath(); };
      if (furl < 0.97) {
        k.shadow(o.h ?? 0.05, p, 0.2);
        p();
        ctx.fillStyle = fill;
        ctx.fill();
        if (o.stripes) {
          ctx.save();
          p();
          ctx.clip();
          ctx.fillStyle = o.stripes;
          const n = o.n ?? 7;
          for (let i = 1; i < n; i += 2) ctx.fillRect(x - 0.01, -h2 + (span * i) / n, bl * 2 + 0.02, span / n);
          ctx.restore();
        }
        ctx.strokeStyle = "rgba(90,70,45,0.35)";
        ctx.lineWidth = 0.003;
        ctx.beginPath();
        ctx.moveTo(x, -h2 * 0.8);
        ctx.quadraticCurveTo(x + bl * 1.2, 0, x, h2 * 0.8);
        ctx.stroke();
        p();
        ctx.strokeStyle = "rgba(0,0,0,0.3)";
        ctx.stroke();
      }
      k.spar(x, -h2 * 1.05, x, h2 * 1.05, 0.007);
      if (furl > 0.25) k.line(x + 0.003, -h2 * 0.95, x + 0.003, h2 * 0.95, 0.011 * furl, o.roll ?? fill);
    };

    // Langsscheeps zeil (gaffel, latijn, fok): koorde a→b, bolt `amount` naar kant `side` (+1 = stuurboord)
    k.lens = (ax, ay, bx, by, amount, side, fill, o = {}) => {
      const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
      let nx = -dy / len, ny = dx / len;
      if (ny * side < 0) { nx = -nx; ny = -ny; }
      const bl = amount * (1 - furl * 0.92);
      const cx = (ax + bx) / 2 + nx * bl * 2, cy = (ay + by) / 2 + ny * bl * 2;
      const p = () => { ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(cx, cy, bx, by); ctx.closePath(); };
      if (furl < 0.97) {
        k.shadow(o.h ?? 0.045, p, 0.2);
        p();
        ctx.fillStyle = fill;
        ctx.fill();
        if (o.battens) {
          ctx.strokeStyle = "rgba(40,20,10,0.45)";
          ctx.lineWidth = 0.003;
          ctx.beginPath();
          for (let i = 1; i <= o.battens; i++) {
            const f = i / (o.battens + 1);
            const qx = (1 - f) ** 2 * ax + 2 * f * (1 - f) * cx + f * f * bx;
            const qy = (1 - f) ** 2 * ay + 2 * f * (1 - f) * cy + f * f * by;
            ctx.moveTo(ax + dx * f, ay + dy * f);
            ctx.lineTo(qx, qy);
          }
          ctx.stroke();
        }
        p();
        ctx.strokeStyle = "rgba(0,0,0,0.3)";
        ctx.lineWidth = 0.003;
        ctx.stroke();
      }
      if (o.spar === "rope") k.line(ax, ay, bx, by, 0.003, DARK);
      else if (o.spar !== false) k.spar(ax, ay, bx, by, o.sparW ?? 0.005);
      if (furl > 0.25) k.line(ax, ay, bx, by, 0.01 * furl, o.roll ?? fill);
    };

    // Wapperende wimpel, waait naar achteren
    k.flag = (x, y, len, fill, w = 0.008) => {
      const n = 6;
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const f = i / n, wv = Math.sin(t * 6 - i * 1.2) * len * 0.12 * f;
        ctx.lineTo(x - len * f, y + wv - w * (1 - f * 0.75));
      }
      for (let i = n; i >= 0; i--) {
        const f = i / n, wv = Math.sin(t * 6 - i * 1.2) * len * 0.12 * f;
        ctx.lineTo(x - len * f, y + wv + w * (1 - f * 0.75));
      }
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.3)";
      ctx.lineWidth = 0.002;
      ctx.stroke();
    };

    // Riemen aan beide kanten, in de maat. rest = riemen binnenboord gehaald.
    k.oars = (n, xa, xb, yEdge, len, amp, fill = WOOD_L) => {
      const ph = b.row || 0, rest = b.oarRest || 0;
      const phi = amp * Math.sin(ph) * (1 - rest) + rest * 1.3;
      const L2 = len * (1 - rest * 0.3);
      for (const s of [-1, 1]) {
        for (let i = 0; i < n; i++) {
          const x = n === 1 ? xa : xa + ((xb - xa) * i) / (n - 1);
          const ix = x, iy = s * yEdge * 0.3;
          const ex = x - L2 * Math.sin(phi), ey = s * (yEdge + L2 * Math.cos(phi));
          k.line(ix, iy, ex, ey, 0.0035, fill);
          k.line(ix + (ex - ix) * 0.72, iy + (ey - iy) * 0.72, ex, ey, 0.009, fill);
          if (rest < 0.3 && Math.cos(ph) > 0.85) k.circle(ex, ey, 0.008, "rgba(255,255,255,0.35)");
        }
      }
    };

    k.person = (x, y, shirt, hat) => {
      k.circle(x, y, 0.011, shirt, EDGE);
      k.circle(x + 0.001, y, 0.0065, hat || SKIN);
    };
    k.crate = (x, y, s, fill) => {
      k.rect(x - s / 2, y - s / 2, s, s, fill, EDGE, 0.006);
      k.line(x - s / 2, y - s / 2, x + s / 2, y + s / 2, 0.002, "rgba(0,0,0,0.25)");
      k.line(x - s / 2, y + s / 2, x + s / 2, y - s / 2, 0.002, "rgba(0,0,0,0.25)");
    };
    k.cargo = (slots, s) => {
      const n = Math.min(b.cargo || 0, slots.length);
      for (let i = 0; i < n; i++) k.crate(slots[i][0], slots[i][1], s, (b.crates || CARGO)[i % 5]);
    };
    k.barrel = (x, y, r = 0.011) => {
      k.circle(x, y, r, "#7a5030", EDGE, 0.004);
      k.circle(x, y, r * 0.6, null, "rgba(0,0,0,0.35)");
    };
    return k;
  }

  // ---------- De twintig typen ----------
  const TYPES = [
    {
      id: "roeiboot", name: "Roeibootje", note: "Eén roeier die langs de kust kruipt.",
      len: 0.2, beam: 0.085, speed: 0.14, cargo: 0,
      palettes: [
        { hull: "#7b4b2a", inside: "#c79a66", shirt: "#3f6e9c" },
        { hull: "#3d5f7a", inside: "#d2b07c", shirt: "#b2442f" },
      ],
      draw(k, b, p) {
        const L = 0.2, W = 0.085, o = { full: -0.1, bow: 0.08, stern: 0.55, bowFill: 0.75, sternFill: 0.9 };
        k.hull(L, W, o, p.hull, 0.01);
        k.inner(L * 0.86, W * 0.76, o, p.inside, -0.003);
        k.planks(L * 0.86, W * 0.76, o, -0.003, 4);
        k.rect(0.012, -W * 0.37, 0.012, W * 0.74, WOOD);
        k.rect(-0.075, -W * 0.34, 0.016, W * 0.68, WOOD);
        k.oars(1, 0.012, 0.012, W * 0.42, 0.09, 0.6);
        k.person(0.004, 0, p.shirt);
      },
    },
    {
      id: "kano", name: "Boomstamkano", note: "Smal, uitgehold, twee peddelaars.",
      len: 0.24, beam: 0.05, speed: 0.22, cargo: 0,
      palettes: [
        { hull: "#5e3b22", inside: "#a7774a", band: "#c23b2e", shirt: "#d9a23a" },
        { hull: "#4a3324", inside: "#9c6f45", band: "#e9e2cf", shirt: "#2f6a5a" },
      ],
      draw(k, b, p) {
        const L = 0.24, W = 0.05, o = { full: 0, bow: 0, stern: 0, bowFill: 0.45, sternFill: 0.45 };
        k.hull(L, W, o, p.hull, 0.008);
        k.inner(L * 0.8, W * 0.6, o, p.inside);
        for (const x of [0.085, -0.085]) k.line(x, -W * 0.3, x, W * 0.3, 0.006, p.band);
        [0.05, -0.05].forEach((x, j) => {
          const s = j ? -1 : 1, rest = b.oarRest || 0;
          const sweep = Math.sin((b.row || 0) + j * 0.6) * 0.025 * (1 - rest);
          const ex = x - 0.01 + sweep - rest * 0.02, ey = s * (0.045 - rest * 0.04);
          k.line(x + 0.012, s * 0.004, ex, ey, 0.003, WOOD_L);
          k.line(ex + (x - ex) * 0.25, ey * 0.8, ex, ey, 0.008, WOOD_L);
          k.person(x, 0, p.shirt);
        });
      },
    },
    {
      id: "visser", name: "Vissloep", note: "Tanige gaffel, net op het achterdek, manden vis.",
      len: 0.3, beam: 0.11, speed: 0.22, cargo: 3,
      palettes: [
        { hull: "#a6392c", stripe: "#efe6d2", deck: "#c9a06b", sail: TAN, shirt: "#2f4f6b" },
        { hull: "#2d5c74", stripe: "#e9d8a6", deck: "#c49a65", sail: OCHRE, shirt: "#7a3a2a" },
      ],
      draw(k, b, p) {
        const L = 0.3, W = 0.11, o = { full: 0.05, bow: 0.05, stern: 0.5, bowFill: 0.6, sternFill: 0.85 };
        k.hull(L, W, o, p.hull);
        k.inner(L * 0.93, W * 0.86, o, p.stripe, -0.002);
        k.inner(L * 0.85, W * 0.72, o, p.deck, -0.004);
        k.planks(L * 0.85, W * 0.72, o, -0.004, 5);
        k.ellipse(-0.085, -0.012, 0.035, 0.024, "#56744c");
        for (let i = -2; i <= 2; i++) k.line(-0.085 + i * 0.012, -0.03, -0.085 + i * 0.012, 0.008, 0.0015, "rgba(20,40,20,0.5)");
        const slots = [[-0.02, 0.028], [-0.025, -0.03], [0.085, 0]];
        for (let i = 0; i < Math.min(b.cargo || 0, 3); i++) {
          const [x, y] = slots[i];
          k.circle(x, y, 0.016, "#b38b4f", EDGE, 0.005);
          for (let j = 0; j < 3; j++) k.circle(x - 0.006 + j * 0.006, y + (j % 2 ? 0.003 : -0.003), 0.004, "#cfd8de");
        }
        k.person(-0.12, 0.01, p.shirt, "#5a4630");
        k.lens(0.06, 0, -0.1, k.tack * 0.045 * k.sw, 0.03, k.tack, p.sail);
        k.mast(0.06);
        k.flag(0.06, 0, 0.035, p.hull, 0.005);
      },
    },
    {
      id: "kotter", name: "Kotter", note: "Eén mast, groot zeil en fok. Wendbaar en snel.",
      len: 0.34, beam: 0.105, speed: 0.42, cargo: 0,
      palettes: [
        { hull: "#1f3f66", trim: "#e2c15a", deck: "#d4b483", sail: SAIL },
        { hull: "#f0ece2", trim: "#2f6fa3", deck: "#c49a65", sail: SAIL2 },
      ],
      draw(k, b, p) {
        const L = 0.34, W = 0.105, o = { full: 0, bow: 0, stern: 0.45, bowFill: 0.4, sternFill: 0.85 };
        k.bowsprit(L / 2 - 0.02, L / 2 + 0.07);
        k.hull(L, W, o, p.hull);
        k.inner(L * 0.95, W * 0.88, o, p.trim, -0.002);
        k.inner(L * 0.88, W * 0.78, o, p.deck, -0.004);
        k.planks(L * 0.88, W * 0.78, o, -0.004, 6);
        k.rect(-0.03, -0.018, 0.045, 0.036, "#8a6440", EDGE, 0.006);
        k.rect(-0.14, -0.022, 0.045, 0.044, "#6d4a2c");
        k.person(-0.12, 0, "#c23b2e");
        k.lens(L / 2 + 0.065, 0, 0.06, 0, 0.022, k.tack, p.sail, { spar: "rope" });
        k.lens(0.05, 0, -0.17, k.tack * 0.06 * k.sw, 0.04, k.tack, p.sail);
        k.mast(0.05);
        k.flag(0.05, 0, 0.04, p.trim, 0.006);
      },
    },
    {
      id: "schoener", name: "Schoener", note: "Twee masten met gaffels. Slank, snel, goed aan de wind.",
      len: 0.48, beam: 0.13, speed: 0.5, cargo: 0,
      palettes: [
        { hull: "#1b1b1e", stripe: "#f2efe6", deck: "#d1ad7a", sail: SAIL },
        { hull: "#244a3a", stripe: "#e0c56a", deck: "#cfa874", sail: SAIL2 },
      ],
      draw(k, b, p) {
        const L = 0.48, W = 0.13, o = { full: 0, bow: 0, stern: 0.5, bowFill: 0.38, sternFill: 0.85 };
        k.bowsprit(L / 2 - 0.02, L / 2 + 0.11);
        k.hull(L, W, o, p.hull, 0.016);
        k.inner(L * 0.97, W * 0.9, o, p.stripe, -0.002);
        k.inner(L * 0.91, W * 0.8, o, p.deck, -0.004);
        k.planks(L * 0.91, W * 0.8, o, -0.004, 7);
        k.rect(0.0, -0.02, 0.055, 0.04, "#7a5534", EDGE, 0.006);
        k.rect(-0.14, -0.018, 0.045, 0.036, "#7a5534", EDGE, 0.006);
        k.circle(-0.2, 0, 0.012, null, WOOD_D);
        k.person(-0.215, 0, "#2f4f6b");
        k.lens(L / 2 + 0.1, 0, 0.1, 0, 0.022, k.tack, p.sail, { spar: "rope" });
        k.lens(L / 2 + 0.03, 0, 0.11, 0, 0.018, k.tack, p.sail, { spar: "rope" });
        k.lens(0.09, 0, -0.05, k.tack * 0.04 * k.sw, 0.032, k.tack, p.sail);
        k.lens(-0.07, 0, -0.26, k.tack * 0.06 * k.sw, 0.045, k.tack, p.sail, { h: 0.06 });
        k.mast(0.09);
        k.mast(-0.07);
        k.flag(-0.07, 0, 0.05, "#c23b2e", 0.006);
      },
    },
    {
      id: "brik", name: "Brik", note: "Twee masten met razeilen. Een stevige handelsvaarder.",
      len: 0.5, beam: 0.15, speed: 0.38, cargo: 0,
      palettes: [
        { hull: "#5a3620", stripe: "#e4b84a", deck: "#cfa772", sail: SAIL },
        { hull: "#2a3448", stripe: "#e9e4d6", deck: "#c9a06a", sail: SAIL2 },
      ],
      draw(k, b, p) {
        const L = 0.5, W = 0.15, o = { full: 0.05, bow: 0.05, stern: 0.55, bowFill: 0.55, sternFill: 0.9 };
        k.bowsprit(L / 2 - 0.02, L / 2 + 0.09);
        k.hull(L, W, o, p.hull, 0.018);
        k.inner(L * 0.96, W * 0.9, o, p.stripe, -0.002);
        k.inner(L * 0.9, W * 0.8, o, p.deck, -0.004);
        k.planks(L * 0.9, W * 0.8, o, -0.004, 8);
        k.rect(0.02, -0.025, 0.05, 0.05, "#6e4a2c", EDGE, 0.006);
        k.barrel(-0.13, -0.045); k.barrel(-0.105, -0.048); k.barrel(-0.13, 0.045);
        k.person(-0.2, 0.01, "#7a3a2a");
        k.lens(L / 2 + 0.085, 0, 0.14, 0, 0.022, k.tack, p.sail, { spar: "rope" });
        k.lens(-0.09, 0, -0.26, k.tack * 0.05 * k.sw, 0.035, k.tack, p.sail);
        k.square(0.12, W * 1.9, 0.035, p.sail);
        k.square(0.128, W * 1.5, 0.028, p.sail, { h: 0.08 });
        k.square(-0.06, W * 2.0, 0.038, p.sail);
        k.square(-0.052, W * 1.55, 0.03, p.sail, { h: 0.08 });
        k.mast(0.12); k.mast(-0.06);
        k.flag(-0.06, 0, 0.06, p.stripe, 0.007);
      },
    },
    {
      id: "fluit", name: "Fluitschip", note: "Bolle buik, smalle spiegel: veel lading met weinig volk.",
      len: 0.6, beam: 0.17, speed: 0.26, cargo: 6,
      palettes: [
        { hull: "#3e5b3a", top: "#d8b24c", deck: "#caa271", house: "#7a4a2c", sail: SAIL2 },
        { hull: "#6b3a26", top: "#e1d6b8", deck: "#c69d68", house: "#3c4f6b", sail: SAIL },
      ],
      draw(k, b, p) {
        const L = 0.6, W = 0.17, o = { full: -0.15, bow: 0.12, stern: 0.3, bowFill: 0.85, sternFill: 0.55 };
        k.bowsprit(L / 2 - 0.02, L / 2 + 0.08);
        k.hull(L, W, o, p.hull, 0.018);
        k.inner(L * 0.96, W * 0.9, o, p.top, -0.002);
        k.inner(L * 0.9, W * 0.8, o, p.deck, -0.004);
        k.planks(L * 0.9, W * 0.8, o, -0.004, 8);
        k.rect(-0.29, -0.04, 0.07, 0.08, p.house, EDGE, 0.012);
        k.line(-0.29, 0, -0.22, 0, 0.003, "rgba(0,0,0,0.35)");
        k.cargo([[0.125, -0.022], [0.125, 0.022], [-0.05, -0.022], [-0.05, 0.022], [-0.1, -0.022], [-0.1, 0.022]], 0.036);
        k.person(-0.25, 0.05, "#2f4f6b");
        k.lens(L / 2 + 0.075, 0, 0.2, 0, 0.022, k.tack, p.sail, { spar: "rope" });
        k.lens(-0.13, -k.tack * 0.01, -0.28, k.tack * (0.01 + 0.035 * k.sw), 0.03, k.tack, p.sail);
        k.square(0.17, W * 1.8, 0.035, p.sail);
        k.square(0.178, W * 1.45, 0.028, p.sail, { h: 0.08 });
        k.square(0.02, W * 2.0, 0.04, p.sail);
        k.square(0.028, W * 1.6, 0.032, p.sail, { h: 0.08 });
        k.mast(0.17); k.mast(0.02); k.mast(-0.15);
        k.flag(0.02, 0, 0.05, "#c23b2e", 0.007);
      },
    },
    {
      id: "galjoen", name: "Galjoen", note: "Hoog kasteel achterop, drie masten. Traag maar indrukwekkend.",
      len: 0.74, beam: 0.2, speed: 0.22, cargo: 0,
      palettes: [
        { hull: "#6e1f1d", stripe: GOLD, deck: "#c79c66", castle: "#a8763f", sail: SAIL, flag: "#c8342c" },
        { hull: "#25324a", stripe: GOLD, deck: "#c49a62", castle: "#8a5a34", sail: "#efe4c8", flag: "#e0b13a" },
      ],
      draw(k, b, p) {
        const L = 0.74, W = 0.2, o = { full: 0, bow: 0.1, stern: 0.62, bowFill: 0.62, sternFill: 0.97 };
        k.bowsprit(L / 2 - 0.02, L / 2 + 0.12);
        k.paint(() => { const c = k.ctx; c.beginPath(); c.moveTo(L / 2 - 0.01, -0.022); c.lineTo(L / 2 + 0.05, 0); c.lineTo(L / 2 - 0.01, 0.022); c.closePath(); }, p.hull, EDGE, 0.003);
        k.hull(L, W, o, p.hull, 0.022);
        k.inner(L * 0.97, W * 0.92, o, p.stripe, -0.002);
        k.inner(L * 0.91, W * 0.82, o, p.deck, -0.005);
        k.planks(L * 0.91, W * 0.82, o, -0.005, 9);
        k.rect(0.24, -0.06, 0.08, 0.12, p.castle, EDGE, 0.012);
        k.rect(-0.365, -0.085, 0.17, 0.17, p.castle, GOLD, 0.02);
        k.rect(-0.365, -0.06, 0.09, 0.12, "#c8955a", GOLD, 0.03);
        for (const y of [-0.055, 0, 0.055]) k.circle(-0.372, y, y ? 0.008 : 0.011, "#ffd76a", EDGE, 0.01);
        k.person(-0.3, 0.02, "#2f4f6b", "#2b2b2b");
        k.person(0.12, -0.06, "#7a3a2a");
        k.person(0.15, 0.06, "#e9e2cf");
        k.square(L / 2 + 0.07, W * 1.0, 0.018, p.sail, { h: 0.03 });
        k.lens(-0.13, -k.tack * 0.02, -0.34, k.tack * (0.01 + 0.04 * k.sw), 0.035, k.tack, p.sail);
        k.square(0.22, W * 2.0, 0.04, p.sail);
        k.square(0.23, W * 1.55, 0.03, p.sail, { h: 0.09 });
        k.square(0.03, W * 2.3, 0.045, p.sail);
        k.square(0.04, W * 1.8, 0.035, p.sail, { h: 0.1 });
        k.mast(0.22, 0, 0.01); k.mast(0.03, 0, 0.011); k.mast(-0.15, 0, 0.009);
        k.flag(0.22, 0, 0.07, p.flag, 0.007);
        k.flag(0.03, 0, 0.09, p.flag, 0.008);
        k.flag(-0.15, 0, 0.06, p.flag, 0.006);
      },
    },
    {
      id: "kogge", name: "Kogge", note: "Rond en breed, één groot gestreept razeil, kasteeltjes voor en achter.",
      len: 0.42, beam: 0.18, speed: 0.2, cargo: 4,
      palettes: [
        { hull: "#6d4528", deck: "#c19463", castle: "#8f6239", sail: SAIL, stripe: "#b23a2e" },
        { hull: "#5b4a3a", deck: "#bf9564", castle: "#7d5a3a", sail: "#ece3cd", stripe: "#2f5e8f" },
      ],
      draw(k, b, p) {
        const L = 0.42, W = 0.18, o = { full: 0, bow: 0.28, stern: 0.55, bowFill: 0.9, sternFill: 0.95 };
        k.spar(-L / 2, 0, -L / 2 - 0.025, 0, 0.009);
        k.hull(L, W, o, p.hull, 0.018);
        k.inner(L * 0.9, W * 0.82, o, p.deck);
        k.planks(L * 0.9, W * 0.82, o, 0, 7);
        const castle = (x, y, w, h, lift) => {
          k.rect(x, y, w, h, p.castle, EDGE, lift);
          for (let i = 0; i < 4; i++) {
            k.rect(x + (w * i) / 3.4, y, w / 7, w / 7, "#5e3f24", null);
            k.rect(x + (w * i) / 3.4, y + h - w / 7, w / 7, w / 7, "#5e3f24", null);
          }
        };
        castle(0.13, -0.065, 0.065, 0.13, 0.012);
        castle(-0.2, -0.075, 0.08, 0.15, 0.016);
        k.cargo([[0.075, -0.03], [0.075, 0.03], [-0.08, -0.03], [-0.08, 0.03]], 0.04);
        k.person(-0.16, 0, "#3f6e4a");
        k.square(0.0, W * 2.3, 0.055, p.sail, { stripes: p.stripe, n: 7, h: 0.06 });
        k.mast(0, 0, 0.01);
        k.flag(0, 0, 0.05, p.stripe, 0.007);
      },
    },
    {
      id: "langschip", name: "Langschip", note: "Smal en lang, schilden langs de rand, riemen én zeil.",
      len: 0.58, beam: 0.12, speed: 0.45, cargo: 0,
      palettes: [
        { hull: "#6a4528", deck: "#b88a57", sail: "#efe7d6", stripe: "#b5352b", shields: ["#d9b13d", "#b5352b", "#2f5e8f", "#e9e2cf"] },
        { hull: "#4a3324", deck: "#a97c4d", sail: "#efe7d6", stripe: "#2f5e8f", shields: ["#e9e2cf", "#2f5e8f", "#3f6e4a", "#d9b13d"] },
      ],
      draw(k, b, p) {
        const L = 0.58, W = 0.12, o = { full: 0, bow: 0, stern: 0, bowFill: 0.5, sternFill: 0.5 };
        k.hull(L, W, o, p.hull, 0.012);
        k.inner(L * 0.9, W * 0.76, o, p.deck);
        k.planks(L * 0.9, W * 0.76, o, 0, 5);
        k.line(L / 2 - 0.01, 0, L / 2 + 0.035, 0, 0.012, p.hull);
        k.circle(L / 2 + 0.038, 0, 0.012, p.hull, EDGE);
        k.line(-L / 2 + 0.01, 0, -L / 2 - 0.03, 0, 0.012, p.hull);
        k.circle(-L / 2 - 0.032, 0, 0.01, p.hull, EDGE);
        k.oars(9, 0.17, -0.17, W * 0.42, 0.11, 0.5);
        for (let i = 0; i < 9; i++) {
          const x = 0.17 - (0.34 * i) / 8;
          k.person(x - 0.012, -W * 0.18, "#5a4630", "#c9a26a");
          k.person(x - 0.012, W * 0.18, "#5a4630", "#c9a26a");
        }
        for (let i = 0; i < 10; i++) {
          const x = 0.19 - (0.38 * i) / 9;
          for (const s of [-1, 1]) {
            k.circle(x, s * W * 0.47, 0.013, p.shields[(i + (s > 0 ? 1 : 0)) % 4], EDGE);
            k.circle(x, s * W * 0.47, 0.004, "#8a8a8a");
          }
        }
        k.square(0.0, W * 2.6, 0.05, p.sail, { stripes: p.stripe, n: 9 });
        k.mast(0, 0, 0.009);
      },
    },
    {
      id: "platbodem", name: "Platbodem", note: "Stompe boeg, zwaarden opzij, ruim vol vracht.",
      len: 0.4, beam: 0.16, speed: 0.24, cargo: 4,
      palettes: [
        { hull: "#2f5a3b", trim: "#d8b24c", deck: "#c49a62", roef: "#a7432f", sail: TAN, board: "#2b2b2b" },
        { hull: "#1f3b5c", trim: "#e8e2d0", deck: "#c69e6a", roef: "#2f5a3b", sail: "#7a4a32", board: "#3a2a1c" },
      ],
      draw(k, b, p) {
        const L = 0.4, W = 0.16, o = { full: 0.15, bow: 0.5, stern: 0.6, bowFill: 0.98, sternFill: 0.95 };
        k.ellipse(-L / 2 - 0.012, 0, 0.026, 0.01, WOOD_D);
        k.bowsprit(L / 2 - 0.01, L / 2 + 0.035);
        k.hull(L, W, o, p.hull, 0.014);
        k.inner(L * 0.95, W * 0.9, o, p.trim, -0.002);
        k.inner(L * 0.88, W * 0.8, o, p.deck, -0.004);
        k.planks(L * 0.88, W * 0.8, o, -0.004, 7);
        for (const s of [-1, 1]) k.ellipse(0.06, s * W * 0.55, 0.06, 0.016, p.board);
        k.rect(-0.085, -0.05, 0.15, 0.1, "#6b4a2c");
        k.cargo([[0.03, -0.025], [0.03, 0.025], [-0.035, -0.025], [-0.035, 0.025]], 0.038);
        k.rect(-0.18, -0.05, 0.075, 0.1, p.roef, EDGE, 0.012);
        k.line(-0.18, 0, -0.105, 0, 0.003, "rgba(0,0,0,0.35)");
        k.person(-0.19, 0.04, "#e9e2cf", "#2b2b2b");
        k.lens(L / 2 + 0.03, 0, 0.11, 0, 0.02, k.tack, p.sail, { spar: "rope" });
        k.lens(0.1, 0, -0.14, k.tack * 0.055 * k.sw, 0.04, k.tack, p.sail);
        k.mast(0.1);
        k.flag(0.1, 0, 0.05, "#e1662d", 0.006);
      },
    },
    {
      id: "dhow", name: "Driehoekzeiler", note: "Grote schuine latijnzeilen aan lange ra's.",
      len: 0.42, beam: 0.12, speed: 0.4, cargo: 0,
      palettes: [
        { hull: "#8a5a32", trim: "#2c6e6a", deck: "#c9a06a", sail: "#f3eee2" },
        { hull: "#6e4429", trim: "#a33a2a", deck: "#c19762", sail: "#e9dcc0" },
      ],
      draw(k, b, p) {
        const L = 0.42, W = 0.12, o = { full: 0.05, bow: 0, stern: 0.45, bowFill: 0.35, sternFill: 0.85 };
        k.hull(L, W, o, p.hull, 0.014);
        k.inner(L * 0.95, W * 0.88, o, p.trim, -0.002);
        k.inner(L * 0.88, W * 0.78, o, p.deck, -0.004);
        k.planks(L * 0.88, W * 0.78, o, -0.004, 6);
        k.rect(-0.2, -0.045, 0.06, 0.09, "#b48a5a", EDGE, 0.01);
        k.person(-0.17, 0, "#e9e2cf", "#e9e2cf");
        k.person(0.12, 0.03, "#2c6e6a");
        k.lens(-0.08, -k.tack * 0.005, -0.25, k.tack * (0.01 + 0.035 * k.sw), 0.03, k.tack, p.sail);
        k.lens(0.22, -k.tack * 0.02, -0.13, k.tack * (0.02 + 0.05 * k.sw), 0.05, k.tack, p.sail, { sparW: 0.006, h: 0.06 });
        k.mast(0.06); k.mast(-0.12);
      },
    },
    {
      id: "jonk", name: "Lattenzeiler", note: "Rode zeilen met latten, ogen op de boeg.",
      len: 0.5, beam: 0.16, speed: 0.3, cargo: 0,
      palettes: [
        { hull: "#5a3a24", trim: "#d9b13d", deck: "#b98d58", sail: "#b0532f" },
        { hull: "#2d2a26", trim: "#b5352b", deck: "#b0875a", sail: "#c9853f" },
      ],
      draw(k, b, p) {
        const L = 0.5, W = 0.16, o = { full: -0.05, bow: 0.55, stern: 0.75, bowFill: 0.95, sternFill: 0.95 };
        k.ellipse(-L / 2 - 0.015, 0, 0.03, 0.012, WOOD_D);
        k.hull(L, W, o, p.hull, 0.016);
        k.inner(L * 0.96, W * 0.9, o, p.trim, -0.002);
        k.inner(L * 0.9, W * 0.8, o, p.deck, -0.004);
        k.planks(L * 0.9, W * 0.8, o, -0.004, 7);
        for (const s of [-1, 1]) {
          k.circle(L / 2 - 0.03, s * W * 0.36, 0.011, "#f2efe6", EDGE);
          k.circle(L / 2 - 0.026, s * W * 0.36, 0.005, "#1a1a1a");
        }
        k.rect(-0.25, -0.065, 0.08, 0.13, "#9a6c3e", EDGE, 0.016);
        k.person(-0.22, 0, "#2f5e8f", "#d9b13d");
        k.lens(0.18, 0, 0.06, k.tack * 0.04 * k.sw, 0.03, k.tack, p.sail, { battens: 4 });
        k.lens(0.04, 0, -0.14, k.tack * 0.06 * k.sw, 0.04, k.tack, p.sail, { battens: 5, h: 0.06 });
        k.lens(-0.14, 0, -0.27, k.tack * 0.04 * k.sw, 0.028, k.tack, p.sail, { battens: 4 });
        k.mast(0.18); k.mast(0.04); k.mast(-0.14);
        k.flag(0.04, 0, 0.05, p.trim, 0.006);
      },
    },
    {
      id: "vlerkprauw", name: "Vlerkprauw", note: "Smalle romp met drijver en klauwzeil. De snelste van allemaal.",
      len: 0.3, beam: 0.045, speed: 0.58, cargo: 0,
      palettes: [
        { hull: "#7d4f2c", float: "#6a4226", sail: "#d9b77a" },
        { hull: "#3e2a1e", float: "#5a3a24", sail: "#c98f55" },
      ],
      draw(k, b, p) {
        const L = 0.3, W = 0.045, s = -k.tack, c = k.ctx;
        const fo = { full: 0, bow: 0, stern: 0, bowFill: 0.5, sternFill: 0.5 };
        c.save(); c.translate(0, s * 0.1); k.hull(0.2, 0.026, fo, p.float, 0.008); c.restore();
        for (const x of [0.05, -0.05]) k.line(x, 0, x, s * 0.1, 0.006, WOOD_D);
        k.hull(L, W, fo, p.hull, 0.01);
        k.inner(L * 0.85, W * 0.55, fo, "#a87a4c");
        for (let i = 0; i < 5; i++) k.line(-0.04 + i * 0.02, s * 0.02, -0.04 + i * 0.02, s * 0.055, 0.008, "#b48a5a");
        k.person(-0.09, 0, "#c23b2e");
        k.person(0.0, s * 0.04, "#2f6a5a");
        const f = 1 - k.furl * 0.9, q = k.tack;
        const sail = () => {
          c.beginPath();
          c.moveTo(0.08, 0);
          c.quadraticCurveTo(0.0, -q * 0.02 * f, -0.12, 0);
          c.quadraticCurveTo(-0.07, q * 0.045 * f, -0.11, q * 0.1 * f);
          c.quadraticCurveTo(0.0, q * 0.07 * f, 0.08, 0);
          c.closePath();
        };
        k.shadow(0.04, sail, 0.2);
        k.paint(sail, p.sail, "rgba(0,0,0,0.3)", 0.003);
        c.strokeStyle = WOOD_D; c.lineWidth = 0.005;
        c.beginPath(); c.moveTo(0.08, 0); c.quadraticCurveTo(0.0, -q * 0.02 * f, -0.12, 0); c.stroke();
        c.beginPath(); c.moveTo(0.08, 0); c.quadraticCurveTo(0.0, q * 0.07 * f, -0.11, q * 0.1 * f); c.stroke();
        k.mast(0.03, 0, 0.006);
      },
    },
    {
      id: "vrachtschuit", name: "Vrachtschuit", note: "Breed en log, het dek vol kisten met grondstoffen.",
      len: 0.46, beam: 0.17, speed: 0.17, cargo: 8,
      palettes: [
        { hull: "#4b3a2c", gunwale: "#7a5534", deck: "#a98055", sail: TAN },
        { hull: "#3a4a52", gunwale: "#6b4a2c", deck: "#b08a5e", sail: OCHRE },
      ],
      draw(k, b, p) {
        const L = 0.46, W = 0.17, o = { full: 0, bow: 0.55, stern: 0.7, bowFill: 1, sternFill: 1 };
        k.line(-L / 2 + 0.03, 0.02, -L / 2 - 0.08, 0.03 + Math.sin(k.t * 1.2) * 0.012, 0.006, WOOD_L);
        k.hull(L, W, o, p.hull, 0.014);
        k.inner(L * 0.95, W * 0.88, o, p.gunwale);
        k.inner(L * 0.88, W * 0.78, o, p.deck);
        k.planks(L * 0.88, W * 0.78, o, 0, 7);
        const slots = [];
        for (const x of [0.105, 0.05, -0.005, -0.06]) slots.push([x, -0.03], [x, 0.03]);
        k.cargo(slots, 0.045);
        k.person(-0.19, 0.02, "#5a4630", "#3a2a1c");
        k.square(0.17, W * 1.4, 0.03, p.sail);
        k.mast(0.17);
      },
    },
    {
      id: "galei", name: "Galei", note: "Lang roeischip met elf riemen per kant en een zonnedoek.",
      len: 0.66, beam: 0.11, speed: 0.34, cargo: 0,
      palettes: [
        { hull: "#7a2b24", deck: "#c49a62", sail: SAIL, awning: "#c8342c", awning2: "#efe6d0" },
        { hull: "#23384f", deck: "#c19563", sail: "#ece3cd", awning: "#2f6fa3", awning2: "#e9e2cf" },
      ],
      draw(k, b, p) {
        const L = 0.66, W = 0.11, o = { full: 0, bow: 0, stern: 0.4, bowFill: 0.42, sternFill: 0.75 };
        k.line(L / 2 - 0.02, 0, L / 2 + 0.06, 0, 0.01, "#9a7a3a");
        k.hull(L, W, o, p.hull, 0.014);
        k.inner(L * 0.9, W * 0.78, o, p.deck);
        k.planks(L * 0.9, W * 0.78, o, 0, 5);
        k.oars(11, 0.2, -0.16, W * 0.45, 0.12, 0.55);
        k.rect(-0.2, -0.008, 0.42, 0.016, "#dcc08f", null);
        for (let i = 0; i < 11; i++) {
          const x = 0.2 - (0.36 * i) / 10;
          k.person(x - 0.01, -W * 0.22, "#6b5a45", "#8a6a4a");
          k.person(x - 0.01, W * 0.22, "#6b5a45", "#8a6a4a");
        }
        const c = k.ctx, aw = () => { c.beginPath(); c.rect(-0.31, -0.042, 0.1, 0.084); };
        k.shadow(0.02, aw, 0.25);
        k.paint(aw, p.awning2, EDGE, 0.003);
        c.save(); aw(); c.clip(); c.fillStyle = p.awning;
        for (let i = 0; i < 5; i++) c.fillRect(-0.31 + i * 0.022, -0.05, 0.011, 0.1);
        c.restore();
        k.lens(0.25, -k.tack * 0.03, -0.1, k.tack * (0.02 + 0.06 * k.sw), 0.05, k.tack, p.sail, { sparW: 0.006, h: 0.06 });
        k.mast(0.1);
        k.flag(-0.33, 0, 0.05, p.awning, 0.008);
      },
    },
    {
      id: "klipper", name: "Klipper", note: "Drie masten vol zeil, scherpe boeg. Gebouwd voor snelheid.",
      len: 0.66, beam: 0.13, speed: 0.55, cargo: 0,
      palettes: [
        { hull: "#141416", stripe: GOLD, deck: "#d3b07e", sail: "#f6f2e8" },
        { hull: "#2b3f55", stripe: "#f2efe6", deck: "#d0ab78", sail: "#f3eee2" },
      ],
      draw(k, b, p) {
        const L = 0.66, W = 0.13, o = { full: -0.05, bow: 0, stern: 0.45, bowFill: 0.3, sternFill: 0.8 };
        k.bowsprit(L / 2 - 0.02, L / 2 + 0.15);
        k.hull(L, W, o, p.hull, 0.018);
        k.inner(L * 0.97, W * 0.9, o, p.stripe, -0.002);
        k.inner(L * 0.92, W * 0.8, o, p.deck, -0.004);
        k.planks(L * 0.92, W * 0.8, o, -0.004, 7);
        k.rect(0.08, -0.025, 0.06, 0.05, "#8a6440", EDGE, 0.008);
        k.rect(-0.09, -0.025, 0.06, 0.05, "#8a6440", EDGE, 0.008);
        k.circle(-0.27, 0, 0.013, null, WOOD_D);
        k.person(-0.285, 0, "#2f4f6b", "#1a1a1a");
        k.lens(L / 2 + 0.14, 0, 0.2, 0, 0.022, k.tack, p.sail, { spar: "rope" });
        k.lens(L / 2 + 0.07, 0, 0.21, 0, 0.02, k.tack, p.sail, { spar: "rope" });
        k.lens(-0.16, 0, -0.33, k.tack * 0.05 * k.sw, 0.035, k.tack, p.sail);
        for (const x of [0.18, 0.02, -0.15]) {
          k.square(x, W * 2.1, 0.04, p.sail);
          k.square(x + 0.01, W * 1.75, 0.033, p.sail, { h: 0.08 });
          k.square(x + 0.02, W * 1.35, 0.026, p.sail, { h: 0.11 });
          k.mast(x);
        }
        k.flag(0.02, 0, 0.07, "#c23b2e", 0.007);
      },
    },
    {
      id: "statenjacht", name: "Pronkjacht", note: "Verguld en gepoetst, met een kajuit voor deftige gasten.",
      len: 0.44, beam: 0.14, speed: 0.34, cargo: 0,
      palettes: [
        { hull: "#2b4f7a", deck: "#d2ad78", roef: "#8c2f28", sail: "#f6f1e4", flag: "#e1662d" },
        { hull: "#1f1f22", deck: "#cfa874", roef: "#2f5a3b", sail: "#f6f1e4", flag: "#e1662d" },
      ],
      draw(k, b, p) {
        const L = 0.44, W = 0.14, o = { full: 0.1, bow: 0.4, stern: 0.65, bowFill: 0.95, sternFill: 0.95 };
        k.bowsprit(L / 2 - 0.01, L / 2 + 0.05);
        k.hull(L, W, o, p.hull, 0.014);
        k.inner(L * 0.95, W * 0.88, o, GOLD, -0.002);
        k.inner(L * 0.89, W * 0.8, o, p.deck, -0.004);
        k.planks(L * 0.89, W * 0.8, o, -0.004, 7);
        for (const s of [-1, 1]) k.ellipse(0.04, s * W * 0.55, 0.055, 0.015, p.hull, GOLD);
        k.rect(-0.2, -0.05, 0.11, 0.1, p.roef, GOLD, 0.016);
        k.line(-0.2, 0, -0.09, 0, 0.003, GOLD);
        for (const x of [-0.18, -0.15, -0.12]) for (const y of [-0.035, 0.035]) k.rect(x, y - 0.006, 0.012, 0.012, "#ffd76a", null);
        k.circle(-L / 2 - 0.004, 0, 0.01, "#ffd76a", EDGE, 0.012);
        k.person(0.11, -0.03, "#7a2e5a", "#2b2b2b");
        k.person(0.13, 0.02, "#2f6fa3", "#e9e2cf");
        k.flag(-L / 2, 0, 0.06, p.flag, 0.014);
        k.lens(L / 2 + 0.045, 0, 0.09, 0, 0.02, k.tack, p.sail, { spar: "rope" });
        k.lens(0.08, 0, -0.15, k.tack * 0.055 * k.sw, 0.042, k.tack, p.sail);
        k.mast(0.08);
        k.flag(0.08, 0, 0.08, p.flag, 0.006);
      },
    },
    {
      id: "vlot", name: "Houtvlot", note: "Stammen aan elkaar gesjord, een tentje en een lapje zeil.",
      len: 0.32, beam: 0.2, speed: 0.09, cargo: 0,
      palettes: [
        { log: "#7a5232", log2: "#8f6440", tent: "#b88a4a", sail: "#d8c8a0" },
        { log: "#6b4a30", log2: "#80593a", tent: "#8a6a42", sail: "#cdb58a" },
      ],
      draw(k, b, p) {
        const L = 0.32, W = 0.2, n = 6, th = (W / n) * 0.95;
        const logs = Array.from({ length: n }, (_, i) => ({ y: -W / 2 + ((i + 0.5) * W) / n, a: -L / 2 + ((i * 37) % 5) * 0.006, b: L / 2 - ((i * 53) % 4) * 0.008 }));
        for (const g of logs) k.line(g.a + 0.012, g.y + 0.018, g.b + 0.012, g.y + 0.018, th, "rgba(0,20,38,0.3)");
        logs.forEach((g, i) => {
          k.line(g.a, g.y, g.b, g.y, th, i % 2 ? p.log : p.log2);
          k.line(g.a, g.y - th * 0.2, g.b, g.y - th * 0.2, th * 0.25, "rgba(255,230,190,0.15)");
        });
        for (const x of [0.1, -0.1]) k.line(x, -W / 2, x, W / 2, 0.005, "#d8c08a");
        k.line(-L / 2 + 0.02, 0.05, -L / 2 - 0.08, 0.06 + Math.sin(k.t * 1.1) * 0.01, 0.006, WOOD_L);
        k.rect(-0.11, -0.055, 0.09, 0.11, p.tent, EDGE, 0.02);
        k.line(-0.11, 0, -0.02, 0, 0.003, "rgba(0,0,0,0.4)");
        k.person(-0.13, 0.06, "#3f6e4a", "#c9a26a");
        k.square(0.07, 0.17, 0.03, p.sail, { h: 0.04 });
        k.mast(0.07, 0, 0.007);
      },
    },
    {
      id: "schapenveer", name: "Schapenveer", note: "Open schuit met een herder, een hond en schapen.",
      len: 0.34, beam: 0.15, speed: 0.16, cargo: 6,
      palettes: [
        { hull: "#6e4a2e", deck: "#b8905e", sail: OCHRE, shirt: "#3f6e4a" },
        { hull: "#3e5566", deck: "#bc935f", sail: TAN, shirt: "#8a3a2a" },
      ],
      draw(k, b, p) {
        const L = 0.34, W = 0.15, o = { full: 0, bow: 0.35, stern: 0.55, bowFill: 0.92, sternFill: 0.92 };
        k.hull(L, W, o, p.hull, 0.012);
        k.inner(L * 0.9, W * 0.82, o, p.deck);
        k.planks(L * 0.9, W * 0.82, o, 0, 6);
        const slots = [[0.075, -0.03], [0.075, 0.03], [0.02, -0.035], [0.02, 0.02], [-0.04, -0.03], [-0.045, 0.03]];
        for (let i = 0; i < Math.min(b.cargo || 0, 6); i++) {
          const [x, y] = slots[i], a = Math.sin(k.t * 0.7 + i * 2.1) * 0.8 + (i % 2 ? 0.4 : -0.4);
          k.circle(x, y, 0.019, "#f2efe8", "rgba(0,0,0,0.3)", 0.006);
          k.circle(x - 0.008, y - 0.006, 0.01, "#f7f5ef");
          k.circle(x + 0.006, y + 0.007, 0.01, "#f7f5ef");
          k.circle(x + Math.cos(a) * 0.019, y + Math.sin(a) * 0.019, 0.007, "#2b2724");
        }
        k.person(-0.12, 0.01, p.shirt, "#6b4a2c");
        k.line(-0.12, 0.01, -0.07, 0.05, 0.003, WOOD_D);
        k.ellipse(-0.105, -0.035, 0.012, 0.007, "#4a3324");
        k.lens(0.12, 0, -0.02, k.tack * 0.04 * k.sw, 0.03, k.tack, p.sail);
        k.mast(0.12);
      },
    },
  ];

  const byId = Object.fromEntries(TYPES.map((t) => [t.id, t]));

  function make(id, rnd = Math.random) {
    const T = byId[id];
    return {
      type: id,
      pal: Math.floor(rnd() * T.palettes.length),
      tack: rnd() < 0.5 ? 1 : -1,
      crates: Array.from({ length: 5 }, () => CARGO[Math.floor(rnd() * CARGO.length)]),
      cargo: T.cargo ? Math.floor(rnd() * (T.cargo + 1)) : 0,
      furl: 0, row: rnd() * 10, oarRest: 0, t: 0, heading: 0, sway: 0,
    };
  }

  function draw(ctx, b) {
    const T = byId[b.type];
    if (!T) return;
    T.draw(kit(ctx, b), b, T.palettes[(b.pal || 0) % T.palettes.length]);
  }

  // Welke typen op het bord varen (keuze van de gebruiker uit boten.html). Leeg = allemaal.
  // Niet gekozen: langschip, jonk, vlerkprauw, galei.
  const enabled = [
    "roeiboot", "kano", "visser", "kotter", "schoener", "brik", "fluit", "galjoen",
    "kogge", "platbodem", "dhow", "vrachtschuit", "klipper", "statenjacht", "vlot", "schapenveer",
  ];

  return { list: TYPES, byId, make, draw, enabled, CARGO };
})();
