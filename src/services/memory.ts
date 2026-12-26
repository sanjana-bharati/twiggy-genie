/**
 * Personal Food Memory.
 *
 * Kept as separate kinds of information that never turn into each other:
 *   restrictions  diet and allergens on the profile. Changed only by the person.
 *   explicit      cuisines, categories, dislikes, favourites, likes. Chosen by the person.
 *   observed      worked out from real orders each time it is read, never stored as a preference.
 * Conversation context is a different table altogether.
 */
import { db } from "../db/index.js";
import { AppError, CUISINES, type Ctx } from "../domain/types.js";
import { ALL_TAGS, TRAITS } from "../domain/traits.js";
import { DISH_SELECT, getDishRow, getRestaurant, searchRestaurants, viewDish, type DishRow } from "./catalog.js";
import { listOrders, type OrderView } from "./commerce.js";

export type PrefKind = "cuisine" | "category" | "dislike";

export async function setPreference(userId: string, kind: PrefKind, value: string) {
  const v = value.trim();
  if (kind === "cuisine" && !(CUISINES as readonly string[]).includes(v)) throw new AppError("BAD_PREFERENCE", `"${v}" is not a cuisine on Twiggy Genie.`);
  if (kind === "category" && !ALL_TAGS.includes(v)) throw new AppError("BAD_PREFERENCE", `"${v}" is not a food category Genie knows.`);
  if (kind === "dislike" && !ALL_TAGS.includes(v) && !(CUISINES as readonly string[]).includes(v) && !TRAITS[v]) throw new AppError("BAD_PREFERENCE", `Genie can't match "${v}" to any food here yet.`);
  await db.query("INSERT INTO preferences (user_id, kind, value) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [userId, kind, v]);
}
export const removePreference = (userId: string, kind: PrefKind, value: string) => db.query("DELETE FROM preferences WHERE user_id=$1 AND kind=$2 AND value=$3", [userId, kind, value]);

export async function setFavourite(userId: string, type: "dish" | "restaurant", id: string, on: boolean) {
  if (!on) return void (await db.query("DELETE FROM favourites WHERE user_id=$1 AND item_type=$2 AND item_id=$3", [userId, type, id]));
  if (type === "dish") await getDishRow(id); else await getRestaurant(id);
  await db.query("INSERT INTO favourites (user_id, item_type, item_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [userId, type, id]);
}

export async function setFeedback(userId: string, dishId: string, liked: boolean | null) {
  await getDishRow(dishId);
  if (liked === null) await db.query("DELETE FROM feedback WHERE user_id=$1 AND dish_id=$2", [userId, dishId]);
  else await db.query("INSERT INTO feedback (user_id, dish_id, liked) VALUES ($1,$2,$3) ON CONFLICT (user_id, dish_id) DO UPDATE SET liked=$3, created_at=now()", [userId, dishId, liked]);
}

export async function recordSearch(userId: string, query: string, source: string) {
  const q = query.trim().slice(0, 200);
  if (!q) return;
  const [last] = await db.query<{ query: string }>("SELECT query FROM search_history WHERE user_id=$1 ORDER BY id DESC LIMIT 1", [userId]);
  if (last?.query !== q) await db.query("INSERT INTO search_history (user_id, query, source) VALUES ($1,$2,$3)", [userId, q, source]);
}
export const recordView = (userId: string, dishId: string) =>
  db.query("INSERT INTO dish_views (user_id, dish_id) VALUES ($1,$2) ON CONFLICT (user_id, dish_id) DO UPDATE SET viewed_at=now()", [userId, dishId]);
export async function clearHistory(userId: string) {
  await db.query("DELETE FROM search_history WHERE user_id=$1", [userId]);
  await db.query("DELETE FROM dish_views WHERE user_id=$1", [userId]);
}

const count = <T>(items: T[]) => [...items.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<T, number>())].sort((a, b) => b[1] - a[1]);
const median = (n: number[]) => { const s = [...n].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };

export interface Taste {
  cuisines: Set<string>; categories: Set<string>; dislikes: Set<string>; favDishes: Set<string>; favBases: Set<string>; favRestaurants: Set<string>;
  liked: Set<string>; disliked: Set<string>; orderedBases: Map<string, number>; orderedCuisines: Map<string, number>;
}

/** What the ranking engine needs. */
export async function loadTaste(userId: string): Promise<Taste> {
  const prefs = await db.query<{ kind: PrefKind; value: string }>("SELECT kind, value FROM preferences WHERE user_id=$1", [userId]);
  const favs = await db.query<{ item_type: string; item_id: string; base_name: string | null }>("SELECT f.item_type, f.item_id, d.base_name FROM favourites f LEFT JOIN dishes d ON f.item_type='dish' AND d.id=f.item_id WHERE f.user_id=$1", [userId]);
  const fb = await db.query<{ base_name: string; liked: boolean }>("SELECT d.base_name, f.liked FROM feedback f JOIN dishes d ON d.id=f.dish_id WHERE f.user_id=$1", [userId]);
  const ordered = await db.query<{ base_name: string; cuisine: string; n: number }>(
    `SELECT d.base_name, r.cuisine, COUNT(DISTINCT o.id)::int AS n FROM orders o CROSS JOIN LATERAL jsonb_array_elements(o.items) i
     JOIN dishes d ON d.id = i->>'dish_id' JOIN restaurants r ON r.id = d.restaurant_id WHERE o.user_id=$1 AND o.status <> 'CANCELLED' GROUP BY 1, 2`, [userId]);
  const pick = (k: PrefKind) => new Set(prefs.filter((p) => p.kind === k).map((p) => p.value));
  const orderedCuisines = new Map<string, number>();
  ordered.forEach((o) => orderedCuisines.set(o.cuisine, (orderedCuisines.get(o.cuisine) ?? 0) + o.n));
  return {
    cuisines: pick("cuisine"), categories: pick("category"), dislikes: pick("dislike"),
    favDishes: new Set(favs.filter((f) => f.item_type === "dish").map((f) => f.item_id)), favBases: new Set(favs.flatMap((f) => (f.base_name ? [f.base_name] : []))),
    favRestaurants: new Set(favs.filter((f) => f.item_type === "restaurant").map((f) => f.item_id)),
    liked: new Set(fb.filter((f) => f.liked).map((f) => f.base_name)), disliked: new Set(fb.filter((f) => !f.liked).map((f) => f.base_name)),
    orderedBases: new Map(ordered.map((o) => [o.base_name, o.n])), orderedCuisines,
  };
}

const signature = (o: OrderView) => o.items.map((i) => `${i.dish_id}x${i.quantity}`).sort().join("|");

/** The order placed most often. With no repeats, that is simply the latest one. */
export function usualOrder(orders: OrderView[]): { order: OrderView; times: number } | null {
  const real = orders.filter((o) => o.status !== "CANCELLED");
  if (!real.length) return null;
  const [sig, times] = count(real.map(signature))[0];
  return { order: real.find((o) => signature(o) === sig)!, times };
}

export async function getMemory(ctx: Ctx) {
  const id = ctx.user.id;
  const prefs = await db.query<{ kind: PrefKind; value: string }>("SELECT kind, value FROM preferences WHERE user_id=$1 ORDER BY created_at", [id]);
  const favDishes = await db.query<DishRow>(`${DISH_SELECT} JOIN favourites f ON f.item_type='dish' AND f.item_id=d.id WHERE f.user_id=$1 ORDER BY f.created_at DESC`, [id]);
  const favRest = await db.query<{ item_id: string; city: string }>("SELECT f.item_id, r.city FROM favourites f JOIN restaurants r ON r.id=f.item_id WHERE f.user_id=$1 AND f.item_type='restaurant' ORDER BY f.created_at DESC", [id]);
  const viewed = await db.query<DishRow>(`${DISH_SELECT} JOIN dish_views v ON v.dish_id=d.id WHERE v.user_id=$1 ORDER BY v.viewed_at DESC LIMIT 12`, [id]);
  const searches = await db.query<{ query: string; source: string; created_at: Date }>("SELECT query, source, created_at FROM search_history WHERE user_id=$1 ORDER BY id DESC LIMIT 20", [id]);
  const feedback = await db.query<{ dish_id: string; name: string; liked: boolean }>("SELECT f.dish_id, d.name, f.liked FROM feedback f JOIN dishes d ON d.id=f.dish_id WHERE f.user_id=$1 ORDER BY f.created_at DESC", [id]);
  const orders = (await listOrders(ctx)).filter((o) => o.status !== "CANCELLED");
  const taste = await loadTaste(id);
  const cities = [...new Set(favRest.map((f) => f.city))];
  const found = (await Promise.all(cities.map((city) => searchRestaurants(ctx, { city })))).flat();
  const usual = usualOrder(orders);
  return {
    restrictions: { diet: ctx.user.diet, allergens: ctx.user.allergens },
    explicit: {
      cuisines: prefs.filter((p) => p.kind === "cuisine").map((p) => p.value), categories: prefs.filter((p) => p.kind === "category").map((p) => p.value),
      dislikes: prefs.filter((p) => p.kind === "dislike").map((p) => p.value), spice_pref: ctx.user.spice_pref, budget: ctx.user.budget, feedback,
    },
    favourites: { dishes: favDishes.map((d) => viewDish(d, ctx)), restaurants: favRest.flatMap((f) => found.find((r) => r.id === f.item_id) ?? []) },
    observed: {
      order_count: orders.length, typical_spend: median(orders.map((o) => o.total)),
      top_cuisines: [...taste.orderedCuisines].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([cuisine, n]) => ({ cuisine, n })),
      frequent_dishes: [...taste.orderedBases].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([dish, n]) => ({ dish, n })),
      usual: usual && { order_id: usual.order.order_id, restaurant: usual.order.restaurant.name, items: usual.order.items.map((i) => ({ name: i.name, quantity: i.quantity, image: i.image })), total: usual.order.total, times: usual.times },
    },
    history: { searches, viewed: viewed.map((d) => viewDish(d, ctx)) },
  };
}
export type Memory = Awaited<ReturnType<typeof getMemory>>;
