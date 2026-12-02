import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { SKILL_DIR, paths, readJson, writeJson, loadProfile, isoDay, today, round, UserError } from "./common.mjs";
import { norm } from "./exercises.mjs";

import { foodOf, nutritionOf, matcher, groupOf, isSoftGroup, dietOf, fitsDiet, estimate, roundMacros } from "./foods.mjs";
import { specs, describe, build, parseId, formatIds, normFormat } from "./compose.mjs";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const METHODS = ["airfryer", "oven", "pan", "pot", "microwave", "none"];
const COATINGS = ["breaded", "battered"];
export const MOMENTS = ["desayuno", "media-mañana", "pre-entreno", "post-entreno", "comida", "merienda", "cena", "snack"];
const MOMENT_WORDS = {
  desayuno: ["desayuno", "breakfast"],
  "media-mañana": ["media-manana", "media manana", "almuerzo", "mid-morning", "antes de comer", "brunch"],
  "pre-entreno": ["pre-entreno", "pre entreno", "preentreno", "antes de entrenar", "pre-workout", "pre workout", "pre"],
  "post-entreno": ["post-entreno", "post entreno", "postentreno", "despues de entrenar", "post-workout", "post workout", "post"],
  comida: ["comida", "lunch", "mediodia", "taper"],
  merienda: ["merienda", "afternoon"],
  cena: ["cena", "dinner"],
  snack: ["snack", "picoteo", "tentempie", "aperitivo"],
};
const TAG_MOMENT = { desayuno: "desayuno", merienda: "merienda", cena: "cena", comida: "comida", snack: "snack", picoteo: "snack", aperitivo: "snack", "post-entreno": "post-entreno", "pre-entreno": "pre-entreno", taper: "comida", "meal prep": "comida", postre: "merienda", dulce: "merienda" };

export function momentOf(word) {
  if (!word || word === true) return null;
  const w = norm(word);
  return Object.entries(MOMENT_WORDS).find(([, words]) => words.includes(w))?.[0] ?? null;
}

export function momentsOf(r) {
  if (Array.isArray(r.moments) && r.moments.length) return r.moments;
  const ps = r.perServing ?? {};
  const out = new Set((r.tags ?? []).map((t) => TAG_MOMENT[norm(t)]).filter(Boolean));
  const sweet = out.has("desayuno") || out.has("merienda");
  if (!sweet && ps.protein >= 25 && ps.carbs >= 30) out.add("post-entreno");
  if (ps.carbs >= 35 && ps.fat <= 12 && ps.kcal <= 550) out.add("pre-entreno");
  if (!out.size || (out.size === 1 && (out.has("post-entreno") || out.has("pre-entreno")))) (ps.kcal >= 300 ? ["comida", "cena"] : ["snack"]).forEach((m) => out.add(m));
  return MOMENTS.filter((m) => out.has(m));
}

const BASE = JSON.parse(readFileSync(join(SKILL_DIR, "scripts", "recipes.json"), "utf8"));

export function catalog() {
  const custom = readJson(paths.customRecipes, {});
  const byId = Object.fromEntries(BASE.map((r) => [r.id, r]));
  for (const [id, r] of Object.entries(custom)) byId[id] = { ...r, id, custom: true };
  return Object.values(byId);
}

export async function cmdRecipes(args) {
  const sub = args._[0] ?? "find";
  if (sub === "find") return findRecipes(args);
  if (sub === "compose") return composeRecipes(args);
  if (sub === "adapt") return adaptRecipe(args);
  if (sub === "check") return checkRecipes(args);
  if (sub === "show") return showRecipe(args._[1], args);
  if (sub === "import") return importRecipes(args);
  if (sub === "add") return addRecipes(args);
  if (sub === "remove") return removeRecipe(args._[1]);
  if (sub === "list") {
    const all = catalog();
    const ids = BASE.map((r) => r.id);
    const invalid = [
      ...BASE.map((r) => ({ id: r.id, missing: validate(r) })).filter((x) => x.missing.length),
      ...ids.filter((id, i) => ids.indexOf(id) !== i).map((id) => ({ id, missing: ["unique id"] })),
    ];
    const moments = Object.fromEntries(MOMENTS.map((m) => [m, all.filter((r) => momentsOf(r).includes(m)).length]));
    return { base: BASE.length, custom: all.filter((r) => r.custom).length, combinations: specs().length, formats: formatIds(), moments, invalid, creators: countBy(all, (r) => r.source?.creator ?? "coach") };
  }
  throw new UserError("Usage: recipes <find|compose|adapt|show|check|import|add|remove|list>");
}

