/** Genie without a language model. Understands a fixed set of requests, and says so when it doesn't. */

import { TRAITS } from "../domain/traits.js";
import { getDishRow, searchRestaurants } from "../services/catalog.js";
import { listOrders, viewCart } from "../services/commerce.js";
import { allergenLabel, describeRestrictions, restrictionsOf } from "../services/guardian.js";
import { describeCriteria, emptyCriteria, hasSubstance, interpret, toNumber, type Criteria } from "../services/interpret.js";
import { getMemory, usualOrder } from "../services/memory.js";
import { recommend, type RecommendResult } from "../services/recommend.js";
import { config } from "../config.js";
import { isApproval, isRefusal, isYes, type Session } from "./session.js";

const rs = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const NUM = "(\\d+|one|two|three|four|five|six|seven|eight|nine|ten)";
const list = (a: string[], word = "and") => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} ${word} ${a.at(-1)}`);

export async function runRules(s: Session): Promise<string> {
  const text = s.userText.trim(); const t = text.toLowerCase(); const c = s.convo;
  const suggest = (...x: string[]) => { s.attachments.suggestions = x; };

  /* ----- answers to a question Genie asked ----- */
  const offer = c.offer; c.offer = undefined;
  if (offer && isYes(text)) {
    if (offer.type === "replace_cart") return repeat(s, offer.order_id, true);
    if (offer.type === "cancel") {
      const r = await s.call("cancel_order", { order_id: offer.order_id });
      return r.ok ? `Order ${offer.order_id} is cancelled.` : r.error.message;
    }
    if (offer.type === "swap_cart") await s.call("clear_cart");
    return addAndPreview(s, offer.dish_id, offer.quantity);
  }
  if (c.pending && isRefusal(text)) { c.pending = undefined; suggest("Show my cart", "Something else"); return "No problem, nothing was ordered. Your cart is still there if you want to change it."; }
  if (isRefusal(text) && t.length < 20) return "Okay. What would you like instead?";

  /* ----- orders and cart ----- */
  if (/\bcancel\b.*\border\b|\bcancel it\b/.test(t)) {
    const id = text.match(/TG-[0-9A-F]+/i)?.[0].toUpperCase();
    const r = await s.call("track_order", id ? { order_id: id } : {});
    if (!r.ok) return r.error.message;
    if (r.data.status === "CANCELLED") return `Order ${r.data.order_id} is already cancelled.`;
    if (!r.data.can_cancel) return `Order ${r.data.order_id} is already ${status(r.data.status)}, so it can't be cancelled.`;
    c.offer = { type: "cancel", order_id: r.data.order_id }; suggest("Yes, cancel it", "No, keep it");
    return `Cancel order ${r.data.order_id} from ${r.data.restaurant.name} (${rs(r.data.total)})?`;
  }
  if (/\b(track|where('s| is)|status of|how long)\b.*\b(order|food|delivery)\b|^track\b/.test(t)) {
    const r = await s.call("track_order", { order_id: text.match(/TG-[0-9A-F]+/i)?.[0].toUpperCase() });
    if (!r.ok) return r.error.message;
    if (r.data.status === "CANCELLED") return `Order ${r.data.order_id} was cancelled.`;
    return r.data.status === "DELIVERED" ? `Order ${r.data.order_id} from ${r.data.restaurant.name} has been delivered. Enjoy!` : `Your order from ${r.data.restaurant.name} is ${status(r.data.status)}. It should reach you in about ${r.data.eta_minutes} minutes.`;
  }
  if (/\b(clear|empty)\b.*\bcart\b/.test(t)) { await s.call("clear_cart"); return "Your cart is empty now. What are you in the mood for?"; }
  if (/\b(show|view|see|what'?s in|open|check)\b.*\bcart\b|^(my )?cart$/.test(t)) {
    const r = await s.call("view_cart");
    if (!r.ok) return r.error.message;
    if (!r.data.items.length) { suggest("Surprise me", "Comfort food under ₹300"); return "Your cart is empty. Tell me what you're craving and I'll find something."; }
    suggest("Checkout", "Clear my cart");
    return `You have ${r.data.item_count} item${r.data.item_count > 1 ? "s" : ""} from ${r.data.restaurant.name}, ${rs(r.data.total)} in total.${r.data.problems.length ? ` Please note: ${r.data.problems.map((p: any) => p.message).join(" ")}` : ""}`;
  }
  if (/\b(check ?out|preview|place (the|my|an) order|ready to order|order (this|it|that|now))\b/.test(t) || (isApproval(text) && (await cartHasItems(s)))) return preview(s);
  if (isYes(text) && t.length < 25) { suggest("Something spicy", "Comforting and mild", "Surprise me"); return "Yes to what? Tell me what you're craving and I'll find it."; }

  /* ----- food memory ----- */
  if (/\b(my|the) usual\b(?! favou?rites)|\breorder\b|\border again\b|\brepeat my\b/.test(t)) {
    const usual = usualOrder(await listOrders(s.ctx));
    if (!usual) { suggest("Surprise me", "What's popular?"); return "You haven't ordered yet, so I don't have a usual for you. Once you've ordered, I'll remember it."; }
    return repeat(s, usual.order.order_id, false);
  }
  if (/\bwhat do i (usually|normally|often)\b|\bwhat('s| is) my usual\b/.test(t)) {
    const r = await s.call("get_food_memory");
    if (!r.ok) return r.error.message;
    const o = r.data.observed;
    if (!o.usual) return "You haven't ordered yet, so I can't tell. I only go by your real orders.";
    suggest("Order my usual", "Something different from my usual");
    return `Going by your ${o.order_count} order${o.order_count > 1 ? "s" : ""}, you go for ${list(o.frequent_dishes.slice(0, 3).map((d: any) => d.dish))}. You typically spend about ${rs(o.typical_spend)}.`;
  }
  if (/\b(favou?rite|saved) restaurants?\b/.test(t)) {
    const r = await s.call("get_food_memory");
    const favs = r.ok ? r.data.favourite_restaurants : [];
    if (!favs.length) return "You haven't saved any restaurants yet. Tap the heart on one you like and I'll keep it here.";
    return `You've saved ${list(favs.map((f: any) => `${f.name} (${f.is_open ? "open" : "closed"})`))}. You can open them from My Favourites.`;
  }
  const wantsDifferent = /\bdifferent (from|to|than)\b.*\b(usual|normal|eat|order)|\bsomething (new|different)\b/.test(t);
  if (wantsDifferent) {
    c.criteria = { ...emptyCriteria(), max_total: c.criteria?.max_total }; c.seen = [];
    return suggestDishes(s, c.criteria, { different_from_usual: true }, "Here's something outside your usual");
  }
  const similar = t.match(/\bsimilar to (my |the )?(last|previous|recent) (order|meal)|\bsimilar to (my |the )?favou?rite/);
  if (similar) {
    const m = await getMemory(s.ctx);
    const fromFav = /favou?rite/.test(similar[0]);
    const last = (await listOrders(s.ctx)).find((o) => o.status !== "CANCELLED");
    const name = fromFav ? m.favourites.dishes[0]?.base_name : last?.items[0]?.name.replace(/ \((Regular|Large|Special|Combo)\)$/, "");
    if (!name) return fromFav ? "You haven't saved a favourite dish yet. Tap the heart on one and ask me again." : "You haven't ordered yet, so there's nothing to compare with. Tell me what you're craving instead.";
    c.criteria = emptyCriteria(); c.seen = [];
    return suggestDishes(s, c.criteria, { similar_to: name, exclude_ids: fromFav ? m.favourites.dishes.map((d) => d.id) : last!.items.map((i) => i.dish_id) }, `Close to ${name}`);
  }

  /* ----- changing what is in the cart ----- */
  const makeIt = t.match(new RegExp(`\\b(?:make|change) (?:it|that|this|them)(?: to)? ${NUM}\\b|^${NUM} of (?:them|those|that|it)\\b`));
  if (makeIt) {
    const n = toNumber(makeIt[1] ?? makeIt[2]);
    const cart = await s.call("view_cart");
    if (!cart.ok || !cart.data.items.length) {
      delete s.attachments.cart;
      if (c.shown.length) { const first = s.convo.shown[0]; return addAndPreview(s, first, n); }
      suggest("Something spicy and cheesy", "Biryani under ₹300", "Surprise me");
      return `Happy to. ${n} of what, though? Your cart is empty, so tell me which dish you'd like.`;
    }
    if (cart.data.items.length > 1) { suggest(...cart.data.items.slice(0, 3).map((i: any) => `Make ${i.name} ${n}`)); return `Which one should I change to ${n}: ${list(cart.data.items.map((i: any) => i.name), "or")}?`; }
    const r = await s.call("add_to_cart", { dish_id: cart.data.items[0].dish_id, quantity: n, mode: "set" });
    return r.ok ? preview(s, `Done, ${n} × ${cart.data.items[0].name}.`) : r.error.message;
  }
  const change = t.match(new RegExp(`^(?:make|change) (?:the )?(.+?) (?:to )?${NUM}$`)) ?? t.match(/^(remove|delete|take out|drop) (?:the )?(.+?)(?: from (?:my|the) cart)?$/);
  if (change) {
    const cart = await s.call("view_cart"); const removing = /^(remove|delete|take|drop)/.test(change[1]);
    const item = cart.ok ? matchItem(cart.data.items, removing ? change[2] : change[1]) : undefined;
    if (item) {
      const r = await s.call("add_to_cart", { dish_id: item.dish_id, quantity: removing ? 0 : toNumber(change[2]), mode: "set" });
      if (!r.ok) return r.error.message;
      return removing ? `Removed ${item.name}. ${r.data.items.length ? `Your total is now ${rs(r.data.total)}.` : "Your cart is empty now."}` : preview(s, `Done, ${change[2]} × ${item.name}.`);
    }
    if (removing) return "I couldn't find that in your cart.";
    delete s.attachments.cart;
  }
  const replace = t.match(/^(?:replace|swap) (?:the |my )?(.+?)(?: dish)? (?:with|for) (.+)$/);
  if (replace) {
    const cart = await s.call("view_cart"); delete s.attachments.cart;
    const item = cart.ok ? matchItem(cart.data.items, replace[1]) : undefined;
    if (!item) return `I couldn't find "${replace[1]}" in your cart. Which item should I replace?`;
    const crit = interpret(replace[2]);
    if (/less spicy|milder/.test(replace[2])) { crit.spice_max = Math.max(0, item.spice_level - 1); delete crit.spice_min; }
    if (/cheaper/.test(replace[2])) crit.max_total = item.price - 1;
    // Same restaurant, so the swap can go in the same order.
    const res = await s.call("get_menu", { restaurant_id: cart.ok ? cart.data.restaurant.id : "", only_compatible: true });
    if (!res.ok) return res.error.message;
    const inCart = new Set(cart.ok ? cart.data.items.map((i: any) => i.dish_id) : []);
    const picks = res.data.dishes.filter((d: any) => d.orderable && !inCart.has(d.id) && (crit.spice_max === undefined || d.spice_level <= crit.spice_max) && (crit.spice_min === undefined || d.spice_level >= crit.spice_min) && (!crit.max_total || d.price <= crit.max_total)
      && (!crit.dishes.length || crit.dishes.includes(d.base_name)) && crit.want.every((w) => TRAITS[d.base_name]?.tags.includes(w))).sort((a: any, b: any) => b.rating - a.rating);
    if (!picks.length) return `${cart.ok ? cart.data.restaurant.name : "That restaurant"} has nothing like that which suits you, so I left ${item.name} in your cart.`;
    const add = await s.call("add_to_cart", { dish_id: picks[0].id, quantity: item.quantity });
    if (!add.ok) return add.error.message;
    await s.call("add_to_cart", { dish_id: item.dish_id, quantity: 0, mode: "set" });
    return preview(s, `I swapped ${item.name} for ${picks[0].name} (spice ${picks[0].spice_level}/5).`);
  }
  const pick = t.match(/\b(?:add|order|get|take|i'?ll (?:have|take)|give me|choose|go with)\b.*?\b(first|second|third|fourth|last|1st|2nd|3rd|4th)\b/) ?? t.match(/^(?:the )?(first|second|third|fourth|last) (?:one|dish|option)\b/);
  const idMatch = text.match(/\bD\d{4}\b/i)?.[0].toUpperCase();
  if (idMatch && /\b(add|order|get|take)\b/i.test(t)) return addAndPreview(s, idMatch, quantityIn(t));
  if ((pick && c.shown.length) || (/^(add|order|get|i'?ll (have|take)) (it|that|this)( one)?( to (my|the) cart)?( please)?$/.test(t) && c.shown.length)) {
    const index = pick ? { first: 0, "1st": 0, second: 1, "2nd": 1, third: 2, "3rd": 2, fourth: 3, "4th": 3, last: c.shown.length - 1 }[pick[1]]! : 0;
    if (!c.shown[index]) return `I only showed ${c.shown.length}. Which one would you like?`;
    return addAndPreview(s, c.shown[index], quantityIn(t));
  }

  /* ----- small talk ----- */
  if (/^(hi|hello|hey|namaste|good (morning|afternoon|evening))\b[\s\w!.]{0,12}$/.test(t)) { suggest("Something spicy and cheesy", "Comfort food under ₹300", "Surprise me"); return `Hello${s.ctx.user.kind === "member" ? `, ${s.ctx.user.name.split(" ")[0]}` : ""}! What are you craving today?`; }
  if (/^(thanks|thank you|thx|great|awesome|cool)\b/.test(t) && t.length < 40) return "You're welcome. Enjoy your food!";
  if (/^(help|what can you do)/.test(t)) { suggest("Something crispy and spicy", "Order my usual", "Track my order"); return "Tell me a craving, a mood, a budget or a dish, and I'll find real dishes near you that suit your diet. I can also manage your cart, repeat your usual and track orders. I never place an order until you say yes."; }

  /* ----- a craving, or a change to the last one ----- */
  const now = interpret(text);
  // Restrictions said in chat apply for the rest of this chat. They are not saved to the profile.
  const newAllergens = now.allergens.filter((a) => !s.ctx.user.allergens.includes(a) && !c.extra.allergens?.includes(a));
  if (now.allergens.length) c.extra.allergens = [...new Set([...(c.extra.allergens ?? []), ...now.allergens])];
  if (now.diet && now.diet !== "nonveg") c.extra.diet = now.diet;
  s.ctx.extra = c.extra;

  const prev = c.criteria; let crit = now; let lead = ""; let opts: Record<string, unknown> = {};
  const more = /\b(more|other|another|else)\b.*\b(option|options|dish|dishes|one|ones|choices?|ideas?)?\b|\bshow me more\b|\bshuffle\b/.test(t) && !now.dishes.length;
  const refining = !!prev && !now.dishes.length && !/\bsurprise\b/.test(t) && (more || /\b(less|cheaper|healthier|lighter|milder|spicier|instead|also|faster|quicker)\b/.test(t) || !now.want.length);
  if (refining && prev) {
    crit = merge(prev, now);
    const last = c.shown.length ? (await Promise.all(c.shown.map((id) => getDishRow(id).catch(() => null)))).filter((d) => d !== null) : [];
    if (/\b(less spicy|milder|not so spicy|mild)\b/.test(t)) { const top = last.length ? Math.max(...last.map((d) => d.spice_level)) : prev.spice_max ?? 3; crit.spice_max = Math.max(0, Math.min(2, top - 1)); delete crit.spice_min; lead = "Turned the heat down"; }
    else if (/\b(spicier|more spicy)\b/.test(t)) { const top = last.length ? Math.max(...last.map((d) => d.spice_level)) : 2; crit.spice_min = Math.min(5, Math.max(3, top)); delete crit.spice_max; lead = "Turned the heat up"; }
    if (/\bcheaper|less expensive\b/.test(t)) {
      const low = last.length ? Math.min(...last.map((d) => d.price)) : crit.max_total ?? 300;
      crit.max_price = low - 1; crit.sort = "price"; lead = `These are all under ${rs(low)}`;
    }
    if (/\bhealthier|lighter\b/.test(t)) { crit.want = [...new Set([...crit.want.filter((x) => !["indulgent", "fried", "buttery", "filling"].includes(x)), "wholesome", "light"])]; crit.exclude = [...new Set([...crit.exclude, "fried"])]; crit.dishes = []; crit.cuisines = now.cuisines; lead = "Lighter picks in the same spirit"; }
    if (more) { opts.exclude_ids = c.seen; const n = t.match(new RegExp(`\\b${NUM} more\\b`)); if (n) opts.limit = Math.min(8, toNumber(n[1])); lead = "A few more"; }
    else c.seen = [];
  } else {
    // A new craving keeps the limits already given in this chat, but not the old dish or flavours.
    if (prev && hasSubstance(now)) { crit.max_total ??= prev.max_total; crit.exclude = [...new Set([...crit.exclude, ...prev.exclude.filter((x) => !now.want.includes(x))])]; }
    c.seen = [];
  }

  if (/\bsurprise me|anything|whatever\b/.test(t) && !crit.restaurant && !crit.dishes.length && !refining) {
    c.criteria = crit; const r = await s.call("discover_by_mood", { mood: "surprise", max_total: crit.max_total });
    suggest("Shuffle again", "Something lighter", "Anything cheaper?");
    return r.ok && r.data.results.length ? `Here's a surprise mix${crit.max_total ? ` under ${rs(crit.max_total)}` : ""}. Does anything catch your eye?` : "I couldn't find anything open that fits right now. Want to raise the budget a little?";
  }
  if (!hasSubstance(crit) || (!crit.want.length && !crit.dishes.length && !crit.cuisines.length && !crit.restaurant && crit.spice_min === undefined && crit.spice_max === undefined && !crit.max_total && !crit.max_eta && !crit.max_price && !crit.sort && !crit.exclude.length && !now.diet && !now.allergens.length)) {
    suggest("Something spicy", "Comforting and mild", "A sweet treat", "Surprise me");
    return "I'd love to help. What sounds good right now: something spicy, something comforting, or something sweet?";
  }

  if (crit.restaurant && !/^R\d{3}$/.test(crit.restaurant)) {
    const name = crit.restaurant; const known = await searchRestaurants(s.ctx, { query: name });
    if (!known.length) {
      const words = name.replace(/\d+/g, "").trim();
      const near = await s.call("search_restaurants", { query: words, open_now: true, limit: 3 });
      const near2 = near.ok && near.data.restaurants.length ? near.data.restaurants : [];
      c.criteria = undefined;
      const picks = await s.call("recommend_dishes", { limit: 4 });
      if (near2.length) suggest(...near2.slice(0, 3).map((r: any) => `Best dish from ${r.name}`)); else suggest("Surprise me");
      return `I can't find a restaurant called ${title(name)} in ${s.ctx.user.city}.${near2.length ? ` The closest names are ${list(near2.map((r: any) => r.name), "and")}. Would one of those do?` : ""}${picks.ok && picks.data.results.length ? " Here are some well-rated dishes nearby that suit you, if you'd like one of those instead." : ""}`;
    }
    crit.restaurant = known[0].id;
    if (!known[0].is_open) { crit.restaurant = undefined; crit.cuisines = [known[0].cuisine]; lead = `${known[0].name} is closed and isn't taking orders. Here's similar food from places that are open`; }
  }

  c.criteria = crit;
  if (refining && prev) {
    const out = await suggestDishes(s, crit, opts, lead);
    if (s.attachments.cards?.length) return out + restrictionNote(newAllergens);
    // A dead end should not trap the rest of the chat, so go back to what worked.
    c.criteria = { ...prev, allergens: crit.allergens };
    if (/\bcheaper|less expensive\b/.test(t)) { suggest("Something different", "Three more options"); return "Those were already the cheapest I can find for this. Want to try a different craving?"; }
    return out + restrictionNote(newAllergens);
  }
  const wantsOrder = /\b(order|get me|buy|deliver|send me|i'?ll have)\b/.test(t) || (now.dishes.length > 0 && !!now.quantity);
  const note = restrictionNote(newAllergens);
  if (wantsOrder) return orderFlow(s, crit, lead, note);
  return (await suggestDishes(s, crit, opts, lead)) + note;
}

const restrictionNote = (a: string[]) => (a.length ? ` I'll avoid ${list(a.map(allergenLabel))} for this chat. To make that permanent, add it in your profile.` : "");
const status = (x: string) => x.toLowerCase().replace(/_/g, " ").replace("placed", "placed and waiting for the restaurant");
const title = (x: string) => x.replace(/\b[a-z]/g, (m) => m.toUpperCase());
const quantityIn = (t: string) => { const m = t.match(new RegExp(`\\b${NUM}\\b(?! ?(?:st|nd|rd|th))`)); return m && !/first|second|third/.test(m[1]) && !/\bd\d{4}\b/.test(t) ? Math.min(50, toNumber(m[1])) || 1 : 1; };
const cartHasItems = async (s: Session) => { return (await viewCart(s.ctx)).items.length > 0; };
const matchItem = (items: any[], words: string) => {
  const w = words.toLowerCase().split(/\s+/).filter((x) => x.length > 2 && !["the", "dish", "one"].includes(x));
  return items.map((i) => ({ i, n: w.filter((x) => i.name.toLowerCase().includes(x.replace(/s$/, ""))).length })).filter((x) => x.n).sort((a, b) => b.n - a.n)[0]?.i;
};

function merge(prev: Criteria, now: Criteria): Criteria {
  const out: Criteria = { ...prev, notes: now.notes };
  out.want = [...new Set([...prev.want, ...now.want])].filter((x) => !now.exclude.includes(x));
  out.exclude = [...new Set([...prev.exclude.filter((x) => !now.want.includes(x)), ...now.exclude])];
  out.exclude_cuisines = [...new Set([...prev.exclude_cuisines, ...now.exclude_cuisines])];
  if (now.cuisines.length) { out.cuisines = now.cuisines; out.dishes = []; }
  if (now.exclude.length) out.dishes = prev.dishes.filter((d) => !TRAITS[d]?.tags.some((x) => now.exclude.includes(x)));
  if (now.spice_min !== undefined) { out.spice_min = now.spice_min; delete out.spice_max; }
  if (now.spice_max !== undefined) { out.spice_max = now.spice_max; delete out.spice_min; }
  for (const k of ["max_total", "max_eta", "sort", "quantity", "restaurant"] as const) if (now[k] !== undefined) (out as any)[k] = now[k];
  if (now.max_total) delete out.max_price;
  out.allergens = [...new Set([...prev.allergens, ...now.allergens])];
  return out;
}

const toolArgs = (k: Criteria) => Object.fromEntries(Object.entries({ want: k.want, exclude: k.exclude, dishes: k.dishes.slice(0, 8), cuisines: k.cuisines, exclude_cuisines: k.exclude_cuisines, spice_min: k.spice_min, spice_max: k.spice_max, max_total: k.max_total ?? k.max_price, quantity: k.quantity, max_eta: k.max_eta, sort: k.sort }).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)));

async function find(s: Session, k: Criteria, opts: Record<string, unknown>): Promise<RecommendResult | string> {
  s.attachments.understood = describeCriteria(k);
  if (k.restaurant) {
    const r = await s.call("get_menu", { restaurant_id: k.restaurant, only_compatible: true });
    if (!r.ok) return r.error.message;
  }
  const args = { ...toolArgs(k), ...opts };
  if (k.restaurant) {
    const data = await recommend(s.ctx, k, { limit: 4, exclude_ids: opts.exclude_ids as string[] });
    s.attachments.cards = data.results; s.convo.shown = data.results.map((d) => d.id);
    return data;
  }
  const r = await s.call("recommend_dishes", args);
  return r.ok ? r.data : r.error.message;
}

async function suggestDishes(s: Session, k: Criteria, opts: Record<string, unknown> = {}, lead = ""): Promise<string> {
  const r = await find(s, k, opts);
  if (typeof r === "string") return r;
  const s2 = s.attachments;
  s2.suggestions = ["Make it less spicy", "Anything cheaper?", "Three more options"].filter((x) => !(x.includes("spicy") && k.spice_max !== undefined));
  const notes = k.notes.join(" ");
  const blocked = r.skipped.length && (k.dishes.length || r.relaxed.length || r.results.length === 0) ? `I skipped ${r.skipped.slice(0, 2).map((x) => x.reason.replace(/\.$/, "").replace(/: /, " because ")).join(", and ")}. ` : "";
  const applied = describeRestrictions(restrictionsOf(s.ctx));
  if (!r.results.length) {
    const have = k.cuisines.length ? await searchRestaurants(s.ctx, { cuisine: k.cuisines[0] }) : null;
    const none = have && !have.length ? `There are no ${k.cuisines[0].toLowerCase().replace(/s$/, "")} places in ${s.ctx.user.city} on Twiggy Genie. ` : "";
    s2.suggestions = ["Surprise me", ...(k.max_total ? [`Under ₹${k.max_total * 2}`] : []), "Something comforting"];
    if (opts.exclude_ids) return "That's everything I can find for this craving right now. Want to change something, like the cuisine or the budget?";
    const cap = k.max_total ?? k.max_price ?? s.ctx.user.budget;
    return `${notes ? `${notes} ` : ""}${none}${blocked}I ${none ? "also " : ""}couldn't find anything open in ${s.ctx.user.city} that fits${applied ? ` ${applied}` : ""}${cap ? ` within ${rs(cap)}` : ""}. Would you like to change something?`;
  }
  const n = r.results.length; const top = r.results[0];
  const head = r.relaxed.length ? `${k.dishes.length && !r.skipped.length ? `I couldn't find ${list(k.dishes.slice(0, 2), "or")} in ${s.ctx.user.city} right now` : `I couldn't match ${list(r.relaxed.filter(Boolean))}`}, so here ${n === 1 ? "is the closest option" : `are the ${n} closest options`}`
    : lead || (n === 1 ? "I found one good match" : `Here are ${n} that fit`);
  return `${notes ? `${notes} ` : ""}${blocked}${head}. ${applied && !lead ? `They all fit your needs (${applied}). ` : ""}My first pick is ${top.name} from ${top.restaurant.name} at ${rs(top.price)}, about ${top.eta_minutes} min away.`;
}

async function orderFlow(s: Session, k: Criteria, lead: string, note: string): Promise<string> {
  let r = await find(s, k, {}); let over = false;
  if (typeof r === "string") return r;
  // Asked for a quantity the saved budget can't cover: show it, but never quietly.
  if (!r.results.length && !k.max_total && s.ctx.user.budget && (k.quantity ?? 1) > 1) {
    r = await recommend(s.ctx, k, { limit: 4, ignore_profile_budget: true }); over = true;
    s.attachments.cards = r.results; s.convo.shown = r.results.map((d) => d.id);
  }
  const top = r.results[0]; const qty = k.quantity ?? 1;
  if (!top || r.relaxed.length || r.skipped.length && k.dishes.length) {
    if (!top) return (await suggestDishes(s, k, {}, lead)) + note;
    const total = top.price * qty;
    const why = r.skipped.length ? `I can't order that: ${r.skipped[0].reason.replace(/\.$/, "")}.` : `I couldn't find ${k.dishes.length ? list(k.dishes.slice(0, 2), "or") : list(r.relaxed)} in ${s.ctx.user.city} right now.`;
    const cost = qty > 1 ? ` ${qty} of them would be ${rs(total)}${s.ctx.user.budget && total > s.ctx.user.budget ? `, which is over your ${rs(s.ctx.user.budget)} budget` : ""}${total > config.highValueThreshold ? `. Orders above ${rs(config.highValueThreshold)} also need a second yes from you` : ""}.` : "";
    s.convo.offer = { type: "add", dish_id: top.id, quantity: qty }; s.attachments.suggestions = ["Yes, go with that", "Something else"];
    return `${why} The closest I can offer is ${top.name} from ${top.restaurant.name} at ${rs(top.price)}.${cost} Shall I go with that, or would you like something else?${note}`;
  }
  const cart = await s.call("view_cart"); delete s.attachments.cart;
  if (cart.ok && cart.data.restaurant && cart.data.restaurant.id !== top.restaurant.id) {
    s.convo.offer = { type: "swap_cart", dish_id: top.id, quantity: qty }; s.attachments.suggestions = ["Yes, start a new cart", "No, keep my cart"];
    return `My pick is ${top.name} from ${top.restaurant.name} at ${rs(top.price)}. Your cart has food from ${cart.data.restaurant.name}, and one order can only come from one place. Shall I start a new cart?${note}`;
  }
  const said = await addAndPreview(s, top.id, qty, `${lead ? `${lead}. ` : ""}I picked ${qty > 1 ? `${qty} × ` : ""}${top.name} from ${top.restaurant.name}. ${top.reason}`);
  return said + (over ? ` This is over your ${rs(s.ctx.user.budget!)} budget.` : "") + note;
}

async function addAndPreview(s: Session, dishId: string, qty: number, lead?: string): Promise<string> {
  const r = await s.call("add_to_cart", { dish_id: dishId, quantity: qty });
  if (r.ok) return preview(s, lead ?? `Added ${qty > 1 ? `${qty} × ` : ""}${r.data.items.find((i: any) => i.dish_id === dishId)?.name}.`);
  if (r.error.code === "DIFFERENT_RESTAURANT") {
    s.convo.offer = { type: "swap_cart", dish_id: dishId, quantity: qty }; s.attachments.suggestions = ["Yes, start a new cart", "No, keep my cart"];
    return `${r.error.message} Shall I start a new cart with this instead?`;
  }
  return r.error.message;
}

async function preview(s: Session, lead = ""): Promise<string> {
  const r = await s.call("preview_order");
  if (!r.ok) return `${lead ? `${lead} ` : ""}${r.error.message}`;
  const p = r.data; s.attachments.suggestions = ["Yes, place the order", "Show my cart"];
  const extra = p.extra_approvals_required.length ? ` Please note: that's ${list([p.extra_approvals_required.includes("over_budget") ? `over your ${rs(p.budget)} budget` : "", p.extra_approvals_required.includes("high_value") ? `above ${rs(config.highValueThreshold)}, so I'll ask you twice` : ""].filter(Boolean))}.` : "";
  const cap = s.convo.criteria?.max_total; const past = cap && p.total > cap ? ` That's over the ${rs(cap)} you mentioned earlier.` : "";
  return `${lead ? `${lead} ` : ""}The total is ${rs(p.total)}, delivered to ${p.delivery_address} in about ${p.eta_minutes} minutes.${past}${extra} Shall I place the order?`;
}

async function repeat(s: Session, orderId: string, replaceCart: boolean): Promise<string> {
  const r = await s.call("repeat_order", { order_id: orderId, replace_cart: replaceCart });
  if (!r.ok) {
    if (r.error.code === "CART_NOT_EMPTY") { s.convo.offer = { type: "replace_cart", order_id: orderId }; s.attachments.suggestions = ["Yes, replace it", "No, keep my cart"]; return "You already have something in your cart. Shall I replace it with your usual?"; }
    return r.error.message;
  }
  const { preview: p, changes, skipped } = r.data;
  s.attachments.suggestions = ["Yes, place the order", "Something different today"];
  return [`Your usual from ${p.restaurant.name}, checked against today's menu.`, ...changes, ...skipped, `The total is ${rs(p.total)}, delivered in about ${p.eta_minutes} minutes.`, p.extra_approvals_required.length ? "That needs a second yes from you, because it's over a limit." : "", "Shall I place the order?"].filter(Boolean).join(" ");
}
