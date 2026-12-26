/** The one recommendation engine. Cravings, moods, the homepage, explore and Genie all rank through here. */
import { tagGroup, TRAITS } from "../domain/traits.js";
import type { Ctx } from "../domain/types.js";
import { cityDishes, viewDish, type DishRow, type DishView } from "./catalog.js";
import { travel } from "./eta.js";
import { checkDish, explain, restrictionsOf, type Restrictions } from "./guardian.js";
import { emptyCriteria, type Criteria } from "./interpret.js";
import { loadTaste, type Taste } from "./memory.js";

export interface Recommendation extends DishView { reason: string; score: number; matched: string[]; missing: string[] }
export interface RecommendResult {
  results: Recommendation[];
  /** Conditions that had to be loosened to find anything. Diet, allergens and budget are never loosened. */
  relaxed: string[];
  /** Relevant dishes the Dietary Guardian removed, with the reason. */
  skipped: { dish: string; reason: string }[];
  total_matches: number;
  notes: string[];
}
export interface RecommendOptions { limit?: number; exclude_ids?: string[]; include_closed?: boolean; prefer_different?: boolean; variety_seed?: number; late_night?: boolean; similar_to?: string; ignore_profile_budget?: boolean }

interface Item { row: DishRow; eta: number; tags: string[]; matched: string[]; missing: string[] }

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 1000) / 1000; };
/** Sharing a main ingredient or texture says far more about similarity than both being warm and savoury. */
const COMMON = new Set(["savoury", "warm", "lunch", "dinner", "breakfast", "filling"]);
const weight = (t: string) => (COMMON.has(t) ? 0.3 : tagGroup(t) === "ingredient" ? 3 : 1);
const sum = (tags: Iterable<string>) => [...tags].reduce((n, t) => n + weight(t), 0);
const has = (a?: unknown[]) => !!a && a.length > 0;

function passes(i: Item, c: Criteria, taste: Taste, opts: RecommendOptions): boolean {
  const { row } = i;
  if (!row.available || (!row.r_open && !opts.include_closed)) return false;
  if (opts.exclude_ids?.includes(row.id)) return false;
  if (opts.similar_to === row.base_name) return false;
  if (c.dishes.length && !c.dishes.includes(row.base_name)) return false;
  if (c.cuisines.length && !c.cuisines.includes(row.r_cuisine)) return false;
  if (c.exclude_cuisines.includes(row.r_cuisine)) return false;
  if (c.exclude.some((t) => i.tags.includes(t))) return false;
  if (c.restaurant && row.restaurant_id !== c.restaurant) return false;
  if (c.spice_min !== undefined && row.spice_level < c.spice_min) return false;
  if (c.spice_max !== undefined && row.spice_level > c.spice_max) return false;
  if (c.max_price && row.price > c.max_price) return false;
  if (c.max_total && row.price * (c.quantity ?? 1) > c.max_total) return false;
  if (c.max_eta && i.eta > c.max_eta) return false;
  if (c.max_prep && row.prep_minutes > c.max_prep) return false;
  // Explicit dislikes are left out, unless the person has just asked for that very thing.
  if (!c.dishes.length) for (const d of taste.dislikes) if (!c.want.includes(d) && !c.cuisines.includes(d) && (i.tags.includes(d) || d === row.r_cuisine || d === row.base_name)) return false;
  return true;
}

function score(i: Item, c: Criteria, taste: Taste, ctx: Ctx, opts: RecommendOptions): number {
  const { row } = i;
  let s = row.rating * 4 + row.r_rating * 1.5;
  if (c.want.length) s += (i.matched.length / c.want.length) * 60;
  if (opts.similar_to && TRAITS[opts.similar_to]) {
    const a = TRAITS[opts.similar_to].tags;
    s += (sum(a.filter((t) => i.tags.includes(t))) / sum(new Set([...a, ...i.tags]))) * 60;
  }
  if (c.spice_min !== undefined) s += row.spice_level * 1.5;
  else if (c.spice_max === undefined && ctx.user.spice_pref !== null) s -= Math.abs(row.spice_level - ctx.user.spice_pref) * 2;
  if (c.sort === "price") s -= row.price / 12;
  if (c.sort === "speed" || opts.late_night) s -= i.eta / 3;
  if (c.sort === "rating") s += row.rating * 6;
  s -= i.eta / 20;
  if (opts.late_night && row.r_hours.endsWith("02:00")) s += 8;

  if (taste.cuisines.has(row.r_cuisine)) s += 5;
  s += Math.min(6, i.tags.filter((t) => taste.categories.has(t)).length * 3);
  if (taste.favRestaurants.has(row.restaurant_id)) s += 4;
  const familiar = (taste.favBases.has(row.base_name) ? 5 : 0) + Math.min(5, (taste.orderedBases.get(row.base_name) ?? 0) * 1.5) + Math.min(3, taste.orderedCuisines.get(row.r_cuisine) ?? 0);
  s += opts.prefer_different ? -familiar * 6 : familiar;
  if (taste.liked.has(row.base_name)) s += 4;
  if (taste.disliked.has(row.base_name)) s -= 15;
  if (opts.variety_seed !== undefined) s += hash(row.id + opts.variety_seed) * 30;
  return s;
}

