/**
 * Smart Dietary Guardian.
 *
 * The single place that decides whether a dish is allowed for a person. Everything that shows, adds, previews or
 * orders a dish calls this. It reads only trusted fields and never looks at descriptions or model output.
 */
import type { Ctx, Diet, Dish, ExtraRestrictions, User } from "../domain/types.js";
import { TRACKED_ALLERGENS } from "../domain/types.js";

const SYNONYMS: Record<string, string[]> = {
  peanut: ["peanut"], groundnut: ["peanut"], nut: ["peanut", "tree_nut"], tree_nut: ["tree_nut"], treenut: ["tree_nut"],
  almond: ["tree_nut"], cashew: ["tree_nut"], walnut: ["tree_nut"], pistachio: ["tree_nut"],
  dairy: ["dairy"], milk: ["dairy"], lactose: ["dairy"], cheese: ["dairy"], paneer: ["dairy"], butter: ["dairy"], ghee: ["dairy"],
  gluten: ["gluten"], wheat: ["gluten"], maida: ["gluten"], soy: ["soy"], soya: ["soy"], egg: ["egg"],
  shellfish: ["shellfish"], prawn: ["shellfish"], shrimp: ["shellfish"], crab: ["shellfish"], lobster: ["shellfish"],
};

/** Maps what a person typed to tracked allergens. Unknown words are kept, because they must not be ignored. */
export function normaliseAllergens(input: string[]): string[] {
  const out = new Set<string>();
  for (const raw of input) {
    const key = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (!key) continue;
    const hit = SYNONYMS[key] ?? SYNONYMS[key.replace(/s$/, "")];
    (hit ?? [key]).forEach((a) => out.add(a));
  }
  return [...out].sort();
}

export const allergenLabel = (a: string) => (a === "tree_nut" ? "tree nuts" : a === "peanut" ? "peanuts" : a === "egg" ? "egg" : a.replace(/_/g, " "));
const isTracked = (a: string) => (TRACKED_ALLERGENS as readonly string[]).includes(a);

/** A second safety net: the name plainly says what is in it, even if the allergen list does not. */
const NAME_HINTS: [RegExp, string][] = [
  [/peanut|groundnut/i, "peanut"], [/paneer|butter|makhani|malai|cheese|custard/i, "dairy"], [/\begg\b/i, "egg"],
  [/prawn|crab|shrimp|lobster/i, "shellfish"], [/noodle|paratha|bhature|\bpav\b|brownie|\broll\b/i, "gluten"], [/cashew|almond|badam|pista/i, "tree_nut"],
];

const STRICTNESS: Record<Diet, number> = { nonveg: 0, eggetarian: 1, veg: 2, jain: 3 };
export const stricterDiet = (a: Diet, b?: Diet): Diet => (b && STRICTNESS[b] > STRICTNESS[a] ? b : a);

export interface Restrictions { diet: Diet; allergens: string[] }
export function restrictionsFor(user: Pick<User, "diet" | "allergens">, extra?: ExtraRestrictions): Restrictions {
  return {
    diet: stricterDiet(user.diet, extra?.diet),
    allergens: normaliseAllergens([...user.allergens, ...(extra?.allergens ?? [])]),
  };
}
export const restrictionsOf = (ctx: Ctx) => restrictionsFor(ctx.user, ctx.extra);

export type ReasonCode = "DIET" | "JAIN" | "ALLERGEN" | "ALLERGEN_POSSIBLE" | "ALLERGEN_UNKNOWN" | "ALLERGEN_UNTRACKED";
export interface Verdict { allowed: boolean; reasons: { code: ReasonCode; message: string; allergen?: string }[]; caution: string | null }

const DIET_WORD: Record<Diet, string> = { veg: "vegetarian", jain: "Jain", eggetarian: "eggetarian", nonveg: "non-vegetarian" };

export function checkDish(dish: Pick<Dish, "name" | "veg_type" | "jain_friendly" | "allergens">, r: Restrictions): Verdict {
  const reasons: Verdict["reasons"] = [];
  const kind = dish.veg_type === "egg" ? "contains egg" : dish.veg_type === "nonveg" ? "is non-vegetarian" : "";

  if (r.diet === "veg" && dish.veg_type !== "veg") reasons.push({ code: "DIET", message: `it ${kind} and your diet is vegetarian` });
  if (r.diet === "eggetarian" && dish.veg_type === "nonveg") reasons.push({ code: "DIET", message: `it ${kind} and your diet is eggetarian` });
  if (r.diet === "jain" && (!dish.jain_friendly || dish.veg_type !== "veg"))
    reasons.push({ code: "JAIN", message: "the restaurant has not marked it Jain-friendly" });

  for (const a of r.allergens) {
    const label = allergenLabel(a);
    if (!isTracked(a)) reasons.push({ code: "ALLERGEN_UNTRACKED", allergen: a, message: `restaurants here do not report ${label}, so it can't be checked against your ${label} allergy` });
    else if (!Array.isArray(dish.allergens)) reasons.push({ code: "ALLERGEN_UNKNOWN", allergen: a, message: `the restaurant has not given allergen information, so it can't be checked for ${label}` });
    else if (dish.allergens.includes(a) || (a === "egg" && dish.veg_type === "egg")) reasons.push({ code: "ALLERGEN", allergen: a, message: `it contains ${label}, which is on your list of things to avoid` });
    else if (NAME_HINTS.some(([re, x]) => x === a && re.test(dish.name))) reasons.push({ code: "ALLERGEN_POSSIBLE", allergen: a, message: `its name suggests ${label}, even though the restaurant did not list it` });
  }
  return {
    allowed: reasons.length === 0,
    reasons,
    caution: r.allergens.length ? "Checked against the allergens the restaurant lists. Cross-contamination in the kitchen is not known, so please confirm with the restaurant if your allergy is serious." : null,
  };
}

export const explain = (dishName: string, v: Verdict) => `${dishName}: ${v.reasons.map((x) => x.message).join("; and ")}.`;
export const describeRestrictions = (r: Restrictions) =>
  [r.diet === "nonveg" ? null : DIET_WORD[r.diet], ...r.allergens.map((a) => `no ${allergenLabel(a)}`)].filter(Boolean).join(", ");
