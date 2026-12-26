/**
 * Rule-based craving interpreter: turns a sentence into structured search criteria.
 * Used when Gemini is off, and for the parts that must not depend on a model (diet and allergy words).
 */
import { CUISINES, type Diet } from "../domain/types.js";
import { ALL_TAGS, TRAITS } from "../domain/traits.js";
import { normaliseAllergens } from "./guardian.js";

export interface Criteria {
  /** Tags from domain/traits.ts the person asked for. */
  want: string[];
  exclude: string[];
  dishes: string[];
  cuisines: string[];
  exclude_cuisines: string[];
  spice_min?: number; spice_max?: number;
  max_price?: number; max_total?: number; max_eta?: number; max_prep?: number;
  diet?: Diet; allergens: string[];
  quantity?: number;
  restaurant?: string;
  sort?: "price" | "rating" | "speed";
  /** Food they named that no menu here has, with what we searched for instead. */
  notes: string[];
}
export const emptyCriteria = (): Criteria => ({ want: [], exclude: [], dishes: [], cuisines: [], exclude_cuisines: [], allergens: [], notes: [] });

const NUMBER: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, couple: 2, dozen: 12 };
export const toNumber = (s: string) => NUMBER[s.toLowerCase()] ?? Number(s);
const NUM = "(\\d+|one|two|three|four|five|six|seven|eight|nine|ten)";

/** Words people use → tags. Each tag also matches itself. */
const WORDS: [RegExp, string[]][] = [
  [/\bcrisp(y|ier)?\b/, ["crispy"]], [/\bcrunch(y|ier)?\b/, ["crunchy"]], [/\b(cream(y|ier)?|silky|rich gravy)\b/, ["creamy"]], [/\bsoft|fluffy|melt.in.*mouth\b/, ["soft"]],
  [/\b(gravy|curry|curries|saucy|soup(y)?|broth)\b/, ["gravy"]], [/\b(grilled|tandoori|barbe?que|bbq|roasted|charred)\b/, ["grilled"]],
  [/\b(sweet|dessert|sugary|sweet tooth|mithai)\b/, ["sweet"]], [/\b(tangy|sour|chatpata|zesty|khatta)\b/, ["tangy"]], [/\bchees(e|y|ier)\b/, ["cheesy"]], [/\bbutter(y)?\b/, ["buttery"]],
  [/\bsmok(y|ey)\b/, ["smoky"]], [/\bnutty\b/, ["nutty"]], [/\bsavou?ry\b/, ["savoury"]], [/\bchocolat(e|ey|y)\b/, ["chocolatey"]],
  [/\b(warm|hot meal|piping hot)\b/, ["warm"]], [/\b(light|lighter|not (too )?heavy)\b/, ["light"]], [/\b(filling|hearty|heavy meal|hungry|starving|substantial)\b/, ["filling"]],
  [/\b(comfort(ing)?|cozy|cosy|homely|home.?style|sick|under the weather)\b/, ["comforting", "warm"]], [/\brain(y|ing)?|monsoon|cold (day|evening|night|weather)|winter\b/, ["warm", "comforting"]],
  [/\b(indulgent|rich|cheat day|decadent|guilty|treat myself)\b/, ["indulgent"]], [/\b(fried|deep.?fried)\b/, ["fried"]], [/\b(healthy|healthier|nutritious|wholesome|clean eating|diet food|gym)\b/, ["wholesome", "light"]],
  [/\b(shar(e|ing)|party|friends over|group)\b/, ["sharing"]], [/\b(celebrat(e|ion|ing)|birthday|anniversary|special occasion|festive)\b/, ["festive"]],
  [/\b(refreshing|cool(ing)?|chilled|summer(y)?)\b/, ["refreshing"]], [/\b(handheld|on the go|wrap|grab)\b/, ["handheld"]], [/\bsnack(s|y)?|munch(ies)?\b/, ["snack"]],
  [/\bpaneer|cottage cheese\b/, ["paneer"]], [/\bchicken\b/, ["chicken"]], [/\b(mutton|lamb|goat)\b/, ["mutton"]], [/\b(prawn|shrimp)s?\b/, ["prawn"]], [/\bcrabs?\b/, ["crab"]], [/\bfish\b/, ["fish"]],
  [/\beggs?\b/, ["egg"]], [/\brice\b/, ["rice"]], [/\bnoodles?\b/, ["noodles"]], [/\b(potato(es)?|aloo)\b/, ["potato"]], [/\b(dal|daal|lentils?)\b/, ["lentils"]], [/\b(chole|chana|chickpeas?)\b/, ["chickpeas"]],
  [/\b(bread|roti|naan|bun)\b/, ["bread"]], [/\b(veggies|vegetables?)\b/, ["vegetables"]], [/\bfruits?\b/, ["fruit"]], [/\bpeanuts?\b/, ["peanut"]], [/\bmillets?\b/, ["millet"]], [/\bquinoa\b/, ["quinoa"]], [/\bsprouts?\b/, ["sprouts"]],
  [/\bbreakfast|morning\b/, ["breakfast"]], [/\blunch\b/, ["lunch"]], [/\b(dinner|supper|tonight)\b/, ["dinner"]],
];

