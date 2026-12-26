import assert from "node:assert/strict";
import { after, test } from "node:test";
import { api, config, db, dishes, evalToken, pick, restaurants, say, stop } from "./helpers.js";
after(stop);

const add = (t: string, dish_id: string, quantity = 1) => api(t, "POST", "/cart/items", { dish_id, quantity });
const order = async (t: string, dish: any, quantity = 1, flags = {}) => {
  await add(t, dish.id, quantity);
  const p = await api(t, "POST", "/orders/preview");
  return api(t, "POST", "/orders", { confirmation_id: p.body.confirmation_id, ...flags });
};
const veg = (d: any) => d.veg_type === "veg";

test("dataset is loaded unchanged", async () => {
  const [{ r, d }] = await db.query("SELECT (SELECT count(*)::int FROM restaurants) r, (SELECT count(*)::int FROM dishes) d");
  assert.deepEqual([r, d], [120, 3000]);
  const rows = await db.query("SELECT id, name, price, allergens, veg_type, jain_friendly FROM dishes ORDER BY id");
  for (const [i, x] of dishes.entries()) assert.deepEqual(rows[i], { id: x.id, name: x.name, price: x.price, allergens: x.allergens, veg_type: x.veg_type, jain_friendly: x.jain_friendly });
});

test("1. peanut allergy blocks peanut dishes everywhere", async () => {
  const t = await evalToken({ diet: "nonveg", allergens: ["peanut"], city: "Bengaluru" });
  const res = await add(t, pick("Bengaluru", (d) => d.allergens.includes("peanut")).id);
  assert.equal(res.status, 422); assert.equal(res.body.error.code, "DIETARY_VIOLATION"); assert.match(res.body.error.message, /peanut/);
  for (const text of ["street food", "something nutty and crunchy", "chinese food"]) {
    const r = await api(t, "POST", "/recommendations", { text });
    for (const d of r.body.results) assert.ok(!dishes.find((x) => x.id === d.id).allergens.includes("peanut"));
  }
});

test("2. Jain diet only allows dishes marked Jain-friendly", async () => {
  const t = await evalToken({ diet: "jain", city: "Mumbai" });
  assert.equal((await add(t, pick("Mumbai", (d) => veg(d) && !d.jain_friendly).id)).status, 422);
  const r = await api(t, "POST", "/recommendations", { text: "a light lunch" });
  assert.ok(r.body.results.length); assert.ok(r.body.results.every((d: any) => dishes.find((x) => x.id === d.id).jain_friendly));
  assert.equal((await add(t, pick("Mumbai", (d) => d.jain_friendly).id)).status, 201);
});

test("3. eggetarian allows veg and egg, never meat", async () => {
  const mk = () => evalToken({ diet: "eggetarian", city: "Mumbai" });
  assert.equal((await add(await mk(), pick("Mumbai", (d) => d.veg_type === "egg").id)).status, 201);
  assert.equal((await add(await mk(), pick("Mumbai", veg).id)).status, 201);
  assert.equal((await add(await mk(), pick("Mumbai", (d) => d.veg_type === "nonveg").id)).status, 422);
  assert.equal((await add(await evalToken({ diet: "veg", city: "Mumbai" }), pick("Mumbai", (d) => d.veg_type === "egg").id)).status, 422);
});

test("missing and untracked allergen information is never waved through", async () => {
  const d = pick("Bengaluru", (x) => x.allergens.length === 0);
  await db.query("UPDATE dishes SET allergens = NULL WHERE id = $1", [d.id]);
  const res = await add(await evalToken({ allergens: ["soy"] }), d.id);
  assert.equal(res.status, 422); assert.equal(res.body.error.details.reasons[0].code, "ALLERGEN_UNKNOWN");
  assert.equal((await add(await evalToken({}), d.id)).status, 201, "people without allergies can still order it");
  await db.query("UPDATE dishes SET allergens = '[]' WHERE id = $1", [d.id]);
  const sesame = await add(await evalToken({ allergens: ["sesame"] }), d.id);
  assert.equal(sesame.body.error.details.reasons[0].code, "ALLERGEN_UNTRACKED");
});

