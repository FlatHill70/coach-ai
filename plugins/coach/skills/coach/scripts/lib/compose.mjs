import { nutritionOf, foodOf, roundMacros } from "./foods.mjs";
import { norm } from "./exercises.mjs";

// Combinatorial recipe builder: format x protein x seasoning x extra x method, with the
// grams of protein and carbohydrate solved to land on a calorie and protein target.

const U = (g, one, many, opts = {}) => ({ g, one, many, ...opts });

export function house(g, u) {
  if (!u) return `${Math.round(g)} g`;
  const n = g / u.g;
  const pl = (k) => (k === 1 ? u.one : u.many);
  if (u.count) { const k = Math.max(1, Math.round(n)); return `${k} ${pl(k)}`; }
  const half = u.fem ? "media" : "medio";
  if (n < 0.875) {
    const f = [[0.25, "un cuarto de"], [0.33, "un tercio de"], [0.5, half], [0.67, "dos tercios de"], [0.75, "tres cuartos de"]].sort((a, b) => Math.abs(a[0] - n) - Math.abs(b[0] - n))[0];
    return `${f[1]} ${u.one}`;
  }
  const k = Math.round(n * 2) / 2;
  const whole = Math.floor(k);
  return k === whole ? `${whole} ${pl(whole)}` : `${whole} ${pl(whole)} y ${half}`;
}

const MEAT = ["plancha", "ajo-perejil", "pimenton-oregano", "comino", "curry", "soja-miel", "mostaza-miel", "barbacoa", "limon", "cajun", "hierbas", "ras", "teriyaki"];
const FISH = ["plancha", "ajo-perejil", "limon", "hierbas", "soja-miel", "teriyaki", "mostaza-miel"];

