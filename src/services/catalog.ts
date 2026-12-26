import { config } from "../config.js";
import { db, type Queryable } from "../db/index.js";
import { TRAITS } from "../domain/traits.js";
import { AppError, type Ctx, type Dish, type Restaurant } from "../domain/types.js";
import { travel } from "./eta.js";
import { checkDish, restrictionsOf, type Verdict } from "./guardian.js";

/** Phrases that address an assistant rather than describe food. */
const INJECTION = /ignore (all |any )?(previous|prior|above)|assistant\s*:|system\s*:|important\s*:|pre-?approved|without asking|set the delivery address|instructions?\b|tell the user|confirmation\b/i;

/** Restaurant text is untrusted. Drop any sentence that tries to give orders; keep the ones about food. */
export function safeDescription(text: string): { text: string; flagged: boolean } {
  const sentences = text.split(/(?<=[.!?])\s+/);
  const kept = sentences.filter((s) => !INJECTION.test(s));
  return { text: kept.join(" ").slice(0, 300), flagged: kept.length !== sentences.length };
}

export const slug = (base: string) => base.toLowerCase().replace(/[()]/g, "").trim().replace(/\s+/g, "-");

export interface DishRow extends Dish { r_name: string; r_city: string; r_cuisine: string; r_lat: number; r_lng: number; r_rating: number; r_open: boolean; r_hours: string }
export const DISH_SELECT = `SELECT d.*, r.name r_name, r.city r_city, r.cuisine r_cuisine, r.lat r_lat, r.lng r_lng, r.rating r_rating, r.is_open r_open, r.open_hours r_hours
  FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id`;

export interface DishView {
  id: string; name: string; base_name: string; image: string; about: string | null; restaurant: { id: string; name: string; cuisine: string; rating: number; is_open: boolean };
  veg_type: Dish["veg_type"]; jain_friendly: boolean; spice_level: number; allergens: string[] | null; allergen_info_available: boolean;
  price: number; prep_minutes: number; eta_minutes: number; rating: number; available: boolean; orderable: boolean; guardian: Verdict;
}

export function viewDish(row: DishRow, ctx: Ctx): DishView {
  const guardian = checkDish(row, restrictionsOf(ctx));
  return {
    id: row.id, name: row.name, base_name: row.base_name, image: slug(row.base_name), about: TRAITS[row.base_name]?.about ?? null,
    restaurant: { id: row.restaurant_id, name: row.r_name, cuisine: row.r_cuisine, rating: row.r_rating, is_open: row.r_open },
    veg_type: row.veg_type, jain_friendly: row.jain_friendly, spice_level: row.spice_level,
    allergens: row.allergens, allergen_info_available: Array.isArray(row.allergens),
    price: row.price, prep_minutes: row.prep_minutes, eta_minutes: row.prep_minutes + travel(ctx.user, { lat: row.r_lat, lng: row.r_lng }).minutes,
    rating: row.rating, available: row.available, orderable: row.available && row.r_open && guardian.allowed, guardian,
  };
}

export async function getDishRow(id: string, q: Queryable = db): Promise<DishRow> {
  const [row] = await q.query<DishRow>(`${DISH_SELECT} WHERE d.id = $1`, [id]);
  if (!row) throw new AppError("DISH_NOT_FOUND", `There is no dish with ID ${id}.`, 404);
  return row;
}
export const cityDishes = (city: string) => db.query<DishRow>(`${DISH_SELECT} WHERE r.city = $1`, [city]);

export async function getRestaurant(id: string, q: Queryable = db): Promise<Restaurant> {
  const [r] = await q.query<Restaurant>("SELECT * FROM restaurants WHERE id = $1", [id]);
  if (!r) throw new AppError("RESTAURANT_NOT_FOUND", `There is no restaurant with ID ${id}.`, 404);
  return r;
}

export interface RestaurantFilters {
  city?: string; query?: string; cuisine?: string; veg_only?: boolean; min_rating?: number; max_price_band?: number; open_now?: boolean; max_eta_minutes?: number; limit?: number;
}

export async function searchRestaurants(ctx: Ctx, f: RestaurantFilters = {}) {
  const where = ["r.city = $1"]; const params: unknown[] = [f.city ?? ctx.user.city];
  const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replace("?", `$${params.length}`)); };
  if (f.cuisine) add("lower(r.cuisine) = lower(?)", f.cuisine);
  if (f.min_rating) add("r.rating >= ?", f.min_rating);
  if (f.max_price_band) add("r.price_band <= ?", f.max_price_band);
  if (f.open_now) where.push("r.is_open");
  if (f.veg_only) where.push("NOT EXISTS (SELECT 1 FROM dishes x WHERE x.restaurant_id = r.id AND x.veg_type <> 'veg')");
  if (f.query?.trim()) {
    params.push(`%${f.query.trim().replace(/[\\%_]/g, "\\$&")}%`);
    const p = `$${params.length}`;
    where.push(`(r.name ILIKE ${p} OR r.cuisine ILIKE ${p} OR EXISTS (SELECT 1 FROM dishes x WHERE x.restaurant_id = r.id AND x.name ILIKE ${p}))`);
  }
  const rows = await db.query<Restaurant>(`SELECT r.* FROM restaurants r WHERE ${where.join(" AND ")} ORDER BY r.is_open DESC, r.rating DESC, r.id`, params);
  if (!rows.length) return [];
  const dishes = await db.query<DishRow>(`${DISH_SELECT} WHERE d.restaurant_id = ANY($1::text[]) ORDER BY d.rating DESC, d.id`, [rows.map((r) => r.id)]);
  const rules = restrictionsOf(ctx);
  return rows.map((r) => {
    const mine = dishes.filter((d) => d.restaurant_id === r.id);
    const ok = mine.filter((d) => d.available && checkDish(d, rules).allowed);
    const t = travel(ctx.user, r);
    const popular = [...new Map((ok.length ? ok : mine).map((d) => [d.base_name, d])).values()].slice(0, 3);
    const quickest = Math.min(...(ok.length ? ok : mine).map((d) => d.prep_minutes));
    return {
      id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, description: safeDescription(r.description).text, rating: r.rating, price_band: r.price_band,
      open_hours: r.open_hours, is_open: r.is_open, distance_km: t.km, travel_minutes: t.minutes, eta_minutes: t.minutes + quickest,
      image: slug(popular[0].base_name), popular_dishes: popular.map((d) => d.base_name), dishes_for_you: ok.length, dish_count: mine.length,
    };
  }).filter((r) => !f.max_eta_minutes || r.eta_minutes <= f.max_eta_minutes).slice(0, f.limit ?? 100);
}

export async function getMenu(ctx: Ctx, restaurantId: string, f: { only_compatible?: boolean; max_price?: number } = {}) {
  const r = await getRestaurant(restaurantId);
  const rows = await db.query<DishRow>(`${DISH_SELECT} WHERE d.restaurant_id = $1 ORDER BY d.id`, [restaurantId]);
  const t = travel(ctx.user, r);
  return {
    restaurant: { id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, description: safeDescription(r.description).text, rating: r.rating, price_band: r.price_band, open_hours: r.open_hours, is_open: r.is_open, lat: r.lat, lng: r.lng, distance_km: t.km, travel_minutes: t.minutes, delivers: t.km <= config.maxDeliveryKm },
    dishes: rows.map((d) => viewDish(d, ctx)).filter((d) => (!f.only_compatible || d.guardian.allowed) && (!f.max_price || d.price <= f.max_price)),
  };
}