function reasonFor(i: Item, c: Criteria, taste: Taste, ctx: Ctx, rules: Restrictions, opts: RecommendOptions): string {
  const { row } = i;
  const asked: string[] = [];
  if (c.dishes.length) asked.push(row.base_name);
  asked.push(...i.matched);
  if (c.spice_min !== undefined) asked.push(`spicy (${row.spice_level}/5)`);
  if (c.spice_max !== undefined) asked.push(row.spice_level === 0 ? "no heat" : `mild (${row.spice_level}/5)`);
  if (c.cuisines.length) asked.push(`${row.r_cuisine} food`);
  if (rules.diet === "veg" || rules.diet === "eggetarian") asked.push(row.veg_type === "veg" ? "vegetarian" : "egg");
  if (rules.diet === "jain") asked.push("Jain-friendly");
  const list = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);
  let text = "";
  if (opts.similar_to) text = `Shares ${list(TRAITS[opts.similar_to].tags.filter((t) => i.tags.includes(t)).sort((x, y) => weight(y) - weight(x)).slice(0, 3)) || "a similar style"} with ${opts.similar_to}`;
  else if (c.dishes.length || c.want.length || c.cuisines.length || c.spice_min !== undefined || c.spice_max !== undefined) text = `You asked for ${list([...new Set(asked)].slice(0, 5))}`;
  const extra: string[] = [];
  const cap = c.max_total ?? c.max_price;
  if (cap) extra.push(`₹${row.price}${(c.quantity ?? 1) > 1 ? ` each, ₹${row.price * c.quantity!} for ${c.quantity}` : ""} fits your ₹${cap} budget`);
  if (c.max_eta) extra.push(`arrives in about ${i.eta} min`);
  if (opts.prefer_different && !taste.orderedBases.has(row.base_name) && taste.orderedBases.size) extra.push("you haven't ordered it before");
  else if (taste.favBases.has(row.base_name)) extra.push("it's one of your favourites");
  else if (taste.liked.has(row.base_name)) extra.push("you liked it before");
  else if ((taste.orderedBases.get(row.base_name) ?? 0) > 1) extra.push("you order it often");
  else if (taste.cuisines.has(row.r_cuisine)) extra.push(`${row.r_cuisine} is one of your favourite cuisines`);
  if (!text && !extra.length) extra.push(`rated ${row.rating.toFixed(1)}`, `ready in ${row.prep_minutes} min`);
  text = [text, ...extra].filter(Boolean).join("; ");
  if (i.missing.length && i.matched.length) text += `. Not usually ${list(i.missing.slice(0, 2))}`;
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}

/** At most one version of a dish and two dishes per restaurant, unless the person asked for that dish or place. */
function diversify(items: (Item & { s: number })[], c: Criteria, limit: number) {
  const base = new Map<string, number>(); const rest = new Map<string, number>(); const out: typeof items = [];
  const maxBase = c.dishes.length ? Math.max(1, Math.ceil(limit / c.dishes.length)) : 1;
  for (const pass of [0, 1]) for (const i of items) {
    if (out.length >= limit) return out;
    if (out.includes(i)) continue;
    const b = base.get(i.row.base_name) ?? 0; const r = rest.get(i.row.restaurant_id) ?? 0;
    if (pass === 0 && (b >= maxBase || (!c.restaurant && r >= (c.dishes.length ? 1 : 2)))) continue;
    if (pass === 1 && b >= maxBase + 1) continue;
    base.set(i.row.base_name, b + 1); rest.set(i.row.restaurant_id, r + 1); out.push(i);
  }
  return out;
}