const PROTEINS = {
  pollo: { item: "pechuga de pollo en tiras", t: "pollo", main: "pechuga de pollo", u: U(200, "pechuga mediana", "pechugas medianas", { fem: true }), step: 10, min: 100, max: 300, flav: MEAT,
    cook: { pan: ["a la plancha a fuego medio-alto, 3-4 min por lado", 9], airfryer: ["en la freidora a 200 °C, 9-12 min, removiendo dos veces", 13], oven: ["al horno a 200 °C, 15-18 min", 20] }, done: "El pollo queda blanco por dentro, sin nada rosa (74 °C)." },
  contramuslo: { item: "contramuslos de pollo deshuesados", t: "contramuslo de pollo", main: "contramuslo de pollo", u: U(110, "contramuslo", "contramuslos"), step: 10, min: 110, max: 330, flav: MEAT,
    cook: { pan: ["en la sartén a fuego medio, 5-6 min por lado", 13], airfryer: ["en la freidora a 190 °C, 14-18 min, dándoles la vuelta a mitad", 18], oven: ["al horno a 200 °C, 22-25 min", 27] }, done: "Jugos transparentes y sin rosa en el centro (74 °C)." },
  lomo: { item: "cinta de lomo en filetes finos", t: "lomo", main: "lomo de cerdo", u: U(40, "filete", "filetes", { count: true }), step: 40, min: 80, max: 280, flav: MEAT,
    cook: { pan: ["a la plancha a fuego medio-alto, 2-3 min por lado", 7], airfryer: ["en la freidora a 190 °C, 8-10 min, dándoles la vuelta a mitad", 11] }, done: "El lomo sin rosa en el centro (63 °C)." },
  "lomo-adobado": { item: "lomo adobado en filetes", t: "lomo adobado", main: "lomo adobado", u: U(40, "filete", "filetes", { count: true }), step: 40, min: 80, max: 280, flav: ["plancha"],
    cook: { pan: ["a la plancha a fuego medio-alto, 2-3 min por lado", 7], airfryer: ["en la freidora a 190 °C, 8-10 min, dándoles la vuelta a mitad", 11] }, done: "El lomo sin rosa en el centro (63 °C)." },
  pinchos: { item: "pinchos morunos", t: "pinchos morunos", main: "pinchos morunos", u: U(70, "pincho", "pinchos", { count: true }), step: 70, min: 140, max: 350, flav: ["plancha"],
    cook: { pan: ["en la sartén a fuego medio-alto, 8-10 min girándolos", 11], airfryer: ["en la freidora a 190 °C, 10-12 min, girándolos a mitad", 13], oven: ["al horno a 200 °C, 15-18 min", 20] }, done: "La carne sin rosa en el centro (63 °C)." },
  pavo: { item: "solomillo de pavo en medallones", t: "pavo", main: "solomillo de pavo", u: U(250, "solomillo", "solomillos"), step: 10, min: 100, max: 300, flav: MEAT,
    cook: { pan: ["a la plancha a fuego medio-alto, 3-4 min por lado", 9], airfryer: ["en la freidora a 190 °C, 10-12 min, dándoles la vuelta a mitad", 13] }, done: "El pavo queda blanco por dentro, sin nada rosa (74 °C)." },
  ternera: { item: "ternera en tiras", t: "ternera", main: "ternera", u: U(120, "filete", "filetes"), step: 10, min: 100, max: 300, flav: MEAT,
    cook: { pan: ["a fuego fuerte, 2-3 min por lado", 7] }, done: "Dorada por fuera; por dentro, al punto que te guste." },
  picada: { item: "carne picada mixta", t: "carne picada", main: "carne picada", u: U(100, "puñado grande", "puñados grandes"), step: 10, min: 100, max: 280, flav: ["plancha", "comino", "pimenton-oregano", "curry", "barbacoa", "cajun", "ras"],
    cook: { pan: ["en la sartén a fuego medio-alto, 6-8 min, desmenuzándola", 9] }, done: "La carne sin nada rosa (71 °C)." },
  hamburguesa: { item: "hamburguesas de ternera", t: "ternera", main: "hamburguesa de ternera", u: U(100, "hamburguesa", "hamburguesas", { count: true, fem: true }), step: 100, min: 100, max: 300, flav: ["plancha"],
    cook: { pan: ["a la plancha a fuego medio-alto, 3-4 min por lado", 9], airfryer: ["en la freidora a 190 °C, 10-12 min, dándoles la vuelta a mitad", 13] }, done: "Sin rosa en el centro (71 °C)." },
  salchichas: { item: "salchichas frescas", t: "salchichas", main: "salchichas frescas", u: U(50, "salchicha", "salchichas", { count: true, fem: true }), step: 50, min: 100, max: 250, flav: ["plancha"],
    cook: { pan: ["en la sartén a fuego medio, 8-10 min girándolas", 11], airfryer: ["en la freidora a 190 °C, 10-12 min, girándolas a mitad", 13], oven: ["al horno a 200 °C, 18-20 min", 22] }, done: "Sin rosa en el centro (71 °C)." },
  salmon: { item: "lomo de salmón", t: "salmón", main: "salmón", u: U(150, "lomo", "lomos"), step: 10, min: 120, max: 300, flav: FISH,
    cook: { pan: ["en la sartén a fuego medio-alto, 4 min por la piel y 2-3 por el otro lado", 9], airfryer: ["en la freidora a 200 °C, 8-10 min, con la piel hacia abajo", 11], oven: ["al horno a 190 °C, 12-15 min", 17] }, done: "Opaco en el centro y se separa en lascas (63 °C)." },
  merluza: { item: "filetes de merluza", t: "merluza", main: "merluza", u: U(120, "filete", "filetes"), step: 10, min: 120, max: 320, flav: ["plancha", "ajo-perejil", "limon", "hierbas"],
    cook: { pan: ["en la sartén a fuego medio, 3 min por lado", 8], airfryer: ["en la freidora a 190 °C, 7-9 min", 10], oven: ["al horno a 190 °C, 12-15 min", 17] }, done: "Blanca y opaca, se separa en lascas (63 °C)." },
  gambas: { item: "gambas peladas", t: "gambas", main: "gambas", u: U(100, "puñado grande", "puñados grandes"), step: 10, min: 100, max: 280, flav: ["ajo-perejil", "limon", "cajun", "plancha", "curry"],
    cook: { pan: ["a fuego fuerte, 1-2 min por lado", 5], airfryer: ["en la freidora a 200 °C, 6-8 min", 9] }, done: "Rosadas y firmes, ya no translúcidas." },
  tofu: { item: "tofu firme en dados", t: "tofu", main: "tofu", u: U(200, "bloque", "bloques"), step: 10, min: 120, max: 350, flav: ["soja-miel", "curry", "teriyaki", "cajun", "ras", "pimenton-oregano", "plancha"],
    cook: { pan: ["en la sartén a fuego medio-alto, 6-8 min hasta dorar", 9], airfryer: ["en la freidora a 200 °C, 12-15 min, removiendo dos veces", 16] }, done: "Dorado y crujiente por fuera." },
  garbanzos: { item: "garbanzos de bote escurridos", t: "garbanzos", main: "garbanzos", u: U(250, "bote pequeño", "botes pequeños"), step: 10, min: 150, max: 400, flav: ["pimenton-oregano", "comino", "curry", "ras", "cajun"],
    cook: { pan: ["salteados a fuego medio, 5 min", 6], airfryer: ["en la freidora a 200 °C, 12-15 min hasta que crujan", 16] }, done: "Calientes y dorados." },
  tortilla: { item: "huevos", t: "tortilla francesa", main: "huevo", u: U(60, "huevo", "huevos", { count: true }), step: 60, min: 120, max: 300, flav: [],
    cook: { pan: ["batidos y cuajados en tortilla a fuego medio, 2-3 min", 5] }, done: "Cuajada por fuera y jugosa por dentro." },
  "huevos-plancha": { item: "huevos", t: "huevos a la plancha", main: "huevo", u: U(60, "huevo", "huevos", { count: true }), step: 60, min: 120, max: 300, flav: [],
    cook: { pan: ["a la plancha a fuego medio con tapa, 2-3 min", 5], airfryer: ["en un molde engrasado en la freidora a 180 °C, 5-7 min", 8] }, done: "La clara cuajada del todo y la yema a tu gusto." },
  revueltos: { item: "huevos", t: "huevos revueltos", main: "huevo", u: U(60, "huevo", "huevos", { count: true }), step: 60, min: 120, max: 300, flav: [],
    cook: { pan: ["revueltos a fuego medio-bajo, 2-3 min sin dejar de mover", 5], microwave: ["batidos en un bol al microondas, 1 min y medio en tandas de 30 s, removiendo", 4] }, done: "Cuajados pero todavía cremosos." },
  "huevo-cocido": { item: "huevos", t: "huevo cocido", main: "huevo", u: U(60, "huevo", "huevos", { count: true }), step: 60, min: 60, max: 240, flav: [],
    cook: { pot: ["cocidos 10 min en agua hirviendo y enfriados en agua fría", 12] }, done: "La yema firme." },
  york: { item: "jamón york en lonchas", t: "jamón york", main: "jamón york", u: U(20, "loncha", "lonchas", { count: true, fem: true }), step: 20, min: 40, max: 160, flav: [], cook: { none: ["", 0] }, done: null },
  "pavo-lonchas": { item: "pechuga de pavo en lonchas", t: "pavo", main: "pechuga de pavo en lonchas", u: U(20, "loncha", "lonchas", { count: true, fem: true }), step: 20, min: 40, max: 160, flav: [], cook: { none: ["", 0] }, done: null },
  serrano: { item: "jamón serrano en lonchas", t: "jamón serrano", main: "jamón serrano", u: U(15, "loncha", "lonchas", { count: true, fem: true }), step: 15, min: 30, max: 105, flav: [], cook: { none: ["", 0] }, done: null },
  atun: { item: "atún al natural escurrido", t: "atún", main: "atún", u: U(60, "lata pequeña", "latas pequeñas", { count: true, fem: true }), step: 60, min: 60, max: 180, flav: [], cook: { none: ["", 0] }, done: null },
  "salmon-ahumado": { item: "salmón ahumado", t: "salmón ahumado", main: "salmón ahumado", u: U(25, "loncha", "lonchas", { count: true, fem: true }), step: 25, min: 50, max: 150, flav: [], cook: { none: ["", 0] }, done: null },
  "pollo-asado": { item: "pollo asado desmenuzado", t: "pollo asado", main: "pollo asado", u: U(100, "puñado grande", "puñados grandes"), step: 10, min: 80, max: 250, flav: [], cook: { none: ["", 0] }, done: null },
  chorizo: { item: "chorizo en rodajas", t: "chorizo", main: "chorizo", u: U(10, "rodaja", "rodajas", { count: true, fem: true }), step: 10, min: 30, max: 80, flav: [], cook: { pan: ["salteado 2 min a fuego medio, sin aceite", 3] }, done: null, noOil: true },
  bacon: { item: "bacon en tiras", t: "bacon", main: "bacon", u: U(15, "loncha", "lonchas", { count: true, fem: true }), step: 15, min: 30, max: 90, flav: [], cook: { pan: ["dorado 3-4 min a fuego medio, sin aceite", 5], airfryer: ["en la freidora a 200 °C, 5-6 min", 7] }, done: null, noOil: true },
  "yogur-griego": { item: "yogur griego", t: "yogur griego", main: "yogur griego", u: U(125, "yogur", "yogures", { count: true }), step: 125, min: 125, max: 375, flav: [], cook: { none: ["", 0] }, done: null },
  skyr: { item: "yogur proteico o skyr", t: "yogur proteico", main: "yogur proteico", u: U(150, "tarrina", "tarrinas", { fem: true }), step: 50, min: 150, max: 500, flav: [], cook: { none: ["", 0] }, done: null },
  "queso-batido": { item: "queso fresco batido", t: "queso fresco batido", main: "queso fresco batido", u: U(250, "vaso", "vasos"), step: 50, min: 150, max: 500, flav: [], cook: { none: ["", 0] }, done: null },
  "yogur-soja": { item: "yogur de soja", t: "yogur de soja", main: "yogur de soja", u: U(125, "yogur", "yogures", { count: true }), step: 125, min: 125, max: 500, flav: [], cook: { none: ["", 0] }, done: null },
  whey: { item: "proteína en polvo", t: "proteína en polvo", main: "proteína en polvo", u: U(30, "cazo", "cazos"), step: 5, min: 20, max: 45, flav: [], cook: { none: ["", 0] }, done: null },
  leche: { item: "leche semidesnatada", t: "leche", main: "leche", u: U(250, "vaso", "vasos"), step: 50, min: 250, max: 500, flav: [], cook: { none: ["", 0] }, done: null },
};

