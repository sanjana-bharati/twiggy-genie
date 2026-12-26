/** Cart, preview, orders. The website, Genie and the MCP tools all call these functions and nothing else. */
import crypto from "node:crypto";
import { config } from "../config.js";
import { db, type Queryable } from "../db/index.js";
import { AppError, type Ctx, type User } from "../domain/types.js";
import { DISH_SELECT, getDishRow, getRestaurant, viewDish, type DishRow } from "./catalog.js";
import { deliveryPoint, travel } from "./eta.js";
import { checkDish, explain, restrictionsOf } from "./guardian.js";

const MAX_QTY = 50;
type CartRow = DishRow & { quantity: number };

const cartRows = (userId: string, q: Queryable = db) => q.query<CartRow>(
  `${DISH_SELECT.replace("SELECT d.*", "SELECT c.quantity, d.*")} JOIN cart_items c ON c.dish_id = d.id WHERE c.user_id = $1 ORDER BY c.added_at, d.id`, [userId]);

/** Any cart change kills outstanding confirmations, so an old approval can never cover a new cart. */
const invalidate = (userId: string, q: Queryable) =>
  q.query("UPDATE confirmations SET invalidated_at = now() WHERE user_id = $1 AND used_at IS NULL AND invalidated_at IS NULL", [userId]);

/** Problems that would stop the current cart from being ordered. The whole cart is checked every time. */
function cartProblems(rows: CartRow[], ctx: Ctx) {
  const rules = restrictionsOf(ctx);
  const out: { code: string; dish_id?: string; message: string }[] = [];
  for (const d of rows) {
    const v = checkDish(d, rules);
    if (!v.allowed) out.push({ code: "DIETARY_VIOLATION", dish_id: d.id, message: explain(d.name, v) });
    if (!d.available) out.push({ code: "DISH_UNAVAILABLE", dish_id: d.id, message: `${d.name} is not available right now.` });
  }
  if (rows.length && !rows[0].r_open) out.push({ code: "RESTAURANT_CLOSED", message: `${rows[0].r_name} is closed and is not taking orders.` });
  if (rows.length) {
    const t = travel(ctx.user, { lat: rows[0].r_lat, lng: rows[0].r_lng });
    if (t.km > config.maxDeliveryKm) out.push({ code: "OUT_OF_RANGE", message: `${rows[0].r_name} is in ${rows[0].r_city}, too far from your delivery address in ${ctx.user.city}.` });
  }
  return out;
}

function summarise(rows: CartRow[], ctx: Ctx) {
  const items = rows.map((d) => ({
    dish_id: d.id, name: d.name, image: viewDish(d, ctx).image, veg_type: d.veg_type, jain_friendly: d.jain_friendly, spice_level: d.spice_level,
    allergens: d.allergens, quantity: d.quantity, price: d.price, line_total: d.price * d.quantity, guardian: checkDish(d, restrictionsOf(ctx)),
  }));
  const subtotal = items.reduce((s, i) => s + i.line_total, 0);
  const delivery_fee = items.length ? config.deliveryFee : 0;
  const total = subtotal + delivery_fee;
  const prep = rows.length ? Math.max(...rows.map((d) => d.prep_minutes)) : 0;
  const trip = rows.length ? travel(ctx.user, { lat: rows[0].r_lat, lng: rows[0].r_lng }).minutes : 0;
  const warnings: string[] = [];
  if (ctx.user.budget && total > ctx.user.budget) warnings.push(`The total of ₹${total} is over your ₹${ctx.user.budget} budget.`);
  return {
    restaurant: rows.length ? { id: rows[0].restaurant_id, name: rows[0].r_name, cuisine: rows[0].r_cuisine, is_open: rows[0].r_open } : null,
    items, item_count: items.reduce((s, i) => s + i.quantity, 0), subtotal, delivery_fee, total, budget: ctx.user.budget,
    prep_minutes: prep, travel_minutes: trip, eta_minutes: prep + trip,
    allergen_note: rows.length ? checkDish(rows[0], restrictionsOf(ctx)).caution : null,
    problems: cartProblems(rows, ctx), warnings,
  };
}
export type CartView = ReturnType<typeof summarise>;

export const viewCart = async (ctx: Ctx): Promise<CartView> => summarise(await cartRows(ctx.user.id), ctx);

