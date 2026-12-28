// Leven op de zee achter de menuschermen: dezelfde bootjes (js/boats.js) en dieren (js/sea-life.js) als in het spel,
// maar op eigen canvassen in #menu-sea en zonder eiland: de bootjes steken gewoon over. Begint het potje, dan
// vervaagt alles (fade); startGame() laat Boats en SeaLife daarna op het bord beginnen, dan zijn deze canvassen weer leeg.
const MenuSea = (() => {
  const VIEW = 17; // zoveel bordeenheden is de langste kant van het scherm (ongeveer de maat van het standaardbord)
  // Doet zich voor als de bord-SVG: midden van het scherm = (0,0)
  const view = {
    getScreenCTM() {
      const k = Math.max(innerWidth, innerHeight) / VIEW;
      return { a: k, d: k, e: innerWidth / 2, f: innerHeight / 2 };
    },
  };
  const model = { size: 1, tiles: [], harbors: [], seaHexes: [] };
  const el = () => document.getElementById("menu-sea");
  const scene = (id) => ({ canvas: document.getElementById(id), svg: view, model });

  function start() {
    Boats.start(scene("menu-boats"));
    SeaLife.start(scene("menu-life"));
    el().classList.add("on");
  }

  const fade = () => el().classList.remove("on");

  return { start, fade };
})();
