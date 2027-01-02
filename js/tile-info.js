// Uitleg van een bijzondere tegel: venster in het midden, de rest van het scherm donker. Bovenin de tekst, daaronder een
// bordje dat laat zien hoe het werkt (uitleg.html in een iframe; stopt vanzelf als het venster dicht gaat).
//   TileInfo.has(id)   is er uitleg?      TileInfo.open(id)   venster open      TileInfo.close()
// Ook voor een spelregel (tsunami, supervulkaan, Kraken, tornado, koopmansschip, dorpsfeest): een knop met data-info="<id>" opent het venster vanzelf (css/tile-info.css erbij laden).
// Nieuwe tegel? Tekst hieronder in INFO, het bordje in DEMOS van js/uitleg-demo.js. Het vraagteken in de editor komt vanzelf.
window.TileInfo = (() => {
  const DEMO_V = 286; // cacheversie van uitleg.html: ophogen als die pagina of iets erin wijzigt
  const INFO = {
    tsunami: { // geen tegel maar een spelregel: vraagteken in de instellingen (index.html)
      name: "De tsunami", img: "assets/tsunami.svg",
      lead: "Een vloedgolf over de kust. Even geen opbrengst, daarna juist extra.",
      points: [
        ["Eerst trekt de zee weg", "Langs een stuk kust valt de zeebodem droog. Dat is het voorteken: over één beurt komt de golf."],
        ["De golf", "Hij spoelt over vier kusttegels naast elkaar, of minder als er geen vier zijn. De burcht, de reus en mist slaat hij over."],
        ["Niets gaat stuk", "Alle stukken blijven staan. Alleen tussen twee natte tegels komt even geen straat, aan de rand van het water wel. Havens en boten blijven werken."],
        ["Eén ronde onder water", "Zolang geven de tegels niets, ook niet als hun getal valt. Elke beurt zakt het water een stukje."],
        ["Vruchtbaar slib: 2×", "Daarna ligt er op een van die tegels slib. De eerste keer dat hij iets oplevert, geeft hij dubbel."],
        ["Wanneer hij komt", "Nooit in de eerste twee rondes. Daarna onverwacht, met minstens 12 beurten ertussen."],
      ],
    },
    supervulkaan: { // spelregel, net als de tsunami
      name: "De supervulkaan", img: "assets/supervulkaan.svg",
      lead: "Elke derde uitbarsting is een gigantische. Alleen op kaarten met een vulkaan.",
      points: [
        ["Eén, twee…", "Elke vulkaan telt zijn eigen uitbarstingen. De eerste twee zijn gewoon, maar je ziet hem barsten, roken en gloeien."],
        ["…drie!", "Na de gewone rots volgt een enorme knal. Drie blokken vliegen naar willekeurige tegels waar een dorp of stad aan staat."],
        ["Twee keer goud", "Twee tegels krijgen gouden aderen. De eerste keer dat ze iets opleveren, krijgt elk dorp 2 kaarten. Een stad krijgt niets extra."],
        ["Eén krater", "De derde tegel is verwoest: de eerste keer dat zijn getal valt, geeft hij niets."],
        ["Je stukken blijven staan", "De drie blokken breken niets af. Alleen de gewone rots doet dat, zoals bij elke uitbarsting."],
        ["Daarna weer gewoon", "Goud en krater werken één keer. De vulkaan begint opnieuw te tellen en kiest de volgende keer liefst andere tegels."],
      ],
    },
    kraken: { // spelregel, net als de tsunami
      name: "De Kraken", img: "assets/kraken.svg",
      lead: "Wie dubbel gooit, stuurt hem op de boten van een ander af.",
      points: [
        ["Eerst zie je hem niet", "Hij ligt diep onder water. Pas als hij voor het eerst gespeeld wordt, komt hij boven. Daarna blijft hij op het bord."],
        ["Dubbel gegooid", "Eerst krijgt iedereen zijn kaarten. Daarna zet de speler die gooide hem op een ander zeevak."],
        ["Raak of mis", "Ligt daar een boot van een ander, dan rolt de krakensteen. De kans is half om half: een kruis is mis, bij een Kraken gaat de boot terug naar de voorraad."],
        ["Welke boot", "Van een rij boten die nog nergens aankomt alleen de laatste. Ligt de rij tussen twee eigen dorpen of steden, dan elke boot: zo kan een handelsroute breken."],
        ["Je eigen boten zijn veilig", "Liggen er meer boten van anderen die hij mag pakken, dan kiest de speler er een."],
        ["Soms gebeurt er niets", "Is er nergens een boot die hij mag pakken, dan blijft hij bij dubbel gewoon waar hij is."],
      ],
    },
    tornado: { // spelregel, net als de tsunami
      name: "De tornado", img: "assets/tornado.svg",
      lead: "Hij ziet er gevaarlijk uit, maar hij deelt alleen maar uit.",
      points: [
        ["Eerst een donkere wolk", "Boven drie tegels begint een wolk te draaien. Over één beurt komt de tornado, en op een van die drie laat hij zijn buit vallen."],
        ["Nog snel bouwen", "Zet je in die beurt een dorp onder de wolk, dan doe je ook mee. Een tegel waar niemand woont kiest hij niet."],
        ["Hij zuigt drie tegels leeg", "Onderweg pakt hij drie grondstoffen op. Niemand raakt iets kwijt: de kaarten komen uit de voorraad."],
        ["Kaartenregen", "Iedereen met een dorp of stad aan de tegel krijgt die drie kaarten. Een stad of een tweede dorp geeft niets extra, en de struikrover houdt niets tegen."],
        ["Wie achterstaat heeft meer kans", "Een tegel van de speler met de minste punten maakt twee keer zoveel kans."],
        ["Wanneer hij komt", "Nooit in de eerste twee rondes en nooit samen met de tsunami. Is die net geweest, dan komt de tornado meestal snel daarna."],
      ],
    },
    koopschip: { // spelregel, net als de tsunami
      name: "Het koopmansschip", img: "assets/koopschip.svg?v=296",
      lead: "Af en toe legt er een volgeladen schip aan. Wie in de buurt woont, ruilt voordelig.",
      points: [
        ["Eerst een belboei", "Voor een haven dobbert een boei met een gouden vlag. Over één beurt legt daar het schip aan."],
        ["Eén ronde lang", "Het schip blijft liggen tot iedereen een keer aan de beurt is geweest. Daarna vaart het met saluutschoten weg."],
        ["Wie mag ruilen?", "Iedereen met een dorp of stad binnen twee straten van de haven. Er hoeven geen straten te liggen. Bij wie mag, wappert een vlag."],
        ["Eén keer, 1 tegen 1", "In je eigen beurt, na het dobbelen: één grondstof erin, een andere eruit. De host kiest welke."],
        ["Nog snel bouwen", "Zet je een dorp in de buurt terwijl het schip er ligt, dan mag je ook meedoen."],
        ["Wanneer komt het?", "Nooit in de eerste twee rondes, en daarna ongeveer om de 12 tot 20 beurten."],
      ],
    },
    dorpsfeest: { // spelregel, net als de tsunami
      name: "Het dorpsfeest", img: "assets/dorpsfeest.svg?v=296",
      lead: "Zit het tegen met dobbelen? Dan viert jouw dorp feest, met een cadeau.",
      points: [
        ["Vijf worpen niets", "Het bord telt mee hoe vaak je achter elkaar geen kaart krijgt. Worpen van anderen en een 7 tellen ook."],
        ["Feest!", "Bij de vijfde keer wordt het avond en barst er vuurwerk los boven een van jouw dorpen of steden."],
        ["Een kaart naar keuze", "Uit een tegel naast het feest komt een kaart: een grondstof naar keuze, net als bij goud."],
        ["Na een 7", "Is de vijfde worp een 7, dan gaat de struikrover voor en is het feest bij de volgende worp."],
        ["Opnieuw tellen", "Krijg je een kaart van een worp, of is je feest geweest, dan begint het tellen weer bij nul."],
      ],
    },
    vulkaan: {
      name: "De vulkaan", img: "assets/tiles/land/vulkaan_1.webp",
      lead: "Een grondstof naar keuze, maar wonen op de rand is gevaarlijk.",
      points: [
        ["Jij kiest", "Valt zijn getal, dan pak je een grondstof naar keuze: 1 voor een dorp, 2 voor een stad."],
        ["Dan barst hij uit", "Na de kaarten gooit het bord een lavasteen. Op elke hoek ligt een cijfer van 1 tot en met 6: daar komt de rots neer."],
        ["Raak!", "Een dorp verdwijnt en een stad wordt een dorp. Heeft de stad een muur, dan stort die in. Een ridder gaat terug naar de voorraad."],
        ["Mis", "Is de hoek leeg, dan gebeurt er niets. Een stad met een metropool is beschermd."],
        ["Niet aan het begin", "In de opbouw mag er geen dorp of stad op een hoek van de vulkaan. Daarna bouw je er op eigen risico."],
        ["De struikrover houdt hem stil", "Staat hij op de vulkaan, dan geeft die niets, maar barst hij ook niet uit."],
      ],
    },
    dwaalbos: {
      name: "Het Dwaalbos", img: "assets/tiles/land/dwaalbos_1.webp",
      lead: "Een bos op wortelpoten. Het geeft hout, en loopt daarna weg.",
      points: [
        ["Hout, zoals elk bos", "Valt zijn getal, dan krijgt iedereen met een dorp of stad eraan gewoon hout. Pas daarna gaat het lopen."],
        ["Op pad", "Het bos ruilt van plek met een willekeurige buurtegel: hout, wol, graan, steen of erts. De buurtegel neemt zijn getal mee."],
        ["Een nieuw getal", "Op zijn nieuwe plek draait het fiche van het bos om: steeds een ander getal, 4, 5, 6, 8, 9 of 10. Een 6 of 8 komt nooit naast een andere 6 of 8."],
        ["Jouw stukken blijven staan", "Dorpen, steden, straten en ridders verhuizen niet. Je kunt dus ineens aan een andere tegel wonen, met een ander getal."],
        ["De struikrover lift mee", "Staat hij op een van de twee tegels, dan gaat hij mee. Staat hij op het bos, dan geeft het niets, maar lopen doet het toch."],
      ],
      max: "Hoogstens 3 per kaart.",
    },
    roulette: {
      name: "De Roulettetegel", img: "assets/tiles/land/roulette_1.webp",
      lead: "Zes hoeken, zes verschillende opbrengsten. En steeds weer een andere.",
      points: [
        ["Kijk naar je hoek", "Op elke hoek ligt iets anders: hout, graan, steen, wol, erts of goud. Goud is een grondstof naar keuze."],
        ["Zijn getal valt", "Een dorp krijgt 1 en een stad 2 van de grondstof waar hij aan staat."],
        ["Dan draait het rad", "Het stopt altijd ergens anders. Jouw dorp of stad blijft staan, maar staat ineens aan een andere grondstof."],
        ["Een nieuw getal", "Elke keer een ander getal: 4, 5, 6, 8, 9 of 10. Nooit een 7, want die is van de struikrover."],
        ["De struikrover houdt hem stil", "Staat hij op het rad, dan geeft het niets en draait het niet."],
        ["Niet aan het begin", "In de opbouw mag er geen dorp of stad aan. Daarna wel."],
      ],
      max: "Hoogstens 3 per kaart.",
    },
    honing: {
      name: "De Honingboom", img: "assets/tiles/land/honing_1.webp",
      lead: "Hij geeft graan en spaart honing. Hoe langer je wacht, hoe zoeter.",
      points: [
        ["Graan, zoals elke akker", "Valt zijn getal, dan krijgt iedereen met een dorp of stad eraan gewoon graan."],
        ["Elke ronde een pot", "Valt zijn getal een hele ronde niet, dan loopt er een raat vol en groeit de ring om het getal. Er passen 3 potten in."],
        ["De honingknal", "Valt zijn getal, dan knapt de boom na het graan. Elke pot is een grondstof naar keuze."],
        ["Wie krijgt er een?", "Hoogstens één pot per speler, ook met een stad. Wie gooide is eerst, dan met de klok mee."],
        ["Wat over is, blijft staan", "Zijn er meer potten dan spelers aan de boom, dan wacht de rest op de volgende keer."],
        ["De struikrover", "Staat hij op de boom, dan krijgt niemand iets. De honing blijft staan en groeit gewoon door."],
      ],
      max: "Hoogstens 2 per kaart.",
    },
    burcht: {
      name: "De Piratenburcht", img: "assets/tiles/land/burcht_1.webp",
      lead: "Een vesting aan zee met een kanon. Twee getallen, en dan is het raak.",
      points: [
        ["Twee torens, twee getallen", "Op de kleine torens staan twee verschillende getallen van 4 tot en met 10, nooit een 7. De burcht zelf geeft niets."],
        ["Eerste getal: kanon omhoog", "Valt een van de twee, dan wordt dat getal zwart en komt het kanon uit de grote toren."],
        ["Tweede getal: vuur!", "Het kanon schiet op een willekeurige tegel met een getal waar een dorp of stad aan staat. Daarna liggen er twee nieuwe getallen."],
        ["Een kapotte tegel", "Je stukken blijven staan. De eerstvolgende keer dat het getal van die tegel valt, geeft hij niets. Daarna is hij weer heel."],
        ["Nooit meer dan één", "Schiet het kanon opnieuw, dan wordt de vorige kapotte tegel eerst weer heel."],
        ["Waar hij ligt", "Altijd aan zee, met de poort naar het water. Er komt geen haven tegenaan en de struikrover kan er niet op."],
      ],
      max: "Hoogstens 1 per kaart.",
    },
    reus: {
      name: "De Slapende Reus", img: "assets/tiles/land/reus_1.webp",
      lead: "Hij geeft steen zolang hij slaapt. Maar elke 7 maakt hem onrustiger.",
      points: [
        ["Steen, zoals elke groeve", "Valt zijn getal, dan krijgt iedereen met een dorp of stad eraan gewoon steen."],
        ["Elke 7 telt", "Het maakt niet uit wie hem gooit. Bij de eerste 7 gaat er een oog open, bij de tweede komt er een arm los."],
        ["De derde 7: wakker!", "Hij staat op en husselt de getallen van de tegels om hem heen. Zijn eigen getal blijft liggen, en een 6 en 8 komen zo mogelijk niet naast elkaar."],
        ["En weer slapen", "Daarna begint het tellen opnieuw. Pas als hij weer ligt, wordt de struikrover verzet."],
      ],
      max: "Hoogstens 3 per kaart.",
    },
    mist: {
      name: "Mist", img: "assets/tiles/mist.svg",
      lead: "Verborgen land in zee. Wie er het eerst langs vaart, ontdekt wat eronder ligt.",
      points: [
        ["Eerst is het zee", "Zolang de mist er hangt, telt de tegel als zee: hij geeft niets en je kunt er alleen met een boot langs."],
        ["Ontdekken", "Leg een boot of straat op een rand van de misttegel, of verzet er een boot naartoe. De mist trekt dan meteen op."],
        ["Een verrassing", "Eronder ligt hout, wol, graan, steen, erts of goud, met een willekeurig getal. Een 6 of 8 komt nooit naast een andere 6 of 8."],
        ["Geen weg terug", "Wat ontdekt is, blijft ontdekt: die boot of straat kun je niet meer terugnemen. Vanaf nu is het gewoon land waar je op kunt bouwen."],
      ],
    },
  };

  let back = null, focus = null;

  function open(id) {
    const info = INFO[id];
    if (!info) return;
    remove();
    focus = document.activeElement;
    back = document.createElement("div");
    back.className = "ti-back";
    back.innerHTML = `
      <div class="ti-box" role="dialog" aria-modal="true" aria-labelledby="ti-title">
        <header class="ti-head">
          <img src="${info.img}" alt="">
          <div><h2 id="ti-title">${info.name}</h2><p>${info.lead}${info.max ? ` ${info.max}` : ""}</p></div>
          <button type="button" class="ti-close" aria-label="Sluiten" title="Sluiten"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
        </header>
        <dl class="ti-list">${info.points.map(([t, p]) => `<div><dt>${t}</dt><dd>${p}</dd></div>`).join("")}</dl>
        <iframe class="ti-demo" src="uitleg.html?tegel=${id}&v=${DEMO_V}" title="Zo werkt het" tabindex="-1"></iframe>
      </div>`;
    document.body.append(back);
    back.addEventListener("click", (e) => { if (e.target === back) close(); }); // naast het venster
    const x = back.querySelector(".ti-close");
    x.addEventListener("click", close);
    x.focus({ preventScroll: true });
    void back.offsetWidth; // zonder dit geen overgang
    back.classList.add("on");
  }

  function remove() { back?.remove(); back = null; }
  function close() {
    const old = back;
    if (!old) return;
    back = null;
    old.classList.remove("on");
    old.querySelector("iframe").remove(); // animatie stopt meteen
    setTimeout(() => old.remove(), 300);
    focus?.focus?.({ preventScroll: true });
  }

  // Vraagteken bij een spelregel
  document.addEventListener("click", (e) => { const b = e.target.closest?.("[data-info]"); if (b) open(b.dataset.info); });

  // Venster open: toetsen gaan niet naar de pagina eronder, Esc sluit
  window.addEventListener("keydown", (e) => {
    if (!back) return;
    e.stopPropagation();
    if (e.key === "Escape") close();
    if (e.key === "Tab") e.preventDefault(); // er is maar één knop
  }, true);

  return { has: (id) => Object.hasOwn(INFO, id), open, close, get isOpen() { return Boolean(back); }, ids: Object.keys(INFO) };
})();