export async function addToCart(ctx: Ctx, dishId: string, quantity = 1, mode: "add" | "set" = "add"): Promise<CartView> {
  if (!Number.isInteger(quantity) || quantity < (mode === "set" ? 0 : 1) || quantity > MAX_QTY)
    throw new AppError("INVALID_QUANTITY", `Quantity must be a whole number up to ${MAX_QTY}.`);
  await db.tx(async (q) => {
    // Serialises changes to one user's cart.
    await q.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [ctx.user.id]);
    const dish = await getDishRow(dishId, q);
    if (mode === "set" && quantity === 0) {
      await q.query("DELETE FROM cart_items WHERE user_id = $1 AND dish_id = $2", [ctx.user.id, dishId]);
      return invalidate(ctx.user.id, q);
    }
    const verdict = checkDish(dish, restrictionsOf(ctx));
    if (!verdict.allowed) throw new AppError("DIETARY_VIOLATION", `Genie can't add ${explain(dish.name, verdict)}`, 422, { dish_id: dish.id, reasons: verdict.reasons });
    if (!dish.r_open) throw new AppError("RESTAURANT_CLOSED", `${dish.r_name} is closed and is not taking orders.`, 409);
    if (!dish.available) throw new AppError("DISH_UNAVAILABLE", `${dish.name} is not available right now.`, 409);

    const rows = await cartRows(ctx.user.id, q);
    const other = rows.find((r) => r.restaurant_id !== dish.restaurant_id);
    if (other) throw new AppError("DIFFERENT_RESTAURANT", `Your cart has items from ${other.r_name}. One order can only come from one restaurant.`, 409, { current_restaurant: other.r_name, new_restaurant: dish.r_name });
    // Revalidate what is already there too. The person's profile may have changed since.
    const bad = rows.filter((r) => r.id !== dishId).map((r) => ({ r, v: checkDish(r, restrictionsOf(ctx)) })).find((x) => !x.v.allowed);
    if (bad) throw new AppError("CART_NEEDS_REVIEW", `Remove this from your cart first. ${explain(bad.r.name, bad.v)}`, 422, { dish_id: bad.r.id, reasons: bad.v.reasons });

    const current = rows.find((r) => r.id === dishId)?.quantity ?? 0;
    const next = mode === "set" ? quantity : current + quantity;
    if (next > MAX_QTY) throw new AppError("INVALID_QUANTITY", `The most you can order of one dish is ${MAX_QTY}.`);
    await q.query("INSERT INTO cart_items (user_id, dish_id, quantity) VALUES ($1, $2, $3) ON CONFLICT (user_id, dish_id) DO UPDATE SET quantity = $3", [ctx.user.id, dishId, next]);
    await invalidate(ctx.user.id, q);
  });
  return viewCart(ctx);
}

export async function clearCart(ctx: Ctx): Promise<CartView> {
  await db.tx(async (q) => {
    await q.query("DELETE FROM cart_items WHERE user_id = $1", [ctx.user.id]);
    await invalidate(ctx.user.id, q);
  });
  return viewCart(ctx);
}

/** Everything an approval covers. If any of it changes, the approval no longer applies. */
const fingerprint = (rows: CartRow[], user: User) => crypto.createHash("sha256").update(JSON.stringify([
  rows.map((r) => [r.id, r.quantity, r.price]).sort(), config.deliveryFee, deliveryPoint(user),
])).digest("hex");

export async function previewOrder(ctx: Ctx) {
  const rows = await cartRows(ctx.user.id);
  if (!rows.length) throw new AppError("CART_EMPTY", "Your cart is empty.", 409);
  const problems = cartProblems(rows, ctx);
  if (problems.length) throw new AppError(problems[0].code, problems.map((p) => p.message).join(" "), problems[0].code === "DIETARY_VIOLATION" ? 422 : 409, { problems });

  const cart = summarise(rows, ctx);
  const place = deliveryPoint(ctx.user);
  const approvals: ("over_budget" | "high_value")[] = [];
  if (ctx.user.budget && cart.total > ctx.user.budget) approvals.push("over_budget");
  if (cart.total > config.highValueThreshold) approvals.push("high_value");
  const id = `CNF-${crypto.randomBytes(12).toString("hex")}`;
  const { problems: _p, ...summary } = cart;
  const preview = {
    ...summary, delivery_address: place.address, address_is_default: place.isDefault, extra_approvals_required: approvals,
    dietary_check: { passed: true, applied: restrictionsOf(ctx) },
  };
  const [row] = await db.tx(async (q) => {
    await invalidate(ctx.user.id, q);
    return q.query<{ expires_at: Date }>(
      "INSERT INTO confirmations (id, user_id, fingerprint, preview, expires_at) VALUES ($1, $2, $3, $4::jsonb, now() + make_interval(secs => $5)) RETURNING expires_at",
      [id, ctx.user.id, fingerprint(rows, ctx.user), JSON.stringify(preview), config.confirmationTtlSeconds]);
  });
  return { confirmation_id: id, expires_at: new Date(row.expires_at).toISOString(), ...preview };
}
export type Preview = Awaited<ReturnType<typeof previewOrder>>;

export interface PlaceOptions { approve_over_budget?: boolean; approve_high_value?: boolean }