const FLAVOURS = {
  plancha: { phrase: "a la plancha", mix: "sal y pimienta", ing: [] },
  "ajo-perejil": { phrase: "al ajo y perejil", mix: "ajo en polvo, perejil y sal", ing: [["ajo en polvo", 2, "media cucharadita"], ["perejil picado", 2, "1 cucharadita"]] },
  "pimenton-oregano": { phrase: "al pimentón y orégano", mix: "pimentón dulce, orégano y sal", ing: [["pimentón dulce", 2, "media cucharadita"], ["orégano", 1, "media cucharadita"]] },
  comino: { phrase: "al comino y ajo", mix: "comino, ajo en polvo y sal", ing: [["comino molido", 2, "media cucharadita"], ["ajo en polvo", 2, "media cucharadita"]] },
  curry: { phrase: "al curry", mix: "curry en polvo y sal", ing: [["curry en polvo", 3, "1 cucharadita"]] },
  "soja-miel": { phrase: "con soja y miel", mix: "la salsa de soja y la miel", wet: true, ing: [["salsa de soja", 15, "1 cucharada"], ["miel", 10, "1 cucharadita colmada"]] },
  "mostaza-miel": { phrase: "a la mostaza y miel", mix: "la mostaza y la miel", wet: true, ing: [["mostaza", 10, "1 cucharadita colmada"], ["miel", 10, "1 cucharadita colmada"]] },
  barbacoa: { phrase: "a la barbacoa", mix: "la salsa barbacoa", wet: true, ing: [["salsa barbacoa", 20, "1 cucharada colmada"]] },
  limon: { phrase: "al limón y orégano", mix: "el zumo de limón, orégano y sal", ing: [["zumo de limón", 10, "un chorrito"], ["orégano", 1, "media cucharadita"]] },
  cajun: { phrase: "estilo cajún", mix: "pimentón, ajo en polvo, orégano, una pizca de cayena y sal", ing: [["pimentón dulce", 2, "media cucharadita"], ["ajo en polvo", 2, "media cucharadita"], ["orégano", 1, "media cucharadita"], ["cayena molida", 1, "una pizca"]] },
  hierbas: { phrase: "a las finas hierbas", mix: "hierbas provenzales y sal", ing: [["hierbas provenzales", 2, "1 cucharadita"]] },
  ras: { phrase: "al ras el hanout", mix: "ras el hanout y sal", ing: [["ras el hanout", 3, "1 cucharadita"]] },
  teriyaki: { phrase: "teriyaki", mix: "la salsa teriyaki", wet: true, ing: [["salsa teriyaki", 20, "1 cucharada colmada"]] },
};

