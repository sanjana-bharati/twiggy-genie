import type { Ctx } from "../domain/types.js";
import type { Criteria } from "./interpret.js";
import { recommend, type RecommendOptions } from "./recommend.js";

export interface Mood { id: string; name: string; line: string; image: string; criteria: Partial<Criteria>; options?: RecommendOptions; opener: string }

export const MOODS: Mood[] = [
  { id: "comfort", name: "Comfort Food", line: "Warm, familiar and just right", image: "dal-makhani", criteria: { want: ["comforting", "warm", "filling", "soft"] }, opener: "Looking for something comforting? I found a few dishes you might love. Would you prefer something spicy or mild?" },
  { id: "midnight", name: "Midnight Cravings", line: "Quick to make, big on flavour", image: "chicken-kathi-roll", criteria: { want: ["savoury", "filling", "handheld", "crispy"], max_prep: 20 }, options: { late_night: true }, opener: "Late-night hunger? These are quick to make and come from places taking orders now. Rice, bread or something crispy?" },
  { id: "cheat", name: "Cheat Day", line: "Rich, buttery, no regrets", image: "butter-chicken", criteria: { want: ["indulgent", "buttery", "creamy", "fried"] }, opener: "Cheat day it is. Here's the rich and buttery end of the menu. Savoury first, or straight to dessert?" },
  { id: "light", name: "Light & Healthy", line: "Fresh, simple and easy", image: "quinoa-salad", criteria: { want: ["light", "wholesome", "refreshing"], exclude: ["fried", "indulgent"] }, opener: "Keeping it light? These are fresher, simpler picks. Do you want a salad or something warm?" },
  { id: "sweet", name: "Something Sweet", line: "A little treat for today", image: "gulab-jamun", criteria: { want: ["sweet"], cuisines: ["Desserts"] }, opener: "Something sweet, coming up. Are you after chocolate, or something milky and traditional?" },
  { id: "spicy", name: "Spicy Mood", line: "Bring the heat", image: "chettinad-chicken", criteria: { spice_min: 4 }, opener: "Bringing the heat: everything here is at least 4 out of 5 on spice. Do you want a curry, rice or a snack?" },
  { id: "celebration", name: "Celebration Mode", line: "Special dishes, made to share", image: "hyderabadi-chicken-biryani", criteria: { want: ["festive", "sharing"] }, opener: "Celebrating? These are festive dishes that share well. How many people are eating?" },
  { id: "surprise", name: "Surprise Me", line: "Let Genie choose", image: "hero-spread", criteria: {}, opener: "Here's a mixed handful I think you'll enjoy. Does anything catch your eye, or should I shuffle again?" },
];
export const findMood = (id: string) => MOODS.find((m) => m.id === id);

export async function discoverMood(ctx: Ctx, mood: Mood, refine: Partial<Criteria> = {}, opts: RecommendOptions = {}) {
  const criteria: Partial<Criteria> = { ...mood.criteria };
  for (const [k, v] of Object.entries(refine)) if (v !== undefined && !(Array.isArray(v) && !v.length)) (criteria as any)[k] = v;
  if (refine.spice_max !== undefined) delete criteria.spice_min;
  const surprise = mood.id === "surprise" ? { variety_seed: opts.variety_seed ?? Math.floor(Math.random() * 1e6) } : {};
  return { criteria, ...(await recommend(ctx, criteria, { limit: 8, ...mood.options, ...opts, ...surprise })) };
}
