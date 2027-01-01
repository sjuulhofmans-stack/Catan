// Geanimeerde zee als achtergrond (WebGL-fragmentshader, eigen code).
// Uitgangspunt: een enorm eiland, gezien van grote hoogte, op een zeer kalme zee.
// - Oppervlak: trage deining + fijne, gladde structuur, belicht met diffuus licht,
//   hemelreflectie en een zacht zonnepad.
// - Rond het eiland (de bordtegels): ondiep turquoise water met zandbanken en golflijnen die
//   langzaam (periode ~9 s) op de kust aanrollen. Dit fadet in met Sea.setShore(1) bij de start.
// Wordt op halve resolutie gerenderd en door de browser opgeschaald: zee is zacht, dus dat
// scheelt veel rekenwerk zonder zichtbaar verschil.
const Sea = (() => {
  const RENDER_SCALE = 0.5;
  const MAX_TILES = 64;
  const MAX_FISH = 12;

  const VERT = `
    attribute vec2 aPos;
    void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
  `;

  const FRAG = `
    precision highp float;

    uniform float uTime;
    uniform vec2  uRes;
    uniform vec2  uOrigin;   // bordpunt (0,0) in canvaspixels
    uniform float uScale;    // canvaspixels per bordeenheid (1 eenheid = straal van een tegel)
    uniform float uShore;    // 0 = open zee, 1 = eiland + kust zichtbaar
    uniform vec2  uTiles[${MAX_TILES}];
    uniform int   uTileCount;
    uniform float uBoundR;   // straal van een cirkel die het hele eiland omvat
    uniform float uFarCut;   // buiten uBoundR + uFarCut: afstand benaderen (3 = snel; 8 = naadloos, ook bij een los eiland)
    uniform vec2  uFish[${MAX_FISH * 6}]; // visgronden: per stuk 6 hoekpunten (ingekrompen haak, js/fishgrounds.js)
    uniform int   uFishCount;
    uniform float uFishRound; // ronding van de hoeken
    uniform float uLoop;      // 0 = gewoon; > 0 = periode in s: alles loopt naadloos rond (videozee, zie onderaan)

    // Hoeksnelheid; in de lus afgerond op een geheel aantal periodes per lus
    float rate(float w) {
      return uLoop > 0.0 ? max(1.0, floor(w * uLoop / 6.2831853 + 0.5)) * 6.2831853 / uLoop : w;
    }
    // Verschuiving v·t; in de lus een cirkel met dezelfde beginsnelheid, na uLoop s weer op het begin
    vec2 drift(vec2 v, float t) {
      if (uLoop <= 0.0) return v * t;
      float a = 6.2831853 * t / uLoop;
      return uLoop / 6.2831853 * (v * sin(a) + vec2(-v.y, v.x) * (1.0 - cos(a)));
    }

    // Hash zonder sin() (stabiel op alle GPU's)
    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    vec2 grad(vec2 i) {
      float a = hash12(i) * 6.2831853;
      return vec2(cos(a), sin(a));
    }

    // Gradient noise, bereik ongeveer [-0.7, 0.7]
    float gnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
      float a = dot(grad(i),                 f);
      float b = dot(grad(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
      float c = dot(grad(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
      float d = dot(grad(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
      return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    }

    const mat2 ROT = mat2(1.6, 1.2, -1.2, 1.6);

    // Hoogte van het wateroppervlak.
    // Het eiland is enorm en we kijken van grote hoogte: de zee is dus fijn van textuur en
    // beweegt heel traag. Gladde noise (geen scherpe toppen) houdt het rustig.
    float height(vec2 p, float t) {
      float h = 0.0;
      // zeer trage, lange deining
      h += 0.24 * sin(dot(p, vec2(0.86, 0.50)) * 2.0 + t * rate(0.75));
      h += 0.15 * sin(dot(p, vec2(-0.40, 0.92)) * 2.8 + t * rate(0.95));
      h += 0.06 * sin(dot(p, vec2(0.97, -0.24)) * 5.5 + t * rate(1.30));
      // fijne oppervlaktestructuur die rustig verschuift
      vec2 q = p * 3.0 + drift(vec2(0.065, 0.040), t);
      vec2 dq = drift(vec2(0.080, -0.050), t);
      float a = 0.3;
      for (int i = 0; i < 4; i++) {
        h += a * gnoise(q);
        q = ROT * q + dq;
        a *= 0.5;
      }
      return h;
    }

    // Afstand tot een flat-top zeshoek met binnenstraal r
    float sdHex(vec2 p, float r) {
      p = abs(p);
      const vec3 k = vec3(-0.866025404, 0.5, 0.577350269);
      p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
      p -= vec2(clamp(p.x, -k.z * r, k.z * r), r);
      return length(p) * sign(p.y);
    }

    // Afstand tot de kust van het eiland (negatief = op het eiland)
    float islandDist(vec2 bp) {
      // Ver van het eiland is de exacte afstand niet nodig (daar is het toch diep): scheelt veel rekenwerk
      float r = length(bp);
      if (r > uBoundR + uFarCut) return r - uBoundR;
      float d = 1e5;
      for (int i = 0; i < ${MAX_TILES}; i++) {
        if (i >= uTileCount) break;
        d = min(d, sdHex(bp - uTiles[i], 0.866));
      }
      return d;
    }

    // Afstand tot de visgronden (veelhoeken met 6 hoekpunten, negatief = erin; iq's sdPolygon).
    // Alles in één functie: WebGL1 staat alleen lusindices als index in een uniform-array toe.
    float fishDist(vec2 p) {
      float d = 1e5;
      for (int i = 0; i < ${MAX_FISH}; i++) {
        if (i >= uFishCount) break;
        vec2 prev = uFish[i * 6 + 5];
        float dd = 1e5, s = 1.0;
        for (int j = 0; j < 6; j++) {
          vec2 vi = uFish[i * 6 + j];
          vec2 e = prev - vi, w = p - vi;
          vec2 b = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
          dd = min(dd, dot(b, b));
          bvec3 c = bvec3(p.y >= vi.y, p.y < prev.y, e.x * w.y > e.y * w.x);
          if (all(c) || all(not(c))) s = -s;
          prev = vi;
        }
        d = min(d, s * sqrt(dd));
      }
      return d - uFishRound;
    }

    // Zandbanken en bodemstructuur onder ondiep water (staat stil)
    float seabed(vec2 p) {
      return gnoise(p * 1.2) + 0.5 * gnoise(p * 2.7 + 5.0) + 0.25 * gnoise(p * 6.0 + 9.0);
    }

    void main() {
      vec2 fc = gl_FragCoord.xy;
      vec2 bp = vec2(fc.x - uOrigin.x, -(fc.y - uOrigin.y)) / uScale; // bordcoördinaten
      float t = uTime;

      float d = islandDist(bp);
      float depth = mix(4.0, clamp(d, 0.0, 8.0), uShore);

      // Normaal van het oppervlak via eindige differenties (laag = kalm water)
      float e = 0.03;
      float h0 = height(bp, t);
      float hx = height(bp + vec2(e, 0.0), t);
      float hy = height(bp + vec2(0.0, e), t);
      float strength = mix(0.05, 0.11, smoothstep(0.0, 2.0, depth));
      // Windvlagen: rimpelvelden die rustig over het water trekken (meer textuur waar het waait)
      float gust = smoothstep(-0.25, 0.45, gnoise(bp * 0.32 + drift(vec2(0.045, 0.018), t)) + 0.4 * gnoise(bp * 0.8 - drift(vec2(0.03, 0.0), t)));
      strength *= 0.75 + 0.7 * gust;
      vec3 n = normalize(vec3(-(hx - h0) / e * strength, -(hy - h0) / e * strength, 1.0));

      // Waterkleur naar diepte
      vec3 deep    = vec3(0.010, 0.080, 0.19);
      vec3 mid     = vec3(0.015, 0.250, 0.40);
      vec3 shallow = vec3(0.090, 0.600, 0.60);
      vec3 col = mix(shallow, mid, smoothstep(0.0, 1.8, depth));
      col = mix(col, deep, smoothstep(1.8, 7.0, depth));

      // Ondiep water: zandbanken schemeren door, vlak bij de kust bijna zandkleurig
      float shallowMask = (1.0 - smoothstep(0.0, 1.8, depth)) * uShore;
      col += vec3(0.10, 0.16, 0.12) * seabed(bp) * shallowMask;
      col = mix(col, vec3(0.50, 0.78, 0.70), (1.0 - smoothstep(0.0, 0.2, depth)) * 0.35 * uShore);

      // Visgronden ("diepe kuil", gekozen uit https://claude.ai/artifact/Rm6F1yQ3WaZoemYpdRR4dP, variant 6g):
      // een donkere, koele kuil vlak voor de kust die zacht in de zee overloopt, met een dun schuimrandje (verderop)
      float fd = (uFishCount > 0 && d < 1.5) ? fishDist(bp) : 1e5;
      float pool = (1.0 - smoothstep(-0.12, 0.16, fd)) * uShore;
      if (pool > 0.0) {
        col = mix(col, vec3(0.02, 0.17, 0.31), pool * 0.62);
        col += vec3(0.0, 0.03, 0.05) * seabed(bp * 2.0) * pool;
      }

      // Grote vlekken (windvelden) die heel langzaam verschuiven
      float patches = gnoise(bp * 0.22 + drift(vec2(0.016, 0.010), t)) + 0.5 * gnoise(bp * 0.5 - drift(vec2(0.02, 0.02), t));
      col *= 0.92 + 0.3 * patches;

      // Licht
      vec2 uv = fc / uRes;
      vec3 L = normalize(vec3(-0.45, -0.55, 0.70));
      vec3 V = vec3(0.0, 0.0, 1.0);
      float diff = clamp(dot(n, L), 0.0, 1.0);
      col *= 0.75 + 0.35 * diff;
      float fres = pow(1.0 - clamp(n.z, 0.0, 1.0), 3.0);
      col += vec3(0.45, 0.62, 0.75) * fres;

      // Zonneschittering in een zonnepad linksboven: zacht, zonder flikkering
      vec3 H = normalize(L + V);
      float glitterZone = exp(-pow(length((uv - vec2(0.18, 0.82)) * vec2(1.0, 1.4)) / 0.45, 2.0));
      float spec = pow(clamp(dot(n, H), 0.0, 1.0), 60.0);
      col += vec3(1.0, 0.95, 0.85) * spec * (0.08 + 0.8 * glitterZone);
      col += vec3(0.10, 0.12, 0.12) * glitterZone;

      // Golven die rustig op de kust aanrollen (periode ~5 s)
      float w = rate(6.2831853 / 5.0);
      float k = 6.2831853 / 0.22;                                   // afstand tussen de golflijnen
      float bend = gnoise(bp * 1.3) * 1.2 + gnoise(bp * 3.1 + 2.0) * 0.4; // golflijnen niet perfect evenwijdig
      float wave = 0.5 + 0.5 * sin(d * k + t * w + bend * 3.0);
      float crest = smoothstep(0.86, 1.0, wave);
      // verder van de kust vervagen de golven; vlakbij worden ze duidelijker
      float waveZone = pow(smoothstep(0.55, 0.04, d), 1.6) * smoothstep(0.0, 0.05, d);
      // golflijnen onderbroken, zoals echte golven die niet overal tegelijk breken
      float breakup = smoothstep(0.42, 0.72, gnoise(bp * 2.5 + drift(vec2(0.008, 0.0), t)) * 0.5 + 0.5
                                            + 0.25 * gnoise(bp * 7.0));
      float rollers = crest * waveZone * breakup;

      // Branding: zachte schuimrand die in hetzelfde ritme op en neer spoelt
      float swash = 0.5 + 0.5 * sin(t * w + bend * 3.0);
      float surfW = 0.035 + 0.035 * swash + 0.02 * (gnoise(bp * 6.0) * 0.5 + 0.5);
      float surf = 1.0 - smoothstep(0.0, surfW, d);

      float foam = clamp(surf * 0.85 + rollers * 0.55, 0.0, 1.0) * step(-0.03, d) * uShore;
      col = mix(col, vec3(0.90, 0.96, 1.0), foam);

      // Rand van de visgrond: heel dun, onderbroken schuimlijntje (±1 renderpixel) dat rustig meebeweegt
      if (fd < 0.1) {
        float px = 1.0 / uScale; // één renderpixel in bordeenheden
        float brk = smoothstep(0.35, 0.7, gnoise(bp * 6.0 + drift(vec2(0.04, 0.02), t)) * 0.5 + 0.5);
        float fl = 1.0 - smoothstep(0.6 * px, 2.0 * px, abs(fd - 0.01 + 0.006 * sin(t * rate(1.2) + bp.x * 6.0)));
        col = mix(col, vec3(0.93, 0.97, 1.0), fl * brk * 0.55 * uShore);
      }

      // Vignet
      col *= 1.0 - 0.35 * pow(length(uv - 0.5) * 1.3, 2.0);

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  let canvas, gl, loc = {};
  let shore = 0, shoreTarget = 0;
  let origin = [0, 0], scale = 1;
  let boardSvg = null, boardModel = null;
  const tileData = new Float32Array(MAX_TILES * 2);
  let tileCount = 0;
  const fishData = new Float32Array(MAX_FISH * 12);
  let fishCount = 0, fishRound = 0.05;
  let boundR = 0;
  let farCut = 3;
  let renderScale = RENDER_SCALE;
  let perfFrames = 0, perfStart = 0, perfChecked = false;
  const startTime = performance.now();
  let lastFrame = startTime;
  let simTime = 0;       // zeetijd in s

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  let running = false;

  let recoverTimer = null, recoverTries = 0;

  function init(el, opts = {}) {
    attach(el);
    // Standaard de lichte zee (geen WebGL). Schakelaar: Sea.setMode("lite"/"live"/"video") of ?zee=lite / live / video
    // in de adresbalk; onthouden in localStorage. Videozee alleen op het bord (de editor wijzigt de kust voortdurend).
    const q = new URLSearchParams(location.search).get("zee");
    let want = q === "lite" || q === "live" || q === "video" ? q : "";
    try { if (want) localStorage.setItem(MODE_KEY, want); else want = localStorage.getItem(MODE_KEY); } catch { /* opslag geblokkeerd */ }
    want = want || "lite";
    if (want === "lite") mode = "lite";
    else if (want === "video" && opts.video && window.MediaRecorder && canvas.captureStream) mode = "video";
    if (mode === "lite") { buildLite(); return; }
    endMarker = document.createComment("einde zee-lagen");
    canvas.after(endMarker);
    front = canvas;
    window.addEventListener("resize", resize);
    // Geen WebGL (bijv. Chrome heeft de GPU uitgezet na een paar crashes): een canvas waarvan de WebGL-context
    // mislukt tekent Chrome wit over het hele scherm. Daarom onzichtbaar maken en de stilstaande zee eronder tonen.
    if (!setupGL()) {
      canvas.classList.add("no-webgl", "lost");
      document.body.classList.add("sea-fallback");
      console.warn("Zee: geen WebGL, stilstaande zee");
      scheduleRecover();
    }
    // Terug uit slaap/ander tabblad: meteen proberen i.p.v. op de timer te wachten
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && canvas.classList.contains("lost")) tryRestore();
    });
  }

  function attach(el) {
    canvas = el;
    // Raakt de GPU de context kwijt (GPU-reset, scherm/laptop even in slaap, de 3D-dobbelstenen), dan zou het
    // canvas zwart/wit blijven. Daarom: terugval op de CSS-zee en zelf actief herstellen (recover).
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault(); // anders komt de context nooit terug
      if (el !== canvas || released) return; // released: zelf vrijgegeven (videozee)
      console.warn("Zee: WebGL-context kwijt, herstel volgt");
      markLost();
    });
    canvas.addEventListener("webglcontextrestored", () => {
      if (el !== canvas) return;
      console.info("Zee: WebGL-context hersteld");
      tryRestore();
    });
  }

  function markLost() {
    running = false;
    if (mode === "video") {
      abortRecording();
      gl = null;
      canvas.classList.add("lost");
      if (front !== canvas) { scheduleCheck(3000); return; } // video staat er al: later gewoon opnieuw opnemen
    }
    canvas.classList.add("lost");
    document.body.classList.add("sea-fallback");
    scheduleRecover();
  }

  // Herstel: niet wachten op webglcontextrestored (komt soms nooit, bijv. als het verlies alleen via het vangnet
  // in frame() werd gezien). Elke paar seconden: is de context terug, shader opnieuw opbouwen; anders een vers
  // canvas in de plaats zetten (nieuwe context). Gebruiker 2026-12-15: na een paar minuten stilstaand bleef de zee blauw.
  function scheduleRecover() {
    clearTimeout(recoverTimer);
    const wait = Math.min(30000, 2000 + recoverTries * 1000);
    recoverTimer = setTimeout(tryRestore, wait);
  }

  function tryRestore() {
    clearTimeout(recoverTimer);
    if (mode === "video") { videoCheck(); return; }
    if (running && gl && !gl.isContextLost()) return;
    if (document.visibilityState !== "visible") { scheduleRecover(); return; } // pas als het scherm weer zichtbaar is
    recoverTries++;
    if (!(gl && !gl.isContextLost() && setupGL())) {
      // Vers canvas: de oude context blijft dood. Onzichtbaar (.lost) tot de shader werkt (mislukt = wit).
      const fresh = canvas.cloneNode(false);
      fresh.classList.add("lost");
      fresh.classList.remove("no-webgl");
      canvas.replaceWith(fresh);
      attach(fresh);
      gl = null;
      if (!setupGL()) { scheduleRecover(); return; }
    }
    console.info("Zee: weer actief na herstel");
    recoverTries = 0;
    canvas.classList.remove("lost", "no-webgl");
    document.body.classList.remove("sea-fallback");
  }

  function setupGL() {
    gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "high-performance" });
    if (!gl || gl.isContextLost()) { gl = null; return false; }
    try {
      const program = gl.createProgram();
      gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); // één driehoek over het scherm
      const aPos = gl.getAttribLocation(program, "aPos");
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      for (const name of ["uTime", "uRes", "uOrigin", "uScale", "uShore", "uTiles", "uTileCount", "uBoundR", "uFarCut", "uFish", "uFishCount", "uFishRound", "uLoop"]) {
        loc[name] = gl.getUniformLocation(program, name);
      }
    } catch (err) {
      console.warn("Zee-shader werkt niet op dit apparaat:", err);
      gl = null;
      return false;
    }

    resize();
    if (!running) { running = true; requestAnimationFrame(frame); }
    return true;
  }

  function resize() {
    if (gl) {
      canvas.width = Math.max(1, Math.round(innerWidth * renderScale));
      canvas.height = Math.max(1, Math.round(innerHeight * renderScale));
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    updateBoard();
  }

  // Koppel de zee aan het bord, zodat de kust precies langs de tegels loopt
  // exactRange: hoe ver buiten het eiland de kustafstand exact wordt berekend. Het compacte spelbord
  // kan met 3 (snel); de kaarteditor (los, verspreid eiland) gebruikt 8, anders zie je een cirkelnaad.
  function setBoard(svg, model, { exactRange = 3 } = {}) {
    boardSvg = svg;
    boardModel = model;
    farCut = exactRange;
    if (mode === "lite") { boardShore(model); return; }
    tileCount = Math.min(model.tiles.length, MAX_TILES);
    boundR = 0;
    model.tiles.slice(0, tileCount).forEach((t, i) => {
      const x = t.center.x / model.size;
      const y = t.center.y / model.size;
      tileData[i * 2] = x;
      tileData[i * 2 + 1] = y;
      boundR = Math.max(boundR, Math.hypot(x, y) + 1);
    });
    setFishgrounds(model.fishgrounds || [], model.size);
    updateBoard();
  }

  // Visgronden (js/fishgrounds.js): ingekrompen haak per stuk, afstand − ronding geeft afgeronde hoeken
  function setFishgrounds(list, size = 1) {
    if (mode === "lite") { if (boardModel) boardShore({ ...boardModel, fishgrounds: list }); return; }
    fishCount = Math.min(list.length, MAX_FISH);
    fishData.fill(0);
    list.slice(0, fishCount).forEach((f, i) => {
      f.inset.forEach((p, j) => { fishData[(i * 6 + j) * 2] = p.x / size; fishData[(i * 6 + j) * 2 + 1] = p.y / size; });
      fishRound = f.r / size;
    });
    scheduleCheck();
  }

  function updateBoard() {
    if (!boardSvg) return;
    if (mode === "lite") { litePlace(); return; }
    const m = boardSvg.getScreenCTM();
    if (!m) return;
    origin = [m.e * renderScale, (innerHeight - m.f) * renderScale];
    scale = m.a * boardModel.size * renderScale;
    scheduleCheck();
  }

  function setShore(on) {
    shoreTarget = on ? 1 : 0;
    if (lite) {
      if (on && waiting) { liteShore(waiting); waiting = null; }
      lite.shore.classList.toggle("on", !!on);
    }
    scheduleCheck(50);
  }

  function frame(now) {
    if (!running || !gl) { running = false; return; }
    // Vangnet: niet altijd komt er een webglcontextlost-melding; een dood canvas tekent Chrome wit
    if (gl.isContextLost()) { markLost(); return; }
    const gap = now - lastFrame;
    const dt = Math.min(0.1, gap / 1000);
    lastFrame = now;
    simTime += dt;
    shore += (shoreTarget - shore) * Math.min(1, dt * 0.9); // zacht in- en uitfaden

    let uShore = shore, uTime = simTime;
    if (mode === "video") {
      uTime = loopPhase(now); // wandklok: video's en live beeld lopen gelijk
      if (rec && front !== canvas) uShore = SCENE_SHORE[rec.scene]; // opname onder een video
      if (rec && !rec.done) recordFrame(now, gap, uShore);
    }

    gl.uniform1f(loc.uTime, uTime);
    gl.uniform1f(loc.uLoop, mode === "video" ? LOOP_T : 0);
    gl.uniform2f(loc.uRes, canvas.width, canvas.height);
    gl.uniform2f(loc.uOrigin, origin[0], origin[1]);
    gl.uniform1f(loc.uScale, scale);
    gl.uniform1f(loc.uShore, uShore);
    gl.uniform2fv(loc.uTiles, tileData);
    gl.uniform1i(loc.uTileCount, tileCount);
    gl.uniform1f(loc.uBoundR, boundR);
    gl.uniform1f(loc.uFarCut, farCut);
    gl.uniform2fv(loc.uFish, fishData);
    gl.uniform1i(loc.uFishCount, fishCount);
    gl.uniform1f(loc.uFishRound, fishRound);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    checkPerformance(now);
    requestAnimationFrame(frame);
  }

  // Eén keer na het opstarten: is de laptop te traag, render dan op lagere resolutie.
  // Alleen meten als de pagina zichtbaar is (verborgen tabbladen worden door de browser vertraagd).
  function checkPerformance(now) {
    if (mode === "video") return; // opnames altijd op halve resolutie; afspelen kost bijna niets
    if (perfChecked || document.visibilityState !== "visible") { perfStart = 0; return; }
    if (!perfStart) { perfStart = now; perfFrames = 0; return; }
    perfFrames++;
    const elapsed = now - perfStart;
    if (elapsed < 3000) return;
    const fps = (perfFrames * 1000) / elapsed;
    perfChecked = true;
    if (fps < 40 && fps > 5) { // < 5 fps: venster staat waarschijnlijk op de achtergrond; niet op reageren
      renderScale = 0.33;
      resize();
      console.info(`Zee: ${fps.toFixed(0)} fps, resolutie verlaagd`);
    }
  }

  // ---------- Lichte zee (standaard sinds 2026-12-18; Sea.setMode("lite")) ----------
  // Geen WebGL: de shader kostte ±7,6 ms per frame en liet samen met de 3D-dobbelstenen de GPU crashen.
  // - Water: twee naadloze plaatjes (één keer bij het laden berekend, zelfde licht als de shader) die met een
  //   CSS-transform langzaam in verschillende richtingen schuiven; dat doet de compositor, bijna gratis.
  //   Samen geven ze een steeds wisselend patroon (andere tegelmaat, andere richting).
  // - Kust: SVG's ter grootte van het eiland, onder het bord. Eén stilstaande laag (lagune, zandbanken,
  //   visgronden; één keer getekend) en dunne golflijnen op vaste afstanden van de kust waarvan alleen de
  //   dekking animeert (WAAPI, ook op de compositor): de oplichtende lijn loopt in ±5 s naar de kust.
  const LITE_TILE_A = 512, LITE_TILE_B = 666; // css-px, moeten kloppen met .sl-a / .sl-b in style.css
  const WAVE_PERIOD = 5000, WAVE_SPACING = 0.22; // ms; afstand tussen golflijnen in tegelstralen (zoals de shader)
  const FOAM = "rgb(232,246,255)";
  // Telefoon of tablet: de kust op kleine canvassen i.p.v. SVG-filters (leanShore). Safari op de iPhone rekent elk filter
  // op volle schermscherpte uit en hield zo ±2 GB vast: de pagina liep vast bij het openen (docs/prestaties.md)
  const LEAN = matchMedia("(pointer: coarse)").matches || Math.min(innerWidth, innerHeight) <= 600;
  let lite = null;   // { root, shore, box, anims }
  let liteSeq = 0;   // unieke id's voor filters/maskers bij elke herbouw

  function buildLite() {
    canvas.style.display = "none";
    const root = document.createElement("div");
    root.className = "sea-lite";
    root.setAttribute("aria-hidden", "true");
    root.innerHTML = '<div class="sl-water sl-a"></div><div class="sl-water sl-b"></div><div class="sl-shore"></div><div class="sl-light"></div>';
    canvas.after(root);
    lite = { root, shore: root.querySelector(".sl-shore"), box: null, anims: [] };
    const t0 = performance.now();
    root.querySelector(".sl-a").style.backgroundImage = `url(${waterTexture(11)})`;
    root.querySelector(".sl-b").style.backgroundImage = `url(${waterTexture(29)})`;
    console.info(`Zee: lichte zee (geen WebGL), water in ${(performance.now() - t0).toFixed(0)} ms berekend`);
    window.addEventListener("resize", updateBoard);
  }

  // Naadloos waterplaatje (512 px): deining + fijne structuur, belicht zoals de shader (diffuus, hemel, glans)
  // Eén keer berekenen en bewaren (±1 s rekenwerk); TEX_VER ophogen als het recept verandert
  const TEX_VER = 1;
  function waterTexture(seed) {
    const key = `hexbord-zee-water-${TEX_VER}-${seed}`;
    try { const c = localStorage.getItem(key); if (c) return c; } catch (e) { /* geen opslag */ }
    const url = makeWaterTexture(seed);
    try { localStorage.setItem(key, url); } catch (e) { /* vol: dan elke keer opnieuw */ }
    return url;
  }

  function makeWaterTexture(seed) {
    const N = 512, F = 12, PX = 1 / 110; // F = noisecellen per plaatje; PX = één pixel in tegelstralen (±1080p)
    let s = seed >>> 0;
    const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const table = (P) => { const g = new Float32Array(P * P * 2); for (let i = 0; i < P * P; i++) { const a = rnd() * 6.2831853; g[2 * i] = Math.cos(a); g[2 * i + 1] = Math.sin(a); } return { P, g }; };
    const noise = (nz, x, y) => { // periodieke gradient noise, x/y in cellen
      const P = nz.P, g = nz.g;
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
      const x0 = ((xi % P) + P) % P, y0 = ((yi % P) + P) % P, x1 = (x0 + 1) % P, y1 = (y0 + 1) % P;
      const k00 = (y0 * P + x0) * 2, k10 = (y0 * P + x1) * 2, k01 = (y1 * P + x0) * 2, k11 = (y1 * P + x1) * 2;
      const a = g[k00] * fx + g[k00 + 1] * fy, b = g[k10] * (fx - 1) + g[k10 + 1] * fy;
      const c = g[k01] * fx + g[k01 + 1] * (fy - 1), d = g[k11] * (fx - 1) + g[k11 + 1] * (fy - 1);
      const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10), uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      const ab = a + (b - a) * ux, cd = c + (d - c) * ux;
      return ab + (cd - ab) * uy;
    };
    const oct = [table(F), table(2 * F), table(4 * F), table(8 * F)], amp = [0.3, 0.15, 0.075, 0.0375];
    const patchT = table(2), patchT2 = table(4), gustT = table(3);
    const TAU = 6.2831853;
    const h = new Float32Array(N * N);
    for (let y = 0; y < N; y++) {
      const v = y / N;
      for (let x = 0; x < N; x++) {
        const u = x / N;
        let hh = 0.24 * Math.sin(TAU * (u + v)) + 0.15 * Math.sin(TAU * (2 * v - u) + 1.3) + 0.06 * Math.sin(TAU * (3 * u - v) + 2.1);
        for (let o = 0; o < 4; o++) hh += amp[o] * noise(oct[o], u * oct[o].P, v * oct[o].P);
        h[y * N + x] = hh;
      }
    }
    const cv = document.createElement("canvas");
    cv.width = cv.height = N;
    const ctx = cv.getContext("2d");
    const img = ctx.createImageData(N, N), px = img.data;
    const L = [-0.45, -0.55, 0.70], Ll = Math.hypot(...L); L[0] /= Ll; L[1] /= Ll; L[2] /= Ll;
    const H = [L[0], L[1], L[2] + 1], Hl = Math.hypot(...H); H[0] /= Hl; H[1] /= Hl; H[2] /= Hl;
    const base = [0.012, 0.157, 0.285]; // tussen "mid" en "deep" van de shader (open zee)
    const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let y = 0; y < N; y++) {
      const v = y / N, yu = ((y + N - 1) % N) * N, yd = ((y + 1) % N) * N;
      for (let x = 0; x < N; x++) {
        const u = x / N, xl = (x + N - 1) % N, xr = (x + 1) % N;
        const dx = (h[y * N + xr] - h[y * N + xl]) / (2 * PX), dy = (h[yd + x] - h[yu + x]) / (2 * PX);
        const gust = smooth(-0.25, 0.45, noise(gustT, u * 3, v * 3));
        const str = 0.11 * (0.75 + 0.7 * gust);
        let nx = -dx * str, ny = -dy * str, nz = 1;
        const nl = 1 / Math.sqrt(nx * nx + ny * ny + 1); nx *= nl; ny *= nl; nz = nl;
        const diff = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
        const f1 = 1 - nz, fres = f1 * f1 * f1;
        let sp = Math.max(0, nx * H[0] + ny * H[1] + nz * H[2]); // sp^64 ≈ sp^60, zonder pow
        sp *= sp; sp *= sp; sp *= sp; sp *= sp; sp *= sp; sp *= sp;
        const spec = sp;
        const patch = noise(patchT, u * 2, v * 2) + 0.5 * noise(patchT2, u * 4, v * 4);
        const k = (0.92 + 0.3 * patch) * (0.75 + 0.35 * diff);
        const i = (y * N + x) * 4;
        px[i]     = 255 * Math.min(1, base[0] * k + 0.45 * fres + 0.95 * spec * 0.12);
        px[i + 1] = 255 * Math.min(1, base[1] * k + 0.62 * fres + 0.92 * spec * 0.12);
        px[i + 2] = 255 * Math.min(1, base[2] * k + 0.75 * fres + 0.85 * spec * 0.12);
        px[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return cv.toDataURL("image/jpeg", 0.9);
  }

  // Kustlijn(en) van de tegels: randen zonder buurtegel, aan elkaar geregen tot gesloten lussen (svg-eenheden)
  function coastLoops(model) {
    const S = model.size;
    const key = (p) => `${Math.round((p.x / S) * 100)},${Math.round((p.y / S) * 100)}`;
    const centers = new Set(model.tiles.map((t) => key(t.center)));
    const next = new Map();
    for (const t of model.tiles) {
      const c = t.center, pts = Hex.corners(c, S);
      for (let i = 0; i < 6; i++) {
        const a = pts[i], b = pts[(i + 1) % 6];
        if (centers.has(key({ x: a.x + b.x - c.x, y: a.y + b.y - c.y }))) continue; // buurmidden = c + 2·(randmidden − c)
        next.set(key(a), { a, b });
      }
    }
    const loops = [];
    while (next.size) {
      const [k0, e0] = next.entries().next().value;
      next.delete(k0);
      const pts = [e0.a];
      let e = e0;
      for (let guard = 0; guard < 100000; guard++) {
        const kb = key(e.b);
        if (kb === k0) break;
        pts.push(e.b);
        e = next.get(kb);
        if (!e) break;
        next.delete(kb);
      }
      loops.push(pts);
    }
    return loops;
  }

  // De kust van het bord; op een telefoon pas tekenen als hij te zien is (setShore), niet al onzichtbaar achter het menu
  let waiting = null;
  function boardShore(model) {
    if (LEAN && !shoreTarget) waiting = model;
    else { waiting = null; liteShore(model); }
  }

  function liteShore(model, L = lite) {
    if (!L) return;
    L.anims.forEach((a) => a.cancel());
    L.anims = [];
    L.shore.textContent = "";
    L.box = null;
    const tiles = model.tiles || [];
    if (!tiles.length) return;
    const S = model.size;
    const loops = coastLoops(model);
    const f2 = (n) => n.toFixed(2);
    const d = loops.map((l) => "M" + l.map((p) => `${f2(p.x)} ${f2(p.y)}`).join("L") + "Z").join("");
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const l of loops) for (const p of l) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    const M = 3.4 * S;
    x0 -= M; y0 -= M; x1 += M; y1 += M;
    const w = x1 - x0, h = y1 - y0;
    L.box = { x0, y0, w, h };
    if (LEAN) { leanShore(model, L, loops); return; }
    const id = `sl${++liteSeq}`;
    const region = `filterUnits="userSpaceOnUse" x="${f2(x0)}" y="${f2(y0)}" width="${f2(w)}" height="${f2(h)}"`;
    const mregion = `maskUnits="userSpaceOnUse" x="${f2(x0)}" y="${f2(y0)}" width="${f2(w)}" height="${f2(h)}"`;
    const blur = (name, sd) => `<filter id="${id}-${name}" ${region}><feGaussianBlur stdDeviation="${(sd * S).toFixed(3)}"/></filter>`;
    const stroke = (width, color, op, extra = "") => `<path d="${d}" fill="none" stroke="${color}" stroke-opacity="${op}" stroke-width="${(width * S).toFixed(3)}" stroke-linejoin="round" ${extra}/>`;
    const rect = `x="${f2(x0)}" y="${f2(y0)}" width="${f2(w)}" height="${f2(h)}"`;
    const svg = (cls, inner) => `<svg class="sl-layer ${cls}" viewBox="${f2(x0)} ${f2(y0)} ${f2(w)} ${f2(h)}" preserveAspectRatio="none">${inner}</svg>`;

    // Stilstaand: lagune (lichter water naar de kust toe), zandbanken, visgronden
    const fish = typeof FishGrounds !== "undefined" ? (model.fishgrounds || []).map((f) => FishGrounds.roundPath(f.band, f.r)).join("") : "";
    let html = svg("sl-static", `<defs>${blur("lag", 0.32)}${blur("near", 0.25)}${blur("fish", 0.07)}
        <filter id="${id}-sand" ${region}><feTurbulence type="fractalNoise" baseFrequency="${(1.1 / S).toFixed(5)}" numOctaves="3" seed="7"/>
          <feColorMatrix type="matrix" values="0 0 0 0 0.62  0 0 0 0 0.80  0 0 0 0 0.70  0 0 0 1.8 -0.8"/></filter>
        <mask id="${id}-nearm" ${mregion}>${stroke(1.7, "#fff", 1, `filter="url(#${id}-near)"`)}</mask></defs>
      <g filter="url(#${id}-lag)">
        ${stroke(6.2, "rgb(4,62,100)", 0.4)}${stroke(3.8, "rgb(4,70,108)", 0.5)}${stroke(2.2, "rgb(10,108,130)", 0.55)}
        ${stroke(1.1, "rgb(22,150,150)", 0.65)}${stroke(0.42, "rgb(95,180,165)", 0.6)}
      </g>
      <rect ${rect} filter="url(#${id}-sand)" mask="url(#${id}-nearm)" opacity="0.4"/>
      ${fish ? `<path d="${fish}" fill="rgb(5,42,78)" fill-opacity="0.6" filter="url(#${id}-fish)"/>
        <path d="${fish}" fill="none" stroke="${FOAM}" stroke-opacity="0.5" stroke-width="${(0.012 * S).toFixed(3)}" stroke-dasharray="${(0.08 * S).toFixed(3)} ${(0.05 * S).toFixed(3)}"/>` : ""}`);

    // Branding: vaste schuimrand + een bredere die in het golfritme op en neer spoelt
    html += svg("sl-foam", `<defs>${blur("foam", 0.012)}</defs>${stroke(0.085, FOAM, 0.8, `filter="url(#${id}-foam)"`)}`);
    html += svg("sl-anim sl-swash", `<defs>${blur("swash", 0.02)}</defs>${stroke(0.17, FOAM, 0.75, `filter="url(#${id}-swash)"`)}`);

    // Golflijnen: smalle ring op afstand r van de kust (masker: brede streep min iets minder brede), onderbroken
    const rings = [];
    for (let i = 0; i < 6; i++) {
      const r = 0.1 + i * (WAVE_SPACING / 3), lw = 0.024;
      const dash = Array.from({ length: 6 }, () => ((0.1 + Math.random() * 0.6) * S).toFixed(3)).join(" ");
      html += svg("sl-anim sl-ring", `<defs>${blur(`r${i}`, 0.008)}<mask id="${id}-m${i}" ${mregion}>
          ${stroke(2 * (r + lw / 2), "#fff", 1, `stroke-dasharray="${dash}" stroke-dashoffset="${(Math.random() * 2 * S).toFixed(3)}"`)}
          ${stroke(2 * (r - lw / 2), "#000", 1)}</mask></defs>
        <rect ${rect} fill="${FOAM}" mask="url(#${id}-m${i})" filter="url(#${id}-r${i})"/>`);
      const t = Math.min(1, Math.max(0, (0.6 - r) / 0.56));
      rings.push({ r, amp: 0.7 * Math.pow(t * t * (3 - 2 * t), 1.4) });
    }
    L.shore.innerHTML = html;
    animateShore(L, rings);
  }

  function animateShore(L, rings) {
    // Animaties: piek op 50 % van de periode; fase zo dat verre lijnen eerder oplichten (golf loopt naar de kust)
    // (negatieve vertraging = verder in de cyclus beginnen; lijn op afstand r piekt (r / WAVE_SPACING) periode eerder)
    const run = (el, frames, r) => L.anims.push(el.animate(frames, { duration: WAVE_PERIOD, iterations: Infinity, delay: -((r / WAVE_SPACING) % 1) * WAVE_PERIOD, easing: "linear" }));
    run(L.shore.querySelector(".sl-swash"), [{ opacity: 0.05, offset: 0 }, { opacity: 0.05, offset: 0.4 }, { opacity: 0.75, offset: 0.62, easing: "ease-out" }, { opacity: 0.05, offset: 1 }], 0);
    L.shore.querySelectorAll(".sl-ring").forEach((el, i) => {
      const a = rings[i].amp;
      run(el, [{ opacity: 0, offset: 0 }, { opacity: 0, offset: 0.25 }, { opacity: a, offset: 0.5, easing: "ease-in-out" }, { opacity: 0, offset: 0.8 }, { opacity: 0, offset: 1 }], rings[i].r);
    });
    litePlace(L);
  }

  // Dezelfde kust voor telefoon en tablet: acht kleine canvassen (langste kant LEAN_PX), zonder filters en maskers.
  // Een vervaagde streep = een stapel strepen die steeds smaller worden. Zelfde maten en kleuren als liteShore().
  const LEAN_PX = 1000;
  function leanShore(model, L, loops) {
    const { x0, y0, w, h } = L.box, S = model.size, k = LEAN_PX / Math.max(w, h);
    const coast = new Path2D();
    for (const l of loops) { l.forEach((p, i) => (i ? coast.lineTo(p.x, p.y) : coast.moveTo(p.x, p.y))); coast.closePath(); }
    const layer = (cls) => {
      const c = document.createElement("canvas");
      c.width = Math.ceil(w * k); c.height = Math.ceil(h * k);
      if (cls) { c.className = `sl-layer ${cls}`; L.shore.append(c); }
      const ctx = c.getContext("2d");
      ctx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
      ctx.lineJoin = "round";
      return ctx;
    };
    const line = (ctx, width, color, op) => { ctx.globalAlpha = op; ctx.strokeStyle = color; ctx.lineWidth = width * S; ctx.stroke(coast); ctx.globalAlpha = 1; };
    const soft = (ctx, width, sd, color, op, n = 10) => {
      const a = 1 - Math.pow(1 - Math.min(op, 0.995), 1 / n);
      for (let i = 0; i < n; i++) { const wd = width + 3.4 * sd * (1 - (2 * i + 1) / n); if (wd > 0) line(ctx, wd, color, a); }
    };

    // Stilstaand: lagune, zandbanken, visgronden
    const base = layer("sl-static");
    soft(base, 6.2, 0.32, "rgb(4,62,100)", 0.4); soft(base, 3.8, 0.32, "rgb(4,70,108)", 0.5); soft(base, 2.2, 0.32, "rgb(10,108,130)", 0.55);
    soft(base, 1.1, 0.32, "rgb(22,150,150)", 0.65); soft(base, 0.42, 0.25, "rgb(95,180,165)", 0.6);
    const sand = layer(""); // vlekken: een klein ruisplaatje, glad uitgerekt, alleen vlak bij de kust
    soft(sand, 1.7, 0.25, "#fff", 1);
    sand.globalCompositeOperation = "source-in";
    const n = document.createElement("canvas");
    n.width = Math.ceil((w / S) * 2.2); n.height = Math.ceil((h / S) * 2.2);
    const nx = n.getContext("2d"), img = nx.createImageData(n.width, n.height);
    for (let i = 0; i < img.data.length; i += 4) img.data.set([158, 204, 178, 150 * Math.random() ** 2], i);
    nx.putImageData(img, 0, 0);
    sand.drawImage(n, x0, y0, w, h);
    base.globalAlpha = 0.4;
    base.drawImage(sand.canvas, x0, y0, w, h);
    base.globalAlpha = 1;
    sand.canvas.width = sand.canvas.height = 0; // geheugen meteen terug
    if (typeof FishGrounds !== "undefined") for (const f of model.fishgrounds || []) {
      const p = new Path2D(FishGrounds.roundPath(f.band, f.r));
      base.fillStyle = "rgba(5,42,78,0.6)"; base.fill(p);
      base.strokeStyle = FOAM; base.globalAlpha = 0.5; base.lineWidth = Math.max(0.012 * S, 1 / k);
      base.setLineDash([0.08 * S, 0.05 * S]); base.stroke(p); base.setLineDash([]); base.globalAlpha = 1;
    }
    soft(base, 0.085, 0.012, FOAM, 0.8, 3); // vaste schuimrand

    soft(layer("sl-anim sl-swash"), 0.17, 0.02, FOAM, 0.75, 4);

    // Golflijnen: onderbroken brede streep, met een iets smallere eruit gehaald
    const rings = [];
    for (let i = 0; i < 6; i++) {
      const r = 0.1 + i * (WAVE_SPACING / 3), lw = 0.032, ctx = layer("sl-anim sl-ring");
      ctx.setLineDash(Array.from({ length: 6 }, () => (0.1 + Math.random() * 0.6) * S));
      ctx.lineDashOffset = Math.random() * 2 * S;
      line(ctx, 2 * (r + lw / 2), FOAM, 1);
      ctx.setLineDash([]);
      ctx.globalCompositeOperation = "destination-out";
      line(ctx, 2 * (r - lw / 2), "#000", 1);
      const t = Math.min(1, Math.max(0, (0.6 - r) / 0.56));
      rings.push({ r, amp: 0.7 * Math.pow(t * t * (3 - 2 * t), 1.4) });
    }
    animateShore(L, rings);
    litePlace(L);
  }

  // Kustlagen op de plek van het bord leggen (scherm-px uit de schermmatrix van de bord-SVG)
  function litePlace(L = lite) {
    const at = L?.svg || boardSvg;
    if (!L?.box || !at) return;
    const m = at.getScreenCTM();
    if (!m) return;
    const b = L.box, st = L.shore.style;
    st.left = `${m.a * b.x0 + m.e}px`;
    st.top = `${m.d * b.y0 + m.f}px`;
    st.width = `${m.a * b.w}px`;
    st.height = `${m.d * b.h}px`;
  }

  // Dezelfde kust op een eigen plek (eilandjes achter het menu, js/menu-sea.js): host = leeg element, svg = wat de
  // schermmatrix geeft. Werkt in elke modus. Geeft { clear } terug
  function shoreLayer(host, svg, model) {
    const L = { shore: host, box: null, anims: [], svg };
    liteShore(model, L);
    return { clear() { L.anims.forEach((a) => a.cancel()); L.anims = []; host.textContent = ""; } };
  }

  // ---------- Videozee (proef; Sea.setMode("video")) ----------
  // De live shader + de 3D-dobbelstenen samen lieten de GPU op de Iris Xe crashen (zee weg, wit scherm).
  // Daarom neemt de zee zichzelf één keer op als naadloze lus van LOOP_T s (uLoop in de shader) en speelt die
  // als <video> af: dat doet de videodecoder, bijna gratis, en een video raakt nooit "lost". Twee scènes:
  // "open" (zonder kust, menu) en "shore" (lagune + branding om dit bord). De kust neemt hij al in de lobby op,
  // onder de video van de open zee. Is er niets meer op te nemen, dan wordt de WebGL-context vrijgegeven.
  // Verandert de kust (onthulde mist, ander venster), dan neemt hij opnieuw op en vloeit de nieuwe video erin.
  const LOOP_T = 20;          // s, lengte van de lus
  const REC_FPS = 30;
  const REC_EXTRA = 2;        // s langer opnemen dan de lus (begin valt soms weg)
  const END_LAG = 0.07;       // s: laatste frame ligt zoveel vóór stop() (gemeten)
  const REC_BPS = 8e6;        // fijne zeestructuur: ruime bitrate (20 s ≈ 20 MB in het geheugen)
  const FADE_MS = 1500;
  const MODE_KEY = "hexbord-zee"; // nieuwe sleutel (2026-12-18): een oude "live" uit proeven blijft niet hangen
  const SCENE_SHORE = { open: 0, shore: 1 };
  const loopEpoch = performance.now();
  let mode = "live";
  let released = false;       // context zelf vrijgegeven: lost-melding negeren
  let endMarker = null;       // lagen (canvas, video's) staan vóór deze markering; de bovenste is de laatste
  let front = null;           // zichtbare laag
  let frontScene = "open";
  const clips = { open: null, shore: null }; // { url, sig, view, p0, video }
  const retired = [];         // oude video's, weg na de overgang
  let rec = null;             // lopende opname
  let checkTimer = null, fadeTimer = null;
  let fading = false;         // overgang bezig: canvas eronder moet nog tekenen
  let videoFailures = 0;
  let glitchRetries = 0;      // opnieuw begonnen wegens hapering (per opname, terug naar 0 als er een klaar is)

  function loopPhase(now) { return (((now - loopEpoch) / 1000) % LOOP_T + LOOP_T) % LOOP_T; }
  function targetScene() { return shoreTarget ? "shore" : "open"; }
  function sizeKey() { return `${Math.round(innerWidth * RENDER_SCALE)}x${Math.round(innerHeight * RENDER_SCALE)}`; }
  // Waar het bord ligt: verschilt dit, dan past een oude video niet meer (kust zou verschoven liggen)
  function viewKey() { return `${sizeKey()}|${origin.map((v) => v.toFixed(1))}|${scale.toFixed(2)}`; }
  function sigOf(scene) {
    if (scene === "open") return sizeKey();
    const r = (a) => Array.from(a, (v) => v.toFixed(3)).join(",");
    return `${viewKey()}|${r(tileData.subarray(0, tileCount * 2))}|${r(fishData.subarray(0, fishCount * 12))}|${fishRound}|${farCut}`;
  }

  function scheduleCheck(ms = 600) {
    if (mode !== "video") return;
    clearTimeout(checkTimer);
    checkTimer = setTimeout(videoCheck, ms);
  }

  // Wat moet er zichtbaar zijn, wat moet er nog opgenomen worden, en kan de context weg?
  function videoCheck() {
    if (mode !== "video") return;
    if (videoFailures >= 3) { mode = "live"; console.warn("Zee: video lukt niet, terug naar de live zee"); ensureGL() && showLayer(canvas, targetScene()); return; }
    const scene = targetScene();
    const sig = sigOf(scene);
    const clip = clips[scene];
    if (clip && clip.sig === sig) {
      showLayer(clip.video, scene);
    } else {
      // Oude video die nog op dezelfde plek past (bijv. alleen een tegel onthuld): laten staan tot de nieuwe klaar is.
      // Tijdens het spel (kust) ook als het bord verschoven is: liever ±22 s een iets verschoven kust dan een live
      // shader naast de 3D-dobbelstenen (stresstest 2026-12-15: precies die worp gaf geen uitslag).
      if (clip && (clip.view === viewKey() || (scene === "shore" && front === clip.video))) showLayer(clip.video, scene);
      else { if (!ensureGL()) return; showLayer(canvas, scene); }
      startRecording(scene, sig);
      return;
    }
    // In het menu/de lobby alvast de kust van dit bord opnemen (onder de video van de open zee)
    if (scene === "open" && tileCount > 0) {
      const s2 = sigOf("shore");
      if (!(clips.shore && clips.shore.sig === s2)) { startRecording("shore", s2); return; }
    }
    abortRecording();
    releaseGL();
  }

  function ensureGL() {
    if (gl && !gl.isContextLost()) {
      if (!running) { running = true; requestAnimationFrame(frame); }
      return true;
    }
    // Vers canvas (de vrijgegeven/verloren context blijft dood); zelfde plek tussen de lagen
    const wasFront = front === canvas;
    const fresh = canvas.cloneNode(false);
    fresh.classList.add("lost");
    fresh.classList.remove("no-webgl");
    fresh.style.opacity = "";
    canvas.replaceWith(fresh);
    attach(fresh);
    if (wasFront) front = fresh;
    gl = null;
    released = false;
    if (!setupGL()) {
      if (front === canvas) { document.body.classList.add("sea-fallback"); scheduleRecover(); }
      return false;
    }
    if (front === canvas) { canvas.classList.remove("lost"); document.body.classList.remove("sea-fallback"); }
    return true;
  }

  function releaseGL() {
    if (!gl || front === canvas || fading) return;
    released = true;
    running = false;
    canvas.style.opacity = "";
    canvas.classList.add("lost");
    const ext = gl.getExtension("WEBGL_lose_context");
    if (ext) ext.loseContext();
    gl = null;
    console.info("Zee: video speelt, WebGL-context vrijgegeven");
  }

  // Laag bovenop zetten en zacht laten invloeien; de rest verdwijnt na de overgang
  function showLayer(el, scene) {
    const prevScene = frontScene;
    frontScene = scene;
    if (front === el) return;
    const prev = front;
    front = el;
    if (el === canvas) {
      if (prev && prev !== canvas) shore = SCENE_SHORE[prevScene]; // live verder vanaf wat de video liet zien
      canvas.classList.remove("lost");
    } else {
      syncVideo(el);
      el.play().catch(() => {});
      document.body.classList.remove("sea-fallback");
    }
    endMarker.before(el);
    el.style.transition = "none";
    el.style.opacity = prev ? "0" : "1";
    void el.offsetWidth;
    el.style.transition = `opacity ${FADE_MS}ms ease`;
    el.style.opacity = "1";
    clearTimeout(fadeTimer);
    fading = !!prev;
    fadeTimer = setTimeout(() => {
      fading = false;
      for (const c of Object.values(clips)) if (c && c.video !== front) { c.video.pause(); c.video.style.opacity = "0"; }
      while (retired.length) {
        const c = retired.pop();
        if (c.video === front) { retired.unshift(c); break; }
        c.video.remove();
        URL.revokeObjectURL(c.url);
      }
      if (front !== canvas) scheduleCheck(50); // nu pas de context vrijgeven
    }, FADE_MS + 100);
  }

  function syncVideo(v) {
    const c = Object.values(clips).find((x) => x && x.video === v) || retired.find((x) => x.video === v);
    if (!c) return;
    try { v.currentTime = ((loopPhase(performance.now()) - c.p0) % LOOP_T + LOOP_T) % LOOP_T; } catch (e) { /* nog niet geladen */ }
  }

  function startRecording(scene, sig) {
    if (rec && rec.scene === scene && rec.sig === sig) return;
    abortRecording();
    if (document.visibilityState !== "visible") { scheduleCheck(2000); return; }
    if (!ensureGL()) return;
    const type = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
    if (!type) { videoFailures = 99; scheduleCheck(0); return; }
    const stream = canvas.captureStream(REC_FPS);
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: REC_BPS });
    const r = rec = { scene, sig, view: viewKey(), type, stream, recorder, chunks: [], started: false, done: false, aborted: false, r0: 0, p0: 0 };
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) r.chunks.push(e.data); };
    recorder.onstop = () => finishRecording(r);
    const old = clips[scene];
    const why = !old ? "nieuw" : old.view !== r.view ? `bord verschoven (${old.view} → ${r.view})` : "kust/visgronden veranderd";
    console.info(`Zee: opname "${scene}" (${why}), klaar over ±${LOOP_T + REC_EXTRA} s`);
  }

  // Per frame tijdens een opname: starten zodra de kust stilstaat, stoppen na precies één lus
  function recordFrame(now, gap, sv) {
    const r = rec;
    if (!r.started) {
      if (Math.abs(sv - SCENE_SHORE[r.scene]) > 0.002) return; // kust fadet nog in/uit
      shore = SCENE_SHORE[r.scene];
      r.recorder.start(1000);
      r.started = true;
      r.r0 = now;
      return;
    }
    // Hapering: shader en opname lopen op de wandklok, dus de lus raakt niet uit de pas; het wordt alleen een
    // stilstaand frame dat elke lus terugkomt. Kort (< 400 ms) is onzichtbaar op een kalme zee; langer = opnieuw,
    // maar na 3 pogingen nemen we hem toch (beter een kleine hik dan steeds WebGL aan).
    if (gap > 400 && glitchRetries < 3) {
      glitchRetries++;
      console.info(`Zee: hapering van ${gap.toFixed(0)} ms tijdens de opname, opnieuw`);
      abortRecording(); scheduleCheck(1000); return;
    }
    // Langer opnemen dan de lus: onder belasting laat de encoder het begin (tot ±1 s) vallen. Het einde klopt wel
    // (gemeten: laatste frame ≈ moment van stop()), dus de fase wordt vanaf het einde bepaald (finishRecording).
    if (now - r.r0 >= (LOOP_T + REC_EXTRA) * 1000) { r.done = true; r.rStop = now; r.recorder.stop(); }
  }

  function abortRecording() {
    if (!rec) return;
    const r = rec;
    rec = null;
    r.aborted = true;
    try { if (r.recorder.state !== "inactive") r.recorder.stop(); } catch (e) { /* al gestopt */ }
    r.stream.getTracks().forEach((t) => t.stop());
  }

  function finishRecording(r) {
    r.stream.getTracks().forEach((t) => t.stop());
    if (r.aborted) return;
    if (rec === r) rec = null;
    const url = URL.createObjectURL(new Blob(r.chunks, { type: r.type }));
    const v = document.createElement("video");
    v.className = "sea-clip";
    v.muted = true; v.loop = false; v.playsInline = true; v.preload = "auto";
    v.setAttribute("aria-hidden", "true");
    v.style.opacity = "0";
    const clip = { url, sig: r.sig, view: r.view, p0: 0, video: v, scene: r.scene };
    let settled = false;
    const fail = (why) => {
      if (settled) return; settled = true;
      console.warn("Zee: video werkt niet:", why);
      v.remove(); URL.revokeObjectURL(url);
      videoFailures++;
      scheduleCheck(1000);
    };
    v.addEventListener("error", () => fail(v.error && v.error.message), { once: true });
    // MediaRecorder schrijft geen duur in de WebM: helemaal naar het eind springen, dan kent de video hem
    v.addEventListener("loadedmetadata", () => {
      if (isFinite(v.duration)) return v.dispatchEvent(new Event("duration-known"));
      v.addEventListener("durationchange", function once() {
        if (!isFinite(v.duration)) return;
        v.removeEventListener("durationchange", once);
        v.currentTime = 0;
        v.dispatchEvent(new Event("duration-known"));
      });
      v.currentTime = 1e6;
    }, { once: true });
    v.addEventListener("duration-known", () => {
      if (settled) return;
      // Minstens één hele lus nodig (encoder liet te veel van het begin vallen): opnieuw
      if (v.duration < LOOP_T + 0.05) {
        settled = true;
        console.info(`Zee: video "${r.scene}" is maar ${v.duration.toFixed(2)} s, opnieuw`);
        v.remove(); URL.revokeObjectURL(url);
        videoFailures++;
        scheduleCheck(500);
        return;
      }
      // Fase van videotijd 0, gerekend vanaf het einde (laatste frame ≈ stop())
      clip.p0 = ((loopPhase(r.rStop) - END_LAG - v.duration) % LOOP_T + LOOP_T) % LOOP_T;
      loopVideo(v);
      settled = true;
      videoFailures = 0;
      glitchRetries = 0;
      const old = clips[r.scene];
      if (old) retired.push(old);
      clips[r.scene] = clip;
      console.info(`Zee: video "${r.scene}" klaar (${(r.chunks.reduce((s, b) => s + b.size, 0) / 1e6).toFixed(1)} MB)`);
      videoCheck();
    }, { once: true });
    setTimeout(() => fail("laden duurt te lang"), 8000);
    endMarker.parentNode.insertBefore(v, canvas); // onderop tot hij getoond wordt
    v.src = url;
  }

  // Zelf rondgaan: na precies LOOP_T s videotijd terug naar het begin (de video is langer; zo is elke ronde
  // exact één lus, wat de encoder ook aan het begin liet vallen). Controle per beeldverversing (requestVideoFrameCallback
  // hield na het terugspringen soms op); 'ended' als vangnet.
  let loopRaf = 0;
  function loopVideo(v) {
    v.addEventListener("ended", () => { backToStart(v); v.play().catch(() => {}); });
    v.addEventListener("play", () => { if (!loopRaf) loopRaf = requestAnimationFrame(loopTick); });
  }
  function backToStart(v) {
    try { v.currentTime = Math.max(0, v.currentTime - LOOP_T); } catch (e) { /* nog aan het laden */ }
  }
  function loopTick() {
    loopRaf = 0;
    let playing = false;
    for (const c of [...Object.values(clips), ...retired]) {
      if (!c || c.video.paused) continue;
      playing = true;
      if (c.video.currentTime >= LOOP_T - 1 / 60 && !c.video.seeking) backToStart(c.video);
    }
    if (playing) loopRaf = requestAnimationFrame(loopTick);
  }

  // Schakelaar: onthouden en de pagina opnieuw laden (schoonste overgang)
  function setMode(m) {
    localStorage.setItem(MODE_KEY, m === "video" || m === "live" ? m : "lite");
    location.reload();
  }

  const debug = {
    info: () => mode === "lite" ? { mode, front: "lite", frontScene: targetScene(), gl: false, released: false, clips: {} } : ({ mode, front: front === canvas ? "canvas" : "video", frontScene, gl: !!gl, released,
      recording: rec && { scene: rec.scene, started: rec.started, seconds: rec.r0 ? ((performance.now() - rec.r0) / 1000).toFixed(1) : 0 },
      clips: Object.fromEntries(Object.entries(clips).map(([k, c]) => [k, c && { valid: c.sig === sigOf(k), p0: c.p0.toFixed(2), duration: c.video.duration }])) }),
  };

  return { init, setBoard, setFishgrounds, setShore, shoreLayer, resize: updateBoard, setMode, get mode() { return mode; }, debug };
})();