const CUISINE_WORDS: [RegExp, string][] = [
  [/\b(south indian|tamil|udupi)\b/, "South Indian"], [/\b(north indian|punjabi|mughlai)\b/, "North Indian"], [/\b(chinese|indo.?chinese|asian)\b/, "Chinese"],
  [/\b(street food|chaat)\b/, "Street Food"], [/\b(seafood|coastal)\b/, "Seafood"], [/\b(desserts?|sweets|mithai)\b/, "Desserts"],
];

/** Popular food that is not in the dataset, and the closest qualities to look for instead. */
const NOT_HERE: [RegExp, string, string[]][] = [
  [/\bpizzas?\b/, "pizza", ["cheesy", "bread"]], [/\bburgers?\b/, "burgers", ["handheld", "bread", "fried"]], [/\bpasta|spaghetti|lasagn\w+\b/, "pasta", ["noodles", "creamy"]], [/\bsandwich(es)?\b/, "sandwiches", ["handheld", "bread"]],
  [/\bmomos?|dumplings?\b/, "momos", ["soft", "snack"]], [/\bice.?creams?\b/, "ice cream", ["sweet", "refreshing"]], [/\bsushi|ramen\b/, "Japanese food", ["rice", "noodles"]], [/\btacos?|burritos?\b/, "Mexican food", ["handheld"]],
  [/\bsamosas?\b/, "samosas", ["crispy", "fried", "snack"]], [/\bfries\b/, "fries", ["fried", "potato", "crispy"]], [/\b(coffee|tea|chai|juice|lassi|smoothie|milkshake|beverages?|drinks?)\b/, "drinks", ["refreshing"]], [/\bsoups?\b/, "soup", ["warm", "gravy"]],
];

const singular = (w: string) => w.replace(/(biryani|dosa|idli|vada|roll|salad|brownie|paratha|curry|bowl|thali)s\b/g, "$1").replace(/curries\b/g, "curry");
const HEADS = ["biryani", "dosa", "idli", "vada", "upma", "manchurian", "paratha", "bhature", "bhatura", "makhani", "bhel", "bhaji", "dabeli", "khichdi", "chikki", "jamun", "rasmalai", "custard", "brownie", "thali", "puri", "pav", "fry", "curry", "masala", "roll", "bowl", "salad", "noodles", "josh", "chaat", "rice"];

function findDishes(text: string): string[] {
  const s = ` ${singular(text).replace(/[^a-z0-9 ]/g, " ").replace(/\bbhatura\b/g, "bhature").replace(/\s+/g, " ")} `;
  const bases = Object.keys(TRAITS);
  const clean = (b: string) => b.toLowerCase().replace(/[()]/g, "");
  // Longest full names first, so "Mysore Masala Dosa" is not read as "Masala Dosa".
  const exact: string[] = []; let rest = s;
  for (const b of [...bases].sort((a, z) => z.length - a.length)) if (rest.includes(` ${clean(b)} `)) { exact.push(b); rest = rest.replace(` ${clean(b)} `, " "); }
  if (exact.length) return exact;
  const scored = bases.map((b) => {
    const words = clean(b).split(" ");
    const hits = words.filter((w) => s.includes(` ${w} `));
    return { b, n: hits.length, head: hits.some((w) => HEADS.includes(w)) };
  }).filter((x) => x.head && x.n > 0);
  const best = Math.max(0, ...scored.map((x) => x.n));
  const top = scored.filter((x) => x.n === best);
  // One generic word such as "curry", "rice" or "masala" describes a quality, not a dish.
  if (best === 1 && /\b(curry|rice|masala|bowl|fry|chaat|roll|salad)\b/.test(s) && !/\b(biryani|dosa|idli|vada|upma|paratha|khichdi|thali|puri|pav|brownie|noodles)\b/.test(s)) return [];
  return top.map((x) => x.b);
}

const tagsIn = (s: string) => [...new Set(WORDS.filter(([re]) => re.test(s)).flatMap(([, t]) => t))];
const ALLERGEN_WORDS = "peanuts?|groundnuts?|tree.?nuts?|nuts?|almonds?|cashews?|dairy|milk|lactose|gluten|wheat|soya?|eggs?|shellfish|prawns?|shrimps?|crabs?|cheese|paneer|butter|sesame|mustard|fish";

