import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { ROOT } from "../config.js";
import { CITIES } from "../domain/types.js";
import type { Db } from "./index.js";

const restaurantSchema = z.object({
  id: z.string().regex(/^R\d{3}$/), name: z.string(), city: z.enum(CITIES), cuisine: z.string(), description: z.string(),
  lat: z.number(), lng: z.number(), rating: z.number(), open_hours: z.string(), is_open: z.boolean(), price_band: z.number(),
});
const dishSchema = z.object({
  id: z.string().regex(/^D\d{4}$/), restaurant_id: z.string(), name: z.string(), veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(), spice_level: z.number().int(), allergens: z.array(z.string()).nullable().optional(),
  price: z.number().int(), prep_minutes: z.number().int(), rating: z.number(),
});

export const baseName = (name: string) => name.replace(/ \((Regular|Large|Special|Combo)\)$/, "");

export function loadDataset() {
  const read = (f: string) => JSON.parse(fs.readFileSync(path.join(ROOT, "src", "data", f), "utf8"));
  const restaurants = z.array(restaurantSchema).parse(read("restaurants.json"));
  const dishes = z.array(dishSchema).parse(read("dishes.json"));
  const ids = new Set(restaurants.map((r) => r.id));
  const orphan = dishes.find((d) => !ids.has(d.restaurant_id));
  if (orphan) throw new Error(`Dish ${orphan.id} points at unknown restaurant ${orphan.restaurant_id}`);
  return { restaurants, dishes };
}

/** Loads the dataset once. Later price or availability changes in the database are kept. */
export async function seed(db: Db): Promise<void> {
  const [{ n }] = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM dishes");
  if (n > 0) return;
  const { restaurants, dishes } = loadDataset();
  await db.tx(async (q) => {
    await q.query(
      `INSERT INTO restaurants SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(id text, name text, city text, cuisine text,
       description text, lat float8, lng float8, rating float8, open_hours text, is_open boolean, price_band int)`,
      [JSON.stringify(restaurants)]);
    await q.query(
      `INSERT INTO dishes (id, restaurant_id, name, base_name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating)
       SELECT id, restaurant_id, name, base_name, veg_type, jain_friendly, spice_level, NULLIF(allergens, 'null'::jsonb), price, prep_minutes, rating
       FROM jsonb_to_recordset($1::jsonb) AS x(id text, restaurant_id text, name text, base_name text, veg_type text, jain_friendly boolean,
       spice_level int, allergens jsonb, price int, prep_minutes int, rating float8)`,
      [JSON.stringify(dishes.map((d) => ({ ...d, base_name: baseName(d.name) })))]);
  });
}