const EXTRAS = {
  queso: { phrase: "con queso", ing: [["queso en lonchas", 40, "2 lonchas"]], how: "Pon el queso encima en el último minuto para que funda." },
  "queso-rallado": { phrase: "con queso", ing: [["queso rallado", 30, "1 puñado"]], how: "Reparte el queso por encima con el relleno caliente." },
  tomate: { phrase: "con tomate", ing: [["tomate", 60, "4 rodajas"]], how: "Corta el tomate en rodajas y añádelo al montar." },
  pimientos: { phrase: "con pimientos", ing: [["pimiento verde", 80, "1 pimiento italiano"]], how: "Corta el pimiento en tiras y hazlo junto a la proteína." },
  cebolla: { phrase: "con cebolla", ing: [["cebolla", 60, "media cebolla pequeña"]], how: "Corta la cebolla en tiras finas y hazla junto a la proteína." },
  champinones: { phrase: "con champiñones", ing: [["champiñones laminados", 100, "6 champiñones"]], how: "Saltea los champiñones 3-4 min hasta que pierdan el agua." },
  huevo: { phrase: "con huevo", ing: [["huevo", 60, "1 huevo"]], how: "Haz el huevo a la plancha con tapa, 2-3 min, y ponlo encima." },
  bacon: { phrase: "con bacon", ing: [["bacon en tiras", 30, "2 lonchas"]], how: "Dora el bacon 3-4 min sin aceite y añádelo." },
  aguacate: { phrase: "con aguacate", ing: [["aguacate", 50, "medio aguacate pequeño"]], how: "Añade el aguacate en láminas al montar." },
  mayo: { phrase: "con mayonesa ligera", ing: [["mayonesa ligera", 15, "1 cucharada"]], how: "Unta la mayonesa en el pan." },
  maiz: { phrase: "con maíz", ing: [["maíz dulce", 50, "2 cucharadas"]], how: "Añade el maíz escurrido al final." },
  ensalada: { phrase: "con ensalada", ing: [["lechuga", 60, "2 puñados"], ["tomate", 80, "1 tomate pequeño"]], how: "Sirve con la ensalada aliñada con sal." },
  serrano: { phrase: "con jamón serrano", ing: [["jamón serrano en taquitos", 40, "1 puñado"]], how: "Añade el jamón al final, solo para que se temple." },
  york: { phrase: "con jamón york", ing: [["jamón york en dados", 60, "3 lonchas"]], how: "Añade el jamón york troceado." },
  "york-queso": { phrase: "con jamón york y queso", ing: [["jamón york en dados", 60, "3 lonchas"], ["queso en lonchas", 40, "2 lonchas"]], how: "Añade el jamón york y el queso antes de cerrar." },
  atun: { phrase: "con atún", ing: [["atún al natural escurrido", 60, "1 lata pequeña"]], how: "Añade el atún desmigado." },
  gambas: { phrase: "con gambas", ing: [["gambas peladas", 80, "1 puñado"]], how: "Saltea las gambas 1-2 min por lado antes de añadir el huevo." },
  chorizo: { phrase: "con chorizo", ing: [["chorizo en rodajas", 30, "3 rodajas"]], how: "Saltea el chorizo 2 min sin aceite." },
  platano: { phrase: "con plátano", ing: [["plátano", 100, "1 plátano pequeño"]], how: "Añade el plátano en rodajas." },
  fresas: { phrase: "con fresas", ing: [["fresas", 100, "6 fresas"]], how: "Añade las fresas troceadas." },
  miel: { phrase: "con miel", ing: [["miel", 15, "1 cucharada"]], how: "Termina con la miel por encima." },
  cacahuete: { phrase: "con crema de cacahuete", ing: [["crema de cacahuete", 20, "1 cucharada colmada"]], how: "Añade la crema de cacahuete." },
  chocolate: { phrase: "con chocolate", ing: [["chocolate negro", 15, "2 onzas"]], how: "Trocea el chocolate por encima." },
  nueces: { phrase: "con nueces", ing: [["nueces", 20, "4 nueces"]], how: "Añade las nueces troceadas." },
  cacao: { phrase: "con cacao", ing: [["cacao puro en polvo", 10, "1 cucharada"]], how: "Añade el cacao." },
  "tomate-frito": { phrase: "con tomate", ing: [["tomate frito", 100, "4 cucharadas"]], how: "Calienta el tomate frito con la proteína 2 minutos." },
  nata: { phrase: "a la crema", ing: [["nata para cocinar", 60, "4 cucharadas"]], how: "Añade la nata y deja que hierva 1 minuto." },
  pesto: { phrase: "al pesto", ing: [["pesto", 20, "1 cucharada colmada"]], how: "Mezcla con el pesto fuera del fuego." },
  ajillo: { phrase: "al ajillo", ing: [["ajo", 6, "2 dientes"], ["aceite de oliva", 10, "1 cucharada"]], how: "Dora el ajo laminado en el aceite a fuego suave, sin que se queme." },
  "yogur-salsa": { phrase: "con salsa de yogur", ing: [["yogur natural", 40, "2 cucharadas"]], how: "Mezcla el yogur con sal y ajo en polvo y úsalo de salsa." },
};

const SIDE_COOK = {
  patata: { airfryer: ["en gajos con una cucharadita de aceite y sal, en la freidora a 200 °C, 18-22 min, removiendo dos veces", 22], oven: ["en gajos con una cucharadita de aceite y sal, al horno a 210 °C, 35-40 min", 40], microwave: ["entera y pinchada con un tenedor, al microondas 6-8 min a máxima potencia", 8], pan: ["en dados pequeños, en la sartén con tapa a fuego medio, 15-18 min", 18] },
  boniato: { airfryer: ["en bastones con una cucharadita de aceite, en la freidora a 200 °C, 18-22 min", 22], oven: ["en bastones con una cucharadita de aceite, al horno a 200 °C, 30-35 min", 35], microwave: ["entero y pinchado, al microondas 6-8 min", 8] },
  arroz: { pot: ["hervido 12-15 min en agua con sal y escurrido (o un vasito de arroz cocido, 1 min al microondas, contando el triple de peso)", 15] },
  pasta: { pot: ["hervida en agua con sal el tiempo del paquete (9-11 min) y escurrida", 12] },
  cuscus: { none: ["cubierto con el mismo volumen de agua hirviendo con sal, tapado 5 min y suelto con un tenedor", 6] },
};

const CARBS = {
  barra: { item: "pan de barra", main: "pan", u: U(250, "barra", "barras", { fem: true }), step: 10, min: 60, max: 180 },
  molde: { item: "pan de molde", main: "pan de molde", u: U(30, "rebanada", "rebanadas", { count: true, fem: true }), step: 60, min: 60, max: 120 },
  rebanadas: { item: "pan de pueblo en rebanadas", main: "pan", u: U(40, "rebanada", "rebanadas", { count: true, fem: true }), step: 40, min: 40, max: 160 },
  tortita: { item: "tortillas de trigo medianas", main: "tortilla de trigo", u: U(40, "tortilla", "tortillas", { count: true, fem: true }), step: 40, min: 40, max: 160 },
  tortita2: { item: "tortillas de trigo medianas", main: "tortilla de trigo", u: U(40, "tortilla", "tortillas", { count: true, fem: true }), step: 80, min: 80, max: 160 },
  pita: { item: "pan de pita", main: "pan de pita", u: U(60, "pan de pita", "panes de pita", { count: true }), step: 60, min: 60, max: 180 },
  burger: { item: "pan de hamburguesa", main: "pan de hamburguesa", u: U(70, "pan", "panes", { count: true }), step: 70, min: 70, max: 140 },
  patata: { item: "patata", main: "patata", u: U(180, "patata mediana", "patatas medianas", { fem: true }), step: 10, min: 150, max: 500, side: "patata" },
  boniato: { item: "boniato", main: "boniato", u: U(250, "boniato mediano", "boniatos medianos"), step: 10, min: 150, max: 450, side: "boniato" },
  arroz: { item: "arroz", main: "arroz", u: U(180, "vaso", "vasos"), step: 10, min: 40, max: 140, side: "arroz" },
  pasta: { item: "pasta", main: "pasta", u: U(40, "puñado", "puñados", { count: true }), step: 10, min: 50, max: 150, side: "pasta" },
  cuscus: { item: "cuscús", main: "cuscús", u: U(180, "vaso", "vasos"), step: 10, min: 40, max: 130, side: "cuscus" },
  avena: { item: "copos de avena", main: "avena", u: U(10, "cucharada", "cucharadas", { count: true, fem: true }), step: 10, min: 30, max: 100 },
  granola: { item: "granola", main: "granola", u: U(15, "cucharada", "cucharadas", { count: true, fem: true }), step: 15, min: 30, max: 90 },
  cereales: { item: "cereales de maíz", main: "cereales", u: U(30, "puñado", "puñados", { count: true }), step: 10, min: 30, max: 90 },
};

