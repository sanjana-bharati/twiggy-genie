import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { agentMode, chat, loadConversation, startMoodChat } from "../agent/index.js";
import { config, ROOT } from "../config.js";
import { db } from "../db/index.js";
import { AREAS } from "../domain/areas.js";
import { ALL_TAGS, TAGS, TRAITS } from "../domain/traits.js";
import { AppError, CITIES, CUISINES, DIETS, TRACKED_ALLERGENS, type Ctx, type User } from "../domain/types.js";
import { handleMcp } from "../mcp/server.js";
import * as auth from "../services/auth.js";
import { cityDishes, getDishRow, getMenu, searchRestaurants, viewDish } from "../services/catalog.js";
import * as commerce from "../services/commerce.js";
import { describeCriteria, hasSubstance, interpret } from "../services/interpret.js";
import * as memory from "../services/memory.js";
import { discoverMood, findMood, MOODS } from "../services/moods.js";
import { recommend } from "../services/recommend.js";

/** Small fixed-window limiter. Per process, which is enough for a single instance. */
function limit(max: number, windowMs: number) {
  const hits = new Map<string, { n: number; reset: number }>();
  return (req: Request, _res: Response, next: NextFunction) => {
    const now = Date.now(); const key = req.ip ?? "?";
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    const h = hits.get(key); const cur = h && h.reset > now ? h : { n: 0, reset: now + windowMs };
    cur.n += 1; hits.set(key, cur);
    next(cur.n > max ? new AppError("TOO_MANY_REQUESTS", "Too many requests. Please wait a moment and try again.", 429) : undefined);
  };
}