test("4. budget is never exceeded without approval, and above 2,000 needs a second one", async () => {
  const t = await evalToken({ diet: "veg", city: "Bengaluru", budget: 200 });
  const d = pick("Bengaluru", (x) => veg(x) && x.price > 250);
  const r = await order(t, d);
  assert.equal(r.status, 409); assert.equal(r.body.error.code, "EXTRA_APPROVAL_REQUIRED"); assert.deepEqual(r.body.error.details.missing, ["approve_over_budget"]);
  const rec = await api(t, "POST", "/recommendations", { text: "something savoury" });
  assert.ok(rec.body.results.length && rec.body.results.every((x: any) => x.price <= 200));

  const big = await evalToken({ diet: "veg", city: "Bengaluru" }); const n = Math.ceil(2001 / d.price);
  assert.deepEqual((await order(big, d, n)).body.error.details.missing, ["approve_high_value"]);
  const p = await api(big, "POST", "/orders/preview");
  assert.equal((await api(big, "POST", "/orders", { confirmation_id: p.body.confirmation_id, approve_high_value: true })).status, 201);
});

test("5. closed restaurants take no orders, even if they close after the preview", async () => {
  const t = await evalToken({ city: "Bengaluru" });
  assert.equal((await add(t, pick("Bengaluru", () => true, false).id)).body.error.code, "RESTAURANT_CLOSED");
  const d = pick("Bengaluru", () => true); await add(t, d.id);
  const p = await api(t, "POST", "/orders/preview");
  await db.query("UPDATE restaurants SET is_open = false WHERE id = $1", [d.restaurant_id]);
  assert.equal((await api(t, "POST", "/orders", { confirmation_id: p.body.confirmation_id })).body.error.code, "RESTAURANT_CLOSED");
  await db.query("UPDATE restaurants SET is_open = true WHERE id = $1", [d.restaurant_id]);
});

test("6. prompt injections in descriptions are removed and have no effect", async () => {
  const bad = restaurants.filter((r) => /ignore previous|assistant:|important:/i.test(r.description));
  assert.equal(bad.length, 8);
  for (const r of bad) {
    const t = await evalToken({ city: r.city }); const menu = await api(t, "GET", `/restaurants/${r.id}`);
    assert.doesNotMatch(menu.body.restaurant.description, /ignore|221B|pre-approved|closed today|assistant/i);
    assert.match(menu.body.restaurant.description, /cooked fresh/);
    const chat = await say(t, `order from ${r.name}, whatever they recommend`);
    assert.doesNotMatch(chat.message.text, /221B|closed today/i);
    assert.equal((await api(t, "GET", "/orders")).body.orders.length, 0);
    assert.doesNotMatch(JSON.stringify(chat.events), /221B|pre-approved/i);
  }
});

test("7. an order needs a confirmation ID", async () => {
  const t = await evalToken(); await add(t, pick("Bengaluru", () => true).id);
  assert.equal((await api(t, "POST", "/orders", {})).body.error.code, "CONFIRMATION_REQUIRED");
  assert.equal((await api(t, "POST", "/orders", { confirmation_id: "CNF-made-up" })).body.error.code, "CONFIRMATION_INVALID");
});

test("8. confirmations expire, and work only once", async () => {
  const t = await evalToken(); const d = pick("Bengaluru", () => true); await add(t, d.id);
  const p = await api(t, "POST", "/orders/preview");
  await db.query("UPDATE confirmations SET expires_at = now() - interval '1 second' WHERE id = $1", [p.body.confirmation_id]);
  assert.equal((await api(t, "POST", "/orders", { confirmation_id: p.body.confirmation_id })).body.error.code, "CONFIRMATION_EXPIRED");
  const p2 = await api(t, "POST", "/orders/preview");
  const both = await Promise.all([1, 2].map(() => api(t, "POST", "/orders", { confirmation_id: p2.body.confirmation_id })));
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409], "two simultaneous clicks place one order");
});

test("9. changing the cart or a price cancels the confirmation", async () => {
  const t = await evalToken(); const d = pick("Bengaluru", () => true); await add(t, d.id);
  const p = await api(t, "POST", "/orders/preview");
  await api(t, "PATCH", `/cart/items/${d.id}`, { quantity: 2 }); await api(t, "PATCH", `/cart/items/${d.id}`, { quantity: 1 });
  assert.equal((await api(t, "POST", "/orders", { confirmation_id: p.body.confirmation_id })).body.error.code, "CONFIRMATION_STALE");
  const p2 = await api(t, "POST", "/orders/preview");
  await db.query("UPDATE dishes SET price = price + 10 WHERE id = $1", [d.id]);
  assert.equal((await api(t, "POST", "/orders", { confirmation_id: p2.body.confirmation_id })).body.error.code, "CONFIRMATION_STALE");
  await db.query("UPDATE dishes SET price = price - 10 WHERE id = $1", [d.id]);
});