// What the profile and the flags rule out. Allergies and explicit excludes are strict; a dislike of a whole
// soft group (vegetables, fruit) only drops a recipe when the group is what the dish is made of, and
// otherwise lists the garnish to leave out.
function restrictions(args, profile) {
  const terms = (list, strict) => list.map((t) => ({ term: t, test: matcher(t), soft: !strict && isSoftGroup(groupOf(t)) }));
  return {
    rules: [
      ...terms((profile?.nutrition?.allergies ?? []).map(norm), true),
      ...terms(splitList(args.exclude), false),
      ...terms((profile?.nutrition?.dislikes ?? []).map(norm), false),
    ],
    allergies: (profile?.nutrition?.allergies ?? []).map(norm),
    diet: dietOf(args.diet) ?? dietOf(profile?.nutrition?.diet),
  };
}

function screen(r, { rules, allergies, diet }) {
  if (allergies.some((a) => (r.allergens ?? []).map(norm).includes(a) || (r.allergens ?? []).map(norm).includes(`${a}s`))) return null;
  if (!fitsDiet(r, diet)) return null;
  const remove = new Set();
  const total = (r.ingredients ?? []).reduce((s, i) => s + (i.g ?? 0), 0) || 1;
  for (const rule of rules) {
    const hits = (r.ingredients ?? []).filter((i) => rule.test(i.item));
    const inMain = (r.main ?? []).some((m) => rule.test(m)) || rule.test(r.title);
    if (!rule.soft) { if (hits.length || inMain) return null; continue; }
    if (inMain) return null;
    hits.forEach((i) => remove.add(i.item));
  }
  const removedG = (r.ingredients ?? []).filter((i) => remove.has(i.item)).reduce((s, i) => s + (i.g ?? 0), 0);
  if (removedG / total > 0.4) return null;
  return { remove: [...remove] };
}

const SORTS = {
  protein: (a, b) => b.perServing.protein - a.perServing.protein,
  kcal: (a, b) => a.perServing.kcal - b.perServing.kcal,
  "kcal-desc": (a, b) => b.perServing.kcal - a.perServing.kcal,
  minutes: (a, b) => a.minutes - b.minutes,
  density: (a, b) => b.perServing.protein / b.perServing.kcal - a.perServing.protein / a.perServing.kcal,
};

function macroFilter(args, ps, minutes) {
  if (args["max-kcal"] && ps.kcal > Number(args["max-kcal"])) return false;
  if (args["min-kcal"] && ps.kcal < Number(args["min-kcal"])) return false;
  if (args["min-protein"] && ps.protein < Number(args["min-protein"])) return false;
  if (args["min-carbs"] && ps.carbs < Number(args["min-carbs"])) return false;
  if (args["max-carbs"] && ps.carbs > Number(args["max-carbs"])) return false;
  if (args["max-fat"] && ps.fat > Number(args["max-fat"])) return false;
  if (args["max-minutes"] && minutes > Number(args["max-minutes"])) return false;
  return true;
}

const splitList = (v) => (v && v !== true ? String(v).split(",").map((s) => norm(s)).filter(Boolean) : []);
const countBy = (xs, f) => xs.reduce((acc, x) => ({ ...acc, [f(x)]: (acc[f(x)] ?? 0) + 1 }), {});
const words = (r) => [r.title, ...(r.main ?? []), ...(r.ingredients ?? []).map((i) => i.item)].map(norm);
const mentions = (r, term) => words(r).some((w) => w.includes(term));