export async function placeOrder(ctx: Ctx, confirmationId: string | undefined, opts: PlaceOptions = {}) {
  if (!confirmationId) throw new AppError("CONFIRMATION_REQUIRED", "Preview the order first and confirm it with the confirmation ID.", 400);
  const orderId = await db.tx(async (q) => {
    await q.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [ctx.user.id]);
    const [c] = await q.query<{ fingerprint: string; expired: boolean; used_at: Date | null; invalidated_at: Date | null }>(
      "SELECT fingerprint, used_at, invalidated_at, expires_at <= now() AS expired FROM confirmations WHERE id = $1 AND user_id = $2", [confirmationId, ctx.user.id]);
    if (!c) throw new AppError("CONFIRMATION_INVALID", "That confirmation ID is not valid.", 403);
    if (c.used_at) throw new AppError("CONFIRMATION_USED", "That confirmation has already been used.", 409);
    if (c.invalidated_at) throw new AppError("CONFIRMATION_STALE", "The cart changed after the preview. Preview the order again.", 409);
    if (c.expired) throw new AppError("CONFIRMATION_EXPIRED", "That confirmation has expired. Preview the order again.", 410);

    // Read prices, availability and diet again. Nothing from the preview is trusted.
    const rows = await cartRows(ctx.user.id, q);
    if (!rows.length) throw new AppError("CART_EMPTY", "Your cart is empty.", 409);
    const problems = cartProblems(rows, ctx);
    if (problems.length) throw new AppError(problems[0].code, problems.map((p) => p.message).join(" "), problems[0].code === "DIETARY_VIOLATION" ? 422 : 409, { problems });
    if (fingerprint(rows, ctx.user) !== c.fingerprint) throw new AppError("CONFIRMATION_STALE", "The price, cart or address changed after the preview. Preview the order again.", 409);

    const cart = summarise(rows, ctx);
    const missing: string[] = [];
    if (ctx.user.budget && cart.total > ctx.user.budget && !opts.approve_over_budget) missing.push("approve_over_budget");
    if (cart.total > config.highValueThreshold && !opts.approve_high_value) missing.push("approve_high_value");
    if (missing.length) throw new AppError("EXTRA_APPROVAL_REQUIRED",
      `The total is ₹${cart.total}.${missing.includes("approve_over_budget") ? ` That is over the ₹${ctx.user.budget} budget.` : ""}${missing.includes("approve_high_value") ? ` Orders above ₹${config.highValueThreshold} need a second approval.` : ""} Ask the person again before placing it.`, 409, { missing, total: cart.total });

    const id = `TG-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
    const items = cart.items.map(({ dish_id, name, image, quantity, price, line_total, veg_type }) => ({ dish_id, name, image, quantity, price, line_total, veg_type }));
    await q.query(
      `INSERT INTO orders (id, user_id, restaurant_id, status, items, subtotal, delivery_fee, total, prep_minutes, travel_minutes, address)
       VALUES ($1, $2, $3, 'PLACED', $4::jsonb, $5, $6, $7, $8, $9, $10)`,
      [id, ctx.user.id, rows[0].restaurant_id, JSON.stringify(items), cart.subtotal, cart.delivery_fee, cart.total, cart.prep_minutes, cart.travel_minutes, deliveryPoint(ctx.user).address]);
    await q.query("UPDATE confirmations SET used_at = now() WHERE id = $1", [confirmationId]);
    await q.query("DELETE FROM cart_items WHERE user_id = $1", [ctx.user.id]);
    return id;
  });
  return trackOrder(ctx, orderId);
}

/* ---------- order lifecycle ---------- */

export const STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
export type Status = (typeof STAGES)[number] | "CANCELLED";
interface OrderRow {
  id: string; user_id: string; restaurant_id: string; status: Status; items: { dish_id: string; name: string; image: string; quantity: number; price: number; line_total: number; veg_type: string }[];
  subtotal: number; delivery_fee: number; total: number; prep_minutes: number; travel_minutes: number; address: string; placed_at: Date; cancelled_at: Date | null; r_name: string; age: number;
}
const ORDER_SELECT = "SELECT o.*, r.name r_name, EXTRACT(EPOCH FROM (now() - o.placed_at))::float8 AS age FROM orders o JOIN restaurants r ON r.id = o.restaurant_id";

/** Minutes after placing at which each stage starts. Prep time covers accepting and cooking; then comes the ride. */
const stageMinutes = (o: OrderRow) => [0, 1, 2, Math.max(3, o.prep_minutes), Math.max(3, o.prep_minutes) + o.travel_minutes];

function currentStatus(o: OrderRow): Status {
  if (o.status === "CANCELLED") return "CANCELLED";
  const minutes = (o.age / 60) * config.orderSpeed;
  return STAGES[Math.max(0, stageMinutes(o).filter((m) => minutes >= m).length - 1)];
}

async function present(o: OrderRow) {
  const status = currentStatus(o);
  if (status !== o.status) await db.query("UPDATE orders SET status = $2 WHERE id = $1 AND status <> 'CANCELLED'", [o.id, status]);
  const placed = new Date(o.placed_at).getTime();
  const at = stageMinutes(o).map((m) => new Date(placed + (m * 60000) / config.orderSpeed).toISOString());
  const left = Math.max(0, Math.ceil((new Date(at[4]).getTime() - Date.now()) / 60000));
  return {
    order_id: o.id, status, restaurant: { id: o.restaurant_id, name: o.r_name }, items: o.items, subtotal: o.subtotal, delivery_fee: o.delivery_fee, total: o.total,
    delivery_address: o.address, placed_at: new Date(placed).toISOString(), estimated_delivery_at: status === "CANCELLED" ? null : at[4],
    eta_minutes: status === "CANCELLED" || status === "DELIVERED" ? 0 : left, can_cancel: status === "PLACED" || status === "ACCEPTED",
    timeline: STAGES.map((s, i) => ({ status: s, at: at[i], reached: status !== "CANCELLED" && STAGES.indexOf(status) >= i })),
  };
}
export type OrderView = Awaited<ReturnType<typeof present>>;

export async function trackOrder(ctx: Ctx, orderId?: string): Promise<OrderView> {
  const [o] = orderId
    ? await db.query<OrderRow>(`${ORDER_SELECT} WHERE o.id = $1 AND o.user_id = $2`, [orderId, ctx.user.id])
    : await db.query<OrderRow>(`${ORDER_SELECT} WHERE o.user_id = $1 ORDER BY o.placed_at DESC LIMIT 1`, [ctx.user.id]);
  if (!o) throw new AppError("ORDER_NOT_FOUND", orderId ? `You have no order with ID ${orderId}.` : "You have not placed any orders yet.", 404);
  return present(o);
}

export async function listOrders(ctx: Ctx, limit = 50): Promise<OrderView[]> {
  const rows = await db.query<OrderRow>(`${ORDER_SELECT} WHERE o.user_id = $1 ORDER BY o.placed_at DESC LIMIT $2`, [ctx.user.id, limit]);
  return Promise.all(rows.map(present));
}

export async function cancelOrder(ctx: Ctx, orderId: string): Promise<OrderView> {
  const o = await trackOrder(ctx, orderId);
  if (o.status === "CANCELLED") return o;
  if (!o.can_cancel) throw new AppError("CANNOT_CANCEL", `Order ${orderId} is already ${o.status.toLowerCase().replace(/_/g, " ")} and can't be cancelled.`, 409);
  await db.query("UPDATE orders SET status = 'CANCELLED', cancelled_at = now() WHERE id = $1 AND user_id = $2 AND status IN ('PLACED','ACCEPTED')", [orderId, ctx.user.id]);
  return trackOrder(ctx, orderId);
}

/** Rebuilds a cart from an old order using today's prices, menu, diet and opening status. */
export async function reorder(ctx: Ctx, orderId: string, replaceCart = false) {
  const old = await trackOrder(ctx, orderId);
  const existing = await cartRows(ctx.user.id);
  if (existing.length && !replaceCart) throw new AppError("CART_NOT_EMPTY", "Your cart already has items in it. Clear it, or agree to replace it.", 409);
  const restaurant = await getRestaurant(old.restaurant.id);
  if (!restaurant.is_open) throw new AppError("RESTAURANT_CLOSED", `${restaurant.name} is closed right now, so I can't repeat that order.`, 409);

  const changes: string[] = []; const skipped: string[] = []; const keep: { id: string; quantity: number }[] = [];
  for (const item of old.items) {
    const [d] = await db.query<DishRow>(`${DISH_SELECT} WHERE d.id = $1`, [item.dish_id]);
    if (!d || !d.available) { skipped.push(`${item.name} is no longer available.`); continue; }
    const v = checkDish(d, restrictionsOf(ctx));
    if (!v.allowed) { skipped.push(explain(d.name, v)); continue; }
    if (d.price !== item.price) changes.push(`${d.name} is now ₹${d.price} (it was ₹${item.price}).`);
    keep.push({ id: d.id, quantity: item.quantity });
  }
  if (!keep.length) throw new AppError("NOTHING_TO_REORDER", `None of that order can be repeated. ${skipped.join(" ")}`, 409, { skipped });
  await clearCart(ctx);
  for (const k of keep) await addToCart(ctx, k.id, k.quantity, "set");
  return { from_order: orderId, changes, skipped, preview: await previewOrder(ctx) };
}