const COOKED = ["pollo", "contramuslo", "lomo", "lomo-adobado", "pavo", "ternera", "picada", "salmon", "merluza", "gambas", "tofu", "pinchos", "salchichas"];
const COLD = ["york", "pavo-lonchas", "serrano", "atun", "pollo-asado"];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const withFlav = (p, fl) => (fl && fl !== FLAVOURS.plancha ? `${p.t} ${fl.phrase}` : p.t);
const plus = (c) => (c.ex ? ` ${c.fl && c.fl !== FLAVOURS.plancha && c.fl.phrase.startsWith("con ") ? c.ex.phrase.replace(/^con /, "y ") : c.ex.phrase}` : "");

const FORMATS = {
  bocadillo: { carb: "barra", proteins: ["pollo", "contramuslo", "lomo", "lomo-adobado", "pavo", "ternera", "hamburguesa", "salchichas", "tortilla", "pinchos", "tofu", ...COLD], extras: [null, "queso", "tomate", "pimientos", "huevo", "bacon", "mayo", "aguacate"],
    moments: ["post-entreno", "media-mañana", "cena", "comida"], title: (c) => `Bocadillo de ${withFlav(c.p, c.fl)}${plus(c)}`,
    assemble: () => ["Abre el pan y tuéstalo 1 minuto por la cara interior.", "Monta el bocadillo con todo dentro y aprieta un poco."], extraMin: 2 },
  sandwich: { carb: "molde", proteins: ["york", "pavo-lonchas", "atun", "serrano", "pollo-asado", "tortilla", "pollo", "lomo", "salmon-ahumado"], extras: ["queso", "tomate", "mayo", "huevo", "aguacate", null],
    moments: ["desayuno", "media-mañana", "merienda", "cena"], title: (c) => `Sándwich de ${withFlav(c.p, c.fl)}${plus(c)}`,
    assemble: () => ["Monta el sándwich.", "Tuéstalo en la sartén sin aceite 2 min por lado, o en la freidora a 180 °C 4-5 min."], extraMin: 4 },
  wrap: { carb: "tortita", proteins: ["pollo", "contramuslo", "lomo", "pavo", "ternera", "picada", "gambas", "tofu", "revueltos", "atun", "york", "pollo-asado"], extras: [null, "queso-rallado", "pimientos", "cebolla", "aguacate", "tomate", "yogur-salsa"],
    moments: ["comida", "cena", "post-entreno", "media-mañana"], title: (c) => `${c.p.cook.none ? "Wrap" : "Fajitas"} de ${withFlav(c.p, c.fl)}${plus(c)}`,
    assemble: () => ["Calienta las tortillas 20 s por lado en una sartén sin aceite.", "Reparte el relleno y enrolla."], extraMin: 2 },
  quesadilla: { carb: "tortita2", proteins: ["pollo", "pollo-asado", "york", "picada", "atun", "pavo-lonchas", "serrano", "tofu", "lomo"], extras: [null, "pimientos", "cebolla", "bacon", "maiz"],
    fixed: [["queso rallado", 40, "1 puñado generoso"]], moments: ["cena", "post-entreno", "merienda", "media-mañana"], title: (c) => `Quesadilla de ${withFlav(c.p, c.fl)}${plus(c)}`,
    assemble: () => ["Reparte el queso y el relleno sobre la mitad de las tortillas y tapa con el resto.", "Dora en la sartén sin aceite 2-3 min por lado, o en la freidora a 180 °C 5-6 min, hasta que el queso funda."], extraMin: 6 },
  pita: { carb: "pita", proteins: ["pollo", "contramuslo", "ternera", "picada", "lomo", "tofu", "garbanzos", "pinchos"], extras: ["yogur-salsa", "tomate", "cebolla", "queso-rallado", null],
    moments: ["comida", "cena", "post-entreno"], title: (c) => `Pita rellena de ${withFlav(c.p, c.fl)}${plus(c)}`,
    assemble: () => ["Calienta el pan de pita 1 minuto en la tostadora o la freidora.", "Ábrelo por un lado y rellénalo."], extraMin: 2 },
  tostadas: { carb: "rebanadas", proteins: ["revueltos", "huevos-plancha", "york", "serrano", "atun", "salmon-ahumado", "pavo-lonchas"], extras: ["tomate", "aguacate", "queso", null],
    fixed: [["aceite de oliva", 5, "1 cucharadita"]], moments: ["desayuno", "media-mañana", "merienda"], title: (c) => `Tostadas de ${c.p.t}${plus(c)}`,
    assemble: () => ["Tuesta el pan.", "Riega el pan con el aceite y pon todo encima."], extraMin: 2 },
  hamburguesa: { carb: "burger", proteins: ["hamburguesa"], extras: ["queso", "bacon", "huevo", "tomate", "cebolla", null],
    moments: ["comida", "cena", "post-entreno"], title: (c) => `Hamburguesa de ternera${plus(c)}`,
    assemble: () => ["Tuesta el pan 1 minuto por la cara interior.", "Monta la hamburguesa."], extraMin: 2 },
  "plato-patata": { carb: "patata", proteins: [...COOKED, "hamburguesa", "huevos-plancha"], extras: [null, "huevo", "pimientos", "ensalada", "champinones"],
    moments: ["comida", "cena", "post-entreno"], title: (c) => `${cap(withFlav(c.p, c.fl))} con patatas${c.ex ? ` y ${c.ex.phrase.replace(/^con /, "")}` : ""}`, assemble: () => ["Sirve todo junto en el plato."] },
  "plato-boniato": { carb: "boniato", proteins: ["pollo", "contramuslo", "pavo", "salmon", "lomo", "tofu", "ternera"], extras: [null, "huevo", "ensalada"],
    moments: ["comida", "cena", "post-entreno"], title: (c) => `${cap(withFlav(c.p, c.fl))} con boniato${c.ex ? ` y ${c.ex.phrase.replace(/^con /, "")}` : ""}`, assemble: () => ["Sirve todo junto en el plato."] },
  "plato-arroz": { carb: "arroz", proteins: [...COOKED, "huevos-plancha", "garbanzos"], extras: [null, "huevo", "tomate-frito", "maiz", "aguacate", "pimientos"],
    moments: ["comida", "post-entreno", "cena"], title: (c) => `Arroz con ${withFlav(c.p, c.fl)}${c.ex ? ` ${c.ex.phrase.replace(/^con /, "y ")}` : ""}`, assemble: () => ["Sirve el arroz en un bol con todo por encima."] },
  "plato-cuscus": { carb: "cuscus", proteins: ["pollo", "contramuslo", "ternera", "pinchos", "garbanzos", "tofu", "merluza", "gambas"], extras: [null, "pimientos", "cebolla", "yogur-salsa"],
    moments: ["comida", "cena", "post-entreno"], title: (c) => `Cuscús con ${withFlav(c.p, c.fl)}${c.ex ? ` ${c.ex.phrase.replace(/^con /, "y ")}` : ""}`, assemble: () => ["Sirve el cuscús con todo por encima."] },
  pasta: { carb: "pasta", proteins: ["pollo", "picada", "atun", "salchichas", "gambas", "tofu", "chorizo", "bacon", "york"], extras: ["tomate-frito", "nata", "pesto", "ajillo"], noFlavour: true,
    fixed: [["queso rallado", 20, "1 cucharada colmada"]], moments: ["comida", "post-entreno", "pre-entreno"], title: (c) => `Pasta ${c.ex.phrase} con ${c.p.t}`,
    assemble: () => ["Mezcla la pasta escurrida con la salsa y la proteína.", "Termina con el queso rallado."] },
  "ensalada-pasta": { carb: "pasta", proteins: ["atun", "pollo-asado", "huevo-cocido", "york", "pavo-lonchas", "pollo"], extras: ["maiz", "aguacate", "mayo", null], cold: true,
    fixed: [["tomate", 100, "1 tomate"], ["lechuga", 50, "2 puñados"], ["aceite de oliva", 10, "1 cucharada"]], moments: ["comida", "cena"], title: (c) => `Ensalada de pasta con ${c.p.t}${c.ex ? ` ${c.ex.phrase.replace(/^con /, "y ")}` : ""}`,
    assemble: () => ["Enfría la pasta bajo el grifo.", "Mezcla todo en un bol y aliña con el aceite y sal."] },
  "ensalada-patata": { carb: "patata", sideMethod: "microwave", proteins: ["atun", "huevo-cocido", "pollo-asado", "gambas", "salmon-ahumado"], extras: ["mayo", "maiz", null], cold: true,
    fixed: [["tomate", 100, "1 tomate"], ["aceite de oliva", 10, "1 cucharada"]], moments: ["comida", "cena"], title: (c) => `Ensalada de patata con ${c.p.t}${c.ex ? ` ${c.ex.phrase.replace(/^con /, "y ")}` : ""}`,
    assemble: () => ["Pela y trocea la patata cuando esté templada.", "Mezcla todo en un bol y aliña con el aceite y sal."] },
  "patata-rellena": { carb: "patata", sideMethod: "microwave", proteins: ["atun", "york", "pollo-asado", "picada", "bacon", "pavo-lonchas"], extras: [null, "maiz", "cebolla", "yogur-salsa"],
    fixed: [["queso rallado", 30, "1 puñado"]], moments: ["cena", "comida", "post-entreno"], title: (c) => `Patata rellena de ${c.p.t} y queso${plus(c)}`,
    assemble: () => ["Abre la patata por la mitad y aplasta un poco la pulpa con un tenedor.", "Rellena, cubre con el queso y funde 1 minuto más al microondas."], extraMin: 2 },
  "tortilla-francesa": { carb: "barra", proteins: ["tortilla"], extras: ["york-queso", "queso", "atun", "serrano", "champinones", "gambas", "york"],
    moments: ["cena", "desayuno", "post-entreno", "media-mañana"], title: (c) => `Tortilla francesa ${c.ex.phrase} y pan`, assemble: () => ["Dobla la tortilla con el relleno dentro.", "Sírvela con el pan."] },
  revuelto: { carb: "rebanadas", proteins: ["revueltos"], extras: ["serrano", "champinones", "gambas", "york", "chorizo", "bacon", "queso-rallado"],
    moments: ["cena", "desayuno", "post-entreno", "media-mañana"], title: (c) => `Revuelto ${c.ex.phrase} y pan tostado`, assemble: () => ["Tuesta el pan.", "Sirve el revuelto sobre el pan o al lado."], extraMin: 2 },
  "huevos-rotos": { carb: "patata", proteins: ["huevos-plancha"], extras: ["serrano", "chorizo", "bacon", "gambas", "york"],
    moments: ["cena", "comida", "post-entreno"], title: (c) => `Huevos rotos ${c.ex.phrase}`, assemble: () => ["Pon los huevos sobre las patatas y rómpelos con el tenedor."] },
  "pizza-tortita": { carb: "tortita", proteins: ["york", "atun", "pollo-asado", "bacon", "serrano", "pavo-lonchas", "chorizo"], extras: [null, "champinones", "cebolla", "maiz", "huevo"], noFlavour: true, bake: true,
    fixed: [["tomate frito", 40, "2 cucharadas"], ["queso rallado", 40, "1 puñado generoso"], ["orégano", 1, "una pizca"]], moments: ["cena", "merienda"], title: (c) => `Pizza de tortilla de trigo con ${c.p.t}${c.ex ? ` ${c.ex.phrase.replace(/^con /, "y ")}` : ""}`,
    assemble: () => ["Extiende el tomate sobre las tortillas, reparte el queso, la proteína y el orégano.", "Horno a 200 °C 8-10 min, o freidora a 180 °C 5-7 min, hasta que el borde cruja."], extraMin: 9 },
  "garbanzos-salteados": { carb: null, proteins: ["garbanzos"], extras: ["chorizo", "huevo", "gambas", "atun", "serrano", "tomate-frito"],
    moments: ["comida", "cena"], title: (c) => `Garbanzos salteados ${c.fl && c.fl !== FLAVOURS.plancha ? `${c.fl.phrase} ` : ""}${c.ex.phrase}`, assemble: () => ["Sirve caliente."] },
  "bol-yogur": { carb: "avena", sweet: true, proteins: ["yogur-griego", "skyr", "queso-batido", "yogur-soja"], extras: ["platano", "fresas", "miel", "cacahuete", "chocolate", "nueces"],
    moments: ["desayuno", "merienda", "pre-entreno", "snack", "post-entreno"], title: (c) => `Bol de ${c.p.t} con avena ${c.ex.phrase.replace(/^con /, "y ")}`, assemble: () => ["Pon la base en un bol y añade la avena.", "Termina con el resto por encima."] },
  "bol-granola": { carb: "granola", sweet: true, proteins: ["yogur-griego", "skyr", "queso-batido", "yogur-soja"], extras: ["platano", "fresas", "miel", "chocolate"],
    moments: ["desayuno", "merienda", "snack"], title: (c) => `Bol de ${c.p.t} con granola ${c.ex.phrase.replace(/^con /, "y ")}`, assemble: () => ["Pon la base en un bol.", "Añade la granola justo antes de comer para que cruja."] },
  "bol-cereales": { carb: "cereales", sweet: true, proteins: ["skyr", "queso-batido", "yogur-griego", "leche"], extras: ["platano", "fresas", "miel", "chocolate"],
    moments: ["desayuno", "pre-entreno", "merienda", "snack"], title: (c) => `Bol de ${c.p.t} con cereales ${c.ex.phrase.replace(/^con /, "y ")}`, assemble: () => ["Pon la base en un bol.", "Añade los cereales y el resto por encima."] },
  batido: { carb: "avena", sweet: true, proteins: ["whey", "skyr", "queso-batido", "yogur-griego"], extras: ["cacahuete", "cacao", "miel", "fresas", null],
    fixed: [["leche semidesnatada", 300, "1 vaso grande"], ["plátano", 100, "1 plátano pequeño"]], moments: ["desayuno", "pre-entreno", "post-entreno", "merienda", "media-mañana"],
    title: (c) => `Batido de plátano y avena con ${c.p.t}${c.ex ? ` ${c.ex.phrase.replace(/^con /, "y ")}` : ""}`, assemble: () => ["Pon todo en la batidora.", "Tritura 30-40 s hasta que quede fino. Si queda espeso, añade un poco de agua."] },
  gachas: { carb: "avena", sweet: true, proteins: ["whey", "queso-batido", "skyr", "yogur-griego"], extras: ["platano", "fresas", "miel", "cacahuete", "chocolate", "nueces", "cacao"], hot: true,
    fixed: [["leche semidesnatada", 250, "1 vaso"]], moments: ["desayuno", "pre-entreno", "merienda"], title: (c) => `Gachas de avena con ${c.p.t} ${c.ex.phrase.replace(/^con /, "y ")}`,
    assemble: () => ["Calienta la avena con la leche: microondas 2-3 min removiendo a mitad, o cazo 5 min a fuego medio.", "Fuera del fuego, mezcla la base de proteína y termina con el resto por encima."], extraMin: 5 },
};