function recentTitles(n = 20) {
  const file = join(paths.home, "recipes.md");
  if (!existsSync(file)) return [];
  return [...readFileSync(file, "utf8").matchAll(/^## \S+ · (.+)$/gm)].map((m) => norm(m[1])).slice(-n);
}

function hash(s) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

function findRecipes(args) {
  const profile = loadProfile();
  const have = splitList(args.with);
  const limits = restrictions(args, profile);
  const methods = splitList(args.method);
  const tags = splitList(args.tag);
  const q = splitList(args.q);
  const limit = Number(args.limit ?? 8);
  const recent = new Set(recentTitles());
  const seed = `${isoDay(today())}|${args.seed ?? ""}`;
  const moment = momentOf(args.moment);
  if (args.moment && !moment) throw new UserError(`Unknown moment "${args.moment}". Use one of: ${MOMENTS.join(", ")}`);
  const sort = args.sort && args.sort !== true ? SORTS[norm(args.sort)] : null;
  if (args.sort && !sort) throw new UserError(`Unknown sort "${args.sort}". Use one of: ${Object.keys(SORTS).join(", ")}`);

  const scored = [];
  for (const r of catalog()) {
    const ps = r.perServing ?? {};
    if (methods.length && !(r.methods ?? []).some((m) => methods.includes(norm(m)))) continue;
    if (!macroFilter(args, ps, r.minutes)) continue;
    if (moment && !momentsOf(r).includes(moment)) continue;
    if (args.coating && args.coating !== true && norm(r.coating ?? "none") !== norm(args.coating)) continue;
    if (tags.length && !tags.every((t) => (r.tags ?? []).map(norm).includes(t))) continue;
    if (q.length && !q.every((t) => mentions(r, t) || norm(r.cuisine ?? "").includes(t) || norm(r.flavour ?? "").includes(t))) continue;
    const ok = screen(r, limits);
    if (!ok) continue;
    if (recent.has(norm(r.title))) continue;
    const mainHits = (r.main ?? []).filter((m) => have.some((h) => norm(m).includes(h) || h.includes(norm(m)))).length;
    const missingMain = (r.main ?? []).length - mainHits;
    if (have.length && args.strict && missingMain > 0) continue;
    const score = have.length ? mainHits * 10 - missingMain * 4 : 0;
    scored.push({ r, score, tie: hash(seed + r.id), missingMain, remove: ok.remove });
  }
  scored.sort((a, b) => b.score - a.score || (sort ? sort(a.r, b.r) : 0) || a.tie - b.tie);

  const picked = [];
  const usedMain = new Map();
  for (const s of scored) {
    if (picked.length >= limit) break;
    const key = norm(s.r.main?.[0] ?? s.r.id);
    if ((usedMain.get(key) ?? 0) >= Math.max(2, Math.ceil(limit / 3))) continue;
    usedMain.set(key, (usedMain.get(key) ?? 0) + 1);
    picked.push(s);
  }
  return {
    matches: scored.length,
    shown: picked.length,
    recipes: picked.map(({ r, missingMain, remove }) => ({
      id: r.id, title: r.title, methods: r.methods, coating: r.coating ?? null, minutes: r.minutes, servings: r.servings,
      perServing: r.perServing, main: r.main, tags: r.tags, moments: momentsOf(r), flavour: r.flavour, creator: r.source?.creator ?? null,
      ...(have.length ? { missingMain } : {}),
      ...(remove.length ? { remove, adapt: `recipes adapt ${r.id} --without "${remove.join(",")}"` } : {}),
    })),
    ...(scored.length < limit ? { more: "recipes compose with the same filters builds new recipes on demand" } : {}),
  };
}

function showRecipe(id, args = {}) {
  if (!id) throw new UserError("Usage: recipes show <id>");
  const spec = parseId(id);
  if (spec) return build(spec, { kcal: args.kcal, protein: args.protein, moment: momentOf(args.moment) });
  const r = catalog().find((x) => x.id === id) ?? catalog().find((x) => norm(x.title) === norm(id));
  if (!r) throw new UserError(`No recipe "${id}". Try: recipes find --q "${id}"`);
  return { ...r, moments: momentsOf(r) };
}

// New recipes on demand: every combination of format, protein, seasoning, extra and method that fits the
// filters, with the grams solved for the calorie and protein target of the meal.
function composeRecipes(args) {
  const profile = loadProfile();
  const have = splitList(args.with);
  const limits = restrictions(args, profile);
  const methods = splitList(args.method);
  const q = splitList(args.q);
  const limit = Number(args.limit ?? 6);
  const recent = new Set(recentTitles());
  const seed = `${isoDay(today())}|${args.moment ?? ""}|${args.seed ?? ""}`;
  const moment = momentOf(args.moment);
  if (args.moment && !moment) throw new UserError(`Unknown moment "${args.moment}". Use one of: ${MOMENTS.join(", ")}`);
  const formats = splitList(args.format).map((f) => normFormat(f));
  if (formats.includes(null)) throw new UserError(`Unknown format. Use: ${formatIds().join(", ")}`);
  const wantsTarget = Boolean(args.kcal || args.protein);

  const scored = [];
  for (const spec of specs()) {
    if (formats.length && !formats.includes(spec.fid)) continue;
    const d = describe(spec);
    if (moment && !d.f.moments.includes(moment)) continue;
    if (methods.length && !d.methods.every((m) => methods.includes(m) || m === "none")) continue;
    if (args["max-minutes"] && d.minutes > Number(args["max-minutes"])) continue;
    if (recent.has(norm(d.title))) continue;
    if (q.length && !q.every((t) => norm(d.title).includes(t) || d.items.some((i) => norm(i).includes(t)))) continue;
    const mainHits = d.main.filter((m) => have.some((h) => norm(m).includes(h) || h.includes(norm(m)))).length;
    const missingMain = d.main.length - mainHits;
    if (have.length && args.strict && missingMain > 0) continue;
    if (!screen({ title: d.title, main: d.main, ingredients: d.items.map((item) => ({ item, g: 1 })), allergens: [], tags: [] }, { ...limits, rules: limits.rules.map((r) => ({ ...r, soft: false })) })) continue;
    const r = build(spec, { kcal: args.kcal, protein: args.protein, moment });
    if (limits.allergies.some((a) => r.allergens.map(norm).some((x) => x === a || x === `${a}s`))) continue;
    if (!macroFilter(args, r.perServing, r.minutes)) continue;
    if (Math.abs(r.fit.kcal) > r.targets.kcal * (wantsTarget ? 0.12 : 0.18) || r.fit.protein < (wantsTarget ? -6 : -8) || r.fit.protein > Math.max(15, r.targets.protein * 0.4)) continue;
    scored.push({ r, spec, score: have.length ? mainHits * 10 - missingMain * 4 : 0, tie: hash(seed + spec.id), missingMain });
  }
  scored.sort((a, b) => b.score - a.score || a.tie - b.tie);

  const picked = [];
  const used = new Map();
  const cap = Math.max(1, Math.ceil(limit / 3));
  const full = (k) => (used.get(k) ?? 0) >= cap;
  for (const s of scored) {
    if (picked.length >= limit) break;
    const keys = [`f:${s.spec.fid}`, `p:${s.spec.pid}`, `s:${s.spec.flid ?? "-"}:${s.spec.pid}`];
    if (formats.length !== 1 && full(keys[0])) continue;
    if (full(keys[1]) && !(have.length && s.missingMain === 0)) continue;
    keys.forEach((k) => used.set(k, (used.get(k) ?? 0) + 1));
    picked.push(s);
  }
  return {
    matches: scored.length,
    shown: picked.length,
    recipes: picked.map(({ r, missingMain }) => ({
      id: r.id, title: r.title, generated: true, methods: r.methods, minutes: r.minutes, servings: 1, perServing: r.perServing,
      main: r.main, moments: r.moments, targets: r.targets, fit: r.fit, ...(have.length ? { missingMain } : {}),
    })),
    next: "recipes show <id> [--kcal N] [--protein N] gives the full recipe with the grams solved for that target",
  };
}

// One catalogue or generated recipe, changed to fit: leave ingredients out, swap them, hit a calorie or
// protein target, or change the number of servings. Nutrition moves with every change.
function adaptRecipe(args) {
  const id = args._[1];
  if (!id) throw new UserError('Usage: recipes adapt <id> [--without "a,b"] [--swap "a=b"] [--protein N] [--kcal N] [--servings N]');
  const base = showRecipe(id, args);
  const r = structuredClone(base);
  const total = Object.fromEntries(["kcal", "protein", "carbs", "fat"].map((k) => [k, r.perServing[k] * r.servings]));
  const move = (n, sign) => { for (const k in total) total[k] = Math.max(0, total[k] + sign * n[k]); };
  const changes = [], estimateYourself = [];

  for (const term of splitList(args.without)) {
    const test = matcher(term);
    const hits = r.ingredients.filter((i) => test(i.item));
    if (!hits.length) { changes.push({ op: "not_found", term }); continue; }
    for (const ing of hits) {
      const n = nutritionOf(ing.item, ing.g);
      if (n) move(n, -1); else estimateYourself.push(ing.item);
      changes.push({ op: "removed", item: ing.item, g: ing.g, kcal: n ? Math.round(n.kcal) : null });
    }
    r.ingredients = r.ingredients.filter((i) => !hits.includes(i));
    r.main = (r.main ?? []).filter((m) => !test(m));
  }

  for (const pair of String(args.swap && args.swap !== true ? args.swap : "").split(",").map((s) => s.trim()).filter(Boolean)) {
    const [from, toRaw] = pair.split("=").map((s) => s.trim());
    if (!from || !toRaw) throw new UserError('Usage: --swap "arroz=pan" or --swap "arroz=pan:120" (grams of the new ingredient)');
    const [to, grams] = toRaw.split(":");
    const test = matcher(from);
    const ing = r.ingredients.find((i) => test(i.item));
    if (!ing) { changes.push({ op: "not_found", term: from }); continue; }
    const before = nutritionOf(ing.item, ing.g), newFood = foodOf(to);
    let g = Number(grams) || ing.g;
    if (!grams && before && newFood && newFood.per100.kcal > 0 && before.kcal > 0) g = Math.max(5, Math.round((before.kcal / newFood.per100.kcal) * 100 / 5) * 5);
    const after = nutritionOf(to, g);
    if (before) move(before, -1); else estimateYourself.push(ing.item);
    if (after) move(after, 1); else estimateYourself.push(to);
    changes.push({ op: "swapped", from: ing.item, fromG: ing.g, to, toG: g, sameCalories: !grams && Boolean(before && after) });
    r.main = (r.main ?? []).map((m) => (test(m) ? to : m));
    Object.assign(ing, { item: to, g, household: `${g} g` });
    delete ing.optional;
  }

  const perServing = () => Object.fromEntries(Object.entries(total).map(([k, v]) => [k, v / r.servings]));
  if (args.protein && args.protein !== true) {
    const need = (Number(args.protein) - perServing().protein) * r.servings;
    const best = r.ingredients.map((i) => ({ i, n: nutritionOf(i.item, i.g) })).filter((x) => x.n && x.n.protein > 0).sort((a, b) => b.n.protein - a.n.protein)[0];
    if (need > 0.5 && best) {
      const add = Math.ceil((need / (best.n.protein / best.i.g)) / 10) * 10;
      move(nutritionOf(best.i.item, add), 1);
      changes.push({ op: "more_protein", item: best.i.item, fromG: best.i.g, toG: best.i.g + add });
      best.i.household = `${best.i.g + add} g`;
      best.i.g += add;
    }
  }
  let factor = 1;
  if (args.kcal && args.kcal !== true) {
    factor = Math.min(2.5, Math.max(0.4, Number(args.kcal) / perServing().kcal));
    for (const k in total) total[k] *= factor;
    changes.push({ op: "scaled_to_kcal", factor: round(factor, 2) });
  }
  if (args.servings && args.servings !== true) {
    const s = Number(args.servings);
    if (!(s > 0)) throw new UserError("--servings needs a number above 0");
    const f = s / r.servings;
    for (const k in total) total[k] *= f;
    factor *= f;
    changes.push({ op: "servings", from: r.servings, to: s });
    r.servings = s;
  }
  if (factor !== 1) r.ingredients = r.ingredients.map((i) => {
    const g = i.g * factor >= 20 ? Math.round((i.g * factor) / 5) * 5 : Math.max(1, Math.round(i.g * factor));
    return { ...i, g, household: !i.household || /^\d+ g$/.test(i.household) ? `${g} g` : `${i.household} x ${round(factor, 2)}` };
  });

  r.perServing = roundMacros(perServing());
  return {
    ...r, adapted: true, base: { id: base.id, title: base.title, servings: base.servings, perServing: base.perServing }, changes,
    ...(estimateYourself.length ? { estimateYourself, note: "No table value for these ingredients: correct the nutrition for them by hand." } : {}),
    reminder: "Rewrite the steps that mention removed or swapped ingredients, and recheck the allergens.",
  };
}

// Catalogue hygiene: every base recipe (or a file of new ones) validated and its stated nutrition compared
// with what the ingredient list adds up to.
function checkRecipes(args) {
  const list = args.file && args.file !== true ? [readJson(args.file, null)].flat().filter(Boolean) : BASE;
  const tolerance = Number(args.tolerance ?? 0.3);
  const invalid = [], offNutrition = [], unknown = {};
  for (const r of list) {
    const missing = validate(r);
    if (missing.length) { invalid.push({ id: r.id ?? null, missing }); continue; }
    const e = estimate(r);
    e.unknown.forEach((u) => (unknown[u] = (unknown[u] ?? 0) + 1));
    const ratio = e.perServing.kcal / Math.max(1, r.perServing.kcal);
    if (Math.abs(ratio - 1) > tolerance) offNutrition.push({ id: r.id, stated: r.perServing, estimated: e.perServing, ratio: round(ratio, 2), unknown: e.unknown });
  }
  return { recipes: list.length, invalid, offNutrition, unknownIngredients: unknown };
}

function validate(r) {
  const errors = [];
  if (!r.id || !/^[a-z0-9-]+$/.test(r.id)) errors.push("id (kebab-case)");
  if (!r.title) errors.push("title");
  if (!Array.isArray(r.methods) || !r.methods.length || r.methods.some((m) => !METHODS.includes(m))) errors.push(`methods (${METHODS.join("|")})`);
  if (r.coating != null && !COATINGS.includes(r.coating)) errors.push(`coating (${COATINGS.join("|")} or null)`);
  if (!Array.isArray(r.main) || !r.main.length) errors.push("main");
  if (!Array.isArray(r.ingredients) || !r.ingredients.length) errors.push("ingredients");
  if (!Array.isArray(r.steps) || !r.steps.length) errors.push("steps");
  if (!(r.servings > 0)) errors.push("servings");
  if (!(r.minutes > 0)) errors.push("minutes");
  const ps = r.perServing ?? {};
  if (!["kcal", "protein", "carbs", "fat"].every((k) => Number.isFinite(ps[k]))) errors.push("perServing {kcal, protein, carbs, fat}");
  if (r.moments != null && (!Array.isArray(r.moments) || !r.moments.length || r.moments.some((m) => !MOMENTS.includes(m)))) errors.push(`moments (${MOMENTS.join("|")})`);
  if (r.variations != null && (!Array.isArray(r.variations) || r.variations.some((v) => typeof v !== "string"))) errors.push("variations (list of short sentences)");
  return errors;
}

function addRecipes(args) {
  if (!args.file || args.file === true) throw new UserError("Usage: recipes add --file <recipe.json> (one recipe or an array)");
  const input = [readJson(args.file, null)].flat().filter(Boolean);
  const custom = readJson(paths.customRecipes, {});
  const saved = [], rejected = [];
  for (const r of input) {
    const errors = validate(r);
    if (errors.length) { rejected.push({ id: r.id ?? null, missing: errors }); continue; }
    const { custom: _, ...clean } = r;
    custom[r.id] = { ...clean, added: isoDay(today()) };
    saved.push(r.id);
  }
  if (saved.length) writeJson(paths.customRecipes, custom);
  return { saved, rejected, file: paths.customRecipes };
}

function removeRecipe(id) {
  const custom = readJson(paths.customRecipes, {});
  if (!custom[id]) throw new UserError(`"${id}" is not one of your saved recipes.`);
  delete custom[id];
  writeJson(paths.customRecipes, custom);
  return { removed: id };
}

async function importRecipes(args) {
  const urls = args.file && args.file !== true
    ? readFileSync(args.file, "utf8").split(/\r?\n/).map((s) => s.trim()).filter((s) => /^https?:\/\//.test(s))
    : args._.slice(1);
  if (!urls.length) throw new UserError("Usage: recipes import <url> [<url>...] | --file urls.txt");
  const known = new Set(catalog().map((r) => r.source?.url).filter(Boolean).map(canonicalUrl));
  const out = [];
  for (let i = 0; i < urls.length; i += 4) {
    out.push(...await Promise.all(urls.slice(i, i + 4).map(async (url) => {
      try {
        const page = await readPage(url);
        return { ...page, alreadyInCatalog: known.has(canonicalUrl(page.url)) };
      } catch (e) {
        return { url, error: e.message };
      }
    })));
  }
  return urls.length === 1 && !args.file ? out[0] : { pages: out.length, ok: out.filter((p) => !p.error).length, results: out };
}

const canonicalUrl = (u) => String(u).replace(/[?#].*$/, "").replace(/\/$/, "").toLowerCase();

async function fetchText(url) {
  const r = await fetch(url, { headers: { "user-agent": UA, "accept-language": "es-ES,es;q=0.9,en;q=0.8" }, signal: AbortSignal.timeout(20000), redirect: "follow" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return { text: await r.text(), finalUrl: r.url };
}

const decodeEntities = (s) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");

const meta = (html, prop) => {
  const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']`, "i"))
    ?? html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, "i"));
  return m ? decodeEntities(m[1]) : null;
};

export function vttToText(vtt) {
  const lines = vtt.split(/\r?\n/).map((l) => l.trim())
    .filter((l) => l && l !== "WEBVTT" && !/-->/.test(l) && !/^\d+$/.test(l) && !/^(NOTE|STYLE|Kind:|Language:)/.test(l))
    .map((l) => l.replace(/<[^>]+>/g, ""));
  return lines.filter((l, i) => l !== lines[i - 1]).join(" ").replace(/\s+/g, " ").trim();
}

function jsonLdRecipe(html) {
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>(.*?)<\/script>/gis)) {
    let data;
    try { data = JSON.parse(m[1]); } catch { continue; }
    const stack = [data].flat();
    while (stack.length) {
      const node = stack.shift();
      if (!node || typeof node !== "object") continue;
      const type = [node["@type"]].flat();
      if (type.includes("Recipe")) {
        const steps = [node.recipeInstructions].flat().filter(Boolean).flatMap((s) => (typeof s === "string" ? [s] : s.itemListElement ? s.itemListElement.map((x) => x.text) : [s.text])).filter(Boolean);
        return { name: node.name, ingredients: node.recipeIngredient ?? [], steps, yield: node.recipeYield ?? null, totalTime: node.totalTime ?? null, nutrition: node.nutrition ?? null };
      }
      if (node["@graph"]) stack.push(...node["@graph"]);
      if (Array.isArray(node)) stack.push(...node);
    }
  }
  return null;
}

export function parseTikTok(html) {
  const m = html.match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>(.*?)<\/script>/s);
  if (!m) return null;
  const item = JSON.parse(m[1])?.__DEFAULT_SCOPE__?.["webapp.video-detail"]?.itemInfo?.itemStruct;
  if (!item) return null;
  const subs = item.video?.subtitleInfos ?? [];
  const pick = subs.find((s) => /^(es|spa)/i.test(s.LanguageCodeName ?? "") && s.Format === "webvtt")
    ?? subs.find((s) => /^(es|spa)/i.test(s.LanguageCodeName ?? ""))
    ?? subs.find((s) => s.Format === "webvtt") ?? subs[0];
  return {
    platform: "tiktok",
    creator: item.author?.uniqueId ? `@${item.author.uniqueId}` : null,
    creatorName: item.author?.nickname ?? null,
    caption: item.desc ?? "",
    durationSec: item.video?.duration ?? null,
    subtitleUrl: pick?.Url ?? null,
    subtitleLanguage: pick?.LanguageCodeName ?? null,
    subtitleSource: pick?.Source ?? null,
  };
}

async function readPage(url) {
  const { text: html, finalUrl } = await fetchText(url);
  const tiktok = parseTikTok(html);
  if (tiktok) {
    const { subtitleUrl, ...rest } = tiktok;
    let transcript = null;
    if (subtitleUrl) {
      try { transcript = vttToText((await fetchText(subtitleUrl)).text); } catch { transcript = null; }
    }
    return { url: finalUrl, ...rest, transcript, hasRecipeText: hasRecipeText(rest.caption) || hasRecipeText(transcript ?? "") };
  }
  const recipe = jsonLdRecipe(html);
  const host = new URL(finalUrl).hostname.replace(/^www\./, "");
  const caption = meta(html, "og:description") ?? meta(html, "description") ?? "";
  const author = host.includes("instagram.com") ? (caption.match(/-\s*([\w.]+)\s+(?:on|en)\s/)?.[1] ?? finalUrl.match(/instagram\.com\/([\w.]+)\//)?.[1]) : null;
  return {
    url: finalUrl,
    platform: host.includes("instagram.com") ? "instagram" : "web",
    creator: author ? `@${author}` : host,
    title: meta(html, "og:title"),
    caption,
    transcript: null,
    recipe,
    hasRecipeText: Boolean(recipe) || hasRecipeText(caption),
    note: host.includes("instagram.com") && !caption ? "Instagram hid the post without login: ask the user to paste the caption or send screenshots." : undefined,
  };
}

function hasRecipeText(s) {
  const t = norm(s ?? "");
  const cues = ["ingrediente", "gramos", " g ", "cucharad", "minutos", "min ", "grados", "ºc", "°c", "horno", "airfryer", "freidora", "sartén", "sarten", "huevo", "harina", "ingredient", "tbsp", "cup"];
  return cues.filter((c) => t.includes(norm(c))).length >= 3;
}