export function interpret(input: string): Criteria {
  const c = emptyCriteria();
  let s = ` ${input.toLowerCase().replace(/[’']/g, "'").replace(/,(?=\d{3})/g, "")} `;
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => { const m = s.match(re); if (m) { fn(m); s = s.replace(m[0], " "); } return !!m; };

  // Allergies and avoidances first, so "no peanuts" never becomes a wish for peanuts.
  const allergies = new Set<string>();
  const AVOID = "peanuts?|groundnuts?|tree.?nuts?|nuts?|almonds?|cashews?|dairy|milk|lactose|gluten|wheat|soya?|eggs?|shellfish";
  const words = (list: string) => (list.match(new RegExp(`\\b(${ALLERGEN_WORDS})\\b`, "g")) ?? []).map((w) => w.replace(/[ -]/g, "_"));
  take(/\b(?:allergic to|allergy to|allergies to|intolerant to|can't (?:eat|have)|cannot (?:eat|have))\s+([a-z ,&-]+?)(?=[.;!?]|\bbut\b|$)/, (m) => {
    const known = words(m[1]);
    known.forEach((w) => allergies.add(w));
    if (!known.length) m[1].split(/,|\band\b|&/).map((w) => w.trim().split(" ")[0]).filter(Boolean).forEach((w) => allergies.add(w));
  });
  while (take(new RegExp(`\\b(${ALLERGEN_WORDS})\\s+(?:allergy|allergic|intoleran\\w+)`), (m) => allergies.add(m[1].replace(/[ -]/g, "_"))));
  while (take(new RegExp(`\\b(${AVOID})[ -]?free\\b`), (m) => allergies.add(m[1].replace(/[ -]/g, "_"))));
  while (take(new RegExp(`\\b(?:no|without|avoid|skip|minus|don'?t want|do not want)\\s+(?:any\\s+)?((?:(?:${AVOID})(?:\\s*(?:,|and|or|&)\\s*)?)+)\\b`), (m) => words(m[1]).forEach((w) => allergies.add(w))));
  c.allergens = normaliseAllergens([...allergies]);

  // Diet.
  if (take(/\bnon[ -]?veg(etarian)?\b/, () => { c.diet = "nonveg"; })) { /* a wish, applied only if the profile allows it */ }
  else if (take(/\bvegan\b/, () => { c.diet = "veg"; c.allergens = normaliseAllergens([...c.allergens, "dairy", "egg"]); c.notes.push("Menus here don't label vegan food, so I looked for vegetarian dishes with no dairy or egg listed.") })) { /* done */ }
  else if (take(/\bjain\b/, () => { c.diet = "jain"; })) { /* done */ }
  else if (take(/\begg(etarian|itarian)\b/, () => { c.diet = "eggetarian"; })) { /* done */ }
  else take(/\b(i'?m |i am )?(a )?(pure )?veg(etarian|gie)?\b(?! (manchurian|hakka|noodles|biryani|dum|thali|fried))/, () => { c.diet = "veg"; });

  // Spice.
  if (!take(/\b((?:not|no|nothing|don't want|isn't) (?:any(?:thing)? )?(too |very |so )?(spicy|hot)|less spic(y|e)|mild(er|ly)?( spicy| spiced)?|no spice|low spice|without (much )?spice)\b/, () => { c.spice_max = 2; }))
    if (!take(/\b((very|extra|super|really) (spicy|hot)|fiery|spiciest|teekha)\b/, () => { c.spice_min = 4; }))
      take(/\b(spicy|spicier|spice|masaledar)\b(?! house| cafe| point| kitchen| junction| express)/, () => { c.spice_min = 3; });

  // Limits.
  take(/\b(?:in|within|under|less than)\s+(\d+)\s*(?:min(?:ute)?s?)\b/, (m) => { c.max_eta = Number(m[1]); });
  take(/\b(?:quick(ly)?|fast|asap|in a hurry)\b/, () => { c.sort = "speed"; });
  take(/\b(?:under|below|within|less than|max(?:imum)?(?: of)?|up ?to|not more than|budget(?: is| of)?)\s*(?:₹|rs\.?|inr)?\s*(\d{2,6})(?:\s*(?:rupees|rs|bucks))?/, (m) => { c.max_total = Number(m[1]); })
    || take(/(?:₹|rs\.?\s?)(\d{2,6})\s*(?:or less|max|budget)?/, (m) => { c.max_total = Number(m[1]); });
  take(/\b(cheap(est)?|affordable|inexpensive|pocket.?friendly)\b/, () => { c.sort = "price"; });
  take(/\b(best|top.?rated|highest.?rated)\b/, () => { c.sort = "rating"; });

  // Quantity.
  take(new RegExp(`\\bfor ${NUM}(?: people| persons| of us)?\\b`), (m) => { c.quantity = toNumber(m[1]); });
  take(new RegExp(`\\b${NUM}\\s+(?=[a-z]+)(?!(more|options?|minutes?|things?|dishes|ideas|km)\\b)`), (m) => { c.quantity ??= toNumber(m[1]); });

  // A named restaurant.
  take(/\bfrom ((?:[a-z]+ )+?\d{1,3})\b/, (m) => { c.restaurant = m[1]; });

  // Other things to leave out: "I don't want fried food", "nothing heavy".
  const neg = /\b(?:no|not|nothing|without|avoid|don'?t (?:want|like|feel like)|do not (?:want|like)|hate|except|anything but|skip)\s+(?:too |very |any |so |anything |something |it |a )*([a-z-]+(?: (?:indian|food))?)/;
  for (let i = 0; i < 5; i++) if (!take(neg, (m) => {
    const cu = CUISINE_WORDS.find(([re]) => re.test(m[1]));
    if (cu) return void c.exclude_cuisines.push(cu[1]);
    if (/heavy/.test(m[1])) return void c.want.push("light");
    if (/oily|greasy/.test(m[1])) return void c.exclude.push("fried");
    const known = tagsIn(` ${m[1]} `);
    c.exclude.push(...known.slice(0, 1));
  })) break;

  for (const [re, name, tags] of NOT_HERE) if (re.test(s)) {
    c.notes.push(`No menu here has ${name}, so I looked for dishes that share its best qualities.`);
    c.want.push(...tags); s = s.replace(re, " ");
  }

  c.dishes = findDishes(s);
  for (const [re, cuisine] of CUISINE_WORDS) if (re.test(s) && !(c.dishes.length && cuisine === "Street Food")) c.cuisines.push(cuisine);
  // Words that only spell out the dish name are not extra wishes.
  let rest = singular(s);
  c.dishes.forEach((d) => d.toLowerCase().split(" ").forEach((w) => { rest = rest.replace(new RegExp(`\\b${w.replace(/[()]/g, "")}\\b`, "g"), " "); }));
  c.want = [...new Set([...c.want, ...tagsIn(rest)])].filter((t) => !c.exclude.includes(t));
  if (c.cuisines.includes("Desserts")) c.want = c.want.filter((t) => t !== "sweet");
  return c;
}

export const hasSubstance = (c: Criteria) => !!(c.want.length || c.dishes.length || c.cuisines.length || c.restaurant || c.spice_min !== undefined || c.spice_max !== undefined || c.max_total || c.max_price || c.max_eta || c.exclude.length || c.exclude_cuisines.length || c.sort || c.diet || c.allergens.length);

/** For display: what Genie understood, in plain words. */
export function describeCriteria(c: Criteria): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  if (c.dishes.length) out.push({ label: "Dish", value: c.dishes.length > 3 ? `${c.dishes.length} matching dishes` : c.dishes.join(", ") });
  if (c.want.length) out.push({ label: "Craving", value: c.want.join(", ") });
  if (c.cuisines.length) out.push({ label: "Cuisine", value: c.cuisines.join(", ") });
  if (c.spice_min !== undefined) out.push({ label: "Spice", value: c.spice_min >= 4 ? "very spicy" : "spicy" });
  if (c.spice_max !== undefined) out.push({ label: "Spice", value: c.spice_max <= 1 ? "very mild" : "mild" });
  if (c.max_total ?? c.max_price) out.push({ label: "Budget", value: `up to ₹${c.max_total ?? c.max_price}` });
  if (c.max_eta) out.push({ label: "Delivery", value: `within ${c.max_eta} min` });
  if (c.diet && c.diet !== "nonveg") out.push({ label: "Diet", value: { veg: "vegetarian", jain: "Jain", eggetarian: "eggetarian" }[c.diet] });
  if (c.allergens.length) out.push({ label: "Avoiding", value: c.allergens.join(", ").replace(/_/g, " ") });
  if (c.exclude.length || c.exclude_cuisines.length) out.push({ label: "Leaving out", value: [...c.exclude, ...c.exclude_cuisines].join(", ") });
  if (c.quantity && c.quantity > 1) out.push({ label: "Quantity", value: String(c.quantity) });
  return out;
}

export const isKnownCuisine = (c: string) => (CUISINES as readonly string[]).includes(c);
export const isKnownTag = (t: string) => ALL_TAGS.includes(t);