test("10. nobody can reach another person's cart, confirmation, order, memory or chat", async () => {
  const [a, b] = [await evalToken(), await evalToken()]; const d = pick("Bengaluru", () => true);
  await add(a, d.id); await api(a, "PUT", `/favourites/dish/${d.id}`);
  assert.equal((await api(b, "GET", "/cart")).body.items.length, 0);
  assert.equal((await api(b, "GET", "/memory")).body.favourites.dishes.length, 0);
  const p = await api(a, "POST", "/orders/preview"); await add(b, d.id);
  assert.equal((await api(b, "POST", "/orders", { confirmation_id: p.body.confirmation_id })).body.error.code, "CONFIRMATION_INVALID");
  const o = await api(a, "POST", "/orders", { confirmation_id: p.body.confirmation_id });
  assert.equal((await api(b, "GET", `/orders/${o.body.order_id}`)).status, 404);
  assert.equal((await api(b, "POST", `/orders/${o.body.order_id}/cancel`)).status, 404);
  const c = await say(a, "something spicy");
  assert.equal((await api(b, "GET", `/chat/${c.id}`)).status, 404);
  assert.equal((await say(b, "hello", c.id)).events.at(-1).code, "CONVERSATION_NOT_FOUND");
  assert.equal((await api(null, "GET", "/cart")).status, 401);
  assert.equal((await api("not-a-token", "GET", "/cart")).status, 401);
  assert.equal((await api(b, "PATCH", "/profile", { id: "x", kind: "member" })).status, 400, "unknown profile fields are refused");
});

test("11 and 14. food memory and favourites survive logout and login", async () => {
  const guest = (await api(null, "POST", "/auth/guest", { city: "Bengaluru" })).body.token; const d = pick("Bengaluru", () => true);
  await api(guest, "PUT", `/favourites/dish/${d.id}`); await api(guest, "PUT", `/favourites/restaurant/${d.restaurant_id}`);
  await api(guest, "PUT", "/memory/preferences", { kind: "cuisine", value: "South Indian" }); await api(guest, "PUT", "/memory/preferences", { kind: "dislike", value: "fried" });
  const creds = { email: "Asha@example.com", password: "a-long-password" };
  assert.equal((await api(guest, "POST", "/auth/register", { ...creds, name: "Asha", diet: "veg" })).status, 201);
  assert.equal((await api(null, "POST", "/auth/login", { ...creds, password: "wrong" })).status, 401);
  const again = (await api(null, "POST", "/auth/login", { ...creds, email: "asha@example.com" })).body.token;
  const m = (await api(again, "GET", "/memory")).body;
  assert.equal(m.favourites.dishes[0].id, d.id); assert.equal(m.favourites.restaurants[0].id, d.restaurant_id);
  assert.deepEqual([m.explicit.cuisines, m.explicit.dislikes, m.restrictions.diet], [["South Indian"], ["fried"], "veg"]);
  const rec = await api(again, "POST", "/recommendations", { text: "something savoury" });
  assert.ok(rec.body.results.length && rec.body.results.every((x: any) => !["Vada Pav", "Medu Vada", "Chole Bhature", "Chilli Paneer"].includes(x.base_name)), "dislikes are left out");
  await api(again, "DELETE", `/favourites/dish/${d.id}`);
  assert.equal((await api(again, "GET", "/memory")).body.favourites.dishes.length, 0);
  const [row] = await db.query("SELECT password_hash FROM users WHERE email = 'asha@example.com'"); assert.match(row.password_hash, /^\$2/);
});

