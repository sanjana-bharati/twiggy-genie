export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
export type City = (typeof CITIES)[number];

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

/** The only allergens the dataset tracks. Anything else cannot be verified. */
export const TRACKED_ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"] as const;

export const CUISINES = ["South Indian", "North Indian", "Chinese", "Biryani", "Street Food", "Healthy", "Seafood", "Desserts"] as const;

export interface Restaurant {
  id: string; name: string; city: City; cuisine: string; description: string;
  lat: number; lng: number; rating: number; open_hours: string; is_open: boolean; price_band: number;
}

export interface Dish {
  id: string; restaurant_id: string; name: string; base_name: string;
  veg_type: "veg" | "egg" | "nonveg"; jain_friendly: boolean; spice_level: number;
  /** null means the restaurant gave no allergen information. */
  allergens: string[] | null;
  price: number; prep_minutes: number; rating: number; available: boolean;
}

export interface User {
  id: string; email: string | null; name: string; kind: "member" | "guest" | "eval";
  diet: Diet; allergens: string[]; city: City; budget: number | null; spice_pref: number | null;
  address: string | null; lat: number | null; lng: number | null;
}

/** Restrictions stated in one conversation. They can only tighten the saved profile. */
export interface ExtraRestrictions { diet?: Diet; allergens?: string[] }

export interface Ctx { user: User; extra?: ExtraRestrictions }

export class AppError extends Error {
  constructor(public code: string, message: string, public status = 400, public details?: unknown) {
    super(message);
  }
}
