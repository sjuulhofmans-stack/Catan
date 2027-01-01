// Kant-en-klare scenario's voor de kaarteditor.
// Elk scenario is een rooster van rijen (tekst): één teken per kolom, van links naar rechts.
// Flat-top: kolommen met een oneven index liggen een halve tegel lager dan de even kolommen.
//   . = open zee      # = land uit de mix (vast geschud per scenario)
//   H hout  W wol  G graan  S steen  E erts  O goud  D woestijn  M meer  V vulkaan  B dwaalbos  R slapende reus  P piratenburcht  L roulettetegel  N honingboom  X mist
// Havens worden gelijkmatig langs de kust verdeeld (types in de volgorde van `harbors`, geschud);
// nooit op of naar een misttegel. De mix moet precies evenveel tegels hebben als er # staan.
// Uitkomst: kaarten in hetzelfde formaat als de editor (version 2).
const Scenarios = (() => {
  const LETTERS = { H: "hout", W: "wol", G: "graan", S: "steen", E: "erts", O: "goud", D: "woestijn", M: "meer", V: "vulkaan", B: "dwaalbos", R: "reus", P: "burcht", L: "roulette", N: "honing", X: "mist" };
  const DIRS = [[0, -1], [1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0]];
  const SQRT3 = Math.sqrt(3);
  const RES = ["hout", "wol", "graan", "steen", "erts"];

  const DEFS = [
    {
      id: "dwaalbos",
      name: "Het Dwaalbos",
      description: "Het klassieke eiland, maar het bos in het hart loopt weg zodra zijn getal valt.",
      seed: 17,
      rows: [
        ".###.",
        "#####",
        "##B##",
        "#####",
        "..#..",
      ],
      mix: { hout: 3, wol: 4, graan: 4, steen: 3, erts: 3, woestijn: 1 },
      harbors: ["algemeen", "algemeen", "algemeen", "algemeen", ...RES],
    },
    {
      id: "reus",
      name: "De Slapende Reus",
      description: "Het klassieke eiland met een reus in het hart. Bij elke derde 7 staat hij op en husselt hij de cijfers om hem heen.",
      seed: 31,
      rows: [
        ".###.",
        "#####",
        "##R##",
        "#####",
        "..#..",
      ],
      mix: { hout: 4, wol: 4, graan: 4, steen: 2, erts: 3, woestijn: 1 },
      harbors: ["algemeen", "algemeen", "algemeen", "algemeen", ...RES],
    },
    {
      id: "roulette",
      name: "Het Rad",
      description: "Het klassieke eiland met een roulettetegel in het hart: elke hoek geeft iets anders, en na zijn getal draait hij door.",
      seed: 47,
      rows: [
        ".###.",
        "#####",
        "##L##",
        "#####",
        "..#..",
      ],
      mix: { hout: 4, wol: 4, graan: 3, steen: 3, erts: 3, woestijn: 1 },
      harbors: ["algemeen", "algemeen", "algemeen", "algemeen", ...RES],
    },
    {
      id: "honingboom",
      name: "De Honingboom",
      description: "Het klassieke eiland met een Honingboom in het hart: hoe langer zijn getal wegblijft, hoe meer honing er te verdelen valt.",
      seed: 53,
      rows: [
        ".###.",
        "#####",
        "##N##",
        "#####",
        "..#..",
      ],
      mix: { hout: 4, wol: 4, graan: 3, steen: 3, erts: 3, woestijn: 1 },
      harbors: ["algemeen", "algemeen", "algemeen", "algemeen", ...RES],
    },
    {
      id: "burcht",
      name: "De Piratenburcht",
      description: "Een eiland met een piratenvesting aan de kust. Vallen de twee getallen op de torens, dan schiet het kanon een tegel kapot.",
      seed: 23,
      rows: [
        ".###.",
        "#####",
        "####P",
        "#####",
        "..#..",
      ],
      mix: { hout: 4, wol: 3, graan: 4, steen: 3, erts: 3, woestijn: 1 },
      harbors: ["algemeen", "algemeen", "algemeen", ...RES],
    },
    {
      id: "basis",
      name: "Het eiland",
      description: "Het klassieke eiland van 19 tegels.",
      seed: 11,
      rows: [
        ".###.",
        "#####",
        "#####",
        "#####",
        "..#..",
      ],
      mix: { hout: 4, wol: 4, graan: 4, steen: 3, erts: 3, woestijn: 1 },
      harbors: ["algemeen", "algemeen", "algemeen", "algemeen", ...RES],
    },
    {
      id: "groot",
      name: "Groot eiland",
      description: "Ruim eiland voor lange potjes, zes tegels hoog.",
      seed: 23,
      rows: [
        "...#...",
        ".#####.",
        "#######",
        "#######",
        "#######",
        "..###..",
      ],
      mix: { hout: 6, wol: 6, graan: 6, steen: 5, erts: 5, woestijn: 2 },
      harbors: ["algemeen", "algemeen", "algemeen", "algemeen", "algemeen", ...RES, "wol"],
    },
    {
      id: "vulkaan",
      name: "Vuurberg",
      description: "Een vulkaan met kratermeer in het hart, goud op de flanken.",
      seed: 37,
      rows: [
        "..###..",
        ".#####.",
        "###V###",
        ".##M##.",
        "..#.#..",
      ],
      mix: { hout: 4, wol: 4, graan: 4, steen: 3, erts: 3, goud: 1, woestijn: 1 }, // altijd minstens één woestijn
      harbors: ["algemeen", "algemeen", "algemeen", ...RES],
    },
    {
      id: "tweeling",
      name: "Tweelingeilanden",
      description: "Twee eilanden met een smalle zeestraat ertussen.",
      seed: 53,
      rows: [
        ".##...##.",
        "####.####",
        "####.####",
        "####.####",
        ".#.....#.",
      ],
      mix: { hout: 6, wol: 6, graan: 6, steen: 5, erts: 5, goud: 1, woestijn: 1 },
      harbors: ["algemeen", "algemeen", "algemeen", "algemeen", "algemeen", ...RES],
    },
    {
      id: "archipel",
      name: "Archipel",
      description: "Vier eilandjes verspreid over een brede zee.",
      seed: 71,
      rows: [
        "##..##....",
        "###.###.##",
        ".#...#..##",
        "...#....#.",
        "..###.##..",
        "..##..##..",
      ],
      mix: { hout: 5, wol: 5, graan: 5, steen: 4, erts: 4, goud: 2, woestijn: 1, meer: 1 },
      harbors: ["algemeen", "algemeen", "algemeen", "algemeen", ...RES, "graan"],
    },
    {
      id: "delta",
      name: "Rivierdelta",
      description: "Twee rivieren die samenvloeien en het land in stukken snijden.",
      seed: 89,
      rows: [
        "..######..",
        ".###.#####",
        "####..####",
        "###..#.###",
        "###.##..##",
        ".##.###.#.",
        "..#..##...",
      ],
      mix: { hout: 9, wol: 9, graan: 9, steen: 7, erts: 7, goud: 2, woestijn: 2 },
      harbors: ["algemeen", "algemeen", "algemeen", "algemeen", "algemeen", ...RES, "hout"],
    },
    {
      id: "nevel",
      name: "Nevelzee",
      description: "Een klein eiland met een vulkaan, omringd door mist. Wat ligt erachter?",
      seed: 97,
      rows: [
        "...XX.XX...",
        ".XX.....XX.",
        "X...###...X",
        "X..#####..X",
        "...##V##...",
        "X..#####..X",
        "X...###...X",
        ".XX.....XX.",
        "...XX.XX...",
      ],
      mix: { hout: 4, wol: 4, graan: 4, steen: 3, erts: 3, goud: 1, woestijn: 1 },
      harbors: ["algemeen", "algemeen", ...RES],
    },
    {
      id: "ring",
      name: "Ring van vuur",
      description: "Een atol rond een lagune, met een vulkaan en kratermeer in het midden.",
      seed: 103,
      rows: [
        "..#####..",
        ".##...##.",
        "##..V..##",
        "#...M...#",
        "#.......#",
        "##.....##",
        ".###.###.",
        "...###...",
      ],
      mix: { hout: 6, wol: 6, graan: 6, steen: 4, erts: 4, goud: 2, woestijn: 2 },
      harbors: ["algemeen", "algemeen", "algemeen", "algemeen", ...RES],
    },
    {
      id: "goudkust",
      name: "Goudkust",
      description: "Een smalle halvemaan met rijke goudvelden en veel havens.",
      seed: 113,
      rows: [
        "#..........#",
        "##........##",
        ".###....###.",
        "..########..",
        "....####....",
      ],
      mix: { hout: 4, wol: 4, graan: 4, steen: 3, erts: 3, goud: 4, woestijn: 2 },
      harbors: ["algemeen", "algemeen", "algemeen", "algemeen", ...RES],
    },
    {
      id: "meren",
      name: "Merenland",
      description: "Groot eiland vol meren: wie aan het water woont, vangt vis.",
      seed: 127,
      rows: [
        "..#####..",
        ".#######.",
        "###M#M###",
        "####M####",
        "###M##M##",
        ".#######.",
        "...###...",
      ],
      mix: { hout: 9, wol: 9, graan: 9, steen: 7, erts: 7, vulkaan: 1, woestijn: 2 },
      harbors: ["algemeen", "algemeen", "algemeen", "algemeen", "algemeen", ...RES],
    },
    {
      id: "wereld",
      name: "Wereldzee",
      description: "Het grootste bord: eilanden verspreid over de hele tafel, met mist op de verre zeeën.",
      seed: 131,
      rows: [
        "##.......###",
        "###..##..##.",
        ".#..####....",
        "....###..X..",
        ".X.......XX.",
        "##..##......",
        "###.###..###",
        ".#...#...###",
        "...X....##..",
        "..XXX..###..",
        "...X........",
      ],
      mix: { hout: 8, wol: 8, graan: 8, steen: 7, erts: 7, goud: 3, woestijn: 2 },
      harbors: ["algemeen", "algemeen", "algemeen", "algemeen", "algemeen", "algemeen", ...RES, "wol"],
    },
  ];

  // ---------- 52 extra scenario's: monsters, makkelijk, gevorderd, extreem, gek ----------
  // Bij deze scenario's is `mix` een verhouding: hij wordt vanzelf geschaald naar het aantal # (fitMix),
  // en zonder `harbors` komen er automatisch havens bij het aantal landtegels (autoHarbors).
  const STD = { hout: 4, wol: 4, graan: 4, steen: 3, erts: 3, woestijn: 1 };
  const EXTRA = [
    // Monsters: de tegels met een eigen wil (hoogstens 3 Dwaalbossen, 3 reuzen en 1 Piratenburcht, zoals in de editor)
    { level: "monsters", id: "b-heksenkring", name: "Heksenkring", description: "Drie Dwaalbossen rond een meer. Na een paar beurten ligt niets meer waar het lag.", seed: 601,
      rows: ["..###..", ".##B##.", "###M###", "##B#B##", ".#####.", "...#..."], mix: STD },
    { level: "monsters", id: "b-vuren", name: "Tussen twee vuren", description: "Een reus slaapt tussen twee vulkanen. Wordt hij wakker, dan krijgen die een ander cijfer.", seed: 602,
      rows: ["..###..", ".#####.", "##VR###", "####V##", ".#####.", "..#.#.."], mix: STD },
    { level: "monsters", id: "b-baai", name: "De belegerde baai", description: "De mooiste baai van het eiland, maar de Piratenburcht kijkt er recht op uit.", seed: 603,
      rows: ["..#####..", ".#######.", "####P####", "###...###", "###...###", ".##...##."], mix: STD },
    { level: "monsters", id: "b-tolbrug", name: "De tolbrug", description: "Twee kusten met één verbinding over land: dwars langs de Piratenburcht.", seed: 604,
      rows: ["###.....###", "####...####", "####...####", "#####P#####", "#####.#####", "####...####", "###.....###"], mix: STD },
    { level: "monsters", id: "b-drie-reuzen", name: "Drie reuzen", description: "Drie reuzen op een rij. Elke 7 maakt ze alle drie onrustiger.", seed: 605,
      rows: [".#########.", "###########", "##R##R##R##", "###########", "..#.###.#.."], mix: STD },
    { level: "monsters", id: "b-woud", name: "Wandelend woud", description: "Een bosrijk eiland waar drie Dwaalbossen rondtrekken.", seed: 606,
      rows: ["..#####..", ".#######.", "##B###B##", "#########", ".###B###.", "...###..."], mix: { hout: 6, wol: 3, graan: 4, steen: 3, erts: 3, woestijn: 1 } },
    { level: "monsters", id: "b-verdwaald", name: "Verdwaald in de mist", description: "Dwaalbossen in het midden en aan twee kanten een dikke mist.", seed: 607,
      rows: ["XX..###..XX", "XXX#####XXX", "XX#B###B#XX", "XXX#####XXX", "XX..#B#..XX", "X....#....X"], mix: STD },
    { level: "monsters", id: "b-piratennest", name: "Piratennest", description: "Vier eilanden, en in het midden goud: precies onder het kanon.", seed: 608,
      rows: ["###.....###", "####...####", ".###...###.", "....#P.....", "....#O#....", ".###...###.", "####...####", "###.....###"], mix: STD },
    { level: "monsters", id: "b-verboden", name: "Het verboden eiland", description: "Thuis is het veilig. Aan de overkant ligt goud, bewaakt door een reus en een Dwaalbos.", seed: 609,
      rows: ["####........", "#####...OO..", "######.#RO#.", "######..##B#", "#####...#O#.", "####........"], mix: STD },
    { level: "monsters", id: "b-reuzenkop", name: "Reuzenkop", description: "Een reuzenhoofd met hoorns. Zijn ogen zijn slapende reuzen.", seed: 610,
      rows: ["##.....##", "#########", "##R###R##", "####V####", "###...###", ".#######.", "...###..."], mix: STD },
    { level: "monsters", id: "b-betoverd", name: "Het betoverde eiland", description: "Alles op één eiland: Dwaalbossen, een reus, vulkanen en de Piratenburcht.", seed: 611,
      rows: ["..#####..", ".#B###V#.", "#########", "####R####", "########P", ".#V###B#.", "...###..."], mix: STD },
    { level: "monsters", id: "b-monsterwereld", name: "Monsterwereld", description: "Een enorm eiland vol gevaar: drie Dwaalbossen, drie reuzen, twee vulkanen en de Piratenburcht.", seed: 612,
      rows: ["XX.####..XXX", "X.######..XX", "..##B####..X", ".####V####..", ".##R######P.", "#######B###.", ".####OO####.", ".###R###R##.", "..##V##B#..X", "X..######.XX", "XXX..##..XXX"], mix: STD },
    // ----- Makkelijk: één compact eiland, alles ruim aanwezig -----
    { level: "makkelijk", id: "m-baai", name: "De baai", description: "Eén eiland met een beschutte baai aan de zuidkant.", seed: 201,
      rows: [".#####.", "#######", "###.###", "##...##", ".#...#."], mix: STD },
    { level: "makkelijk", id: "m-lang", name: "Lange kust", description: "Een langgerekt eiland: overal dichtbij de zee.", seed: 202,
      rows: [".##########.", "############", ".##########."], mix: STD },
    { level: "makkelijk", id: "m-meer", name: "Rond het meer", description: "Een rond eiland met een visrijk meer in het midden.", seed: 203,
      rows: ["..###..", ".#####.", "###M###", ".#####.", "..###.."], mix: STD },
    { level: "makkelijk", id: "m-graan", name: "Graanschuur", description: "Klein en vruchtbaar: veel graan en wol.", seed: 204,
      rows: [".####.", "######", "######", ".####."], mix: { hout: 3, wol: 5, graan: 5, steen: 3, erts: 3, woestijn: 1 } },
    { level: "makkelijk", id: "m-bos", name: "Het grote bos", description: "Een bosrijk eiland: hout genoeg voor iedereen.", seed: 205,
      rows: ["..####..", ".######.", "########", ".######.", "..####.."], mix: { hout: 6, wol: 4, graan: 4, steen: 3, erts: 3, woestijn: 1 } },
    { level: "makkelijk", id: "m-buren", name: "Goede buren", description: "Twee eilanden met maar één vak zee ertussen.", seed: 206,
      rows: ["###.###", "###.###", "###.###", ".#...#."], mix: STD },
    { level: "makkelijk", id: "m-haven", name: "Havenstad", description: "Een gekarteld eiland met extra veel havens.", seed: 207,
      rows: [".#.#.#.", "#######", ".#####.", "#######", ".#.#.#."], mix: STD,
      harbors: ["algemeen", "algemeen", "algemeen", "algemeen", "algemeen", ...RES, "graan", "wol"] },
    { level: "makkelijk", id: "m-schier", name: "Schiereiland", description: "Een groot eiland met een lange landtong.", seed: 208,
      rows: ["#####...", "######..", "#######.", "....####", ".....###"], mix: STD },
    { level: "makkelijk", id: "m-goud", name: "Gouden hart", description: "Een ruitvormig eiland met drie goudvelden in het midden.", seed: 209,
      rows: ["...#...", ".#####.", "###O###", "##O#O##", ".#####.", "...#..."], mix: STD },
    { level: "makkelijk", id: "m-polder", name: "De polder", description: "Plat en rechthoekig, met twee meren tussen de weilanden.", seed: 210,
      rows: ["########", "#M####M#", "########", "########"], mix: { hout: 4, wol: 5, graan: 5, steen: 3, erts: 3, woestijn: 1 } },

    // ----- Gevorderd: meerdere eilanden, mist, minder van iets -----
    { level: "gevorderd", id: "g-zusters", name: "Drie zusters", description: "Drie eilanden: wie wil uitbreiden, moet de zee op.", seed: 301,
      rows: [".##.....##.", "####...####", ".##.....##.", "....###....", "...#####...", "....###...."], mix: STD },
    { level: "gevorderd", id: "g-straat", name: "De zeestraat", description: "Twee kusten met een smalle zeestraat ertussen.", seed: 302,
      rows: ["####..####", "####..####", "###....###", "####..####", "####..####"], mix: STD },
    { level: "gevorderd", id: "g-mistbank", name: "Mistbank", description: "Links het eiland, rechts een dikke mistbank vol verrassingen.", seed: 303,
      rows: [".###..XX.", "#####.XXX", "#####..XX", "#####.XXX", ".###..XX."], mix: STD },
    { level: "gevorderd", id: "g-vulkaan", name: "Vulkaaneiland", description: "Drie vulkanen en weinig steen.", seed: 304,
      rows: ["..####..", ".##V###.", "###V#V##", ".######.", "..####.."], mix: { hout: 4, wol: 4, graan: 4, steen: 1, erts: 3, goud: 1, woestijn: 1 } },
    { level: "gevorderd", id: "g-rotsen", name: "Kale rotsen", description: "Rotsachtig land: hout is schaars.", seed: 305,
      rows: [".#.###.#.", "#########", ".#######.", "..#####.."], mix: { hout: 1, wol: 4, graan: 4, steen: 5, erts: 5, woestijn: 1 } },
    { level: "gevorderd", id: "g-zand", name: "Zandbanken", description: "Losse eilandjes met veel woestijn.", seed: 306,
      rows: ["##..##..##", "###.##.###", ".#..##..#.", "....##....", ".###..###."], mix: { hout: 4, wol: 4, graan: 4, steen: 3, erts: 3, woestijn: 3 } },
    { level: "gevorderd", id: "g-kruis", name: "Kruispunt", description: "Vier eilanden, gescheiden door een kruis van zee.", seed: 307,
      rows: ["###.###", "###.###", ".......", "###.###", "###.###"], mix: STD },
    { level: "gevorderd", id: "g-fjord", name: "Fjorden", description: "Smalle zeearmen snijden diep in het land.", seed: 308,
      rows: ["#.#.#.#.#", "#.#.#.#.#", "#########", "#########"], mix: STD },
    { level: "gevorderd", id: "g-rijk", name: "Eilandenrijk", description: "Zes kleine eilanden van vier tegels.", seed: 309,
      rows: ["##...##...##", "##...##...##", "............", ".##...##..##", ".##...##..##"], mix: STD },
    { level: "gevorderd", id: "g-verre", name: "Verre kust", description: "Je thuiseiland, en ver weg in de mist een onbekende kust.", seed: 310,
      rows: [".###.....XXX", "#####....XXX", "#####.....XX", ".###.....XXX"], mix: STD },

    // ----- Extreem: schaarste, versnipperd, veel mist -----
    { level: "extreem", id: "x-woest", name: "Woestenij", description: "Zeven woestijnen: elke goede plek is goud waard.", seed: 401,
      rows: ["..#####..", ".#######.", "#########", ".#######.", "..#####.."], mix: { hout: 4, wol: 4, graan: 4, steen: 3, erts: 3, woestijn: 5 } },
    { level: "extreem", id: "x-schaars", name: "Schaarste", description: "Maar één erts- en één steentegel op het hele eiland.", seed: 402,
      rows: [".######.", "########", ".######."], mix: { hout: 6, wol: 6, graan: 6, steen: 1, erts: 1, woestijn: 1 } },
    { level: "extreem", id: "x-gebroken", name: "Gebroken land", description: "Het land is in tientallen stukjes gebroken.", seed: 403,
      rows: ["##.##.##.##", "#..#..#..#.", ".##.##.##.#", "..#..#..#..", "##.##.##.##"], mix: STD },
    { level: "extreem", id: "x-vuur", name: "Vuurgordel", description: "Acht vulkanen rond en op het eiland.", seed: 404,
      rows: [".V####V.", "########", "V##VV##V", "########", ".V####V."], mix: STD },
    { level: "extreem", id: "x-mist", name: "Eindeloze mist", description: "Negen tegels land, de rest is mist. Ontdekken of verliezen.", seed: 405,
      rows: ["XXXXXXXXX", "XXXXXXXXX", "XXX###XXX", "XXX###XXX", "XXX###XXX", "XXXXXXXXX", "XXXXXXXXX"],
      mix: { hout: 2, wol: 2, graan: 2, steen: 1, erts: 1, woestijn: 1 }, harbors: [] },
    { level: "extreem", id: "x-splinters", name: "Splinters", description: "Alleen losse tegels in zee: zonder boten kom je nergens.", seed: 406,
      rows: ["#.#.#.#.#.#", "...........", ".#.#.#.#.#.", "...........", "#.#.#.#.#.#", "...........", ".#.#.#.#.#."], mix: STD },
    { level: "extreem", id: "x-goud", name: "Goudkoorts", description: "Overal goud, maar nauwelijks gewone grondstoffen.", seed: 407,
      rows: ["..####..", ".######.", "########", ".######.", "..####.."], mix: { hout: 2, wol: 2, graan: 2, steen: 2, erts: 2, goud: 8, woestijn: 2 } },
    { level: "extreem", id: "x-slang", name: "Smalle passage", description: "Eén lange kronkelende strook land.", seed: 408,
      rows: ["############", "...........#", "############", "#...........", "############"], mix: STD },
    { level: "extreem", id: "x-kraters", name: "Maanlandschap", description: "Meren en vulkanen tussen een handvol akkers.", seed: 409,
      rows: [".#M#V#M#.", "#V##M##V#", "M##V#V##M", "#V##M##V#", ".#M#V#M#."], mix: STD },
    { level: "extreem", id: "x-wereld", name: "Wereldeinde", description: "Het hele bord: verspreide eilandjes en mist tot aan de rand.", seed: 410,
      rows: ["#....X....##", "##..XXX..#..", "....X.X.....", ".##.......X.", ".##..##..XXX", ".....##...X.",
        "X..........#", "XX..###...##", "X...###.....", "....#....XX.", ".##.....XXX."], mix: STD },

    // ----- Gek: rare vormen -----
    { level: "gek", id: "k-smiley", name: "Smiley", description: "Een lachend gezicht van land.", seed: 501,
      rows: ["..#####..", ".#.....#.", "#..#.#..#", "#.......#", "#.#...#.#", "#..###..#", ".#.....#.", "..#####.."], mix: STD },
    { level: "gek", id: "k-hart", name: "Hart", description: "Een eiland in de vorm van een hart.", seed: 502,
      rows: [".##...##.", "####.####", "#########", ".#######.", "..#####..", "...###...", "....#...."], mix: STD },
    { level: "gek", id: "k-kaas", name: "Gatenkaas", description: "Vol gaten: overal binnenzeeën.", seed: 503,
      rows: ["##########", "#.###.####", "###.###.##", "#.####.###", "####.###.#", "##########"], mix: STD },
    { level: "gek", id: "k-schaak", name: "Schaakbord", description: "Land en zee om en om.", seed: 504,
      rows: ["#.#.#.#.#.", ".#.#.#.#.#", "#.#.#.#.#.", ".#.#.#.#.#", "#.#.#.#.#."], mix: STD },
    { level: "gek", id: "k-slang", name: "Zeeslang", description: "Een slang die door de zee kronkelt.", seed: 505,
      rows: ["....##......", "...#..#.....", "..#....#...#", ".#......#.##", "#........##."], mix: STD },
    { level: "gek", id: "k-g", name: "De G van Gennep", description: "Een eiland in de vorm van een G.", seed: 506,
      rows: [".#####.", "#.....#", "#......", "#..####", "#.....#", ".#####."], mix: STD },
    { level: "gek", id: "k-pijl", name: "Pijl", description: "Een pijl die naar boven wijst.", seed: 507,
      rows: ["....#....", "...###...", "..#####..", ".#######.", "...###...", "...###...", "...###..."], mix: STD },
    { level: "gek", id: "k-spiraal", name: "Spiraal", description: "Een spiraal van land om een binnenzee.", seed: 508,
      rows: ["##########", ".........#", ".######..#", ".#....#..#", ".#..#.#..#", ".#..###..#", ".#.......#", ".#########"], mix: STD },
    { level: "gek", id: "k-ster", name: "Zeester", description: "Een zeester met vijf armen.", seed: 509,
      rows: ["....#....", "....#....", "##.###.##", ".#######.", "..#####..", ".##...##.", "##.....##"], mix: STD },
    { level: "gek", id: "k-molen", name: "Molenwieken", description: "De wieken van een molen, met een vulkaan als as.", seed: 510,
      rows: ["##.....##", ".##...##.", "..##.##..", "...#V#...", "..##.##..", ".##...##.", "##.....##"], mix: STD },
  ];
  DEFS.push(...EXTRA);

  // Mix (verhouding) schalen naar precies n tegels; elke soort uit de mix blijft minstens één keer,
  // en er is altijd een woestijn (zonder woestijn kun je in de editor niet spelen)
  function fitMix(mix, n, hasDesertLetter) {
    const entries = Object.entries(mix).filter(([, v]) => v > 0);
    const total = entries.reduce((a, [, v]) => a + v, 0);
    if (total === n) return mix;
    const out = {};
    let left = n;
    const rest = [];
    for (const [t, v] of entries) {
      const exact = (v / total) * n;
      out[t] = Math.max(n >= entries.length ? 1 : 0, Math.floor(exact));
      left -= out[t];
      rest.push([t, exact - Math.floor(exact)]);
    }
    rest.sort((a, b) => b[1] - a[1]);
    for (let i = 0; left > 0; i++, left--) out[rest[i % rest.length][0]]++;
    // Te veel door de minimumregel: haal weg bij de grootste
    while (left < 0) {
      const [t] = Object.entries(out).sort((a, b) => b[1] - a[1])[0];
      out[t]--; left++;
    }
    if (!hasDesertLetter && !out.woestijn && n > 0) {
      const [t] = Object.entries(out).sort((a, b) => b[1] - a[1])[0];
      out[t]--; out.woestijn = 1;
    }
    return out;
  }

  // Havens naar het aantal landtegels (zoals "Havens leggen" in de editor): 5–12, ±4/9 daarvan 3:1
  function autoHarbors(land) {
    const n = Math.max(5, Math.min(12, Math.round(land * 9 / 19)));
    const alg = Math.max(n >= 9 ? 4 : 1, Math.round(n * 4 / 9));
    return [...Array(alg).fill("algemeen"), ...Array.from({ length: n - alg }, (_, i) => RES[i % RES.length])];
  }

  // Vaste "willekeur" per scenario, zodat een scenario er altijd hetzelfde uitziet
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(list, rand) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  const pixel = (q, r) => ({ x: 1.5 * q, y: SQRT3 * (r + q / 2) });

  function build(def) {
    const rand = rng(def.seed);
    const height = def.rows.length;
    const width = Math.max(...def.rows.map((r) => r.length));
    const hashes = def.rows.join("").split("").filter((c) => c === "#").length;
    const mix = fitMix(def.mix, hashes, def.rows.join("").includes("D"));
    const bag = shuffle(Object.entries(mix).flatMap(([t, n]) => Array(n).fill(t)), rand);
    const tiles = [];
    let k = 0;
    for (let row = 0; row < height; row++) {
      for (let q = 0; q < width; q++) {
        const ch = def.rows[row][q] ?? ".";
        const r = row - Math.floor(q / 2);
        let terrain = "zee";
        if (ch === "#") terrain = bag[k++ % bag.length];
        else if (LETTERS[ch]) terrain = LETTERS[ch];
        if (terrain === "burcht") { const d = Board.burchtDir(q, r, (a, b) => !".".includes(def.rows[b + Math.floor(a / 2)]?.[a] ?? ".")); tiles.push({ q, r, terrain, variant: d + 1 }); continue; } // poort naar zee
        tiles.push({ q, r, terrain, variant: terrain === "zee" || terrain === "mist" ? 1 : 1 + Math.floor(rand() * 6) });
      }
    }

    // Kustranden: rand van een landtegel naar een zeevak (niet naar mist: dat wordt later land);
    // gesorteerd op hoek rond het midden
    const land = new Map(tiles.filter((t) => t.terrain !== "zee" && t.terrain !== "mist").map((t) => [`${t.q},${t.r}`, t]));
    const mist = new Set(tiles.filter((t) => t.terrain === "mist").map((t) => `${t.q},${t.r}`));
    const cs = [...land.values()].map((t) => pixel(t.q, t.r));
    const mid = { x: cs.reduce((a, c) => a + c.x, 0) / cs.length, y: cs.reduce((a, c) => a + c.y, 0) / cs.length };
    const coast = [];
    for (const t of land.values()) {
      const c = pixel(t.q, t.r);
      DIRS.forEach(([dq, dr], dir) => {
        if (land.has(`${t.q + dq},${t.r + dr}`) || mist.has(`${t.q + dq},${t.r + dr}`)) return;
        if (Board.touchesBurcht({ q: t.q, r: t.r, dir }, (q, r) => land.get(`${q},${r}`)?.terrain === "burcht")) return; // geen haven tegen de Piratenburcht
        const n = pixel(t.q + dq, t.r + dr);
        const mx = (c.x + n.x) / 2, my = (c.y + n.y) / 2;
        const len = Math.hypot(n.x - c.x, n.y - c.y), tx = -(n.y - c.y) / len, ty = (n.x - c.x) / len;
        const corner = (sx) => `${Math.round((mx + tx * 0.5 * sx) * 100)},${Math.round((my + ty * 0.5 * sx) * 100)}`;
        coast.push({ q: t.q, r: t.r, dir, angle: Math.atan2(my - mid.y, mx - mid.x), corners: [corner(1), corner(-1)] });
      });
    }
    coast.sort((a, b) => a.angle - b.angle);
    const types = shuffle([...(def.harbors ?? autoHarbors(land.size))], rand);
    if (!types.length || !coast.length) return { version: 2, name: def.name, grid: { q0: 0, q1: width - 1, row0: 0, row1: height - 1 }, tiles, harbors: [] };
    const step = coast.length / types.length;
    const usedCorners = new Set(); // twee havens delen nooit een hoekpunt
    const usedTiles = new Set();
    const harbors = [];
    types.forEach((type, i) => {
      // Gelijkmatig verdeeld; eerst een rand zonder gedeeld hoekpunt én op een nog vrije tegel, anders alleen zonder gedeeld hoekpunt
      const start = Math.floor(i * step + step / 2) % coast.length;
      const free = (e) => !e.corners.some((c) => usedCorners.has(c));
      let e = null;
      for (let k = 0; k < Math.ceil(step) && !e; k++) {
        const c = coast[(start + k) % coast.length];
        if (free(c) && !usedTiles.has(`${c.q},${c.r}`)) e = c;
      }
      for (let k = 0; k < coast.length && !e; k++) {
        const c = coast[(start + k) % coast.length];
        if (free(c)) e = c;
      }
      if (!e) return;
      e.corners.forEach((c) => usedCorners.add(c));
      usedTiles.add(`${e.q},${e.r}`);
      harbors.push({ q: e.q, r: e.r, dir: e.dir, type });
    });

    return {
      version: 2,
      name: def.name,
      grid: { q0: 0, q1: width - 1, row0: 0, row1: height - 1 },
      tiles,
      harbors,
    };
  }

  const LEVELS = [
    { id: "klassiek", name: "Klassiek" },
    { id: "monsters", name: "Monsters" },
    { id: "makkelijk", name: "Makkelijk" },
    { id: "gevorderd", name: "Gevorderd" },
    { id: "extreem", name: "Extreem" },
    { id: "gek", name: "Gek" },
  ];
  const builtin = DEFS.map((def) => ({ id: def.id, name: def.name, description: def.description, level: def.level ?? "klassiek", map: build(def) }));

  return { builtin, LEVELS, build }; // build: ook voor js/draak.js
})();