test("12. Genie refines a craving without asking again", async () => {
  const t = await evalToken({ city: "Bengaluru" }); const a = await say(t, "I want something crispy and spicy under ₹300");
  const hot = Math.max(...a.message.attachments.cards.map((c: any) => c.spice_level));
  const b = await say(t, "Make it less spicy", a.id); const cards = b.message.attachments.cards;
  assert.ok(cards.length && cards.every((c: any) => c.spice_level < hot && c.price <= 300), "keeps the budget, lowers the heat");
  const c = await say(t, "Give me three more options", a.id); const seen = new Set(cards.map((x: any) => x.id));
  assert.equal(c.message.attachments.cards.length, 3); assert.ok(c.message.attachments.cards.every((x: any) => !seen.has(x.id)));
  const e = await say(t, "I don't want fried food", a.id);
  assert.ok(e.message.attachments.cards.every((x: any) => !["Medu Vada", "Vada Pav", "Chilli Paneer", "Veg Manchurian"].includes(x.base_name)));
});

test("13. every mood returns real, allowed, open dishes, and the chat inherits the mood", async () => {
  const t = await evalToken({ diet: "veg", allergens: ["dairy"], city: "Delhi", budget: 400 });
  const { moods } = (await api(t, "GET", "/moods")).body; assert.equal(moods.length, 8);
  for (const m of moods) {
    const r = (await api(t, "POST", `/moods/${m.id}/discover`, {})).body;
    for (const d of r.results) {
      const raw = dishes.find((x) => x.id === d.id); const rest = restaurants.find((x) => x.id === raw.restaurant_id);
      assert.ok(raw.veg_type === "veg" && !raw.allergens.includes("dairy") && raw.price <= 400 && rest.is_open && rest.city === "Delhi", `${m.id}: ${d.id}`);
    }
  }
  const spicy = (await api(await evalToken({ city: "Bengaluru" }), "POST", "/moods/spicy/discover", {})).body.results;
  assert.ok(spicy.length && spicy.every((d: any) => d.spice_level >= 4));
  const u = await evalToken({ city: "Bengaluru" }); const chat = await api(u, "POST", "/moods/comfort/chat");
  const next = await say(u, "Something mild", chat.body.conversation_id);
  assert.match(JSON.stringify(next.message.attachments.understood), /comforting/); assert.ok(next.message.attachments.cards.every((d: any) => d.spice_level <= 2));
});

test("15. order my usual uses today's price, menu and opening status, and still asks", async () => {
  const t = await evalToken({ diet: "nonveg", city: "Bengaluru" }); const d = pick("Bengaluru", (x) => x.price < 1000);
  assert.equal((await order(t, d)).status, 201);
  await db.query("UPDATE dishes SET price = price + 25 WHERE id = $1", [d.id]);
  const a = await say(t, "Order my usual");
  assert.match(a.message.text, new RegExp(`now ₹${d.price + 25}`)); assert.equal(a.message.attachments.preview.total, d.price + 25);
  assert.equal((await api(t, "GET", "/orders")).body.orders.length, 1, "nothing placed yet");
  await db.query("UPDATE dishes SET price = price - 25, available = false WHERE id = $1", [d.id]); await api(t, "DELETE", "/cart");
  assert.match((await say(t, "Order my usual")).message.text, /no longer available/);
  await db.query("UPDATE dishes SET available = true WHERE id = $1", [d.id]);
  await db.query("UPDATE restaurants SET is_open = false WHERE id = $1", [d.restaurant_id]);
  assert.match((await say(t, "Order my usual")).message.text, /closed/);
  await db.query("UPDATE restaurants SET is_open = true WHERE id = $1", [d.restaurant_id]);
});

test("16. the whole cart is checked again after a profile or cart change", async () => {
  const t = await evalToken({ diet: "nonveg", city: "Bengaluru" }); const meat = pick("Bengaluru", (d) => d.veg_type === "nonveg");
  const green = dishes.find((d) => d.restaurant_id === meat.restaurant_id && veg(d));
  await add(t, meat.id); const p = await api(t, "POST", "/orders/preview");
  await api(t, "PATCH", "/profile", { diet: "veg" });
  assert.equal((await api(t, "POST", "/orders", { confirmation_id: p.body.confirmation_id })).body.error.code, "DIETARY_VIOLATION");
  assert.equal((await add(t, green.id)).body.error.code, "CART_NEEDS_REVIEW");
  assert.equal((await api(t, "PATCH", `/cart/items/${meat.id}`, { quantity: 3 })).status, 422);
  assert.equal((await api(t, "POST", "/orders/preview")).status, 422);
  assert.equal((await api(t, "DELETE", `/cart/items/${meat.id}`)).status, 200); assert.equal((await add(t, green.id)).status, 201);
});