export async function recommend(ctx: Ctx, criteria: Partial<Criteria>, opts: RecommendOptions = {}): Promise<RecommendResult> {
  const c: Criteria = { ...emptyCriteria(), ...criteria };
  // Restrictions said in this request tighten the profile. They never loosen it.
  const scoped: Ctx = { user: ctx.user, extra: { diet: c.diet ?? ctx.extra?.diet, allergens: [...(ctx.extra?.allergens ?? []), ...c.allergens] } };
  const rules = restrictionsOf(scoped);
  if (!c.max_total && !c.max_price && ctx.user.budget && !opts.ignore_profile_budget) c.max_total = ctx.user.budget;

  const [rows, taste] = await Promise.all([cityDishes(ctx.user.city), loadTaste(ctx.user.id)]);
  const all: Item[] = rows.map((row) => {
    const tags = TRAITS[row.base_name]?.tags ?? [];
    return { row, tags, eta: row.prep_minutes + travel(ctx.user, { lat: row.r_lat, lng: row.r_lng }).minutes, matched: c.want.filter((t) => tags.includes(t)), missing: c.want.filter((t) => !tags.includes(t)) };
  });

  // The Guardian runs before any ranking, so a blocked dish can never be scored back in.
  const safe: Item[] = []; const blocked: { i: Item; reason: string }[] = [];
  for (const i of all) {
    const v = checkDish(i.row, rules);
    if (v.allowed) safe.push(i); else blocked.push({ i, reason: explain(i.row.base_name, v) });
  }

  const relevant = (i: Item, k: Criteria) => passes(i, k, taste, opts) && (!k.want.length || i.matched.some((t) => k.want.includes(t)));
  let used = c; const relaxed: string[] = [];
  let pool = safe.filter((i) => relevant(i, used));
  // Loosen one thing at a time, least important first, and say so.
  const steps: [string, boolean, Partial<Criteria>][] = [
    [`within ${c.max_eta} minutes`, !!c.max_eta, { max_eta: undefined }],
    [c.dishes.length > 2 ? "that dish" : c.dishes.join(" or "), has(c.dishes), { dishes: [] }],
    [c.cuisines.join(" or ") + " restaurants", has(c.cuisines), { cuisines: [] }],
    ["that spice level", c.spice_min !== undefined || c.spice_max !== undefined, { spice_min: undefined, spice_max: undefined }],
    [c.want.join(", "), has(c.want), { want: [] }],
  ];
  if (!c.restaurant) for (const [label, applies, change] of steps) {
    if (pool.length) break;
    if (!applies) continue;
    used = { ...used, ...change }; relaxed.push(label);
    // Without the dish itself, stay close to it.
    if (change.dishes && !used.want.length) {
      const near = [...new Set(c.dishes.flatMap((d) => TRAITS[d]?.tags ?? []))].filter((t) => !["savoury", "warm", "lunch", "dinner", "filling"].includes(t));
      const close = safe.filter((i) => passes(i, used, taste, opts) && i.tags.some((t) => near.includes(t)));
      if (close.length) { pool = close; opts = { ...opts, similar_to: opts.similar_to ?? c.dishes[0] }; break; }
    }
    pool = safe.filter((i) => relevant(i, used));
  }

  const ranked = pool.map((i) => ({ ...i, s: score(i, used, taste, ctx, opts) })).sort((a, b) => b.s - a.s || a.row.id.localeCompare(b.row.id));
  const top = diversify(ranked, used, opts.limit ?? 6);
  const skipped = [...new Map(blocked.filter((b) => (c.dishes.length || c.want.length || c.cuisines.length) && relevant(b.i, c)).sort((a, b) => b.i.row.rating - a.i.row.rating).map((b) => [b.i.row.base_name, { dish: b.i.row.base_name, reason: b.reason }])).values()].slice(0, 4);
  return {
    results: top.map((i) => ({ ...viewDish(i.row, scoped), reason: reasonFor(i, used, taste, ctx, rules, opts), score: Math.round(i.s * 10) / 10, matched: i.matched, missing: i.missing })),
    relaxed, skipped, total_matches: pool.length, notes: c.notes,
  };
}