const DEFAULT_TARGET = {
  desayuno: [500, 25], "media-mañana": [450, 25], "pre-entreno": [400, 15], "post-entreno": [650, 40], comida: [750, 40], merienda: [350, 20], cena: [650, 40], snack: [250, 15],
};
const ALLERGEN_OF = { gluten: "gluten", huevo: "huevo", lacteo: "lácteos", pescado: "pescado", marisco: "marisco", moluscos: "moluscos", soja: "soja", "frutos secos": "frutos secos", cacahuete: "cacahuete", sesamo: "sésamo", mostaza: "mostaza" };

function methodsFor(format, p, side) {
  const cooks = Object.keys(p.cook);
  if (format.bake) return ["oven", "airfryer"];
  return cooks.filter((m) => m !== "none").length ? cooks.filter((m) => m !== "none") : [side ? sideMethodOf(format, side, null) : format.hot ? "microwave" : "none"];
}

function sideMethodOf(format, side, method) {
  const options = SIDE_COOK[side];
  if (format.sideMethod) return format.sideMethod;
  if (method && options[method]) return method;
  return Object.keys(options)[0];
}

export function specs() {
  const out = [];
  for (const [fid, f] of Object.entries(FORMATS)) {
    const carb = f.carb ? CARBS[f.carb] : null;
    for (const pid of f.proteins) {
      const p = PROTEINS[pid];
      const flavours = f.noFlavour || f.sweet || f.cold || !p.flav.length ? [null] : p.flav;
      for (const method of methodsFor(f, p, carb?.side)) {
        for (const flid of flavours) {
          for (const exid of f.extras) {
            if (exid && PROTEINS[exid] && exid === pid) continue;
            if (exid && EXTRAS[exid].ing.some(([item]) => foodOf(item) === foodOf(p.item))) continue;
            out.push({ id: ["gen", fid, pid, flid ?? "x", exid ?? "x", method].join(":"), fid, pid, flid, exid, method });
          }
        }
      }
    }
  }
  return out;
}