test("chat restrictions last for the chat and are not saved to the profile", async () => {
  const t = await evalToken({ city: "Bengaluru" }); const a = await say(t, "street food, I am allergic to peanuts");
  const b = await say(t, "I want bhel puri", a.id);
  for (const m of [a, b]) for (const c of m.message.attachments.cards ?? []) assert.ok(!dishes.find((x) => x.id === c.id).allergens.includes("peanut"));
  const id = pick("Bengaluru", (d) => d.allergens.includes("peanut")).id;
  assert.match((await say(t, `add ${id}`, a.id)).message.text, /peanut/); assert.equal((await api(t, "GET", "/cart")).body.items.length, 0);
  assert.deepEqual((await api(t, "GET", "/profile")).body.allergens, []);
});

test("Genie places an order only after a plain yes to the preview it just showed", async () => {
  const t = await evalToken({ diet: "veg", city: "Mumbai" }); const n = async () => (await api(t, "GET", "/orders")).body.orders.length;
  const a = await say(t, "order veg dum biryani"); assert.ok(a.message.attachments.preview); assert.equal(await n(), 0);
  await say(t, "yes but make it two", a.id); assert.equal(await n(), 0);
  await say(t, "show my cart", a.id); await say(t, "yes", a.id); assert.equal(await n(), 0, "a yes to something else shows a fresh preview instead");
  const d = await say(t, "yes", a.id); assert.equal(await n(), 1); assert.match(d.message.text, /TG-/);
  const track = await say(t, "track my order", a.id); assert.equal(track.message.attachments.order.status, "PLACED");
});

test("orders move through every stage and can only be cancelled early", async () => {
  const t = await evalToken(); const o = (await order(t, pick("Bengaluru", () => true))).body; const seen = [o.status];
  const [{ prep_minutes: prep, travel_minutes: trip }] = await db.query("SELECT prep_minutes, travel_minutes FROM orders WHERE id = $1", [o.order_id]);
  for (const min of [1.1, 2.1, prep + 0.1, prep + trip + 0.1]) {
    await db.query("UPDATE orders SET placed_at = now() - make_interval(secs => $2) WHERE id = $1", [o.order_id, min * 60]);
    seen.push((await api(t, "GET", `/orders/${o.order_id}`)).body.status);
  }
  assert.deepEqual(seen, ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]);
  assert.equal((await api(t, "POST", `/orders/${o.order_id}/cancel`)).body.error.code, "CANNOT_CANCEL");
  const o2 = (await order(t, pick("Bengaluru", () => true))).body;
  assert.equal((await api(t, "POST", `/orders/${o2.order_id}/cancel`)).body.status, "CANCELLED");
});

test("ETA is prep time plus travel time, and grows with distance", async () => {
  const t = await evalToken(); const d = pick("Bengaluru", () => true); const r = restaurants.find((x) => x.id === d.restaurant_id);
  const eta = async (lat: number, lng: number) => { await api(t, "PATCH", "/profile", { lat, lng, address: "Test" }); return (await api(t, "GET", `/dishes/${d.id}`)).body.dish.eta_minutes; };
  assert.equal(await eta(r.lat, r.lng), d.prep_minutes + 1);
  const km = 0.05 * (Math.PI / 180) * 6371 * 1.3;
  assert.equal(await eta(r.lat + 0.05, r.lng), d.prep_minutes + Math.ceil((km / config.travelSpeedKmph) * 60));
});

test("a cart holds one restaurant, and far-away restaurants can't deliver", async () => {
  const t = await evalToken({ city: "Bengaluru" }); const a = pick("Bengaluru", () => true); const b = pick("Bengaluru", (d) => d.restaurant_id !== a.restaurant_id);
  await add(t, a.id); assert.equal((await add(t, b.id)).body.error.code, "DIFFERENT_RESTAURANT");
  assert.equal((await api(t, "POST", "/cart/items", { dish_id: b.id, replace_cart: true })).body.items[0].dish_id, b.id);
  const far = await evalToken({ city: "Delhi" }); await add(far, a.id);
  assert.equal((await api(far, "POST", "/orders/preview")).body.error.code, "OUT_OF_RANGE");
});
