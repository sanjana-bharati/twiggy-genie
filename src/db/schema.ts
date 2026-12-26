import type { Db } from "./index.js";

/** Append new migrations to the end. Never edit one that has shipped. */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE restaurants (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL, cuisine TEXT NOT NULL, description TEXT NOT NULL,
    lat DOUBLE PRECISION NOT NULL, lng DOUBLE PRECISION NOT NULL, rating DOUBLE PRECISION NOT NULL,
    open_hours TEXT NOT NULL, is_open BOOLEAN NOT NULL, price_band INT NOT NULL
  );
  CREATE INDEX ON restaurants (city, cuisine);
  CREATE TABLE dishes (
    id TEXT PRIMARY KEY, restaurant_id TEXT NOT NULL REFERENCES restaurants(id), name TEXT NOT NULL, base_name TEXT NOT NULL,
    veg_type TEXT NOT NULL CHECK (veg_type IN ('veg','egg','nonveg')), jain_friendly BOOLEAN NOT NULL,
    spice_level INT NOT NULL, allergens JSONB, price INT NOT NULL CHECK (price >= 0), prep_minutes INT NOT NULL,
    rating DOUBLE PRECISION NOT NULL, available BOOLEAN NOT NULL DEFAULT TRUE
  );
  CREATE INDEX ON dishes (restaurant_id);

  -- Mandatory restrictions (diet, allergens) live on the user, away from everything Genie observes.
  CREATE TABLE users (
    id TEXT PRIMARY KEY, email TEXT UNIQUE, name TEXT NOT NULL, password_hash TEXT,
    kind TEXT NOT NULL CHECK (kind IN ('member','guest','eval')),
    diet TEXT NOT NULL CHECK (diet IN ('veg','jain','eggetarian','nonveg')), allergens JSONB NOT NULL DEFAULT '[]',
    city TEXT NOT NULL, budget INT, spice_pref INT, address TEXT, lat DOUBLE PRECISION, lng DOUBLE PRECISION,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  -- Food memory: explicit choices.
  CREATE TABLE preferences (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('cuisine','category','dislike')), value TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (user_id, kind, value)
  );
  CREATE TABLE favourites (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_type TEXT NOT NULL CHECK (item_type IN ('dish','restaurant')), item_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (user_id, item_type, item_id)
  );
  CREATE TABLE feedback (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, dish_id TEXT NOT NULL REFERENCES dishes(id),
    liked BOOLEAN NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (user_id, dish_id)
  );
  -- Food memory: behaviour.
  CREATE TABLE search_history (
    id SERIAL PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    query TEXT NOT NULL, source TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX ON search_history (user_id, id DESC);
  CREATE TABLE dish_views (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, dish_id TEXT NOT NULL REFERENCES dishes(id),
    viewed_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (user_id, dish_id)
  );

  CREATE TABLE cart_items (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, dish_id TEXT NOT NULL REFERENCES dishes(id),
    quantity INT NOT NULL CHECK (quantity > 0), added_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (user_id, dish_id)
  );
  CREATE TABLE confirmations (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, fingerprint TEXT NOT NULL,
    preview JSONB NOT NULL, expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ, invalidated_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX ON confirmations (user_id);
  CREATE TABLE orders (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
    status TEXT NOT NULL CHECK (status IN ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED')),
    items JSONB NOT NULL, subtotal INT NOT NULL, delivery_fee INT NOT NULL, total INT NOT NULL,
    prep_minutes INT NOT NULL, travel_minutes INT NOT NULL, address TEXT NOT NULL,
    placed_at TIMESTAMPTZ NOT NULL DEFAULT now(), cancelled_at TIMESTAMPTZ
  );
  CREATE INDEX ON orders (user_id, placed_at DESC);

  -- Temporary conversation context. Deliberately separate from food memory.
  CREATE TABLE conversations (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    context JSONB NOT NULL DEFAULT '{}', messages JSONB NOT NULL DEFAULT '[]', updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  `,
];

export async function migrate(db: Db): Promise<void> {
  await db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version INT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())");
  const [{ v }] = await db.query<{ v: number }>("SELECT COALESCE(MAX(version), 0)::int AS v FROM schema_migrations");
  for (let i = v; i < MIGRATIONS.length; i++) {
    await db.exec(`BEGIN; ${MIGRATIONS[i]}; INSERT INTO schema_migrations (version) VALUES (${i + 1}); COMMIT;`);
  }
}