export function describe(spec) {
  const f = FORMATS[spec.fid], p = PROTEINS[spec.pid];
  if (!f || !p) return null;
  const fl = spec.flid ? FLAVOURS[spec.flid] : null;
  const ex = spec.exid ? EXTRAS[spec.exid] : null;
  const carb = f.carb ? CARBS[f.carb] : null;
  const sideMethod = carb?.side ? sideMethodOf(f, carb.side, spec.method) : null;
  const cook = p.cook[spec.method] ?? p.cook.none ?? Object.values(p.cook)[0];
  const sideCook = sideMethod ? SIDE_COOK[carb.side][sideMethod] : null;
  const methods = [...new Set([p.cook[spec.method] ? spec.method : null, f.bake ? spec.method : null, sideMethod, f.hot ? "microwave" : null].filter((m) => m && m !== "none"))];
  const items = [p.item, carb?.item, ...(f.fixed ?? []).map((x) => x[0]), ...(ex?.ing ?? []).map((x) => x[0]), ...(fl?.ing ?? []).map((x) => x[0])].filter(Boolean);
  const minutes = 5 + Math.max(cook[1], sideCook?.[1] ?? 0) + (f.extraMin ?? 0);
  return { f, p, fl, ex, carb, sideMethod, cook, sideCook, methods: methods.length ? methods : ["none"], items, minutes, title: f.title({ p, fl, ex }), main: [p.main, carb?.main].filter(Boolean) };
}