const bool = z.enum(["true", "false"]).transform((v) => v === "true").optional();
const int = z.coerce.number().int().positive().optional();
const text = z.string().trim().max(120).optional();
const ctxOf = (res: Response): Ctx => ({ user: res.locals.user as User });

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  if (config.production) app.set("trust proxy", 1);
  app.use((_req, res, next) => { res.set({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "X-Frame-Options": "SAMEORIGIN" }); next(); });
  app.use("/api", cors({ origin: config.corsOrigins.length ? config.corsOrigins : config.production ? false : /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/ }));
  app.use(express.json({ limit: "200kb" }));
  app.use((req, res, next) => {
    const t = performance.now();
    res.on("finish", () => { if (process.env.NODE_ENV !== "test" && (req.path.startsWith("/api") || req.path === "/mcp")) console.log(`${req.method} ${req.path} ${res.statusCode} ${Math.round(performance.now() - t)}ms`); });
    next();
  });

  // MCP clients call from anywhere and authenticate with a Bearer token, never cookies.
  app.use("/mcp", cors({ origin: "*", exposedHeaders: ["Mcp-Session-Id", "WWW-Authenticate"] }));
  app.all("/mcp", handleMcp);

  const api = express.Router();
  app.use("/api", api);

  /* ----- open endpoints ----- */
  api.get("/health", async (_req, res) => { await db.query("SELECT 1"); res.json({ ok: true, database: db.kind, genie: agentMode() }); });
  api.get("/meta", (_req, res) => { res.json({ cities: CITIES, areas: AREAS, cuisines: CUISINES, diets: DIETS, allergens: TRACKED_ALLERGENS, tags: TAGS, dish_types: Object.keys(TRAITS), moods: MOODS.map(({ id, name, line, image }) => ({ id, name, line, image })), genie_mode: agentMode(), model: agentMode() === "gemini" ? config.gemini.model : null, high_value_threshold: config.highValueThreshold }); });

  const authLimit = limit(30, 60_000);
  const session = (user: User) => ({ token: auth.signToken(user.id), user });
  api.post("/auth/guest", limit(60, 60_000), async (req, res) => { res.status(201).json(session(await auth.createGuest(z.object({ city: z.enum(CITIES).optional() }).parse(req.body ?? {}).city))); });
  api.post("/auth/register", authLimit, async (req, res) => { res.status(201).json(session(await auth.register(auth.registerSchema.parse(req.body), await auth.userFromToken(req.headers.authorization)))); });
  api.post("/auth/login", authLimit, async (req, res) => { res.json(session(await auth.login(auth.loginSchema.parse(req.body)))); });
  api.post("/eval/token", limit(300, 60_000), async (req, res) => {
    if (!config.evalTokensEnabled) throw new AppError("DISABLED", "Evaluation tokens are switched off.", 404);
    res.json({ token: auth.signToken((await auth.createEvalUser(auth.evalSchema.parse(req.body ?? {}))).id) });
  });

  /* ----- everything below needs a token ----- */
  api.use(async (req, res, next) => {
    const user = await auth.userFromToken(req.headers.authorization);
    if (!user) throw new AppError("UNAUTHENTICATED", "Please log in.", 401);
    res.locals.user = user; next();
  });

  api.get("/profile", (_req, res) => { res.json(res.locals.user); });
  api.patch("/profile", async (req, res) => { res.json(await auth.updateProfile(res.locals.user, auth.profileSchema.partial().strict().parse(req.body))); });

  /* discovery */
  api.get("/restaurants", async (req, res) => {
    const f = z.object({ city: z.enum(CITIES).optional(), query: text, cuisine: z.enum(CUISINES).optional(), veg_only: bool, open_now: bool, min_rating: z.coerce.number().min(0).max(5).optional(), max_price_band: int, max_eta_minutes: int }).parse(req.query);
    res.json({ restaurants: await searchRestaurants(ctxOf(res), f) });
  });
  api.get("/restaurants/:id", async (req, res) => { res.json(await getMenu(ctxOf(res), req.params.id)); });
  api.get("/dishes", async (req, res) => {
    const f = z.object({ query: text, cuisine: z.enum(CUISINES).optional(), tag: z.enum(ALL_TAGS as [string, ...string[]]).optional(), veg_type: z.enum(["veg", "egg", "nonveg"]).optional(), jain: bool, max_price: int, spice_max: z.coerce.number().int().min(0).max(5).optional(), open_now: bool, show_blocked: bool, sort: z.enum(["rating", "price_low", "price_high", "fastest"]).default("rating"), page: z.coerce.number().int().min(1).default(1) }).parse(req.query);
    const ctx = ctxOf(res); const q = f.query?.toLowerCase();
    let list = (await cityDishes(ctx.user.city)).filter((d) =>
      (!q || d.name.toLowerCase().includes(q) || d.r_name.toLowerCase().includes(q) || d.r_cuisine.toLowerCase().includes(q)) && (!f.cuisine || d.r_cuisine === f.cuisine) && (!f.tag || TRAITS[d.base_name]?.tags.includes(f.tag))
      && (!f.veg_type || d.veg_type === f.veg_type) && (!f.jain || d.jain_friendly) && (!f.max_price || d.price <= f.max_price) && (f.spice_max === undefined || d.spice_level <= f.spice_max) && (!f.open_now || d.r_open)).map((d) => viewDish(d, ctx));
    const hidden = list.filter((d) => !d.guardian.allowed).length;
    if (!f.show_blocked) list = list.filter((d) => d.guardian.allowed);
    const by = { rating: (a: any, b: any) => b.rating - a.rating, price_low: (a: any, b: any) => a.price - b.price, price_high: (a: any, b: any) => b.price - a.price, fastest: (a: any, b: any) => a.eta_minutes - b.eta_minutes }[f.sort];
    list.sort((a, b) => Number(b.restaurant.is_open) - Number(a.restaurant.is_open) || by(a, b) || a.id.localeCompare(b.id));
    const size = 24;
    res.json({ total: list.length, hidden_by_guardian: hidden, page: f.page, pages: Math.ceil(list.length / size), dishes: list.slice((f.page - 1) * size, f.page * size) });
  });
  api.get("/dishes/:id", async (req, res) => {
    const ctx = ctxOf(res); const row = await getDishRow(req.params.id); await memory.recordView(ctx.user.id, row.id);
    const dish = viewDish(row, ctx);
    const alt = dish.guardian.allowed ? await recommend(ctx, {}, { limit: 3, similar_to: row.base_name, exclude_ids: [row.id] }) : await recommend(ctx, {}, { limit: 3, similar_to: row.base_name });
    res.json({ dish, similar: alt.results.filter((d) => d.base_name !== row.base_name) });
  });

  const refineSchema = z.object({ max_total: z.number().positive().optional(), cuisines: z.array(z.enum(CUISINES)).optional(), diet: z.enum(DIETS).optional(), spice_max: z.number().int().min(0).max(5).optional(), include_closed: z.boolean().optional(), limit: z.number().int().min(1).max(16).optional() });
  api.get("/moods", (_req, res) => { res.json({ moods: MOODS.map(({ id, name, line, image }) => ({ id, name, line, image })) }); });
  api.post("/moods/:id/discover", async (req, res) => {
    const mood = findMood(req.params.id); if (!mood) throw new AppError("MOOD_NOT_FOUND", "That mood doesn't exist.", 404);
    const { include_closed, limit: n, ...refine } = refineSchema.parse(req.body ?? {});
    const { criteria, ...rest } = await discoverMood(ctxOf(res), mood, refine, { include_closed, limit: n ?? 8 });
    res.json({ mood: { id: mood.id, name: mood.name, line: mood.line }, ...rest });
  });
  api.post("/moods/:id/chat", async (req, res) => { res.status(201).json(await startMoodChat(res.locals.user, req.params.id)); });
  api.post("/recommendations", async (req, res) => {
    const { text: q } = z.object({ text: z.string().trim().min(1).max(500) }).parse(req.body);
    const c = interpret(q); await memory.recordSearch(res.locals.user.id, q, "search");
    if (!hasSubstance(c)) return void res.json({ understood: [], results: [], relaxed: [], skipped: [], notes: [], total_matches: 0, question: "What sounds good right now: something spicy, something comforting, or something sweet?" });
    res.json({ understood: describeCriteria(c), ...(await recommend(ctxOf(res), { ...c, restaurant: undefined })) });
  });
  api.get("/home", async (_req, res) => {
    const ctx = ctxOf(res); const taste = await memory.loadTaste(ctx.user.id);
    const known = taste.cuisines.size + taste.categories.size + taste.favBases.size + taste.liked.size + taste.orderedBases.size + (ctx.user.spice_pref !== null ? 1 : 0);
    const [all, restaurants, forYou, orders] = await Promise.all([cityDishes(ctx.user.city), searchRestaurants(ctx, { open_now: true, limit: 6 }), known ? recommend(ctx, {}, { limit: 4 }) : null, commerce.listOrders(ctx, 30)]);
    // Don't repeat the personal picks in the section below them.
    const mine = new Set(forYou?.results.map((d) => d.base_name));
    const top = await recommend(ctx, { sort: "rating" }, { limit: 8, exclude_ids: all.filter((d) => mine.has(d.base_name)).map((d) => d.id) });
    const usual = memory.usualOrder(orders);
    res.json({ trending: top.results, restaurants, for_you: forYou?.results ?? null, usual: usual && { order: usual.order, times: usual.times } });
  });

  /* cart and orders */
  api.get("/cart", async (_req, res) => { res.json(await commerce.viewCart(ctxOf(res))); });
  api.post("/cart/items", async (req, res) => {
    const b = z.object({ dish_id: z.string().max(10), quantity: z.number().int().min(1).max(50).default(1), replace_cart: z.boolean().default(false) }).parse(req.body);
    const ctx = ctxOf(res);
    if (b.replace_cart) {
      // Check the new dish before emptying the old cart.
      const d = viewDish(await getDishRow(b.dish_id), ctx);
      if (d.orderable) await commerce.clearCart(ctx);
    }
    res.status(201).json(await commerce.addToCart(ctx, b.dish_id, b.quantity));
  });
  api.patch("/cart/items/:id", async (req, res) => { res.json(await commerce.addToCart(ctxOf(res), req.params.id, z.object({ quantity: z.number().int().min(0).max(50) }).parse(req.body).quantity, "set")); });
  api.delete("/cart/items/:id", async (req, res) => { res.json(await commerce.addToCart(ctxOf(res), req.params.id, 0, "set")); });
  api.delete("/cart", async (_req, res) => { res.json(await commerce.clearCart(ctxOf(res))); });
  api.post("/orders/preview", async (_req, res) => { res.json(await commerce.previewOrder(ctxOf(res))); });
  api.post("/orders", async (req, res) => {
    const b = z.object({ confirmation_id: z.string().max(100).optional(), approve_over_budget: z.boolean().optional(), approve_high_value: z.boolean().optional() }).parse(req.body ?? {});
    res.status(201).json(await commerce.placeOrder(ctxOf(res), b.confirmation_id, b));
  });
  api.get("/orders", async (_req, res) => { res.json({ orders: await commerce.listOrders(ctxOf(res)) }); });
  api.get("/orders/:id", async (req, res) => { res.json(await commerce.trackOrder(ctxOf(res), req.params.id)); });
  api.post("/orders/:id/cancel", async (req, res) => { res.json(await commerce.cancelOrder(ctxOf(res), req.params.id)); });
  api.post("/orders/:id/reorder", async (req, res) => { res.json(await commerce.reorder(ctxOf(res), req.params.id, z.object({ replace_cart: z.boolean().default(false) }).parse(req.body ?? {}).replace_cart)); });

  /* food memory */
  const pref = z.object({ kind: z.enum(["cuisine", "category", "dislike"]), value: z.string().trim().min(1).max(60) });
  const uid = (res: Response) => (res.locals.user as User).id;
  api.get("/memory", async (_req, res) => { res.json(await memory.getMemory(ctxOf(res))); });
  api.put("/memory/preferences", async (req, res) => { const p = pref.parse(req.body); await memory.setPreference(uid(res), p.kind, p.value); res.status(204).end(); });
  api.delete("/memory/preferences", async (req, res) => { const p = pref.parse(req.body); await memory.removePreference(uid(res), p.kind, p.value); res.status(204).end(); });
  api.delete("/memory/history", async (_req, res) => { await memory.clearHistory(uid(res)); res.status(204).end(); });
  api.put("/memory/feedback/:dish", async (req, res) => { await memory.setFeedback(uid(res), req.params.dish, z.object({ liked: z.boolean().nullable() }).parse(req.body).liked); res.status(204).end(); });
  const favType = z.enum(["dish", "restaurant"]);
  api.get("/favourites", async (_req, res) => { const t = await memory.loadTaste(uid(res)); res.json({ dishes: [...t.favDishes], restaurants: [...t.favRestaurants] }); });
  api.put("/favourites/:type/:id", async (req, res) => { await memory.setFavourite(uid(res), favType.parse(req.params.type), req.params.id, true); res.status(204).end(); });
  api.delete("/favourites/:type/:id", async (req, res) => { await memory.setFavourite(uid(res), favType.parse(req.params.type), req.params.id, false); res.status(204).end(); });

  /* Genie */
  api.get("/chat/:id", async (req, res) => {
    const c = await loadConversation(uid(res), req.params.id);
    if (!c) throw new AppError("CONVERSATION_NOT_FOUND", "That conversation doesn't exist.", 404);
    res.json({ conversation_id: c.id, messages: c.messages });
  });
  api.post("/chat", limit(60, 60_000), async (req, res) => {
    const b = z.object({ message: z.string().trim().min(1).max(1000), conversation_id: z.string().max(60).nullish() }).parse(req.body);
    res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" });
    const send = (e: unknown) => { if (!res.writableEnded) res.write(`data: ${JSON.stringify(e)}\n\n`); };
    try { await chat(res.locals.user, b.message, b.conversation_id ?? undefined, send); }
    catch (err) {
      if (!(err instanceof AppError)) console.error("[chat]", err);
      send({ type: "error", code: err instanceof AppError ? err.code : "INTERNAL", message: err instanceof AppError ? err.message : "Something went wrong. Nothing was ordered. Please try again." });
    }
    res.end();
  });
  api.use((_req, _res) => { throw new AppError("NOT_FOUND", "There is no such endpoint.", 404); });

  /* website */
  const dist = path.join(ROOT, "web", "dist");
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { maxAge: "1h", index: false }));
    app.get(/^(?!\/(api|mcp)).*/, (req, res, next) => (path.extname(req.path) ? next() : res.sendFile(path.join(dist, "index.html"))));
  }

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return void res.end();
    if (err instanceof AppError) return void res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    if (err instanceof z.ZodError) return void res.status(400).json({ error: { code: "INVALID_INPUT", message: err.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ") } });
    if (err?.type === "entity.parse.failed") return void res.status(400).json({ error: { code: "INVALID_JSON", message: "The request body is not valid JSON." } });
    if (err?.type === "entity.too.large") return void res.status(413).json({ error: { code: "TOO_LARGE", message: "The request is too large." } });
    console.error("[error]", err);
    res.status(500).json({ error: { code: "INTERNAL", message: "Something went wrong on our side." } });
  });
  return app;
}
