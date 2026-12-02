import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SKILL_DIR } from "./common.mjs";
import { norm } from "./exercises.mjs";

export const stem = (s) => norm(s).replace(/[^a-z0-9ñ ]/g, " ").split(" ").filter(Boolean).map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w)).join(" ");

const FOODS = JSON.parse(readFileSync(join(SKILL_DIR, "scripts", "foods.json"), "utf8")).map((f) => ({
  name: f.a[0],
  aliases: f.a.map(stem),
  per100: { kcal: f.n[0], protein: f.n[1], carbs: f.n[2], fat: f.n[3] },
  groups: f.g ?? [],
}));

const INDEX = FOODS.flatMap((f) => f.aliases.map((alias) => ({ alias, f }))).sort((a, b) => b.alias.length - a.alias.length);
const contains = (text, alias) => (` ${text} `).includes(` ${alias} `);

export function foodOf(item) {
  const text = stem(item);
  return INDEX.find(({ alias }) => contains(text, alias))?.f ?? null;
}

export function nutritionOf(item, grams) {
  const f = foodOf(item);
  if (!f) return null;
  const k = grams / 100;
  return { kcal: f.per100.kcal * k, protein: f.per100.protein * k, carbs: f.per100.carbs * k, fat: f.per100.fat * k };
}

const GROUP_WORDS = {
  verdura: ["verdura", "verduras", "vegetales", "hortalizas", "vegetables"],
  fruta: ["fruta", "frutas", "fruit"],
  carne: ["carne", "carnes", "meat"],
  cerdo: ["cerdo", "pork"],
  ternera: ["ternera", "vacuno", "beef"],
  ave: ["ave", "aves"],
  pescado: ["pescado", "pescados", "fish"],
  marisco: ["marisco", "mariscos", "seafood", "shellfish"],
  moluscos: ["molusco", "moluscos"],
  lacteo: ["lacteo", "lacteos", "dairy", "lactosa"],
  huevo: ["huevo", "huevos", "egg", "eggs"],
  legumbre: ["legumbre", "legumbres", "legumes"],
  "frutos secos": ["frutos secos", "nuts"],
  cacahuete: ["cacahuete", "cacahuetes", "peanut", "peanuts"],
  soja: ["soja", "soy"],
  gluten: ["gluten"],
  sesamo: ["sesamo", "sesame"],
  mostaza: ["mostaza", "mustard"],
  alcohol: ["alcohol"],
  citrico: ["citricos", "citrico"],
};
const SOFT_GROUPS = new Set(["verdura", "fruta", "citrico"]);

export function groupOf(term) {
  const t = norm(term);
  return Object.entries(GROUP_WORDS).find(([, words]) => words.includes(t))?.[0] ?? null;
}

export const isSoftGroup = (group) => SOFT_GROUPS.has(group);

export function matcher(term) {
  const group = groupOf(term);
  const t = stem(term);
  if (group) return (item) => (foodOf(item)?.groups ?? []).includes(group) || (!SOFT_GROUPS.has(group) && contains(stem(item), t));
  return (item) => contains(stem(item), t) || stem(item).includes(t);
}

const DIETS = {
  vegetarian: { names: ["vegetarian", "vegetariana", "vegetariano", "ovolactovegetariana"], ban: ["carne", "pescado", "marisco", "moluscos"], tag: "vegetariana", alsoTag: "vegana" },
  vegan: { names: ["vegan", "vegana", "vegano"], ban: ["carne", "pescado", "marisco", "moluscos", "huevo", "lacteo", "miel"], tag: "vegana" },
  pescatarian: { names: ["pescatarian", "pescetarian", "pescetariana", "pescatariana", "pescetariano"], ban: ["carne"] },
  halal: { names: ["halal"], ban: ["cerdo", "alcohol"] },
  kosher: { names: ["kosher"], ban: ["cerdo", "marisco", "moluscos"] },
  "gluten-free": { names: ["gluten-free", "gluten free", "sin gluten", "celiaco", "celiaca"], ban: ["gluten"], allergen: "gluten", tag: "sin gluten" },
  "lactose-free": { names: ["lactose-free", "lactose free", "sin lactosa", "dairy-free", "sin lacteos"], ban: ["lacteo"], allergen: "lacteos" },
};

export function dietOf(name) {
  if (!name || name === true) return null;
  const n = norm(name);
  const hit = Object.entries(DIETS).find(([, d]) => d.names.includes(n));
  return hit ? { id: hit[0], ...hit[1] } : null;
}

export function fitsDiet(recipe, diet) {
  if (!diet) return true;
  const tags = (recipe.tags ?? []).map(norm);
  if (diet.tag && (tags.includes(diet.tag) || (diet.alsoTag && tags.includes(diet.alsoTag)))) return true;
  if (diet.allergen && (recipe.allergens ?? []).map(norm).includes(norm(diet.allergen))) return false;
  const items = [...(recipe.main ?? []), ...(recipe.ingredients ?? []).map((i) => i.item)];
  return !items.some((item) => (foodOf(item)?.groups ?? []).some((g) => diet.ban.includes(g)));
}

export function estimate(recipe) {
  const total = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  const unknown = [];
  for (const ing of recipe.ingredients ?? []) {
    const n = nutritionOf(ing.item, ing.g ?? 0);
    if (!n) { unknown.push(ing.item); continue; }
    for (const k of Object.keys(total)) total[k] += n[k];
  }
  const servings = recipe.servings || 1;
  const perServing = Object.fromEntries(Object.entries(total).map(([k, v]) => [k, Math.round(v / servings)]));
  return { perServing, unknown };
}

export const roundMacros = (n) => ({ kcal: Math.round(n.kcal / 5) * 5, protein: Math.round(n.protein), carbs: Math.round(n.carbs), fat: Math.round(n.fat) });