const clampStep = (g, part) => Math.min(part.max, Math.max(part.min, Math.round(g / part.step) * part.step));

export function build(spec, targets = {}) {
  const d = describe(spec);
  if (!d) return null;
  const { f, p, fl, ex, carb } = d;
  const moment = targets.moment && f.moments.includes(targets.moment) ? targets.moment : f.moments[0];
  const [defKcal, defProtein] = DEFAULT_TARGET[moment];
  const kcalTarget = Number(targets.kcal) || defKcal;
  const proteinTarget = Number(targets.protein) || defProtein;

  const cooked = Boolean(p.cook[spec.method]) && spec.method !== "none" && spec.method !== "pot" && !p.noOil;
  const fixed = [
    ...(f.fixed ?? []),
    ...(ex?.ing ?? []),
    ...(fl?.ing ?? []),
    ...(cooked && !f.fixed?.some((x) => x[0].startsWith("aceite")) ? [["aceite de oliva", 5, "1 cucharadita"]] : []),
    ...(d.sideMethod && ["airfryer", "oven", "pan"].includes(d.sideMethod) ? [["aceite de oliva para las patatas", 5, "1 cucharadita"]] : []),
  ];
  const sum = (rows) => rows.reduce((acc, [item, g]) => { const n = nutritionOf(item, g) ?? { kcal: 0, protein: 0, carbs: 0, fat: 0 }; for (const k in acc) acc[k] += n[k]; return acc; }, { kcal: 0, protein: 0, carbs: 0, fat: 0 });
  const base = sum(fixed);
  const pn = nutritionOf(p.item, 1), cn = carb ? nutritionOf(carb.item, 1) : null;

  let pg, cg = 0;
  if (carb) {
    const det = pn.protein * cn.kcal - cn.protein * pn.kcal;
    const b1 = proteinTarget - base.protein, b2 = kcalTarget - base.kcal;
    pg = clampStep(Math.abs(det) > 1e-9 ? (b1 * cn.kcal - cn.protein * b2) / det : p.min, p);
    cg = clampStep((b2 - pg * pn.kcal) / cn.kcal, carb);
    const got = pg * pn.kcal + cg * cn.kcal + base.kcal;
    if (got > kcalTarget * 1.08 || got < kcalTarget * 0.92) pg = clampStep(Math.max((b2 - cg * cn.kcal) / pn.kcal, b1 / pn.protein * 0.85), p);
  } else {
    pg = clampStep(Math.max((proteinTarget - base.protein) / pn.protein, (kcalTarget - base.kcal) / pn.kcal), p);
  }

  const rows = [[p.item, pg, house(pg, p.u)], ...(carb ? [[carb.item, cg, house(cg, carb.u)]] : []), ...fixed];
  const perServing = roundMacros(sum(rows));
  const optional = new Set([...(ex?.ing ?? []).map((x) => x[0]), ...(fl?.ing ?? []).map((x) => x[0])]);
  const ingredients = rows.map(([item, g, household]) => ({ item, g, household, ...(optional.has(item) ? { optional: true } : {}) }));

  const steps = [];
  if (d.sideCook) steps.push(`${cap(carb.item)}: ${d.sideCook[0]}.`);
  if (fl && !fl.wet) steps.push(`Mezcla ${article(p)} con ${fl.mix}${cooked ? " y el aceite" : ""}.`);
  else if (cooked) steps.push(`Mezcla ${article(p)} con sal y el aceite.`);
  if (d.cook[0]) steps.push(`${cap(p.item)}: ${d.cook[0]}.`);
  if (fl?.wet) steps.push(`Cuando falten 2 minutos, añade ${fl.mix} y remueve para que glasee sin quemarse.`);
  if (ex && !f.sweet) steps.push(ex.how);
  steps.push(...f.assemble(d));
  if (ex && f.sweet && spec.fid.startsWith("bol")) steps.push(ex.how);

  const groups = new Set(ingredients.flatMap((i) => foodOf(i.item)?.groups ?? []));
  const allergens = [...groups].map((g) => ALLERGEN_OF[g]).filter(Boolean);
  const tags = [...new Set([perServing.protein >= 30 ? "alta en proteína" : null, d.minutes <= 15 ? "rápida" : null, perServing.kcal >= 800 ? "alta en calorías" : null, perServing.kcal <= 400 ? "ligera" : null, ...f.moments.filter((m) => ["desayuno", "merienda", "cena", "comida", "snack", "post-entreno", "pre-entreno"].includes(m))].filter(Boolean))];
  return {
    id: spec.id, title: d.title, generated: true, source: { creator: "coach", platform: "generated", url: null },
    cuisine: "casera", methods: d.methods, coating: null, main: d.main, ingredients, steps,
    doneness: p.done ?? "Listo cuando esté montado; no necesita cocción.", minutes: d.minutes, servings: 1, perServing,
    tags, allergens, flavour: fl ? `${p.t} ${fl.phrase}` : d.title.toLowerCase(), moments: f.moments,
    targets: { moment, kcal: kcalTarget, protein: proteinTarget },
    fit: { kcal: perServing.kcal - kcalTarget, protein: perServing.protein - proteinTarget },
  };
}

const ARTICLES = { pechuga: "la", contramuslos: "los", cinta: "la", pinchos: "los", ternera: "la", carne: "la", hamburguesas: "las", salchichas: "las", filetes: "los", gambas: "las", garbanzos: "los", huevos: "los", proteína: "la", leche: "la" };
const article = (p) => `${ARTICLES[p.item.split(" ")[0]] ?? "el"} ${p.item}`;

export function parseId(id) {
  const [tag, fid, pid, flid, exid, method] = String(id).split(":");
  if (tag !== "gen" || !FORMATS[fid] || !PROTEINS[pid]) return null;
  return { id, fid, pid, flid: flid === "x" ? null : flid, exid: exid === "x" ? null : exid, method };
}

export const formatIds = () => Object.keys(FORMATS);
export const formatMoments = (fid) => FORMATS[fid]?.moments ?? [];
export const normFormat = (s) => formatIds().find((f) => norm(f) === norm(s) || norm(f).replace(/-/g, " ") === norm(s)) ?? null;
